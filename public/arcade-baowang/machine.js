const canvas=document.getElementById('canvas')
function fail(e){console.error(e);statusText.hidden=false;statusText.textContent='启动失败，请刷新重试'}
let frame=0
function update(d,l){
 if(++frame<600)return
 Module.msaicheBooting=false
 window.bwCheckpoint?.()
 const credit=Module.msaicheCredit
 if(credit>=0)for(let i=0;i<4;i++){
  const n=Math.floor(credit/10**i)
  d[i+16]=i&&!n?0:[63,6,91,79,102,109,124,7,127,103][n%10]
 }
 window.drawBoard?.([...d.slice(0,26),...l])
}
async function loadMsaicheRom(){
 const readError=async(response,fallback)=>{const data=await response.json().catch(()=>null);return Error(typeof data?.error==='string'?data.error:fallback+'（'+response.status+'）');};
 for(let attempt=0;attempt<2;attempt++){
  const ticketResponse=await fetch('/api/arcade-rom?game=baowang',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'X-ROM-Game':'baowang'}});
  if(!ticketResponse.ok)throw await readError(ticketResponse,'游戏资源授权失败');
  const ticket=await ticketResponse.json().catch(()=>null);
  if(typeof ticket?.url!=='string')throw Error('游戏资源凭证响应无效，请重试');
  let url;try{url=new URL(ticket.url,location.href);}catch{throw Error('游戏资源凭证响应无效，请重试');}
  if(url.origin!==location.origin||url.pathname!=='/api/arcade-rom'||url.searchParams.get('game')!=='baowang')throw Error('游戏资源凭证来源无效，请重试');
  const response=await fetch(url.pathname+url.search,{credentials:'same-origin',cache:'no-store'});
  // A suspended tab can outlive the short ticket. Renew it once, never bypass it.
  if(response.status===403&&attempt===0)continue;
  if(!response.ok)throw await readError(response,'游戏资源加载失败');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<4||bytes[0]!==80||bytes[1]!==75)throw Error('游戏资源响应无效，请重试');
  return bytes;
 }
}
(async()=>{const core=fetch('core.bin').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'application/wasm'}}));const rom=loadMsaicheRom();rom.catch(fail);core.catch(fail);let audioFrames=0,audioNonzero=0,audioPeak=0;const audioCheck=new URLSearchParams(location.search).has('verify-audio');window.Module={canvas,onMsaicheQueue:audioCheck?frames=>{const main=document.querySelector('main');const ms=frames/44100*1000;const metrics=window.MsaicheAudio?.stats;if(metrics){main.dataset.audioBackend=metrics.backend;main.dataset.audioUnderruns=String(metrics.underruns);main.dataset.audioDropped=String(metrics.dropped);}main.dataset.audioQueueMs=ms.toFixed(2);main.dataset.audioQueueMaxMs=String(Math.max(Number(main.dataset.audioQueueMaxMs)||0,ms));}:undefined,onMsaichePcm:audioCheck?(pointer,count)=>{audioFrames+=count;for(let i=pointer>>1,end=i+count*2;i<end;i++){const value=Math.abs(HEAP16[i]);if(value)audioNonzero++;audioPeak=Math.max(audioPeak,value);}const main=document.querySelector('main');main.dataset.audioFrames=String(audioFrames);main.dataset.audioNonzero=String(audioNonzero);main.dataset.audioPeak=String(audioPeak);const context=window.jsmame_web_audio?.get_context?.();main.dataset.audioContext=context?.state||'pending';main.dataset.audioSampleRate=String(context?.sampleRate||0);}:undefined,msaicheBooting:true,noInitialRun:true,arcadeRenderSize:{width:64,height:64},onMsaicheFrame:update,print:console.log,printErr:console.error,onAbort:fail,instantiateWasm(imports,receive){core.then(r=>WebAssembly.instantiateStreaming(r,imports)).then(({instance,module})=>receive(instance,module)).catch(fail);return{}},async onRuntimeInitialized(){try{FS.writeFile('/baowang.zip',await rom);const result=callMain(['baowang','-rompath','/','-window','-video','none','-resolution','64x64','-skip_gameinfo','-noplugins','-keyboardprovider','none','-joystickprovider','none','-throttle','-frameskip','0','-samplerate','44100']);if(result)throw Error('核心退出 '+result);Module.startArcadeClock();}catch(e){fail(e)}}};const script=document.createElement('script');script.src='core.js';document.head.append(script);})().catch(fail);
