(() => {
  'use strict';
  const exit=document.getElementById('exit-game'),status=document.getElementById('account-status');
  let sawBet=false,finished=false,settling=false,leaving=false,done=false,stableSince=0,lastCredit=null,failed=false;
  function requestExit(){
    leaving=true;failed=false;window.sdmg2pSessionClosing=true;
    status.textContent='本局结束后退光游戏币并退出';void tick();
  }
  exit.onclick=requestExit;
  window.addEventListener('keydown',event=>{
    if(window.sdmg2pSessionClosing&&event.isTrusted&&(event.code==='Digit3'||event.code==='Digit5'||(finished&&event.code==='Digit1'))){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  async function tick(){
    const wallet=window.sdmg2pWallet,value=window.sdmg2pNative?.read();
    if(done||settling||failed||!wallet?.state().ready||!value)return;
    if(wallet.state().busy)return;
    if(value.bet>0){if(value.stage>=5&&value.inserted>0)sawBet=true;stableSince=0;return;}
    if(sawBet){finished=true;sawBet=false;}
    const state=wallet.state(),switching=state.browserRound&&!!state.memberId&&state.browserCoins===0;
    if(state.busy)return;
    if(!leaving&&!(switching&&finished)&&!(finished&&state.guest&&!window.UcgMemberAccess?.member&&window.UcgCoinTrial?.remaining('sdmg2p')===0))return;
    window.sdmg2pSessionClosing=true;
    if((window.__arcadeGame.paused&&!window.sdmg2pNative?.settlingAtBoundary)||document.hidden||document.querySelector('dialog[open]')||state.busy){stableSince=0;return;}
    if(!stableSince||lastCredit!==value.credit){stableSince=Date.now();lastCredit=value.credit;return;}
    if(Date.now()-stableSince<1500)return;
    settling=true;
    try{
      status.textContent='正在退回全部余币…';
      await wallet.settle();
      void window.sdmg2pSyncRanks?.();
      if(leaving){done=true;location.replace('/zh-CN/mahjong');return;}
      if(switching){finished=false;stableSince=0;window.sdmg2pSessionClosing=false;window.sdmg2pNative?.resumeBoundary();status.textContent='本局已结清，投币优先使用浏览器游戏币，不足时使用账号游戏币';}
      else{done=true;status.textContent='5局游客试玩已结束，余币已退回，登录账号后可继续玩';exit.textContent='退出游戏';exit.onclick=()=>location.replace('/zh-CN/mahjong');}
    }catch(error){failed=true;status.textContent=error.message+'；点击退币退出重试';}
    finally{settling=false;}
  }
  setInterval(()=>void tick(),250);
  history.pushState({sdmg2pSession:true},'',location.href);
  window.addEventListener('popstate',()=>{history.pushState({sdmg2pSession:true},'',location.href);requestExit();});
})();
