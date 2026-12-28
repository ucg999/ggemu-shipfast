import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = ['shared/coin-exit-receipt.js', 'arcade-iqblocka/settlement.js', 'arcade-iqblocka/wallet.js']
  .map(path => fs.readFileSync(new URL('../../public/' + path, import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n')
const coins = 'game-adventure-coin-balance'
const wallet = 'ucg-iqblocka-wallet-v2'
const tick = () => new Promise<void>(resolve => setImmediate(resolve))

async function setup() {
  const storage = new Map([[coins, '200']])
  const commands: string[] = []
  const rankings: unknown[][] = []
  const elements: Record<string, any> = {}
  const get = (id: string) => elements[id] ??= { textContent: '' }
  const game = get('game')
  game.contentWindow = { sendIq: (s: string) => commands.push(s) }
  const window: any = { addEventListener() {}, dispatchEvent() {} }
  let rounds = 0
  vm.runInNewContext(source, {
    window, crypto, CustomEvent, setTimeout, clearTimeout,
    document: { getElementById: get, querySelectorAll: () => [] },
    ResizeObserver: class { observe() {} },
    navigator: { locks: { request: async (_key: string, ...args: any[]) => args.at(-1)(true) } },
    localStorage: { getItem: (k: string) => storage.get(k), setItem: (k: string, v: string) => storage.set(k, v) },
    UcgMemberAccess: { check: async () => {}, member: { id: 'guest-test' } },
    UcgCoinTrial: { check: () => true, consume: () => ++rounds <= 5 },
  })
  window.CoinNetRank = { record: (...args: unknown[]) => rankings.push(args) }
  await tick()
  let n = 400
  game.contentDocument = {}
  function frame(score: number, phase: number, bet: number, win: number, ack: number, age = 6, mirror = score) {
    window.onIqFrame(game.contentDocument, [n += 6, score, mirror, phase, bet, win, ack, age])
  }
  frame(0, 0, 0, 0, 0)
  get('coin-amount').value = '100'
  get('paid-coin').onclick()
  await tick()
  assert.deepEqual(commands, ['1 credit 0 1000'])
  frame(990, 0, 0, 0, 0)
  assert.equal(storage.get(coins), '200')
  frame(1000, 1, 0, 0, 1)
  await tick()
  assert.equal(storage.get(coins), '100')
  return { frame, commands, rankings, storage, cash: get('cashout'), rounds: () => rounds }
}

test('iqblocka collects a multi-frame win once and confirms zero before refunding', async () => {
  const { frame, cash, storage, rankings, commands } = await setup()
  frame(990, 7, 10, 30, 1)
  cash.onclick()
  cash.onclick()
  assert.equal(commands[1], '2 ArrowDown 990 0')
  frame(1000, 6, 10, 30, 2)
  frame(1020, 0, 0, 30, 2)
  frame(1020, 1, 0, 0, 2, 0)
  await tick()
  assert.equal(commands.length, 2)
  frame(1020, 1, 0, 0, 2)
  await tick()
  assert.equal(commands[2], '3 clear 1020 0')
  frame(0, 0, 0, 0, 3, 6, 1020)
  await tick()
  assert.equal(storage.get(coins), '100')
  frame(0, 0, 0, 0, 3)
  await tick()
  cash.onclick()
  assert.equal(commands.length, 3)
  assert.equal(storage.get(coins), '202')
  assert.deepEqual(rankings.map(r => r.slice(2)), [[100, 102]])
})

test('iqblocka deducts losses, counts one deal and carries fractional coins forward', async () => {
  const { frame, cash, storage, commands, rounds } = await setup()
  frame(999, 1, 1, 0, 1)
  frame(999, 2, 1, 0, 1)
  frame(999, 2, 1, 0, 1)
  frame(999, 4, 1, 0, 1)
  assert.equal(rounds(), 1)
  assert.equal(cash.disabled, true)
  frame(999, 7, 0, 0, 1, 0)
  frame(999, 7, 0, 0, 1)
  cash.onclick()
  await tick()
  assert.equal(commands[1], '2 clear 999 0')
  frame(0, 7, 0, 0, 2)
  await tick()
  assert.equal(storage.get(coins), '199')
  const result = JSON.parse(storage.get(wallet)!)
  assert.equal(result.score, 0)
  assert.equal(result.carry, 9)
})
