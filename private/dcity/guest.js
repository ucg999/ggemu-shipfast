'use strict';
// Disable the emulator's default keyboard and drag/drop entry points. The host owns every mapped key.
for (const event of ['keydown','keyup','keypress','drop','dragover']) {
  window.addEventListener(event,e=>{e.stopImmediatePropagation();e.preventDefault()},true)
}
const meterFile='/root/app/dcity.zip/home/username/.wine/drive_c/files/fish.dat'
let hud=false,frames=0,observed=0,seen=0,loading=false,lastCheck=-Infinity
const scratch=document.createElement('canvas')
scratch.width=160;scratch.height=42
const ctx=scratch.getContext('2d',{willReadFrequently:true})
function detectHUD(){
 const now=performance.now()
 if(hud||now-lastCheck<90)return
 lastCheck=now
 frames++
 // Confirm two independent score bars on two successive frames. The visible
 // surface may be the composited SDL canvas or its WebGL counterpart.
 for(const view of document.querySelectorAll('#canvas,#boxedwine-webgl-canvas-0')){
   if(view.width!==1280||view.height!==800)continue
   if(!loading){
     ctx.clearRect(0,0,160,42)
     ctx.drawImage(view,496,687,160,42,0,0,160,42)
     const sample=ctx.getImageData(0,0,160,42).data
     let white=0
     for(let i=0;i<sample.length;i+=4)if(Math.min(sample[i],sample[i+1],sample[i+2])>165)white++
     loading=white>200
   }
   ctx.clearRect(0,0,160,42)
   ctx.drawImage(view,192,758,80,42,0,0,80,42)
   ctx.drawImage(view,832,758,80,42,80,0,80,42)
   const px=ctx.getImageData(0,0,160,42).data
   let purple=0,green=0
   for(let i=0;i<px.length;i+=4){
     const r=px[i],g=px[i+1],b=px[i+2]
     if(i%640<320){if(r>95&&b>95&&g<r*.74)purple++}
     else if(g>95&&r<g*.74&&b<g*.74)green++
   }
   observed=Math.min(purple,green)
   if(observed>350){hud=++seen>=2;return}
 }
 seen=0
}
window.demonState=()=>{
  if(typeof FS==='undefined'||typeof HEAPU8==='undefined')return null
  let node
  try{node=FS.lookupPath(meterFile).node}catch{return null}
  if(!node?.contents||node.usedBytes!==32768)return null
  detectHUD()
  const raw=node.contents
  const v=new DataView(raw.buffer,raw.byteOffset,32768)
  const seats=[0,1,2,3].map(i=>v.getUint32(17024+256*i,true))
  const meters=[0,1,2,3].map(n=>({deposited:v.getUint32(17028+256*n,true),spent:v.getUint32(17072+256*n,true),won:v.getUint32(17080+256*n,true)}))
  return {meters,deposited:v.getUint32(17028,true),spent:v.getUint32(17072,true),won:v.getUint32(17080,true),seats,hud,loading,frames,observed,mem:HEAPU8.length}
}
// With the canvas inert, the host owns all real input. BoxedWine's OSS
// device opens on its first mouse event. Forward one pair in the unused
// top border after the cabinet starts, without focusing the iframe.
let wakeAt=-Infinity
window.demonEnableAudio=()=>{
 if(!hud||typeof Module==='undefined'||!Module._boxedwineEmscriptenMouseButton)return
 if(Module.boxedwineAudio||Module.SDL2?.audio?.scriptProcessorNode||performance.now()-wakeAt<2500)return
 wakeAt=performance.now()
 for(const down of [1,0])Module._boxedwineEmscriptenMouseButton(down,0,4,4,0)
}
window.demonInput=(k,down)=>{
  if(!['A','D','K','L','O','S','W'].includes(k))throw Error('不支持的按键')
  Module._boxedwineEmscriptenKey(k.charCodeAt(0)-61,k.toLowerCase().charCodeAt(0),down?1:0)
}



// A hidden tab can stop receiving animation frames. Hand the same loop to
// one paced worker, with no catch-up queue. The parent owns the session guard.
let background=null
window.demonBackground=step=>{
 if(!step){
   if(background){
     background.terminate();background=null
     MainLoop.resume()
   }
   return
 }
 if(background||!hud||pausedAt!==null||!MainLoop.running||!MainLoop.scheduler||!MainLoop.func)return
 let worker
 try{
   const url=URL.createObjectURL(new Blob(['onmessage=()=>setTimeout(()=>postMessage(1),32)'],{type:'text/javascript'}))
   try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
 }catch{return}
 const stop=()=>{if(background===worker)window.demonBackground(null)}
 worker.onerror=stop
 worker.onmessage=()=>{
   if(background!==worker)return
   if(!document.hidden)return stop()
   try{
     step()
     if(background!==worker)return
     MainLoop.currentFrameNumber++
     MainLoop.runIter(MainLoop.func)
     if(background===worker)worker.postMessage(1)
   }catch(e){stop();console.warn('后台机台暂停',e)}
 }
 MainLoop.pause()
 background=worker
 worker.postMessage(1)
}

// Park a fully settled cabinet only in this document. Do not serialize the VM.
let pausedAt=null
window.demonPause=()=>{
 if(!hud||pausedAt!==null||!MainLoop.running||!MainLoop.scheduler||!MainLoop.func)return false
 MainLoop.pause()
 pausedAt=MainLoop.currentFrameNumber
 return true
}
window.demonResume=async()=>{
 if(pausedAt===null)return false
 const at=pausedAt
 pausedAt=null
 MainLoop.resume()
 const end=performance.now()+2000
 do{
   await new Promise(done=>setTimeout(done,40))
   if(MainLoop.currentFrameNumber-at>=4&&MainLoop.scheduler)return true
 }while(performance.now()<end)
 return false
}

// Per-VM controls for the local cabinet. Only adjust the denomination,
// minimum stake and the player's selected stake. Scores remain guest-owned.
;(()=>{
 let seat=-1,coin=-1,minimum=-1
 const wait=t=>new Promise(resolve=>setTimeout(resolve,t))
 const u=()=>HEAPU32
 function findTables(){
   const ram=u(),low=[],den=[]
   for(let page=0;page+1024<=ram.length;page+=1024){
     let i=page+0x510/4
     if(ram[i]===1&&ram[i+8]===9&&ram[i+9]===10&&ram[i-22]===8&&ram[i-21]===12&&ram[i+10]===20)low.push(i)
     i=page+0xe88/4
     if(ram[i]===1&&ram[i+1]===10&&ram[i+2]===50&&ram[i+3]===100&&ram[i+4]===500&&ram[i+5]===1000&&ram[i+6]===5000&&ram[i+7]===10000)den.push(i)
   }
   if(low.length!==1||den.length!==1)throw Error('无法唯一确认本机版本的参数表')
   minimum=low[0];coin=den[0]
 }
 function normal(i){
   const r=u()
   return i>=0&&r[i]<2&&r[i+2]===r[i]&&r[i+1]<2&&r[i+3]>=1&&r[i+3]<=1000&&r[i+4]===0&&r[i+5]===0x42040000&&r[i+6]===0
 }
 function check(){
   const r=u()
   const special=seat>=0&&r[seat]>=2&&r[seat]<=4&&r[seat+2]===r[seat]&&r[seat+3]>=1&&r[seat+3]<=1000
   if((!special&&!normal(seat))||r[minimum+9]!==1||r[minimum-21]!==1000||r[coin+3]!==100||r[coin+6]!==5000)throw Error('机台参数未就绪')
 }
 async function tap(k){
   window.demonInput(k,true)
   await wait(150)
   window.demonInput(k,false)
   await wait(145)
 }
 window.demonSelector=async()=>{
   const press=async()=>{
     Module._boxedwineEmscriptenKey(44,32,1);await wait(165)
     Module._boxedwineEmscriptenKey(44,32,0);await wait(185)
   }
   await press()
   const r=u(),indices=[]
   for(let j=0x9cc/4;j<r.length-1;j+=1024)if(r[j]===1&&!r[j+1])indices.push(j)
   await press()
   let matched=indices.filter(i=>u()[i]===2)
   await press()
   matched=matched.filter(i=>u()[i]===3)
   if(matched.length!==1)throw Error('未能确认座位，请重新进入')
   const index=matched[0]
   return n=>{
     if(!Number.isInteger(n)||n<0||n>3||u()[index]>3)throw Error('座位不可用')
     u()[index]=n
   }
 }
 window.demonSetup=async(n=0)=>{
   if(seat>=0)return window.demonSettings()
   findTables()
   if(n!==0)(await window.demonSelector())(n)
   const ram=u(),candidates=[]
   for(let i=ram.indexOf(0x42040000,5);i>=5;i=ram.indexOf(0x42040000,i+1)){
     if(ram[i-2]===10&&normal(i-5))candidates.push(i-5)
   }
   // Confirm selected seat by observing the native K action before changing any setting.
   let changed=[]
   for(let i=0;i<3&&!changed.length;i++){
     await tap('K')
     changed=candidates.filter(index=>normal(index)&&u()[index+3]===12)
   }
   if(changed.length!==1)throw Error('未确认所选座位炮值，请重新进入')
   seat=changed[0]
   u()[minimum+9]=1;u()[minimum-21]=1000
   u()[seat+3]=10
   return window.demonSettings()
 }
 window.demonSettings=()=>{check();return {power:u()[seat+3],weapon:u()[seat]}}
 window.demonPower=n=>{
   check()
   if(!Number.isInteger(n)||n<1||n>1000)throw Error('炮值范围为 1–1000')
   u()[seat+3]=n
   return window.demonSettings()
 }
 window.demonCoin=n=>{
   check()
   if(!Number.isInteger(n)||n<1||n>500000)throw Error('投币面额异常')
   u()[coin+5]=n
 }
 window.demonWeapon=async()=>{
   const first=window.demonSettings().weapon
   for(let i=0;i<3;i++){
     await tap('S')
     const cur=window.demonSettings()
     if(cur.weapon!==first)return cur
   }
   throw Error('当前无法切换武器，请稍后重试。')
 }
})()


// The previous rapid-fire control produced about one press per 360 ms.
// Schedule edges on actual game frames. Unobserved key-up / key-down pairs
// would be lost, and delayed frames must not replay a backlog of shots.
function makeTriggers(){
 const seats=new Map()
 function set(n,mode,write,now){
   const old=seats.get(n)
   if(old?.mode===mode)return
   if(old?.down)old.write(false)
   seats.delete(n)
   if(!mode)return
   const period=mode===3?360/10:mode===2?360/3:0
   const delay=old?.down?1:0
   const t={mode,write,period,down:!delay,since:now,next:now+(delay?0:period)}
   seats.set(n,t)
   if(t.down)write(true)
 }
 function frame(now){
   for(const t of seats.values()){
     if(t.down){
       // Briefly release a native long press before it latches permanently.
       if(!t.period&&now-t.since<1400)continue
       t.down=false;t.write(false)
     }else if(now>=t.next){
       t.next=t.period?Math.max(t.next+t.period,now+t.period*.5):now
       t.since=now;t.down=true;t.write(true)
     }
   }
 }
 return {set,frame}
}

// Cabinet sends textured quads, never accepts game state from the remote seat.
function capture(w,aimOnly=false){
 // Solo seats need only sprite bounds, never texture copies or a pixel readback.
 const triggers=makeTriggers()
 if(aimOnly)w.demonTrigger=(n,mode,write)=>triggers.set(n,mode,write,performance.now())
 let sight=null,arena=null,shadow=null,watchUntil=0,scanAt=0
 if(aimOnly)w.demonArena=()=>{
   const now=performance.now()
   watchUntil=now+500
   return sight&&now-sight.at<260?sight:null
 }

 const textures=new WeakMap(),uniforms=new WeakMap()
 let current=null,model=null,projection=null,vertices=null,src=770,dst=771,blend=true,serial=0
 let out=new ArrayBuffer(65536),words=new Uint16Array(out),pos=2,assets=new Map()
 const scene={frame:null,count:0,missing:0,loaded:0}
 const proto=w.WebGL2RenderingContext.prototype
 const wrap=(name,fn)=>{
   const orig=proto[name]
   proto[name]=function(...args){const result=orig.apply(this,args);fn(this,args,result);return result}
 }
 wrap('getUniformLocation',(_,a,v)=>{if(v)uniforms.set(v,a[1])})
 wrap('uniformMatrix4fv',(_,a)=>{
   const name=uniforms.get(a[0])||'',v=a[2],i=a[3]||0
   if(name.includes('modelview'))model=[v[i],v[i+1],v[i+4],v[i+5],v[i+12],v[i+13]]
   if(name.includes('projection'))projection=[v[i],v[i+5],v[i+12],v[i+13]]
 })
 wrap('bindTexture',(_,a)=>{if(a[0]===3553)current=a[1]})
 wrap('texSubImage2D',(g,a)=>{
   const [,level,x,y,width,height,format,type,data,start=0]=a
   if(level||!current||x||y||format!==6408||type!==5121||!data?.buffer||width*height>4194304||!width||!height)return
   if(aimOnly){textures.set(current,{width,height});return}
   const len=width*height*4
   if(len+start>data.byteLength)return
   const bytes=new Uint8ClampedArray(len)
   bytes.set(new Uint8Array(data.buffer,data.byteOffset+start,len))
   const tile={id:++serial,width,height,bytes}
   textures.set(current,tile)
   if(scene.prepare)scene.prepare(tile)
   scene.loaded+=len
 })
 wrap('bufferSubData',(_,a)=>{
   if(a[0]===34962&&a[2]?.byteLength>=96)vertices=new DataView(a[2].buffer,a[2].byteOffset+(a[3]||0)*a[2].BYTES_PER_ELEMENT,96)
 })
 for(const name of ['blendFuncSeparate','blendFunc'])wrap(name,(_,a)=>{src=a[0];dst=a[1]})
 for(const name of ['enable','disable'])wrap(name,(_,a)=>{if(a[0]===3042)blend=name==='enable'})
 let miss=0
 wrap('clear',(_,a)=>{
   if(!(a[0]&16384))return
   if(aimOnly){
     const now=performance.now()
     shadow=null
     arena=now<watchUntil&&now>=scanAt?{at:now,targets:[],angles:[null,null,null,null]}:null
     return
   }
   pos=2;assets.clear();miss=0
 })
 wrap('drawArrays',(g,a)=>{
   if(aimOnly&&!arena)return
   const tex=textures.get(current)
   if(!model||!vertices||!tex||a[0]!==5||a[2]!==4||pos+26>words.length){miss++;return}
   const m=model,p=projection||[1/960,-1/540,0,0],v=vertices
   if(aimOnly){
     const gun=tex.width===220&&tex.height>=145&&tex.height<=165
     const foot=tex.width===100&&tex.height===64
     if(!gun&&!foot&&!shadow)return
     const x0=v.getFloat32(0,true),y0=v.getFloat32(4,true)
     const x=(x0+v.getFloat32(72,true))/2,y=(y0+v.getFloat32(76,true))/2
     const cx=((x*m[0]+y*m[2]+m[4])*p[0]+p[2]+1)*640
     const cy=(1+(x*m[1]+y*m[3]+m[5])*p[1]+p[3])*360
     if(gun){
       const dx=v.getFloat32(24,true)-x0,dy=v.getFloat32(28,true)-y0
       const angle=Math.atan2((dx*m[0]+dy*m[2])*p[0]*640,-(dx*m[1]+dy*m[3])*p[1]*360)
       // Both weapon sprites rotate around a pivot at the base of the seat.
       const n=Math.floor(cx/320)
       if(n>=0&&n<4&&Math.abs(cx-160-320*n-69*Math.sin(angle))<16&&Math.abs(cy-700+69*Math.cos(angle))<18)
         arena.angles[n]=angle*180/Math.PI
     }else if(foot){
       // A foot shadow is followed by its monster. Ignore scenery, HUD, coins and projectiles.
       shadow={x:cx,y:cy}
       return
     }else if(shadow&&Math.abs(cx-shadow.x)<50&&cy<shadow.y&&cy>shadow.y-210&&
       cx>12&&cx<1268&&cy>45&&cy<590&&tex.height>=90){
       arena.targets.push({x:cx,y:cy,score:1,size:tex.height})
     }
     shadow=null
     return
   }
   words[pos++]=tex.id
   words[pos++]=!blend?0:dst===1?(src===1?3:2):src===1?4:1
   assets.set(tex.id,tex)
   for(let j=0;j<96;j+=24){
     const x=v.getFloat32(j,true),y=v.getFloat32(j+4,true)
     const cx=(x*m[0]+y*m[2]+m[4])*p[0]+p[2],cy=-((x*m[1]+y*m[3]+m[5])*p[1]+p[3])
     words[pos++]=Math.round(Math.max(-32767,Math.min(32767,cx*8192)))
     words[pos++]=Math.round(Math.max(-32767,Math.min(32767,cy*8192)))
     words[pos++]=Math.round(v.getFloat32(j+16,true)*65535)
     words[pos++]=Math.round(v.getFloat32(j+20,true)*65535)
     words[pos++]=v.getUint16(j+12,true);words[pos++]=v.getUint16(j+14,true)
   }
 })
 wrap('blitFramebuffer',(_,a)=>{
   if(a[2]!==1280||a[3]!==720||a[5]!==800)return
   if(aimOnly){
     triggers.frame(performance.now())
     if(arena){sight=arena;scanAt=arena.at+50;arena=null}
     return
   }
   scene.missing=miss;scene.count=(pos-2)/26
   if(!scene.frame||pos===2)return
   words[0]=++scene.tick;words[1]=scene.count
   scene.frame(out.slice(0,pos*2),assets)
 })
 scene.tick=0
 return scene
}


if(window.setupFish)window.setupFish(makeTriggers,()=>{hud=true})
else if(location.search.includes('&scene=1'))window.cabinetScene=capture(window)
else if(window.WebGL2RenderingContext)capture(window,true)
