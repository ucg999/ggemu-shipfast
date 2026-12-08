(function () {
  'use strict';
  var desktop = window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)');
  var tools = document.createElement('nav');
  tools.className = 'web-menu-tools';
  tools.setAttribute('aria-label', '游戏导航');
  tools.innerHTML = '<a href="/zh-CN/multiplayer">返回游戏厅</a><button type="button">全屏游戏</button>';
  document.querySelector('#utility-menu .utility-options').insertBefore(tools, document.querySelector('[data-action="close-menu"]'));
  var hint = document.createElement('div');
  hint.className = 'web-keyboard-help';
  hint.textContent = 'W / S / A / D 移动　J 射击　K 炸弹　5 投币　1 开始';
  document.body.appendChild(hint);
  tools.querySelector('button').addEventListener('click', function () {
    var promise = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    if (promise && promise.catch) promise.catch(function () {});
  });
  function layout() {
    var wide = desktop.matches;
    document.body.classList.toggle('web-desktop', wide);
    var orientation=document.querySelector('[data-action="orientation"]');
    orientation.textContent=wide?(document.fullscreenElement?'退出全屏':'大屏'):document.body.classList.contains('manual-landscape')?'竖屏':'横屏';
    if (!wide) return;
    document.body.classList.remove('manual-landscape');
    document.body.classList.add('raiden-wide');
    var shell = document.querySelector('.console-shell');
    var frame = document.querySelector('.screen-frame');
    var width = Math.max(120, Math.min(shell.clientWidth - (shell.clientWidth >= 800 ? 420 : 200), (shell.clientHeight - 190) * 0.75));
    frame.style.width = Math.floor(width) + 'px';
    if (window.paintWholeConsole) window.paintWholeConsole(true);
  }
  document.querySelector('[data-action="orientation"]').addEventListener('click',function(event){if(!desktop.matches)return;event.preventDefault();event.stopImmediatePropagation();tools.querySelector('button').click();},true);
  window.addEventListener('resize', layout);
  document.addEventListener('fullscreenchange', layout);
  if (desktop.addEventListener) desktop.addEventListener('change', layout);
  else desktop.addListener(layout);
  document.addEventListener('dblclick',function(event){event.preventDefault();},{passive:false});
  layout();
})();
