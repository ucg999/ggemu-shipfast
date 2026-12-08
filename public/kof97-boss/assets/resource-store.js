(function(scope){
 'use strict';
 const hex=buffer=>Array.from(new Uint8Array(buffer),n=>n.toString(16).padStart(2,'0')).join('');
 async function digest(bytes){return hex(await crypto.subtle.digest('SHA-256',bytes));}
 function openCache(){return new Promise(resolve=>{
  if(!scope.indexedDB){resolve(null);return;}
  let finished=false;const done=db=>{if(finished){if(db)db.close();return;}finished=true;clearTimeout(timer);resolve(db);},timer=setTimeout(()=>done(null),2000);
  try{const request=indexedDB.open('ucg-kof97-rom-cache-v1',1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('payload'))request.result.createObjectStore('payload');};request.onsuccess=()=>done(request.result);request.onerror=()=>done(null);request.onblocked=()=>done(null);}catch{done(null);}
 });}
 async function cached(manifest){
  const db=await openCache();if(!db)return null;
  try{return await new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);},timer=setTimeout(()=>finish(null),2500);const request=db.transaction('payload','readonly').objectStore('payload').get('current');request.onsuccess=()=>finish(request.result);request.onerror=()=>finish(null);}).then(async value=>value&&value.key===manifest.sha256&&value.bytes?.byteLength===manifest.bytes&&await digest(value.bytes)===manifest.sha256?new Uint8Array(value.bytes):null);}catch{return null;}finally{db.close();}
 }
 async function persist(manifest,bytes){
  const db=await openCache();if(!db)return false;
  try{return await new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);},timer=setTimeout(()=>finish(false),3500);const transaction=db.transaction('payload','readwrite');transaction.objectStore('payload').put({key:manifest.sha256,bytes:bytes.buffer},'current');transaction.oncomplete=()=>finish(true);transaction.onerror=transaction.onabort=()=>finish(false);});}catch{return false;}finally{db.close();}
 }
 async function load(manifest,base,onProgress){
  const hit=await cached(manifest);if(hit){onProgress?.({phase:'cache',done:manifest.bytes,total:manifest.bytes});return {bytes:hit,cacheHit:true};}
  const bytes=new Uint8Array(manifest.bytes);let next=0,done=0;
  async function download(){while(next<manifest.parts.length){const part=manifest.parts[next++],response=await fetch(new URL('rom/'+part.file,base),{credentials:'omit'});if(!response.ok)throw Error('游戏资源读取失败，请重试');let data=new Uint8Array(await response.arrayBuffer());
   if(data[0]===31&&data[1]===139){if(!scope.DecompressionStream)throw Error('当前浏览器无法解压游戏资源');const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));data=new Uint8Array(await new Response(stream).arrayBuffer());}
   if(data.length!==part.bytes||await digest(data)!==part.sha256)throw Error('游戏资源校验失败，请重新进入');bytes.set(data,part.at);done+=data.length;onProgress?.({phase:'download',done,total:manifest.bytes});
  }}
  await Promise.all([download(),download(),download()]);if(await digest(bytes)!==manifest.sha256)throw Error('完整游戏资源校验失败');
  await persist(manifest,bytes);return {bytes,cacheHit:false};
 }
 scope.Kof97WebResources={load};
})(globalThis);
