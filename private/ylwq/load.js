'use strict';
// This adapter is specific to the supplied YLWQ 99 cabinet build.
;(()=>{
 const root=new URL('data/',document.currentScript.src)
 const boot=window.boot={received:0,total:0,complete:false,error:false}
 const archives=window.archives={}
 const files={
   'wine-core.zip':[44985050,'2250dcd769c19670343ed4e86b7bab715a55acf71901eb82a3a02de208987f4d'],
   'fish.zip':[67158955,'05205cf7a1c138d82729cebd0270e71ec2143298128da8f1074db1ba3152c09a']
 }
 boot.total=Object.values(files).reduce((sum,[length])=>sum+length,0)
 const cache=self.caches?caches.open('ucg-ylwq-1').catch(()=>null):null
 async function download(name){
   const [size,digest]=files[name],url=new URL(name,root).href,box=await cache
   for(let attempt=0;attempt<3;attempt++){
     const hit=!attempt&&box&&await box.match(url).catch(()=>null)
     let offset=0
     try{
       const res=hit||await fetch(url)
       if(!res.ok)throw Error(name)
       const data=new Uint8Array(size),reader=res.body.getReader()
       while(true){
         const {value,done}=await reader.read()
         if(done)break
         data.set(value,offset);offset+=value.length;boot.received+=value.length
       }
       if(offset!==size)throw Error(name)
       if(await hash(data)!==digest)throw Error(name)
       if(!hit&&box)void box.put(url,new Response(data)).catch(()=>{})
       return [name,data]
     }catch(e){
       boot.received-=offset
       if(attempt===2)throw e
       if(hit)await box.delete(url).catch(()=>{})
     }
   }
 }
 const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('')
 let live,spans,remaining=[],wake
 function fail(){
   boot.error=true
   sessionStorage.setItem('ylwq-full','1')
 }
 async function whole(){
   const entries=await Promise.all(['wine-core.zip','fish.zip'].map(download))
   boot.complete=true
   sessionStorage.removeItem('ylwq-full')
   return Object.fromEntries(entries)
 }
 async function prepare(){
   if(sessionStorage.getItem('ylwq-full'))return whole()
   const response=await fetch(new URL('layout.json',root)).catch(()=>null)
   if(!response?.ok)return whole()
   const raw=await response.arrayBuffer()
   if(await hash(raw)!=='c5654c32c984e66c262a0056899647d43bcabc16d943d36c529bdb2ab084c145')return whole()
   const layout=JSON.parse(new TextDecoder().decode(raw))
   spans=layout.spans
   boot.total=0
   for(const [name,meta] of Object.entries(layout.files)){
     files[name+'.bin']=meta
     boot.total+=meta[0]
   }
   const game=new Uint8Array(files['fish.zip'][0])
   const part=async name=>{
     const [,bytes]=await download(name+'.bin')
     let pos=0
     for(const [start,end] of layout.spans[name]){
       (live||game).set(bytes.subarray(pos,pos+end-start),start)
       pos+=end-start
     }
   }
   const runtime=async()=>{
     const [,packed]=await download('runtime.bin')
     const wine=new Uint8Array(files['wine-core.zip'][0])
     let src=0,dst=0
     for(const [offset,from,length] of layout.copies){
       const count=offset-dst
       wine.set(packed.subarray(src,src+count),dst)
       wine.copyWithin(offset,from,from+length)
       src+=count;dst=offset+length
     }
     wine.set(packed.subarray(src),dst)
     if(await hash(wine)!==files['wine-core.zip'][1])throw Error('启动文件校验失败')
     return wine
   }
   const [wine]=await Promise.all([runtime(),part('start')])
   boot.started=true
   remaining=['audio','reef','water','fish']
   async function finish(){
     while(remaining.length){
       await part(remaining[0])
       remaining.shift()
       if(wake){wake();wake=null}
     }
     if(await hash(live||game)!==files['fish.zip'][1])throw Error('场景校验失败')
     boot.complete=true
   }
   void finish().catch(fail)
   return {'wine-core.zip':wine,'fish.zip':game}
 }
 archives.ready=prepare().catch(e=>{fail();throw e})
 archives.mounted=bytes=>{
   live=bytes
   // Read-only progress from the actual guest file offsets. Never hand an
   // incomplete range to the emulator even on unusually fast hardware.
   const read=FS.read
   FS.read=function(stream,buffer,offset,length,position,...args){
     if(stream.node.name==='fish.zip'&&length){
       const at=position??stream.position
       if(remaining.some(name=>spans[name].some(([a,b])=>at<b&&at+length>a))){
         fail()
         throw Error('本次资源尚未到齐，下次将使用整包加载。')
       }
       if(MainLoop.currentFrameNumber<2)return read.call(this,stream,buffer,offset,length,position,...args)
       if(at>=30404051&&at<42763785)boot.phase='载入鱼群'
       else if(at>=42763785&&at<67090000)boot.phase='载入水面'
       else if(at>=15390000&&at<30404051)boot.phase='载入海底'
       else if(at>=201391&&at<10900000)boot.phase='载入音效'
       else if(at>=11258704&&at<14662462)boot.phase='载入画面'
     }
     return read.call(this,stream,buffer,offset,length,position,...args)
   }
   const monitor=FS.read
   archives.loaded=()=>{if(FS.read===monitor)FS.read=read;live=null}
   // Yield before the next group can be requested on a slow connection.
   // Count only running time, so a network stall never spends the next budget.
   let elapsed=0,start=performance.now()
   const limits={audio:4500,reef:10000,water:15000,fish:22000}
   MainLoop.preMainLoop.push(()=>{
     if(boot.error)return false
     if(boot.complete||!remaining.length)return true
     const now=performance.now(),limit=limits[remaining[0]]
     if(elapsed<limit)elapsed+=Math.min(100,now-start)
     start=now
     if(elapsed<limit)return true
     MainLoop.pause()
     wake=()=>{start=performance.now();MainLoop.resume()}
     return false
   })
 }
 const x=[20,340,1100,1420,1100,340],y=[450,20,20,450,880,880]
 const origin=[1,2,2,3,0,0].map(v=>v*Math.PI/2)
 const keys=['VBN','FGH','RTY','ZXC','ASD','QWE']
 const offsets=[950,148,370,592,814,12]
 const delta=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI
 window.setupFish=(makeTriggers,ready)=>{
   const trigger=makeTriggers(),meters=keys.map(()=>({deposited:0,won:0,spent:0}))
   let players,credit,base,last,checkAt=0
   // Pages move between VM launches. Validate the original six seat records,
   // their shared SaveData and the pristine score block before accepting coins.
   function locate(){
     const u=HEAPU32,f=HEAPF32,found=[],seats=[]
     for(let page=0;page+1024<=u.length;page+=1024){
       const i=page+69
       if(u[i-15]===11970&&u[i+8]===100&&u[i+10]===99&&
          u[i]===292&&u[i+1]===461&&u[i+2]===401&&u[i+3]===618&&u[i+4]===142970&&u[i+5]===40596)found.push(i)
       for(let n=0;n<6;n++){
         const j=page+offsets[n]
         if(f[j+2]===x[n]&&f[j+3]===y[n]&&u[j+12]===n&&u[j+13]===u[j]+60+n*4&&u[j+14]===1)seats[n]=j
       }
     }
     if(found.length!==1||!keys.every((_,n)=>seats[n]&&u[seats[n]]===u[seats[0]]))return
     credit=found[0];players=seats;base=u[seats[0]]
     // Discard the original cabinet save's credits in the transient VM only.
     u.fill(0,credit,credit+6)
     last=keys.map(()=>0)
     MainLoop.postMainLoop.push(()=>{sample();trigger.frame(performance.now())})
     archives.loaded?.()
     archives.ready=null
     ready()
   }
   function sample(){
     const u=HEAPU32
     for(let n=0;n<6;n++){
       const value=u[credit+n],change=value-last[n]
       if(u[players[n]]!==base||u[players[n]+13]!==base+60+4*n||value>9999999){boot.error=true;return}
       if(change<0)meters[n].spent-=change
       if(change>0)meters[n].won+=change
       last[n]=value
     }
   }
   window.demonState=()=>{
     if(typeof HEAPU32==='undefined'||!HEAPU32||typeof FS==='undefined')return null
     if(!players&&performance.now()>=checkAt){
       checkAt=performance.now()+600
       let bytes
       try{bytes=FS.lookupPath('/root/app/fish.zip/home/username/.wine/drive_c/files/backcln.dll').node.usedBytes}catch{}
       if(bytes===25)locate()
     }
     if(!players)return boot.phase&&document.querySelector('#canvas').width===1440?{hud:false,loading:true,mem:HEAPU32.byteLength}:null
     sample()
     return {hud:true,mem:HEAPU32.byteLength,seats:last.slice(),meters:meters.map(m=>({...m})),...meters[0]}
   }
   window.demonTrigger=(n,mode,write)=>trigger.set(n,mode,write,performance.now())
   window.fishControls=()=>({
     settings:n=>({power:HEAPU32[players[n]+14],weapon:0}),
     set(n,v){
       if(!Number.isSafeInteger(v)||v<1||v>99)throw Error('炮值范围为 1 到 99')
       HEAPU32[players[n]+14]=v
     },
     input(n,k,down){
       const key=keys[n]['ADL'.indexOf(k)]
       if(key)Module._boxedwineEmscriptenKey(key.charCodeAt(0)-61,key.toLowerCase().charCodeAt(0),down?1:0)
     },
     action(n,amount){
       sample()
       if(boot.error||!Number.isSafeInteger(amount)||amount<1||last[n]+amount>999999)throw Error('入分失败')
       // The native coin keys have a fixed denomination. Credit the exact
       // funded amount in one operation, separate from gameplay deltas.
       HEAPU32[credit+n]=last[n]+=amount
       meters[n].deposited+=amount
     }
   })
   let cursor=0
   const pages=new Set(),previous=new Map()
   window.demonArena=()=>{
     const u=HEAPU32,f=HEAPF32,targets=[]
     const angles=players.map((j,n)=>delta(f[(offsets[n]<178?players[n-1]+222:j)-178]-origin[n]))
     // Find pages containing native Fish records incrementally. Only aim at
     // moving, hittable fish. Do not use cached copies or decorative sprites.
     const end=Math.min(cursor+(pages.size?524288:4194304),u.length-24)
     for(let i=cursor;i<end;i+=2){
       if(u[i+1]>=base+8200&&u[i+1]<=base+9150&&u[i+5]<20&&(u[i+6]&0xff0000)===65536)pages.add(i>>>10)
     }
     cursor=end>=u.length-24?0:end
     for(const page of pages){
       let found=false
       for(let i=page*1024;i<(page+1)*1024;i+=2){
         if(u[i+1]<base+8200||u[i+1]>base+9150||u[i+5]>=20||(u[i+6]&0xff0000)!==65536)continue
         found=true
         const px=f[i+13],py=f[i+14],old=previous.get(i)
         previous.set(i,{x:px,y:py})
         if(!(px>60&&px<1380&&py>60&&py<840)||!old||old.x===px&&old.y===py)continue
         targets.push({x:px,y:py})
       }
       if(!found)pages.delete(page)
     }
     targets.aim=(seat,yaw)=>{
       let best=-Infinity,result=null
       for(const point of targets){
         const dx=point.x-x[seat],dy=point.y-y[seat]
         const angle=delta(Math.atan2(dx,-dy)-origin[seat])
         if(Math.abs(angle)>50)continue
         const score=1000/(200+Math.hypot(dx,dy))-.04*Math.abs(angle-yaw)
         if(score>best){result=angle;best=score}
       }
       return result
     }
     return {angles,targets}
   }
 }
})()
