import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { settleWantedWeeks,readPreviousWantedChampion,previousWantedWeek } from './wanted-weekly-awards.server.ts'

test('more than eight completed weeks settle, retries preserve claims and current week stays open',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(`CREATE TABLE wanted_weekly_fair_time(period_key TEXT,participant_key TEXT,member_id TEXT,display_name TEXT,weighted_minutes INTEGER,updated_at TEXT);
 CREATE TABLE wanted_weekly_awards(period_key TEXT,rank INTEGER,participant_key TEXT,member_id TEXT,display_name TEXT,weighted_minutes INTEGER,reward_coins INTEGER,claimed_at TEXT,PRIMARY KEY(period_key,rank),UNIQUE(period_key,participant_key));`)
 const db=previewDatabase(sqlite)
 for(let week=0;week<11;week++)for(let player=0;player<3;player++){
  const date=new Date(Date.UTC(2026,9,12+week*7)).toISOString().slice(0,10)
  sqlite.prepare('INSERT INTO wanted_weekly_fair_time VALUES(?,?,?,?,?,?)').run(date,'member:'+player,''+player,player===0?'好运连连666':'玩家'+player,300-player,'2026-01-01')
 }
 await settleWantedWeeks(db,'2026-12-21')
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM wanted_weekly_awards').get()!.n,30)
 assert.equal((await readPreviousWantedChampion(db,'2026-12-21'))?.display_name,'好运连连666')
 sqlite.exec("UPDATE wanted_weekly_awards SET claimed_at='paid' WHERE period_key='2026-12-14' AND rank=1")
 await settleWantedWeeks(db,'2026-12-21')
 assert.equal(sqlite.prepare("SELECT claimed_at FROM wanted_weekly_awards WHERE period_key='2026-12-14' AND rank=1").get()!.claimed_at,'paid')
 assert.equal(await readPreviousWantedChampion(db,'2027-01-04'),null)
 assert.equal(previousWantedWeek('2027-01-04'),'2026-12-28')
})

function fixture() {
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec(`CREATE TABLE wanted_weekly_fair_time(period_key TEXT,participant_key TEXT,member_id TEXT,display_name TEXT,weighted_minutes INTEGER,updated_at TEXT);
 CREATE TABLE wanted_weekly_awards(period_key TEXT,rank INTEGER,participant_key TEXT,member_id TEXT,display_name TEXT,weighted_minutes INTEGER,reward_coins INTEGER,claimed_at TEXT,PRIMARY KEY(period_key,rank),UNIQUE(period_key,participant_key));`)
 const put=(id:string,score:number,member:string|null=id)=>sqlite.prepare('INSERT INTO wanted_weekly_fair_time VALUES(?,?,?,?,?,?)').run('2026-12-28',id,member,id,score,'2026-12-29')
 return {sqlite,db:previewDatabase(sqlite),put}
}

test('cross-year settlement excludes guests and zero scores; tied scores have a stable winner',async()=>{
 const {db,put,sqlite}=fixture()
 put('b',100);put('a',100);put('guest',1000,null);put('zero',0)
 await settleWantedWeeks(db,'2027-01-04')
 assert.equal((await readPreviousWantedChampion(db,'2027-01-04'))?.display_name,'a')
 assert.deepEqual(sqlite.prepare('SELECT reward_coins FROM wanted_weekly_awards ORDER BY rank').all().map(r=>r.reward_coins),[5000,2000])
 assert.equal(await readPreviousWantedChampion(db,'2027-01-11'),null)
})

test('interrupted settlement resumes missing rows without changing an already claimed award',async()=>{
 const {db,put,sqlite}=fixture();put('a',300);put('b',200);put('c',100)
 const partial={...db,batch:async(statements:Parameters<typeof db.batch>[0])=>{
   await statements[0].run();throw Error('interrupted')
 }}
 await assert.rejects(settleWantedWeeks(partial,'2027-01-04'),/interrupted/)
 sqlite.exec("UPDATE wanted_weekly_awards SET claimed_at='paid' WHERE rank=1")
 await settleWantedWeeks(db,'2027-01-04');await settleWantedWeeks(db,'2027-01-04')
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM wanted_weekly_awards').get()!.n,3)
 assert.equal(sqlite.prepare('SELECT claimed_at FROM wanted_weekly_awards WHERE rank=1').get()!.claimed_at,'paid')
})

test('a silent incomplete write is reported rather than accepted as a finished settlement',async()=>{
 const {db,put}=fixture();put('a',300)
 await assert.rejects(settleWantedWeeks({...db,batch:async()=>[]},'2027-01-04'),/结算未完成/)
})
