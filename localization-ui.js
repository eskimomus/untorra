(() => {
  'use strict';
  const i18n = window.UntorraI18n;
  let revision = 0;
  let changingLanguage = false;
  let transitionModule;
  const layouts = new Map();
  const creditsProperties = ['--credits-first-top', '--credits-second-top', '--credits-third-top', '--credits-author-top', '--credits-label-height', '--credits-back-height', '--credits-name-gap', '--credits-content-offset', '--credits-width'];
  const warningProperties = ['--warning-title-top', '--warning-title-height', '--warning-body-top', '--warning-body-width', '--warning-body-offset', '--warning-button-top', '--warning-button-width', '--warning-button-height', '--warning-button-border', '--warning-label-height'];
  const pixels = (value, unit = '--ui-copy-unit') => `calc(${value} * var(${unit}, 1px))`;
  const anchoredTop = (value, origin, offset = '0px', unit = '--ui-copy-unit') => `calc(${origin / 480 * 100}% + ${value - origin} * var(${unit}, 1px) + ${offset})`;
  const normalizeCreditsLayout = layout => {
    const scale = 24 / layout.labelHeight;
    const metrics = (values, factor) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value * factor]));
    const normalized = { ...layout, width: 570 * scale, labelHeight: 24, backHeight: 24, nameGap: layout.nameGap * scale };
    for (const key of ['first', 'second', 'third', 'author']) normalized[key] = metrics(layout[key], scale);
    normalized.back = metrics(layout.back, 24 / layout.backHeight);
    for (const key of ['firstTop', 'secondTop', 'thirdTop', 'authorTop']) normalized[key] = 28 + (layout[key] - 28) * scale;
    return normalized;
  };
  const creditsContentOffset = layout => {
    const center = (layout.firstTop + layout.first.inset + layout.authorTop + layout.author.bottom) / 2;
    return `calc(${(480 - 28) / 2 / 480 * 100}% + ${28 + layout.backHeight / 2 - center} * var(--credits-unit, 1px))`;
  };

  async function apply() {
    const current = ++revision;
    await i18n.ready;
    const language = i18n.language;
    document.documentElement.lang = language;
    const pending = [];
    for (const image of document.querySelectorAll('img')) {
      const source = image.getAttribute('src')?.replace(/^assets\/i18n\/ru\//, 'assets/');
      const key = source?.split('?')[0].replace(/^assets\//, '');
      const definition = i18n.images[key];
      if (!definition) continue;
      image.alt = i18n.text(definition.text);
      const localized = i18n.asset(source);
      if (image.getAttribute('src') !== localized) image.src = localized;
      pending.push(image.decode().catch(() => {
        if (current === revision) { image.src = source; image.alt = definition.text; }
      }));
    }
    for (const [id, key] of [['settings-screen', 'settings'], ['credits-screen', 'credits'], ['settings-language-options', 'language']]) {
      document.getElementById(id)?.setAttribute('aria-label', i18n.text(key));
    }
    for (const button of document.querySelectorAll('[data-language-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.languageChoice === language));
    }
    const credits = document.getElementById('credits-screen');
    const warning = document.getElementById('startup-warning');
    const riley = document.getElementById('credits-link-riley');
    creditsProperties.forEach(property => credits.style.removeProperty(property));
    warningProperties.forEach(property => warning.style.removeProperty(property));
    for (const property of ['left', 'top', 'width', 'height']) riley.style.removeProperty(property);
    if (language === 'ru' || language === 'en') {
      if (!layouts.has(language)) layouts.set(language, fetch(language === 'ru' ? 'assets/i18n/ru/layout.json?v=9' : 'assets/ui-text/layout.json?v=5').then(response => {
        if (!response.ok) throw new Error('Text layout unavailable');
        return response.json();
      }));
      const loaded = await layouts.get(language);
      const layout = { ...loaded, credits: normalizeCreditsLayout(loaded.credits) };
      if (current !== revision) return;
      for (const [name, selector] of Object.entries({
        language: '#settings-language-row > img', volume: '#settings-volume-label img',
        postprocessing: '#settings-postprocessing-row > img',
        en: '[data-language-choice="en"] img', ru: '[data-language-choice="ru"] img',
      })) {
        const metrics = layout.settings[name];
        document.querySelector(selector).style.setProperty('--settings-ink-shift', pixels(12 - metrics.inset - metrics.height / 2));
      }
      document.getElementById('settings-volume-label').style.setProperty('--settings-volume-right-padding', pixels(layout.settings.volume.rightPadding));
      credits.style.setProperty('--credits-content-offset', creditsContentOffset(layout.credits));
      for (const [property, key] of Object.entries({
        '--credits-first-top': 'firstTop', '--credits-second-top': 'secondTop',
        '--credits-third-top': 'thirdTop', '--credits-author-top': 'authorTop',
      })) credits.style.setProperty(property, anchoredTop(layout.credits[key], 28, 'var(--credits-content-offset, 0px)', '--credits-unit'));
      for (const [property, key] of Object.entries({
        '--warning-title-top': 'titleTop', '--warning-body-top': 'bodyTop', '--warning-button-top': 'buttonTop',
      })) warning.style.setProperty(property, anchoredTop(layout.warning[key], 240));
      for (const [property, value] of Object.entries({
        '--credits-label-height': layout.credits.labelHeight,
        '--credits-back-height': layout.credits.backHeight,
        '--credits-name-gap': layout.credits.nameGap,
        '--credits-width': layout.credits.width,
      })) credits.style.setProperty(property, pixels(value, '--credits-unit'));
      for (const [property, value] of Object.entries({
        '--warning-title-height': layout.warning.titleHeight,
        '--warning-body-width': layout.warning.bodyWidth,
        '--warning-body-offset': layout.warning.bodyOffset,
        '--warning-button-width': layout.warning.buttonWidth,
        '--warning-button-height': layout.warning.buttonHeight,
        '--warning-button-border': layout.warning.buttonBorder,
        '--warning-label-height': layout.warning.buttonLabelHeight,
      })) warning.style.setProperty(property, pixels(value));
      for (const [property, value] of Object.entries(layout.credits.links.riley)) riley.style[property] = value + '%';
    }
    await Promise.all(pending);
  }

  async function changeLanguage(language) {
    if (changingLanguage || !['en', 'ru'].includes(language) || language === i18n.language) return;
    changingLanguage = true;
    const container = document.getElementById('settings-screen');
    const buttons = [...container.querySelectorAll('[data-language-choice]')];
    const change = async () => { i18n.setLanguage(language); await apply(); };
    buttons.forEach(button => {
      button.disabled = true;
      button.setAttribute('aria-pressed', String(button.dataset.languageChoice === language));
    });
    container.setAttribute('aria-busy', 'true');
    try {
      transitionModule ??= import('./settings-language-transition.js?v=3');
      const { scrambleLanguage } = await transitionModule;
      await scrambleLanguage(container, change);
    } catch (error) {
      console.warn('Language animation unavailable', error);
      await change();
    } finally {
      changingLanguage = false;
      buttons.forEach(button => { button.disabled = false; });
      container.removeAttribute('aria-busy');
    }
  }

  const ready = i18n.ready.then(apply);
  window.addEventListener('untorra:languagechange', () => { apply().catch(console.warn); });
  window.UntorraUiLocalization = Object.freeze({ ready, apply, changeLanguage });
})();
