/* Static distribution: unpack and verify startup resources in a worker. */
'use strict'
async function decoders(base){
 const [brotli,gzip]=await Promise.all(['brotli_dec_wasm','fflate'].map(name=>import(new URL('codecs/'+name+'.js',base).href)))
 await brotli.default()
 return (p,data)=>p.codec==='br'?brotli.decompress(data):p.codec==='gzip'?gzip.gunzipSync(data):data
}
async function prepare(base,whole,send){
 const cache=self.caches?caches.open('ucg-dcity-files-1').catch(()=>null):Promise.resolve(null)
 const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
 async function read(file,size,convert){
  const path=new URL('data/'+file,base).href,box=await cache
  let last
  for(let n=0;n<3;n++){
   try{
    const hit=(n===0&&box)?await box.match(path).catch(()=>null):null
    const r=hit||await fetch(path,{cache:n?'reload':'default'})
    if(!r.ok)throw Error(file+' / '+r.status)
    const data=new Uint8Array(await r.arrayBuffer())
    if(size!==data.length)throw Error('长度不符 '+file)
    const raw=await convert(data)
    if(!hit&&box)await box.put(path,new Response(data)).catch(()=>{})
    return {raw,cached:hit?size:0}
   }catch(e){last=e;if(n<2)await pause(250+500*n)}
  }
  throw last
 }
 async function part(p){
   const {raw,cached}=await read(p.file,p.packed,async buf=>{
     const raw=unpack(p,buf)
     if(raw.length!==p.size)throw Error('资源长度异常')
     const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('')
     if(digest!==p.hash)throw Error('分块校验失败')
     return raw
   })
   send({file:p.file,raw,cached:cached?p.packed:0},[raw.buffer])
 }
 async function batch(parts){
   const stack=parts.slice()
   await Promise.all(Array.from({length:4},async()=>{while(stack.length)await part(stack.shift())}))
 }
 const [map,unpack]=await Promise.all([fetch(new URL('data/map.json',base)).then(r=>r.json()),decoders(base)])
 send({map})
 const parts=map.parts
 const early=whole?parts:[parts[0],parts.at(-1)]
 const rest=parts.filter(p=>!early.includes(p))
 const [wine]=await Promise.all([read('wine-core.zip',map.wine,data=>data),batch(early)])
 send({wine:wine.raw,cached:wine.cached},[wine.raw.buffer])
 await batch(rest.filter(p=>!p.late))
 send({primary:true})

 send({complete:true})
}
if(typeof window==='undefined'){
 self.onmessage=({data})=>prepare(self.location.href,data.whole,(payload,xfer=[])=>self.postMessage(payload,xfer))
   .catch(e=>self.postMessage({error:e.message||'资源载入失败'}))
}else{
window.boot={received:0,total:0,cached:0,complete:false,error:''}
window.archives=(()=>{
 const status=window.boot,base=document.currentScript.src
 const whole=sessionStorage.getItem('dcity-full')==='1'
 let live,game,parts=[],copies=[],worker,lazy=[],unfilled=0
 let unpack
 const ready=Promise.all([decoders(base),new Promise(resolve=>{
   function receive(m){
    if(m.error){
      status.error=m.error;worker?.terminate();resolve({});return
    }
    if(m.map){
      const map=m.map
      parts=map.parts
      copies=map.copies
      lazy=whole?[]:parts.filter(p=>p.late)
      unfilled=lazy.length
      status.deferred=lazy.reduce((a,b)=>a+b.packed,0)
      status.extra=0
      status.total=map.wine+parts.reduce((a,b)=>a+b.packed,0)-status.deferred
      game=new Uint8Array(map.size)
    }else if(m.file){
      const p=parts.find(p=>p.file===m.file&&!p.ok)
      const target=live||game
      target.set(m.raw,p.offset)
      for(const c of copies)if(c.from>=p.offset&&c.from+c.size<=p.offset+p.size){
        target.copyWithin(c.offset,c.from,c.from+c.size)
        c.ok=true
      }
      p.ok=true;status.received+=p.packed;status.cached+=m.cached
    }else if(m.wine){
      status.received+=m.wine.length;status.cached+=m.cached
      status.bootstrap=performance.now()
      resolve({'wine-core.zip':m.wine,'dcity.zip':game})
    }else if(m.primary)status.primary=true
    else if(m.complete){
      if(copies.some(c=>!c.ok)||status.received!==status.total)throw Error('分包不完整')
      status.complete=true
      worker?.terminate()
    }
   }
   function fallback(){
     worker?.terminate();worker=null
     if(parts.length)return receive({error:'资源线程中断'})
     prepare(base,whole,receive).catch(e=>receive({error:e.message}))
   }
   try{
     worker=new Worker(base)
     worker.onmessage=e=>{try{receive(e.data)}catch(err){receive({error:err.message})}}
     worker.onerror=fallback
     worker.postMessage({whole})
   }catch{fallback()}
 })]).then(([decode,files])=>{unpack=decode;return files}).catch(err=>{status.error=err.message;return {}})
 return {ready,mounted(bytes){
  live=bytes
  // Yield to the browser during network stalls, before guest asset reads begin.
  const started=performance.now()
  MainLoop.preMainLoop.push(()=>{
    if(status.error)return false
    if(status.complete)return true
    const elapsed=performance.now()-started
    return elapsed<8000||(status.primary&&elapsed<26000)
  })
  // Boxedwine's read is synchronous. On this loopback-only preview,
  // request just the missing scene on a rare first touch, then keep it in MEMFS.
  const table=Uint32Array.from({length:256},(_,v)=>{
    for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0)
    return v
  })
  function fetchScene(p){
    const req=new XMLHttpRequest()
    req.open('GET',new URL('data/'+p.file,base),false)
    req.overrideMimeType('text/plain; charset=x-user-defined')
    req.send()
    if(req.status!==200||req.responseText.length!==p.packed)throw Error('场景包不完整')
    const text=req.responseText,data=new Uint8Array(p.packed)
    for(let i=0;i<data.length;i++)data[i]=text.charCodeAt(i)&255
    const raw=unpack(p,data)
    if(raw.length!==p.size)throw Error('场景长度不符')
    let crc=-1
    for(let i=0;i<raw.length;i++){
      const v=raw[i]
      crc=(crc>>>8)^table[(crc^v)&255]
    }
    if((~crc>>>0)!==p.crc)throw Error('场景校验失败')
    live.set(raw,p.offset)
    p.ok=true
    unfilled--
    status.extra+=p.packed
  }
  const read=FS.read
  FS.read=function(stream,buf,offset,len,position,...rest){
    if((!status.complete||unfilled)&&stream.node.name==='dcity.zip'&&len){
      const at=position??stream.position
      const overlaps=p=>at<p.offset+p.size&&at+len>p.offset
      try{
        if(!status.complete&&(parts.some(p=>!p.ok&&(whole||!p.late)&&overlaps(p))||copies.some(c=>!c.ok&&overlaps(c))))throw Error('启动分块还未就绪')
        let lo=0,hi=lazy.length
        while(lo<hi){
          const mid=(lo+hi)>>>1,p=lazy[mid]
          if(p.offset+p.size<=at)lo=mid+1
          else hi=mid
        }
        for(let i=lo;i<lazy.length&&lazy[i].offset<at+len;i++){
          if(!lazy[i].ok)fetchScene(lazy[i])
        }
      }catch(err){
        status.error=err.message
        sessionStorage.setItem('dcity-full','1')
        throw err
      }
    }
    return read.call(this,stream,buf,offset,len,position,...rest)
  }
}}
})()
}
