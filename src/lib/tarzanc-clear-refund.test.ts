import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync('public/arcade-tarzanc/player.js','utf8'),start=source.indexOf('window.tarzanClearReturnedCredits=')
const code=source.slice(start,source.indexOf('\n};',start)+4)
function setup(credit:number,bet=0,mirror=credit){
 const heap=new Uint8Array(0x10000),memory=new DataView(heap.buffer),base=16
 memory.setUint32(base+0xadc,credit,true);memory.setUint32(base+0xae0,mirror,true);memory.setUint32(base+0xaf0,12345,true)
 const context:any={window:{},ready:true,Module:{ramPtr:base},HEAPU8:heap,tarzanGame:{credit,bet,win:0},setTimeout:(fn:()=>void)=>fn()}
 vm.runInNewContext(code,context)
 return{context,memory,base,clear:context.window.tarzanClearReturnedCredits}
}
test('returned balances including 1 point clear both mirrors without changing other bookkeeping',async()=>{
 for(const amount of [1,10,99,100,1000]){const t=setup(amount);await t.clear();assert.equal(t.memory.getUint32(t.base+0xadc,true),0);assert.equal(t.memory.getUint32(t.base+0xae0,true),0);assert.equal(t.memory.getUint32(t.base+0xaf0,true),12345)}
})
test('active hands and mismatched credit mirrors cannot be cleared',async()=>{
 for(const t of [setup(10,1),setup(10,0,11)]){await assert.rejects(t.clear());assert.equal(t.memory.getUint32(t.base+0xadc,true),10)}
})
