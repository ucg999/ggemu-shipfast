import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { pokerCoinAction, pokerCoinPayment, type PokerCoinState } from './poker-coin-game.ts'
import { recordLocalPokerResult, claimPokerWeeklyReward, executePokerCoin, executePokerFunding, POKER_COIN_SCHEMA, pokerWeekKey, readPokerRankings, readPokerWeeklyAwards, settlePokerWeeklyRewards, type PokerSql, type PokerStore } from './poker-coin-store.ts'
import { pokerCreditLoadPlan, pokerBrowserReturnPlan } from './poker-credit-policy.ts'
import { playPokerOffline, validatePokerOfflineSnapshot, type PokerOfflineSession } from './poker-offline.ts'

test('lucky draws uniformly from every remaining card, rather than the weighted deck end',()=>{
 const state={...fixture(),phase:'done' as const,handWon:false,extra:null,pool:0}
 state.deck=[{rank:2,suit:1},{rank:3,suit:1},{rank:0,suit:0}]
 for(let index=0;index<state.deck.length;index++){
  const result=pokerCoinAction(state,{action:'lucky'},'lucky',()=>(index+.5)/state.deck.length)
  assert.deepEqual(result.state.extra,state.deck[index])
  assert.equal(result.state.deck.length,2)
  assert.equal(result.cost,state.bet)
 }
})

test('manual ranking checkpoints record local awards without cashing out and retry once',async()=>{
 const db=store();await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('refresh','玩家',100,NULL)")
 await executePokerFunding(db,'refresh','open',{action:'offline-open'},'visit')
 const offline={balance:20,state:null,handCounts:{'两对':3},wonCoins:12,netCoins:12}
 const action={action:'checkpoint' as const,offline}
 const first=await executePokerFunding(db,'refresh','refresh',action,'visit')
 assert.equal(first.balance,20);assert.equal(first.cost,0);assert.equal(first.credited,0)
 assert.equal(first.browserReturned,0);assert.equal(first.accountBalance,100)
 await executePokerFunding(db,'refresh','refresh',action,'visit')
 assert.equal((await readPokerRankings(db)).champions[0].count,3)
 assert.deepEqual((await readPokerRankings(db)).coins,[])
 await executePokerFunding(db,'refresh','next',{...action,offline:{...offline,handCounts:{},wonCoins:0,netCoins:0}},'visit')
 await executePokerFunding(db,'refresh','exit',{action:'exit',offline:{...offline,handCounts:{},wonCoins:0,netCoins:0}},'visit')
 assert.equal((await readPokerRankings(db)).coins[0].coins,12)
})

test('offline rounds use local CREDIT and commit awards once on exit, including retry', async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('offline','本地玩家',100,NULL)")
  await executePokerFunding(db,'offline','fund',{action:'deposit',amount:100})
  const opened=await executePokerFunding(db,'offline','open',{action:'offline-open'},'visit')
  assert.equal(opened.balance,100)
  const local:PokerOfflineSession={visitId:'visit',balance:100,state:fixture(),handCounts:{},wonCoins:0}
  const played=playPokerOffline(local,{action:'draw',changing:Array(5).fill(false)},'win')
  assert.equal(played.session.balance,2600)
  validatePokerOfflineSnapshot(played.session)
  assert.deepEqual((await readPokerRankings(db)).coins,[])
  assert.equal((await db.query('SELECT credit_coins FROM poker_king_sessions')).rows[0].credit_coins,100)
  const action={action:'exit' as const,browserCapacity:999999,offline:played.session}
  const settled=await executePokerFunding(db,'offline','exit',action,'visit')
  const replay=await executePokerFunding(db,'offline','exit',action,'visit')
  assert.equal(settled.browserReturned,2600);assert.equal(replay.browserReturned,2600)
  const ranks=await readPokerRankings(db)
  assert.equal(ranks.coins[0].coins,2500);assert.equal(ranks.champions[0].count,1)
  assert.equal((await db.query('SELECT coin_balance FROM members')).rows[0].coin_balance,0)
  assert.equal((await executePokerFunding(db,'offline','second-exit',action,'visit')).browserReturned,0)
})

test('offline top-up checkpoints progress and new awards do not recount earlier hands',async()=>{
  const db=store();await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('offline','玩家',100,NULL)")
  const opened=await executePokerFunding(db,'offline','open',{action:'offline-open'},'visit')
  const snapshot:PokerOfflineSession={visitId:'visit',balance:15,state:null,handCounts:{'两对':2},wonCoins:20,netCoins:20}
  const topup=await executePokerFunding(db,'offline','topup',{action:'load',amount:10,browserAmount:0,offline:snapshot},'visit')
  assert.equal(topup.balance,25)
  assert.equal(opened.offlineState,null)
  await executePokerFunding(db,'offline','exit',{action:'exit',offline:{...snapshot,balance:25,handCounts:{'两对':1},wonCoins:10,netCoins:10}},'visit')
  assert.equal((await readPokerRankings(db)).champions[0].count,3)
  assert.equal((await readPokerRankings(db)).coins[0].coins,30)
})

test('only profitable visits add to lifetime and weekly rankings',async()=>{
  const db=store(); await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('net','净赢玩家',100,NULL)")
  await executePokerFunding(db,'net','open1',{action:'offline-open'},'visit1')
  await executePokerFunding(db,'net','exit1',{action:'exit',offline:{balance:10,state:null,handCounts:{},wonCoins:30,netCoins:30}},'visit1')
  await executePokerFunding(db,'net','open2',{action:'offline-open'},'visit2')
  await executePokerFunding(db,'net','exit2',{action:'exit',offline:{balance:10,state:null,handCounts:{},wonCoins:0,netCoins:-10}},'visit2')
  await executePokerFunding(db,'net','repeat',{action:'exit',offline:{balance:10,state:null,handCounts:{},wonCoins:0,netCoins:-10}},'visit2')
  assert.equal((await readPokerRankings(db)).coins[0].coins,30)
  assert.equal((await readPokerRankings(db)).weeklyCoins[0].coins,30)
})

test('weekly net champion can claim 1000 coins once after the Beijing Monday boundary',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('a','甲',100,NULL),('b','乙',200,NULL)")
  await db.query('INSERT INTO poker_king_weekly_net_v2(period_key,member_id,net_coins) VALUES ($1,$2,$3)',['2026-10-19','a',30])
  await db.query('INSERT INTO poker_king_weekly_net_v2(period_key,member_id,net_coins) VALUES ($1,$2,$3)',['2026-10-19','b',20])
  assert.equal(pokerWeekKey(new Date('2026-10-25T15:59:59Z')),'2026-10-19')
  assert.equal(pokerWeekKey(new Date('2026-10-25T16:00:00Z')),'2026-10-26')
  await settlePokerWeeklyRewards(db,new Date('2026-10-25T15:59:59Z'))
  assert.equal((await db.query("SELECT coin_balance FROM members WHERE id='a'")).rows[0].coin_balance,100)
  await Promise.all([settlePokerWeeklyRewards(db,new Date('2026-10-25T16:00:00Z')),settlePokerWeeklyRewards(db,new Date('2026-10-25T16:00:00Z'))])
  assert.equal((await db.query("SELECT coin_balance FROM members WHERE id='a'")).rows[0].coin_balance,100)
  assert.deepEqual(await readPokerWeeklyAwards(db,'a'),[{periodKey:'2026-10-19',coins:1000}])
  assert.deepEqual(await readPokerWeeklyAwards(db,'b'),[])
  assert.equal(await claimPokerWeeklyReward(db,'b','2026-10-19'),0)
  const claims=await Promise.all([claimPokerWeeklyReward(db,'a','2026-10-19'),claimPokerWeeklyReward(db,'a','2026-10-19')])
  assert.deepEqual(claims.sort((a,b)=>a-b),[0,1000])
  assert.deepEqual(await readPokerWeeklyAwards(db,'a'),[])
  assert.equal((await db.query("SELECT coin_balance FROM members WHERE id='a'")).rows[0].coin_balance,1100)
  assert.equal((await db.query('SELECT * FROM poker_king_weekly_awards_v2')).rows.length,1)
  assert.equal((await db.query('SELECT * FROM member_coin_transactions')).rows.length,1)
})

test('offline ownership prevents another visit from spending or settling reserved CREDIT',async()=>{
  const db=store();await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('offline','玩家',100,NULL)")
  await executePokerFunding(db,'offline','open',{action:'offline-open'},'visit')
  await assert.rejects(executePokerFunding(db,'offline','other',{action:'offline-open'},'other'),/另一处/)
  await assert.rejects(executePokerCoin(db,'offline','deal',null,{action:'deal',bet:1}),/本地游玩/)
  const snapshot={balance:10,state:null,handCounts:{},wonCoins:0}
  await assert.rejects(executePokerFunding(db,'offline','wrong',{action:'exit',offline:snapshot},'other'),/不匹配/)
  await assert.rejects(executePokerFunding(db,'offline','invalid',{action:'exit',offline:{...snapshot,balance:-1}},'visit'),/格式无效/)
  assert.equal((await db.query('SELECT offline_visit_id FROM poker_king_sessions')).rows[0].offline_visit_id,'visit')
  await executePokerFunding(db,'offline','exit',{action:'exit',offline:snapshot},'visit')
  await executePokerFunding(db,'offline','next',{action:'offline-open'},'next')
})

function fixture(): PokerCoinState {
  return { id: 'round', bet: 10, hand: [10,11,12,13,14].map(rank => ({rank,suit:0})), deck: [{rank:2,suit:1}], phase:'hold', pool:0, result:'', handWon:false, extra:null, history:[] }
}
function store() {
  const db=new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,display_name TEXT,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0);
    CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`)
  POKER_COIN_SCHEMA.forEach(sql=>db.exec(sql))
  const sql:PokerSql={query:async(query,values=[])=>{const statement=db.prepare(query.replace(/ FOR UPDATE\b/g,''));const args=Object.fromEntries(values.map((value,i)=>[String(i+1),value]));return{rows:statement.columns().length?statement.all(args as any):(statement.run(args as any),[])}}}
  let queue:Promise<unknown>=Promise.resolve()
  const repository:PokerStore={...sql,transaction(run){const result=queue.then(async()=>{db.exec('BEGIN');try{const value=await run(sql);db.exec('COMMIT');return value}catch(error){db.exec('ROLLBACK');throw error}});queue=result.catch(()=>{});return result}}
  return repository
}

test('coin bets enforce 1–100, debit before rewards and never reveal the remaining deck',()=>{
  for(const bet of [0,101,-1,1.5,NaN])assert.throws(()=>pokerCoinAction(null,{action:'deal',bet},'deal'))
  const deal=pokerCoinAction(null,{action:'deal',bet:100},'deal',()=>.5)
  assert.equal(deal.cost,100);assert.equal(deal.payout,0);assert.equal(deal.handHit,null)
  assert.throws(()=>pokerCoinPayment(99,deal),/游戏币不足/)
  assert.throws(()=>pokerCoinAction(deal.state,{action:'deal',bet:1},'second'),/完成/)
  const draw=pokerCoinAction(fixture(),{action:'draw',changing:Array(5).fill(false)},'draw')
  assert.equal(draw.cost,0);assert.equal(draw.payout,2500);assert.equal(draw.handHit,'皇家同花顺')
  assert.equal(pokerCoinPayment(99990,draw).credited,9)
  assert.throws(()=>pokerCoinAction(draw.state,{action:'draw',changing:Array(5).fill(false)},'again'),/已开奖/)
})

test('lucky uses the same stake once; guesses do not count as new poker hands or count refunded stakes as winnings',()=>{
  const state=fixture();state.phase='done';state.hand=[{rank:11,suit:0},{rank:4,suit:1},{rank:6,suit:2},{rank:8,suit:3},{rank:10,suit:0}];state.deck=[{rank:11,suit:2}]
  const lucky=pokerCoinAction(state,{action:'lucky'},'lucky')
  assert.equal(lucky.cost,10);assert.equal(lucky.payout,10);assert.equal(lucky.handHit,'J 以上一对')
  assert.throws(()=>pokerCoinAction(lucky.state,{action:'lucky'},'twice'))
  const selection={color:null,suit:null,size:{choice:'small' as const,stake:2}}
  const guess=pokerCoinAction(lucky.state,{action:'guess',selection},'guess',()=>5.5/54)
  assert.equal(guess.cost,2);assert.equal(guess.payout,2);assert.equal(guess.coinWin,0);assert.equal(guess.handHit,null)
  assert.equal(guess.state.pool,10);assert.equal(guess.state.history.length,1)
})

test('transactions replay fixed receipts once, reject stale rounds and roll back insufficient funds',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('a','甲',100,NULL)")
  await executePokerFunding(db,'a','fund',{action:'deposit',amount:100})
  const deal=await executePokerCoin(db,'a','deal',null,{action:'deal',bet:10},()=>.5)
  assert.equal(deal.balance,90);assert.ok(!('deck' in deal.state))
  const again=await executePokerCoin(db,'a','deal',null,{action:'deal',bet:10},()=>.1)
  assert.deepEqual(again.state,deal.state);assert.equal(again.balance,90)
  await assert.rejects(()=>executePokerCoin(db,'a','deal',null,{action:'deal',bet:1}),/另一项/)
  await assert.rejects(()=>executePokerCoin(db,'a','stale','wrong',{action:'draw',changing:Array(5).fill(true)}),/切换/)
  await db.query('UPDATE poker_king_sessions SET credit_coins = 5 WHERE member_id = $1',['a'])
  const state=fixture();state.phase='done';state.handWon=false;state.pool=0
  await db.query('UPDATE poker_king_sessions SET state_json = $1 WHERE member_id = $2',[JSON.stringify(state),'a'])
  await assert.rejects(()=>executePokerCoin(db,'a','poor','round',{action:'lucky'}),/游戏币不足/)
  const saved=(await db.query('SELECT state_json FROM poker_king_sessions')).rows[0]
  assert.equal(JSON.parse(saved.state_json).extra,null)
})

test('each hand has one cumulative champion; new net rankings show ten players and ignore legacy winnings',async()=>{
  const db=store()
  for(let i=0;i<11;i++){
    await db.query('INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ($1,$2,100,NULL)',[String(i),'玩家'+i])
    await db.query('INSERT INTO poker_king_hand_counts VALUES ($1,$2,$3,$4)',[String(i),'两对',i+1,'2026-10-27'])
    await db.query('INSERT INTO poker_king_coin_totals VALUES ($1,$2,$3)',[String(i),(i+1)*100,'2026-10-27'])
    await db.query('INSERT INTO poker_king_visit_totals_v2 VALUES ($1,$2,$3)',[String(i),(i+1)*100,'2026-10-27'])
  }
  const state=fixture()
  await db.query('INSERT INTO poker_king_sessions(member_id,state_json,credit_coins,credit_enabled) VALUES ($1,$2,100,1)',['0',JSON.stringify(state)])
  const input={action:'draw' as const,changing:Array(5).fill(false)}
  const results=await Promise.all([executePokerCoin(db,'0','winner','round',input),executePokerCoin(db,'0','winner','round',input)])
  assert.equal(results[0].balance,2600);assert.equal(results[1].balance,2600)
  const rankings=await readPokerRankings(db)
  assert.equal(rankings.champions.find(r=>r.hand==='皇家同花顺')?.count,1)
  assert.equal(rankings.champions.find(r=>r.hand==='两对')?.displayName,'玩家10')
  assert.equal(rankings.coins.length,10);assert.equal(rankings.coins[0].displayName,'玩家10');assert.equal(rankings.coins[0].coins,1100)
})

test('deposit and cashout move coins once; ordinary rounds never read or update the account wallet',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('fund','玩家',500,NULL)")
  const added=await executePokerFunding(db,'fund','deposit',{action:'deposit',amount:100})
  assert.equal(added.balance,100);assert.equal(added.accountBalance,400)
  const replay=await executePokerFunding(db,'fund','deposit',{action:'deposit',amount:100})
  assert.equal(replay.balance,100);assert.equal(replay.accountBalance,400)
  const queries:string[]=[]
  const tracked:PokerStore={...db,transaction:run=>db.transaction(tx=>run({query:(sql,args)=>{queries.push(sql);return tx.query(sql,args)}}))}
  const deal=await executePokerCoin(tracked,'fund','bet',null,{action:'deal',bet:10},()=>.5)
  await executePokerCoin(tracked,'fund','draw','bet',{action:'draw',changing:Array(5).fill(false)})
  assert.equal(deal.balance,90)
  assert.ok(queries.every(sql=>!sql.includes('FROM members')&&!sql.includes('UPDATE members')&&!sql.includes('member_coin_transactions')))
  assert.equal((await db.query('SELECT coin_balance FROM members')).rows[0].coin_balance,400)
  const credit=(await db.query('SELECT credit_coins FROM poker_king_sessions')).rows[0].credit_coins
  const cashouts=await Promise.all([executePokerFunding(db,'fund','cashout',{action:'cashout'}),executePokerFunding(db,'fund','cashout',{action:'cashout'})])
  assert.equal(cashouts[0].credited,credit);assert.equal(cashouts[1].balance,0)
  assert.equal((await db.query('SELECT coin_balance FROM members')).rows[0].coin_balance,400+credit)
  assert.equal((await db.query('SELECT * FROM member_coin_transactions')).rows.length,2)
})

test('funding rejects overspend and invalid amounts, protects pending hands, and preserves credits above the wallet capacity',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('cap','玩家',100,NULL)")
  for(const amount of [0,-1,1.5,101,NaN])await assert.rejects(()=>executePokerFunding(db,'cap','bad'+String(amount),{action:'deposit',amount}))
  await executePokerFunding(db,'cap','fund',{action:'deposit',amount:50})
  await executePokerCoin(db,'cap','bet',null,{action:'deal',bet:10},()=>.5)
  await assert.rejects(()=>executePokerFunding(db,'cap','early',{action:'cashout'}),/换牌/)
  await executePokerCoin(db,'cap','draw','bet',{action:'draw',changing:Array(5).fill(false)})
  await db.query('UPDATE members SET coin_balance = 999990')
  const before=Number((await db.query('SELECT credit_coins FROM poker_king_sessions')).rows[0].credit_coins)
  const paid=await executePokerFunding(db,'cap','cashout',{action:'cashout'})
  assert.equal(paid.credited,9);assert.equal(paid.balance,before-9);assert.equal(paid.accountBalance,999999)
})

test('switching a legacy in-progress round refunds its original account stake exactly once',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('old','玩家',90,NULL)")
  await db.query('INSERT INTO poker_king_sessions(member_id,state_json) VALUES ($1,$2)',['old',JSON.stringify(fixture())])
  const funded=await executePokerFunding(db,'old','fund',{action:'deposit',amount:50})
  assert.equal(funded.accountBalance,50);assert.equal(funded.balance,50);assert.equal(funded.state,null)
  await executePokerFunding(db,'old','fund',{action:'deposit',amount:50})
  assert.equal((await db.query("SELECT * FROM member_coin_transactions WHERE reason='poker_king_credit_upgrade'")).rows.length,1)
  const fundedAgain=await executePokerFunding(db,'old','second',{action:'deposit',amount:10})
  assert.equal(fundedAgain.accountBalance,40);assert.equal(fundedAgain.balance,60)
})

test('WIN and visit net use actually credited prizes at the CREDIT limit',async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('limit','玩家',0,NULL)")
  await db.query('INSERT INTO poker_king_sessions(member_id,state_json,credit_coins,credit_enabled) VALUES ($1,$2,99990,1)',['limit',JSON.stringify(fixture())])
  const draw=await executePokerCoin(db,'limit','draw','round',{action:'draw',changing:Array(5).fill(false)})
  assert.equal(draw.credited,9);assert.equal(draw.state.pool,9)
  assert.equal((await db.query('SELECT visit_net_coins FROM poker_king_sessions')).rows[0].visit_net_coins,9)
  const state=fixture();state.phase='done';state.pool=100;state.handWon=true
  await db.query('UPDATE poker_king_sessions SET state_json=$1,credit_coins=99990 WHERE member_id=$2',[JSON.stringify(state),'limit'])
  const guess=await executePokerCoin(db,'limit','guess','round',{action:'guess',selection:{color:{choice:'red',stake:10},suit:null}},()=>52.5/54)
  assert.equal(guess.credited,19);assert.equal(guess.state.pool,109)
  assert.equal((await db.query('SELECT visit_net_coins FROM poker_king_sessions')).rows[0].visit_net_coins,18)
})

test('manual deposits use only browser coins',()=>{
  assert.throws(()=>pokerCreditLoadPlan(100,60,4000),/浏览币不足/)
  assert.deepEqual(pokerCreditLoadPlan(100,200,0),{amount:100,browserAmount:100,memberAmount:0})
  assert.throws(()=>pokerCreditLoadPlan(100,60,39),/不足/)
  assert.deepEqual(pokerCreditLoadPlan(37,60,0),{amount:37,browserAmount:37,memberAmount:0})
  const first=pokerBrowserReturnPlan({a:100,b:50,done:0},120)
  assert.equal(first.amount,120);assert.deepEqual(first.pending,{a:0,b:30,done:0})
  assert.equal(pokerBrowserReturnPlan(first.pending,100).amount,30)
})

test('mixed CREDIT returns to the browser bag, not the member wallet, without duplicate settlement',async()=>{
  const db=store();await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('mixed','玩家',500,NULL)")
  const loaded=await executePokerFunding(db,'mixed','load',{action:'load',amount:100,browserAmount:60},'visit')
  assert.equal(loaded.balance,100);assert.equal(loaded.accountBalance,460)
  const exits=await Promise.all([executePokerFunding(db,'mixed','exit',{action:'exit',browserCapacity:999999},'visit'),executePokerFunding(db,'mixed','exit',{action:'exit',browserCapacity:999999},'visit')])
  assert.equal(exits[0].browserReturned,100);assert.equal(exits[1].balance,0)
  assert.equal((await db.query('SELECT coin_balance FROM members')).rows[0].coin_balance,460)
  assert.equal((await db.query('SELECT * FROM member_coin_transactions')).rows.length,1)
  await assert.rejects(()=>executePokerFunding(db,'mixed','late-load',{action:'load',amount:100,browserAmount:100},'visit'),/已退出/)
  await executePokerFunding(db,'mixed','new-load',{action:'load',amount:100,browserAmount:100},'new-visit')
  const late=await executePokerFunding(db,'mixed','another-exit',{action:'exit'},'visit')
  assert.equal(late.browserReturned,0);assert.equal(late.balance,100)
  await assert.rejects(()=>executePokerCoin(db,'mixed','late-game',null,{action:'deal',bet:10},()=>.5,'visit'),/已退出/)
})

test('exit closes an unfinished deal and preserves any refund above browser capacity',async()=>{
  const db=store();await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('exit','玩家',0,NULL)")
  await executePokerFunding(db,'exit','load',{action:'load',amount:100,browserAmount:100},'visit')
  await executePokerCoin(db,'exit','deal',null,{action:'deal',bet:10},()=>.5,'visit')
  const exited=await executePokerFunding(db,'exit','exit',{action:'exit',browserCapacity:20},'visit')
  assert.equal(exited.browserReturned,20);assert.equal(exited.balance,70);assert.equal(exited.state,null)
  assert.equal(exited.accountBalance,0)
  for(const browserAmount of [-1,101,.5])await assert.rejects(()=>executePokerFunding(db,'exit','bad'+browserAmount,{action:'load',amount:100,browserAmount},'new'))
})

test('local browser-funded settlement counts hits and profit only once per visit without wallet writes', async()=>{
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('player','玩家',100,NULL)")
  const report={balance:120,funded:100,netCoins:20,wonCoins:30,handCounts:{'两对':2}}
  const submit=()=>recordLocalPokerResult(db,'player','visit-1',report)
  assert.deepEqual(await Promise.all([submit(),submit()]),[true,true])
  assert.equal(await recordLocalPokerResult(db,'player','visit-2',{...report,balance:90,netCoins:-10}),true)
  assert.equal(await recordLocalPokerResult(db,'player','bad',{...report,netCoins:200}),false)
  assert.equal(await recordLocalPokerResult(db,'player','unknown',{...report,handCounts:{unknown:10}}),false)
  const ranks=await readPokerRankings(db)
  assert.equal(ranks.champions[0].count,4)
  assert.equal(ranks.coins[0].coins,20)
  assert.equal(ranks.weeklyCoins[0].coins,20)
  assert.equal((await db.query('SELECT coin_balance FROM members')).rows[0].coin_balance,100)
  assert.equal((await db.query('SELECT * FROM member_coin_transactions')).rows.length,0)
})

test('browser-only poker wins survive a failed upload and retry under the original account',async t=>{
  const {queuePokerResult,flushPokerResults}=await import('./poker-results.ts')
  const {newLocalPokerSession}=await import('./poker-local-wallet.ts')
  const data=new Map<string,string>()
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    get length(){return data.size},key:(i:number)=>[...data.keys()][i],
    getItem:(k:string)=>data.get(k),setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k)
  }})
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage')})
  const db=store()
  await db.query("INSERT INTO members(id,display_name,coin_balance,updated_at) VALUES ('player','玩家',100,NULL)")
  let attempts=0
  t.mock.method(globalThis,'fetch',async (_url:string,init:RequestInit)=>{
    const row=JSON.parse(String(init.body))
    const recorded=await recordLocalPokerResult(db,row.expectedMember,row.visitId,row.result)
    if(++attempts===1)throw Error('lost acknowledgement')
    return Response.json({recorded})
  })
  const session=newLocalPokerSession(100,crypto.randomUUID())
  queuePokerResult('player',session)
  assert.equal(data.size,0)
  queuePokerResult('player',{...session,played:true,browserFunded:30,balance:45,handCounts:{'两对':1},wonCoins:20,netCoins:15})
  await flushPokerResults('player',true)
  assert.equal(data.size,1)
  await flushPokerResults('other')
  assert.equal(attempts,1)
  await flushPokerResults('player')
  assert.equal(data.size,0)
  const rankings=await readPokerRankings(db)
  assert.equal(rankings.weeklyCoins[0].coins,15)
  assert.equal(rankings.champions[0].count,1)
})
