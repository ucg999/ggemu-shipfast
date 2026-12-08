// The processor produces silence; microphone input is never monitored on speakers.
class CompanionMicrophone extends AudioWorkletProcessor {
 constructor(){super();this.chunk=new Float32Array(2048);this.used=0;this.port.onmessage=e=>{if(e.data==='flush'){this.flush();this.port.postMessage({done:true})}}}
 flush(){if(!this.used)return;const data=this.chunk.slice(0,this.used);this.port.postMessage({samples:data},[data.buffer]);this.used=0}
 process(inputs){const input=inputs[0]?.[0];if(input){for(let i=0;i<input.length;i++){this.chunk[this.used++]=input[i];if(this.used===this.chunk.length)this.flush()}}return true}
}
registerProcessor('companion-microphone',CompanionMicrophone);
