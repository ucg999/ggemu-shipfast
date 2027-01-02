import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source=readFileSync('private/ylwq/load.js','utf8')
const logic=source.slice(source.indexOf(' const tides='),source.indexOf(' window.setupFish='))
const {nativeHit,applyFishHealth,createTideClock}=vm.runInNewContext(logic+'\n;({nativeHit,applyFishHealth,createTideClock})')
const row=0xc40/4
function cabinet(){
 const u=new Uint32Array(1024).fill(0xdeadbeef)
 const bytes=new Uint8Array(u.buffer)
 bytes.set(Buffer.from('8d4c911c0f8f6d0100008b0e8b56042bd1b8abaaaa2af7eac1fa048bc2c1e81f03c23bc70f86930100008d041950','hex'),row*4)
 bytes.fill(0xcc,row*4+0x1c7,row*4+0x1e0)
 return {u,bytes}
}

test('99 cannon applies shared health only to the supplied cabinet hit path',()=>{
 const {u,bytes}=cabinet(),before=bytes.slice(),start=row*4
 assert.deepEqual(Array.from(u.slice(row,row+nativeHit.length)),Array.from(nativeHit))
 assert.equal(applyFishHealth(u,row),true)
 assert.deepEqual(bytes.slice(0,start),before.slice(0,start))
 assert.deepEqual(bytes.slice(start+46,start+0x1c7),before.slice(start+46,start+0x1c7))
 assert.deepEqual(bytes.slice(start+0x1e0),before.slice(start+0x1e0))
 assert.equal(u[row+0x1d8/4],4)
 assert.equal(applyFishHealth(u,row),false)
 // Six counters, then (hits - 1) * 8 compared to fish value.
 assert.equal(Buffer.from(bytes.slice(start+18,start+39)).toString('hex'),'31d26a065903548818e2fa4ac1e203e8a101000090')
 // Check the original animation limit, vector boundary and net-only paths.
 const view=new DataView(u.buffer,start)
 const resume=0x16c66
 assert.equal(resume+view.getInt32(34,true),0x16e07)
 assert.equal(resume+view.getInt32(0x1c7+5,true),0x16e18)
 assert.equal(Buffer.from(bytes.slice(start+0x1c7,start+0x1d7)).toString('hex'),'8b0c240391b20100008b48043b5104c3')
 for(const [offset,op,dest] of [[0,0x8f,0x16db7],[12,0x83,0x16dfd],[39,0x8c,0x16dac]]){
   assert.equal(view.getUint16(offset),0xf00+op)
   assert.equal(0x16c40+offset+6+view.getInt32(offset+2,true),dest)
 }
})

test('a mismatched cabinet leaves the whole guest page intact',()=>{
 for(let i=0;i<46+25;i++){
   const {u,bytes}=cabinet()
   bytes[row*4+(i<46?i:0x1c7+i-46)]^=1
   const before=bytes.slice()
   assert.equal(applyFishHealth(u,row),false)
   assert.deepEqual(bytes,before)
 }
})

test('all six opening orders are possible and consecutive rounds never repeat a boundary',()=>{
 const orders=new Set<string>()
 for(const start of [0.1,0.5,0.9])for(const next of [0.1,0.9]){
   let count=0
   const clock=createTideClock(()=>count++%2?next:start)
   let last=''
   for(let round=0;round<30;round++){
     let second=round*120
     const order=[]
     for(let n=0;n<3;n++){
       const phase=clock(second)
       assert.notEqual(phase.name,last)
       last=phase.name
       order.push(last)
       second+=phase.left
       assert.equal(clock(second-1).left,1)
     }
     assert.equal(second,(round+1)*120)
     assert.equal(new Set(order).size,3)
     if(!round)orders.add(order.join('/'))
   }
   assert.equal(count,60)
 }
 assert.equal(orders.size,6)
})

test('the entire table follows a two-minute cycle, independent of balances or fire mode',()=>{
 let draw=0
 const tideAt=createTideClock(()=>draw++%2?0.8:0)
 for(const [time,name,left,bonus] of [
   [0,'普通',60,4],[59,'普通',1,4],[60,'丰收',25,60],[84,'丰收',1,60],
   [85,'挑战',35,0],[119,'挑战',1,0],[120,'普通',60,4],[12060,'丰收',25,60]
 ] as const){
   assert.deepEqual({...tideAt(time)},{name,left,bonus})
 }
 const hits=(t:number,score:number)=>1+Math.max(0,Math.ceil((score-tideAt(t).bonus)/8))
 assert.deepEqual([2,10,20,60].map(v=>hits(0,v)),[1,2,3,8])
 assert.deepEqual([2,10,20,60].map(v=>hits(85,v)),[2,3,4,9])
 assert.deepEqual([2,10,20,60].map(v=>hits(60,v)),[1,1,1,1])
})

test('a late seat and a top-up do not restart the guest clock or alter any scores',()=>{
 const u=new Uint32Array(3*1024),f=new Float32Array(u.buffer)
 u.set(cabinet().u)
 const credit=1024+69
 u[credit-15]=11970
 u.set([292,461,401,618,142970,40596,0,0,100,0,99],credit)
 for(const [n,offset] of [950,148,370,592,814,12].entries()){
   const j=2048+offset
   u[j]=23204056
   f[j+2]=[20,340,1100,1420,1100,340][n]
   f[j+3]=[450,20,20,450,880,880][n]
   u.set([n,u[j]+60+n*4,1],j+12)
 }
 const api:any={},frames:(()=>void)[]=[]
 let now=90000,draw=0
 vm.runInNewContext(source.slice(source.indexOf(' const x=[20,'),source.lastIndexOf('})()')),{
   Math:Object.assign(Object.create(Math),{random:()=>draw++%2?0.8:0}),
   window:api,HEAPU32:u,HEAPF32:f,boot:{},archives:{},
   MainLoop:{preMainLoop:frames,postMainLoop:[]},performance:{now:()=>now},
   FS:{lookupPath:()=>({node:{usedBytes:25}})}
 })
 api.setupFish(()=>({}),()=>{})
 assert.equal(api.demonState().tide,undefined)
 const controls=api.fishControls()
 controls.action(0,2000)
 controls.set(0,10)
 for(const [elapsed,bonus] of [[0,4],[60000,60],[85000,0],[120000,4],[120060000,60]]){
   now=90000+elapsed
   frames[0]()
   if(elapsed===60000)controls.action(5,500)
   if(elapsed===85000)controls.action(0,100)
   assert.equal(api.demonState().tide.bonus,bonus)
   assert.equal(u[row+0x1d8/4],bonus)
 }
 assert.equal(draw,6)
 assert.deepEqual(Array.from(api.demonState().seats),[2100,0,0,0,0,500])
 assert.equal(controls.settings(0).power,10)
})
