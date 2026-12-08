import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const script=readFileSync(new URL('../../public/arcade-sdmg2p/chance-cycle.js',import.meta.url),'utf8')
function setup(store=new Map<string,string>()){
 const ptr=4,romPtr=16388,len=0x80000,heap=new Uint8Array(romPtr+len),ram=new DataView(heap.buffer,ptr,16384),rom=new DataView(heap.buffer,romPtr,len)
 for(const [a,normal]of [[0x34422,0x4a39],[0x34428,0x6626],[0x3442a,0x4a39],[0x38072,0x4a39]])rom.setUint16(a,normal,true)
 rom.setUint32(0x38074,0x0cc00010,true)
 const window:any={sdmg2pWallet:{state:()=>({ready:true}),rankState:()=>({memberId:null})}}
 const localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)}
 const mode={textContent:''};vm.runInNewContext(script,{window,localStorage,HEAPU8:heap,document:{getElementById:()=>mode}})
 const cycle=window.sdmg2pChanceCycle
 const prepare=()=>{ram.setUint16(0x52,0x2e00,true);ram.setUint16(0x1b4,20,true);ram.setUint8(0x1b8^1,0);cycle.prepare(ptr,16384,romPtr,len)}
 const commit=()=>{ram.setUint8(0x1b8^1,1);cycle.sample(ptr,16384)}
 return {ram,rom,window,store,localStorage,prepare,commit,mode}
}
const key='ggemu-sdmg2p-original-reach-cycle-v1:browser'
test('only hands 5, 10 and 15 enable ordinary Reach Win; all yakuman and deal opcodes stay standard',()=>{
 const t=setup()
 for(let hand=1;hand<=15;hand++){
  t.prepare();assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
  for(const [a,normal,modified]of [[0x34422,0x4a39,0x5a39],[0x34428,0x6626,0x6636],[0x3442a,0x4a39,0x5a39]])assert.equal(t.rom.getUint16(a,true),normal)
  assert.equal(t.mode.textContent,' · 第'+hand+'局 '+(hand%5===0?'听牌必胡':'普通'))
  assert.equal(t.ram.getUint8(0xcc0^1),0)
  t.commit();t.commit();assert.equal(t.store.get(key),String(hand));assert.equal(t.ram.getUint8(0xd08^1),hand%5===0?1:0);assert.equal(t.ram.getUint8(0xd0a^1),0)
 }
})
test('cancelled preparation does not count; restarting preserves the next fifth hand',()=>{
 const t=setup();for(let i=0;i<4;i++){t.prepare();t.commit()}
 t.prepare();t.prepare();assert.equal(t.store.get(key),'4')
 const reload=setup(t.store);reload.prepare();assert.equal(reload.rom.getUint16(0x38072,true),0x4a39);assert.equal(reload.mode.textContent,' · 第5局 听牌必胡')
 reload.commit();reload.prepare();assert.equal(reload.rom.getUint16(0x38072,true),0x4a39)
})
test('the sixth hand clears the fifth hands cheat flag so it cannot spill over',()=>{
 const t=setup();t.store.set(key,'4');t.prepare();t.commit();for(const a of [0xcc0,0xd08,0xd0a])t.ram.setUint8(a^1,252)
 t.prepare();for(const a of [0xcc0,0xd08,0xd0a])assert.equal(t.ram.getUint8(a^1),0)
 assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
 for(const [a,normal]of [[0x34422,0x4a39],[0x34428,0x6626],[0x3442a,0x4a39]])assert.equal(t.rom.getUint16(a,true),normal)
})
test('demo, unavailable wallet and storage failure leave the original cheat disabled',()=>{
 const t=setup();t.store.set(key,'4');t.ram.setUint8(0xe3^1,1);t.prepare();t.commit();assert.equal(t.store.get(key),'4');assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
 t.ram.setUint8(0xe3^1,0);t.window.sdmg2pWallet.state=()=>({ready:false});t.prepare();assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
 t.window.sdmg2pWallet.state=()=>({ready:true});t.localStorage.setItem=()=>{throw Error('blocked')};t.prepare();assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
})
test('member and browser counts are isolated',()=>{
 const t=setup();t.store.set(key,'4');t.window.sdmg2pWallet.rankState=()=>({memberId:'a'});t.prepare();t.commit()
 assert.equal(t.rom.getUint16(0x38072,true),0x4a39);assert.equal(t.store.get(key),'4');assert.equal(t.store.get('ggemu-sdmg2p-original-reach-cycle-v1:a'),'1')
})

test('a legitimately earned native mangan mode survives setup and does not consume an ordinary hand number',()=>{
 const t=setup();t.store.set(key,'5');t.ram.setUint8(0xcc0^1,1);t.prepare();t.commit()
 assert.equal(t.ram.getUint8(0xcc0^1),1)
 assert.equal(t.store.get(key),'5')
 assert.equal(t.mode.textContent,' · 满贯模式')
 assert.equal(t.rom.getUint16(0x38072,true),0x4a39)
 t.ram.setUint8(0xcc0^1,0);t.prepare();t.commit()
 assert.equal(t.store.get(key),'6');assert.equal(t.mode.textContent,' · 第6局 普通')
})

test('the fifth hands native reward flag is never erased while payout transitions into the reward mode',()=>{
 const t=setup();t.store.set(key,'4');t.prepare();t.commit();t.ram.setUint8(0xcc0^1,1)
 for(const phase of [0x2e19,0x4500,0x2e00,0x2e0d]){
  t.ram.setUint16(0x52,phase,true);t.commit();assert.equal(t.ram.getUint8(0xcc0^1),1)
 }
 assert.equal(t.store.get(key),'5')
})
