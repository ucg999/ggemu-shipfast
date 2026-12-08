import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
function setup(){
 let member:any=null;const calls:any[]=[]
 const source=fs.readFileSync(new URL('../routes/api.raiden.ts',import.meta.url),'utf8').replace(/^import .*\r?\n/gm,'').replace('export const Route','const Route').replaceAll('import.meta.env.DEV','false')+'\nRoute'
 const context={GAME_RANKINGS_ENABLED:true,COIN_ENTERTAINMENT_GAMES:[],gbaCatalog:[],createFileRoute:()=>((r:any)=>r),Response,URL,console,assertSameOrigin(){},getMemberFromRequest:async()=>member,memberDb:()=>({}),depositDahuaxyCoins:async(...a:any[])=>{calls.push(['deposit',...a]);return {amount:a[3],balance:99}},returnDahuaxyCoins:async(...a:any[])=>{calls.push(['return',...a]);return {amount:a[4],balance:100}},saveTswxpRank:async(...a:any[])=>calls.push(['rank',...a])}
 const route:any=vm.runInNewContext(stripTypeScriptTypes(source),context)
 const post=(action:string,extra={})=>route.server.handlers.POST({request:new Request('https://example.com/api/raiden?game=dahuaxy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra})})})
 return {post,calls,login:()=>{member={id:'member-a',displayName:'test'}}}
}
test('guest and switched-account requests cannot debit, return or submit ranks',async()=>{
 const t=setup();for(const action of ['deposit','cashout','rank'])assert.equal((await t.post(action)).status,401)
 t.login();for(const action of ['deposit','cashout','rank'])assert.equal((await t.post(action,{expectedMember:'other'})).status,409)
 assert.equal(t.calls.length,0)
})
test('horse racing requests use dedicated wallet and cumulative ranking namespace',async()=>{
 const t=setup();t.login();const expectedMember='member-a',device=crypto.randomUUID()
 assert.equal((await t.post('deposit',{expectedMember,count:1,requestId:device})).status,200)
 assert.equal((await t.post('cashout',{expectedMember,count:1,requestId:device,tickets:[device]})).status,200)
 assert.equal((await t.post('rank',{expectedMember,device,elapsedMs:1000,score:4})).status,200)
 assert.equal(t.calls[0][0],'deposit');assert.equal(t.calls[1][0],'return');assert.equal(t.calls[2][2],'arcade:dahuaxy:member:member-a')
})
