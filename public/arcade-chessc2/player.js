const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status'),buttons=[...document.querySelectorAll('button[data-code]')],held=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
function release(){for(const [code,key]of held){const init={code,key,keyCode:key.toUpperCase().charCodeAt(0),which:key.toUpperCase().charCodeAt(0),bubbles:true};canvas.dispatchEvent(new KeyboardEvent('keyup',init));}held.clear();}
window.chessc2ReleaseInputs=release;
function pulse(code,key,internal=false,duration=120){if(!game.loaded||game.paused||(!internal&&!window.chessc2Wallet?.canPlay()))return false;if(!internal&&window.chessc2SessionClosing&&window.chessc2Native.read()?.bet===0)return false;canvas.focus();game.lastInput=performance.now();const init={code,key,keyCode:key.toUpperCase().charCodeAt(0),which:key.toUpperCase().charCodeAt(0),bubbles:true};canvas.dispatchEvent(new KeyboardEvent('keydown',init));setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',init)),duration);return true;}
window.chessc2Pulse=pulse;
for(const b of buttons){b.disabled=true;b.addEventListener('pointerdown',e=>{if(!window.chessc2Wallet?.canPlay()||(window.chessc2SessionClosing&&window.chessc2Native.read()?.bet===0))return;e.preventDefault();canvas.focus();game.lastInput=performance.now();const {code,key}=b.dataset;held.set(code,key);canvas.dispatchEvent(new KeyboardEvent('keydown',{code,key,keyCode:key.toUpperCase().charCodeAt(0),which:key.toUpperCase().charCodeAt(0),bubbles:true}));});}
window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);window.addEventListener('blur',release);
window.addEventListener('keydown',e=>{if(!e.isTrusted)return;if(['Digit5','Digit6','KeyW'].includes(e.code)){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&e.code!=='Digit6')void(e.code==='Digit5'?window.chessc2Wallet?.deposit():window.chessc2Wallet?.cashout());return;}if(!['Digit1','KeyM','KeyX','KeyC','KeyV','KeyB'].includes(e.code)||!window.chessc2Wallet?.canPlay()||(window.chessc2SessionClosing&&window.chessc2Native.read()?.bet===0)){e.preventDefault();e.stopImmediatePropagation();return;}game.lastInput=performance.now();},true);
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
 const wasmBinary=await ArcadeCoreCache.compile('core.bin','81c253c794a14d52621f6e1ea98c56416d9638fe55c2bfb979a20b8a97ca9657');
 window.Module={canvas,onChessc2Frame:(p,n)=>window.chessc2Native.frame(p,n),arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,onAbort:fail,
  instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   const rom=await fetch('chessc2.zip');if(!rom.ok)throw Error('ROM下载失败');FS.writeFile('/chessc2.zip',new Uint8Array(await rom.arrayBuffer()));
   const result=callMain(['chessc2','-rompath','/','-nvram_directory','/nvram','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
   if(result)throw Error('核心退出 '+result);
   document.title="象棋挑战赛2";game.loaded=true;statusLine.textContent='';
   ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='core.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
