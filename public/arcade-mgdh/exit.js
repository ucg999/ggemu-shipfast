(()=>{
 'use strict';
 const button=document.getElementById('cashout-exit'),status=document.getElementById('exit-status');
 let closing=false,settling=false,stable=0,lastCredit=null;
 const lock=value=>{for(const key of ['Digit5','Digit1','Digit3'])for(const el of document.querySelectorAll('[data-code="'+key+'"]'))el.disabled=value;button.disabled=value;};
 async function tick(){
  if(!closing||settling)return;
  const state=window.mgdhNative?.read(),wallet=window.mgdhWallet;
  if(!state||!wallet?.state().ready){status.textContent='正在等待游戏币系统准备…';return;}
  if(state.inHand){stable=0;status.textContent='本局结束后退币退出，请继续完成牌局。';return;}
  if(window.__arcadeGame.paused){stable=0;status.textContent='请关闭排行榜后继续退币。';return;}
  if(wallet.state().busy)return;
  if(state.credit!==lastCredit){lastCredit=state.credit;stable=0;}
  if(++stable<3)return;
  settling=true;status.textContent='正在退回全部游戏币…';
  try{await wallet.cashout();void window.mgdhAccount?.sync().catch(()=>{});location.href='/zh-CN/';}
  catch(error){closing=false;stable=0;lock(false);status.textContent=error.message+'；点击退币退出重试';}
  finally{settling=false;}
 }
 button.onclick=()=>{if(closing)return;closing=true;stable=0;lock(true);void tick();};
 addEventListener('keydown',event=>{if(event.isTrusted&&closing&&['Digit5','Digit1','Digit3'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();}},true);
 window.mgdhExit={get pending(){return closing;}};
 setInterval(()=>void tick(),250);
})();
