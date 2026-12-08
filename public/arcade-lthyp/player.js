const canvas=document.getElementById('canvas'),status=document.getElementById('status');
window.__arcadeGame={loaded:false,paused:false,lastInput:0};
for(const button of document.querySelectorAll('[data-code]'))button.disabled=true;
function pulse(code,key){if(!window.__arcadeGame.loaded||window.__arcadeGame.paused)return;canvas.focus();const opts={code,key,location:code.endsWith('Right')?2:code.endsWith('Left')?1:0,bubbles:true,cancelable:true};canvas.dispatchEvent(new KeyboardEvent('keydown',opts));setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',opts)),180);}
window.lthypPulse=pulse;
for(const button of document.querySelectorAll('[data-code]'))button.onclick=()=>{if(window.lthypWallet&&!window.lthypWallet.canPlay())return;pulse(button.dataset.code,button.dataset.key==='Space'?' ':button.dataset.key);};
(()=>{

 const fail=error=>{console.error(error);window.__arcadeGame.loaded=false;status.textContent='加载失败，请刷新重试：'+error.message;};
 const download=async url=>{const response=await fetch(url);if(!response.ok)throw Error('资源读取失败 '+response.status);return response;};
 const core=ArcadeCoreCache.compile('./core.bin?v=801725697b95','801725697b95a265b937e75499183734259681d950903ef1f38e914be4addfb4');
 const rom=download('./lthyp.zip?v=6dc1116937bf').then(response=>response.arrayBuffer());
 void core.catch(fail);void rom.catch(fail);
 window.Module={
  canvas,arcadeRenderSize:ArcadePower.renderSize,noInitialRun:true,
  print:msg=>console.log(msg),printErr:msg=>{console.error(msg);status.textContent=msg;},onAbort:error=>fail(Error(String(error))),
  onLthypFrame(ptr,len){window.lthypNative?.frame(ptr,len);},
  instantiateWasm(imports,receive){
   void(async()=>{
    const module=await core;return ArcadeCoreCache.instantiate(module,imports);
   })().then(({instance,module})=>receive(instance,module)).catch(fail);
   return {};
  },
  async onRuntimeInitialized(){try{
   Module.FS=FS;Module.callMain=callMain;
   FS.writeFile('/lthyp.zip',new Uint8Array(await rom));
   status.textContent='';window.__arcadeGame.loaded=true;for(const button of document.querySelectorAll('[data-code]'))button.disabled=false;
   Module.callMain(['lthyp','-rompath','/','-window','-resolution',ArcadePower.resolution,'-video','soft','-skip_gameinfo','-noplugins','-keyboardprovider','sdl',...ArcadePower.arguments().map(value=>value==='-nothrottle'?'-throttle':value)]);
   ArcadePower.start({module:Module,game:window.__arcadeGame});document.title='龙腾虎跃对战加强版';
  }catch(error){fail(error);}}
 };
 const script=document.createElement('script');script.src='./core.js?v=bc474668af33';script.onerror=()=>fail(Error('启动脚本下载失败'));document.head.append(script);
})();

(()=>{const main=document.querySelector('main'),screen=document.querySelector('.game-screen');let pending=false;function fit(){pending=false;if(matchMedia('(max-width:699px)').matches){if(screen.style.width!=='100%')screen.style.width='100%';return;}const outside=main.scrollHeight-screen.offsetHeight;const height=Math.max(120,innerHeight-outside-12);const padding=getComputedStyle(main);const available=main.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);const width=Math.min(available,height*4/3);const next=Math.floor(width)+'px';if(screen.style.width!==next)screen.style.width=next;}const schedule=()=>{if(!pending){pending=true;requestAnimationFrame(fit);}};new ResizeObserver(schedule).observe(main);addEventListener('resize',schedule);addEventListener('orientationchange',schedule);schedule();})();

const betButton=document.querySelector('[data-code="Digit3"]');betButton.onclick=null;bindArcadeHoldBet(betButton,()=>pulse('Digit3','3'),()=>window.__arcadeGame.loaded&&!window.__arcadeGame.paused&&(!window.lthypWallet||window.lthypWallet.canPlay())&&!window.lthypExit?.pending);
