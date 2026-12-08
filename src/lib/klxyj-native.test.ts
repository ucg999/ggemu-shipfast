import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const script=readFileSync(new URL('../../public/arcade-klxyj/native-wallet-v20.js',import.meta.url),'utf8')
function setup(){
 const heap=new Uint8Array(32772),ptr=4,ram=new DataView(heap.buffer,ptr,32768)
 let clock=0,pulses=0,native:any
 const window:any={__arcadeGame:{loaded:true,paused:false},klxyj104cnPulse:()=>{
  pulses++;for(const offset of [0xcc,0xd0,0xd8])ram.setUint32(offset,ram.getUint32(offset,true)+100,true)
  ram.setUint32(0x1b1c,ram.getUint32(0x1b1c,true)+100,true);return true
 }}
 vm.runInNewContext(script,{window,HEAPU8:heap,document:{hidden:false},performance:{now:()=>clock},setTimeout:(fn:Function)=>{
  clock+=30;ram.setUint32(0xd8,ram.getUint32(0xcc,true),true);native?.frame(ptr,32768);queueMicrotask(()=>fn())
 }})
 native=window.klxyj104cnNative
 ram.setUint32(0x18c,2,true);for(let i=0;i<121;i++)native.frame(ptr,32768)
 return {native,ram,frame:()=>native.frame(ptr,32768),pulses:()=>pulses}
}
test('native coin bridge adjusts all four denominations, counts only collected wins, clears credit',async()=>{
 for(const coins of [1,10,100,1000]){
 const t=setup();await t.native.deposit(coins*50,'deposit')
 assert.equal(t.native.read().credit,coins*50);assert.equal(t.native.read().inserted,coins*50);assert.equal(t.native.won(),0);assert.equal(t.pulses(),1)
 for(const offset of [0xcc,0xd0])t.ram.setUint32(offset,coins*50+75,true)
 t.frame();assert.equal(t.native.won(),75)
 await t.native.clear(coins*50+75);assert.equal(t.native.read().credit,0);assert.equal(t.native.read().paidOut,coins*50+75)
 }
})
test('pending wagers and winning rounds cannot be deposited into or cleared',async()=>{
 const t=setup();await t.native.deposit(50,'one');t.ram.setUint32(0x168,50,true)
 assert.equal(t.native.read().bet,1);await assert.rejects(t.native.deposit(50,'two'));await assert.rejects(t.native.clear(50))
 t.ram.setUint32(0x168,0,true);t.ram.setUint32(0x170,80,true);t.ram.setUint32(0x18c,19,true)
 assert.equal(t.native.read().bet,1);await assert.rejects(t.native.clear(50))
})

test('spent credit returning to the title allows the next deposit without clearing a live round',async()=>{
 const t=setup();await t.native.deposit(50,'one')
 for(const offset of [0xcc,0xd0,0xd8])t.ram.setUint32(offset,0,true)
 t.ram.setUint32(0x18c,25,true);t.frame()
 assert.equal(t.native.read().canDeposit,true)
 t.ram.setUint32(0x168,50,true);assert.equal(t.native.read().canDeposit,false)
 t.ram.setUint32(0x168,0,true);await t.native.deposit(50,'two')
 assert.equal(t.native.read().credit,50);assert.equal(t.pulses(),2)
})
