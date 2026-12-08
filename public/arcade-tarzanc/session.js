(() => {
  'use strict';
  const exit=document.createElement('button');exit.type='button';exit.textContent='退币退出';
  document.querySelector('header').append(exit);
  const status=document.querySelector('#account-status');
  let sawBet=false,finished=false,settling=false,leaving=false,stableSince=0,done=false;
  function requestExit(){leaving=true;window.tarzanSessionClosing=true;status.textContent='本局结束后退光游戏币并退出';void tick();}
  exit.onclick=requestExit;
  // Only new wagers are blocked; the current round remains controllable.
  window.addEventListener('keydown',event=>{
    if(window.tarzanSessionClosing&&event.isTrusted&&['Digit3','Digit5'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  window.addEventListener('click',event=>{
    if(window.tarzanSessionClosing&&event.target.closest?.('[data-code="Digit3"],#paid-coin')){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  async function tick(){
    const game=window.tarzanGame,wallet=window.tarzanWallet;
    if(done||!game?.booted||!wallet||settling)return;
    if(game.bet>0){sawBet=true;stableSince=0;return;}
    if(sawBet){finished=true;sawBet=false;}
    const state=wallet.state();
    const switching=state.browserRound&&!!state.memberId;
    if(!leaving&&!(switching&&(finished||!state.invested))&&!(finished&&state.guest&&!window.UcgMemberAccess?.member&&window.UcgCoinTrial?.remaining('tarzanc')===0))return;
    if(!stableSince){stableSince=Date.now();return;}
    if(Date.now()-stableSince<1000||game.paused||document.hidden||state.busy)return;
    window.tarzanSessionClosing=true;settling=true;
    try{
      status.textContent='正在收分并退回全部余币…';
      await wallet.settle();
      finished=false;stableSince=0;
      if(leaving){done=true;location.replace('/zh-CN/mahjong');return;}
      if(switching){window.tarzanSessionClosing=false;status.textContent='浏览器游戏币已退回，下一局使用账号游戏币';}
      else{status.textContent='5局游客试玩已结束，余币已退回，登录账号后可继续玩';exit.textContent='退出游戏';}
    }catch(error){status.textContent=error.message+'；点击退币退出重试';stableSince=Date.now();}
    finally{settling=false;}
  }
  setInterval(()=>void tick(),500);
  // Browser back is a normal exit; forcibly closing the browser still needs recovery.
  history.pushState({tarzanSession:true},'',location.href);
  window.addEventListener('popstate',()=>{history.pushState({tarzanSession:true},'',location.href);requestExit();});
})();
