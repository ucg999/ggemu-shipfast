import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

function setup(){
 const HEAPU8=new Uint8Array(4096),Module={cjddzspRAM:512,cjddzspBootReady:true,cjddzspInputMask:0}
 const m=new DataView(HEAPU8.buffer),put=(o:number,v:number)=>m.setUint32(512+o,v,true),get=(o:number)=>m.getUint32(512+o,true)
 const credits=[0x1fc,0x200,0x204],meters=[0x20c,0x210,0x214,0x218]
 put(0x180,0x40004)
 let released=0,pulses=0
 const window:any={Module,__arcadeGame:{loaded:true,paused:false},UcgCoinTrial:{nativeSample(){},allowInput:()=>false},cjddzspReleaseInputs(){released++;Module.cjddzspInputMask=0},async cjddzspPulse(){pulses++;for(const o of [...credits,...meters])put(o,get(o)+100)}}
 vm.runInNewContext(fs.readFileSync('public/arcade-cjbq/native-wallet.js','utf8'),{window,Module,HEAPU8,DataView,setTimeout,performance,document:{hidden:false,getElementById:()=>({textContent:''})}})
 return{native:window.cjddzspNative,Module,put,get,credits,meters,released:()=>released,pulses:()=>pulses}
}
test('CJBQ deposits normalize native 100-point pulse exactly once for each coin amount',async()=>{
 for(const amount of [1,10,100,1000]){
  const t=setup();await t.native.deposit(amount,'receipt');await t.native.deposit(amount,'receipt')
  assert.equal(t.pulses(),1);assert.equal(t.native.read().credit,amount);assert.equal(t.native.read().inserted,amount)
  for(const o of [...t.credits,...t.meters])assert.equal(t.get(o),amount)
  await t.native.clear(amount);assert.equal(t.native.read().credit,0);assert.equal(t.native.read().paidOut,amount)
 }
})
test('CJBQ cashout rejects gameplay, bonus games, transitional states and inconsistent credit copies',async()=>{
 const t=setup();for(const o of t.credits)t.put(o,52);t.put(0x230,12)
 for(const state of [0x50005,0x5000f,0x90004,0x40003]){t.put(0x180,state);await assert.rejects(t.native.clear(52));assert.equal(t.get(0x1fc),52)}
 t.put(0x180,0x40004);assert.equal(t.native.read().bet,0);await t.native.clear(52)
 t.put(0x200,1);assert.equal(t.native.read(),null)
})
test('guest round guard releases held gameplay keys without cancelling paid coin delivery',()=>{
 const t=setup();t.Module.cjddzspInputMask=4;t.native.frame();assert.equal(t.released(),0)
 t.Module.cjddzspInputMask=8;t.native.frame();assert.equal(t.released(),1)
 t.put(0x180,0x30003);assert.equal(t.native.read().canDeposit,true)
})
