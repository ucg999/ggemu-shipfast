import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

function setup(){
 const context={window:{} as any}
 for(const name of ['fast-power','challenge-strength'])vm.runInNewContext(fs.readFileSync(`public/kof97-boss/assets/${name}.js`,'utf8'),context)
 const ram=new Map<number,number>()
 return {...context.window,ram,core:{_peekbyte:(a:number)=>ram.get(a)||0,_pokebyte:(a:number,v:number)=>ram.set(a,v)}}
}
test('six fights and 35-fight mode increase CPU charge without changing native level',()=>{
 const {Kof97ChallengeStrength:s,core}=setup()
 assert.deepEqual(Array.from({length:6},(_,i)=>s.rate(i,6)),[2,2,2.25,2.5,2.75,3])
 assert.deepEqual([0,7,14,21,28,34].map(i=>s.rate(i,35)),[2,2.25,2.5,2.75,3,3])
 core._pokebyte(0x10fd8e,2);s.enforce(core)
 assert.equal(core._peekbyte(0x10fd8e),7);assert.equal(core._peekbyte(0x10dba0),7)
})
test('fractional CPU gains accumulate; player power, spending and stock cap remain intact',()=>{
 for(const rate of [2,2.25,2.5,2.75,3]){
  const {Kof97FastPower:p,core}=setup(),carry={value:0}
  for(let i=0;i<4;i++){const before=p.read(core,1);core._pokebyte(0x1083e8,before.gauge+1);p.apply(core,before,rate,carry)}
  assert.equal(core._peekbyte(0x1083e8),4*rate);assert.equal(core._peekbyte(0x1081e8),0)
  core._pokebyte(0x1084e3,2);core._pokebyte(0x1083e8,127)
  let before=p.read(core,1);core._pokebyte(0x1084e3,3);core._pokebyte(0x1083e8,0);p.apply(core,before,rate,carry)
  assert.equal(core._peekbyte(0x1084e3),3);assert.equal(core._peekbyte(0x1083e8),0)
  before=p.read(core,1);core._pokebyte(0x1084e3,2);p.apply(core,before,rate,carry);assert.equal(core._peekbyte(0x1084e3),2)
 }
})
