import{test}from'node:test';import assert from'node:assert/strict';
import{createWantedSessionGate}from'../../public/shared/wanted-session.js';
import{canStartWantedClock}from'./wanted-request-policy.ts';

test('PRO, libraries and coin games cannot start clocks just by opening or interacting with lists',()=>{
 for(const path of ['/zh-CN/PRO','/en/PRO','/zh-CN/mahjong','/zh-CN/platform/fc','/zh-CN/poker-king'])assert.equal(canStartWantedClock(path,''),false,path)
 for(const path of ['/fc','/gb','/zh-CN/games/contra/play','/zh-CN/play-my-rom'])assert.equal(canStartWantedClock(path,''),true,path)
 assert.equal(canStartWantedClock('/gba','',true),true)
 assert.equal(canStartWantedClock('/gba','?cartridge=kirby',true),false)
})
test('concurrent starts and refreshes reuse a successful account-specific lease for five minutes',async()=>{
 let now=100000,calls=0;const rows=new Map(),env={now:()=>now,storage:{getItem:(k:string)=>rows.get(k),setItem:(k:string,v:string)=>rows.set(k,v)},fetch:async()=>{calls++;return{ok:true,status:200}}};
 const first=createWantedSessionGate(env),identity={expectedMember:'a',sessionType:'game'};
 assert.deepEqual(await Promise.all([first(identity),first(identity)]),[true,true]);assert.equal(calls,1)
 await createWantedSessionGate(env)({...identity,sessionType:'pro'});assert.equal(calls,1)
 await first({...identity,expectedMember:'b'});assert.equal(calls,2)
 now+=300001;await first(identity);assert.equal(calls,3)
})
test('failed starts back off across reloads without being cached as verification',async()=>{
 let now=100000,calls=0,status=401;const rows=new Map(),env={now:()=>now,storage:{getItem:(k:string)=>rows.get(k),setItem:(k:string,v:string)=>rows.set(k,v)},fetch:async()=>{calls++;return{ok:status===200,status}}};const id={expectedMember:'a',sessionType:'game'};
 assert.equal(await createWantedSessionGate(env)(id),false);assert.equal(calls,1)
 assert.equal(await createWantedSessionGate(env)(id),false);assert.equal(calls,1)
 now+=600001;status=200;assert.equal(await createWantedSessionGate(env)(id),true);assert.equal(calls,2)
 assert.equal(await createWantedSessionGate(env)({}),false);assert.equal(calls,2)
})

test('different tabs share the account lease while holding the browser ownership lock',async()=>{
 let calls=0,tail=Promise.resolve();const values=new Map();
 const env={now:()=>100000,storage:{getItem:(k:string)=>values.get(k),setItem:(k:string,v:string)=>values.set(k,v)},locks:{request(_key:string,fn:()=>Promise<any>){const p=tail.then(fn);tail=p.catch(()=>{});return p}},fetch:async()=>{calls++;return{ok:true,status:200}}};
 const id={expectedMember:'a',sessionType:'game'};
 await Promise.all([createWantedSessionGate(env)(id),createWantedSessionGate(env)(id)]);assert.equal(calls,1)
})
