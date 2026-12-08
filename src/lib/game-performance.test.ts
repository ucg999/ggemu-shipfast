import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCoinLightStore } from './coin-light-store.ts'
import { createBufferedWriter } from './buffered-writer.ts'
import { createTimedMemoryCache } from './timed-memory-cache.ts'

test('light progress remains current without a page subscription; unchanged frames do not notify', () => {
  const store = createCoinLightStore()
  const initial = store.getSnapshot()
  let paints = 0
  const unsubscribe = store.subscribe(() => paints++)
  store.setActive(0)
  store.setLit([])
  assert.equal(store.getSnapshot(), initial)
  assert.equal(paints, 0)
  for (let i = 0; i < 60; i++) store.setActive(current => (current + 1) % 24)
  assert.equal(store.getSnapshot().active, 12)
  store.setLit([3, 7])
  store.setLit(current => [...current, 9])
  assert.deepEqual(store.getSnapshot().lit, [3, 7, 9])
  assert.equal(paints, 62)
  unsubscribe()
  store.setActive(2)
  assert.equal(paints, 62)
})

test('rapid saves flush only the latest state; an exit reset cannot be overwritten by an old timer', async () => {
  const saved: number[] = []
  const writer = createBufferedWriter<number>(value => saved.push(value), 10)
  for (let i = 1; i <= 100; i++) writer.queue(i)
  assert.deepEqual([...saved], [])
  writer.flush()
  assert.deepEqual([...saved], [100])
  writer.queue(999)
  writer.cancel()
  saved.push(0)
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.deepEqual([...saved], [100, 0])
  writer.flush()
  assert.deepEqual([...saved], [100, 0])
})

test('public rankings expire at one hour and different game modes stay isolated', () => {
  let now = 0
  const cache = createTimedMemoryCache<string>(3_600_000, () => now)
  cache.set('coin', 'coin board')
  cache.set('arena:duel', 'duel board')
  assert.equal(cache.get('arena:team'), undefined)
  now = 3_599_999
  assert.equal(cache.get('coin'), 'coin board')
  now++
  assert.equal(cache.get('coin'), undefined)
  cache.set('coin', 'fresh board')
  assert.equal(cache.get('coin'), 'fresh board')
})
