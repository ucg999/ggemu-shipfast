import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
test('multiple game wallet readers share a single cached identity request',async()=>{let reads=0;const window:any={addEventListener(){},dispatchEvent(){}},context:any={window,Date,AbortSignal,CustomEvent:class{},document:{readyState:'loading',addEventListener(){}},fetch:async()=>{reads++;return{ok:true,headers:{get:()=>null},json:async()=>({member:{id:'cached-member',coinBalance:500}})}}};vm.runInNewContext(fs.readFileSync('public/shared/member-access.js','utf8'),context);vm.runInNewContext(fs.readFileSync('public/shared/browser-only-coins.js','utf8'),context);const replies=await Promise.all(Array.from({length:20},()=>window.BrowserOnlyCoins.response()));assert.equal(reads,1);assert.equal((await replies[0].json()).member.id,'cached-member');await window.BrowserOnlyCoins.response();assert.equal(reads,1)});
