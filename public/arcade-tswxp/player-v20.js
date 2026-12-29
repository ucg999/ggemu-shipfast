const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status');
const buttons=[...document.querySelectorAll('[data-code]')],held=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
let nextCoin=0;
const physicalHeld=new Map();
buttons.forEach(button=>button.disabled=true);
function pulse(code,key,internal=false){
 if(!internal&&!window.tswxpWallet?.canPlay())return false;
 if(!internal&&window.tswxpSessionClosing&&window.tswxpNative?.read()?.bet===0)return false;
 if(!game.loaded||game.paused)return false;
 if(code==='Digit5'){if(performance.now()<nextCoin)return false;nextCoin=performance.now()+250;}
 canvas.focus();game.lastInput=performance.now();
 const keyCode=key.toUpperCase().charCodeAt(0),event={code,key,keyCode,which:keyCode,bubbles:true,cancelable:true};
 if(held.has(code))clearTimeout(held.get(code));else canvas.dispatchEvent(new KeyboardEvent('keydown',event));
 held.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',event));held.delete(code);},code==='Digit5'?50:120));
 return true;
}
buttons.filter(button=>button.textContent!=='押注').forEach(button=>button.onclick=()=>pulse(button.dataset.code,button.dataset.key));
window.tswxpPulse=pulse;
window.tswxpReleaseInputs=()=>{
 const releases=new Map(physicalHeld);
 for(const [code,timer] of held){clearTimeout(timer);const key=code.replace(/^(Key|Digit)/,'').toLowerCase();releases.set(code,{key,keyCode:key.toUpperCase().charCodeAt(0)});}
 held.clear();physicalHeld.clear();
 for(const [code,{key,keyCode}] of releases)canvas.dispatchEvent(new KeyboardEvent('keyup',{code,key,keyCode,which:keyCode,bubbles:true,cancelable:true}));
};
window.addEventListener('keyup',event=>physicalHeld.delete(event.code),true);
window.addEventListener('keydown',event=>{
 if(!event.isTrusted)return;
 const allowed=['Digit1','KeyM','KeyX','KeyC','KeyV','KeyB','KeyN','KeyS'];
 if(event.code==='Digit5'||event.code==='Digit4'){
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)void (event.code==='Digit5'?window.tswxpWallet?.deposit():window.tswxpWallet?.cashout());return;
 }
 if(!allowed.includes(event.code)||!window.tswxpWallet?.canPlay()||(window.tswxpSessionClosing&&window.tswxpNative?.read()?.bet===0)){event.preventDefault();event.stopImmediatePropagation();return;}
 physicalHeld.set(event.code,{key:event.key,keyCode:event.keyCode});game.lastInput=performance.now();
},true);
bindArcadeHoldBet(buttons.find(button=>button.textContent==='押注'),()=>pulse('KeyM','m'),()=>game.loaded&&!game.paused&&!!window.tswxpWallet?.canPlay());
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
 const protectedRom=(async()=>{
  const access=await fetch('/api/arcade-rom',{method:'POST',credentials:'same-origin',headers:{'X-ROM-Game':'tswxp'}});
  if(!access.ok)throw Error(access.status===429?'加载过于频繁，请稍后再试':'无法取得游戏加载凭证');
  const {url}=await access.json();
  const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw Error('游戏加载凭证失效，请刷新重试');
  return new Uint8Array(await response.arrayBuffer());
 })();
 protectedRom.catch(()=>{});
 // Clean V101CN operator profile: lowest overall setting 92, double-up 94, low variance.
 const [settings,wasmBinary]=await Promise.all([
  fetch('settings-92.bin').then(async response=>{
   if(!response.ok)throw Error('原机设置加载失败');
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.length!==32768||bytes[0x19c6]!==0||bytes[0x1cd4]!==92||bytes[0x1d34]!==0||bytes[0x19c8]!==4||bytes.slice(0x278,0x280).some(Boolean))throw Error('原机设置无效');
   return bytes;
  }),
  ArcadeCoreCache.compile('core-wallet.bin','477103a162b14081b353d1f5d8ae32f94185c2f4c14c2eba680b1a763e9d6c28')]);
 window.Module={canvas,onTswxpFrame:(ptr,length)=>window.tswxpNative.frame(ptr,length),arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,onAbort:fail,
  instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   FS.writeFile('/tswxp.zip',await protectedRom);
   FS.mkdirTree('/nvram/tswxp');FS.writeFile('/nvram/tswxp/nvram',settings);
   const result=callMain(['tswxp','-rompath','/','-nvram_directory','/nvram','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
   if(result)throw Error('核心退出 '+result);
   game.loaded=true;buttons.forEach(button=>button.disabled=false);statusLine.textContent='';
   ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='core-wallet.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
