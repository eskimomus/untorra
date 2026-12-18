(() => {
  const bindings = new WeakMap();

  function bind(root, play, { enabled = () => true } = {}) {
    if (bindings.has(root)) return bindings.get(root);
    const controlFor = event => {
      const target = event.target?.closest?.('button, a.menu-item, a.credits-link, #settings-postprocessing-row');
      const control = target?.id === 'settings-postprocessing-row' ? target.querySelector('#settings-postprocessing') : target;
      if (!control || !root.contains(control) || !enabled(control)) return null;
      if (control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true') return null;
      if (control.dataset?.languageChoice && control.getAttribute('aria-pressed') === 'true') return null;
      if (control.closest('[hidden], [inert], .hidden') || !control.getClientRects().length) return null;
      if (control.classList.contains('menu-item') && !control.classList.contains('active')) return null;
      return control;
    };
    const handlers = {
      pointerover(event) {
        if (event.pointerType === 'touch') return;
        const control = controlFor(event);
        const area = control?.id === 'settings-postprocessing' ? control.closest('#settings-postprocessing-row') : control;
        if (area && !area.contains(event.relatedTarget)) play('hover');
      },
      pointerdown(event) {
        if (event.button !== 0 || event.isPrimary === false) return;
        const control = controlFor(event);
        if (control && control.id !== 'settings-postprocessing' && control.id !== 'menu-newgame') play('press');
      },
      click(event) {
        if (event.button > 0) return;
        const control = controlFor(event);
        if (!control) return;
        if (control.id === 'settings-postprocessing') {
          if (event.target === control) play('press');
        } else if (event.detail === 0 && control.id !== 'menu-newgame') play('press');
      },
    };
    for (const [type, handler] of Object.entries(handlers)) root.addEventListener(type, handler, true);
    const unbind = () => {
      for (const [type, handler] of Object.entries(handlers)) root.removeEventListener(type, handler, true);
      bindings.delete(root);
    };
    bindings.set(root, unbind);
    return unbind;
  }

  window.UntorraButtonSounds = Object.freeze({ bind });
})();
