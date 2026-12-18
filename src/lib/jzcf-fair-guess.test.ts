import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

test('金猪比大比小均为30%胜率，拒绝偏差字节且保留原机结算指令',()=>{
  const heap=new Uint8Array(0x9000), address=0x1820
  const original=[0x30,0x4e,3,2,0x19,0,0x30,0x6d,3,2,0x19,5,0xe5,0x5b]
  heap.set(original,address);heap.set([0x75,4,5],0x75c0)
  let samples:number[]=[]
  const window={} as {JzcfFairGuess:{prepare(heap:Uint8Array,choice:number):void;restore(heap:Uint8Array):void}}
  vm.runInNewContext(readFileSync(new URL('../../public/arcade-jzcf/fair-guess.js',import.meta.url),'utf8'),{window,crypto:{getRandomValues(a:Uint8Array){assert.ok(samples.length);a[0]=samples.shift()!}}})
  for(const choice of [0x200,0x400]) {
    const counts=new Map<number,number>();let wins=0;
    for(let i=0;i<240;i++){
      samples=[240,255,i];window.JzcfFairGuess.prepare(heap,choice);
      const n=heap[address+2];counts.set(n,(counts.get(n)??0)+1);
      if((n>=8)===(choice===0x200))wins++;
      assert.equal(samples.length,0);
      assert.deepEqual([...heap.slice(address+6,address+original.length)],original.slice(6));
    }
    assert.equal(wins,72);
    for(const n of [1,2,3,4,5,6,8,9,10,11,12,13])
      assert.equal(counts.get(n),((n>=8)===(choice===0x200))?12:28);
  }
  const before=heap.slice();
  assert.throws(()=>window.JzcfFairGuess.prepare(heap,0x600));
  assert.deepEqual(heap,before);
  window.JzcfFairGuess.restore(heap);assert.deepEqual([...heap.slice(address,address+original.length)],original)
})
