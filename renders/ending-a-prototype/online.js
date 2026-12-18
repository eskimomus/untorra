import { cleanName, castNameKey, GOD_PROFILES, VISITOR_PROFILES } from './story.js?v=22';

export { castNameKey };

const STORE = 'untorra-ending-outbox-v1';
const FAILED = STORE + '-failed';
const RETRY = STORE + '-retry';
const HISTORY = 'untorra-ending-cast-history-v1';
const SESSION_NAMES = 'untorra-ending-session-names-v1';

function pickProfile(profiles, random) {
  return profiles[Math.floor(random() * profiles.length)];
}

export function localCastProfile(role, decision, excluded = new Set(), random = Math.random) {
  const profiles = (role === 'god' ? GOD_PROFILES : VISITOR_PROFILES).filter(profile =>
    (role === 'god' ? profile.response : profile.decision) === decision && !excluded.has(castNameKey(profile.name)));
  if (profiles.length) return pickProfile(profiles, random);
  const prefix = pickProfile(['mist', 'ember', 'quiet', 'orbit', 'moss', 'ivory'], random);
  const suffix = pickProfile(['moth', 'fern', 'kite', 'coil', 'fin', 'ray'], random);
  let serial = Math.floor(random() * 1679616);
  let name;
  do { name = `${prefix}${suffix}${(serial++).toString(36)}`; } while (excluded.has(castNameKey(name)));
  return { id: `local-${role}-${decision}-${name}`, name, [role === 'god' ? 'response' : 'decision']: decision, role, source: 'local-fixture' };
}

function sessionNameMemory() {
  try {
    if (typeof window !== 'undefined' && window.parent.location.origin === window.location.origin) {
      return window.parent.__untorraEndingSessionNames ??= new Map();
    }
  } catch {}
  return new Map();
}

export class EndingNameSession {
  constructor({ storage, owners } = {}) {
    try { this.storage = storage ?? globalThis.sessionStorage; } catch {}
    this.owners = owners ?? sessionNameMemory();
    this.refresh();
  }

  refresh() {
    try {
      const saved = JSON.parse(this.storage?.getItem(SESSION_NAMES) || '[]');
      if (Array.isArray(saved)) for (const entry of saved) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string' && entry[1].length <= 100) {
          const key = castNameKey(entry[0]);
          if (key) this.owners.set(key, entry[1]);
        }
      }
    } catch {}
  }

  excluded(runId) {
    this.refresh();
    return new Set([...this.owners].filter(([, owner]) => owner !== runId).map(([name]) => name));
  }

  remember(actor, runId, { preview = false } = {}) {
    if (preview || !actor || !['god', 'visitor'].includes(actor.role) || !['local-fixture', 'server-record'].includes(actor.source) || typeof runId !== 'string') return false;
    const key = castNameKey(actor.name);
    if (!key || this.excluded(runId).has(key)) return false;
    this.owners.set(key, runId);
    try { this.storage?.setItem(SESSION_NAMES, JSON.stringify([...this.owners])); } catch {}
    return true;
  }
}

export function introductoryCast(cast, history, random = Math.random) {
  const responses = ['release', 'kill'].filter(value => !history.gods.includes(value));
  const reserved = new Set([cast?.god, ...(cast?.visitors ?? [])].filter(Boolean).map(profile => castNameKey(profile.name)));
  const fallback = (role, decision) => {
    const profile = localCastProfile(role, decision, reserved, random);
    reserved.add(castNameKey(profile.name));
    return profile;
  };
  const god = responses.length
    ? responses.includes(cast?.god?.response) ? cast.god : fallback('god', responses[0])
    : cast?.god ?? null;
  const visitors = cast?.visitors ?? [];
  const decisions = ['decline', 'take'].filter(value => !history.visitors.includes(value));
  const decision = decisions.find(value => visitors.some(profile => profile.decision === value)) ?? decisions[0];
  const opening = decision ? [decision, decision === 'decline' ? 'take' : 'decline'].map(value =>
    visitors.find(profile => profile.decision === value) ?? fallback('visitor', value)) : [];
  const sequence = [...opening, ...visitors.filter(profile => !opening.includes(profile))];
  return god || sequence.length ? { god, visitors: sequence } : null;
}

export function readCast(data) {
  if (data?.version !== 1) throw new Error('Unsupported ending records');
  const profile = (value, kind) => {
    if (!value || typeof value.id !== 'string' || value.id.length > 104 || typeof value.name !== 'string') return null;
    const name = cleanName(value.name);
    const choices = kind === 'god' ? ['release', 'kill'] : ['take', 'decline'];
    const field = kind === 'god' ? 'response' : 'decision';
    if (!name || !choices.includes(value[field])) return null;
    return { id: value.id, name, [field]: value[field], role: kind, source: 'server-record' };
  };
  const god = profile(data.god, 'god');
  const visitors = Array.isArray(data.visitors) ? data.visitors.slice(0, 8).map(value => profile(value, 'visitor')).filter(Boolean) : [];
  return god || visitors.length ? { god, visitors } : null;
}

export class EndingRepository {
  constructor({ baseUrl = '', fetcher = globalThis.fetch?.bind(globalThis), storage, timeout = 1500, writeTimeout = 5000, onStatus = () => {}, introductory = false, uniqueNames = false, sessionStorage, sessionOwners, random = Math.random } = {}) {
    this.baseUrl = baseUrl ? baseUrl.replace(/\/?$/, '/') : '';
    this.fetcher = fetcher;
    try { this.storage = storage ?? globalThis.localStorage; } catch {}
    this.introductory = introductory;
    this.random = random;
    this.nameSession = uniqueNames ? new EndingNameSession({ storage: sessionStorage, owners: sessionOwners }) : null;
    this.castHistory = { gods: [], visitors: [] };
    if (introductory) {
      try {
        const saved = JSON.parse(this.storage?.getItem(HISTORY) || '{}');
        for (const [kind, choices] of [['gods', ['release', 'kill']], ['visitors', ['decline', 'take']]]) {
          if (Array.isArray(saved?.[kind])) this.castHistory[kind] = choices.filter(value => saved[kind].includes(value));
        }
      } catch {}
    }
    this.timeout = timeout;
    this.writeTimeout = writeTimeout;
    this.onStatus = onStatus;
    this.failed = [];
    this.retryAt = 0;
    this.attempts = 0;
    this.lastError = null;
    this.tokens = new Map();
    this.captured = new Map();
    this.queue = [];
    if (baseUrl) {
      try {
        const saved = JSON.parse(this.storage?.getItem(STORE) || '[]');
        if (Array.isArray(saved)) this.queue = saved.filter(item => item?.snapshot?.version === 1 && typeof item.submissionKey === 'string');
        const failed = JSON.parse(this.storage?.getItem(FAILED) || '[]');
        if (Array.isArray(failed)) this.failed = failed;
        const retry = JSON.parse(this.storage?.getItem(RETRY) || '{}');
        this.retryAt = Math.min(Date.now() + 86400000, Number(retry.until) || 0);
        this.attempts = Math.min(10, Math.max(0, Number(retry.attempts) || 0));
      } catch {}
      for (const item of this.queue) this.tokens.set(item.snapshot.runId, item.submissionKey);
      this.wake = () => this.flush();
      globalThis.addEventListener?.('online', this.wake);
      globalThis.addEventListener?.('pagehide', this.wake);
      this.flush();
    }
  }

  async request(route, options = {}, timeout = options.method === 'POST' ? this.writeTimeout : this.timeout) {
    const url = new URL(route, new URL(this.baseUrl, globalThis.location?.href));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await this.fetcher(url, { ...options, credentials: 'omit', cache: 'no-store', signal: controller.signal });
      if (!response.ok) {
        const header = response.headers.get('Retry-After');
        const delay = /^\d+$/.test(header || '') ? Number(header) * 1000 : Date.parse(header || '') - Date.now();
        throw Object.assign(new Error(`Ending API: ${response.status}`), { status: response.status, retryMs: Number.isFinite(delay) ? Math.max(0, Math.min(delay, 86400000)) : 0 });
      }
      return await response.json();
    } finally { clearTimeout(timer); }
  }

  async loadCast(runId) {
    let cast = null;
    if (this.baseUrl) {
      try {
        const filtered = Boolean(this.nameSession || this.introductory);
        let basicLoaded = false;
        const loadBasic = async () => {
          const data = await this.request(`cast?exclude=${encodeURIComponent(runId)}`);
          basicLoaded = true;
          if (filtered && this.filteredCast === undefined) this.filteredCast = data?.capabilities?.castSelection === true;
          return readCast(data);
        };
        if (!filtered || this.filteredCast !== true) cast = await loadBasic();
        if (filtered && this.filteredCast === true) {
          try {
            cast = readCast(await this.request('cast', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                exclude: runId,
                excludedNames: [...(this.nameSession?.excluded(runId) ?? [])],
                godResponses: this.introductory ? ['release', 'kill'].filter(value => !this.castHistory.gods.includes(value)) : [],
                visitorDecisions: this.introductory ? ['decline', 'take'].filter(value => !this.castHistory.visitors.includes(value)) : [],
              }),
            }, this.timeout));
          } catch (error) {
            if (![404, 405, 501].includes(error.status) && !['TypeError', 'AbortError'].includes(error.name)) throw error;
            this.filteredCast = false;
            if (!basicLoaded) cast = await loadBasic();
          }
        }
      }
      catch {}
    }
    if (this.nameSession) return this.sessionCast(cast, runId);
    return this.introductory ? introductoryCast(cast, this.castHistory, this.random) : cast;
  }

  sessionCast(cast, runId) {
    const excluded = this.nameSession.excluded(runId);
    const available = profile => profile && !excluded.has(castNameKey(profile.name));
    const responses = this.introductory ? ['release', 'kill'].filter(value => !this.castHistory.gods.includes(value)) : [];
    const filtered = { god: available(cast?.god) && (!responses.length || responses.includes(cast.god.response)) ? cast.god : null, visitors: [] };
    const reserved = new Set(excluded);
    if (filtered.god) reserved.add(castNameKey(filtered.god.name));
    for (const profile of cast?.visitors ?? []) {
      const key = castNameKey(profile.name);
      if (reserved.has(key)) continue;
      filtered.visitors.push(profile);
      reserved.add(key);
    }
    const selected = this.introductory ? introductoryCast(filtered, this.castHistory, this.random) : filtered;
    const resolve = (profile, role, decision) => {
      const actor = available(profile) ? profile : localCastProfile(role, decision, reserved, this.random);
      excluded.add(castNameKey(actor.name));
      reserved.add(castNameKey(actor.name));
      return actor;
    };
    const response = selected?.god?.response ?? pickProfile(['release', 'kill'], this.random);
    const god = resolve(selected?.god, 'god', response);
    const candidates = selected?.visitors.length ? selected.visitors : [localCastProfile('visitor', 'decline', excluded, this.random), localCastProfile('visitor', 'take', excluded, this.random)];
    const visitors = candidates.map(profile => resolve(profile, 'visitor', profile.decision));
    return { god, visitors };
  }

  rememberName(actor, runId, options) {
    return this.nameSession?.remember(actor, runId, options) ?? false;
  }

  rememberCast(snapshot, { completed = false } = {}) {
    if (!this.introductory || snapshot?.version !== 1 || snapshot.preview || !Array.isArray(snapshot.decisions) || typeof snapshot.player?.id !== 'string') return;
    let changed = false;
    for (const decision of snapshot.decisions) {
      if (decision.target?.id !== snapshot.player.id || decision.actor?.id === snapshot.player.id || !['server-record', 'local-fixture'].includes(decision.actor?.source)) continue;
      const kind = decision.actor.role === 'god' && completed && ['B', 'C'].includes(snapshot.outcome) && ['release', 'kill'].includes(decision.action)
        ? 'gods' : decision.actor.role === 'visitor' && ['decline', 'take'].includes(decision.action) ? 'visitors' : null;
      if (!kind || this.castHistory[kind].includes(decision.action)) continue;
      this.castHistory[kind].push(decision.action);
      changed = true;
    }
    if (changed) {
      try { this.storage?.setItem(HISTORY, JSON.stringify(this.castHistory)); }
      catch { this.lastError = 'storage_unavailable'; }
    }
  }

  capture(snapshot) {
    this.rememberCast(snapshot);
    if (!this.baseUrl || this.disposed || snapshot.preview || !snapshot.decisions.length) return false;
    const revision = `${snapshot.decisions.length}:${snapshot.outcome}`;
    if (this.captured.get(snapshot.runId) === revision) return true;
    if (this.queue.length >= 100 && !this.queue.some(item => item.snapshot.runId === snapshot.runId)) {
      this.lastError = 'queue_full'; this.report(); return false;
    }
    this.captured.set(snapshot.runId, revision);
    const submissionKey = this.tokens.get(snapshot.runId) ?? globalThis.crypto.randomUUID();
    this.tokens.set(snapshot.runId, submissionKey);
    this.queue = this.queue.filter(item => item.snapshot.runId !== snapshot.runId);
    this.queue.push({ snapshot: JSON.parse(JSON.stringify(snapshot)), submissionKey });
    this.persist();
    this.flush();
    return true;
  }

  persist() {
    try {
      // Save quarantined records before removing them from the durable pending list.
      this.storage?.setItem(FAILED, JSON.stringify(this.failed));
      this.storage?.setItem(STORE, JSON.stringify(this.queue));
      this.storage?.setItem(RETRY, JSON.stringify({ until: this.retryAt, attempts: this.attempts }));
    } catch { this.lastError = 'storage_unavailable'; }
    this.report();
  }

  report() {
    try { this.onStatus({ pending: this.queue.length, failed: this.failed.length, error: this.lastError, retryAt: this.retryAt }); } catch {}
  }

  schedule() {
    clearTimeout(this.timer);
    if (!this.queue.length || this.disposed) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush(); }, Math.max(10, this.retryAt - Date.now()));
    this.timer.unref?.();
  }

  retryFailed(runId) {
    const item = this.failed.find(entry => entry.snapshot?.runId === runId);
    if (!item || this.queue.length >= 100 || this.queue.some(entry => entry.snapshot.runId === runId)) return false;
    this.failed = this.failed.filter(entry => entry !== item);
    this.queue.push({ snapshot: item.snapshot, submissionKey: item.submissionKey });
    this.persist(); this.flush(); return true;
  }

  dispose() {
    this.disposed = true; clearTimeout(this.timer);
    globalThis.removeEventListener?.('online', this.wake);
    globalThis.removeEventListener?.('pagehide', this.wake);
  }

  async flush() {
    if (this.flushing || !this.baseUrl || this.disposed) return;
    if (this.retryAt > Date.now()) { this.schedule(); return; }
    this.flushing = true;
    clearTimeout(this.timer);
    try {
      while (this.queue.length && !this.disposed) {
        const item = this.queue[0];
        try {
          const result = await this.request('runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item), keepalive: true });
          if (result?.stored !== true || result.runId !== item.snapshot.runId) throw new Error('Invalid acknowledgement');
          this.queue = this.queue.filter(entry => entry !== item);
          this.attempts = 0; this.retryAt = 0; this.lastError = null; this.persist();
        } catch (error) {
          if ([400, 403, 409, 413, 415, 422].includes(error.status) && this.failed.length < 100) {
            if (this.queue.includes(item)) {
              this.failed.push({ ...item, status: error.status, failedAt: new Date().toISOString() });
              this.queue = this.queue.filter(entry => entry !== item);
              this.lastError = 'record_rejected'; this.persist();
            }
            continue;
          }
          this.attempts = Math.min(10, this.attempts + 1);
          this.retryAt = Date.now() + Math.max(error.retryMs || 0, Math.min(60000, 1000 * 2 ** (this.attempts - 1)) * (1 + Math.random() * 0.25));
          this.lastError = 'retry_scheduled'; this.persist(); break;
        }
      }
    } finally { this.flushing = false; this.schedule(); }
  }
}
