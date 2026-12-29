import { strict as assert } from 'node:assert'
import { DatabaseSync } from 'node:sqlite'
import type { SQLInputValue } from 'node:sqlite'
import { test } from 'node:test'
import { JACKPOT_SCHEMA, finishJackpotCompare, finishJackpotRound, prepareJackpotCompare, prepareJackpotRound, readJackpot, readJackpotStatus, updateJackpotPresence, settleOfflineJackpot } from './coin-jackpot.server.ts'
import { chooseJackpotRound, compareLossContribution, nextJackpotDisplay, coinEntertainmentChoices } from './coin-jackpot-rules.ts'
import type { DatabaseLike, DatabaseResult, DatabaseStatement } from './postgres-d1.server.ts'
import type { OfflineJackpotEvent } from './coin-jackpot-rules.ts'
import { COIN_TRACK_OPTIONS, COIN_TRACK_MULTIPLIERS, COIN_COMPARE_WIN_CHANCE } from './coin-jackpot-rules.ts'
import { BONUS_CELLS } from './coin-bonus.ts'

test('shared online count deduplicates tabs, expires disconnected players and leaves only the specified tab',async()=>{
 const f=fixture()
 try{
  await updateJackpotPresence(f.db,'tab-a','member:a',100000)
  await updateJackpotPresence(f.db,'tab-a2','member:a',100000)
  await updateJackpotPresence(f.db,'tab-b','member:b',100000)
  await updateJackpotPresence(f.db,'tab-g','guest:g',100000)
  assert.equal((await readJackpotStatus(f.db,100000)).online,3)
  await updateJackpotPresence(f.db,'tab-a','member:a',100000,true)
  assert.equal((await readJackpotStatus(f.db,100000)).online,3)
  await updateJackpotPresence(f.db,'tab-a2','member:a',100000,true)
  assert.equal((await readJackpotStatus(f.db,100000)).online,2)
  assert.equal((await readJackpotStatus(f.db,3760001)).online,0)
  await updateJackpotPresence(f.db,'tab-g','member:a',3800000)
  await updateJackpotPresence(f.db,'tab-g','guest:g',3800001,true)
  assert.equal((await readJackpotStatus(f.db,3800001)).online,1)
 }finally{f.sqlite.close()}
})

test('players share contributions and all readers see the same winner and reset pool',async()=>{
 const f=fixture(99)
 try{
  await f.start('contribution','a',0,0,10000)
  await finishJackpotRound(f.db,'contribution','member:a',0,16000)
  await f.start('winner','b',9,5,16000)
  await finishJackpotRound(f.db,'winner','member:b',5,22000)
  const first=await readJackpotStatus(f.db,22000)
  assert.equal(first.amount,0)
  assert.deepEqual(first.lastWinner,{id:'winner',name:'b',coins:101})
  assert.deepEqual(await readJackpotStatus(f.db,22000),first)
  await finishJackpotRound(f.db,'winner','member:b',5,24000)
  assert.deepEqual((await readJackpotStatus(f.db,24000)).lastWinner,first.lastWinner)
 }finally{f.sqlite.close()}
})

test('normal spins, bomb deductions and bonus plans agree on the panel symbols',()=>{
 assert.deepEqual(COIN_TRACK_OPTIONS,BONUS_CELLS.map(([option])=>option<0?null:option))
 for(let cell=0;cell<24;cell++)if(COIN_TRACK_OPTIONS[cell]!==null)assert.equal(COIN_TRACK_MULTIPLIERS[cell],BONUS_CELLS[cell][1])
})

test('balanced slots retain every jackpot and equal chances for the four special cells',()=>{
 for(const bets of [Array(8).fill(1),Array(8).fill(9),[0,0,0,0,0,0,0,1]]){
  const choices=coinEntertainmentChoices(bets),weights=new Map(choices.map(item=>[item.cell,item.weight]))
  assert.equal(choices.length,24)
  assert.ok(choices.every(item=>Number.isFinite(item.weight)&&item.weight>0))
  for(const cell of [4,9,21])assert.equal(weights.get(cell),weights.get(2))
  const total=choices.reduce((sum,item)=>sum+item.weight,0)
  for(const cell of [2,4,9,21])assert.ok(Math.abs(weights.get(cell)!/total-.055)<1e-12)
  assert.deepEqual(coinEntertainmentChoices(bets,0),coinEntertainmentChoices(bets,99999))
  assert.ok(weights.get(3)!>0)
 }
})

test('compare is even money and free mode symbols ignore bets and credit',()=>{
 assert.equal(COIN_COMPARE_WIN_CHANCE,.5)
 for(const mode of ['gold','ghost'])for(let i=0;i<100;i++){
  const random=()=> (i+.5)/100
  assert.equal(chooseJackpotRound(Array(8).fill(1),mode,0,random,1).target,chooseJackpotRound([9,0,0,0,0,0,0,0],mode,0,random,9999).target)
 }
})

test('offline events settle in play order and a batch retry never pays or oontributes twice',async()=>{
  const f=fixture(99)
  const event=(changes:Partial<OfflineJackpotEvent>):OfflineJackpotEvent=>({roundId:crypto.randomUUID(),kind:'spin',target:0,penaltyTarget:0,penalty:0,deducted:0,stake:0,...changes})
  const events=[event({}),event({target:9,penalty:5,deducted:5}),event({kind:'compare',stake:10})]
  try {
    const first=await settleOfflineJackpot(f.db,events,'member:a',{id:'a',displayName:'A'},10000)
    assert.equal(first.coins,101);assert.equal(first.amount,5)
    assert.equal(first.acknowledged.length,3)
    assert.deepEqual(first.awards,[{roundId:events[1].roundId,coins:101}])
    await settleOfflineJackpot(f.db,events,'member:a',{id:'a',displayName:'A'},30000)
    assert.equal((await readJackpot(f.db)).amount,5)
    assert.equal(f.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()?.coin_balance,111)
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()?.n,1)
  } finally { f.sqlite.close() }
})

test('immediate bomb claims followed by exit replay pay one prize and reset the pool',async()=>{
  const f=fixture(100)
  const event:OfflineJackpotEvent={roundId:crypto.randomUUID(),kind:'spin',target:9,penaltyTarget:0,penalty:5,deducted:5,stake:0}
  try{
    const immediate=await settleOfflineJackpot(f.db,[event],'member:a',{id:'a',displayName:'A'},10000)
    assert.equal(immediate.coins,101);assert.equal(immediate.amount,0)
    for(let retry=0;retry<5;retry++)await settleOfflineJackpot(f.db,[event],'member:a',{id:'a',displayName:'A'},30000+retry)
    assert.equal(f.sqlite.prepare("SELECT coin_balance FROM members WHERE id='a'").get()?.coin_balance,111)
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()?.n,1)
    assert.equal((await readJackpot(f.db)).amount,0)
  }finally{f.sqlite.close()}
})

test('offline guests win once while unbet or undeducted bombs never win',async()=>{
  const f=fixture(100)
  const event:OfflineJackpotEvent={roundId:crypto.randomUUID(),kind:'spin',target:9,penaltyTarget:0,penalty:5,deducted:5,stake:0}
  try {
    assert.equal((await settleOfflineJackpot(f.db,[event],'guest:g',null,10000)).coins,101)
    assert.equal((await readJackpot(f.db)).amount,0)
    assert.equal((await settleOfflineJackpot(f.db,[{...event,roundId:crypto.randomUUID(),deducted:0}],'member:a',{id:'a',displayName:'A'},11000)).coins,0)
    assert.equal((await readJackpot(f.db)).amount,1)
    await assert.rejects(settleOfflineJackpot(f.db,[{...event,stake:-1}],'member:a',{id:'a',displayName:'A'},12000),/无效/)
    assert.equal((await readJackpot(f.db)).amount,1)
  } finally { f.sqlite.close() }
})

function fixture(amount = 0) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY, coin_balance INTEGER NOT NULL, updated_at TEXT,is_vip INTEGER DEFAULT 0);
    CREATE TABLE member_coin_transactions(member_id TEXT, amount INTEGER, balance_after INTEGER, reason TEXT, idempotency_key TEXT, UNIQUE(member_id, idempotency_key));
    INSERT INTO members(id,coin_balance,updated_at) VALUES ('a', 10, NULL), ('b', 20, NULL);`)
  for (const sql of JACKPOT_SCHEMA) sqlite.exec(sql)
  sqlite.prepare('UPDATE coin_challenge_jackpot SET amount = ?').run(amount)
  const queries: string[] = []
  type Statement = DatabaseStatement & { execute: () => DatabaseResult }
  function statement(sql: string, values: SQLInputValue[] = []): Statement {
    const query = () => { queries.push(sql); return sqlite.prepare(sql) }
    const execute = (): DatabaseResult => {
      if (/\bRETURNING\b/i.test(sql)) {
        const results = query().all(...values)
        return { success: true, meta: { changes: results.length }, results }
      }
      return { success: true, meta: { changes: Number(query().run(...values).changes) } }
    }
    return {
      bind: (...args) => statement(sql, args as SQLInputValue[]), execute,
      async first<T>() { return (query().get(...values) as T | undefined) ?? null },
      async all<T>() { return { results: query().all(...values) as T[] } },
      async run() { return execute() },
    }
  }
  const db: DatabaseLike = {
    prepare: statement,
    async batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const result = statements.map(item => (item as Statement).execute())
        sqlite.exec('COMMIT')
        return result
      } catch (error) { sqlite.exec('ROLLBACK'); throw error }
    },
  }
  const start = (roundId: string, memberId: string | null = 'a', target = 9, penalty = 5, now = 10000) => {
    const participant = memberId ? `member:${memberId}` : 'guest:g'
    return prepareJackpotRound(db, { roundId, participant, memberId, displayName: memberId ?? '游客', target, penaltyTarget: 0, penalty, now })
  }
  return { sqlite, db, start, queries }
}

test('100 coins do not win; the next completed bomb-deduction round awards all 101 coins once', async () => {
  const f = fixture(99)
  try {
    await f.start('round-1')
    assert.equal((await finishJackpotRound(f.db, 'round-1', 'member:a', 5, 16000))?.coins, 0)
    assert.equal((await readJackpot(f.db)).amount, 100)
    await f.start('round-2', 'a', 9, 5, 16000)
    assert.deepEqual(await finishJackpotRound(f.db, 'round-2', 'member:a', 5, 22000), { coins: 101, amount: 0, replayed: false })
    assert.equal((await finishJackpotRound(f.db, 'round-2', 'member:a', 5, 23000))?.replayed, true)
    assert.equal(f.sqlite.prepare('SELECT coin_balance FROM members WHERE id = ?').get('a')?.coin_balance, 111)
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()?.n, 1)
    assert.equal((await readJackpot(f.db)).amount, 0)
  } finally { f.sqlite.close() }
})

test('guest awards clear the shared pool without crediting a member; invalid bombs do not win', async () => {
  const f = fixture(100)
  try {
    await f.start('guest', null)
    assert.equal((await finishJackpotRound(f.db, 'guest', 'guest:g', 5, 16000))?.coins, 101)
    assert.equal((await readJackpot(f.db)).amount,0)
    assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()?.n,0)
    await f.start('no-deduction', 'a')
    assert.equal((await finishJackpotRound(f.db, 'no-deduction', 'member:a', 0, 16000))?.coins, 0)
    await f.start('not-bomb', 'b', 0)
    assert.equal((await finishJackpotRound(f.db, 'not-bomb', 'member:b', 5, 16000))?.coins, 0)
    assert.equal((await readJackpot(f.db)).amount, 2)
  } finally { f.sqlite.close() }
})

test('early, foreign and replayed round receipts do not add extra contributions', async () => {
  const f = fixture()
  try {
    await f.start('round')
    assert.equal(await finishJackpotRound(f.db, 'round', 'member:a', 0, 11000), null)
    assert.equal(await finishJackpotRound(f.db, 'round', 'member:b', 0, 16000), null)
    await Promise.all([finishJackpotRound(f.db, 'round', 'member:a', 0, 16000), finishJackpotRound(f.db, 'round', 'member:a', 0, 16000)])
    assert.equal((await readJackpot(f.db)).amount, 1)
  } finally { f.sqlite.close() }
})

test('competing bomb rounds pay one winner and leave the next round contribution in the new pool', async () => {
  const f = fixture(100)
  try {
    await f.start('a', 'a'); await f.start('b', 'b')
    const awards = await Promise.all([finishJackpotRound(f.db, 'a', 'member:a', 5, 16000), finishJackpotRound(f.db, 'b', 'member:b', 5, 16000)])
    assert.equal(awards.reduce((sum, value) => sum + (value?.coins ?? 0), 0), 101)
    assert.equal((await readJackpot(f.db)).amount, 1)
  } finally { f.sqlite.close() }
})

test('aocount balance caps retain the unpaid remainder in the pool', async () => {
  const f = fixture(100)
  try {
    f.sqlite.prepare('UPDATE members SET coin_balance = 999998 WHERE id = ?').run('a')
    await f.start('round')
    assert.deepEqual(await finishJackpotRound(f.db, 'round', 'member:a', 5, 16000), { coins: 1, amount: 100, replayed: false })
  } finally { f.sqlite.close() }
})

test('a ledger failure rolls back the contribution, award and aocount credit together', async () => {
  const f = fixture(100)
  try {
    await f.start('round')
    f.sqlite.exec(`CREATE TRIGGER fail_credit BEFORE INSERT ON member_coin_transactions BEGIN SELECT RAISE(ABORT, 'ledger unavailable'); END;`)
    await assert.rejects(finishJackpotRound(f.db, 'round', 'member:a', 5, 16000))
    assert.equal((await readJackpot(f.db)).amount, 100)
    assert.equal(f.sqlite.prepare('SELECT coin_balance FROM members WHERE id = ?').get('a')?.coin_balance, 10)
    f.sqlite.exec('DROP TRIGGER fail_credit')
    assert.equal((await finishJackpotRound(f.db, 'round', 'member:a', 5, 17000))?.coins, 101)
  } finally { f.sqlite.close() }
})

test('round preparation is idempotent and rate limited per participant', async () => {
  const f = fixture()
  try {
    assert.equal((await f.start('one'))?.target, 9)
    assert.equal((await f.start('one', 'a', 0))?.target, 9)
    assert.equal(await f.start('two'), null)
    assert.ok(await f.start('other-player', 'b'))
    assert.ok(await f.start('later', 'a', 9, 5, 16000))
  } finally { f.sqlite.close() }
})

test('server spin plans keep valid track positions and special-mode exits never charge a bomb penalty', () => {
  for (let i = 0; i < 200; i++) {
    const plan = chooseJackpotRound([1, 1, 1, 1, 1, 1, 1, 1], 'normal', 0)
    assert.ok(plan.target >= 0 && plan.target < 24)
    assert.ok(plan.penaltyTarget !== 9 && plan.penaltyTarget !== 21)
    assert.equal(plan.penalty > 0, plan.target === 9)
  }
  assert.equal(chooseJackpotRound([1, 1, 1, 1, 1, 1, 1, 1], 'gold', 3).penalty, 0)
})

test('ordinary rounds use four statements total and never query aocount or ledger tables', async () => {
  for (const memberId of ['a', null]) {
    const f = fixture()
    try {
      await f.start('round', memberId, 0)
      assert.equal(f.queries.length, 1)
      await finishJackpotRound(f.db, 'round', memberId ? 'member:a' : 'guest:g', 0, 16000)
      assert.equal(f.queries.length, 4)
      assert.equal(f.queries.some(sql => /\b(?:members|member_coin_transactions)\b/i.test(sql)), false)
      assert.equal(f.queries.filter(sql => /^\s*SELECT\b/i.test(sql)).length, 0)
    } finally { f.sqlite.close() }
  }
})

test('gold and ghost free spins never create a receipt or access the pool database', async () => {
  const f = fixture(10)
  try {
    for (const mode of ['gold', 'ghost'] as const) {
      const result = await prepareJackpotRound(f.db, {
        roundId: mode, participant: 'member:a', memberId: 'a', displayName: 'a',
        target: 9, penaltyTarget: 0, penalty: 0, now: 10000, mode,
      })
      assert.equal(result, null)
    }
    assert.equal(f.queries.length, 0)
    assert.equal((await readJackpot(f.db)).amount, 10)
  } finally { f.sqlite.close() }
})

test('compare losses add half once, never pay a prize, and do not query aocounts', async () => {
  const f = fixture(94)
  try {
    const prepared = await prepareJackpotCompare(f.db, { roundId: 'compare', participant: 'guest:g', stake: 21, playerWins: false, now: 10000 })
    assert.deepEqual(prepared, { roundId: 'compare', playerWins: false })
    assert.equal(f.queries.length, 1)
    assert.equal(await finishJackpotCompare(f.db, 'compare', 'guest:foreign', 13000), null)
    assert.equal(await finishJackpotCompare(f.db, 'compare', 'guest:g', 11000), null)
    const settled = await finishJackpotCompare(f.db, 'compare', 'guest:g', 13000)
    assert.deepEqual(settled, { coins: 0, contribution: 10, amount: 104, replayed: false })
    assert.equal((await finishJackpotCompare(f.db, 'compare', 'guest:g', 14000))?.replayed, true)
    assert.equal((await readJackpot(f.db)).amount, 104)
    assert.equal(f.queries.some(sql => /\b(?:members|member_coin_transactions)\b/i.test(sql)), false)
    assert.equal(nextJackpotDisplay(20, 40, false, 0, 10), 30)
  } finally { f.sqlite.close() }
})

test('compare wins and a one-coin loss add zero; preparation replay cannot change the result or stake', async () => {
  const f = fixture(20)
  try {
    for (const [id, stake, wins] of [['win', 20, true], ['odd', 1, false]] as const) {
      const participant = `guest:${id}`
      await prepareJackpotCompare(f.db, { roundId: id, participant, stake, playerWins: wins, now: 10000 })
      const replay = await prepareJackpotCompare(f.db, { roundId: id, participant, stake: 9999, playerWins: !wins, now: 10001 })
      assert.equal(replay?.playerWins, wins)
      assert.equal((await finishJackpotCompare(f.db, id, participant, 13000))?.contribution, 0)
    }
    assert.equal((await readJackpot(f.db)).amount, 20)
    assert.equal(compareLossContribution(5), 2)
    assert.equal(await prepareJackpotCompare(f.db, { roundId: 'invalid', participant: 'guest:g', stake: -5, playerWins: false, now: 10000 }), null)
  } finally { f.sqlite.close() }
})

test('low-pool displays count own rounds, then synchronize at 95 and after a prize reset', () => {
  assert.equal(nextJackpotDisplay(null, 20), 20)
  assert.equal(nextJackpotDisplay(20, 80), 21)
  assert.equal(nextJackpotDisplay(21, 94), 22)
  assert.equal(nextJackpotDisplay(22, 95), 95)
  assert.equal(nextJackpotDisplay(95, 103), 103)
  assert.equal(nextJackpotDisplay(103, 2), 2)
  assert.equal(nextJackpotDisplay(22, 0, false, 101), 0)
  assert.equal(nextJackpotDisplay(22, 10, true), 22)
})

test('ten concurrent players add ten coins exactly, even when their completion requests are replayed', async () => {
  const f = fixture(20)
  try {
    const players = Array.from({ length: 10 }, (_, index) => `guest:${index}`)
    for (const participant of players) {
      await prepareJackpotRound(f.db, {
        roundId: participant, participant, memberId: null, displayName: '游客',
        target: 0, penaltyTarget: 0, penalty: 0, now: 10000, mode: 'normal',
      })
    }
    await Promise.all(players.map(participant => finishJackpotRound(f.db, participant, participant, 0, 16000)))
    assert.equal((await readJackpot(f.db)).amount, 30)
    await Promise.all(players.map(participant => finishJackpotRound(f.db, participant, participant, 0, 17000)))
    assert.equal((await readJackpot(f.db)).amount, 30)
  } finally { f.sqlite.close() }
})
