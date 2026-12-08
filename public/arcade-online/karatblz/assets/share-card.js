(function () {
  'use strict';
  var button = document.querySelector('[data-action="share-card"]');
  var status = document.getElementById('share-card-status');
  var busy = false;

  button.addEventListener('click', async function () {
    if (busy) return;
    var api = window.xhs && window.xhs.miniTool;
    if (!api || typeof api.share !== 'function') {
      status.textContent = '请在小红书 9.53 或更新版本的全屏小工具中分享。';
      return;
    }
    status.textContent = '';
    busy = true;
    button.disabled = true;
    try {
      await api.share({ type: 'card' });
    } catch (error) {
      status.textContent = Number(error && error.errCode) === 15503
        ? '今天的分享次数已用完。'
        : '暂时无法打开分享面板，请确认小工具处于全屏。';
    } finally {
      button.disabled = false;
      busy = false;
    }
  });
})();

