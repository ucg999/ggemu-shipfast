(() => {
 'use strict';
 const coreVersion = 'round-state-1';
 const status = text => window.JzcfUI?.setStatus(text);
 const fail = error => { status('加载失败：' + (error.message || error)); console.error(error); };
 const loadScript = src => new Promise((resolve, reject) => { const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>reject(Error('无法加载 '+src));document.head.append(script); });
 const started=performance.now();let frames=0,idleBootFrames=0;
 window.JzcfPlayer={state(){return {frames,ready:!!window.Module?.jzcfReady,credit:window.Module?.jzcfCredit,win:window.Module?.jzcfWin,tickets:window.Module?.jzcfDispensedTickets};}};
 // The lowest main-game setting in the native operator table is 900 per mille.
 // Configure both feedback thresholds once, before enabling any player inputs.
 // Only the running program copy changes. Saved rounds and the ROM ZIP stay intact.
 function setMainGameRate(heap) {
  const block = [
   0xc2,0x6b,0xc2,0x55,0x75,0x54,0x19,0x75,0x4c,0x00,0x90,0x02,0xc3,0xe0,0xf5,0xf0,
   0x90,0x00,0xa1,0xe0,0xb4,0x03,0x06,0x15,0x82,0xe0,0xb5,0xf0,0x00,0x40,0x26,0xd2,
   0x55,0x75,0x54,0x23,0x05,0x4c,0x90,0x00,0xa1,0xe0,0xb4,0x03,0x0c,0xe5,0xf0,0x24,
   0x10,0xf5,0xf0,0x15,0x82,0xe0,0xb5,0xf0,0x00,0x40,0x0a,0x20,0x63,0x07,0xd2,0x6b,
   0x05,0x4c,0x75,0x54,0x2d,0x90,0x27,0x73,0xe5,0x4c,0x93,0xf5,0x4c,0x22,
  ];
  let base = -1;
  for (let i=heap.indexOf(block[0],0x27d5);i>=0;i=heap.indexOf(block[0],i+1)) {
   const start = i-0x27d5;
   if (heap[start+0x75c2]!==5 || heap[start+0x75c0]!==0x75 || !block.every((b,j)=>heap[i+j]===b)) continue;
   if (base!==-1) throw Error('无法唯一确认金猪主游戏设置');
   base=start;
  }
  if (base===-1) throw Error('金猪主游戏设置版本不匹配');
  // Both comparisons retain the original high byte 03. 0x0384 = 900.
  heap.set([0x75,0xf0,0x84,0,0,0],base+0x27df);
  heap[base+0x2805]=0;
 }
 const statePath = '/jzcf-round.sta';
 const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2,'0')).join('');
 window.JzcfPlayer.captureRound = async () => {
  if (!Module._jzcf_round_file(0)) throw Error('整局保存失败，请重试');
  const state = Module.jzcfWalletState;
  const bytes = FS.readFile(statePath);
  FS.unlink(statePath);
  return {data:bytes, hash:await digest(bytes), state};
 };
 window.JzcfPlayer.restoreRound = async (data, hash) => {
  if (!data || data.length > 2*1024*1024) throw Error('存档不完整');
  const bytes = typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : data;
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw Error('存档不完整');
  if (await digest(bytes) !== hash) throw Error('存档校验失败');
  FS.writeFile(statePath,bytes);
  try { if (!Module._jzcf_round_file(1)) throw Error('整局恢复失败'); }
  finally { FS.unlink(statePath); }
  return bytes;
 };
 window.JzcfPlayer.resumeAudio=()=>{const audio=window.JzcfAudio,context=audio?.get_context?.();if(context&&(context.state==='suspended'||context.state==='interrupted')){audio.flush();void context.resume().catch(()=>{});}};
 function decode(digits,first,last){let n=0;const masks=[63,6,91,79,102,109,125,7,127,111];for(let i=last;i>=first;i--){const mask=digits[i]&127,v=mask===0?0:masks.indexOf(mask);if(v<0)return null;n=n*10+v;}return n;}
 async function rom(){
  for(let attempt=0;attempt<2;attempt++){
   const response=await fetch('/api/arcade-rom?game=jzcf',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ROM-Game':'jzcf'}});
   if(!response.ok)throw Error('游戏资源授权失败');
   const ticket=await response.json();if(typeof ticket.url!=='string')throw Error('游戏资源凭证无效');
   const url=new URL(ticket.url,location.href);if(url.origin!==location.origin||url.pathname!=='/api/arcade-rom'||url.searchParams.get('game')!=='jzcf')throw Error('游戏资源凭证来源无效');
   const result=await fetch(url.pathname+url.search,{credentials:'same-origin',cache:'no-store'});
   if(result.status===403&&attempt===0)continue;
   if(!result.ok)throw Error('游戏资源加载失败');
   const bytes=new Uint8Array(await result.arrayBuffer());if(bytes.length<4||bytes[0]!==80||bytes[1]!==75)throw Error('游戏资源响应无效');return bytes;
  }
 }
 (async()=>{
  status('正在加载金猪赐福…');window.JzcfUI?.setReady(false);
  const romPromise=rom(),wasmPromise=fetch('core.bin?v='+coreVersion).then(r=>{if(!r.ok)throw Error('核心加载失败');return new Response(r.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'application/wasm'}});});
  romPromise.catch(fail);wasmPromise.catch(fail);
  let canvas=document.getElementById('canvas');if(!canvas){canvas=document.createElement('canvas');canvas.id='canvas';canvas.style.cssText='position:fixed;left:-10000px;width:1px;height:1px;visibility:hidden';document.body.append(canvas);}
  window.Module={canvas,noInitialRun:true,jzcfInput:0,jzcfBooting:true,jzcfReady:false,jzcfWalletHold:true,arcadeRenderSize:{width:64,height:64},print:console.log,printErr:console.error,onAbort:fail,
   onJzcfFrame(digits,leds){
    frames=Module.jzcfFrameCounter??frames+1;
    const walletState=Module.jzcfWalletState;
    Module.jzcfCredit=walletState?.valid?walletState.credit:decode(digits,32,36);Module.jzcfWin=walletState?.valid?walletState.win:decode(digits,38,42);
    if(!Module.jzcfReady){
     Module.jzcfInput=0;
     // The native self-test emits valid-looking 77777/88888 before accepting
     // coins. Keep all inputs disabled through its observed 600-frame window.
     idleBootFrames=Module.jzcfCredit===0&&Module.jzcfWin===0?idleBootFrames+1:0;
     if(frames>=600&&idleBootFrames>=30){
      if(Module.jzcfRateError)return;
      try { setMainGameRate(HEAPU8); }
      catch(error){Module.jzcfRateError=true;fail(error);return;}
      Module.jzcfReady=true;Module.jzcfBooting=false;Module.jzcfInput=0;window.JzcfAudio?.flush();document.body.dataset.readyMs=String(Math.round(performance.now()-started));window.JzcfUI?.setReady(true);status('');}
    }
    if(Module.jzcfReady){
     // A safely held CPU has not run its display interrupt yet. Show the actual
     // confirmed wallet credit until the original display catches up on resume.
     let display=digits;
     if(walletState?.held&&walletState.valid&&decode(digits,32,36)!==walletState.credit){
      display=Array.from(digits);const masks=[63,6,91,79,102,109,125,7,127,111];let credit=walletState.credit;
      for(let i=32;i<=36;i++){display[i]=i===32||credit>0?masks[credit%10]:0;credit=Math.floor(credit/10);}
     }
     window.updateJzcfOutputs?.(display,leds);
    }
    window.JzcfWallet?.frame();
   },
   onJzcfPcm(pointer,count){const view=HEAP16.subarray(pointer>>1,(pointer>>1)+count*2);let peak=0;for(const value of view)peak=Math.max(peak,Math.abs(value));Module.jzcfAudioSamples=(Module.jzcfAudioSamples||0)+view.length;Module.jzcfAudioPeak=Math.max(Module.jzcfAudioPeak||0,peak);},
   instantiateWasm(imports,receive){wasmPromise.then(r=>WebAssembly.instantiateStreaming(r,imports)).then(({instance,module})=>receive(instance,module)).catch(fail);return {};},
   async onRuntimeInitialized(){try{FS.writeFile('/jzcf.zip',await romPromise);const result=callMain(['jzcf','-rompath','/','-window','-video','none','-resolution','64x64','-skip_gameinfo','-noplugins','-keyboardprovider','none','-nonatural','-mouseprovider','none','-lightgunprovider','none','-joystickprovider','none','-throttle','-frameskip','0','-samplerate','44100']);if(result)throw Error('核心退出 '+result);Module.startArcadeClock();}catch(e){fail(e);}}
  };
  await loadScript('audio-buffer.js');await loadScript('audio.js');await loadScript('core.js?v='+coreVersion);
 })().catch(fail);
})();
