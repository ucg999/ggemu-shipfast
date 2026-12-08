const canvas=document.getElementById('canvas'),statusLine=document.getElementById('status');
const buttons=[...document.querySelectorAll('[data-code]')],held=new Map();
const game=window.__arcadeGame={loaded:false,paused:false,lastInput:0};
let nextCoin=0;
const physicalHeld=new Map();
buttons.forEach(button=>button.disabled=true);
function pulse(code,key,internal=false,duration=120){
 if(!internal&&!window.klxyj104cnWallet?.canPlay())return false;
 if(!internal&&window.klxyj104cnSessionClosing&&window.klxyj104cnNative?.read()?.bet===0)return false;
 if(!game.loaded||game.paused)return false;
 if(code==='Digit5'){if(performance.now()<nextCoin)return false;nextCoin=performance.now()+250;}
 canvas.focus();game.lastInput=performance.now();
 const keyCode=key.toUpperCase().charCodeAt(0),event={code,key,keyCode,which:keyCode,bubbles:true,cancelable:true};
 if(held.has(code))clearTimeout(held.get(code));else canvas.dispatchEvent(new KeyboardEvent('keydown',event));
 held.set(code,setTimeout(()=>{canvas.dispatchEvent(new KeyboardEvent('keyup',event));held.delete(code);},code==='Digit5'?50:duration));
 return true;
}
buttons.filter(button=>button.textContent!=='押注').forEach(button=>button.onclick=()=>pulse(button.dataset.code,button.dataset.key));
window.klxyj104cnPulse=pulse;
window.klxyj104cnReleaseInputs=()=>{
 const releases=new Map(physicalHeld);
 for(const [code,timer] of held){clearTimeout(timer);const key=code.replace(/^(Key|Digit)/,'').toLowerCase();releases.set(code,{key,keyCode:key.toUpperCase().charCodeAt(0)});}
 held.clear();physicalHeld.clear();
 for(const [code,{key,keyCode}] of releases)canvas.dispatchEvent(new KeyboardEvent('keyup',{code,key,keyCode,which:keyCode,bubbles:true,cancelable:true}));
};
window.addEventListener('keyup',event=>physicalHeld.delete(event.code),true);
window.addEventListener('keydown',event=>{
 if(!event.isTrusted)return;
 const allowed=['Digit1','KeyM','KeyA','KeyS'];
 if(event.code==='Digit5'||event.code==='Digit4'){
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)void (event.code==='Digit5'?window.klxyj104cnWallet?.deposit():window.klxyj104cnWallet?.cashout());return;
 }
 if(!allowed.includes(event.code)||!window.klxyj104cnWallet?.canPlay()||(window.klxyj104cnSessionClosing&&window.klxyj104cnNative?.read()?.bet===0)){event.preventDefault();event.stopImmediatePropagation();return;}
 physicalHeld.set(event.code,{key:event.key,keyCode:event.keyCode});game.lastInput=performance.now();
},true);
const betButton=buttons.find(button=>button.textContent==='押注');
function releaseBet(){
 const timer=held.get('KeyM');
 if(!timer)return;
 clearTimeout(timer);held.delete('KeyM');
 canvas.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyM',key:'m',keyCode:77,which:77,bubbles:true,cancelable:true}));
}
betButton.addEventListener('pointerdown',event=>{
 if(event.button!==0||!window.klxyj104cnWallet?.canPlay())return;
 event.preventDefault();pulse('KeyM','m',false,60000);
});
window.addEventListener('pointerup',releaseBet);
window.addEventListener('pointercancel',releaseBet);
window.addEventListener('blur',releaseBet);
betButton.addEventListener('click',event=>{if(event.detail===0)pulse('KeyM','m');});
function fail(error){statusLine.textContent='加载失败：'+(error.message||error);console.error(error);}
(async()=>{
 const wasmBinary=await ArcadeCoreCache.compile('core.bin','1a515a8ae6229ce6e8a4b28a8ae6779d98e4b45e683e03517a34111032b9bb95');
 window.Module={canvas,onKlxyjFrame:(ptr,length)=>window.klxyj104cnNative.frame(ptr,length),arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,onAbort:fail,
  instantiateWasm(imports,receive){ArcadeCoreCache.instantiate(wasmBinary,imports).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   const rom=await fetch('klxyj104cn.zip');if(!rom.ok)throw Error('ROM下载失败');FS.writeFile('/klxyj104cn.zip',new Uint8Array(await rom.arrayBuffer()));
   const settings=await fetch('klxyj-default-99-90.nv');if(!settings.ok)throw Error('默认设置下载失败');
   const nvram=new Uint8Array(await settings.arrayBuffer());if(nvram.length!==32768)throw Error('默认设置无效');
   FS.mkdirTree('/nvram/klxyj104cn');FS.writeFile('/nvram/klxyj104cn/nvram',nvram);
   const result=callMain(['klxyj104cn','-rompath','/','-nvram_directory','/nvram','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments()]);
   if(result)throw Error('核心退出 '+result);
   game.loaded=true;buttons.forEach(button=>button.disabled=false);statusLine.textContent='';
   ArcadePower.start({module:Module,game,isBusy:()=>held.size>0});canvas.focus();
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='core-wallet.js';script.onerror=()=>fail(Error('核心脚本下载失败'));document.head.append(script);
})().catch(fail);
