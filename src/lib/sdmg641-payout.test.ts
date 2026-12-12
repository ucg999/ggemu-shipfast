import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const code=readFileSync(new URL('../../public/arcade-sdmg2641c/payout.js',import.meta.url),'utf8')
const original='70001039001f0fae207c0007a293103000000280000000ff720892402001207c0007a47e103000000280000000ff6074'
const cpuBytes=(hex:string)=>Uint8Array.from(Buffer.from(hex,'hex')).map((_,i,bytes)=>bytes[i^1])
function fixture(){
 const window:any={};runInNewContext(code,{window,Uint8Array,Error});
 const heap=new Uint8Array(0x110000),base=0x1000,address=base+0x362c4
 heap.set(cpuBytes('00104000000000c000000178000001ba'),base);heap.set(cpuBytes(original),address)
 return {heap,base,address,install:window.sdmg641Payout.install}
}
test('payout repair is exact, limited to its routine, and idempotent',()=>{
 const t=fixture(),before=t.heap.slice();const result=t.install(t.heap)
 assert.equal(result.address,t.address)
 assert.deepEqual(t.heap.subarray(0,t.address),before.subarray(0,t.address))
 assert.deepEqual(t.heap.subarray(t.address+48),before.subarray(t.address+48))
 assert.deepEqual(t.heap.subarray(t.address+34,t.address+44),cpuBytes('72001239001f101cc0c1'))
 const fixed=t.heap.slice();t.install(t.heap);assert.deepEqual(t.heap,fixed)
})
test('unknown ROM and ambiguous matches are refused without partial changes',()=>{
 for(const ambiguous of [false,true]){
  const t=fixture()
  if(ambiguous)t.heap.set(t.heap.slice(t.base,t.base+0x80000),0x81000)
  else t.heap[t.address+10]^=1
  const before=t.heap.slice();assert.throws(()=>t.install(t.heap),/校验失败|不唯一/);assert.deepEqual(t.heap,before)
 }
})
