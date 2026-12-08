(function () {
  'use strict';
  var busy = false, allowedButton = null, exportButton = null, exportUntil = 0;
  function notice(text) {
    var el = document.getElementById('status');
    el.textContent = text; el.style.display = 'block';
    setTimeout(function () { el.style.display = 'none'; }, 3500);
  }
  document.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    if(button && button===exportButton && Date.now()<exportUntil){exportButton=null;return;}
    if (button && button.textContent === '导入存档卡') return;
    if (!button || !button.matches('[data-save-slot],[data-load-slot],.save-card-actions button')) return;
    if (allowedButton === button) { allowedButton = null; return; }
    event.preventDefault(); event.stopImmediatePropagation();
    if (busy) return;
    var mini = window.xhs && window.xhs.miniTool;
    if (!mini || typeof mini.getFollowStatus !== 'function' || typeof mini.followAuthor !== 'function') {
      notice('存读档需要在小红书9.51及以上版本关注作者后使用'); return;
    }
    busy = true;
    mini.getFollowStatus().then(function (result) {
      if (result.follow_status === 1 || result.follow_status === 2) return result;
      if (result.follow_status !== 0) throw new Error('关注状态查询失败，请稍后重试');
      return mini.followAuthor();
    }).then(function (result) {
      if (result.follow_status !== 1 && result.follow_status !== 2) throw new Error('请关注作者后使用存读档');
      if(button.textContent==='导出存档卡'){
        exportButton=button;exportUntil=Date.now()+15000;
        notice('关注验证通过，请再次点击导出存档卡');return;
      }
      allowedButton = button;
      try { button.click(); } finally { allowedButton = null; }
    }).catch(function (error) { notice(error.message || error.errMsg || '未完成关注，请重试'); })
      .then(function () { busy = false; });
  }, true);
})();
