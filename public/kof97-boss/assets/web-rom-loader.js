(function(){
 'use strict';
 const base=new URL('.',document.currentScript.src).href;let loading;
 function progress(value){window.dispatchEvent(new CustomEvent('kof97-load-progress',{detail:value}));}
 async function load(){
  if(!window.Worker)return Kof97WebResources.load(KOF97_WEB_ROM,base,progress).then(result=>{window.kof97ResourceCacheHit=result.cacheHit;return result.bytes.buffer;});
  return new Promise((resolve,reject)=>{
   let worker;try{worker=new Worker(new URL('rom-worker.js?v=perf1',base));}catch{Kof97WebResources.load(KOF97_WEB_ROM,base,progress).then(result=>{window.kof97ResourceCacheHit=result.cacheHit;resolve(result.bytes.buffer);},reject);return;}
   worker.onmessage=event=>{const data=event.data;if(data.progress){progress(data.progress);return;}worker.terminate();if(data.error)reject(Error(data.error));else{window.kof97ResourceCacheHit=data.cacheHit;window.kof97ResourceRequests=data.requests;resolve(data.buffer);}};
   worker.onerror=()=>{worker.terminate();reject(Error('游戏后台准备失败，请重新进入'));};worker.postMessage({manifest:KOF97_WEB_ROM,base});
  });
 }
 window.decodeArcadePngRom=function(){if(!loading)loading=load().finally(()=>{loading=null;});return loading;};
})();
