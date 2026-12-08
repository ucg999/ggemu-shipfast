import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
function setup(){
 const heap=new Uint8Array(33000),ptr=32,ram=new DataView(heap.buffer,ptr,32768),window:any={__arcadeGame:{loaded:true,paused:false}}
 let native:any,pulses=0,fail=false
 const setCredit=(n:number)=>{for(const a of [0x11c,0x120,0x12c])ram.setUint32(a,n,true)}
 window.chessc2Pulse=(code:string)=>{pulses++;if(fail)return true;if(code==='Digit5'){setCredit(ram.getUint32(0x11c,true)+5);ram.setUint32(0x1b98,ram.getUint32(0x1b98,true)+5,true)}else if(code==='KeyW'){ram.setUint32(0x1b9c,ram.getUint32(0x1b9c,true)+ram.getUint32(0x124,true),true);ram.setUint32(0x124,0,true)}native.frame(ptr,32768);return true}
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-chessc2/native-wallet.js',import.meta.url),'utf8'),{window,HEAPU8:heap,DataView,performance,document:{hidden:false},setTimeout})
 native=window.chessc2Native;ram.setUint32(0x1ec,2,true);for(let i=0;i<121;i++)native.frame(ptr,32768)
 return {native,ram,setCredit,frame:()=>native.frame(ptr,32768),pulses:()=>pulses,fail:()=>{fail=true;native.wait=async(fn:Function)=>{if(!fn())throw Error('timeout')}}}
}
test('all four coin choices retain original five-point denomination without counting deposits as wins',async()=>{
 for(const coins of [1,10,100,1000]){const t=setup();await t.native.deposit(coins*5,'d');assert.equal(t.native.read().credit,coins*5);assert.equal(t.native.read().inserted,coins*5);assert.equal(t.pulses(),1);assert.equal(t.native.won(),0)}
})
test('score accumulates independently and refund acknowledges output before clearing principal',async()=>{
 const t=setup();await t.native.deposit(50,'d');t.ram.setUint32(0x124,24,true);t.frame();assert.equal(t.native.read().credit,74);assert.equal(t.native.won(),24)
 await t.native.clear(74,'r');assert.equal(t.ram.getUint32(0x1b9c,true),24);assert.equal(t.native.read().credit,0);assert.equal(t.native.read().paidOut,74);assert.equal(t.native.won(),24)
})
test('pending hand, mismatched copies and failed output acknowledgement cannot erase balances',async()=>{
 const t=setup();await t.native.deposit(50,'d');t.ram.setUint32(0x1c4,5,true);assert.equal(t.native.read().bet,1);await assert.rejects(t.native.clear(50,'r'));await assert.rejects(t.native.deposit(5,'d2'))
 t.ram.setUint32(0x1c4,0,true);t.ram.setUint32(0x120,49,true);assert.equal(t.native.read(),null);t.ram.setUint32(0x120,50,true)
 t.ram.setUint32(0x124,24,true);t.frame();t.fail();await assert.rejects(t.native.clear(74,'r'));assert.equal(t.native.read().credit,74);assert.equal(t.native.read().paidOut,0)
})
