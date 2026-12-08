importScripts('./resource-store.js?v=perf1');
self.onmessage=async function(event){
 try{const result=await Kof97WebResources.load(event.data.manifest,event.data.base,progress=>self.postMessage({progress}));const requests=performance.getEntriesByType('resource').filter(row=>row.name.includes('/rom/part-'));self.postMessage({buffer:result.bytes.buffer,cacheHit:result.cacheHit,requests:requests.map(row=>({file:row.name.split('/').pop(),durationMs:row.duration,transferBytes:row.transferSize,encodedBytes:row.encodedBodySize}))},[result.bytes.buffer]);}
 catch(error){self.postMessage({error:error.message||'游戏准备失败'});}
};
