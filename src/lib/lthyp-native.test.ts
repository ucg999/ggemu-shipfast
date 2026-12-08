import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function setup(){
 const heap=new Uint8Array(65536),base=8192,m=new DataView(heap.buffer,base,32768),pulses:any[]=[];
 const context:any={HEAPU8:heap,DataView,document:{getElementById:()=>({textContent:''})},setInterval(){},setTimeout:fn=>setTimeout(fn,0)};
 context.window={lthypPulse:(...args)=>pulses.push(args)};
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-lthyp/native-account.js',import.meta.url),'utf8'),context);
 const native=context.window.lthypNative,load=name=>heap.set(fs.readFileSync(new URL('./fixtures/lthyp/'+name+'.bin',import.meta.url)),base),frame=()=>native.frame(base,32768);
 load('before');for(let i=0;i<120;i++)frame();return {native,m,load,frame,pulses};
}
test('LTHYP native fixtures distinguish idle, paid credit and active stake independently',()=>{
 const s=setup();assert.equal(s.native.read().credit,0);assert.equal(s.native.read().inHand,false);
 s.load('coin1');s.frame();assert.equal(s.native.read().credit,1);
 s.load('coin2');s.frame();assert.equal(s.native.read().credit,2);
 s.load('hand');s.frame();assert(s.native.read().bet>0);assert.equal(s.native.read().inHand,true);
 s.load('batch100');s.frame();assert.equal(s.native.read().credit,100);assert.equal(s.native.read().inHand,false);
 s.load('cleared');s.frame();assert.equal(s.native.read().credit,0);
 s.m.setUint16(0x5c,10,true);assert.equal(s.native.read().inHand,true);
});
test('LTHYP one coin pulse uses selected native unit and excludes the deposit from winnings',async()=>{
 const s=setup();const op=s.native.deposit(100,'deposit-a');assert.equal(s.m.getUint16(0xb2,true),100);assert.equal(s.pulses.length,1);
 s.m.setUint16(0x5e,100,true);s.m.setUint16(0x60,100,true);s.m.setUint32(0x16ac,100,true);s.frame();await op;
 assert.equal(s.native.read().credit,100);assert.equal(s.native.read().won,0);assert.equal(s.m.getUint16(0xb2,true),1);
 s.m.setUint16(0x5e,110,true);s.m.setUint16(0x60,110,true);s.frame();assert.equal(s.native.read().won,10);
});
