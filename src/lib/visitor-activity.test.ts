import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { recordVisitorActivity, readRecentVisitorActivity, isVisitorActivityRequest } from './visitor-activity.server.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../../scripts/sql/d1-visitor-activity.sql',import.meta.url),'utf8'))
 let writes=0
 const prepare=(query:string,values:unknown[]=[]):any=>({bind:(...next:unknown[])=>prepare(query,next),run:async()=>{writes++;sql.prepare(query).run(...values as any[]);return{results:[]}}})
 const db={prepare,batch:async(statements:any[])=>{const rows=[];for(const statement of statements)rows.push(await statement.run());return rows}} as DatabaseLike
 // Batch SELECTs return rows just like D1.
 const original=db.prepare;db.prepare=(query:string)=>{
  const make=(values:unknown[]=[]):any=>({bind:(...args:unknown[])=>make(args),run:async()=>{
   if(query.startsWith('SELECT'))return{results:sql.prepare(query).all(...values as any[])}
   writes++;sql.prepare(query).run(...values as any[]);return{results:[]}
  }});return make()
 }
 return{db,sql,writes:()=>writes}
}

test('normal activity is coalesced, only last timestamp is kept and idle visitors expire',async()=>{
 const {db,sql,writes}=fixture(),now=Date.parse('2026-11-26T02:00:00Z')
 const request=new Request('https://ucg999.com/zh-CN',{headers:{'cf-connecting-ip':'192.0.2.41','user-agent':'activity-test','sec-fetch-dest':'document','sec-fetch-site':'none'}})
 const guestAction = new Request('https://ucg999.com/api/raiden',{method:'POST',headers:{'cf-connecting-ip':'192.0.2.41'}})
 await recordVisitorActivity(db,guestAction,now)
 assert.equal(writes(),0)
 await Promise.all(Array.from({length:10},()=>recordVisitorActivity(db,request,now)))
 assert.equal(writes(),1)
 await recordVisitorActivity(db,request,now+4*60_000);assert.equal(writes(),1)
 await recordVisitorActivity(db,request,now+6*60_000);assert.equal(writes(),2)
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM site_recent_activity').get()?.n,1)
 assert.equal(await readRecentVisitorActivity(db,now+12*60_000),1)
 assert.equal(await readRecentVisitorActivity(db,now+22*60_000),0)
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM site_recent_activity').get()?.n,0)
})

test('public API reads and asset requests never create activity records; database failure is harmless',async()=>{
 assert.equal(isVisitorActivityRequest(new Request('https://ucg999.com/api/raiden?ranking=1')),false)
 assert.equal(isVisitorActivityRequest(new Request('https://ucg999.com/assets/game.js')),false)
 assert.equal(isVisitorActivityRequest(new Request('https://ucg999.com/zh-CN',{headers:{'sec-fetch-dest':'document'}})),true)
 assert.equal(isVisitorActivityRequest(new Request('https://ucg999.com/zh-CN/games/example/play',{headers:{'sec-fetch-dest':'document','sec-fetch-site':'same-origin'}})),false)
 assert.equal(isVisitorActivityRequest(new Request('https://ucg999.com/api/member',{method:'PATCH',headers:{cookie:'__Host-ucg999_member=example'}})),true)
 await recordVisitorActivity({prepare:()=>{throw Error('test outage')}} as any,new Request('https://ucg999.com/zh-CN',{headers:{'cf-connecting-ip':'192.0.2.42','sec-fetch-dest':'document'}}))
})
