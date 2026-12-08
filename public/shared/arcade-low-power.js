/* Local trial: preserve 60 Hz simulation while reducing video work and background activity. */
(()=>{
 'use strict';
 const params=new URLSearchParams(location.search),standard=params.get('power')==='standard';
 const diagnostic=params.get('power-check')==='1';
 const frameskip=document.currentScript?.dataset.frameskip==='0'?'0':'6';
 const api=window.ArcadePower={resolution:standard?'640x480':'512x384',renderSize:standard?null:{width:512,height:384},arguments:()=>['-frameskip',standard?'0':frameskip,'-noautoframeskip',standard?'-throttle':'-nothrottle','-sleep',...(standard?[]:['-nomaximize'])]};
 api.start=({module,game,isBusy=()=>false})=>{
  if(!standard)module.startArcadeClock();
  let paused=false,previousPaused=false,testHidden=false,started=performance.now(),calls=0,busyMs=0,totalCalls=0,frameStart=0;
  const held=new Map();
  const audio=()=>window.jsmame_web_audio?.get_context?.();
  const wakeAudio=()=>{if(!paused&&!document.hidden)audio()?.resume()?.catch(()=>{});};
  const resetSample=()=>{started=performance.now();calls=0;busyMs=0;};
  function reconcile(){
   const shouldPause=document.hidden||testHidden||!!game.userPaused||!!document.querySelector('dialog[open]');
   if(shouldPause===paused){if(paused&&audio()?.state==='running')audio().suspend()?.catch(()=>{});return;}
   if(shouldPause&&isBusy())return;
   if(shouldPause){
    for(const [code,key]of held)module.canvas.dispatchEvent(new KeyboardEvent('keyup',{code,key,bubbles:true,cancelable:true}));held.clear();
    module.pauseMainLoop();paused=true;previousPaused=Boolean(game.paused);game.paused=true;
    audio()?.suspend()?.catch(()=>{});
   }else{paused=false;game.paused=previousPaused;module.resumeMainLoop();if(!standard)module.startArcadeClock();wakeAudio();}
   resetSample();
  }
  document.addEventListener('keydown',e=>{held.set(e.code,e.key);wakeAudio();});
  document.addEventListener('keyup',e=>held.delete(e.code));
  document.addEventListener('pointerdown',wakeAudio);
  document.addEventListener('visibilitychange',reconcile);
  window.addEventListener('pageshow',reconcile);
  window.addEventListener('pagehide',()=>{testHidden=true;reconcile();});
  window.addEventListener('pageshow',()=>{testHidden=false;reconcile();});
  const observer=new MutationObserver(reconcile);
  api.reconcile=reconcile;
  document.querySelectorAll('dialog').forEach(d=>observer.observe(d,{attributes:true,attributeFilter:['open']}));
  // A wallet operation or held input may finish after a visibility change.
  setInterval(reconcile,500);
  if(diagnostic){
   const box=document.createElement('section');box.style.cssText='margin:16px auto;padding:16px;max-width:640px;background:#252a31;color:#fff';
   const label=document.createElement('h2');label.textContent='本地功耗对比';label.style.fontSize='18px';
   const pre=document.createElement('pre');pre.id='power-stats';pre.style.whiteSpace='pre-wrap';
   const button=document.createElement('button');button.textContent='模拟切到后台';button.onclick=()=>{testHidden=!testHidden;button.textContent=testHidden?'返回游戏':'模拟切到后台';reconcile();};
   box.append(label,pre,button);document.body.append(box);
   module.observeArcadeLoop(()=>{frameStart=performance.now();},()=>{calls++;totalCalls++;busyMs+=performance.now()-frameStart;});
   setInterval(()=>{
    const seconds=(performance.now()-started)/1000;
    pre.textContent=JSON.stringify({profile:standard?'原版':'低功耗',paused,totalLogicFrames:totalCalls,sampleSeconds:+seconds.toFixed(1),logicHz:+(calls/seconds).toFixed(1),coreBusyPercent:+(busyMs/(seconds*10)).toFixed(1),canvas:module.canvas.width+'×'+module.canvas.height,audio:audio()?.state||'尚未启动',credit:game.credit??null},null,2);
   },1000);
  }
  reconcile();
 };
})();




