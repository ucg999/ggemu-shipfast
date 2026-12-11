(()=>{
 'use strict';
 const VERSION='xydn-native-bytes-20261211-2',DB='xydn-compiled-core-v1';
 const open=()=>new Promise((resolve,reject)=>{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('core');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 async function cached(){let db;try{db=await open();return await new Promise((resolve,reject)=>{const r=db.transaction('core').objectStore('core').get(VERSION);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db?.close();}}
 async function save(module){let db;try{db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('core','readwrite'),s=tx.objectStore('core');s.clear();s.put(module,VERSION);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db?.close();}}
 window.xydnLoading={started:performance.now(),cached:false};
 const status=text=>{const el=document.getElementById('status');if(el)el.textContent=text;};
 async function compile(){
  status('正在读取游戏核心…');
  try{const entry=await cached();if(entry instanceof ArrayBuffer){const module=await WebAssembly.compile(entry);window.xydnLoading.cached=true;window.xydnLoading.coreReady=performance.now();status('已读取缓存核心，正在准备游戏…');return module;}}catch{}
  status('首次加载：正在下载并编译核心…');
  const response=await fetch('core.bin?v='+VERSION);if(!response.ok)throw Error('核心下载失败，请刷新重试');
  const stream=new Response(response.body.pipeThrough(new DecompressionStream('gzip')),{headers:{'Content-Type':'application/wasm'}});
  const bytes=stream.clone().arrayBuffer();
  const module=await WebAssembly.compileStreaming(stream);window.xydnLoading.coreReady=performance.now();status('核心已就绪，正在准备游戏…');void bytes.then(save).catch(()=>{});return module;
 }
 // Only cache executable code. ROM still requires a fresh authorized response.
 window.cjddzspCore=compile();window.cjddzspCore.catch(()=>{});
})();
