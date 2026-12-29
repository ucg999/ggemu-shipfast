import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { kitchenRun, kitchenTop } from './kitchen-rankings.server.ts'

test('kitchen pickup limit, member isolation, retry and best completed score', async t => {
  const sql=new DatabaseSync(':memory:')
  t.after(()=>sql.close())
  sql.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql',import.meta.url),'utf8'))
  const db=previewDatabase(sql)
  const player={id:'one',displayName:'测试'}
  const round={member:player.id,id:crypto.randomUUID(),cuts:31,bosses:1,ms:3500,coins:0}
  await kitchenRun(db,player,{...round,action:'start'})
  const first={...round,action:'pickup' as const,coins:1}
  await assert.rejects(kitchenRun(db,{...player,id:'other'},first))
  await assert.rejects(kitchenRun(db,player,{...first,coins:11}))
  await assert.rejects(kitchenRun(db,player,{...first,cuts:30}))
  for(const coins of [1,1,3,10]) assert.equal((await kitchenRun(db,player,{...first,coins})).earned,coins)
  assert.deepEqual(await kitchenTop(db,3),[])
  await assert.rejects(kitchenRun(db,player,{...first,coins:3}))
  for(let i=0;i<2;i++)await kitchenRun(db,player,{...round,action:'finish',coins:10})
  await assert.rejects(kitchenRun(db,player,first))
  const next={...round,id:crypto.randomUUID(),cuts:17,bosses:0}
  await kitchenRun(db,player,{...next,action:'start'})
  await kitchenRun(db,player,{...next,action:'finish'})
  assert.deepEqual(await kitchenTop(db,10),[{memberId:'one',name:'测试',value:31}])
})

import { kitchenPrize, kitchenWeek } from './kitchen-rankings.server.ts'
test('weekly kitchen cutover, first finisher tie and single member payout', async t=>{
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql',import.meta.url),'utf8'))
 sql.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0);
 CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));
 INSERT INTO members(id,coin_balance,updated_at) VALUES('a',12,NULL),('b',5,NULL);
 INSERT INTO leaderboard_players(player_id,nickname) VALUES('a','先到'),('b','后到');`)
 const db=previewDatabase(sql)
 const monday=Date.parse('2026-12-20T19:00:00Z')
 assert.equal(kitchenWeek(monday),monday)
 assert.equal(kitchenWeek(monday-1),monday-604800000)
 const put=sql.prepare("INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score,created_at) VALUES(?,'kitchen-cuts-v1',?,?,?)")
 put.run('a1','a',80,'2026-12-19 15:00:00')
 put.run('b1','b',80,'2026-12-20 18:59:59')
 put.run('b2','b',13,'2026-12-20 19:00:00')
 assert.deepEqual(await kitchenTop(db,3,monday),[{memberId:'b',name:'后到',value:13}])
 assert.equal((await kitchenPrize(db,db,'b',true,monday)).credited,0)
 const r=await Promise.all([1,2].map(()=>kitchenPrize(db,db,'a',true,monday)))
 assert.equal(r.reduce((n,v)=>n+v.credited,0),1000)
 assert.equal((sql.prepare("SELECT coin_balance FROM members WHERE id='a'").get() as {coin_balance:number}).coin_balance,1012)
 assert.equal((await kitchenPrize(db,db,'a',true,monday+604800000)).eligible,false)
})

import { kitchenPool } from './kitchen-rankings.server.ts'
test('shared pickup pool caps concurrent grants, allows finishing, and renews weekly',async t=>{
 const sql=new DatabaseSync(':memory:')
 t.after(()=>sql.close())
 sql.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql',import.meta.url),'utf8'))
 const db=previewDatabase(sql)
 const now=Date.now()
 const key='kitchen-pool:'+kitchenWeek(now)
 sql.prepare("INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,'kitchen-pool','pool',9997)").run(key)
 const plays=['a','b'].map(id=>({player:{id,displayName:id},run:{id:crypto.randomUUID(),member:id,coins:10,ms:3500,bosses:1,cuts:31}}))
 for(const {player,run} of plays)await kitchenRun(db,player,{...run,action:'start'})
 const collect=()=>Promise.all(plays.map(({player,run})=>kitchenRun(db,player,{...run,action:'pickup'})))
 const first=await collect()
 assert.equal(first.reduce((total,r)=>total+Number(r.earned),0),3)
 assert.deepEqual(await collect(),first)
 assert.equal((await kitchenPool(db,now)).remaining,0)
 assert.equal((await kitchenPool(db,now+604800000)).remaining,10000)
 for(const {player,run} of plays)await kitchenRun(db,player,{...run,action:'finish'})
 assert.equal((await kitchenTop(db,3)).length,2)
})
