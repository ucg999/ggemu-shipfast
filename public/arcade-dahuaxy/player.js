const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status');
const game=window.__arcadeGame={loaded:false,paused:false};
const buttons=[...document.querySelectorAll('[data-code],#history')];buttons.forEach(b=>b.disabled=true);
const keyCodes={Control:17,Alt:18,' ':32,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39};
const inputBits={Digit5:4,Digit1:8,ArrowUp:16,ArrowDown:32,ArrowLeft:64,ArrowRight:128,ControlLeft:256,AltLeft:512,Space:1024,Digit4:2048,Digit0:4096};
function send(code,key,type){const bit=inputBits[code];if(!bit||!window.Module)return;Module.dahuaxyInputMask=type==='keydown'?(Module.dahuaxyInputMask||0)|bit:(Module.dahuaxyInputMask||0)&~bit;}
function pulse(code,key){if(['ControlLeft','AltLeft','Space','Digit1'].includes(code)&&!window.dahuaxyNative?.read()?.bet&&!window.UcgCoinTrial?.check('dahuaxy'))return;if(!game.loaded||game.paused||!window.dahuaxyWallet?.canPlay())return;canvas.focus();window.jsmame_web_audio?.get_context?.()?.resume()?.catch(()=>{});send(code,key,'keydown');setTimeout(()=>send(code,key,'keyup'),35);}
window.dahuaxyPulse=async(code,key,duration=120)=>{send(code,key,'keydown');await new Promise(r=>setTimeout(r,duration));send(code,key,'keyup');};
window.dahuaxyReleaseInputs=()=>{if(window.Module)Module.dahuaxyInputMask=0;};
buttons.forEach(b=>b.onclick=()=>pulse(b.dataset.code,b.dataset.key));
const historyButton=document.getElementById('history');let historyOpen=false;
function setHistory(open){if(!game.loaded)return;historyOpen=open;send('ArrowUp','ArrowUp',open?'keydown':'keyup');historyButton.setAttribute('aria-pressed',String(open));historyButton.textContent=open?'返回游戏':'查往期得奖记录';}
historyButton.onclick=()=>setHistory(!historyOpen);
const heldBetButtons=new Set();
for(const button of buttons.filter(b=>['ControlLeft','AltLeft','Space'].includes(b.dataset.code))){
 let timer=null,pointer=null,suppressClick=false;
 const stop=()=>{clearTimeout(timer);timer=null;pointer=null;heldBetButtons.delete(stop);send(button.dataset.code,button.dataset.key,'keyup');};
 const allowed=()=>!button.disabled&&game.loaded&&!game.paused&&!document.hidden&&window.dahuaxyWallet?.canPlay()&&!window.dahuaxySessionClosing;
 button.addEventListener('pointerdown',event=>{
  if(event.button!==0||pointer!==null||!allowed())return;
  event.preventDefault();suppressClick=true;pointer=event.pointerId;
  button.setPointerCapture?.(pointer);heldBetButtons.add(stop);pulse(button.dataset.code,button.dataset.key);
  const repeat=()=>{if(!allowed()){stop();return;}pulse(button.dataset.code,button.dataset.key);timer=setTimeout(repeat,120);};
  timer=setTimeout(repeat,350);
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,event=>{if(event.pointerId===pointer)stop();});
 button.onclick=event=>{if(suppressClick&&event.detail!==0){suppressClick=false;return;}suppressClick=false;pulse(button.dataset.code,button.dataset.key);};
}
const releaseHeldBets=()=>{for(const stop of [...heldBetButtons])stop();};
const releaseAllInputs=window.dahuaxyReleaseInputs;
window.dahuaxyReleaseInputs=()=>{releaseHeldBets();releaseAllInputs();};
window.addEventListener('blur',releaseHeldBets);
window.addEventListener('pagehide',releaseHeldBets);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseHeldBets();});

window.dahuaxyUpdateBetStep=state=>{
 const current=document.getElementById('bet-step-current');
 const label=state?.randomBet?'×?':'×'+(state?.betStep||1);
 if(current&&current.textContent!==label)current.textContent=label;
};
let payoutBusy=false;
async function requestPayout(){
 if(!game.loaded||game.paused||payoutBusy)return;
 if(historyOpen)setHistory(false);
 const state=Module.dahuaxyState;
 if(!state||state.credit<0){statusLine.textContent='原机正在准备，请稍后再退分';return;}
 if(!state.credit&&!state.bet){statusLine.textContent='当前没有可退余分';return;}
 payoutBusy=true;buttons.forEach(b=>b.disabled=true);statusLine.textContent='正在申请原机退分…';
 try{
  if(state.bet>0){
   statusLine.textContent='正在向原机申请取消可撤回的押注…';
   send('Digit1','1','keydown');await new Promise(r=>setTimeout(r,200));send('Digit1','1','keyup');
   const cancelDeadline=performance.now()+1200;
   while(Module.dahuaxyState?.bet>0&&performance.now()<cancelDeadline)await new Promise(r=>setTimeout(r,50));
   if(Module.dahuaxyState?.bet>0){statusLine.textContent='本局已开始，原机暂不能取消押注。请等开奖结束后再退分。';return;}
  }
  statusLine.textContent='正在申请原机退分…';
  send('Digit4','4','keydown');await new Promise(r=>setTimeout(r,350));send('Digit4','4','keyup');
  const deadline=performance.now()+8000;
  while(performance.now()<deadline){
   const current=Module.dahuaxyState?.credit;
   if(current===0){statusLine.textContent='退分完成，原机余分已清零';return;}
   if(current>=0&&current<state.credit)statusLine.textContent='原机正在退分，当前余分 '+current;
   await new Promise(r=>setTimeout(r,100));
  }
  statusLine.textContent='原机暂未接受退分，余分仍保留。请等开奖动画结束后重试。';
 }finally{send('Digit1','1','keyup');send('Digit4','4','keyup');payoutBusy=false;buttons.forEach(b=>b.disabled=false);}
}
window.dahuaxyOriginalPayout=requestPayout;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&historyOpen)setHistory(false)});
window.addEventListener('blur',()=>{if(historyOpen)setHistory(false)});
window.addEventListener('keydown',e=>{if(e.isTrusted&&inputBits[e.code]){e.preventDefault();if(e.code==='Digit4'||e.code==='Digit5'){if(!e.repeat)void(e.code==='Digit4'?window.dahuaxyWallet?.cashout():window.dahuaxyWallet?.deposit());return;}if(['ControlLeft','AltLeft','Space','Digit1'].includes(e.code)&&!window.dahuaxyNative?.read()?.bet&&!window.UcgCoinTrial?.check('dahuaxy'))return;if(!payoutBusy&&window.dahuaxyWallet?.canPlay())send(e.code,e.key,'keydown')}},true);
window.addEventListener('keyup',e=>{if(e.isTrusted&&inputBits[e.code]){e.preventDefault();if(e.code!=='Digit4')send(e.code,e.key,'keyup')}},true);
window.addEventListener('blur',()=>{if(window.Module)Module.dahuaxyInputMask=0});
document.addEventListener('visibilitychange',()=>{if(!game.loaded)return;game.paused=document.hidden;if(game.paused){Module.pauseMainLoop();window.jsmame_web_audio?.get_context?.()?.suspend()?.catch(()=>{});}else {Module.resumeMainLoop();Module.startArcadeClock?.()}});
function fail(e){statusLine.textContent='加载失败：'+e.message;console.error(e)}
window.addEventListener('error',e=>fail(Error(e.message)));
window.addEventListener('unhandledrejection',e=>fail(e.reason));
(async()=>{
 const core=window.dahuaxyCore;
 const rom=(async()=>{const ticket=await fetch('/api/arcade-rom?game=dahuaxy',{method:'POST',headers:{'X-ROM-Game':'dahuaxy'}}).then(r=>r.json());const r=await fetch(ticket.url);if(!r.ok)throw Error('游戏资源授权失效');return new Uint8Array(await r.arrayBuffer())})();core.catch(()=>{});rom.catch(()=>{});
 window.Module={canvas,onDahuaxyFrame:()=>window.dahuaxyNative.frame(),noInitialRun:true,arcadeRenderSize:{width:512,height:384},
 print:console.log,printErr:console.error,onAbort:e=>fail(Error(String(e))),
 instantiateWasm(imports,receive){statusLine.textContent='正在初始化核心…';(async()=>{const r=await core;statusLine.textContent='正在准备游戏核心…';return {instance:await WebAssembly.instantiate(r,imports),module:r}})().then(({instance,module})=>{statusLine.textContent='正在启动原机…';receive(instance,module)}).catch(fail);return{}},
 async onRuntimeInitialized(){try{Module.FS=FS;Module.callMain=callMain;FS.writeFile('/dahuaxy.zip',await rom);const result=callMain(['dahuaxy','-rompath','/','-window','-resolution','512x384','-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl','-throttle','-frameskip','0']);if(result)throw Error('核心退出 '+result);Module.startArcadeClock?.();game.loaded=true;buttons.forEach(b=>b.disabled=false);statusLine.textContent='';document.title='大话西游 V201CN';canvas.focus()}catch(e){fail(e)}}};
 const script=document.createElement('script');script.src='core.js';script.onerror=()=>fail(Error('核心脚本尚未就绪'));document.head.append(script);
})().catch(fail);
