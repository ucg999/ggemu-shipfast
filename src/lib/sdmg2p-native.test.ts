import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const script=readFileSync(new URL('../../public/arcade-sdmg2p/native-wallet.js',import.meta.url),'utf8')
test('default cabinet settings select the verified maximum main rate without preloaded credit',()=>{
 const seed=readFileSync(new URL('../../public/arcade-sdmg2p/settings-max.bin',import.meta.url))
 assert.equal(seed.length,16384)
 assert.equal(seed[0xad8^1],7) // Native rate table index 7 is 83, its final entry.
 assert.equal(seed[0xadd^1],2) // Double-up rate remains 94.
 assert.equal(seed.readUInt16LE(0x1b4),0)
 assert.equal(seed.readUInt16LE(0x1b6),0)
 assert.equal(seed.readUInt16LE(0xb5c),0)
})
function setup(){
 const heap=new Uint8Array(16388),ptr=4,ram=new DataView(heap.buffer,ptr,16384)
 let native:any,clock=0,pulses=0,pauses=0
 const window:any={__arcadeGame:{loaded:true,paused:false},sdmg2pPulse:()=>{
  pulses++;for(const a of [0x1b4,0x1b6])ram.setUint16(a,ram.getUint16(a,true)+1,true)
  ram.setUint16(0xb5c,ram.getUint16(0xb5c,true)+1,true);ram.setUint16(0x52,0x2e01,true);return true
 }}
 const Module={pauseMainLoop:()=>{pauses++;ram.setUint16(0x52,0x2e02,true)},resumeMainLoop(){},startArcadeClock(){}}
 vm.runInNewContext(script,{window,Module,HEAPU8:heap,document:{hidden:false},performance:{now:()=>clock},setTimeout:(fn:Function)=>{clock+=30;native?.frame(ptr,16384);queueMicrotask(()=>fn())}})
 native=window.sdmg2pNative;ram.setUint16(0x52,0x1701,true);ram.setUint8(0xe3^1,1)
 for(let i=0;i<121;i++)native.frame(ptr,16384)
 return {native,ram,window,pauses:()=>pauses,pulses:()=>pulses,frame:()=>native.frame(ptr,16384)}
}
test('one native coin costs one point; deposits do not count as wins and refunds clear both copies',async()=>{
 const t=setup();assert.equal(t.native.read().canDeposit,true);await t.native.deposit(1,'one')
 assert.equal(t.native.read().credit,1);assert.equal(t.native.read().inserted,1);assert.equal(t.native.won(),0);assert.equal(t.pulses(),1)
 for(const a of [0x1b4,0x1b6])t.ram.setUint16(a,9,true);t.frame();assert.equal(t.native.won(),8)
 await t.native.clear(9);assert.equal(t.native.read().paidOut,9);assert.equal(t.native.read().credit,0)
})
test('a real hand blocks deposit and refund; zero-credit attract can accept a new coin',async()=>{
 const t=setup();await t.native.deposit(1,'one');t.ram.setUint8(0xe3^1,0);t.ram.setUint16(0x52,0x2e0e,true)
 assert.equal(t.native.read().bet,1);await assert.rejects(t.native.clear(1));await assert.rejects(t.native.deposit(1,'two'))
 for(const a of [0x1b4,0x1b6])t.ram.setUint16(a,0,true);t.ram.setUint8(0xe3^1,1)
 assert.equal(t.native.read().canDeposit,true);await t.native.deposit(1,'two');assert.equal(t.native.read().credit,1)
})
test('mismatched native credit copies are rejected',()=>{
 const t=setup();t.ram.setUint16(0x1b4,1,true);assert.equal(t.native.read(),null)
})

test('exit retains the settlement boundary when the current frame enters setup',async()=>{
 const t=setup();await t.native.deposit(1,'one');t.ram.setUint8(0xe3^1,0);t.ram.setUint16(0x52,0x2e0e,true)
 t.window.sdmg2pSessionClosing=true;t.frame();assert.equal(t.pauses(),0)
 t.ram.setUint16(0x52,0x2e01,true);t.frame();assert.equal(t.pauses(),1)
 assert.equal(t.native.read().state,0x2e02);assert.equal(t.native.read().bet,0)
 await t.native.clear(1);assert.equal(t.native.read().credit,0)
})
