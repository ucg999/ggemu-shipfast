const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status');
const buttons=[...document.querySelectorAll('[data-code]')],held=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
let nextCoin=0;
buttons.forEach(button=>button.disabled=true);
function pulse(code,key,internal=false){
 if(!internal&&!window.tswxpWallet?.canPlay())return;
 if(window.tswxpSessionClosing&&window.tswxpNative?.read()?.bet===0)return;
 if(!game.loaded||game.paused)return;
 if(code==='Digit5'){if(performance.now()<nextCoin)return;nextCoin=performance.now()+250;}
 canvas.focus();game.lastInput=performance.now();
 const keyCode=key.toUpperCase().charCodeAt(0),event={code,key,keyCode,which:keyCode,bubbles:true,cancelable:true};
 if(held.has(code))clearTimeout(held.get(code));else canvas.dispatchEvent(new KeyboardEvent('keydown',event));
 held.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',event));held.delete(code);},code==='Digit5'?50:120));
}
buttons.filter(button=>button.textContent!=='押注').forEach(button=>button.onclick=()=>pulse(button.dataset.code,button.dataset.key));
window.tswxpPulse=pulse;
window.addEventListener('keydown',event=>{
 if(!event.isTrusted)return;
 const allowed=['Digit1','KeyM','KeyX','KeyC','KeyV','KeyB','KeyN','KeyS'];
 if(event.code==='Digit5'||event.code==='Digit4'){
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)void (event.code==='Digit5'?window.tswxpWallet?.deposit():window.tswxpWallet?.cashout());return;
 }
 if(!allowed.includes(event.code)||!window.tswxpWallet?.canPlay()||(window.tswxpSessionClosing&&window.tswxpNative?.read()?.bet===0)){event.preventDefault();event.stopImmediatePropagation();return;}
 game.lastInput=performance.now();
},true);
bindArcadeHoldBet(buttons.find(button=>button.textContent==='押注'),()=>pulse('KeyM','m'),()=>game.loaded&&!game.paused&&!!window.tswxpWallet?.canPlay());
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
 const response=await fetch('core-wallet.bin',{cache:'no-store'});if(!response.ok)throw Error('核心下载失败');
 const wasmBinary=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 window.Module={canvas,onTswxpFrame:(ptr,length)=>window.tswxpNative.frame(ptr,length),arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,onAbort:fail,
  instantiateWasm(imports,receive){WebAssembly.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   const rom=await fetch('tswxp.zip');if(!rom.ok)throw Error('ROM下载失败');FS.writeFile('/tswxp.zip',new Uint8Array(await rom.arrayBuffer()));
   const result=callMain(['tswxp','-rompath','/','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
   if(result)throw Error('核心退出 '+result);
   game.loaded=true;buttons.forEach(button=>button.disabled=false);statusLine.textContent='';
   ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='core-wallet.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
