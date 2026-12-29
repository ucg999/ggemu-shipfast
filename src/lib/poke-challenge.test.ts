import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { ensurePokeSchema,executePokeOperation,PokeOperationRejected,type PokeStores } from './poke-arena-store.ts'
import type { DatabaseLike,DatabaseResult,DatabaseStatement } from './postgres-d1.server.ts'
import { challengeDefenseReport,challengeView,executeChallenge,readChallengeMatch } from './poke-challenge-store.ts'
import { challengeBattle,challengeEnrollmentIssue,shuffleChallengeDefender,validateChallengeSetup,type ChallengeSetup } from './poke-challenge.ts'
import { POKEMON } from './poke-arena.ts'

type Statement=DatabaseStatement&{source:string;execute:()=>DatabaseResult}
function database(){
 const sqlite=new DatabaseSync(':memory:')
 const prepare=(source:string,values:SQLInputValue[]=[]):Statement=>({source,bind:(...args)=>prepare(source,args as SQLInputValue[]),first:async<T>()=>(sqlite.prepare(source).get(...values) as T)??null,all:async<T>()=>({results:sqlite.prepare(source).all(...values) as T[]}),run:async()=>({success:true,meta:{changes:Number(sqlite.prepare(source).run(...values).changes)}}),execute:()=>({success:true,meta:{changes:Number(sqlite.prepare(source).run(...values).changes)}})})
 const db:DatabaseLike={prepare,batch:async statements=>{sqlite.exec('BEGIN');try{const result=statements.map(s=>(s as Statement).execute());sqlite.exec('COMMIT');return result}catch(error){sqlite.exec('ROLLBACK');throw error}}}
 return{db,sqlite}
}
const id=(n:number)=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`
async function setup(){
 const game=database(),wallet=database();await ensurePokeSchema(game.db)
 wallet.sqlite.exec("CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0);CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));INSERT INTO members(id,coin_balance,updated_at) VALUES('a',20000,NULL),('b',20000,NULL),('c',20000,NULL)")
 const stores:PokeStores={game:game.db,wallet:wallet.db}
 for(const [i,member] of ['a','b','c'].entries())await executePokeOperation(stores,member,member,id(i+1),{action:'claim',indices:[0,1,2,30,33,36,59,62,65]})
 return{stores,game,wallet}
}
const join=(bankroll=2000,maxStake=1000)=>({action:'join' as const,team:[0,1,2],bankroll,maxStake})

test('invalid one-pet wagers are explicitly rejected without reserving coins or blocking the next action',async()=>{
 const {stores,game,wallet}=await setup()
 const rejectedId=id(9001)
 for(let attempt=0;attempt<2;attempt++)await assert.rejects(executePokeOperation(stores,'a','a',rejectedId,{action:'start',bets:[0]}),error=>error instanceof PokeOperationRejected&&/押币范围/.test(error.message))
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_arena_operations WHERE operation_id=?').get(rejectedId)?.n,0)
 assert.equal(game.sqlite.prepare("SELECT busy_operation_id FROM poke_arena_profiles WHERE member_id='a'").get()?.busy_operation_id,null)
 assert.equal(wallet.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()?.coin_balance,20000)
 const next=await executePokeOperation(stores,'a','a',id(9002),{action:'start',bets:[0,0,0]})
 assert.equal(next.state.round?.stakes.length,3)
})
const bankroll=(game:ReturnType<typeof database>,member:string)=>Number(game.sqlite.prepare('SELECT bankroll FROM poke_challenge_entries WHERE member_id=?').get(member)!.bankroll)

test('defense reports include only newly completed defenses, summarize all and bound detail reads',async()=>{
 const {stores,game}=await setup()
 const insert=game.sqlite.prepare("INSERT INTO poke_challenge_matches(id,attacker,defender,attacker_name,defender_name,stake,attacker_won,seed,setup_json,started_at,ends_at,status) VALUES(?,?,?,?,?,100,?,0,'[]',?,?,?)")
 for(let i=0;i<12;i++)insert.run(id(500+i),'b','a','B','A',i%2,1000+i,2000+i,'done')
 insert.run(id(520),'a','b','A','B',0,1000,2000,'done')
 insert.run(id(521),'b','a','B','A',0,1000,4000,'done')
 insert.run(id(522),'b','a','B','A',0,1000,2000,'pending')
 const report=await challengeDefenseReport(stores,'a',0,3000)
 assert.equal(report.total,12);assert.equal(report.wins,6);assert.equal(report.coins,0);assert.equal(report.matches.length,10)
 assert.equal(report.matches[0].id,id(511));assert.equal(report.matches[0].won,false)
 assert.equal((await challengeDefenseReport(stores,'a',report.through,3500)).total,0)
 const next=await challengeDefenseReport(stores,'a',report.through,5000)
 assert.equal(next.total,1);assert.equal(next.coins,100);assert.equal(next.wins,1)
 assert.equal((await challengeDefenseReport(stores,'c',0,5000)).total,0)
 assert.equal((await challengeDefenseReport(stores,'a',NaN,3000)).total,12)
})

test('fresh challenges simulate once and return the committed plan; retries reproduce it without extra transfers',async()=>{
 const {stores,game}=await setup(),seed=37
 for(const [i,member] of ['a','b'].entries())await executeChallenge(stores,member,member,id(610+i),join(),1000)
 const descriptor=Object.getOwnPropertyDescriptor(POKEMON[0],'attack')!
 let reads=0
 Object.defineProperty(POKEMON[0],'attack',{configurable:true,enumerable:true,get(){reads++;return descriptor.value}})
 try{
  const a:ChallengeSetup={team:[0,1,2],levels:{0:1,1:1,2:1},bankroll:2000,maxStake:1000}
  const b={...a,team:shuffleChallengeDefender(a.team,seed)}
  const expected=challengeBattle(a,b,seed,2000,id(620)),once=reads
  assert.ok(once>0);reads=0
  const first=await executeChallenge(stores,'a','a',id(620),{action:'match',targetId:'b'},2000,seed)
  assert.ok('battle' in first);assert.deepEqual(first.battle,expected);assert.equal(reads,once)
  const purse=bankroll(game,'a');reads=0
  const retry=await executeChallenge(stores,'a','a',id(620),{action:'match',targetId:'b'},2100,999)
  assert.ok('battle' in retry);assert.deepEqual(retry.battle,expected);assert.equal(reads,once)
  assert.equal(bankroll(game,'a'),purse)
 }finally{Object.defineProperty(POKEMON[0],'attack',descriptor)}
})

test('challenge buttons require an owned valid squad and enough member coins',()=>{
 const setup:ChallengeSetup={team:[0,1,2],levels:{},bankroll:492,maxStake:1000}
 assert.equal(challengeEnrollmentIssue(setup,[0,1,2],492),'')
 assert.match(challengeEnrollmentIssue({...setup,bankroll:1000},[0,1,2],492),/会员余额/)
 assert.match(challengeEnrollmentIssue(setup,[0,1,2],null),/读取/)
 assert.match(challengeEnrollmentIssue({...setup,team:[0,0,2]},[0,1,2],492),/不重复/)
 assert.equal(challengeEnrollmentIssue({...setup,maxStake:1001},[0,1,2],492),'')
})

test('offline defense can use all six orders without mutating the registered team',()=>{
 const team=[0,1,2],orders=new Set<string>()
 for(let seed=0;seed<128;seed++){
  const shuffled=shuffleChallengeDefender(team,seed)
  assert.deepEqual([...shuffled].sort(),team)
  assert.deepEqual(shuffleChallengeDefender(team,seed),shuffled)
  orders.add(shuffled.join(','))
 }
 assert.equal(orders.size,6)
 assert.deepEqual(team,[0,1,2])
})

test('challenge playback uses frozen match orders with each owner’s evolution levels',()=>{
 const a:ChallengeSetup={team:[2,0,1],levels:{0:16,1:36,2:1},bankroll:5000,maxStake:1000},b:ChallengeSetup={team:[1,2,0],levels:{0:1,1:1,2:20},bankroll:100,maxStake:1000}
 const round=challengeBattle(a,b,5,1000,id(99)),first=round.events[0]
 assert.deepEqual(first.units[0].map(m=>m.base),a.team);assert.deepEqual(first.units[1].map(m=>m.base),b.team)
 assert.deepEqual(first.units[0].map(m=>m.level),[1,16,36]);assert.deepEqual(first.units[1].map(m=>m.level),[1,20,1])
 assert.equal(round.payout,0);assert.deepEqual(a.team,[2,0,1])
 assert.doesNotThrow(()=>validateChallengeSetup({...a,bankroll:5001,maxStake:5001},[0,1,2]))
 assert.throws(()=>validateChallengeSetup({...a,maxStake:0},[0,1,2]),/正整数/)
})

test('team funding is withdrawn once from member coins; repeated matches and withdrawals conserve money',async()=>{
 const {stores,game,wallet}=await setup()
 for(const [i,member] of ['a','b'].entries())await executeChallenge(stores,member,member,id(10+i),join(),1000)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,0)
 await executeChallenge(stores,'a','a',id(10),join(),1000)
 assert.equal(wallet.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()!.coin_balance,18000)
 const match=await executeChallenge(stores,'a','a',id(20),{action:'match',order:[2,1,0]},2000,7)
 assert.ok('battle' in match);assert.equal(match.match.stake,1000)
 assert.deepEqual(match.battle.events[0].units[0].map(m=>m.base),[2,1,0])
 assert.deepEqual(match.battle.events[0].units[1].map(m=>m.base),shuffleChallengeDefender([0,1,2],7))
 assert.deepEqual(JSON.parse(String(game.sqlite.prepare("SELECT setup_json FROM poke_challenge_entries WHERE member_id='b'").get()!.setup_json)).team,[0,1,2])
 assert.equal(bankroll(game,'a')+bankroll(game,'b'),4000)
 const before=bankroll(game,'a')
 const replay=await executeChallenge(stores,'a','a',id(20),{action:'match',order:[2,1,0]},2100,99)
 assert.ok('battle' in replay);assert.deepEqual(replay.battle,match.battle);assert.equal(bankroll(game,'a'),before)
 await assert.rejects(executeChallenge(stores,'a','a',id(21),{action:'exit'},2100),/本场结束/)
 await assert.rejects(executeChallenge(stores,'a','a',id(20),{action:'match',order:[0,1,2]},2100),/编号/)
 for(const [i,member] of ['a','b'].entries())await executeChallenge(stores,member,member,id(30+i),{action:'exit'},match.battle.startedAt+match.battle.duration+1)
 await executeChallenge(stores,'a','a',id(30),{action:'exit'},999999)
 assert.equal(wallet.sqlite.prepare("SELECT SUM(coin_balance) AS n FROM members WHERE id IN ('a','b')").get()!.n,40000)
 assert.equal(bankroll(game,'a')+bankroll(game,'b'),0)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,1)
 const compactMatch=game.sqlite.prepare('SELECT setup_json FROM poke_challenge_matches').get()!
 assert.ok(String(compactMatch.setup_json).length<2000)
 assert.equal(String(compactMatch.setup_json).includes('events'),false)
 await assert.rejects(readChallengeMatch(stores,'c',id(20)),/无法查看/)
 const defenderReplay=await readChallengeMatch(stores,'b',id(20))
 assert.deepEqual(defenderReplay.battle,match.battle)
 assert.equal(defenderReplay.match.won,!match.match.won)
 assert.equal(game.sqlite.prepare("SELECT COUNT(*) AS n FROM poke_challenge_funding WHERE status='done' AND setup_json='{}'").get()!.n,4)
})

test('challenge funding cannot reuse the receipt of a normal game purchase',async()=>{
 const {stores,wallet}=await setup()
 await executePokeOperation(stores,'a','a',id(80),{action:'buy',ball:'ultra-ball',quantity:5})
 await executeChallenge(stores,'a','a',id(80),join(1000),1000)
 assert.equal(wallet.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()!.coin_balance,18000)
 assert.equal(wallet.sqlite.prepare("SELECT COUNT(*) AS n FROM member_coin_transactions WHERE member_id='a'").get()!.n,2)
})

test('choosing an opponent challenges only that trainer and rejects changed, self or unavailable targets',async()=>{
 const {stores,game}=await setup()
 for(const [i,member] of ['a','b','c'].entries())await executeChallenge(stores,member,member,id(90+i),join(),1000)
 await assert.rejects(executeChallenge(stores,'a','a',id(93),{action:'match',targetId:'a'},2000,0),/其他训练家/)
 await assert.rejects(executeChallenge(stores,'a','a',id(94),{action:'match',targetId:'missing'},2000,0),/重新选择/)
 const result=await executeChallenge(stores,'a','a',id(95),{action:'match',targetId:'c',order:[1,0,2]},2000,0)
 assert.ok('match' in result);assert.equal(result.match.defender,'c')
 const published=result.stages.find(stage=>stage.memberId==='c')!
 assert.equal(published.bankroll,bankroll(game,'c'))
 assert.equal(published.wins+published.losses,1)
 assert.equal(bankroll(game,'b'),2000)
 assert.equal(bankroll(game,'a')+bankroll(game,'c'),4000)
 await assert.rejects(executeChallenge(stores,'a','a',id(95),{action:'match',targetId:'b',order:[1,0,2]},2100,0),/编号/)
 await assert.rejects(executeChallenge(stores,'b','b',id(96),{action:'match',targetId:'c'},2100,0),/重新选择/)
 assert.equal(bankroll(game,'b'),2000)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,1)
})

test('selected challenge amounts settle exactly once and cannot exceed consent or funds',async()=>{
 const {stores,game}=await setup()
 await executeChallenge(stores,'a','a',id(110),join(2000,1000),1000)
 await executeChallenge(stores,'b','b',id(111),join(2000,500),1000)
 for(const [n,stake] of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1].entries())await assert.rejects(executeChallenge(stores,'a','a',id(120+n),{action:'match',targetId:'b',stake},2000,2),/整数/)
 await assert.rejects(executeChallenge(stores,'a','a',id(125),{action:'match',targetId:'b',stake:501},2000,2),/最多500/)
 assert.equal(bankroll(game,'a'),2000);assert.equal(bankroll(game,'b'),2000)
 const result=await executeChallenge(stores,'a','a',id(126),{action:'match',targetId:'b',stake:137},2000,2)
 assert.ok('match' in result);assert.equal(result.match.stake,137)
 assert.equal(Math.abs(bankroll(game,'a')-2000),137)
 assert.equal(bankroll(game,'a')+bankroll(game,'b'),4000)
 const before=bankroll(game,'a')
 await executeChallenge(stores,'a','a',id(126),{action:'match',targetId:'b',stake:137},2100,5)
 assert.equal(bankroll(game,'a'),before)
 await assert.rejects(executeChallenge(stores,'a','a',id(126),{action:'match',targetId:'b',stake:138},2100,5),/编号/)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,1)
})

test('offline defender consents to a lower stake, exhausted teams leave and self-matches are impossible',async()=>{
 const {stores,game}=await setup()
 await executeChallenge(stores,'a','a',id(40),join(50,1000),1000)
 await assert.rejects(executeChallenge(stores,'a','a',id(41),{action:'match'},2000,1),/没有可挑战/)
 await executeChallenge(stores,'b','b',id(42),join(50,100),1000)
 const result=await executeChallenge(stores,'a','a',id(43),{action:'match'},2000,1)
 assert.ok('match' in result);assert.equal(result.match.stake,50)
 const out=game.sqlite.prepare("SELECT * FROM poke_challenge_entries WHERE status='out'").get()!
 assert.equal(out.bankroll,0)
 const view=await challengeView(stores,String(out.member_id),9999999)
 assert.equal(view.stages.length,1);assert.equal(view.history.length,1)
 assert.equal(view.history[0].won,false)
 const member=String(out.member_id)
 await assert.rejects(executeChallenge(stores,member,member,id(44),join(100),2100),/本场结束/)
 assert.equal(bankroll(game,member),0)
 const enrolled=await executeChallenge(stores,member,member,id(45),join(100),result.battle.startedAt+result.battle.duration+1)
 assert.equal(enrolled.own!.status,'active');assert.equal(enrolled.own!.bankroll,100)
 assert.equal(enrolled.own!.losses,1)
})

test('wallet success followed by D1 rollback recovers without double funding',async()=>{
 const {stores,game,wallet}=await setup();let fail=true
 const wrapped:DatabaseLike={...game.db,batch:async statements=>{
  if(fail&&statements.some(s=>(s as Statement).source.includes('SET bankroll='))){fail=false;return game.db.batch([...statements,game.db.prepare('INSERT INTO missing_table VALUES(1)')])}
  return game.db.batch(statements)
 }}
 await assert.rejects(executeChallenge({...stores,game:wrapped},'a','a',id(50),join(),1000))
 assert.equal(wallet.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()!.coin_balance,18000)
 assert.equal(game.sqlite.prepare("SELECT status FROM poke_challenge_entries WHERE member_id='a'").get()!.status,'funding')
 const recovered=await challengeView(stores,'a',1001)
 assert.equal(recovered.own!.bankroll,2000);assert.equal(recovered.own!.status,'active')
 await executeChallenge(stores,'a','a',id(50),join(),1002)
 assert.equal(wallet.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n,1)
})

test('insufficient member funds and full wallets retain escrow without losing coins',async()=>{
 const {stores,game,wallet}=await setup();wallet.sqlite.exec("UPDATE members SET coin_balance=0 WHERE id='a'")
 await assert.rejects(executeChallenge(stores,'a','a',id(60),join(),1000),/游戏币不足/)
 assert.equal(bankroll(game,'a'),0)
 await executeChallenge(stores,'b','b',id(61),join(),1000)
 wallet.sqlite.exec("UPDATE members SET coin_balance=999999 WHERE id='b'")
 await assert.rejects(executeChallenge(stores,'b','b',id(62),{action:'exit'},2000),/超过上限/)
 assert.equal(bankroll(game,'b'),2000)
 assert.equal(game.sqlite.prepare("SELECT status FROM poke_challenge_entries WHERE member_id='b'").get()!.status,'active')
 wallet.sqlite.exec("UPDATE members SET coin_balance=999000 WHERE id='b'")
 const partial=await executeChallenge(stores,'b','b',id(63),{action:'exit'},2000)
 assert.equal(partial.own!.status,'parked');assert.equal(partial.own!.bankroll,1001);assert.equal(partial.balance,999999)
 wallet.sqlite.exec("UPDATE members SET coin_balance=998000 WHERE id='b'")
 const rest=await executeChallenge(stores,'b','b',id(64),{action:'exit'},2001)
 assert.equal(rest.own!.bankroll,0);assert.equal(rest.own!.status,'closed');assert.equal(rest.balance,999001)
})

test('browser withdrawal preserves the remainder and replays the same receipt without crediting the account',async()=>{
 const {stores}=await setup()
 const joined=await executeChallenge(stores,'a','a',id(910),join(),1000)
 const input={action:'exit' as const,browserCapacity:100}
 const first=await executeChallenge(stores,'a','a',id(911),input,2000)
 const retry=await executeChallenge(stores,'a','a',id(911),input,2001)
 assert.ok('browserReturned' in first&&'browserReturned' in retry)
 assert.equal(first.browserReturned,100)
 assert.equal(retry.browserReturned,100)
 assert.equal(retry.own?.bankroll,1900)
 assert.equal(retry.balance,joined.balance)
})

test('a failed or racing match cannot partially transfer either player’s coins',async()=>{
 const {stores,game}=await setup()
 await executeChallenge(stores,'a','a',id(70),join(),1000);await executeChallenge(stores,'b','b',id(71),join(),1000)
 let fail=true
 const wrapped:DatabaseLike={...game.db,batch:async statements=>{
  if(fail&&statements.some(s=>(s as Statement).source.includes('INSERT OR IGNORE INTO poke_challenge_matches'))){fail=false;return game.db.batch([...statements,game.db.prepare('INSERT INTO missing_table VALUES(1)')])}
  return game.db.batch(statements)
 }}
 await assert.rejects(executeChallenge({...stores,game:wrapped},'a','a',id(72),{action:'match'},2000,3))
 assert.equal(bankroll(game,'a'),2000);assert.equal(bankroll(game,'b'),2000)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,0)
 const racing:DatabaseLike={...game.db,batch:async statements=>{
  if(statements.some(s=>(s as Statement).source.includes('INSERT OR IGNORE INTO poke_challenge_matches')))game.sqlite.exec("UPDATE poke_challenge_entries SET version=version+1 WHERE member_id='b'")
  return game.db.batch(statements)
 }}
 await assert.rejects(executeChallenge({...stores,game:racing},'a','a',id(73),{action:'match'},2000,3),/重新匹配/)
 assert.equal(bankroll(game,'a')+bankroll(game,'b'),4000)
 assert.equal(game.sqlite.prepare('SELECT COUNT(*) AS n FROM poke_challenge_matches').get()!.n,0)
})

test('challenge transfers stakes above the former caps and conserves both teams’ funds',async()=>{
 const {stores}=await setup()
 await executeChallenge(stores,'a','A',id(980),join(8000,7000),1000)
 await executeChallenge(stores,'b','B',id(981),join(9000,8000),1000)
 const result=await executeChallenge(stores,'a','A',id(982),{action:'match',targetId:'b',stake:6000},2000,2)
 assert.ok('match' in result)
 assert.equal(result.match.stake,6000)
 const a=(await challengeView(stores,'a',2000)).own!
 const b=(await challengeView(stores,'b',2000)).own!
 assert.equal(a.bankroll,8000+(result.match.won?6000:-6000))
 assert.equal(a.bankroll+b.bankroll,17000)
})
