import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { randomUUID } from 'node:crypto'

const script = readFileSync(new URL('../../public/raiden-online/assets/web-wallet.js', import.meta.url), 'utf8')
const balanceKey = 'game-adventure-coin-balance'

function setup(balance: number) {
  const entries = new Map([[balanceKey, String(balance)]])
  let pulses = 0
  let clock = 1_000
  const game = { loaded: true, paused: false, pulsePaidCoin() { pulses++ } }
  const window: Record<string, any> = { __arcadeGame: game, addEventListener() {}, dispatchEvent() {} }
  runInNewContext(script, {
    window, crypto: { randomUUID }, navigator: {},
    document: { hidden: false },
    localStorage: { getItem: (key: string) => entries.get(key), setItem: (key: string, value: string) => entries.set(key, value) },
    Date: { now: () => clock },
    setTimeout(fn: () => void, delay: number) { clock += delay; queueMicrotask(fn) },
    CustomEvent: class {},
    fetch() { assert.fail('Browser coin controls must not request an account or register a coin') },
  })
  return { window, game, pulses: () => pulses, balance: () => Number(entries.get(balanceKey)) }
}

test('each available browser coin produces one native pulse, without network requests or a negative balance', async () => {
  const t = setup(3)
  await Promise.all(Array.from({ length: 5 }, () => t.window.requestRaidenCoin()))
  assert.equal(t.pulses(), 3)
  assert.equal(t.balance(), 0)
})

test('a paused game cannot debit the browser wallet', async () => {
  const t = setup(1)
  t.game.paused = true
  await t.window.requestRaidenCoin()
  assert.equal(t.pulses(), 0)
  assert.equal(t.balance(), 1)
})

test('a failed native pulse restores the browser coin', async () => {
  const t = setup(1)
  t.game.pulsePaidCoin = () => { throw Error('native failure') }
  await t.window.requestRaidenCoin()
  assert.equal(t.balance(), 1)
  assert.equal(t.window.raidenCoinTicket, undefined)
})
