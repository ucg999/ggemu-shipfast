const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status'),held=new Map(),pressedAt=new Map(),releaseTimers=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
const codes={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40};
const eventInit=(code,key)=>({code,key,keyCode:codes[code]||key.toUpperCase().charCodeAt(0),which:codes[code]||key.toUpperCase().charCodeAt(0),bubbles:true});
function release(){for(const [code,key]of held){if(releaseTimers.has(code))continue;releaseTimers.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',eventInit(code,key)));held.delete(code);pressedAt.delete(code);releaseTimers.delete(code);},Math.max(0,80-(performance.now()-pressedAt.get(code)))));}}
window.xypmdReleaseInputs=release;
window.xypmdPulse=(code,key,internal=false,duration=100)=>{
  if(!game.loaded||game.paused||(!internal&&(!window.xypmdWallet?.canPlay()||window.xypmdSessionClosing)))return false;
  canvas.focus();game.lastInput=performance.now();canvas.dispatchEvent(new KeyboardEvent('keydown',eventInit(code,key)));setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',eventInit(code,key))),duration);return true;
};
for(const button of document.querySelectorAll('button[data-code]'))button.addEventListener('pointerdown',event=>{
  if(!window.xypmdWallet?.canPlay()||window.xypmdSessionClosing)return;
  event.preventDefault();canvas.focus();game.lastInput=performance.now();const {code,key}=button.dataset;if(releaseTimers.has(code)){clearTimeout(releaseTimers.get(code));releaseTimers.delete(code);}pressedAt.set(code,performance.now());held.set(code,key);canvas.dispatchEvent(new KeyboardEvent('keydown',eventInit(code,key)));
});
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,release);
window.addEventListener('keydown',event=>{
  if(!event.isTrusted)return;
  if(['Digit5','Digit6','Digit4'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)void(event.code==='Digit5'?window.xypmdWallet?.deposit():event.code==='Digit4'?window.xypmdWallet?.cashout():null);return;}
  if(!['Digit1','KeyM','KeyN','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.code)||!window.xypmdWallet?.canPlay()||window.xypmdSessionClosing){event.preventDefault();event.stopImmediatePropagation();return;}
  game.lastInput=performance.now();
},true);
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
  const wasmBinary=await ArcadeCoreCache.compile('core.bin','f5f1a52cef6cd67b3eaaa88dae4ec471e11170cdcb23d5311f915c75b02a4236');
  const audioCheck=location.hostname==='localhost'&&new URLSearchParams(location.search).has('audio-check');
  let audioCalls=0,audioSamples=0,audioNonzero=0,audioMax=0;
  window.Module={canvas,onArcadePcm:audioCheck?(pointer,count)=>{audioCalls++;for(let i=pointer>>1,end=i+count*2;i<end;i++){const value=Math.abs(HEAP16[i]);audioSamples++;if(value)audioNonzero++;audioMax=Math.max(audioMax,value);}if(audioCalls%120===0)console.info('XYPMD_AUDIO '+JSON.stringify({calls:audioCalls,samples:audioSamples,nonzero:audioNonzero,max:audioMax,context:window.jsmame_web_audio?.get_context?.()?.state}));}:undefined,noInitialRun:true,onXypmdFrame:(p,n)=>window.xypmdNative.frame(p,n),arcadeRenderSize:{width:448,height:336},onAbort:fail,
    instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
    async onRuntimeInitialized(){try{
      Module.FS=FS;Module.callMain=callMain;
      const rom=await fetch('xypmd.zip');if(!rom.ok)throw Error('ROM下载失败');FS.writeFile('/xypmd.zip',new Uint8Array(await rom.arrayBuffer()));
      const result=callMain(['xypmd','-rompath','/','-nvram_directory','/nvram','-window','-resolution','448x336','-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
      if(result)throw Error('核心退出 '+result);game.loaded=true;setTimeout(()=>{document.title='幸运跑马地 Super';},100);statusLine.textContent='';ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
    }catch(error){fail(error);}}
  };
  const script=document.createElement('script');script.src='core.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
