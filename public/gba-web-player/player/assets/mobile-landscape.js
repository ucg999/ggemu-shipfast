(function () {
  'use strict';
  var shell = document.querySelector('.console-shell');
  var button = shell.querySelector('.hud-toggle');
  var desktop = matchMedia('(min-width: 680px) and (min-height: 360px) and (hover: hover) and (pointer: fine)');
  function setHidden(hidden) {
    shell.classList.toggle('minimal-hud', hidden);
    button.setAttribute('aria-pressed', String(hidden));
    button.setAttribute('aria-label', hidden ? '显示功能按钮' : '隐藏功能按钮');
  }
  function syncOrientation() {
    var landscape = !desktop.matches && (document.body.classList.contains('manual-landscape') || innerWidth > innerHeight);
    if (document.body.classList.contains('gba-mobile-landscape') !== landscape) document.body.classList.toggle('gba-mobile-landscape', landscape);
    button.hidden = !landscape;
    if (!landscape && shell.classList.contains('minimal-hud')) setHidden(false);
  }
  button.addEventListener('click', function () {
    if (!button.hidden) setHidden(!shell.classList.contains('minimal-hud'));
  });
  window.addEventListener('resize', syncOrientation);
  desktop.addEventListener('change', syncOrientation);
  new MutationObserver(syncOrientation).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncOrientation();
})();
