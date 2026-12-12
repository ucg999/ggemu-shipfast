(()=>{
 'use strict';
 const exit=document.getElementById('exit-game'),notice=document.getElementById('account-status');
 let leaving=false,settling=false,done=false,stable=0,lastCredit=-1;
 exit.onclick=()=>{leaving=true;stable=0;notice.textContent='本局结束后退回全部余分并退出';};
 setInterval(async()=>{
  if(!leaving||settling||done)return;
  const wallet=window.cjddzspWallet,value=window.cjddzspNative?.read();
  if(!wallet?.state().ready||wallet.state().busy||!value||value.bet||document.hidden||window.__arcadeGame.paused){stable=0;return;}
  if(value.credit!==lastCredit||!stable){lastCredit=value.credit;stable=Date.now();return;}
  if(Date.now()-stable<1000)return;
  settling=true;
  try{await wallet.settle();done=true;location.replace('/zh-CN/mahjong');}
  catch(error){leaving=false;notice.textContent=error.message+'；请重试退币退出';}
  finally{settling=false;}
 },250);
 window.addEventListener('beforeunload',event=>{if(!done&&window.cjddzspWallet?.state().browserRound){event.preventDefault();event.returnValue='';}});
})();
