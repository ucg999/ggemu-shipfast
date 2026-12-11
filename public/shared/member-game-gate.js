(() => {
  'use strict';
  let started=false,checking=false,panel;
  const access=window.UcgMemberAccess;
  window.addEventListener('ucg-member-access-changed',event=>{window.__UCG_MEMBER_ACCESS__=event.detail||null;});
  window.addEventListener('ucg-member-logout',()=>{if(started)location.reload();});
  function show(message) {
    if(!panel){
      panel=document.createElement('section');
      panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','游戏加载失败');
      panel.style.cssText='position:fixed;inset:0;z-index:2147483000;display:grid;place-content:center;gap:16px;padding:24px;background:#f0f0ed;color:#303236;text-align:center;font:14px system-ui';
      panel.innerHTML='<h1 style="font-size:22px;margin:0">游戏加载失败</h1><p role="status"></p><button type="button" data-retry style="padding:10px 20px">刷新重试</button><a href="/zh-CN/mahjong" style="color:#777;font-size:12px">返回游戏库</a>';
      document.body.append(panel);
      panel.querySelector('[data-retry]').onclick=()=>location.reload();
    }
    panel.querySelector('[role="status"]').textContent=message;
  }
  async function start(account=access.member) {
    if(started)return;started=true;panel?.remove();
    window.__UCG_MEMBER_ACCESS__=account||null;
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/shared/coin-guest-trial.js?v=guest5-1';
      script.onload=resolve;script.onerror=()=>reject(Error('试玩规则加载失败，请刷新重试'));document.head.append(script);
    });
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/shared/coin-guest-native.js?v=guest5-audit2';
      script.onload=resolve;script.onerror=()=>reject(Error('试玩规则加载失败，请刷新重试'));document.head.append(script);
    });
    for(const original of document.querySelectorAll('script[data-member-src]')){
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        for(const attribute of original.attributes){
          if(!['src','type','data-member-src','data-member-type'].includes(attribute.name))script.setAttribute(attribute.name,attribute.value);
        }
        if(original.dataset.memberType)script.type=original.dataset.memberType;
        script.src=original.dataset.memberSrc;script.async=false;
        script.onload=resolve;script.onerror=()=>reject(Error('游戏加载失败，请刷新重试'));
        document.body.append(script);
      });
    }
  }
  async function verify(){
    if(checking)return;checking=true;
    try{
      let inherited;
      try{if(window.parent!==window)inherited=window.parent.__UCG_MEMBER_ACCESS__;}catch{}
      if(inherited?.id)window.__UCG_MEMBER_ACCESS__=inherited;
      await access.check(false);
    }
    catch{ /* Guest loading does not depend on the account service. */ }
    finally{checking=false;}
  }
  for (const href of ['/shared/coin-guest-trial.js?v=guest5-1', '/shared/coin-guest-native.js?v=guest5-audit2']) {
    const hint = document.createElement('link');
    hint.rel = 'preload';
    hint.as = 'script';
    hint.href = href;
    document.head.appendChild(hint);
  }
  for(const original of document.querySelectorAll('script[data-member-src]')){
    const preload=document.createElement('link');preload.rel=original.dataset.memberType==='module'?'modulepreload':'preload';preload.as='script';preload.href=original.dataset.memberSrc;document.head.append(preload);
  }
  function boot(){void verify();void start().catch(error=>show(error.message));}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
