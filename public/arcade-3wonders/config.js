(function () {
  'use strict';
  var tip = document.getElementById('loading-tip');
  var start = document.getElementById('boot');
  window.EJS_player = '#game';
  window.EJS_core = 'fbalpha2012_cps1';
  window.EJS_gameUrl = './roms/3wonders.zip';
  window.EJS_gameName = '3 Wonders';
  window.EJS_gameID = 19910703;
  window.EJS_pathtodata = 'https://cdn.emulatorjs.org/stable/data/';
  window.EJS_language = 'zh-CN';
  window.EJS_disableAutoLang = true;
  window.EJS_startOnLoaded = true;
  var timer;
  window.EJS_onGameStart = function () {
    clearTimeout(timer);
    tip.style.display = 'none';
  };
  start.addEventListener('click', function () {
    start.disabled = true;
    tip.querySelector('p').textContent = '正在载入 CPS1 核心…';
    var loader = document.createElement('script');
    loader.src = window.EJS_pathtodata + 'loader.js';
    function failed() {
      clearTimeout(timer);
      tip.querySelector('p').textContent = '街机启动未完成，请重试';
      start.textContent = '重新加载';
      start.disabled = false;
      start.onclick = function () { location.reload(); };
    }
    loader.onerror = failed;
    timer = setTimeout(failed, 30000);
    document.head.appendChild(loader);
  }, { once: true });
  document.getElementById('orientation').addEventListener('click', function () {
    var rotated = document.body.classList.toggle('manual-landscape');
    this.textContent = rotated ? '竖屏' : '横屏';
  });
})();
