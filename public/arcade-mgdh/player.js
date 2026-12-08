const canvas=document.getElementById('canvas'),status=document.getElementById('status');
window.__arcadeGame={loaded:false,paused:false,lastInput:0};
function pulse(code,key){if(!window.__arcadeGame.loaded||window.__arcadeGame.paused)return;canvas.focus();if(code==='Digit5')window.mgdhNative?.depositStarted();const opts={code,key,location:code.endsWith('Right')?2:code.endsWith('Left')?1:0,bubbles:true,cancelable:true};canvas.dispatchEvent(new KeyboardEvent('keydown',opts));setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',opts)),180);}
window.mgdhPulse=pulse;
for(const button of document.querySelectorAll('[data-code]'))button.onclick=()=>{if(window.mgdhWallet&&!window.mgdhWallet.canPlay())return;pulse(button.dataset.code,button.dataset.key==='Space'?' ':button.dataset.key);};
(()=>{
 const started=performance.now();let reported=false;
 const fail=error=>{console.error(error);window.__arcadeGame.loaded=false;status.textContent='加载失败，请刷新重试：'+error.message;};
 const download=async url=>{const response=await fetch(url);if(!response.ok)throw Error('资源读取失败 '+response.status);return response;};
 const core=ArcadeCoreCache.compile('./core.bin?v=2897b93480db','2897b93480db99d7abeaef88bd5c9aa67d26caa69ecc39e8f6497e2673ba78fb');
 const rom=download('./mgdh.zip?v=c10683ad44fb').then(response=>response.arrayBuffer());
 void core.catch(fail);void rom.catch(fail);
 window.Module={
  canvas,arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,
  print:msg=>console.log(msg),printErr:msg=>{console.error(msg);status.textContent=msg;},onAbort:error=>fail(Error(String(error))),
  onMgdhFrame(ptr,len){window.mgdhNative?.frame(ptr,len);if(!reported&&window.mgdhNative?.read()){reported=true;console.info('[MGDH load] native ready ms',Math.round(performance.now()-started));}},
  instantiateWasm(imports,receive){
   void(async()=>{
    const module=await core;return ArcadeCoreCache.instantiate(module,imports);
   })().then(({instance,module})=>receive(instance,module)).catch(fail);
   return {};
  },
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   FS.writeFile('/mgdh.zip',new Uint8Array(await rom));
   status.textContent='';window.__arcadeGame.loaded=true;
   Module.callMain(['mgdh','-rompath','/','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments().map(value=>value==='-nothrottle'?'-throttle':value)]);
   ArcadePower.start({module:Module,game:window.__arcadeGame});
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='./core.js?v=2b66a3a207c8';script.onerror=()=>fail(Error('启动脚本下载失败'));document.head.append(script);
})();

