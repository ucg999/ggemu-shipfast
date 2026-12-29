import { settleDailyRewards } from './daily-rewards.server.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'
import { COIN_PLAYTIME_REWARD_SCHEMA, COIN_PLAYTIME_REWARD_CRON, COIN_PLAYTIME_REWARD_COINS, latestCoinSettlementDay, readPreviousCoinChampion, settleCoinPlaytimeDays } from './coin-playtime-rewards.server.ts'
import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'
import { COIN_PLAYTIME_REWARD_START_DAY } from './coin-playtime-rankings.ts'

const midnight = Date.parse('2027-01-04T16:00:00Z')
const awardTime = midnight + 5.5 * 3_600_000
const firstAwardTime = Date.parse('2026-12-04T21:30:00Z')

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,display_name TEXT NOT NULL,player_number INTEGER UNIQUE,coin_balance INTEGER NOT NULL DEFAULT 0,is_vip INTEGER DEFAULT 0);
    INSERT INTO members(id,display_name,player_number,coin_balance) VALUES ('a','甲',2,100),('b','乙',1,200),('guest','游客',NULL,300);
    CREATE TABLE coin_game_playtime_daily(member_id TEXT,day_key TEXT,total_ms INTEGER,PRIMARY KEY(member_id,day_key));
    CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`)
  COIN_PLAYTIME_REWARD_SCHEMA.forEach(sql => sqlite.exec(sql))
  const prepare = (sql: string, values: unknown[] = []): DatabaseStatement => ({
    bind: (...next) => prepare(sql, next),
    first: async <T>() => (sqlite.prepare(sql).get(...values as never[]) as T) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...values as never[]) as T[] }),
    run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }),
  })
  let queue: Promise<unknown> = Promise.resolve(), transactionCount = 0
  const db: DatabaseLike = {
    prepare, batch: async statements => Promise.all(statements.map(statement => statement.run())),
    transaction: operation => {
      transactionCount++
      const work = queue.then(async () => {
        sqlite.exec('BEGIN')
        try { const result = await operation(db); sqlite.exec('COMMIT'); return result }
        catch (error) { sqlite.exec('ROLLBACK'); throw error }
      })
      queue = work.catch(() => {})
      return work
    },
  }
  const played = (memberId: string, ms: number, day = '2027-01-04') => sqlite.prepare('INSERT INTO coin_game_playtime_daily VALUES (?,?,?)').run(memberId, day, ms)
  const balance = (memberId: string) => sqlite.prepare('SELECT coin_balance FROM members WHERE id=?').get(memberId)!.coin_balance
  const countReceipts = () => Number(sqlite.prepare('SELECT COUNT(*) AS n FROM member_coin_transactions').get()!.n)
  return { db, sqlite, played, balance, countReceipts, transactions: () => transactionCount }
}

test('no reward database access occurs before the first December 5 05:30 settlement', async () => {
  assert.equal(COIN_PLAYTIME_REWARD_START_DAY, '2026-12-04')
  const noDb: DatabaseLike = {
    prepare() { throw new Error('must not read the database before rewards begin') },
    async batch() { throw new Error('must not write the database before rewards begin') },
    async transaction() { throw new Error('must not start transactions before rewards begin') },
  }
  for (const now of [Date.parse('2026-12-03T04:00:00Z'), Date.parse('2026-12-03T17:00:00Z'), firstAwardTime - 1]) {
    assert.deepEqual(await settleCoinPlaytimeDays(noDb, now), { checkedDays: 0, settledDays: 0, paidDays: 0, pendingDays: 0 })
    assert.equal(await readPreviousCoinChampion(noDb, now), null)
  }
  assert.equal(latestCoinSettlementDay(firstAwardTime - 1), '2026-12-03')
  assert.equal(latestCoinSettlementDay(firstAwardTime), '2026-12-04')
})

test('December 3 high scores and frozen unpaid legacy prizes are never rewarded or removed', async () => {
  const { db, sqlite, played, balance, countReceipts } = setup()
  played('a', 86_400_000, '2026-12-03')
  played('b', 60_000, '2026-12-04')
  played('a', 86_400_000, '2026-12-05')
  sqlite.exec(`CREATE TABLE coin_game_playtime_totals(member_id TEXT PRIMARY KEY,total_ms INTEGER);
    INSERT INTO coin_game_playtime_totals VALUES ('a',172800000),('b',60000);`)
  for (const day of ['2026-12-02', '2026-12-03']) {
    sqlite.prepare(`INSERT INTO coin_game_playtime_settlements
      (day_key,member_id,display_name,player_number,total_ms,coins,settled_ms,paid_ms)
      VALUES (?,'a','甲',2,86400000,1000,?,NULL)`).run(day, firstAwardTime - 86400000)
  }
  const oldDays = sqlite.prepare('SELECT * FROM coin_game_playtime_settlements ORDER BY day_key').all()
  const totals = sqlite.prepare('SELECT * FROM coin_game_playtime_totals ORDER BY member_id').all()
  assert.equal(await readPreviousCoinChampion(db, firstAwardTime - 86400000), null)
  assert.deepEqual(await settleCoinPlaytimeDays(db, firstAwardTime - 1), { checkedDays: 0, settledDays: 0, paidDays: 0, pendingDays: 0 })
  const result = await settleCoinPlaytimeDays(db, firstAwardTime)
  assert.equal(result.checkedDays, 1)
  assert.equal(result.paidDays, 1)
  assert.equal(balance('a'), 100)
  assert.equal(balance('b'), 1200)
  assert.equal(countReceipts(), 1)
  assert.deepEqual(await readPreviousCoinChampion(db, firstAwardTime), {
    dayKey: '2026-12-04', displayName: '乙', playerNumber: 1, playtimeMs: 60000, coins: 1000, paid: true,
  })
  await Promise.all(Array.from({ length: 5 }, () => settleCoinPlaytimeDays(db, firstAwardTime + 1000)))
  assert.equal(countReceipts(), 1)
  assert.equal(balance('b'), 1200)
  assert.deepEqual(sqlite.prepare('SELECT * FROM coin_game_playtime_settlements WHERE day_key<? ORDER BY day_key').all(COIN_PLAYTIME_REWARD_START_DAY), oldDays)
  assert.deepEqual(sqlite.prepare('SELECT * FROM coin_game_playtime_totals ORDER BY member_id').all(), totals)
  assert.equal(sqlite.prepare('SELECT total_ms FROM coin_game_playtime_daily WHERE day_key=?').get('2026-12-03')!.total_ms, 86400000)
  assert.equal(sqlite.prepare('SELECT idempotency_key FROM member_coin_transactions').get()!.idempotency_key, 'coin-game-playtime:daily:2026-12-04')
})

test('Shanghai cutoff waits until 05:30 and never awards the current calendar day', async () => {
  const { db, played, balance, countReceipts } = setup()
  played('a', 60000)
  played('b', 999999, '2027-01-05')
  assert.equal(latestCoinSettlementDay(awardTime - 1), '2027-01-03')
  assert.equal(latestCoinSettlementDay(awardTime), '2027-01-04')
  await settleCoinPlaytimeDays(db, awardTime - 1)
  assert.equal(countReceipts(), 0)
  assert.equal(await readPreviousCoinChampion(db, awardTime - 1), null)
  await settleCoinPlaytimeDays(db, awardTime)
  assert.equal(countReceipts(), 1)
  assert.equal(balance('a'), 1100)
  assert.equal(balance('b'), 200)
  assert.deepEqual(await readPreviousCoinChampion(db, awardTime), { dayKey: '2027-01-04', displayName: '甲', playerNumber: 2, playtimeMs: 60000, coins: 1000, paid: true })
})

test('concurrent cron and lazy checks reward one stable tie winner exactly once', async () => {
  const { db, played, balance, countReceipts, sqlite } = setup()
  played('a', 60000); played('b', 60000); played('guest', 999999999)
  await Promise.all(Array.from({ length: 5 }, () => settleCoinPlaytimeDays(db, awardTime)))
  assert.equal(balance('a'), 100)
  assert.equal(balance('b'), 1200)
  assert.equal(balance('guest'), 300)
  assert.equal(countReceipts(), 1)
  const receipt = sqlite.prepare('SELECT amount,reason,idempotency_key,balance_after FROM member_coin_transactions').get()!
  assert.equal(receipt.amount, COIN_PLAYTIME_REWARD_COINS)
  assert.equal(receipt.reason, 'coin_game_playtime_daily_reward')
  assert.equal(receipt.idempotency_key, 'coin-game-playtime:daily:2027-01-04')
  assert.equal(receipt.balance_after, 1200)
  await settleCoinPlaytimeDays(db, awardTime + 86400000)
  assert.equal(countReceipts(), 1)
})

test('late reports and nickname edits never replace the frozen champion or reward amount', async () => {
  const { db, played, sqlite, balance, countReceipts } = setup()
  played('a', 60000); played('b', 50000)
  await settleCoinPlaytimeDays(db, awardTime)
  sqlite.prepare('UPDATE coin_game_playtime_daily SET total_ms=9999999 WHERE member_id=?').run('b')
  sqlite.prepare('UPDATE members SET display_name=? WHERE id=?').run('新名字', 'a')
  await settleCoinPlaytimeDays(db, awardTime + 10000)
  const champion = await readPreviousCoinChampion(db, awardTime + 10000)
  assert.equal(champion?.displayName, '甲')
  assert.equal(champion?.playerNumber, 2)
  assert.equal(champion?.playtimeMs, 60000)
  assert.equal(balance('a'), 1100)
  assert.equal(balance('b'), 200)
  assert.equal(countReceipts(), 1)
})

test('empty or guest-only days stay ineligible even if time arrives after settlement', async () => {
  const { db, played, countReceipts } = setup()
  played('guest', 99999999)
  await settleCoinPlaytimeDays(db, awardTime)
  assert.equal(await readPreviousCoinChampion(db, awardTime), null)
  played('a', 60000)
  await settleCoinPlaytimeDays(db, awardTime + 60000)
  assert.equal(await readPreviousCoinChampion(db, awardTime), null)
  assert.equal(countReceipts(), 0)
})

test('first access to an empty board freezes all eligible empty days without per-day transactions', async () => {
  const { db, transactions, sqlite } = setup()
  const result = await settleCoinPlaytimeDays(db, awardTime)
  assert.equal(result.settledDays, 31)
  assert.equal(result.paidDays, 0)
  assert.equal(transactions(), 0)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM coin_game_playtime_settlements WHERE coins=0 AND paid_ms IS NOT NULL').get()!.n, 31)
})

test('ledger failure rolls back balance and the day snapshot, allowing a clean retry', async () => {
  const { db, played, sqlite, balance, countReceipts } = setup()
  played('a', 60000)
  sqlite.exec(`CREATE TRIGGER fail_reward BEFORE INSERT ON member_coin_transactions BEGIN SELECT RAISE(ABORT,'ledger unavailable'); END`)
  await assert.rejects(settleCoinPlaytimeDays(db, awardTime))
  assert.equal(balance('a'), 100)
  assert.equal(countReceipts(), 0)
  assert.equal(await readPreviousCoinChampion(db, awardTime), null)
  sqlite.exec('DROP TRIGGER fail_reward')
  await settleCoinPlaytimeDays(db, awardTime)
  assert.equal(balance('a'), 1100)
  assert.equal(countReceipts(), 1)
})

test('a full balance retains its frozen 1000 reward until space exists, including after 31 days', async () => {
  const { db, played, sqlite, balance, countReceipts } = setup()
  played('a', 60000); played('b', 50000)
  sqlite.prepare('UPDATE members SET coin_balance=? WHERE id=?').run(MAX_MEMBER_COIN_BALANCE, 'a')
  await settleCoinPlaytimeDays(db, awardTime)
  assert.equal((await readPreviousCoinChampion(db, awardTime))?.paid, false)
  assert.equal(countReceipts(), 0)
  sqlite.prepare('UPDATE coin_game_playtime_daily SET total_ms=999999 WHERE member_id=?').run('b')
  sqlite.prepare('UPDATE members SET coin_balance=? WHERE id=?').run(MAX_MEMBER_COIN_BALANCE - 1000, 'a')
  await settleCoinPlaytimeDays(db, awardTime + 40 * 86400000)
  await settleCoinPlaytimeDays(db, awardTime + 40 * 86400000 + 10000)
  assert.equal(balance('a'), MAX_MEMBER_COIN_BALANCE)
  assert.equal(balance('b'), 200)
  assert.equal(countReceipts(), 1)
  assert.notEqual(sqlite.prepare('SELECT paid_ms FROM coin_game_playtime_settlements WHERE day_key=?').get('2027-01-04')!.paid_ms, null)
})

test('a frozen receipt found on retry is recognized without crediting again', async () => {
  const { db, played, sqlite, balance, countReceipts } = setup()
  played('a', 60000)
  await settleCoinPlaytimeDays(db, awardTime)
  sqlite.prepare('UPDATE coin_game_playtime_settlements SET paid_ms=NULL WHERE day_key=?').run('2027-01-04')
  await settleCoinPlaytimeDays(db, awardTime + 10000)
  assert.equal(balance('a'), 1100)
  assert.equal(countReceipts(), 1)
  assert.equal((await readPreviousCoinChampion(db, awardTime))?.paid, true)
})

test('catch-up work is bounded and records each eligible day separately', async () => {
  const { db, played, countReceipts, sqlite } = setup()
  for (const day of ['2026-12-05', '2026-12-20', '2027-01-03', '2027-01-04']) played('a', 60000, day)
  const result = await settleCoinPlaytimeDays(db, awardTime)
  assert.equal(result.checkedDays, 31)
  assert.equal(result.paidDays, 4)
  assert.equal(countReceipts(), 4)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM coin_game_playtime_settlements').get()!.n, 31)
  assert.equal((await settleCoinPlaytimeDays(db, awardTime + 10000)).checkedDays, 0)
})

test('VPS runs daily rewards and maintenance without a duplicate Worker schedule', () => {
  const config = JSON.parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'))
  const jobs = readFileSync(new URL('../../scripts/vps/jobs.ts', import.meta.url), 'utf8')
  assert.deepEqual(config.triggers.crons, [])
  assert.match(jobs, /'daily-rewards'[^}]*await expireVipTerms\(memberDb\(\)\)[^}]*await settleDailyRewards\(memberDb\(\)\)/)
  assert.match(jobs, /'poke-cleanup'.*runPokeMaintenance/)
  assert.equal(COIN_PLAYTIME_REWARD_CRON, '30 21 * * *')
})

test('daily job pays both a VIP stipend and a playtime prize exactly once', async () => {
  const {db, sqlite, played, balance, countReceipts} = setup()
  sqlite.exec(`ALTER TABLE members ADD COLUMN updated_at TEXT;
    UPDATE members SET is_vip=1 WHERE id='a';
    CREATE TABLE member_daily_transfers(member_id TEXT,transfer_date TEXT,browser_to_member INTEGER)`)
  played('a', 3600000)
  assert.equal((await settleDailyRewards(db, awardTime)).vip.paid, 1)
  assert.equal((await settleDailyRewards(db, awardTime)).vip.paid, 0)
  assert.equal(balance('a'), 2100)
  assert.equal(countReceipts(), 2)
  sqlite.close()
})
