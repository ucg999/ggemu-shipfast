import {transcribeLocal} from './ai-companion-local.js';
export function encodeSpeechWav(chunks,inputRate){
 const total=chunks.reduce((n,c)=>n+c.length,0),input=new Float32Array(total);let offset=0;for(const chunk of chunks){input.set(chunk,offset);offset+=chunk.length}
 const rate=16000,count=Math.floor(total*rate/inputRate),bytes=new ArrayBuffer(44+count*2),view=new DataView(bytes);
 const text=(at,s)=>{for(let n=0;n<s.length;n++)view.setUint8(at+n,s.charCodeAt(n))};text(0,'RIFF');view.setUint32(4,36+count*2,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,count*2,true);
 let energy=0;for(let i=0;i<count;i++){const start=Math.floor(i*inputRate/rate),end=Math.max(start+1,Math.floor((i+1)*inputRate/rate));let sum=0;for(let j=start;j<Math.min(end,total);j++)sum+=input[j];const sample=Math.max(-1,Math.min(1,sum/(end-start)));energy+=sample*sample;view.setInt16(44+i*2,Math.round(sample*32767),true)}
 return {bytes,duration:count/rate,rms:Math.sqrt(energy/Math.max(1,count))};
}
export function createCompanionChat({canStart,onStart,onText,onState,onError}){
 let version=0,phase='idle',stream,context,node,input,chunks=[],flushDone,limit,request,persona;
 function state(value){phase=value;onState(value,persona)}
 function cleanup(){clearTimeout(limit);stream?.getTracks().forEach(t=>t.stop());stream=null;try{input?.disconnect();node?.disconnect()}catch{}input=node=null;const current=context;context=null;if(current&&current.state!=='closed')void current.close().catch(()=>{})}
 function cancel(){version++;request?.abort();request=null;cleanup();chunks=[];flushDone?.();flushDone=null;state('idle')}
 async function start(id){
  if(!canStart(id))return;cancel();persona=id;const token=version;state('requesting');onStart(id);
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)throw Error('当前浏览器不支持语音输入，请使用新版浏览器。');
   const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});if(token!==version){mic.getTracks().forEach(t=>t.stop());return}stream=mic;
   try{context=new AudioContext({sampleRate:16000})}catch{context=new AudioContext()}await context.resume();await context.audioWorklet.addModule('/shared/ai-companion-mic-worklet.js?v=1');if(token!==version)return;
   node=new AudioWorkletNode(context,'companion-microphone');node.port.onmessage=e=>{if(token!==version)return;if(e.data.samples&&phase==='recording')chunks.push(e.data.samples);if(e.data.done)flushDone?.()};input=context.createMediaStreamSource(stream);input.connect(node);node.connect(context.destination);state('recording');limit=setTimeout(()=>void finish(),15000);
  }catch(error){if(token!==version)return;cancel();onError(error.name==='NotAllowedError'?'麦克风未获允许，请在浏览器中允许麦克风后重试。':error.message||'麦克风暂不可用。')}
 }
 async function finish(){
  if(phase==='requesting'){cancel();onError('准备好后，再按住说话即可。');return}if(phase!=='recording')return;
  const token=version,id=persona,rate=context.sampleRate;clearTimeout(limit);stream?.getTracks().forEach(t=>t.stop());
  await new Promise(resolve=>{flushDone=resolve;node?.port.postMessage('flush');setTimeout(resolve,180)});if(token!==version)return;
  const speech=encodeSpeechWav(chunks,rate);cleanup();chunks=[];flushDone=null;
  if(speech.duration<.3||speech.rms<.002){state('idle');onError('没听清，再按住说一句吧。');return}
  state('recognizing');const controller=new AbortController();request=controller;const timer=setTimeout(()=>controller.abort(),20000);
  try{
   let raw='';const data=new Uint8Array(speech.bytes);for(let i=0;i<data.length;i+=0x8000)raw+=String.fromCharCode(...data.subarray(i,i+0x8000));
   const result=await transcribeLocal(btoa(raw),request.signal);if(token!==version)return;if(!result.text)throw Error('没听清，再说一次吧。');clearTimeout(timer);request=null;state('replying');await onText(id,String(result.text).slice(0,160));if(token===version)state('idle');
  }catch(error){if(token===version){state('idle');onError(error.name==='AbortError'?'识别超时，请再试一次。':error.message||'语音识别暂不可用。')}}finally{clearTimeout(timer);if(token===version)request=null}
 }
 function bind(button,id){
  button.style.touchAction='none';button.oncontextmenu=e=>e.preventDefault();
  button.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();button.setPointerCapture(e.pointerId);void start(typeof id==='function'?id():id)});
  button.addEventListener('pointerup',e=>{e.preventDefault();e.stopPropagation();if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId);void finish()});
  button.addEventListener('pointercancel',cancel);
  button.addEventListener('blur',()=>{if(phase==='recording'||phase==='requesting')cancel()});
  button.addEventListener('keydown',e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();e.stopPropagation();if(!e.repeat)void start(typeof id==='function'?id():id)}});
  button.addEventListener('keyup',e=>{if(['Space','Enter'].includes(e.code)){e.preventDefault();e.stopPropagation();void finish()}});
 }
 return {start,finish,cancel,bind,get busy(){return phase!=='idle'},get recording(){return phase==='recording'||phase==='requesting'}};
}
