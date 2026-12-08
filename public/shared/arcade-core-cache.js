(()=>{'use strict';const pending=new Map();window.ArcadeCoreCache={compile(url,version,options={}){const absolute=new URL(url,location.href).href,key=absolute+'#'+version;if(pending.has(key))return pending.get(key);const task=(async()=>{const VERSION=version,DB='arcade-compiled-v1:'+location.pathname.split('/')[1]; const open=()=>new Promise((resolve,reject)=>{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('core');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 async function cached(){let db;try{db=await open();return await new Promise((resolve,reject)=>{const r=db.transaction('core').objectStore('core').get(VERSION);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db?.close();}}
 async function save(module){let db;try{db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('core','readwrite'),s=tx.objectStore('core');s.clear();s.put(module,VERSION);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db?.close();}}
 async function compile(){
  try{const module=window.MahjongRepairFresh?null:await cached();if(module instanceof WebAssembly.Module)return module;if(options.cacheBytes&&module?.bytes instanceof ArrayBuffer)return await WebAssembly.compile(module.bytes);}catch{}
  const response=await fetch(url);if(!response.ok)throw Error('核心下载失败，请刷新重试');
  const binary=options.cacheBytes?response.clone():null;
  const stream=new Response(response.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'application/wasm'}});
  const module=await WebAssembly.compileStreaming(stream);
  if(binary){
   // Some browsers cannot persist compiled modules; keep their original bytes instead.
   await save(module).then(()=>binary.body.cancel()).catch(async()=>{const bytes=await new Response(binary.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();await save({bytes});}).catch(()=>{});
  }else void save(module).catch(()=>{});
  return module;
 }
return compile();})();pending.set(key,task);task.catch(()=>pending.delete(key));return task;},async instantiate(module,imports){return {instance:await WebAssembly.instantiate(module,imports),module};}};})();
