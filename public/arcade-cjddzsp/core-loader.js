(()=>{
 'use strict';
 const VERSION='cjddzsp-20261204-boot6',DB='cjddzsp-compiled-core-v1';
 const open=()=>new Promise((resolve,reject)=>{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('core');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 async function cached(){let db;try{db=await open();return await new Promise((resolve,reject)=>{const r=db.transaction('core').objectStore('core').get(VERSION);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db?.close();}}
 async function save(module){let db;try{db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('core','readwrite'),s=tx.objectStore('core');s.clear();s.put(module,VERSION);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db?.close();}}
 async function compile(){
  try{const module=await cached();if(module instanceof WebAssembly.Module)return module;}catch{}
  const response=await fetch('core.bin?v='+VERSION);if(!response.ok)throw Error('核心下载失败，请刷新重试');
  const stream=new Response(response.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'application/wasm'}});
  const module=await WebAssembly.compileStreaming(stream);void save(module).catch(()=>{});return module;
 }
 // Only cache executable code. ROM still requires a fresh authorized response.
 window.cjddzspCore=compile();window.cjddzspCore.catch(()=>{});
})();
