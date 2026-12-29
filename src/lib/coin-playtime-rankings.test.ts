import { MEMBER_PLAYTIME_SCHEMA, recordMemberPlaytime, readMemberPlaytime } from './member-playtime.server.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'
import { COIN_PLAYTIME_SCHEMA, CoinPlaytimeError, recordCoinGamePlaytime, readCoinPlaytimeRankings } from './coin-playtime-rankings.server.ts'
import { mergePlayIntervals } from './member-level.ts'
import { coinPlaytimeDayKey } from './coin-playtime-rankings.ts'

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`PRAGMA foreign_keys=ON; CREATE TABLE members(id TEXT PRIMARY KEY,display_name TEXT,player_number INTEGER UNIQUE);
    INSERT INTO members VALUES ('a','玩家甲',1),('b','玩家乙',2),('guest','游客',NULL);
    CREATE TABLE wanted_weekly_fair_time(member_id TEXT,raw_minutes INTEGER);
    INSERT INTO wanted_weekly_fair_time VALUES ('a',777);`)
  MEMBER_PLAYTIME_SCHEMA.concat(COIN_PLAYTIME_SCHEMA).forEach(sql => sqlite.exec(sql))
  sqlite.exec("INSERT INTO member_playtime_totals(member_id,total_ms) VALUES ('a',999999)")
  const prepare = (source: string, values: unknown[] = []): DatabaseStatement => ({
    bind: (...next) => prepare(source, next),
    first: async <T>() => (sqlite.prepare(source).get(...values as never[]) as T) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(source).all(...values as never[]) as T[] }),
    run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(source).run(...values as never[]).changes) } }),
  })
  let queue = Promise.resolve()
  const db: DatabaseLike = { prepare, batch: async statements => Promise.all(statements.map(s => s.run())), transaction: operation => {
    const work = queue.then(async () => {
      sqlite.exec('BEGIN')
      try { const result = await operation(db); sqlite.exec('COMMIT'); return result }
      catch (error) { sqlite.exec('ROLLBACK'); throw error }
    })
    queue = work.then(() => {}, () => {})
    return work
  } }
  return { sqlite, db }
}
const now = Date.parse('2026-12-03T04:00:00Z')
const batchId = '00000000-0000-4000-8000-000000000001'
function submit(intervals: { start: number; end: number }[], memberId = 'a', gameId = 'coin-tarzanc') { return { memberId, gameId, batchId, intervals } }

test('restored XYDN accepts playtime once without duplicate credit', async t => {
  const { db, sqlite } = setup()
  t.after(() => sqlite.close())
  const report = submit([{ start: now - 60000, end: now }], 'a', 'coin-xydn')
  assert.equal((await recordCoinGamePlaytime(db, 'a', report, now)).addedMs,60000)
  assert.equal((await recordCoinGamePlaytime(db, 'a', report, now)).addedMs,0)
})

test('retries and concurrent overlapping games/devices count only their union, crediting the account once and preserving wanted totals', async () => {
  const { db, sqlite } = setup()
  const first = submit([{ start: now - 180000, end: now - 60000 }])
  assert.deepEqual(await recordCoinGamePlaytime(db, 'a', first, now), { totalMs: 120000, addedMs: 120000 })
  assert.deepEqual(await recordCoinGamePlaytime(db, 'a', first, now), { totalMs: 120000, addedMs: 0 })
  await Promise.all([
    recordCoinGamePlaytime(db, 'a', submit([{ start: now - 120000, end: now }], 'a', 'coin-mahjongways'), now),
    recordCoinGamePlaytime(db, 'a', submit([{ start: now - 240000, end: now - 120000 }], 'a', 'coin-poker-king'), now),
  ])
  const ranks = await readCoinPlaytimeRankings(db, now)
  assert.equal(ranks.entries[0].playtimeMs, 240000)
  assert.equal(ranks.todayEntries[0].playtimeMs, 240000)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM coin_game_playtime_intervals').get()!.n, 1)
  assert.equal(sqlite.prepare('SELECT raw_minutes FROM wanted_weekly_fair_time').get()!.raw_minutes, 777)
  assert.equal(sqlite.prepare('SELECT total_ms FROM member_playtime_totals').get()!.total_ms, 1239999)
})

test('VIP time doubles only for the account, both boards use real time regardless of upload order', async t => {
  const { db, sqlite } = setup()
  t.after(() => sqlite.close())
  sqlite.exec("INSERT INTO member_vip_playtime_periods VALUES ('a',0,NULL)")
  for (const end of [now - 60000, now]) {
    const report = submit([{ start: end - 60000, end }])
    if (end < now) await recordMemberPlaytime(db, 'a', report.intervals, now)
    assert.equal((await recordCoinGamePlaytime(db, 'a', report, now)).addedMs, 60000)
    await recordMemberPlaytime(db, 'a', report.intervals, now)
    assert.equal((await recordCoinGamePlaytime(db, 'a', report, now)).addedMs, 0)
  }
  await recordCoinGamePlaytime(db, 'b', submit([{ start: now - 150000, end: now }], 'b'), now)
  assert.equal(await readMemberPlaytime(db, 'a'), 999999 + 240000)
  const ranks = await readCoinPlaytimeRankings(db, now)
  for (const board of [ranks.entries, ranks.todayEntries]) {
    assert.deepEqual(board.map(row => [row.playerNumber, row.playtimeMs]), [[2,150000],[1,120000]])
  }
})

test('Shanghai midnight splits only newly covered time and today rolls over while permanent totals remain', async () => {
  const { db, sqlite } = setup(), midnight = Date.parse('2026-12-02T16:00:00Z')
  await recordCoinGamePlaytime(db, 'a', submit([{ start: midnight - 60000, end: midnight + 60000 }]), now)
  await recordCoinGamePlaytime(db, 'a', submit([{ start: midnight - 30000, end: midnight + 90000 }]), now)
  assert.deepEqual(sqlite.prepare('SELECT day_key,total_ms FROM coin_game_playtime_daily ORDER BY day_key').all().map(row => ({ ...row })), [
    { day_key: '2026-12-02', total_ms: 60000 }, { day_key: '2026-12-03', total_ms: 90000 },
  ])
  const before = await readCoinPlaytimeRankings(db, midnight - 1)
  const after = await readCoinPlaytimeRankings(db, midnight)
  assert.equal(before.todayEntries[0].playtimeMs, 60000)
  assert.equal(after.todayEntries[0].playtimeMs, 90000)
  assert.equal(after.entries[0].playtimeMs, 150000)
  assert.equal((await readCoinPlaytimeRankings(db, midnight + 86400000)).todayEntries.length, 0)
  assert.equal(coinPlaytimeDayKey(midnight), '2026-12-03')
})

test('shuffled reports with pauses match a reference union and daily sums', async () => {
  const { db, sqlite } = setup(), intervals: { start: number; end: number }[] = []
  for (let i = 0; i < 60; i++) {
    const start = now - 700000 + (i * 17627) % 650000
    intervals.push({ start, end: Math.min(now, start + 15000 + (i * 523) % 25000) })
    await recordCoinGamePlaytime(db, 'a', submit([intervals.at(-1)!]), now)
  }
  const expected = mergePlayIntervals(intervals).reduce((sum, interval) => sum + interval.end - interval.start, 0)
  assert.equal((await readCoinPlaytimeRankings(db, now)).entries[0].playtimeMs, expected)
  assert.equal(sqlite.prepare('SELECT SUM(total_ms) AS ms FROM coin_game_playtime_daily').get()!.ms, expected)
})

test('invalid games, changed accounts and malformed/stale/future intervals never modify time', async () => {
  const { db } = setup(), good = submit([{ start: now - 1000, end: now }])
  for (const bad of [
    { ...good, gameId: 'gba-pokemon' }, { ...good, batchId: 'bad' }, { ...good, intervals: [] },
    { ...good, intervals: [{ start: now - 400000, end: now }] },
    { ...good, intervals: [{ start: now - 8 * 86400000, end: now - 8 * 86400000 + 1000 }] },
    { ...good, intervals: [{ start: now, end: now + 10000 }] },
  ]) await assert.rejects(recordCoinGamePlaytime(db, 'a', bad, now), error => error instanceof CoinPlaytimeError && error.status === 400)
  await assert.rejects(recordCoinGamePlaytime(db, 'b', good, now), error => error instanceof CoinPlaytimeError && error.status === 409)
  assert.equal((await readCoinPlaytimeRankings(db, now)).entries.length, 0)
})

test('daily write failure rolls back intervals and the lifetime summary so a retry remains safe', async () => {
  const { db, sqlite } = setup()
  await recordCoinGamePlaytime(db, 'a', submit([{ start: now - 60000, end: now - 30000 }]), now)
  sqlite.exec(`CREATE TRIGGER fail_day BEFORE UPDATE ON coin_game_playtime_daily BEGIN SELECT RAISE(ABORT,'failed write'); END`)
  await assert.rejects(recordCoinGamePlaytime(db, 'a', submit([{ start: now - 30000, end: now }]), now))
  assert.equal((await readCoinPlaytimeRankings(db, now)).entries[0].playtimeMs, 30000)
  assert.equal(sqlite.prepare('SELECT MAX(end_ms) AS end FROM coin_game_playtime_intervals').get()!.end, now - 30000)
  sqlite.exec('DROP TRIGGER fail_day')
  assert.equal((await recordCoinGamePlaytime(db, 'a', submit([{ start: now - 30000, end: now }]), now)).totalMs, 60000)
})

test('both public leaderboards cap at 10, order ties by public ID, and exclude guests and all private fields', async () => {
  const { db, sqlite } = setup()
  for (let i = 3; i <= 115; i++) {
    sqlite.prepare('INSERT INTO members VALUES (?,?,?)').run(`p${i}`, `玩家${i}`, i)
    sqlite.prepare('INSERT INTO coin_game_playtime_totals VALUES (?,?)').run(`p${i}`, 1000000)
    sqlite.prepare('INSERT INTO coin_game_playtime_daily VALUES (?,?,?)').run(`p${i}`, '2026-12-03', 1000 + i)
  }
  sqlite.prepare('INSERT INTO coin_game_playtime_totals VALUES (?,?)').run('guest', 999999999)
  sqlite.prepare('INSERT INTO coin_game_playtime_daily VALUES (?,?,?)').run('guest', '2026-12-03', 999999999)
  const result = await readCoinPlaytimeRankings(db, now)
  assert.equal(result.entries.length, 10)
  assert.equal(result.todayEntries.length, 10)
  assert.equal(result.entries[0].playerNumber, 3)
  assert.equal(result.entries.at(-1)!.playerNumber, 12)
  assert.equal(result.todayEntries[0].playerNumber, 115)
  assert.equal(result.todayEntries[9].rank, 10)
  assert.deepEqual(Object.keys(result.entries[0]).sort(), ['displayName', 'playerNumber', 'playtimeMs', 'rank'])
  assert.equal(result.scope, 'coin-games')
  assert.equal(result.todayDate, '2026-12-03')
  assert.equal(result.refreshAfterMs, 600000)
})
