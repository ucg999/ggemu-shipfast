import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

for(const name of ['mahjong-ways','mahjong-ways-2','wild-bandito','wild-bounty-showdown','emoji-riches','supermarket-spree']){
 const source=fs.readFileSync(`public/${name}/wallet.js`,'utf8')
 const body=source.slice(source.indexOf('  async function switchGame(){'),source.indexOf('  const startSession='))
 test(name+': forced handoff discards active credit before releasing ownership, without refund',async()=>{
  const events:string[]=[];let finish!:()=>void
  const gate=new Promise<void>(resolve=>finish=resolve)
  const c:any={unloading:false,closing:false,ready:true,active:true,spinning:true,owned:true,record:{credit:123.45,invested:100},funding:null,render(){},notice:{},frame:{remove(){events.push('removed')}},save(){events.push(c.record===null?'cleared':'saved')},releaseSession(){events.push('released')},finishPending:()=>gate,refund(){throw Error('must not refund')}}
  vm.createContext(c);vm.runInContext(body+';globalThis.takeover=switchGame',c)
  const work=c.takeover();assert.equal(c.unloading,true);assert.equal(c.ready,false);assert.equal(c.record.credit,123.45);assert.deepEqual(events,[])
  finish();assert.equal(await work,true);assert.equal(c.record,null);assert.equal(c.active,false);assert.equal(c.owned,false);assert.deepEqual(events,['cleared','removed','released'])
  assert.equal(await c.takeover(),false);assert.deepEqual(events,['cleared','removed','released'])
 })
 test(name+': unresolved transfer is preserved and ownership is not released',async()=>{
  const record={credit:50,pending:{id:'transfer'}};let released=false
  const c:any={unloading:false,closing:false,ready:true,record,funding:null,render(){},finishPending:async()=>{throw Error('offline')},releaseSession(){released=true}}
  vm.createContext(c);vm.runInContext(body+';globalThis.takeover=switchGame',c)
  await assert.rejects(c.takeover(),/offline/);assert.equal(c.record,record);assert.equal(c.unloading,false);assert.equal(released,false)
 })
}
