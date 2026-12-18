(() => {
  'use strict';
  const storageKey = 'untorra-language';
  const script = document.currentScript;
  let messages = {}, images = {}, language;
  try { language = localStorage.getItem(storageKey); } catch {}
  if (!['en', 'ru'].includes(language)) language = /^ru\b/i.test(navigator.language || '') ? 'ru' : 'en';

  function text(source, values = {}) {
    const translated = language === 'ru' ? messages[source] ?? source : source;
    return translated.replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(values, key) ? String(values[key]) : match);
  }

  function asset(source, locale = language) {
    source = source.replace(/^assets\/i18n\/ru\//, 'assets/');
    if (locale !== 'ru') return source;
    const [pathname, query] = source.split('?');
    const relative = pathname.replace(/^assets\/(?:i18n\/ru\/)?/, '');
    if (!images[relative]) return source;
    return `assets/i18n/ru/${relative}${query ? '?' + query : ''}`;
  }

  function setLanguage(value, { persist = true } = {}) {
    if (!['en', 'ru'].includes(value)) return false;
    if (persist) { try { localStorage.setItem(storageKey, value); } catch {} }
    if (value === language) return false;
    language = value;
    document.documentElement.lang = value;
    window.dispatchEvent(new CustomEvent('untorra:languagechange', { detail: { language: value } }));
    return true;
  }

  const ready = fetch(new URL('localization.json?v=9', script.src))
    .then(response => { if (!response.ok) throw new Error('Translation dictionary unavailable'); return response.json(); })
    .then(data => { messages = data.messages; images = data.images; })
    .catch(error => { console.warn(error); language = 'en'; });

  document.documentElement.lang = language;
  window.addEventListener('storage', event => {
    if (event.key === storageKey && ['en', 'ru'].includes(event.newValue)) setLanguage(event.newValue, { persist: false });
  });
  window.UntorraI18n = Object.freeze({
    ready, text, asset, setLanguage,
    get language() { return language; },
    get images() { return images; },
    get font() { return language === 'ru' ? 'Play' : 'Quantico, Play'; },
  });
})();
