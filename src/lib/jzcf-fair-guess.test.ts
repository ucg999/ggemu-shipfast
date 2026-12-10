import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

test('金猪猜大小均匀分配有效字节，拒绝多余四个值，复原原机指令',()=>{
  const heap=new Uint8Array(0x9000), address=0x1820
  const original=[0x30,0x4e,3,2,0x19,0,0x30,0x6d,3,2,0x19,5,0xe5,0x5b]
  heap.set(original,address);heap.set([0x75,4,5],0x75c0)
  let samples:number[]=[]
  const window={} as {JzcfFairGuess:{prepare(heap:Uint8Array):void;restore(heap:Uint8Array):void}}
  vm.runInNewContext(readFileSync(new URL('../../public/arcade-jzcf/fair-guess.js',import.meta.url),'utf8'),{window,crypto:{getRandomValues(a:Uint8Array){assert.ok(samples.length);a[0]=samples.shift()!}}})
  const counts=new Map<number,number>()
  for(let i=0;i<252;i++){samples=[252,253,254,255,i];window.JzcfFairGuess.prepare(heap);const n=heap[address+2];counts.set(n,(counts.get(n)??0)+1);assert.equal(samples.length,0)}
  for(const n of [1,2,3,4,5,6,8,9,10,11,12,13])assert.equal(counts.get(n),21)
  window.JzcfFairGuess.restore(heap);assert.deepEqual([...heap.slice(address,address+original.length)],original)
})
