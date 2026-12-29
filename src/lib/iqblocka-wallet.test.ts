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
  const collect = Object.assign(get('collect'), { dataset: { code: 'ArrowDown' } })
  const bet = Object.assign(get('bet'), { dataset: { code: 'KeyM' } })
  const deal = Object.assign(get('deal'), { dataset: { code: 'Digit2' } })
  game.contentWindow = { sendIq: (s: string) => commands.push(s) }
  const window: any = { addEventListener() {}, dispatchEvent() {} }
  let rounds = 0
  vm.runInNewContext(source, {
    window, crypto, CustomEvent, setTimeout, clearTimeout,
    document: { getElementById: get, querySelectorAll: () => [bet, deal, collect] },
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
  return { frame, commands, rankings, storage, bet, deal, collect, notice:get('notice'), cash: get('cashout'), rounds: () => rounds }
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

test('iqblocka ignores rapid bet or deal during score updates and resumes after a refused key', async () => {
  const { frame, commands, storage, bet, deal, notice, rounds } = await setup()
  bet.onclick()
  deal.onclick()
  assert.equal(commands.length, 2)
  assert.equal(commands[1], '2 KeyM 1000 1')
  frame(999, 1, 1, 0, -2, 0, 1000)
  await tick()
  assert.equal(bet.disabled, true)
  assert.equal(deal.disabled, true)
  frame(999, 1, 1, 0, -2, 0)
  deal.onclick()
  const duringUpdate = commands.length
  frame(999, 1, 1, 0, -2)
  await tick()
  assert.equal(duringUpdate, 2)
  assert.equal(commands.length, 2)
  assert.equal(deal.disabled, false)
  assert.doesNotMatch(notice.textContent, /暂停操作|刷新/)
  assert.equal(JSON.parse(storage.get(wallet)!).score, 999)
  deal.onclick()
  assert.equal(commands.length, 3)
  frame(999, 2, 1, 0, 3, 0)
  frame(999, 2, 1, 0, 3)
  await tick()
  assert.equal(deal.disabled, true)
  frame(999, 4, 1, 0, 3, 0)
  frame(999, 4, 1, 0, 3)
  assert.equal(deal.disabled, false)
  assert.equal(rounds(), 1)
  assert.equal(storage.get(coins), '100')
})

test('iqblocka stale deal at a round transition does not start or charge a second round', async () => {
  const { frame, commands, deal, bet, storage, rounds } = await setup()
  frame(997, 4, 3, 0, 1)
  deal.onclick()
  assert.equal(commands[1], '2 Digit2 997 4')
  frame(997, 7, 0, 0, -2, 0)
  await tick()
  frame(997, 7, 0, 0, -2)
  assert.equal(commands.length, 2)
  assert.equal(rounds(), 0)
  assert.equal(bet.disabled, false)
  bet.onclick()
  assert.equal(commands[2], '3 KeyM 997 7')
  frame(997, 7, 0, 0, 3, 0)
  frame(996, 1, 1, 0, 3)
  await tick()
  assert.equal(deal.disabled, false)
  assert.equal(storage.get(coins), '100')
  assert.equal(JSON.parse(storage.get(wallet)!).score, 996)
})

test('iqblocka rejected score clearing never refunds unconfirmed credit', async () => {
  const { frame, cash, commands, storage, rankings } = await setup()
  cash.onclick()
  await tick()
  assert.equal(commands[1], '2 clear 1000 0')
  frame(1000, 1, 0, 0, -2)
  await tick()
  assert.equal(storage.get(coins), '100')
  assert.equal(JSON.parse(storage.get(wallet)!).score, 1000)
  assert.deepEqual(rankings, [])
})

test('iqblocka fast collection counts only confirmed score and never credits WIN twice', async () => {
  const { frame, commands, storage, collect, cash, notice, rankings } = await setup()
  frame(990, 7, 10, 5000, 1)
  collect.onclick()
  collect.onclick()
  cash.onclick()
  assert.deepEqual(commands.slice(1), ['2 ArrowDown 990 7'])
  frame(990, 6, 10, 5000, 2, 0)
  frame(5987, 6, 10, 5000, 2, 0, 990)
  assert.equal(JSON.parse(storage.get(wallet)!).score, 990)
  frame(5987, 6, 10, 5000, 2, 0)
  frame(5990, 6, 10, 5000, 2, 0)
  assert.equal(cash.disabled, true)
  frame(5990, 1, 0, 0, 2)
  await tick()
  assert.equal(notice.textContent, '已收 5000 分')
  assert.equal(JSON.parse(storage.get(wallet)!).score, 5990)
  assert.equal(storage.get(coins), '100')
  cash.onclick()
  await tick()
  assert.equal(commands[2], '3 clear 5990 0')
  frame(0, 1, 0, 0, 3)
  await tick()
  assert.equal(storage.get(coins), '699')
  assert.deepEqual(rankings.map(r => r.slice(2)), [[100, 599]])
})
