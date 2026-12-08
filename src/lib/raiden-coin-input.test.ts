import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {webcrypto,randomUUID} from 'node:crypto'
test('all native coin input is blocked until payment; held keys create one request per press',()=>{
 const entries=new Map<string,string>()
 const window:Record<string,any>={addEventListener(){}}
 runInNewContext(readFileSync(new URL('../../public/raiden-online/assets/web-wallet.js',import.meta.url),'utf8'),{window,crypto:{randomUUID,subtle:webcrypto.subtle},localStorage:{getItem:(key:string)=>entries.get(key)??null,setItem:(key:string,value:string)=>entries.set(key,value)},navigator:{},document:{},setTimeout,setInterval,TextEncoder,CustomEvent:class{}})
 let requests=0;window.requestRaidenCoin=()=>{requests++}
 assert.equal(window.raidenCoinInput(1019),1023)
 for(let i=0;i<100;i++)assert.equal(window.raidenCoinInput(1019),1023)
 assert.equal(requests,1)
 window.raidenCoinInput(1023);window.raidenCoinInput(1019)
 assert.equal(requests,2)
})


test('a paid native pulse never leaks into held input or creates another payment during polling',async()=>{
 const timers:Array<()=>void>=[];let requests=0;const coins:number[]=[]
 const window:Record<string,any>={RaidenCompanion:{create:()=>({})}}
 window.raidenCoinInput=(value:number)=>{if(!(value&4))requests++;return value|4}
 const context={window,createRaidenCore:async()=>({_buttons:(_player:number,_pad:number,coin:number)=>coins.push(coin)}),setTimeout:(fn:()=>void)=>{timers.push(fn);return timers.length},clearTimeout(){},console}
 runInNewContext(readFileSync(new URL('../../public/raiden-online/assets/arcade-adapter.js',import.meta.url),'utf8'),context)
 const game=new window.ArcadeGame();await game.ready;game.loaded=true
 game.pulsePaidCoin()
 for(let i=0;i<200;i++)game.keypad.currentDown=(game.keypad.currentDown|1)&~(i%2)
 assert.equal(game.keypad.currentDown&4,4)
 assert.equal(requests,0)
 assert.equal(coins.at(-1),1)
 timers.at(-1)!()
 assert.equal(coins.at(-1),0)
 assert.equal(requests,0)
})
