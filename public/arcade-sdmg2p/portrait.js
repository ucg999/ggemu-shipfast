(() => {
  'use strict';
  const notice = document.getElementById('portrait-notice');
  const landscape = matchMedia('(pointer: coarse) and (hover: none) and (orientation: landscape)');
  function reconcile() {
    if (landscape.matches) {
      if (!notice.open) notice.showModal();
    } else if (notice.open) {
      notice.close();
    }
  }
  // The shared power controller pauses the core and audio while a dialog is open.
  notice.addEventListener('cancel', event => event.preventDefault());
  landscape.addEventListener('change', reconcile);
  window.addEventListener('pageshow', reconcile);
  reconcile();
})();
