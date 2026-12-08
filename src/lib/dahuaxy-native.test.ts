import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
test('native deposits normalize credit and all seven verified coin-in counters to the charged denominations',async()=>{
 const memory=new Uint8Array(200000),state={credit:0,bet:0,pointer:1024};
 const accounting=[0x1c20,0x1c30,0x1c6c,0x919c,0x91a0,0x91a4,0x91a8],view=new DataView(memory.buffer);
 accounting.forEach((offset,i)=>view.setUint32(1024+offset,(i+1)*1000,true));
 const window:any={dahuaxyRateConfig:{apply:()=>({percent:84})},Module:{dahuaxyState:state},__arcadeGame:{loaded:true,paused:false},dahuaxyPulse:async()=>{state.credit+=100;for(const offset of accounting)view.setUint32(1024+offset,view.getUint32(1024+offset,true)+100,true);}};
 const context:any={window,Module:window.Module,HEAPU8:memory,DataView,performance,setTimeout,document:{hidden:false}};
 vm.runInNewContext(fs.readFileSync('public/arcade-dahuaxy/native-wallet.js','utf8'),context);
 const native=window.dahuaxyNative;let total=0;for(let i=0;i<120;i++)native.frame();
 for(const amount of [1,10,100,1000]){await native.deposit(amount,crypto.randomUUID());total+=amount;accounting.forEach((offset,i)=>assert.equal(view.getUint32(1024+offset,true),(i+1)*1000+total));assert.equal(native.read().credit,amount);for(const offset of [0x918c,0x9190,0x9194])assert.equal(new DataView(memory.buffer).getUint32(1024+offset,true),amount);await native.clear(amount);assert.equal(native.read().credit,0);}
 assert.equal(native.read().inserted,1111);assert.equal(native.read().paidOut,1111);
 state.bet=1;await assert.rejects(native.deposit(1,crypto.randomUUID()));await assert.rejects(native.clear(0));
});


test('incomplete original coin accounting cannot partially normalize or issue a second coin pulse',async()=>{
 const memory=new Uint8Array(200000),view=new DataView(memory.buffer),pointer=1024,state={credit:0,bet:0,pointer};
 const addresses=[0x1c20,0x1c30,0x1c6c,0x919c,0x91a0,0x91a4,0x91a8];let pulses=0;
 const window:any={dahuaxyRateConfig:{apply:()=>({percent:84})},Module:{dahuaxyState:state},__arcadeGame:{loaded:true,paused:false},dahuaxyPulse:async()=>{pulses++;state.credit+=100;addresses.forEach((offset,i)=>view.setUint32(pointer+offset,i===6?99:100,true));}};
 vm.runInNewContext(fs.readFileSync('public/arcade-dahuaxy/native-wallet.js','utf8'),{window,Module:window.Module,HEAPU8:memory,DataView,performance,setTimeout,document:{hidden:false}});
 const native=window.dahuaxyNative;for(let i=0;i<120;i++)native.frame();native.wait=async(test:()=>boolean)=>{if(!test())throw Error('accounting not acknowledged')};
 const request=crypto.randomUUID();await assert.rejects(native.deposit(1,request),/not acknowledged/);assert.equal(state.credit,100);assert.equal(native.read().inserted,0);assert.equal(view.getUint32(pointer+addresses[0],true),100);
 view.setUint32(pointer+addresses[6],100,true);await native.deposit(1,request);assert.equal(pulses,1);assert.equal(state.credit,1);assert.equal(native.read().inserted,1);addresses.forEach(offset=>assert.equal(view.getUint32(pointer+offset,true),1));
});


test('an unverified rate configuration blocks readiness before coins can enter the game',async()=>{
 const state={credit:0,bet:0,pointer:0},window:any={Module:{dahuaxyState:state},__arcadeGame:{loaded:true,paused:false},dahuaxyRateConfig:{apply(){throw Error('unsupported rate signature')}}};
 vm.runInNewContext(fs.readFileSync('public/arcade-dahuaxy/native-wallet.js','utf8'),{window,Module:window.Module,HEAPU8:new Uint8Array(200000),DataView,performance,setTimeout,document:{hidden:false}});
 for(let i=0;i<120;i++)window.dahuaxyNative.frame();assert.equal(window.dahuaxyNative.read(),null);await assert.rejects(window.dahuaxyNative.ready(),/unsupported rate signature/);
});
