const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status'),held=new Map(),pressedAt=new Map(),releaseTimers=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
const codes={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40};
const eventInit=(code,key)=>({code,key,keyCode:codes[code]||key.toUpperCase().charCodeAt(0),which:codes[code]||key.toUpperCase().charCodeAt(0),bubbles:true});
function release(){for(const [code,key]of held){if(releaseTimers.has(code))continue;releaseTimers.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',eventInit(code,key)));held.delete(code);pressedAt.delete(code);releaseTimers.delete(code);},Math.max(0,80-(performance.now()-pressedAt.get(code)))));}}
window.jbellReleaseInputs=release;
window.jbellPulse=(code,key,internal=false,duration=100)=>{
  if(!game.loaded||game.paused||(!internal&&(!window.jbellWallet?.canPlay()||window.jbellSessionClosing)))return false;
  canvas.focus();game.lastInput=performance.now();canvas.dispatchEvent(new KeyboardEvent('keydown',eventInit(code,key)));setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',eventInit(code,key))),duration);return true;
};
for(const button of document.querySelectorAll('button[data-code]'))button.addEventListener('pointerdown',event=>{
  if(!window.jbellWallet?.canPlay()||(window.jbellSessionClosing&&(!window.jbellNative.read()?.bet||!['Digit1','KeyX','KeyC','KeyV','KeyZ','KeyG'].includes(button.dataset.code))))return;
  event.preventDefault();canvas.focus();game.lastInput=performance.now();const {code,key}=button.dataset;if(releaseTimers.has(code)){clearTimeout(releaseTimers.get(code));releaseTimers.delete(code);}pressedAt.set(code,performance.now());held.set(code,key);canvas.dispatchEvent(new KeyboardEvent('keydown',eventInit(code,key)));
});
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,release);
window.addEventListener('keydown',event=>{
  if(!event.isTrusted)return;
  if(['Digit5','Digit6','Digit4','KeyW','KeyQ'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();if(!event.repeat)void(event.code==='Digit5'?window.jbellWallet?.deposit():['Digit4','KeyW'].includes(event.code)?window.jbellWallet?.cashout():null);return;}
  if(!['Digit1','KeyM','KeyX','KeyC','KeyV','KeyZ','KeyG','KeyD','KeyA','KeyS'].includes(event.code)||!window.jbellWallet?.canPlay()||(window.jbellSessionClosing&&(!window.jbellNative.read()?.bet||!['Digit1','KeyX','KeyC','KeyV','KeyZ','KeyG'].includes(event.code)))){event.preventDefault();event.stopImmediatePropagation();return;}
  game.lastInput=performance.now();
},true);
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
  const wasmBinary=await ArcadeCoreCache.compile('core.bin','d6b3a2c15ba314eac4dbc76021b572acac7f9d9de2f3c23b2b4e78c85a28cbfb');
  const audioCheck=location.hostname==='localhost'&&new URLSearchParams(location.search).has('audio-check');
  let audioCalls=0,audioSamples=0,audioNonzero=0,audioMax=0;
  window.Module={canvas,onArcadePcm:audioCheck?(pointer,count)=>{audioCalls++;for(let i=pointer>>1,end=i+count*2;i<end;i++){const value=Math.abs(HEAP16[i]);audioSamples++;if(value)audioNonzero++;audioMax=Math.max(audioMax,value);}if(audioCalls%120===0)console.info('JBELL_AUDIO '+JSON.stringify({calls:audioCalls,samples:audioSamples,nonzero:audioNonzero,max:audioMax,context:window.jsmame_web_audio?.get_context?.()?.state}));}:undefined,noInitialRun:true,onJbellFrame:(p,n)=>window.jbellNative.frame(p,n),arcadeRenderSize:{width:512,height:384},onAbort:fail,
    instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
    async onRuntimeInitialized(){try{
      Module.FS=FS;Module.callMain=callMain;
      const rom=await fetch('jbell.zip');if(!rom.ok)throw Error('ROM下载失败');FS.writeFile('/jbell.zip',new Uint8Array(await rom.arrayBuffer()));
      const result=callMain(['jbell','-rompath','/','-nvram_directory','/nvram','-window','-resolution','512x384','-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
      if(result)throw Error('核心退出 '+result);game.loaded=true;setTimeout(()=>{document.title='铃儿响叮铛';},100);statusLine.textContent='';ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
    }catch(error){fail(error);}}
  };
  const script=document.createElement('script');script.src='core.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
