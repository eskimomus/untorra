(() => {
  class UntorraEndingBridge {
    constructor({ stage, menu, getSettings, onComplete, onUiSound }) {
      this.stage = stage;
      this.menu = menu;
      this.getSettings = getSettings;
      this.onComplete = onComplete;
      this.onUiSound = onUiSound;
      this.active = false;
      this.finished = false;
      window.addEventListener('message', event => this.receive(event));
      document.addEventListener('visibilitychange', () => this.sync());
      const observer = new MutationObserver(() => this.sync());
      observer.observe(stage, { attributes: true, attributeFilter: ['class'] });
      observer.observe(menu, { attributes: true, attributeFilter: ['class'] });
    }

    get menuBlocked() {
      return this.active && !!this.scene?.trip;
    }

    prepare() {
      if (this.frame || this.finished) return;
      this.host = document.createElement('section');
      this.host.id = 'god-ending-host';
      this.host.hidden = true;
      this.host.setAttribute('aria-label', window.UntorraI18n.text('Untorra ending'));
      this.frame = document.createElement('iframe');
      this.frame.id = 'god-ending-frame';
      this.frame.title = window.UntorraI18n.text('Untorra ending');
      this.frame.allow = 'autoplay';
      this.frame.src = 'renders/ending-a-prototype/index.html?embedded=1&v=63';
      this.host.appendChild(this.frame);
      this.retry = document.createElement('button');
      this.retry.id = 'god-ending-retry';
      this.retry.hidden = true;
      this.retry.textContent = window.UntorraI18n.text('Unable to load the ending. Click to retry.');
      this.retry.addEventListener('click', () => { this.reset(); this.start(); });
      this.host.appendChild(this.retry);
      this.stage.appendChild(this.host);
    }

    start() {
      if (this.active || this.finished) return;
      this.prepare();
      this.active = true;
      this.loadTimer = setTimeout(() => { if (!this.ready) this.fail(); }, 20000);
      if (this.scene) this.showScene();
      this.sync();
    }

    receive(event) {
      if (!this.frame || event.source !== this.frame.contentWindow || event.origin !== location.origin) return;
      const message = event.data;
      if (!message || message.source !== 'untorra-ending') return;
      if (message.type === 'ready') {
        this.ready = true;
        clearTimeout(this.loadTimer);
        this.sync();
      } else if (message.type === 'scene') {
        this.scene = message.scene;
        if (this.active) this.showScene();
      } else if (message.type === 'menu' && this.active) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      } else if (message.type === 'achievement-progress' && this.active) {
        window.untorraDesktop?.recordEndingProgress?.(message.progress);
      } else if (message.type === 'ui-sound' && this.active && !this.frame.inert) {
        if (['hover', 'press'].includes(message.sound)) this.onUiSound?.(message.sound);
      } else if (message.type === 'effects' && this.active) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', shiftKey: !!message.shiftKey, bubbles: true }));
      } else if (message.type === 'complete' && this.active) {
        this.result = message.result;
        const result = this.result;
        this.reset();
        this.finished = true;
        this.result = result;
        this.onComplete(result);
      } else if (message.type === 'error') this.fail();
    }

    showScene() {
      document.dispatchEvent(new CustomEvent('untorra:screenchange', { detail: {
        id: `ending_${this.scene.id}`, title: this.scene.title, image: `ending/${this.scene.id}`, noVignette: true,
      } }));
      this.sync();
    }

    sync() {
      if (!this.frame) return;
      const settings = this.getSettings();
      const visible = this.active && !settings.menuOpen && this.menu.classList.contains('hidden');
      const paused = !this.active || settings.paused;
      if (this.host.hidden === visible) this.host.hidden = !visible;
      this.frame.inert = paused;
      const bypass = visible && !!this.scene?.bypass;
      if (this.stage.classList.contains('god-ending-video') !== bypass) this.stage.classList.toggle('god-ending-video', bypass);
      this.retry.textContent = window.UntorraI18n.text('Unable to load the ending. Click to retry.');
      this.frame.contentWindow.postMessage({ source: 'untorra-game', type: 'settings', language: settings.language, start: this.active, paused, volume: settings.volume, godId: settings.godId, visitorPlanId: settings.visitorPlanId }, location.origin);
      if (this.wasPaused !== paused && !paused && this.ready) this.frame.focus();
      this.wasPaused = paused;
    }

    fail() {
      if (!this.host) return;
      this.retry.hidden = false;
      this.retry.focus();
    }

    reset() {
      clearTimeout(this.loadTimer);
      this.host?.remove();
      this.host = null;
      this.frame = null;
      this.scene = null;
      this.ready = false;
      this.active = false;
      this.finished = false;
      this.wasPaused = undefined;
      this.stage.classList.remove('god-ending-video');
    }
  }
  window.UntorraEndingBridge = UntorraEndingBridge;
})();
