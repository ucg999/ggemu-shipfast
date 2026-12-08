import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pokerFaceSource, preparePokerFaces, warmPokerFaces } from './poker-card-images.ts'

test('repeated and concurrent flips share the decoded face instead of decoding it again', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  let created = 0, release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  class ImageStub { src = ''; decoding = ''; constructor() { created++ } decode() { return pending } }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: ImageStub })
  try {
    const card = { rank: 3, suit: 1 }
    const first = preparePokerFaces([card, card]), second = preparePokerFaces([card])
    assert.equal(created, 1)
    release(); await Promise.all([first, second]); await preparePokerFaces([card])
    assert.equal(created, 1)
  } finally { if (original) Object.defineProperty(globalThis, 'Image', original); else Reflect.deleteProperty(globalThis, 'Image') }
})

test('an unavailable face can retry later without changing or rejecting the fixed hand', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  let created = 0
  class ImageStub { src = ''; decoding = ''; constructor() { created++ } decode() { return created === 1 ? Promise.reject(new Error('offline')) : Promise.resolve() } }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: ImageStub })
  try {
    const hand = [{ rank: 5, suit: 2 }]
    await preparePokerFaces(hand); await preparePokerFaces(hand)
    assert.equal(created, 2); assert.deepEqual(hand, [{ rank: 5, suit: 2 }])
  } finally { if (original) Object.defineProperty(globalThis, 'Image', original); else Reflect.deleteProperty(globalThis, 'Image') }
})

test('one stalled image does not block warming the remaining deck and concurrency stays bounded', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Image')
  const sources: string[] = []
  let release!: () => void, active = 0, maximum = 0
  const stalled = new Promise<void>(resolve => { release = resolve })
  class ImageStub {
    src = ''; decoding = ''
    decode() {
      sources.push(this.src); maximum = Math.max(maximum, ++active)
      return (sources.length === 1 ? stalled : Promise.resolve()).finally(() => { active-- })
    }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: ImageStub })
  const cancel = warmPokerFaces()
  try {
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.ok(sources.length > 45, 'later faces should warm while the first face is stalled')
    assert.ok(maximum <= 6)
    assert.ok(sources.includes(pokerFaceSource({ rank: 0, suit: 1 })))
  } finally {
    cancel(); release(); await Promise.resolve()
    if (original) Object.defineProperty(globalThis, 'Image', original); else Reflect.deleteProperty(globalThis, 'Image')
  }
})
