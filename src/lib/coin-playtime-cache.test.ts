import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readCachedCoinPlaytimeRankings } from './coin-playtime-cache.server.ts'
import type { CoinPlaytimeRankings } from './coin-playtime-rankings.ts'

test('normal reads retain an hour snapshot while manual requests share a bounded source and update the normal view', async () => {
  const realNow = Date.now
  let time = Date.parse('2026-12-03T04:00:00Z'), reads = 0
  Date.now = () => time
  const scope = 'test:' + crypto.randomUUID()
  const load = async (): Promise<CoinPlaytimeRankings> => {
    reads++
    return { entries: [], todayEntries: [], dayKey: '2026-12-03', todayDate: '2026-12-03', updatedAt: time, scope: 'coin-games', refreshAfterMs: 3600000, previousChampion: null }
  }
  const request = () => new Request('https://example.test/api/coin-playtime-rankings')
  const manual = () => new Request('https://example.test/api/coin-playtime-rankings', { headers: { 'X-Data-Refresh': '1' } })
  try {
    const first = await readCachedCoinPlaytimeRankings(request(), load, scope)
    time += 60001
    assert.deepEqual(await readCachedCoinPlaytimeRankings(request(), load, scope), first)
    assert.equal(reads, 1)
    const next = await readCachedCoinPlaytimeRankings(manual(), load, scope)
    assert.equal(reads, 2)
    assert.equal(next.updatedAt, time)
    assert.deepEqual(await readCachedCoinPlaytimeRankings(request(), load, scope), next)
    for (let i = 0; i < 8; i++) {
      time += 6000
      await Promise.all(Array.from({ length: 5 }, () => readCachedCoinPlaytimeRankings(new Request('https://example.test/api/coin-playtime-rankings?refresh=1&random=' + crypto.randomUUID()), load, scope)))
    }
    assert.equal(reads, 2)
    time += 3600001
    await readCachedCoinPlaytimeRankings(request(), load, scope)
    assert.equal(reads, 3)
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
    return { entries: [], todayEntries: [], dayKey: day, todayDate: day, updatedAt: time, scope: 'coin-games', refreshAfterMs: 3600000, previousChampion: null }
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
