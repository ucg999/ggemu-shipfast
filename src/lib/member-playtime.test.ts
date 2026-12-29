import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { getMemberLevel, getNextMemberLevel, isMemberGameRoute, MEMBER_LEVELS, mergePlayIntervals, validatePlayIntervals } from './member-level.ts'
import { MEMBER_PLAYTIME_SCHEMA, readMemberPlaytime, recordMemberPlaytime } from './member-playtime.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

function setup() {
  const sqlite = new DatabaseSync(':memory:')
  MEMBER_PLAYTIME_SCHEMA.forEach(sql => sqlite.exec(sql))
  const prepare = (source: string, values: unknown[] = []): DatabaseStatement => ({
    bind: (...args) => prepare(source, args),
    first: async <T>() => (sqlite.prepare(source).get(...values as never[]) as T) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(source).all(...values as never[]) as T[] }),
    run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(source).run(...values as never[]).changes) } }),
  })
  const db: DatabaseLike = { prepare, batch: async statements => Promise.all(statements.map(s => s.run())), transaction: async operation => {
    sqlite.exec('BEGIN')
    try { const result = await operation(db); sqlite.exec('COMMIT'); return result } catch (error) { sqlite.exec('ROLLBACK'); throw error }
  } }
  return { db, sqlite }
}

test('every lifetime level changes exactly at its time threshold, including newbie and legend', () => {
  for (let i = 0; i < MEMBER_LEVELS.length; i++) {
    const level = MEMBER_LEVELS[i], at = level.hours * 3_600_000
    assert.equal(getMemberLevel(at).id, level.id)
    if (i > 0) assert.equal(getMemberLevel(at - 1).id, MEMBER_LEVELS[i - 1].id)
  }
  assert.equal(getMemberLevel(-100).id, 'newbie')
  assert.equal(getMemberLevel(Number.NaN).id, 'newbie')
  assert.equal(getNextMemberLevel(1000 * 3_600_000), null)
})

test('original games, playable detail pages and FC GB GBA count while libraries, ads and live pages do not', () => {
  for (const path of ['/fc', '/gb', '/gba', '/zh-CN/poker-king', '/en/poke-arena', '/zh-CN/ghost-hunter', '/zh-CN/red-blue-arena', '/zh-CN/lucky-grand-slam', '/zh-CN/games/contra/play']) assert.equal(isMemberGameRoute(path), true, path)
  for (const path of ['/zh-CN', '/zh-CN/live', '/zh-CN/platform/fc-cartridges', '/zh-CN/PRO', '/zh-CN/games/contra', '/en/download/game']) assert.equal(isMemberGameRoute(path), false, path)
})

test('duplicate retries, simultaneous-device overlaps and out-of-order reconnects count their union once', async () => {
  const { db, sqlite } = setup(), now = 1_000_000
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 300_000, end: 600_000 }], now), 300_000)
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 300_000, end: 600_000 }], now), 300_000)
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 450_000, end: 750_000 }], now), 450_000)
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 100_000, end: 350_000 }], now), 650_000)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_playtime_intervals').get()!.n, 1)
  assert.equal(await recordMemberPlaytime(db, 'two', [{ start: 300_000, end: 600_000 }], now), 300_000)
  assert.equal(await readMemberPlaytime(db, 'one'), 650_000)
})

test('pauses remain gaps, bridging reports merge safely, and malformed requests cannot change totals', async () => {
  const { db } = setup(), now = 1_000_000
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 100_000, end: 200_000 }, { start: 300_000, end: 400_000 }], now), 200_000)
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 150_000, end: 350_000 }], now), 300_000)
  await assert.rejects(recordMemberPlaytime(db, 'one', [{ start: 1, end: 400_000 }], now))
  assert.equal(await readMemberPlaytime(db, 'one'), 300_000)
  assert.throws(() => validatePlayIntervals([{ start: now, end: now + 5000 }], now))
})

test('partial database failure rolls back both coverage and the permanent total', async () => {
  const { db, sqlite } = setup(), now = 1_000_000
  await recordMemberPlaytime(db, 'one', [{ start: 100_000, end: 200_000 }], now)
  sqlite.exec(`CREATE TRIGGER fail_progress BEFORE UPDATE ON member_playtime_totals WHEN NEW.total_ms > OLD.total_ms BEGIN SELECT RAISE(ABORT,'test rollback'); END`)
  await assert.rejects(recordMemberPlaytime(db, 'one', [{ start: 200_000, end: 300_000 }], now))
  assert.equal(await readMemberPlaytime(db, 'one'), 100_000)
  assert.equal(sqlite.prepare('SELECT end_ms FROM member_playtime_intervals').get()!.end_ms, 200_000)
})

test('VIP only doubles new active time, including delayed reports across cancellation and renewal', async t => {
  const { db, sqlite } = setup(), now = 1_000_000
  t.after(() => sqlite.close())
  const record = (start: number, end: number) => recordMemberPlaytime(db, 'one', [{ start, end }], now)
  assert.equal(await record(10_000, 50_000), 40_000)
  sqlite.exec(`INSERT INTO member_vip_playtime_periods VALUES
    ('one',100000,180000),('one',220000,NULL)`)
  assert.equal(await record(130_000, 170_000), 120_000)
  assert.equal(await record(40_000, 250_000), 350_000) // 240s real + 80s first VIP + 30s renewed
  assert.equal(await record(10_000, 250_000), 350_000)
  assert.equal(await readMemberPlaytime(db, 'one'), 350_000)
  assert.equal(sqlite.prepare('SELECT total_ms FROM member_playtime_totals').get()!.total_ms, 240_000)
  assert.equal(sqlite.prepare('SELECT end_ms FROM member_playtime_intervals').get()!.end_ms, 250_000)
  assert.equal(await recordMemberPlaytime(db, 'two', [{ start: 100_000, end: 250_000, isVip: true }], now), 150_000)
})

test('30 minutes of VIP play reach bronze without stretching any five-minute report', async t => {
  const { db, sqlite } = setup()
  t.after(() => sqlite.close())
  sqlite.exec("INSERT INTO member_vip_playtime_periods VALUES ('one',0,1800000)")
  for (let start = 0; start < 1_800_000; start += 300_000) {
    await recordMemberPlaytime(db, 'one', [{ start, end: start + 300_000 }], 2_000_000)
  }
  const ms = await readMemberPlaytime(db, 'one')
  assert.equal(ms, 3_600_000)
  assert.equal(getMemberLevel(ms).id, 'bronze')
  assert.equal(await recordMemberPlaytime(db, 'one', [{ start: 1_800_000, end: 1_860_000 }], 2_000_000), ms + 60_000)
})

test('many shuffled overlapping reports match a reference union without inflating permanent time', async () => {
  const { db } = setup(), intervals = []
  for (let i = 0; i < 50; i++) {
    const start = (i * 17321) % 700_000
    const interval = { start, end: start + 15_000 + (i * 113) % 40_000 }
    intervals.push(interval)
    await recordMemberPlaytime(db, 'one', [interval], 1_000_000)
    assert.equal(await readMemberPlaytime(db, 'one'), mergePlayIntervals(intervals).reduce((sum, r) => sum + r.end - r.start, 0))
  }
})
