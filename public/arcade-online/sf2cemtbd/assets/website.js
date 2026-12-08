(function () {
  'use strict';
  var wide = window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)');
  var orientation = document.querySelector('[data-action="orientation"]');
  var options = document.querySelector('#utility-menu .utility-options');
  var back = document.createElement('a');
  back.href = '/zh-CN/multiplayer';
  back.textContent = '返回游戏厅';
  back.className = 'arcade-back';
  options.insertBefore(back, document.querySelector('[data-action="close-menu"]'));
  function fitScreen() {
    var shell = document.querySelector('.console-shell');
    var landscape = !wide.matches && (document.body.classList.contains('manual-landscape') || innerWidth > innerHeight);
    document.body.classList.toggle('web-mobile-landscape', landscape);
    var fit = Math.min(shell.clientWidth / 384, shell.clientHeight / 256);
    shell.style.setProperty('--web-game-width', (384 * fit) + 'px');
    shell.style.setProperty('--web-game-height', (256 * fit) + 'px');
  }
  function layout() {
    document.body.classList.toggle('web-desktop', wide.matches);
    if (wide.matches) {
      document.body.classList.remove('manual-landscape');
      orientation.textContent = document.fullscreenElement ? '退出全屏' : '大屏';
    }
    fitScreen();
    if (window.paintWholeConsole) window.paintWholeConsole(true);
  }
  orientation.addEventListener('click', function (event) {
    if (!wide.matches) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    var task = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    if (task) task.catch(function () {});
  }, true);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', layout);
  window.addEventListener('load', layout);
  new MutationObserver(fitScreen).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // The original game has no player-facing save UI; avoid advertising one.
  options.querySelectorAll('[data-action="combo"],[data-action="rapid"],[data-action="hold-settings"],[data-action="player-avatar"]').forEach(function (button) { button.hidden = true; });
  layout();
}());
