import { createVipExpiryCheck, expireVipTerms, grantFirstVipMonth, nextVipMonth } from './member-vip-term.server.ts'
import { creditVipReward, settleDailyVipRewards } from './member-vip-reward.server.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { depositToMember, MEMBER_DEPOSIT_KEY } from './member-browser-transfer.ts'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { depositBrowserCoins, settleMaturedMemberDeposits } from './member-deposit.server.ts'
import { withdrawMemberCoins } from './member-browser-withdrawal.server.ts'
import { addCoinBalance, browserCoinCapacity, readCoinBalance, setCoinBalance, spendBrowserCoinBalance } from './coin-wallet.ts'
import { getMemberSession, syncMemberCoinBalance, getCurrentMemberSession } from './member-client.ts'

const now = Date.parse('2026-12-29T08:00:00+08:00')
function setup(vip = 1, balance = 0) {
  const sql = new DatabaseSync(':memory:')
  sql.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,is_vip INTEGER,updated_at TEXT);
    CREATE TABLE member_coin_transactions(member_id TEXT, amount INTEGER, balance_after INTEGER, reason TEXT,
      idempotency_key TEXT, UNIQUE(member_id,idempotency_key));
    CREATE TABLE member_daily_transfers(member_id TEXT,transfer_date TEXT,browser_to_member INTEGER,vip_to_member INTEGER,
      updated_at TEXT,PRIMARY KEY(member_id,transfer_date));
    CREATE TABLE member_browser_coin_transfer_cooldowns(member_id TEXT PRIMARY KEY,next_transfer_at_ms INTEGER);`)
  sql.prepare("INSERT INTO members VALUES('a',?,?,NULL)").run(balance,vip)
  const db = previewDatabase(sql)
  const transfer = (amount: number, key: string = crypto.randomUUID()) => depositBrowserCoins(db,'a',amount,key,now)
  return { sql, db, transfer, balance: () => sql.prepare('SELECT coin_balance FROM members').get()!.coin_balance }
}

test('VIP receives repeated immediate transfers up to exactly 9,999,999, withdrawal supports seven digits',async () => {
  const t = setup()
  await t.transfer(4_000_000)
  const { immediate, nextTransferAt } = await t.transfer(5_999_999)
  assert.equal(immediate,true)
  assert.equal(nextTransferAt,0)
  await assert.rejects(t.transfer(1), /9,999,999/)
  assert.equal(t.balance(),9_999_999)
  assert.equal(await settleMaturedMemberDeposits(t.db,'a','2026-12-30'),0)
  assert.equal((await withdrawMemberCoins(t.db,'a',crypto.randomUUID(),9_999_999)).balance,0)
  for (const n of [-1,0,0.5,10_000_000,NaN]) await assert.rejects(t.transfer(n))
  t.sql.close()
})

test('VIP duplicate receipts and parallel requests cannot exceed the cap or credit twice',async () => {
  const t = setup(1,9_990_000), key = crypto.randomUUID()
  const results = await Promise.all([t.transfer(8000,key), t.transfer(8000,key)])
  assert.equal(results.filter(r=>r.duplicate).length,1)
  await assert.rejects(t.transfer(1,key),/不一致/)
  const concurrent = await Promise.allSettled([t.transfer(1500),t.transfer(1500)])
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(t.balance(),9_999_500)
  t.sql.close()
})

test('ordinary limits and next-day deposits survive a same-day VIP upgrade without double credit',async () => {
  const t = setup(0)
  await assert.rejects(t.transfer(1000), /999/)
  assert.equal((await t.transfer(999)).immediate,false)
  assert.equal(t.balance(),0)
  await assert.rejects(t.transfer(1), /12小时/)
  t.sql.exec('UPDATE members SET is_vip=1')
  await assert.rejects(t.transfer(9_999_999),/9,999,999/)
  await t.transfer(2_000_000)
  assert.equal(t.balance(),2_000_000)
  assert.equal(await settleMaturedMemberDeposits(t.db,'a','2026-12-30'),999)
  assert.equal(await settleMaturedMemberDeposits(t.db,'a','2026-12-30'),0)
  t.sql.exec('UPDATE members SET is_vip=0')
  await assert.rejects(t.transfer(1000),/999/)
  assert.equal(t.balance(),2_000_999)
  assert.equal((await withdrawMemberCoins(t.db,'a',crypto.randomUUID(),999)).balance,2_000_000)
  t.sql.close()
})

test('ordinary wallet stays capped, receipt write failure rolls back VIP credit',async () => {
  const t = setup(0,999_999)
  await assert.rejects(t.transfer(1),/999,999/)
  t.sql.exec("UPDATE members SET is_vip=1; CREATE TRIGGER fail BEFORE INSERT ON member_coin_transactions BEGIN SELECT RAISE(ABORT,'failure'); END")
  await assert.rejects(t.transfer(1000),/failure/)
  assert.equal(t.balance(),999_999)
  assert.equal(t.sql.prepare('SELECT COUNT(*) AS n FROM member_daily_transfers').get()!.n,0)
  t.sql.close()
})

test('browser VIP ceiling follows login without erasing existing coins on downgrade',async t => {
  let isVip=true, stored='999999'
  t.mock.method(globalThis,'fetch',async()=>Response.json({member:{id:'a',isVip,coinBalance:0}}))
  await getMemberSession({force:true})
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    localStorage:{getItem:()=>stored, setItem:(_:string,v:string)=>{stored=v}}, dispatchEvent(){} }})
  try {
    assert.equal(browserCoinCapacity(),9_000_000)
    assert.equal(addCoinBalance(9_000_001),9_999_999)
  } finally { Reflect.deleteProperty(globalThis,'window') }
  syncMemberCoinBalance('a',9_999_999)
  assert.equal(getCurrentMemberSession()?.coinBalance,9_999_999)
  isVip=false
  await getMemberSession({force:true})
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    localStorage:{getItem:()=>stored, setItem:(_:string,v:string)=>{stored=v}}, dispatchEvent(){} }})
  try {
    assert.equal(readCoinBalance(),9_999_999)
    assert.equal(browserCoinCapacity(),0)
    assert.ok(spendBrowserCoinBalance(5))
    assert.equal(addCoinBalance(10),9_999_994)
    assert.equal(setCoinBalance(0),0)
    assert.equal(addCoinBalance(1_000_000),999_999)
  } finally { Reflect.deleteProperty(globalThis,'window') }
})

test('browser deposit retries a lost response with its original key and refunds a refused request', async t => {
  const db = setup(), storage = new Map<string,string>([['game-adventure-coin-balance','3000000']])
  const localStorage = { getItem:(k:string)=>storage.get(k)??null, setItem:(k:string,v:string)=>storage.set(k,v), removeItem:(k:string)=>storage.delete(k) }
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage,dispatchEvent(){}}})
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:localStorage})
  Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{dataset:{}}}})
  let calls = 0
  t.mock.method(globalThis,'fetch',async (_url:unknown,init?:RequestInit)=>{
    const {amount,expectedMember,idempotencyKey} = JSON.parse(String(init?.body))
    assert.equal(expectedMember,'a')
    if (++calls === 3) return Response.json({error:'拒绝入账'},{status:400})
    const result = await db.transfer(amount,idempotencyKey)
    if (calls === 1) throw Error('lost response')
    return Response.json({transferred:amount,member:{id:'a',coinBalance:result.balance,isVip:false}})
  })
  try {
    await assert.rejects(depositToMember('a',2_500_000), /待确认/)
    assert.equal(readCoinBalance(),500_000)
    await assert.rejects(depositToMember('b'), /原账号/)
    await depositToMember('a')
    assert.equal(db.balance(),2_500_000)
    assert.equal(readCoinBalance(),500_000)
    assert.equal(localStorage.getItem(MEMBER_DEPOSIT_KEY),null)
    assert.equal(getCurrentMemberSession()?.isVip,false)
    storage.set('game-adventure-coin-balance','2500000')
    await assert.rejects(depositToMember('a',100),/拒绝入账/)
    assert.equal(readCoinBalance(),2_500_000)
    assert.equal(localStorage.getItem(MEMBER_DEPOSIT_KEY),null)
  } finally {
    for (const key of ['window','localStorage','document']) Reflect.deleteProperty(globalThis,key)
    db.sql.close()
  }
})

test('scheduled VIP rewards pay offline accounts only once per Beijing day, alongside concurrent sessions', async () => {
  const t = setup(1, 99)
  t.sql.exec("INSERT INTO members VALUES('b',0,1,NULL),('c',45,0,NULL)")
  const midnight = Date.parse('2026-12-30T00:00:00+08:00')
  const refresh = (time: number) => t.db.transaction!(tx => creditVipReward(tx, 'a', time))
  await Promise.all([settleDailyVipRewards(t.db, now), refresh(now), refresh(midnight - 1)])
  assert.equal(t.balance(), 1099)
  assert.equal(t.sql.prepare("SELECT coin_balance FROM members WHERE id='b'").get()!.coin_balance, 1000)
  assert.equal(t.sql.prepare("SELECT coin_balance FROM members WHERE id='c'").get()!.coin_balance, 45)
  assert.deepEqual(await settleDailyVipRewards(t.db, midnight - 1), {paid:0,coins:0})
  t.sql.exec("UPDATE members SET is_vip=0 WHERE id='a'")
  assert.equal(await refresh(now), null)
  t.sql.exec("UPDATE members SET is_vip=1 WHERE id='a'")
  assert.equal((await refresh(now))?.paid, false)
  assert.equal((await refresh(midnight))?.paid, true)
  assert.deepEqual(await settleDailyVipRewards(t.db, midnight), {paid:1,coins:1000})
  assert.equal(t.balance(), 2099)
  assert.equal(t.sql.prepare("SELECT COUNT(*) n FROM member_coin_transactions WHERE reason='vip_daily_reward' AND amount=1000").get()!.n,4)
  assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM member_daily_transfers').get()!.n,0)
  t.sql.close()
})

test('daily gift keeps space for queued deposits and retries the whole amount when room becomes available', async () => {
  const t = setup(0)
  await t.transfer(999)
  t.sql.exec('UPDATE members SET is_vip=1,coin_balance=9998001')
  assert.equal((await settleDailyVipRewards(t.db, now)).paid, 0)
  assert.equal(t.balance(), 9_998_001)
  t.sql.exec('UPDATE members SET coin_balance=9998000')
  assert.equal((await settleDailyVipRewards(t.db, now)).paid, 1)
  assert.equal(await settleMaturedMemberDeposits(t.db,'a','2026-12-30'), 999)
  assert.equal(t.balance(), 9_999_999)
  const tomorrow = now + 86_400_000
  assert.equal((await settleDailyVipRewards(t.db, tomorrow)).paid, 0)
  await withdrawMemberCoins(t.db,'a',crypto.randomUUID(),1000)
  assert.equal((await settleDailyVipRewards(t.db, tomorrow)).paid, 1)
  assert.equal(t.balance(), 9_999_999)
  t.sql.close()
})

test('failed VIP payment rolls back receipt and leaves other players eligible', async () => {
  const t = setup()
  t.sql.exec(`INSERT INTO members VALUES('b',0,1,NULL);
    CREATE TRIGGER fail BEFORE UPDATE ON members WHEN NEW.id='a' AND NEW.coin_balance>OLD.coin_balance
      BEGIN SELECT RAISE(ABORT,'failure'); END`)
  await assert.rejects(settleDailyVipRewards(t.db, now), AggregateError)
  assert.equal(t.balance(),0)
  assert.equal(t.sql.prepare('SELECT member_id FROM member_coin_transactions').get()!.member_id,'b')
  t.sql.exec('DROP TRIGGER fail')
  assert.deepEqual(await settleDailyVipRewards(t.db, now), {paid:1,coins:1000})
  assert.equal(t.balance(),1000)
  t.sql.close()
})

function setupMonth(vip = 0) {
  const t = setup(vip)
  t.sql.exec(`ALTER TABLE members ADD COLUMN vip_month_started_ms INTEGER;
    ALTER TABLE members ADD COLUMN vip_until_ms INTEGER;
    ALTER TABLE members ADD COLUMN display_name TEXT DEFAULT 'test';
    ALTER TABLE members ADD COLUMN player_number INTEGER;
    UPDATE members SET player_number=1;
    INSERT INTO members(id,coin_balance,is_vip,player_number) VALUES('other',500,1,2)`)
  return t
}

test('one VIP month preserves Beijing time and clamps month end, including leap years', () => {
  for (const [start, end] of [
    ['2026-12-29', '2027-01-29'], ['2027-01-31', '2027-02-28'],
    ['2028-01-31', '2028-02-29'], ['2027-03-31', '2027-04-30'],
    ['2027-02-01', '2027-03-01'],
  ]) {
    const at = (day: string) => Date.parse(day + 'T00:13:45.200+08:00')
    assert.equal(nextVipMonth(at(start)), at(end))
  }
})

test('launch grant pays once, expires before the next VIP action and cannot be replayed', async () => {
  const t = setupMonth()
  const [first, retry] = await Promise.all([grantFirstVipMonth(t.db, '00001', now), grantFirstVipMonth(t.db, '00001', now + 1)])
  const until = nextVipMonth(now)
  assert.equal(first.grantedNow, true)
  assert.equal(first.dailyRewardPaidNow, true)
  assert.equal(first.expiresAt, new Date(until).toISOString())
  assert.equal(retry.expiresAt, first.expiresAt)
  assert.equal(retry.grantedNow, false)
  assert.equal(t.balance(), 1000)
  const check = createVipExpiryCheck()
  await check(t.db, until - 100)
  assert.equal(t.sql.prepare("SELECT is_vip FROM members WHERE id='a'").get()!.is_vip, 1)
  t.sql.exec("UPDATE members SET coin_balance=9000000 WHERE id='a'")
  await Promise.all([check(t.db, until), check(t.db, until)])
  assert.equal(t.sql.prepare("SELECT is_vip FROM members WHERE id='a'").get()!.is_vip, 0)
  assert.equal(t.balance(), 9000000)
  assert.equal((await grantFirstVipMonth(t.db, '00001', until + 1)).active, false)
  assert.equal(await t.db.transaction!(tx => creditVipReward(tx, 'a', until + 1)), null)
  assert.equal(t.sql.prepare("SELECT is_vip FROM members WHERE id='other'").get()!.is_vip, 1)
  t.sql.close()
})

test('launch grant leaves other entitlements intact and never guesses an account', async () => {
  const t = setupMonth(1)
  await assert.rejects(grantFirstVipMonth(t.db, '00001', now), /其他 VIP/)
  await assert.rejects(grantFirstVipMonth(t.db, '00003', now), /不存在/)
  assert.equal((await expireVipTerms(t.db, nextVipMonth(now))).meta.changes, 0)
  assert.equal(t.balance(), 0)
  t.sql.close()
})

test('a failed daily credit rolls back activation and its receipt', async () => {
  const t = setupMonth()
  t.sql.exec('DROP TABLE member_coin_transactions')
  await assert.rejects(grantFirstVipMonth(t.db, '00001', now), /member_coin_transactions/)
  assert.equal(t.sql.prepare('SELECT COUNT(*) n FROM members WHERE player_number=1 AND is_vip=0 AND vip_month_started_ms IS NULL AND vip_until_ms IS NULL').get()!.n, 1)
  t.sql.close()
})
