(() => {
  'use strict';
  window.bindArcadeHoldBet = (button, press, enabled) => {
    let timer = null, pointer = null;
    const stop = () => {
      clearInterval(timer);
      timer = null;
      pointer = null;
    };
    const allowed = () => enabled() && !document.hidden && !document.querySelector('dialog[open]');
    button.style.touchAction = 'none';
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || !allowed()) return;
      event.preventDefault();
      stop();
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
      press();
      timer = setInterval(() => {
        if (!allowed()) return stop();
        press();
      }, 300);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, event => { if (event.pointerId === pointer) stop(); });
    }
    button.addEventListener('click', event => {
      // Pointer presses are handled above; preserve keyboard activation.
      if (event.detail === 0 && allowed()) press();
    });
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', stop);
    const observer = new MutationObserver(() => { if (!allowed()) stop(); });
    document.querySelectorAll('dialog').forEach(dialog => observer.observe(dialog, { attributes: true, attributeFilter: ['open'] }));
  };
})();
