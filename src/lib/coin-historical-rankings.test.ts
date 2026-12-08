import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { BONUS_RANK_NAMES } from './coin-bonus-ranking.ts'
import { readHistoricalRankingData } from './coin-historical-rankings.server.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

function fixture(){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec(`CREATE TABLE leaderboard_players(player_id TEXT PRIMARY KEY,nickname TEXT);
  CREATE TABLE leaderboard_submissions(game_id TEXT,player_id TEXT,score INTEGER,created_at TEXT);
  CREATE TABLE original_game_cashout_summary(player_id TEXT,cashout_coins INTEGER,updated_at TEXT);
  CREATE TABLE original_game_bonus_summary(kind TEXT,player_id TEXT,hit_count INTEGER,updated_at TEXT);
  INSERT INTO leaderboard_players VALUES('a','Alpha'),('b','Beta'),('c','Gamma');`)
 let reads=0
 const prepare=(sql:string,values:unknown[]=[]):any=>({
  bind:(...next:unknown[])=>prepare(sql,next),
  all:async()=>{reads++;return{results:sqlite.prepare(sql).all(...values as any[]).map(row=>({...row}))}},
 })
 return{sqlite,db:{prepare} as DatabaseLike,reads:()=>reads}
}

test('historical ranks use two reads and preserve every legacy winner, tie break, name and empty category',async()=>{
 const {sqlite,db,reads}=fixture(),insert=sqlite.prepare('INSERT INTO leaderboard_submissions VALUES(?,?,?,?)')
 for(const [n,kind] of Object.keys(BONUS_RANK_NAMES).entries()){
  if(n===8)continue
  for(const player of ['a','b','c','orphan'])for(let count=0;count<(player==='orphan'?8:2);count++){
   insert.run('coin-bonus:'+kind,player,1,n%2===0&&player==='a'?'2026-11-02':'2026-11-01')
  }
 }
 for(const [player,score] of [['a',100],['a',80],['b',100],['c',90],['orphan',500],['c',0]] as const)insert.run('coin-challenge',player,score,'2026-11-01')
 for(let i=0;i<300;i++)insert.run('other-game','a',1,'2026-11-01')
 const expected=Object.keys(BONUS_RANK_NAMES).map(kind=>{
  const row=sqlite.prepare(`SELECT p.nickname AS display_name,COUNT(*) AS hits FROM leaderboard_submissions s JOIN leaderboard_players p ON p.player_id=s.player_id
   WHERE s.game_id=? GROUP BY s.player_id,p.nickname ORDER BY hits DESC,MAX(s.created_at) ASC,s.player_id ASC LIMIT 1`).get('coin-bonus:'+kind)
  return{kind,displayName:row?.display_name??'',count:Number(row?.hits??0)}
 })
 sqlite.exec(readFileSync(new URL('../../scripts/sql/d1-coin-history-summary.sql', import.meta.url),'utf8'))
 const result=await readHistoricalRankingData(db)
 assert.equal(reads(),2);assert.deepEqual(result.bonusChampions,expected)
 assert.deepEqual(result.singleCashouts,[{display_name:'Alpha',coins:100},{display_name:'Beta',coins:100},{display_name:'Gamma',coins:90}])
})

test('forward summary storage preserves its own time tie break and numeric hit counts in two reads',async()=>{
 const {sqlite,db,reads}=fixture()
 sqlite.exec(`INSERT INTO original_game_bonus_summary VALUES('small-three','a',5,'2026-11-02'),('small-three','b',5,'2026-11-01'),('small-three','orphan',20,'2026-11-01');
  INSERT INTO original_game_cashout_summary VALUES('a',100,'2026-11-02'),('b',100,'2026-11-01');`)
 const result=await readHistoricalRankingData(db,true)
 assert.equal(reads(),2);assert.deepEqual(result.bonusChampions[0],{kind:'small-three',displayName:'Beta',count:5})
 assert.deepEqual(result.bonusChampions[1],{kind:'small-four',displayName:'',count:0})
 assert.deepEqual(result.singleCashouts.map(row=>row.display_name),['Beta','Alpha'])
})

 test('D1 summaries track only new inserts and higher cashouts without rescanning history',async()=>{
 const {sqlite,db}=fixture()
 sqlite.exec(readFileSync(new URL('../../scripts/sql/d1-coin-history-summary.sql', import.meta.url),'utf8'))
 sqlite.exec(`CREATE UNIQUE INDEX submission_test_key ON leaderboard_submissions(game_id,player_id,score,created_at);
 INSERT INTO leaderboard_submissions VALUES('coin-challenge','a',100,'2026-11-01');
 INSERT INTO leaderboard_submissions VALUES('coin-challenge','a',50,'2026-11-02');
 INSERT INTO leaderboard_submissions VALUES('coin-bonus:small-three','a',1,'2026-11-01');
 INSERT OR IGNORE INTO leaderboard_submissions VALUES('coin-bonus:small-three','a',1,'2026-11-01');
 INSERT INTO leaderboard_submissions VALUES('coin-bonus:small-three','a',1,'2026-11-02');`)
 const result=await readHistoricalRankingData(db)
 assert.equal(result.singleCashouts[0].coins,100)
 assert.equal(result.bonusChampions[0].count,2)
 const plan=sqlite.prepare('EXPLAIN QUERY PLAN SELECT player_id FROM coin_history_bonus_summary WHERE game_id=? ORDER BY hits DESC,last_hit ASC,player_id ASC LIMIT 1').all('coin-bonus:small-three')
 assert.ok(plan.some(row=>String(row.detail).includes('idx_coin_history_bonus_rank')))
 assert.ok(plan.every(row=>!String(row.detail).includes('TEMP B-TREE')))
 })
