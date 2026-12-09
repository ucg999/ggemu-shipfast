import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(new URL('../../public/arcade-tenkaibb/native-wallet.js',import.meta.url),'utf8')
function setup(){const heap=new Uint8Array(8448),Module={ramPtr:256,ramLength:8192},window:any={Module,tenkaiModes:{ready:true}};heap[256+0x802]=2;vm.runInNewContext(source,{window,Module,HEAPU8:heap,DataView,Array,performance:{now:()=>0}});for(let i=0;i<150;i++)window.tenkaiNative.frame(0,0);return{native:window.tenkaiNative,window,ram:heap.subarray(256)}}
test('tenkaibb recorded real coin 9 to 10 and 20 carries decode the original decimal digit order',()=>{const t=setup(),r=JSON.parse(fs.readFileSync(new URL('./fixtures/tenkaibb-credit-carry.json',import.meta.url),'utf8'));for(const n of [9,10,11,20]){t.ram.set(r.find((x:any)=>x.coins===n).digits,0x938);assert.equal(t.native.read().credit,n)}})
test('tenkaibb high score and bet digits decode without changing original RAM',()=>{const t=setup();t.ram.set([5,0,0,0],0x938);t.ram.set([1,0],0x94a);assert.equal(t.native.read().credit,5000);assert.equal(t.native.read().bet,10);t.ram[0x802]=8;assert.throws(()=>t.native.clearChallengeScore());t.window.tenkaiRoundExit={canClear:()=>true};t.native.clearChallengeScore();assert.equal(t.native.read().credit,0);assert.equal(t.native.read().bet,0)})
