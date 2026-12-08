// The same source-rate queue runs in AudioWorklet and the compatibility backend.
class MsaichePcmBuffer {
 constructor(rate=44100){this.rate=rate;this.data=new Float32Array(32768);this.underruns=0;this.dropped=0;this.reset();}
 reset(){this.head=0;this.frames=0;this.phase=0;this.started=false;this.target=2048;}
 push(pcm){
  const incoming=pcm.length/2;
  if(this.frames+incoming>4096){const discard=Math.min(this.frames,this.frames+incoming-4096);this.head=(this.head+discard)%16384;this.frames-=discard;this.dropped+=discard;}
  const skip=Math.max(0,incoming-4096);this.dropped+=skip;
  for(let i=skip;i<incoming;i++){const at=(this.head+this.frames)%16384;this.data[at*2]=pcm[i*2];this.data[at*2+1]=pcm[i*2+1];this.frames++;}
 }
 render(left,right){
  left.fill(0);right.fill(0);
  if(!this.started){if(this.frames<this.target)return;this.started=true;}
  const step=44100/this.rate;
  for(let i=0;i<left.length;i++){
   if(this.frames<2){this.underruns++;this.target=Math.min(3072,this.target+512);this.started=false;return;}
   const a=this.head*2,b=((this.head+1)%16384)*2;
   left[i]=this.data[a]+(this.data[b]-this.data[a])*this.phase;
   right[i]=this.data[a+1]+(this.data[b+1]-this.data[a+1])*this.phase;
   this.phase+=step;
   while(this.phase>=1&&this.frames){this.phase--;this.head=(this.head+1)%16384;this.frames--;}
  }
 }
}
globalThis.MsaichePcmBuffer=MsaichePcmBuffer;
if(typeof registerProcessor==='function'){
 class MsaicheAudioProcessor extends AudioWorkletProcessor {
  constructor(){super();this.queue=new MsaichePcmBuffer(sampleRate);this.blocks=0;this.port.onmessage=({data})=>{if(data.reset)this.queue.reset();else if(data.pcm)this.queue.push(data.pcm);};}
  process(_inputs,outputs){const channels=outputs[0];if(channels?.length===2)this.queue.render(channels[0],channels[1]);if(++this.blocks%128===0)this.port.postMessage({frames:this.queue.frames,underruns:this.queue.underruns,dropped:this.queue.dropped});return true;}
 }
 registerProcessor('msaiche-native-pcm',MsaicheAudioProcessor);
}
