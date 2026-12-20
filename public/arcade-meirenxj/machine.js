const canvas=document.getElementById('canvas')
function fail(e){console.error(e);statusText.hidden=false;statusText.textContent='启动失败，请刷新重试'}
let frame=0
function update(d,l){
 frame++
 if(Module.msaicheBooting && (frame<330 || !d[16] || !d[20] || Module.msaicheCredit<0 || !window.drawBoard))return
 Module.msaicheBooting=false
 window.bwCheckpoint?.()
 const credit=Module.msaicheCredit
 if(credit>=0)for(let i=0;i<4;i++){
  const n=Math.floor(credit/10**i)
  d[i+16]=i&&!n?0:[63,6,91,79,102,109,124,7,127,103][n%10]
 }
 window.drawBoard?.([...d.slice(0,32),...l])
}
(async()=>{const {core,rom}=window.meirenxjAssets;rom.catch(fail);core.catch(fail);let audioFrames=0,audioNonzero=0,audioPeak=0;const audioCheck=new URLSearchParams(location.search).has('verify-audio');window.Module={canvas,onMsaicheQueue:audioCheck?frames=>{const main=document.querySelector('main');const ms=frames/44100*1000;const metrics=window.MsaicheAudio?.stats;if(metrics){main.dataset.audioBackend=metrics.backend;main.dataset.audioUnderruns=String(metrics.underruns);main.dataset.audioDropped=String(metrics.dropped);}main.dataset.audioQueueMs=ms.toFixed(2);main.dataset.audioQueueMaxMs=String(Math.max(Number(main.dataset.audioQueueMaxMs)||0,ms));}:undefined,onMsaichePcm:audioCheck?(pointer,count)=>{audioFrames+=count;for(let i=pointer>>1,end=i+count*2;i<end;i++){const value=Math.abs(HEAP16[i]);if(value)audioNonzero++;audioPeak=Math.max(audioPeak,value);}const main=document.querySelector('main');main.dataset.audioFrames=String(audioFrames);main.dataset.audioNonzero=String(audioNonzero);main.dataset.audioPeak=String(audioPeak);const context=window.jsmame_web_audio?.get_context?.();main.dataset.audioContext=context?.state||'pending';main.dataset.audioSampleRate=String(context?.sampleRate||0);}:undefined,msaicheBooting:true,noInitialRun:true,arcadeRenderSize:{width:64,height:64},onMsaicheFrame:update,print:console.log,printErr:console.error,onAbort:fail,instantiateWasm(imports,receive){core.then(r=>ArcadeCoreCache.instantiate(r,imports)).then(({instance,module})=>receive(instance,module)).catch(fail);return{}},async onRuntimeInitialized(){try{FS.writeFile('/meirenxj.zip',await rom);const result=callMain(['meirenxj','-rompath','/','-window','-video','none','-resolution','64x64','-skip_gameinfo','-noplugins','-keyboardprovider','none','-joystickprovider','none','-throttle','-frameskip','0','-samplerate','44100']);if(result)throw Error('核心退出 '+result);Module.startArcadeClock();}catch(e){fail(e)}}};const script=document.createElement('script');script.src='core.js';document.head.append(script);})().catch(fail);
