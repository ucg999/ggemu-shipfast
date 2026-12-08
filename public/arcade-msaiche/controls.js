(()=>{
 'use strict';
 const status=document.getElementById('status'),autoButton=document.querySelector('[data-bit="15"]'),dialog=document.getElementById('auto-options');
 const label=document.createElement('span');label.className='auto-label';label.textContent='自动';autoButton.append(label);
 let active=false,generation=0,remaining=0,holdTimer=null,holdButton=null,holdGeneration=0;
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const state=()=>({credit:window.Module?.msaicheCredit,active:window.Module?.msaicheActive,collect:window.Module?.msaicheCollect,special:!!window.msaicheLeds&&(window.msaicheLeds[1]===0||window.msaicheLeds[13]===0),bets:Array.from({length:8},(_,i)=>Number(document.getElementById('bet'+i).dataset.value)||0)});
 const ready=()=>window.MsaicheWallet?.canPlay()&&window.Module&&!Module.msaicheBooting&&!document.hidden;
 function releaseHold(){clearTimeout(holdTimer);holdTimer=null;holdButton=null;holdGeneration++;}
 function stop(message='已停止自动，本局可继续手动操作'){
  const wasActive=active;active=false;generation++;label.textContent='自动';autoButton.setAttribute('aria-label','自动转动');if(wasActive)status.textContent=message;
 }
 async function pulse(bit,down=100,gap=100){if(bit===8&&!window.MsaicheWallet.canStart())throw Error('请登录后继续');if(!ready())throw Error('请保持游戏页面可见');{const audio=window.jsmame_web_audio,context=audio?.get_context?.();if(context?.state==='suspended'){audio.flush?.();context.resume()?.catch(()=>{});}}const mask=1<<bit;Module.msaicheInput=(Module.msaicheInput||0)|mask;try{await sleep(down);}finally{Module.msaicheInput&=~mask;}await sleep(gap);}
 async function until(test,id,timeout=120000){const deadline=performance.now()+timeout;while(!test()){if(!active||id!==generation)throw Error('stopped');if(!ready())throw Error('页面已暂停自动转动');if(performance.now()>deadline)throw Error('原机尚未确认本局结束，自动已停止');await sleep(60);}if(!active||id!==generation)throw Error('stopped');}
 async function run(count){
  if(!ready())return;
  const initial=state(),cost=initial.bets.reduce((a,b)=>a+b,0);
  if(typeof initial.active!=='boolean'){status.textContent='请刷新加载最新核心后再试';return;}
  if(initial.active||initial.collect){status.textContent='请先完成本局并收分，再开启自动';return;}
  if(!Number.isInteger(initial.credit)||initial.credit<0){status.textContent='原机余额尚未确认，请稍后重试';return;}
  if(cost<1){status.textContent='请先选择押注，再开启自动';return;}
  releaseHold();active=true;const id=++generation;remaining=count;let completed=0;
  label.textContent='停止';autoButton.setAttribute('aria-label','停止自动转动');
  try{
   while(active&&id===generation&&remaining>0){
    if(completed>0&&state().credit<cost){stop('游戏余分不足，自动已停止');return;}
    status.textContent='自动剩余 '+remaining+' 次';
    await pulse(8);
    await until(()=>state().active||state().collect,id,4000);
    await until(()=>!state().active||state().collect,id);
    if(state().special){stop('进入特殊奖励，自动已暂停，请手动操作');return;}
    if(state().collect){await pulse(8);await until(()=>!state().active&&!state().collect,id,5000);}
    remaining--;completed++;status.textContent='自动剩余 '+remaining+' 次';
    await sleep(250);
   }
   if(id===generation){active=false;label.textContent='自动';autoButton.setAttribute('aria-label','自动转动');status.textContent='自动转动完成，共 '+completed+' 次';}
  }catch(error){if(id===generation&&active)stop(error.message==='stopped'?'已停止自动':error.message);}
 }
 autoButton.onclick=()=>{releaseHold();if(active){stop();return;}if(ready())dialog.showModal();};
 document.getElementById('auto-cancel').onclick=()=>dialog.close();
 document.getElementById('auto-go').onclick=()=>{const count=Number(document.getElementById('auto-count').value);dialog.close();if([1,10,20,50,100].includes(count))void run(count);};
 for(const button of document.querySelectorAll('[data-bit]')){
  const bit=Number(button.dataset.bit);
  if(bit<8){
   button.onclick=event=>{if(event.detail===0&&!button.disabled&&ready()){stop();void pulse(bit);}};
   button.oncontextmenu=event=>event.preventDefault();
   button.addEventListener('pointerdown',event=>{
    if(event.button!==0||button.disabled||!ready())return;
    event.preventDefault();stop();releaseHold();status.textContent='';holdButton=button;const heldSince=performance.now(),gesture=holdGeneration;button.setPointerCapture(event.pointerId);
    const press=async()=>{if(gesture!==holdGeneration||holdButton!==button||button.disabled||!ready())return;const amount=state().bets[bit];await pulse(bit,...window.MaryPace.holdPulse(amount));if(gesture===holdGeneration&&holdButton===button)holdTimer=setTimeout(press,window.MaryPace.holdDelay(performance.now()-heldSince,state().bets[bit]));};
    void pulse(bit,80,40);holdTimer=setTimeout(press,550);
   });
   for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,releaseHold);
  }else if(bit!==15){for(const event of ['pointerdown','click'])button.addEventListener(event,()=>{releaseHold();stop();},true);}
 }
 window.addEventListener('pointerup',releaseHold);window.addEventListener('pointercancel',releaseHold);
 window.addEventListener('blur',()=>{releaseHold();stop();if(window.Module)Module.msaicheInput=0;});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){window.jsmame_web_audio?.flush?.();releaseHold();stop();if(window.Module)Module.msaicheInput=0;}});
})();
