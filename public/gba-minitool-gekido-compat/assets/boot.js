(function () {
  'use strict';
  var welcome = document.getElementById('boot-welcome');
  var status = document.getElementById('boot-status');
  var start = document.getElementById('boot-start');
  var retry = document.getElementById('boot-retry');
  var ready = false;
  function fail(message) {
    if (ready) return;
    status.textContent = message + '。可以重新进入游戏，已保存的存档会保留。';
    start.hidden = true;
    retry.hidden = false;
  }
  var timeout = window.setTimeout(function () { fail('游戏核心加载超时'); }, 15000);
  retry.addEventListener('click', function () { location.reload(); });
  window.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'SCRIPT' || event.error) {
      fail('游戏脚本加载失败');
    }
  }, true);
  window.GekidoBoot = {
    ready: function (initialize) {
      if (typeof window.GameBoyAdvanceIO !== 'function' ||
          typeof window.GameBoyAdvance !== 'function' || !window.GEKIDO_OPEN_BIOS) {
        fail('游戏核心组件未加载完整');
        return;
      }
      ready = true;
      window.clearTimeout(timeout);
      status.textContent = '游戏核心已就绪';
      retry.hidden = true;
      start.hidden = false;
      start.disabled = false;
      start.addEventListener('click', function () {
        start.disabled = true;
        welcome.remove();
        initialize();
      }, {once:true});
    }
  };
})();
