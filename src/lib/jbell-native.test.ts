import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
function setup(){
 const heap=new Uint8Array(5000),pointer=32,ram=new DataView(heap.buffer,pointer,4096),window:any={__arcadeGame:{loaded:true,paused:false}}
 const credit=(n:number)=>{ram.setUint32(0x483,n,true);ram.setUint32(0x487,n,true)}
 let native:any,fail=false;const pulses:string[]=[]
 window.jbellPulse=(code:string)=>{pulses.push(code);if(!fail){if(code==='Digit5'){credit(ram.getUint32(0x483,true)+25);ram.setUint32(0x2db,ram.getUint32(0x2db,true)+25,true)}else if(code==='KeyG'){credit(ram.getUint32(0x483,true)+ram.getUint32(0x6a1,true));ram.setUint32(0x6a1,0,true);ram.setUint8(0x4b6,0)}}native.frame(pointer,4096);return true}
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-jbell/native-wallet.js',import.meta.url),'utf8'),{window,HEAPU8:heap,DataView,performance,document:{hidden:false},setTimeout})
 native=window.jbellNative;const frame=()=>native.frame(pointer,4096);for(let i=0;i<121;i++)frame()
 return {native,credit,ram,frame,pulses,fail:()=>{fail=true;native.wait=async(fn:Function)=>{if(!fn())throw Error('timeout')}}}
}
test('four website amounts retain native 25 point coin pulses and exclude deposits from wins',async()=>{
 for(const n of [1,10,100,1000]){const t=setup();await t.native.deposit(n,'a');assert.equal(t.native.read().credit,n);assert.equal(t.native.read().inserted,n);assert.equal(t.ram.getUint32(0x487,true),n);assert.equal(t.native.won(),0);assert.deepEqual(t.pulses,['Digit5'])}
})
test('uncollected prize remains pending, exit collects it once and native clear cannot duplicate the return',async()=>{
 const t=setup();await t.native.deposit(25,'a');t.credit(24);t.ram.setUint8(0x4b6,1);t.ram.setUint32(0x6a1,75,true);t.ram.setUint8(0x48f,3);t.frame();assert.equal(t.native.read().credit,99);assert.equal(t.native.won(),0);await assert.rejects(t.native.clear(99));t.native.finish();assert.equal(t.native.read().credit,99);assert.equal(t.native.read().bet,0);assert.equal(t.native.won(),75);await t.native.clear(99);assert.equal(t.native.read().credit,0);assert.equal(t.native.read().paidOut,99);await assert.rejects(t.native.clear(99));assert.equal(t.native.won(),75)
})
test('exit starts an already placed bet and can stop spinning reels without adding a new wager',async()=>{
 const t=setup();await t.native.deposit(25,'a');t.credit(24);t.ram.setUint8(0x4b6,1);t.ram.setUint8(0x48f,1);t.ram.setUint8(0x48e,1);t.ram.setUint8(0x4b5,1);t.native.finish();assert.equal(t.pulses.at(-1),'Digit1');for(let i=0;i<46;i++)t.frame();t.ram.setUint8(0x4b5,0);t.ram.setUint8(0x48e,3);t.native.finish();assert.equal(t.pulses.at(-1),'KeyZ');assert.equal(t.native.read().credit,24);assert.equal(t.pulses.filter(v=>v==='Digit5').length,1)
})
test('unfinished bets, inconsistent mirrors and missing coin acknowledgment cannot create or destroy funds',async()=>{
 const t=setup();await t.native.deposit(25,'a');t.ram.setUint8(0x4b6,1);await assert.rejects(t.native.deposit(25,'b'));await assert.rejects(t.native.clear(25));t.ram.setUint8(0x4b6,0);t.ram.setUint32(0x487,24,true);assert.equal(t.native.read(),null);t.ram.setUint32(0x487,25,true);t.fail();await assert.rejects(t.native.deposit(25,'b'));assert.equal(t.native.read().credit,25);assert.equal(t.native.read().inserted,25)
})

test('normal slot prizes use the separate base-game pool and stay constant while transferring into credit',async()=>{
 const t=setup();await t.native.deposit(1000,'a');t.credit(938);t.ram.setUint8(0x4b6,1);t.ram.setUint8(0x48f,1);t.ram.setUint8(0x48e,3);t.ram.setUint32(0x800,48,true);t.frame();assert.equal(t.native.read().score,0);t.native.finish();assert.equal(t.pulses.at(-1),'KeyZ');
 t.ram.setUint8(0x48e,6);t.frame();assert.equal(t.native.read().score,48);assert.equal(t.native.read().credit,986);t.credit(958);t.frame();assert.equal(t.native.read().score,28);assert.equal(t.native.read().credit,986);t.credit(986);t.ram.setUint8(0x48e,1);t.ram.setUint8(0x4b6,0);t.frame();assert.equal(t.native.read().score,0);assert.equal(t.native.read().credit,986);assert.equal(t.native.won(),48);
});
