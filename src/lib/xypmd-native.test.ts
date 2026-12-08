import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
function setup(){
 const heap=new Uint8Array(0x20100),pointer=32,ram=new DataView(heap.buffer,pointer,0x20000),window:any={__arcadeGame:{loaded:true,paused:false}}
 const read=(a:number)=>ram.getUint16(a,true)*65536+ram.getUint16(a+2,true)
 const write=(a:number,n:number)=>{ram.setUint16(a,Math.floor(n/65536),true);ram.setUint16(a+2,n&65535,true)}
 const credit=(n:number)=>{write(0xb36c,n);write(0xb370,n)}
 let native:any,pulses=0,fail=false
 window.xypmdPulse=()=>{pulses++;if(!fail){credit(read(0xb36c)+1);write(0xb3f2,read(0xb3f2)+1)}native.frame(pointer,0x20000);return true}
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-xypmd/native-wallet.js',import.meta.url),'utf8'),{window,HEAPU8:heap,DataView,performance,document:{hidden:false},setTimeout})
 native=window.xypmdNative;const frame=()=>native.frame(pointer,0x20000);for(let i=0;i<121;i++)frame()
 return {native,credit,write,read,frame,pulses:()=>pulses,fail:()=>{fail=true;native.wait=async(fn:Function)=>{if(!fn())throw Error('timeout')}}}
}
test('one original coin acknowledges each selectable website amount, with M68000 word order',async()=>{
 for(const n of [1,10,100,1000]){const t=setup();await t.native.deposit(n,'a');assert.equal(t.native.read().credit,n);assert.equal(t.read(0xb370),n);assert.equal(t.native.read().inserted,n);assert.equal(t.native.won(),0);assert.equal(t.pulses(),1)}
})
test('paid race awards count, canceled wagers and deposits do not count as winnings',async()=>{
 const t=setup();await t.native.deposit(100,'a');t.credit(85);t.write(0xb670,15);t.frame();t.credit(100);t.frame();assert.equal(t.native.won(),15);t.write(0xb670,0);t.frame()
 t.credit(90);t.write(0xb670,10);t.frame();t.credit(100);t.write(0xb670,0);t.frame();assert.equal(t.native.won(),15)
 await t.native.clear(100,'r');assert.equal(t.native.read().credit,0);assert.equal(t.read(0xb370),0);assert.equal(t.native.read().paidOut,100);await t.native.deposit(1,'b');assert.equal(t.native.won(),15)
})
test('pending race, mismatched mirrors and missing coin acknowledgment cannot erase or create funds',async()=>{
 const t=setup();await t.native.deposit(100,'a');t.credit(99);t.write(0xb670,1);t.frame();await assert.rejects(t.native.clear(99,'r'));await assert.rejects(t.native.deposit(1,'b'));assert.equal(t.native.read().credit,99)
 t.write(0xb670,0);t.write(0xb370,98);assert.equal(t.native.read(),null);t.write(0xb370,99);t.fail();await assert.rejects(t.native.deposit(1,'b'));assert.equal(t.native.read().credit,99);assert.equal(t.native.read().inserted,100)
})
