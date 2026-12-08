import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { flushMsaicheReturn } from './msaiche-recovery.ts'
const { JSDOM }=createRequire(import.meta.url)('jsdom')
const KEY='ucg-msaiche-wallet-v1'
function setup(record:unknown,held=false){
 const dom=new JSDOM('',{url:'http://localhost:3000/'})
 const original={window:globalThis.window,localStorage:globalThis.localStorage,navigator:globalThis.navigator,CustomEvent:globalThis.CustomEvent,fetch:globalThis.fetch}
 Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window})
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage})
 Object.defineProperty(globalThis,'CustomEvent',{configurable:true,value:dom.window.CustomEvent})
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(name:string,arg:unknown,fn?:Function)=>{if(typeof arg==='function')return arg({});return fn!(held&&name==='ucg-msaiche-session'?null:{});}}}})
 localStorage.setItem(KEY,JSON.stringify(record));localStorage.setItem('game-adventure-coin-balance','100')
 return {restore(){for(const [key,value]of Object.entries(original))Object.defineProperty(globalThis,key,{configurable:true,value});dom.window.close()}}
}
test('home recovery returns a closed browser checkpoint once and never touches a live game',async()=>{
 const record={source:'browser',credit:320,receipts:[]}
 let s=setup(record,true);try{await flushMsaicheReturn();assert.equal(localStorage.getItem('game-adventure-coin-balance'),'100');assert(localStorage.getItem(KEY)!=='null')}finally{s.restore()}
 s=setup(record);try{await flushMsaicheReturn();assert.equal(localStorage.getItem('game-adventure-coin-balance'),'420');assert.equal(localStorage.getItem(KEY),'null');await flushMsaicheReturn();assert.equal(localStorage.getItem('game-adventure-coin-balance'),'420')}finally{s.restore()}
})
test('browser refund recovers the crash window after balance write without double credit',async()=>{
 const s=setup({source:'browser',credit:50,receipts:[],refund:{id:crypto.randomUUID(),amount:50,before:50,phase:'prepared'}})
 try{await flushMsaicheReturn();assert.equal(localStorage.getItem('game-adventure-coin-balance'),'100');assert.equal(localStorage.getItem(KEY),'null')}finally{s.restore()}
})
test('member recovery reuses the same receipt and request; failed identity keeps the journal',async()=>{
 const requestId=crypto.randomUUID(),ticket=crypto.randomUUID(),s=setup({source:'member',memberId:'original-member',credit:410,receipts:[ticket],refund:{id:requestId,amount:410,phase:'prepared'}})
 try{
  let input:any
  globalThis.fetch=(async(_url:any,init:any)=>{input=JSON.parse(init.body);return {ok:false}}) as any
  await flushMsaicheReturn();assert.equal(input.expectedMember,'original-member');assert.equal(input.requestId,requestId);assert.deepEqual(input.tickets,[ticket]);assert(localStorage.getItem(KEY)!=='null')
  globalThis.fetch=(async()=>({ok:true,json:async()=>({balance:1100})})) as any
  await flushMsaicheReturn();assert.equal(localStorage.getItem(KEY),'null');assert.equal(localStorage.getItem('game-adventure-coin-balance'),'100')
 }finally{s.restore()}
})
