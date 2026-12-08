import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
async function setup(){
 const buffer=new ArrayBuffer(32832),m=new DataView(buffer,32,32768),elements:any={}
 for(const id of ['status','cashout','exit-game','trial-credit','trial-score'])elements[id]={textContent:'',disabled:true}
 for(const a of [0x11c,0x120,0x12c])m.setUint32(a,430,true)
 m.setUint32(0x124,24,true);m.setUint32(0x1ec,2,true)
 const location={href:''},window:any={__arcadeGame:{loaded:true,paused:false}},pulses:string[]=[]
 window.chessc2Pulse=(code:string)=>{pulses.push(code);m.setUint32(0x1b9c,m.getUint32(0x1b9c,true)+m.getUint32(0x124,true),true);m.setUint32(0x124,0,true)}
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-chessc2/native-session.js',import.meta.url),'utf8'),{window,HEAPU8:new Uint8Array(buffer),document:{hidden:false,getElementById:(id:string)=>elements[id]},DataView,performance,location,setInterval(){},setTimeout})
 for(let i=0;i<121;i++)window.chessc2Native.frame(32,32768)
 const settle=async()=>{for(let i=0;i<25;i++)await Promise.resolve()}
 return {m,window,elements,location,pulses,settle}
}
test('score cashout preserves principal and repeated requests do not refund twice',async()=>{
 const t=await setup();t.elements.cashout.onclick();await t.settle();assert.equal(t.m.getUint32(0x124,true),0);assert.equal(t.m.getUint32(0x11c,true),430);assert.equal(t.m.getUint32(0x1b9c,true),24)
 t.elements.cashout.onclick();await t.settle();assert.equal(t.pulses.length,1);assert.equal(t.location.href,'')
})
test('trial exit acknowledges score payout before clearing trial principal and leaving',async()=>{
 const t=await setup();t.elements['exit-game'].onclick();await t.settle();assert.equal(t.m.getUint32(0x1b9c,true),24);for(const a of [0x11c,0x120,0x12c])assert.equal(t.m.getUint32(a,true),0);assert.equal(t.location.href,'exit.html')
})
test('unfinished hand or failed acknowledgement keeps balances and page intact',async()=>{
 for(const stage of [2,26]){const t=await setup();t.m.setUint32(0x1ec,stage,true);t.window.chessc2Native.wait=async(fn:Function)=>{if(!fn())throw Error('not settled')};t.window.chessc2Pulse=()=>{};t.elements['exit-game'].onclick();await t.settle();assert.equal(t.location.href,'');assert.equal(t.m.getUint32(0x11c,true),430);assert.equal(t.m.getUint32(0x124,true),24)}
})
