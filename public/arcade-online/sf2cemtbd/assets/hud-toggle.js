(function () {
  'use strict';
  var shell = document.querySelector('.console-shell');
  var button = shell.querySelector('.hud-toggle');
  function setHidden(hidden) {
    shell.classList.toggle('minimal-hud', hidden);
    button.setAttribute('aria-pressed', String(hidden));
    button.setAttribute('aria-label', hidden ? '显示功能按钮' : '隐藏功能按钮');
  }
  function syncOrientation() {
    var landscape = !document.body.classList.contains('web-desktop') && (document.body.classList.contains('manual-landscape') || innerWidth > innerHeight);
    button.hidden = !landscape;
    if (!landscape && shell.classList.contains('minimal-hud')) setHidden(false);
  }
  button.addEventListener('click', function () {
    if (!button.hidden) setHidden(!shell.classList.contains('minimal-hud'));
  });
  window.addEventListener('resize', syncOrientation);
  new MutationObserver(syncOrientation).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  syncOrientation();
})();
