import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync('public/arcade-xydn/stake.js','utf8')
function setup(credit=4000,rate=3){
 const base=16,heap=new Uint8Array(0x20030),memory=new DataView(heap.buffer)
 const window:any={Module:{cjddzspRAM:base,cjddzspBootReady:true},__arcadeGame:{paused:false},cjddzspWallet:{canPlay:()=>true}}
 for(const [offset,value] of [[0x100,0x40002],[0x174,credit],[0x178,credit],[0x17c,credit]])memory.setUint32(base+offset,value,true)
 memory.setUint16(base+0x11026,rate,true)
 vm.runInNewContext(source,{window,document:{querySelectorAll:()=>[],querySelector:()=>null},HEAPU8:heap,setTimeout,clearTimeout})
 return{api:window.xydnStake,at:(offset:number)=>memory.getUint32(base+offset,true)}
}
test('left and right share the native 500-point cap even with ample balance',()=>{
 const t=setup();t.api.setAmount(100)
 for(let i=0;i<3;i++)assert.equal(t.api.place(256),true)
 for(let i=0;i<2;i++)assert.equal(t.api.place(1024),true)
 assert.equal(t.at(0x11000),300);assert.equal(t.at(0x11004),200)
 assert.equal(t.at(0x1a0),500);assert.equal(t.at(0x1100c),500)
 assert.equal(t.api.place(256),false);assert.equal(t.api.place(1024),false);assert.equal(t.at(0x174),4000)
})
test('100-point increment clamps at 500 and low balances still obey native multiplier',()=>{
 const t=setup();t.api.setAmount(10);for(let i=0;i<48;i++)t.api.place(256)
 t.api.setAmount(100);t.api.place(1024);assert.equal(t.at(0x11004),20);assert.equal(t.at(0x1a0),500)
 const low=setup(1000,3);low.api.setAmount(100);for(let i=0;i<6;i++)low.api.place(256)
 assert.equal(low.at(0x1a0),333)
})
