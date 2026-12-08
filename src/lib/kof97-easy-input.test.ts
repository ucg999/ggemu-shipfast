import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const context:any={window:{}}
vm.runInNewContext(fs.readFileSync('public/kof97-boss/assets/easy-input.js','utf8'),context)
function create(){return context.window.Kof97EasyInput.create()}
function play(before:number[][],attack:number){const input=create();let frame=0;for(const [mask,count]of before)for(let n=0;n<count;n++)input.step(mask,frame++);const result=[input.step(attack,frame++)];for(let n=0;n<17;n++)result.push(input.step(0,frame++));return result}
test('sparse down then forward/back commands generate native quarter-circle directions',()=>{
 assert.deepEqual(play([[2,3],[0,35]],24).slice(0,10),[2,2,10,10,8,8,24,24,16,16])
 assert.deepEqual(play([[2,3],[0,35]],68).slice(0,10),[2,2,6,6,4,4,68,68,64,64])
})
test('a brief neutral gap before the attack is accepted, while stale history is ignored',()=>{
 assert.equal(play([[2,3],[8,3],[0,8]],16)[0],2)
 assert.equal(play([[2,3],[8,3],[0,25]],16)[0],16)
 assert.equal(play([[2,3],[0,60]],24)[0],24)
})
test('full diagonal motions remain quarter circles; half circles and dragon inputs stay distinct',()=>{
 assert.deepEqual(play([[2,2],[10,2],[8,2]],24).slice(0,8),[2,2,10,10,8,8,24,24])
 assert.deepEqual(play([[4,2],[6,2],[2,2],[10,2],[8,2]],24).slice(0,12),[4,4,6,6,2,2,10,10,8,8,24,24])
 assert.deepEqual(play([[8,2],[10,2],[2,2],[10,2],[8,2]],24).slice(0,8),[8,8,2,2,10,10,26,26])
})
test('two abbreviated quarter circles preserve a native super input sequence',()=>{
 assert.deepEqual(play([[2,2],[8,2],[2,2],[8,2]],24).slice(0,14),[2,2,10,10,8,8,2,2,10,10,8,8,24,24])
})
test('ordinary attacks, held buttons and AB/CD/ABC combos never become repeated special moves',()=>{
 for(const mask of [16,32,64,128])assert.equal(play([],mask)[0],mask)
 for(const mask of [48,112,192])assert.equal(play([[2,2],[8,2]],mask)[0],mask)
 const input=create();input.step(2,0);input.step(8,3);input.step(24,4);assert.equal(input.step(112,5),112)
 for(let frame=6;frame<60;frame++)assert.equal(input.step(112,frame),112)
})
test('reset cancels queued commands and forgets motion across pauses and round changes',()=>{
 const input=create();input.step(2,0);input.step(8,3);assert.equal(input.step(24,4),2);input.reset();assert.equal(input.step(0,5),0);assert.equal(input.step(16,6),16)
})
