import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { cachedPublicRanking } from './edge-ranking-cache.server.ts'

test('manual refresh bypasses cached and pending reads', async () => {
  assert.equal(await cachedPublicRanking('force', 3600, async()=>1),1)
  assert.equal(await cachedPublicRanking('force', 3600, async()=>2,true),2)
  let release!: (value:number)=>void
  const old=cachedPublicRanking('force-pending',3600,()=>new Promise<number>(resolve=>{release=resolve}))
  assert.equal(await cachedPublicRanking('force-pending',3600,async()=>3,true),3)
  release(1);await old
})

test('public ranking readers share concurrent loads and reuse completed results', async () => {
  let calls = 0
  const load = async () => { calls++; return { leaders: ['player'] } }
  const [first, second] = await Promise.all([
    cachedPublicRanking('test-shared', 3600, load),
    cachedPublicRanking('test-shared', 3600, load),
  ])
  assert.deepEqual(first, { leaders: ['player'] })
  assert.strictEqual(first, second)
  assert.strictEqual(await cachedPublicRanking('test-shared', 3600, load), first)
  assert.equal(calls, 1)
})

test('failed public ranking loads can retry and different keys never share data', async () => {
  await assert.rejects(cachedPublicRanking('test-retry', 3600, async () => { throw new Error('offline') }))
  assert.equal(await cachedPublicRanking('test-retry', 3600, async () => 1), 1)
  assert.equal(await cachedPublicRanking('test-other-channel', 3600, async () => 2), 2)
})
