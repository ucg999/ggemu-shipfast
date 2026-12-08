(function () {
  'use strict';
  var busy = false, allowedButton = null, exportButton = null, exportUntil = 0;
  function notice(text) {
    var el = document.getElementById('status');
    el.textContent = text; el.style.display = 'block';
    setTimeout(function () { el.style.display = 'none'; }, 3500);
  }
  function localToolPreview() {
    var host = location.hostname;
    var local = location.protocol === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    return local && !(window.xhs && window.xhs.miniTool);
  }
  var followingRequest = null;
  function requireFollowing() {
    if(localToolPreview())return Promise.resolve({follow_status:2,localPreview:true});
    if(followingRequest)return followingRequest;
    var xhs=window.xhs,mini=xhs&&xhs.miniTool;
    if(!mini||typeof mini.getFollowStatus!=='function'||typeof mini.followAuthor!=='function')return Promise.reject(new Error('请在小红书9.51及以上版本关注作者后使用'));
    followingRequest=Promise.resolve().then(function(){
      return xhs.launchOptions||(typeof mini.getLaunchOptions==='function'?mini.getLaunchOptions():null);
    }).then(function(options){
      var version=Number(options&&options.miniToolEnv&&options.miniToolEnv.buildVersion);
      if(!Number.isFinite(version)||Math.floor(version/1000)<9510)throw new Error('请更新小红书至9.51及以上版本后使用');
      return mini.getFollowStatus();
    }).then(function(result){
      if(result&&(result.follow_status===1||result.follow_status===2))return result;
      if(!result||result.follow_status!==0)throw new Error('关注状态查询失败，请稍后重试');
      return mini.followAuthor();
    }).then(function(result){
      if(!result||(result.follow_status!==1&&result.follow_status!==2))throw new Error('请完成关注后再试');
      return result;
    });
    followingRequest=followingRequest.then(function(result){followingRequest=null;return result;},function(error){followingRequest=null;throw error;});
    return followingRequest;
  }
  window.ARCADE_FOLLOW_GATE={isLocalPreview:localToolPreview,requireFollowing:requireFollowing};
  document.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    var cheats = button && button.matches('[data-action="cheats"]');
    if (button && button.matches('[data-action="cheats"],[data-save-slot],[data-load-slot],.save-card-actions button') && localToolPreview()) return;
    if(button && button===exportButton && Date.now()<exportUntil){exportButton=null;return;}
    if (button && button.textContent === '导入存档卡') return;
    if (!button || !button.matches('[data-action="cheats"],[data-save-slot],[data-load-slot],.save-card-actions button')) return;
    if (allowedButton === button) { allowedButton = null; return; }
    event.preventDefault(); event.stopImmediatePropagation();
    if (busy) return;
    busy = true;
    requireFollowing().then(function (result) {
      if(button.textContent==='导出存档卡'){
        exportButton=button;exportUntil=Date.now()+15000;
        notice('关注验证通过，请再次点击导出存档卡');return;
      }
      allowedButton = button;
      try { button.click(); } finally { allowedButton = null; }
    }).catch(function (error) {
      if (error && error.errCode === 20002) notice('未完成关注，可再次点击重试');
      else if (error && error.errCode === 15404) notice('关注操作过于频繁，请稍后重试');
      else notice(error && (error.message || error.errMsg) || '未完成关注，请重试');
    })
      .then(function () { busy = false; });
  }, true);
})();
