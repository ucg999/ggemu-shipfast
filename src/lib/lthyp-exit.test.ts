import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
function setup(fail=false){
 let tick:()=>Promise<void>=async()=>{},calls=0;
 const state={credit:2,inHand:false},status={textContent:''},button:any={};
 const context:any={window:{__arcadeGame:{paused:false},lthypNative:{read:()=>state},lthypWallet:{state:()=>({ready:true,busy:false}),cashout:async()=>{calls++;if(fail)throw Error('结算失败');state.credit=0;}},lthypAccount:{sync:()=>Promise.resolve()}},document:{getElementById:id=>id==='cashout-exit'?button:status,querySelectorAll:()=>[]},location:{href:''},setInterval:fn=>(tick=fn,1),addEventListener:()=>{}};
 vm.runInNewContext(fs.readFileSync(new URL('../../public/arcade-lthyp/exit.js',import.meta.url),'utf8'),context);
 return {state,status,button,context,tick:async()=>{await tick();await Promise.resolve();},calls:()=>calls};
}
test('exit waits for hand end then delegates the complete wallet refund before navigating',async()=>{
 const s=setup();s.state.inHand=true;s.button.onclick();for(let i=0;i<5;i++)await s.tick();assert.equal(s.calls(),0);assert.equal(s.context.location.href,'');
 s.state.inHand=false;await s.tick();await s.tick();await s.tick();assert.equal(s.calls(),1);assert.equal(s.context.location.href,'/zh-CN/');
});
test('failed wallet settlement keeps the game open and enables retry',async()=>{
 const s=setup(true);s.button.onclick();await s.tick();await s.tick();await s.tick();assert.equal(s.context.location.href,'');assert.equal(s.button.disabled,false);assert.match(s.status.textContent,/结算失败/);
});
