import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readCachedCoinPlaytimeRankings } from './coin-playtime-cache.server.ts'
import type { CoinPlaytimeRankings } from './coin-playtime-rankings.ts'
import { wantedRankingCacheKey } from './wanted-ranking-refresh.ts'
import { cachedPublicRanking } from './edge-ranking-cache.server.ts'

test('normal reads retain a ten-minute snapshot while manual requests share a bounded source and update the normal view', async () => {
  const realNow = Date.now
  let time = Date.parse('2026-12-03T04:00:00Z'), reads = 0
  Date.now = () => time
  const scope = 'test:' + crypto.randomUUID()
  const load = async (): Promise<CoinPlaytimeRankings> => {
    reads++
    return { entries: [], todayEntries: [], dayKey: '2026-12-03', todayDate: '2026-12-03', updatedAt: time, scope: 'coin-games', refreshAfterMs: 600000, previousChampion: null }
  }
  const request = () => new Request('https://example.test/api/coin-playtime-rankings')
  const manual = () => new Request('https://example.test/api/coin-playtime-rankings', { headers: { 'X-Data-Refresh': '1' } })
  try {
    const first = await readCachedCoinPlaytimeRankings(request(), load, scope)
    time += 5001
    assert.deepEqual(await readCachedCoinPlaytimeRankings(request(), load, scope), first)
    assert.equal(reads, 1)
    const next = await readCachedCoinPlaytimeRankings(manual(), load, scope)
    assert.equal(reads, 2)
    assert.equal(next.updatedAt, time)
    assert.deepEqual(await readCachedCoinPlaytimeRankings(request(), load, scope), next)
    for (let i = 0; i < 8; i++) {
      time += 500
      await Promise.all(Array.from({ length: 5 }, () => readCachedCoinPlaytimeRankings(new Request('https://example.test/api/coin-playtime-rankings?refresh=1&random=' + crypto.randomUUID()), load, scope)))
    }
    assert.equal(reads, 2)
    time = Date.parse('2026-12-03T04:09:59.999Z')
    assert.equal((await readCachedCoinPlaytimeRankings(request(), load, scope)).updatedAt, next.updatedAt)
    assert.equal(reads, 2)
    time++
    await readCachedCoinPlaytimeRankings(request(), load, scope)
    assert.equal(reads, 3)
  } finally { Date.now = realNow }
})

test('manual/ten-minute today updates never refresh the daily total board; 05:00 rotates totals', async () => {
  const realNow = Date.now
  let time = Date.parse('2026-12-05T08:30:00Z'), value = 1
  Date.now = () => time
  const scope = crypto.randomUUID()
  const row = () => [{ rank: 1, displayName: '玩家', playerNumber: 1, playtimeMs: value }]
  const load = async (): Promise<CoinPlaytimeRankings> => ({ entries: row(), todayEntries: row(), updatedAt: time, todayDate: '2026-12-05', dayKey: '2026-12-05', scope: 'coin-games', refreshAfterMs: 600000, previousChampion: null })
  const read = (manual = false) => readCachedCoinPlaytimeRankings(new Request(`https://example.test/api/coin-playtime-rankings${manual ? '?refresh=1' : ''}`), load, scope)
  try {
    const first = await read()
    time += 6000; value = 2
    const manual = await read(true)
    assert.equal(manual.todayEntries[0].playtimeMs, 2)
    assert.deepEqual(manual.entries, first.entries)
    assert.equal(manual.totalUpdatedAt, first.totalUpdatedAt)
    time = Date.parse('2026-12-05T08:40:00Z'); value = 3
    const hourly = await read()
    assert.equal(hourly.todayEntries[0].playtimeMs, 3)
    assert.deepEqual(hourly.entries, first.entries)
    time = Date.parse('2026-12-05T21:00:00Z'); value = 4
    assert.equal((await read()).entries[0].playtimeMs, 4)
  } finally { Date.now = realNow }
})

test('wanted daily snapshot survives hourly reads, manual refresh updates it, and 05:00/week keys rotate', async () => {
  const realNow = Date.now
  let time = Date.parse('2026-12-05T08:30:00Z'), value = 1
  Date.now = () => time
  const scope = crypto.randomUUID()
  const key = () => wantedRankingCacheKey(scope)
  const read = (manual = false) => cachedPublicRanking(key(), 86400, async () => value, manual)
  try {
    assert.equal(await read(), 1)
    time += 3600000; value = 2
    assert.equal(await read(), 1)
    assert.equal(await read(true), 2)
    assert.equal(await read(), 2)
    const before = key()
    time = Date.parse('2026-12-05T21:00:00Z'); value = 3
    assert.notEqual(key(), before)
    assert.equal(await read(), 3)
    assert.notEqual(wantedRankingCacheKey('next-week'), key())
  } finally { Date.now = realNow }
})

test('midnight gets a new daily key and failed loads never replace the last successful snapshot', async () => {
  const realNow = Date.now
  let time = Date.parse('2026-12-03T15:59:30Z'), reads = 0, fail = false
  Date.now = () => time
  const scope = 'test:' + crypto.randomUUID()
  const load = async (): Promise<CoinPlaytimeRankings> => {
    reads++
    if (fail) throw new Error('temporary DB failure')
    const day = new Date(time + 8 * 3600000).toISOString().slice(0,10)
    return { entries: [], todayEntries: [], dayKey: day, todayDate: day, updatedAt: time, scope: 'coin-games', refreshAfterMs: 600000, previousChampion: null }
  }
  const plain = new Request('https://example.test/api/coin-playtime-rankings')
  const manual = new Request('https://example.test/api/coin-playtime-rankings?refresh=1')
  try {
    const first = await readCachedCoinPlaytimeRankings(plain, load, scope)
    time += 30001
    assert.equal((await readCachedCoinPlaytimeRankings(plain, load, scope)).todayDate, '2026-12-04')
    assert.equal(reads, 2)
    time += 60001; fail = true
    await assert.rejects(readCachedCoinPlaytimeRankings(manual, load, scope))
    const retained = await readCachedCoinPlaytimeRankings(plain, load, scope)
    assert.equal(retained.todayDate, '2026-12-04')
    assert.notEqual(retained.updatedAt, first.updatedAt)
  } finally { Date.now = realNow }
})
