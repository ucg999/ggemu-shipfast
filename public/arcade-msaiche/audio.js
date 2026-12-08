(() => {
 'use strict';
 const workletUrl=new URL('audio-buffer.js',document.currentScript.src).href;
 let context=null,node=null,queue=null,initializing=null,queued=0;
 const stats={backend:'pending',underruns:0,dropped:0};
 function flush(){queued=0;queue?.reset();node?.port?.postMessage({reset:true});}
 async function initialize(){
  if(initializing)return initializing;
  const Constructor=window.AudioContext||window.webkitAudioContext;if(!Constructor)return;
  try{context=new Constructor({sampleRate:44100,latencyHint:'interactive'});}catch{context=new Constructor();}
  initializing=(async()=>{
   if(context.audioWorklet&&window.AudioWorkletNode){
    try{
     await context.audioWorklet.addModule(workletUrl);
     node=new AudioWorkletNode(context,'msaiche-native-pcm',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
     node.port.onmessage=({data})=>{queued=data.frames;stats.underruns=data.underruns;stats.dropped=data.dropped;};
     stats.backend='worklet';node.connect(context.destination);return;
    }catch(error){console.warn('Native audio compatibility backend:',error.message);}
   }
   queue=new window.MsaichePcmBuffer(context.sampleRate);node=context.createScriptProcessor(2048,0,2);
   node.onaudioprocess=event=>{queue.render(event.outputBuffer.getChannelData(0),event.outputBuffer.getChannelData(1));queued=queue.frames;stats.underruns=queue.underruns;stats.dropped=queue.dropped;};
   stats.backend='compatibility';node.connect(context.destination);
  })();
  return initializing;
 }
 function stream_sink_update(pointer,count){
  if(Module.msaicheBooting||document.hidden)return;
  Module.onMsaichePcm?.(pointer,count);
  if(!context){void initialize().catch(error=>console.warn(error));return;}
  if(!node||context.state!=='running')return;
  const pcm=new Float32Array(count*2),offset=pointer>>1;
  for(let i=0;i<pcm.length;i++)pcm[i]=HEAP16[offset+i]/32768;
  if(node.port)node.port.postMessage({pcm},[pcm.buffer]);else queue.push(pcm);
  Module.onMsaicheQueue?.(queued);
 }
 async function unlock(){
  if(!context)void initialize().catch(()=>{});
  if(context?.state==='suspended'||context?.state==='interrupted'){flush();try{await context.resume();}catch{}}
 }
 document.addEventListener('pointerdown',unlock,{passive:true});
 document.addEventListener('visibilitychange',()=>{flush();if(document.hidden)void context?.suspend().catch(()=>{});});
 window.addEventListener('pagehide',()=>{flush();void context?.suspend().catch(()=>{});});
 window.MsaicheAudio={stream_sink_update,get_context:()=>context,sample_count:()=>queued*2,flush,stats};
})();
