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
 // The 99 cabinet normally decodes the same UI sheets for every seat.
 // Reuse 1P's immutable texture handles, keeping individual sprites, colors
 // and the six unique base textures. Only this guest build is supported.
 const sheets=[
   [0x387f,0,8],[0x392d,4,12],[0x39cf,92,76],[0x3a87,8,16],
   [0x3bc2,32,20],[0x3cd9,36,24],[0x3d6f,12,28],[0x3ecc,40,36],
   [0x4006,108,40],[0x4022,112,44],[0x41c2,44,52],
   [0x428d,72,56],[0x42a9,76,60],[0x42c5,80,64],[0x42e1,84,68],[0x42fd,88,72],
   [0x45df,16,84],[0x45fb,20,88],[0x4617,24,92],[0x4633,96,80],[0x464f,100,96],[0x466b,104,100]
 ]
 function prepareGraphics(){
   const u=HEAPU32,b=HEAPU8,found=[[],[],[]]
   for(let j=0;j+1024<=u.length;j+=1024){
     if(u[j+0x830/4]===0x8b08478b&&u[j+0x890/4]===0xfffc45c7)found[0].push(j*4)
     if(u[j+0x840/4]===0x6aec8b55&&u[j+0x880/4]===0x158b0446)found[1].push(j*4)
     if(u[j+0x28c/4]>>>8===0x04468b&&u[j+0x2a8/4]>>>8===0x04468b)found[2].push(j*4)
   }
   if(!found.every(list=>list.length===1))return false
   const [water,ui1,ui2]=found.map(list=>list[0])
   const offset=at=>(at<0x4000?ui1:ui2)+(at&4095)
   const same=(at,bytes)=>bytes.every((x,i)=>b[at+i]===x)
   // All texture loads in this set have one of two exact layouts.
   for(const [at,index] of sheets){
     const path=[0x30+index,0xb6,0x43,0],pos=offset(at)
     if(!same(pos,[139,70,4,139,21,...path,139,8,106,0,106,0,82,80,139,129,132,1,0,0,255,208])&&
        !same(pos,[139,70,4,139,13,...path,139,16,139,146,132,1,0,0,106,0,106,0,81,80,255,210]))return false
   }
   // Use nine evenly spaced water frames for all 27 animation slots.
   const original='c745fcffffffffd905102843006aff518bc8d91c24894694e8236e010083c30483c60481fb9cb643000f8c71ffffff'
   if(!same(water+0x890,original.match(/../g).map(h=>parseInt(h,16))))return false
   b.set([
     0x83,0x4d,0xfc,0xff,0x6a,0xff,0x68,0xcd,0xcc,0x4c,0x3f,0x8b,0xc8,
     0x89,0x46,0x94,0x89,0x46,0x98,0x89,0x46,0x9c,0x90,0x90
   ],water+0x890)
   b[water+0x8af]=12
   b[water+0x8b2]=12
   // Preserve the existing 25-byte call sites. The last 14 bytes in five
   // adjacent sites form the shared texture lookup for this guest.
   const start=0x428d+11
   for(const [at,index,field] of sheets){
     const delta=start-at-9
     b.set([0xb1,index,0xb2,field,0xe8,delta&255,delta>>>8&255,delta>>>16&255,delta>>>24,0xeb,14],offset(at))
   }
   // Load Game::player[0] and return its texture for later seats.
   b.set([0xa1,0,0xd1,0x43,0,0x8b,0x80,0xb4,0,0,0,0xeb,15],offset(start))
   b.set([0x39,0xf0,0x74,24,0x0f,0xb6,0xd2,0x8b,4,16,0xc3],offset(start+28))
   // For 1P keep HGE's normal Texture_Load(filename,0,false).
   b.set([0x0f,0xb6,0xc9,0x8b,0x89,0x30,0xb6,0x43,0,0x8b,0x46,4,0xeb,14],offset(start+56))
   b.set([0x8b,16,106,0,106,0,81,80,0xeb,18],offset(start+84))
   b.set([255,146,132,1,0,0,0xc3],offset(start+112))
   return true
 }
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
   // Guest text pages become available after the exe is mapped. Once
   // graphics have begun loading keep the original path if not matched.
   let graphicsReady=false,nextProbe=0
   MainLoop.preMainLoop.push(()=>{
     if(graphicsReady||boot.phase||performance.now()<nextProbe)return
     nextProbe=performance.now()+600
     graphicsReady=prepareGraphics()
   })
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
 // A seat counts for two seconds after the native cabinet fired a shot.
 // Use the native shot timestamp, not the trigger, balance or seat reservation.
 const firingWindow=2000
 const damage=[2,3,4,5,6,8]
 const normalOpening=[0,1,1,2,3,4]
 const tides=[
   {duration:48,name:'普通',bonus:normalOpening,damage},
   {duration:25,name:'丰收',bonus:[2,3,4,5,6,8],damage},
   {duration:17,name:'挑战',bonus:[-1,0,0,0,0,0],damage},
   // Keep the normal two-hit threshold. Only subsequent hits get a boost.
   {duration:12,name:'爆发',bonus:normalOpening,damage:[12,14,16,18,20,24]},
   // Use part of the challenge interval for tougher fish. No score adjustment.
   {duration:18,name:'低谷',bonus:[-2,-3,-4,-5,-6,-7],damage:[1,2,3,4,5,6]}
 ]
 // One extra shared hit for every fish. Subtract one hit of the current
 // tier so a seat change never charges the fish a second time.
 function openingCredit(phase,tier){
   return phase.bonus[tier]-phase.damage[tier]
 }
 function trackGunners(u,players){
   const stamps=players.map(j=>u[j+7]),until=players.map(()=>0)
   return (heap,meters,now)=>{
     let count=0
     for(let n=0;n<players.length;n++){
       const shot=heap[players[n]+7]
       if(shot!==stamps[n]){
         stamps[n]=shot
         if(meters[n].deposited>0)until[n]=now+firingWindow
       }
       if(now<until[n])count++
     }
     return count
   }
 }
 const roundLength=tides.reduce((sum,p)=>sum+p.duration,0)
 function createTideClock(random=Math.random){
   let round=-1,order=[]
   return (seconds,gunners)=>{
     const cycle=Math.floor(seconds/roundLength)
     if(round!==cycle){
       // Exclude an immediate repeat, then shuffle the remaining phases.
       const choices=tides.filter(p=>p!==order.at(-1))
       const first=choices[Math.floor(random()*choices.length)]
       const rest=tides.filter(p=>p!==first)
       for(let i=rest.length-1;i>0;i--){
         const j=Math.floor(random()*(i+1))
         ;[rest[i],rest[j]]=[rest[j],rest[i]]
       }
       order=[first,...rest]
       round=cycle
     }
     const tier=Math.max(1,gunners)-1
     let t=seconds%roundLength
     for(const phase of order){
       if(t<phase.duration)return {name:phase.name,gunners,bonus:openingCredit(phase,tier),damage:phase.damage[tier],left:phase.duration-t}
       t-=phase.duration
     }
   }
 }
 // Only for the supplied YLWQ 99 guest. Player::IsHitFish records the
 // hit before this point. Pool the six native m_playerhit counters.
 const nativeHit=[0x1c914c8d,0x016d8f0f,0x0e8b0000,0x2b04568b]
 const ruleOffset=(0x998-0xc40)/4
 function applyFishHealth(u,row){
   const bytes=new Uint8Array(u.buffer,u.byteOffset+row*4,46)
   const tail=new Uint8Array(u.buffer,u.byteOffset+row*4+0x1c7,25)
   const original='8d4c911c0f8f6d0100008b0e8b56042bd1b8abaaaa2af7eac1fa048bc2c1e81f03c23bc70f86930100008d041950'
   if(!bytes.every((b,i)=>b===parseInt(original.slice(2*i,2*i+2),16)))return false
   if(!tail.every(b=>b===0xcc)||u[row+ruleOffset]!==0xcccccccc||u[row+ruleOffset+1]!==0xcccccccc)return false
   // Two data words in the verified alignment before IsHitFish hold
   // damage and signed opening credit. Read them relative to the guest
   // return address so a relocated cabinet still uses its own table.
   tail.set([
     0x8b,0x0c,0x24,                           // return address +0x16c66
     0x0f,0xaf,0x91,0x32,0xfd,0xff,0xff,        // multiply by damage at +0x16998
     3,0x91,0x36,0xfd,0xff,0xff,               // add opening credit at +0x1699c
     0x8b,0x48,4,0x3b,0x51,4,0xc3             // compare with fish.cent, return
   ])
   // +0x16c40 to +0x16c6d, before the original HitFishJL call.
   bytes.set([
     0x0f,0x8f,0x71,1,0,0,                      // jg next fish (coin animations)
     0x8d,4,0x19,0x3b,0x46,4,0x0f,0x83,0xab,1,0,0, // fish >= vector.end
     0x31,0xd2,0x6a,6,0x59,                     // total = 0, seat = 6
     3,0x54,0x88,0x18,0xe2,0xfa,                // sum six counters at +28..+48
     0x4a,0x90,0x90,0x90,                       // total - 1, scaled by current tier
     0xe8,0xa1,1,0,0,0x90,                      // phase comparison at +0x16e07
     0x0f,0x8c,0x3f,1,0,0,0x50                  // below: net only, else push fish
   ])
   u[row+ruleOffset]=damage[0]
   u[row+ruleOffset+1]=openingCredit(tides[0],0)
   return true
 }
 window.setupFish=(makeTriggers,ready)=>{
   const trigger=makeTriggers(),meters=keys.map(()=>({deposited:0,won:0,spent:0}))
   let players,credit,base,last,checkAt=0,ruleWord,countGunners,startedAt,tick=-1,tide
   const tideAt=createTideClock()
   function advanceTide(){
     if(startedAt===undefined)return
     const now=performance.now(),seconds=Math.floor((now-startedAt)/1000)
     const gunners=countGunners(HEAPU32,meters,now)
     if(seconds===tick&&gunners===tide?.gunners)return
     tick=seconds
     tide=tideAt(seconds,gunners)
     HEAPU32[ruleWord]=tide.damage
     HEAPU32[ruleWord+1]=tide.bonus
   }
   // Pages move between VM launches. Validate the original six seat records,
   // their shared SaveData and the pristine score block before accepting coins.
   function locate(){
     const u=HEAPU32,f=HEAPF32,found=[],seats=[],hitSites=[]
     for(let page=0;page+1024<=u.length;page+=1024){
       // Only the offset within the guest page is stable between boots.
       const row=page+0xc40/4
       if(u[row]===nativeHit[0]&&nativeHit.every((v,n)=>u[row+n]===v))hitSites.push(row)
       const i=page+69
       if(u[i-15]===11970&&u[i+8]===100&&u[i+10]===99&&
          u[i]===292&&u[i+1]===461&&u[i+2]===401&&u[i+3]===618&&u[i+4]===142970&&u[i+5]===40596)found.push(i)
       for(let n=0;n<6;n++){
         const j=page+offsets[n]
         if(f[j+2]===x[n]&&f[j+3]===y[n]&&u[j+12]===n&&u[j+13]===u[j]+60+n*4&&u[j+14]===1)seats[n]=j
       }
     }
     if(found.length!==1||!keys.every((_,n)=>seats[n]&&u[seats[n]]===u[seats[0]]))return
     if(hitSites.length!==1||!applyFishHealth(u,hitSites[0])){boot.error=true;return}
     ruleWord=hitSites[0]+ruleOffset
     countGunners=trackGunners(u,seats)
     MainLoop.preMainLoop.push(advanceTide)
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
     return {hud:true,tide,mem:HEAPU32.byteLength,seats:last.slice(),meters:meters.map(m=>({...m})),...meters[0]}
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
       if(startedAt===undefined){startedAt=performance.now();advanceTide()}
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
