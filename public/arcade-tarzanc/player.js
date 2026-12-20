'use strict';
const canvas=document.querySelector('#canvas'),status=document.querySelector('#status'),retry=document.querySelector('#retry');
let ready=false;const keys=new Map();
const cumulativeWins=window.createArcadeWins('tarzanc',50);
window.tarzanWins=cumulativeWins;
window.tarzanGame={loaded:false,credit:0,win:0,best:0,played:false,lastInput:0};
function resumeAudio(){if(!tarzanGame.paused&&!document.hidden&&window.jsmame_web_audio)jsmame_web_audio.get_context()?.resume().catch(()=>{});}
function pulse(code,key){
 if(!ready||tarzanGame.paused||(window.tarzanSessionClosing&&['Digit3','Digit5'].includes(code)))return;
 tarzanGame.lastInput=performance.now();
 if(code==='Digit3'&&tarzanGame.credit>0){tarzanGame.played=true;tarzanGame.active=true;}
 resumeAudio();canvas.focus();const opts={code,key,bubbles:true,cancelable:true};
 if(keys.has(code))clearTimeout(keys.get(code));else canvas.dispatchEvent(new KeyboardEvent('keydown',opts));
 keys.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',opts));keys.delete(code);},180));
}
document.querySelectorAll('[data-code]:not([data-code="Digit3"])').forEach(b=>b.onclick=()=>{if(!window.tarzanWalletBusy)pulse(b.dataset.code,b.dataset.key)});
document.addEventListener('pointerdown',resumeAudio);document.addEventListener('keydown',resumeAudio);
function fail(e){ready=false;document.querySelectorAll('[data-code]').forEach(b=>b.disabled=true);status.textContent='加载失败，请重试';retry.hidden=false;console.error(e);}
retry.onclick=()=>location.reload();
async function loadGame(){
 try{
  const wasmBinary=await ArcadeCoreCache.compile('./core.bin','bb5c1a930968a19f00073a287602a5937f14e97b56d0428f77d6d81111ee51f3');
  window.Module={canvas,arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,
   onTarzanFrame(ptr,len){this.ramPtr=ptr;
    const u32=o=>(HEAPU8[ptr+o]|HEAPU8[ptr+o+1]<<8|HEAPU8[ptr+o+2]<<16|HEAPU8[ptr+o+3]<<24)>>>0;
    if(!tarzanGame.booted&&HEAPU8[ptr+0xe95]===100&&HEAPU8[ptr+0xe96]===0){tarzanGame.booted=true;document.querySelectorAll('#paid-coin,#cashout').forEach(b=>b.disabled=false);}
    tarzanGame.credit=u32(0xadc);tarzanGame.win=u32(0xac4);tarzanGame.bet=HEAPU8[ptr+0xbbc]|HEAPU8[ptr+0xbbd]<<8;
    cumulativeWins.sample({credit:tarzanGame.credit,owner:window.tarzanWallet?.rankOwner?.(),blocked:!!window.tarzanDeliverCoins?.busy});
    if(!tarzanGame.credit&&!tarzanGame.bet&&!tarzanGame.win)tarzanGame.active=false;
    if(tarzanGame.active&&tarzanGame.win<=999999)tarzanGame.best=Math.max(tarzanGame.best,tarzanGame.win);
   },
   instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
   print:console.log,printErr:console.warn,onAbort:fail,
   async onRuntimeInitialized(){try{
    const rom=await fetch('./tarzanc.zip');if(!rom.ok)throw Error('ROM download failed');
    Module.FS.writeFile('/tarzanc.zip',new Uint8Array(await rom.arrayBuffer()));Module.FS.mkdir('/cfg');
    Module.FS.writeFile('/cfg/tarzanc.cfg','<?xml version="1.0"?><mameconfig version="10"><system name="tarzanc"><input><port tag=":DSW1" type="DIPSWITCH" mask="14" defvalue="14" value="0" /><port tag=":DSW3" type="DIPSWITCH" mask="16" defvalue="16" value="0" /></input></system></mameconfig>');
    const code=Module.callMain(['tarzanc','-rompath','/','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
    if(code)throw Error('Core exited: '+code);ready=true;tarzanGame.loaded=true;ArcadePower.start({module:Module,game:tarzanGame,isBusy:()=>!!window.tarzanWalletBusy||keys.size>0});status.textContent='';document.querySelectorAll('[data-code]').forEach(b=>b.disabled=false);canvas.focus();
   }catch(e){fail(e);}}
  };
  const s=document.createElement('script');s.src='./core.js';s.onerror=()=>fail(Error('Core script failed'));document.head.append(s);
 }catch(e){fail(e);}
}
loadGame();


window.tarzanDeliverCoins=async function(amount){
 if(!ready||!Module.ramPtr)throw Error('游戏尚未准备好');
 if(!Number.isSafeInteger(amount)||amount<1||amount>100000)throw Error('投币金额无效');
 if(window.tarzanDeliverCoins.busy)throw Error('正在投币，请稍候');
 window.tarzanDeliverCoins.busy=true;
 const before=tarzanGame.credit,at=Module.ramPtr+0xe95;
 // The original ROM caches its 16-bit coin denomination at EE95.
 const denomination=Math.min(amount,1000);
 HEAPU8[at]=denomination&255;HEAPU8[at+1]=denomination>>8;
 try{pulse('Digit5','5');const until=performance.now()+3000;while(performance.now()<until){await new Promise(r=>setTimeout(r,100));if(tarzanGame.credit-before===denomination){
  if(amount!==denomination){
   const ram=new DataView(HEAPU8.buffer);
   for(const offset of [0xadc,0xae0])ram.setUint32(Module.ramPtr+offset,before+amount,true);
   tarzanGame.credit=before+amount;
  }
  return amount;
 }}throw Error('游戏入分未确认，请勿重复投币');}
 finally{HEAPU8[at]=100;HEAPU8[at+1]=0;window.tarzanDeliverCoins.busy=false;}
};

window.tarzanClearReturnedCredits=async function(){
 if(!ready||!Module.ramPtr||tarzanGame.bet||tarzanGame.win)throw Error('请先完成本局并收分');
 // The browser refund receipt is already credited; clear only its idle native balance.
 // Use the same verified credit mirrors as the custom coin delivery adapter.
 const memory=new DataView(HEAPU8.buffer),base=Module.ramPtr,credit=tarzanGame.credit;
 if(memory.getUint32(base+0xadc,true)!==credit||memory.getUint32(base+0xae0,true)!==credit)throw Error('原机余分账目待核对，请重试');
 for(const offset of [0xadc,0xae0])memory.setUint32(base+offset,0,true);
 tarzanGame.credit=0;
 await new Promise(r=>setTimeout(r,150));
 if(tarzanGame.credit!==0)throw Error('原机清退尚未确认，请重试');
};


document.addEventListener('keydown',e=>{if(e.isTrusted&&!window.tarzanWalletBusy){tarzanGame.lastInput=performance.now();if(e.code==='Digit3'&&tarzanGame.credit>0){tarzanGame.played=true;tarzanGame.active=true;}}});

bindArcadeHoldBet(document.querySelector('[data-code="Digit3"]'),()=>pulse('Digit3','3'),()=>ready&&!tarzanGame.paused&&!window.tarzanWalletBusy);
