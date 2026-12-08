import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {saveTswxpRank} from './tswxp-rank.server.ts'
import type {DatabaseLike,DatabaseStatement} from './postgres-d1.server.ts'
test('cumulative wins add across devices, repeated or old uploads do not add twice',async()=>{
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE raiden_players(actor_key TEXT PRIMARY KEY,member_id TEXT,display_name TEXT,total_ms INTEGER DEFAULT 0,best_score INTEGER DEFAULT 0);CREATE TABLE raiden_devices(actor_key TEXT,device TEXT,elapsed_ms INTEGER,PRIMARY KEY(actor_key,device));')
 function prepare(sql:string,args:unknown[]=[]):DatabaseStatement{return {bind:(...v)=>prepare(sql,v),first:async<T>()=>(sqlite.prepare(sql).get(...args as never[]) as T)??null,all:async<T>()=>({results:sqlite.prepare(sql).all(...args as never[]) as T[]}),run:async()=>({success:true,meta:{changes:0}})}}
 // Use a real in-memory transaction and SQL statements.
 const original=prepare;const query=(sql:string,args:unknown[]=[]):DatabaseStatement=>({...original(sql,args),bind:(...v)=>query(sql,v),run:async()=>{sqlite.prepare(sql).run(...args as never[]);return {success:true,meta:{changes:0}}}})
 const db:DatabaseLike={prepare:query,batch:async()=>[],transaction:async fn=>{sqlite.exec('BEGIN');try{const r=await fn(db);sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}}
 for(const [device,ms,score] of [['a',1000,10],['a',1000,10],['a',2000,15],['a',500,5],['b',500,7]] as const)await saveTswxpRank(db,'tswxp:member:a','a','test',device,ms,score)
 const row=sqlite.prepare('SELECT total_ms,best_score FROM raiden_players').get();assert.equal(row?.best_score,22);assert.equal(row?.total_ms,2500);sqlite.close()
})

