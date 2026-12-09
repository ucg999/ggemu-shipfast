(()=>{
 'use strict';
 const config=window.MahjongGameConfig,sdmg=location.pathname.includes('sdmg2641c'),wallet=()=>config?window[config.wallet]:sdmg?window.sdmg641Wallet:window.ougonWallet,native=()=>config?window[config.native]:sdmg?window.sdmg641Native:window.ougonNative;
 const failure=document.getElementById('challenge-failure'),offer=document.getElementById('challenge-offer'),status=document.getElementById('challenge-status');
 let multiplier=1,next=500,idle=true,betBusy=false,settling=false,failed=false,restarting=false;
 const effective=()=>Math.min(20,multiplier+(window.tenkaiCards?.snapshot().bonus||0));
 const renderBet=()=>{const label=document.getElementById('challenge-bet-label');if(label)label.textContent=sdmg?'×'+multiplier:'押'+effective()+'分';};
 const reset=()=>{window.sdmg641Streak?.reset();multiplier=1;next=500;renderBet();};
 function blocked(){return !!window.tenkaiCards?.blocked()||!!(window.MahjongSave?.paused||window.MahjongSave?.restoring)||restarting||betBusy||settling||failed||failure.open||offer.open||!!document.getElementById('challenge-rules-dialog')?.open;}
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
   try{await wallet().challengeCashout();window.tenkaiCards?.reset();reset();offer.close();document.getElementById('account-status').textContent='退币成功，继续挑战请重新投10币';}
   catch(error){document.getElementById('challenge-offer-status').textContent=error.message;document.getElementById('account-status').textContent=error.message;}
   finally{settling=false;}
 }
 window.MahjongChallenge={blocked,canCashout,cashout,
   resetAfterRefund:reset,refreshBet:renderBet,
   snapshot(){return{version:1,multiplier,next,idle};},
   restore(value){if(value?.version!==1||!Number.isInteger(value.multiplier)||value.multiplier<1||value.multiplier>(sdmg?12:10)||!Number.isSafeInteger(value.next)||value.next<500||value.next%500||typeof value.idle!=='boolean')throw Error('挑战存档信息不完整');multiplier=1;next=value.next;idle=value.idle;renderBet();},
   active(){idle=false;},
   boundary(value){idle=true;if(blocked()||!(wallet()?.state().invested>0))return;
     if(value.credit<next){window.tenkaiCards?.offer(value);return;}
     document.getElementById('challenge-score').textContent=String(value.credit);
     document.getElementById('challenge-offer-status').textContent='';offer.showModal();
   },
   fail(skipRevive=false){if(failed||failure.open)return;idle=true;if(!skipRevive&&window.tenkaiCards?.offerRevive())return;window.tenkaiCards?.reset();failed=true;reset();native().clearChallengeScore();failure.showModal();void settleFailure();},
   async startAtLimit(pulse){
     if(blocked())return;
     const machine=native(),initial=machine?.read();
     if(!initial)return;
     if(initial.mode!==2){pulse('Digit1','1',true);return;}
     const target=effective(),feedback=document.getElementById('account-status');
     if(initial.bet>target||initial.credit+initial.bet<target){
       feedback.textContent=initial.bet>target?'当前押分已超过上限，未开局':'当前上限为 '+target+' 分，余分不足，未开局';
       return;
     }
     betBusy=true;
     const valid=()=>!document.hidden&&!window.__arcadeGame.paused&&!window.MahjongSave?.restoring&&!window.tenkaiSessionClosing;
     try{
       if(machine.choosingCharacter()){
         pulse('Digit1','1',true);
         await machine.wait(()=>!machine.choosingCharacter()||!valid(),5000);
         if(machine.read()?.mode===8)return;
       }
       let value=machine.read();
       const nativeMinimum=value.credit===1&&value.bet===0&&target===1;
       while(!nativeMinimum&&value.bet<target){
         if(!valid()||value.mode!==2)throw Error('开局已中断');
         const before=value.bet;
         const deadline=performance.now()+6000;
         while(valid()&&machine.read()?.mode===2&&machine.read()?.bet===before){
           if(performance.now()>deadline)throw Error('原机尚未进入押分画面，请稍后按开始');
           pulse('Digit3','3',true);
           await machine.wait(()=>!activeKeys.has('Digit3'),1500);
           const up=machine.frameCount;
           await machine.wait(()=>machine.frameCount>=up+6,1500);
         }
         if(!valid())throw Error('开局已中断');
         value=machine.read();
         if(value?.bet!==before+1||value.mode!==2)throw Error('原机押分未确认，未发牌');
         await machine.wait(()=>!activeKeys.has('Digit3'),1000);
         const released=machine.frameCount;
         await machine.wait(()=>machine.frameCount>=released+3,1000);
       }
       if(!valid()||(!nativeMinimum&&machine.read()?.bet!==target))throw Error('押分已变化，未发牌');
       pulse('Digit1','1',true);
       await machine.wait(()=>machine.read()?.mode===8,6000);
       if(machine.read()?.bet!==target||machine.read()?.rate!==target)throw Error('原机开局押分与上限不一致');
       feedback.textContent='本局押 '+target+' 分';
     }catch(error){feedback.textContent=error.message;}
     finally{betBusy=false;}
   },
   multiplier:effective,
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
 document.getElementById('challenge-continue').onclick=()=>{if(settling)return;const score=native().read().credit;next=(Math.floor(score/500)+1)*500;renderBet();offer.close();window.tenkaiCards?.offer(native().read());};
 const rules=document.getElementById('challenge-rules-dialog');
 if(rules){document.getElementById('challenge-help').onclick=()=>rules.showModal();document.getElementById('challenge-rules-close').onclick=()=>rules.close();}
 document.getElementById('challenge-cashout').onclick=()=>void cashout();
 renderBet();
})();

