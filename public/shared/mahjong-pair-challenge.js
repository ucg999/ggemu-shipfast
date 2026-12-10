(()=>{
 'use strict';
 const config=window.MahjongGameConfig,sdmg=location.pathname.includes('sdmg2641c'),wallet=()=>config?window[config.wallet]:sdmg?window.sdmg641Wallet:window.ougonWallet,native=()=>config?window[config.native]:sdmg?window.sdmg641Native:window.ougonNative;
 const failure=document.getElementById('challenge-failure'),offer=document.getElementById('challenge-offer'),status=document.getElementById('challenge-status');
 let multiplier=1,next=500,idle=true,betBusy=false,settling=false,failed=false,restarting=false;
 const betLimit=sdmg?12:10;
 const effective=()=>Math.min(betLimit,multiplier+(window.pairCards?.snapshot().bonus||0));
 const renderBet=()=>{const label=document.getElementById('challenge-bet-label');if(label)label.textContent=effective()+'分';};
 const reset=()=>{window.sdmg641Streak?.reset();multiplier=1;next=500;renderBet();};
 const scoreTier=score=>sdmg?(score>=500?Math.floor(Math.min(4500,score)/500)+3:score>=300?3:score>=100?2:1):Math.min(10,Math.floor(score/500)+1);
 function blocked(){return !!window.pairCards?.blocked()||!!(window.MahjongSave?.paused||window.MahjongSave?.restoring)||restarting||betBusy||settling||failed||failure.open||offer.open||!!document.getElementById('challenge-rules-dialog')?.open;}
 function canCashout(){return idle&&!failed&&(!config||!native()?.read()?.bet)&&(native()?.read()?.credit||0)>=500;}
 async function settleFailure(){
   if(settling)return;settling=true;
   document.getElementById('challenge-retry').disabled=true;
   try{if(config?.restartOnRetry)await native().wait(()=>!wallet().state().busy,15000);await wallet().forfeit();failed=false;status.textContent='得分已清零，继续挑战需重新投10币。';document.getElementById('challenge-retry').disabled=false;}
   catch(error){status.textContent=error.message+'；点击重试结算';document.getElementById('challenge-retry').disabled=false;}
   finally{settling=false;}
 }
 async function cashout(){
   if(settling||!offer.open||!canCashout())return;settling=true;
   try{await wallet().challengeCashout();window.pairCards?.reset();reset();offer.close();document.getElementById('account-status').textContent='退币成功，继续挑战请重新投10币';}
   catch(error){document.getElementById('challenge-offer-status').textContent=error.message;document.getElementById('account-status').textContent=error.message;}
   finally{settling=false;}
 }
 window.MahjongChallenge={blocked,canCashout,cashout,
   isIdle:()=>idle,refreshBet:renderBet,resetAfterRefund:reset, snapshot(){return{cards:window.pairCards?.snapshot(),version:1,multiplier,next,idle};},
   restore(value){if(value?.version!==1||!Number.isInteger(value.multiplier)||value.multiplier<1||value.multiplier>betLimit||!Number.isInteger(value.next)||value.next<500||value.next%500||typeof value.idle!=='boolean')throw Error('挑战存档信息不完整');multiplier=value.multiplier;next=value.next;idle=value.idle;window.pairCards?.restore(value.cards);renderBet();},
   active(){idle=false;},
   boundary(value){idle=true;if(blocked()||!(wallet()?.state().invested>0))return;
     if(sdmg&&scoreTier(value.credit)>multiplier){multiplier=scoreTier(value.credit);renderBet();}
     if(value.credit<next){window.pairCards?.offer(value);return;}
     document.getElementById('challenge-score').textContent=String(value.credit);
     document.getElementById('challenge-next-multiplier').textContent=String(scoreTier(value.credit));
     const capped=false;
     document.getElementById('challenge-continue').hidden=capped;
     document.getElementById('challenge-next-rule').hidden=capped;
     document.getElementById('challenge-offer-title').textContent=capped?'挑战已达5000分封顶':'可以退币了';
     document.getElementById('challenge-offer-status').textContent=capped?'本次最多退5000游戏币，请退币结算。':'';offer.showModal();
   },
   fail(skip=false){if(failed||failure.open)return;idle=true;if(!skip&&window.pairCards?.offerRevive())return;window.pairCards?.reset();failed=true;idle=true;reset();native().clearChallengeScore();failure.showModal();void settleFailure();},
   bet(pulse){if(blocked()||!idle)return;const selected=()=>{const value=native()?.read();return value?.bet||0;};
     if(!sdmg&&selected()>=multiplier)return;
     betBusy=true;let remaining=sdmg?multiplier:multiplier-selected();
     const step=()=>{if(!idle||failed||failure.open||offer.open||document.hidden||(!sdmg&&selected()>=multiplier)){betBusy=false;return;}pulse();if(--remaining>0)setTimeout(step,160);else setTimeout(()=>{betBusy=false;},140);};step();
   },
   multiplier:effective,betLimit,
 };
 failure.addEventListener('cancel',e=>e.preventDefault());offer.addEventListener('cancel',e=>e.preventDefault());
 document.getElementById('challenge-retry').onclick=async()=>{
   if(!failure.open)return;
   if(failed){void settleFailure();return;}
   if(!sdmg&&!config?.restartOnRetry){failure.close();return;}
   if(restarting||wallet().state().busy)return;
   if(wallet().state().browserCoins<10){status.textContent='浏览币不足10个，请到账号中转出会员币后继续挑战';return;}
   try{sessionStorage.setItem(config?.restartOnRetry?config.driver+'-restart-once':'sdmg641-restart-once','1');restarting=true;document.getElementById('challenge-retry').disabled=true;failure.close();location.reload();}
   catch(error){restarting=false;status.textContent=error.message;failure.showModal();}
 };
 const restartKey=config?.restartOnRetry?config.driver+'-restart-once':'sdmg641-restart-once';
 if((sdmg||config?.restartOnRetry)&&typeof sessionStorage!=='undefined'&&sessionStorage.getItem(restartKey)==='1'){
   sessionStorage.removeItem(restartKey);restarting=true;
   void (async()=>{
     try{
       await native().wait(()=>wallet().state().ready&&!wallet().state().busy&&!window.__arcadeGame?.paused,30000);
       restarting=false;await wallet().deposit();restarting=true;
       if(!wallet().state().invested)return;
       await native().wait(()=>{const value=native().read();return value?.phase===1&&value.credit>0;},10000);
       for(let attempt=0;sdmg&&attempt<4;attempt++){if(native().read()?.phase===2)break;native().pulse('Digit1','1');try{await native().wait(()=>native().read()?.phase===2,700);}catch{}}
       document.getElementById('account-status').textContent='新挑战已重置，已投入10浏览币';
     }catch(error){document.getElementById('account-status').textContent=error.message;}
     finally{restarting=false;}
   })();
 }
 document.getElementById('challenge-continue').onclick=()=>{if(settling)return;const score=native().read().credit;multiplier=scoreTier(score);next=(Math.floor(score/500)+1)*500;renderBet();offer.close();window.pairCards?.offer(native().read());};
 const rules=document.getElementById('challenge-rules-dialog');
 if(rules){document.getElementById('challenge-help').onclick=()=>rules.showModal();document.getElementById('challenge-rules-close').onclick=()=>rules.close();}
 document.getElementById('challenge-cashout').onclick=()=>void cashout();
 renderBet();
})();

