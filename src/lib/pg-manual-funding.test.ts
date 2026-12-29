import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { DatabaseSync } from 'node:sqlite'
import { settleLocalCoins } from './local-coin-settlement.server.ts'
import { depositMahjongWaysCoins, returnMahjongWaysCoins } from './mahjong-ways-wallet.server.ts'
import { depositWildBanditoCoins, returnWildBanditoCoins } from './wild-bandito-wallet.server.ts'
import { depositEmojiRichesCoins, returnEmojiRichesCoins } from './emoji-riches-wallet.server.ts'
import { depositSupermarketSpreeCoins, returnSupermarketSpreeCoins } from './supermarket-spree-wallet.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

const games = [
  { directory: 'mahjong-ways', id: 'mahjongways', api: 'mahjongWaysWallet', rankVersion: 2, deposit: depositMahjongWaysCoins, refund: returnMahjongWaysCoins },
  { directory: 'wild-bandito', id: 'wildbandito', api: 'wildBanditoWallet', rankVersion: 1, deposit: depositWildBanditoCoins, refund: returnWildBanditoCoins },
  { directory: 'emoji-riches', id: 'emojiriches', api: 'emojiRichesWallet', rankVersion: 1, deposit: depositEmojiRichesCoins, refund: returnEmojiRichesCoins },
  { directory: 'supermarket-spree', id: 'supermarketspree', api: 'supermarketSpreeWallet', rankVersion: 1, deposit: depositSupermarketSpreeCoins, refund: returnSupermarketSpreeCoins },
]
type Game = typeof games[number]
type Body = Record<string, any>
const balanceKey = 'game-adventure-coin-balance'
const member = { id: 'manual-funding-test-member', displayName: '隔离测试会员' }
const journalKey = (game: Game) => `${game.id}-wallet-v1`
const fractionKey = (game: Game) => `${game.id}-fractions-v1`
const rankKey = (game: Game) => `${game.id}-cashout-ranks-v${game.rankVersion}`
async function drain() { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)) }

// All requests stay in this in-memory database. The wallet itself is the real
// page script, and the server side uses the actual settlement/receipt handlers.
function backend(t: TestContext, initialBalance = 5000) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0);
    CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));
    CREATE TABLE arcade_verified_settlements(id TEXT PRIMARY KEY,member_id TEXT,game TEXT,amount INTEGER,redeemed INTEGER DEFAULT 0);`)
  sqlite.prepare('INSERT INTO members(id,coin_balance,updated_at) VALUES(?,?,NULL)').run(member.id, initialBalance)
  t.after(() => sqlite.close())
  function prepare(sql: string, args: unknown[] = []): DatabaseStatement {
    return {
      bind: (...values) => prepare(sql, values),
      first: async <T>() => (sqlite.prepare(sql).get(...args as never[]) as T) ?? null,
      all: async <T>() => ({ results: sqlite.prepare(sql).all(...args as never[]) as T[] }),
      run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(sql).run(...args as never[]).changes) } }),
    }
  }
  let tail: Promise<unknown> = Promise.resolve()
  const atomic = <T>(operation: () => Promise<T>) => {
    const result = tail.then(async () => {
      sqlite.exec('BEGIN')
      try { const value = await operation(); sqlite.exec('COMMIT'); return value }
      catch (error) { sqlite.exec('ROLLBACK'); throw error }
    })
    tail = result.catch(() => {})
    return result
  }
  const db: DatabaseLike = {
    prepare,
    transaction: operation => atomic(() => operation(db)),
    batch: statements => atomic(async () => { const result = []; for (const row of statements) result.push(await row.run()); return result }),
  }
  return {
    db,
    balance: () => Number(sqlite.prepare('SELECT coin_balance FROM members WHERE id=?').get(member.id)!.coin_balance),
    transactions: () => Number(sqlite.prepare('SELECT COUNT(*) AS count FROM member_coin_transactions').get()!.count),
  }
}

async function setup(game: Game, server: ReturnType<typeof backend>, options: {
  browser?: number; signedIn?: boolean; storage?: Map<string, string>; exitSettlement?: boolean;
  source?: 'browser' | 'member'; missingSource?: boolean;
  dropAfterCommit?: string; rejectBeforeCommit?: string; deferAccount?: boolean; deferPost?: string;
  interruptBrowserCommit?: 'deposit' | 'refund';
} = {}) {
  const storage = options.storage ?? new Map<string, string>()
  if (!storage.has(balanceKey)) storage.set(balanceKey, String(options.browser ?? 5000))
  const html = fs.readFileSync(new URL(`../../public/${game.directory}/index.html`, import.meta.url), 'utf8')
  const root = html.match(/<html\b[^>]*>/i)![0]
  const dataset = Object.fromEntries([...root.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), value]))
  if (options.exitSettlement !== undefined) dataset.exitSettlement = String(options.exitSettlement)
  // Only the compatibility fixtures opt into the old page mode; their next
  // instance uses the current HTML and must recover the historical journal.
  if (options.exitSettlement === true) dataset.manualWallet = 'false'
  const events = new Map<string, (...args: any[]) => any>()
  const intervals: { callback: () => void; delay: number }[] = []
  const updates: number[] = [], calls: Body[] = [], nodes = new Map<string, any>()
  let scenes = 0, selectedBet = 20, sessionHeld = false
  const node = (id: string): any => {
    if (id === 'coin-source' && options.missingSource) return null
    if (!nodes.has(id)) nodes.set(id, {
      id, textContent: '', disabled: false, value: id === 'coin-source' ? options.source ?? 'browser' : '1', open: false, hidden: false, dataset: {},
      querySelector(selector: string) { return id === 'coin-source' && selector === 'option[value="member"]' ? node('member-source-option') : null },
      showModal() { this.open = true }, close() { this.open = false },
      addEventListener(type: string, callback: unknown) { this[`on${type}`] = callback },
      setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} },
      contentWindow: { __PG_OFFLINE__: { gameReady: true, selectedBet: () => selectedBet, updateBalance: (value: number) => updates.push(value) } },
      cloneNode() { scenes++; const next = node(`${id}-${nodes.size}`); queueMicrotask(() => next.onload?.()); return next },
      replaceWith() {}, remove() {},
    })
    return nodes.get(id)
  }
  let coinTail: Promise<unknown> = Promise.resolve()
  let drop = options.dropAfterCommit, reject = options.rejectBeforeCommit
  let interruptBrowserCommit = options.interruptBrowserCommit
  let releaseAccount: (() => void) | undefined, releasePost: (() => void) | undefined
  const accountGate = options.deferAccount ? new Promise<void>(resolve => { releaseAccount = resolve }) : Promise.resolve()
  const postGate = options.deferPost ? new Promise<void>(resolve => { releasePost = resolve }) : Promise.resolve()
  const context: any = {
    document: { documentElement: { dataset }, hidden: false, getElementById: node, querySelector: () => null, dispatchEvent() {} },
    window: { requestAnimationFrame: (callback: () => void) => queueMicrotask(callback), dispatchEvent() {}, addEventListener: (type: string, callback: () => void) => events.set(type, callback) },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem(key: string, value: string) {
        storage.set(key, String(value))
        if (key === journalKey(game) && interruptBrowserCommit) {
          const pending = JSON.parse(String(value))?.pending
          if (pending?.kind === interruptBrowserCommit && pending.browserApplied === true) {
            interruptBrowserCommit = undefined
            // The real wallet has already changed browser funds and persisted
            // its applied marker; interrupt before it can complete the journal.
            throw Error('simulated interruption after persisted browser commit')
          }
        }
      },
    },
    navigator: { locks: { request: (name: string, arg: any, callback?: any) => {
      const run = () => (callback || arg)({})
      if (name !== 'ggemu-browser-coins') {
        sessionHeld = true
        return Promise.resolve(run()).finally(() => { sessionHeld = false })
      }
      const result = coinTail.then(run); coinTail = result.catch(() => {}); return result
    } } },
    crypto, performance: { now: () => 10000 }, setTimeout, Event, CustomEvent: Event, AbortSignal,
    setInterval: (callback: () => void, delay: number) => intervals.push({ callback, delay }),
    location: { href: '', reload() {} },
    fetch: async (url: string, init?: any) => {
      if (init?.method !== 'POST') { await accountGate; return { ok: true, json: async () => ({ member: options.signedIn === false ? null : { ...member, coinBalance: server.balance() } }) } }
      const body = JSON.parse(init.body), kind = url === '/api/local-coin-settlement' ? 'net' : body.action
      calls.push({ url, ...body, keepalive: init.keepalive })
      if (reject === kind) { reject = undefined; throw Error('simulated request failure before commit') }
      let result: unknown
      try {
        if (kind === 'net') result = await settleLocalCoins(server.db, member.id, body)
        else if (kind === 'deposit') result = await game.deposit(server.db, member, body.requestId, body.count)
        else if (kind === 'cashout') result = await game.refund(server.db, member, body.requestId, body.tickets, body.count)
        else throw Error(`Unexpected request: ${kind}`)
      } catch (error) { return { ok: false, json: async () => ({ error: (error as Error).message }) } }
      if (options.deferPost === kind) await postGate
      if (drop === kind) { drop = undefined; throw Error('simulated response lost after commit') }
      return { ok: true, json: async () => result }
    },
  }
  context.window.BrowserOnlyCoins={response:async()=>({ok:true,json:async()=>({member:options.signedIn===false?null:{...member,coinBalance:server.balance()}})})}
  vm.runInNewContext(fs.readFileSync(new URL(`../../public/${game.directory}/wallet.js`, import.meta.url), 'utf8'), context)
  await drain()
  return {
    storage, calls, node, updates, api: context.window[game.api], sceneCount: () => scenes, sessionHeld: () => sessionHeld,
    balance: () => Number(storage.get(balanceKey)), journal: () => JSON.parse(storage.get(journalKey(game)) || 'null'),
    async click(id: string) { node(id).onclick(); await drain() },
    async event(name: string) { events.get(name)?.({ persisted: false }); await drain() },
    async tick() { for (const timer of intervals) if (timer.delay <= 1000) timer.callback(); await drain() },
    async releaseAccount() { releaseAccount?.(); await drain() },
    async releasePost() { releasePost?.(); await drain() },
    async chooseSource(source: string) { const picker = node('coin-source'); if (picker) { picker.value = source; picker.onchange?.({ type: 'change' }) }; await drain() },
    setBet(value: number) { selectedBet = value },
    async select(amount: number) { node('coin-amount').value = String(amount); node('paid-coin').onclick(); await drain() },
  }
}

for (const game of games) {
  const check = (name: string, run: (t: TestContext) => Promise<void>) => test(`${game.directory}: ${name}`, run)

  check('browser-only rejects empty browser funds despite a funded member account',async t=>{
    const server=backend(t),page=await setup(game,server,{browser:0,source:'member'});await page.select(10);assert.equal(page.api.state().credit,0);assert.equal(server.balance(),5000);assert.equal(page.calls.length,0);assert.match(page.node('notice').textContent,/不足|浏览/)
  })
  check('entry, bet changes and timer ticks never reserve browser or member coins', async t => {
    const server = backend(t), page = await setup(game, server)
    assert.equal(page.api.state().ready, true)
    page.setBet(100); await page.tick()
    assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000)
    assert.equal(page.api.state().credit, 0); assert.equal((await page.api.sdk.getBagStatus()).bag_count, 0)
    assert.equal(page.journal(), null); assert.equal(page.calls.length, 0); assert.equal(server.transactions(), 0)
  })

  check('source selection defaults to browser and changing the selection alone never moves funds', async t => {
    const server = backend(t), page = await setup(game, server)
    assert.equal(page.node('coin-source').value, 'browser')
    assert.equal(page.node('member-source-option').disabled, false)
    await page.chooseSource('member')
    assert.equal(page.journal(), null); assert.equal(page.api.state().credit, 0)
    assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000); assert.equal(page.calls.length, 0)
    await page.chooseSource('browser'); await page.select(10)
    const journal = page.storage.get(journalKey(game)), updates = page.updates.length
    await page.chooseSource('member'); await page.chooseSource('browser')
    assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.updates.length, updates)
    assert.equal(page.api.state().credit, 10); assert.equal(page.balance(), 4990); assert.equal(server.balance(), 5000)
  })

  check('default, missing and invalid source selectors use only available browser coins without member fallback', async t => {
    for (const mode of ['default', 'missing', 'invalid']) {
      const server = backend(t), page = await setup(game, server, { browser: 5, missingSource: mode === 'missing' })
      if (mode === 'invalid') await page.chooseSource('unexpected-source')
      await page.select(100)
      assert.equal(page.api.state().credit, 5); assert.equal(page.journal().source, 'browser')
      assert.equal(page.journal().invested, 5); assert.equal(page.balance(), 0); assert.equal(server.balance(), 5000)
      const journal = page.storage.get(journalKey(game)); await page.select(1)
      assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.api.state().credit, 5)
      assert.equal(page.calls.length, 0); assert.match(page.node('notice').textContent, /浏览币不足/)
      await page.event('pagehide'); assert.equal(page.balance(), 5); assert.equal(server.balance(), 5000)
    }
  })

  check('guest or empty target wallets are rejected before refunding the current source', async t => {
    for (const mode of ['guest-member', 'empty-member', 'empty-browser']) {
      const toBrowser = mode === 'empty-browser', guest = mode === 'guest-member'
      const server = backend(t, mode === 'empty-member' ? 0 : 100)
      const page = await setup(game, server, { browser: toBrowser ? 0 : 100, source: toBrowser ? 'member' : 'browser', signedIn: !guest })
      await page.select(10)
      const journal = page.storage.get(journalKey(game)), balance = page.balance(), memberBalance = server.balance(), requests = page.calls.length
      if (guest) assert.equal(page.node('member-source-option').disabled, true)
      await page.chooseSource(toBrowser ? 'browser' : 'member'); await page.select(10)
      assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.api.state().credit, 10)
      assert.equal(page.balance(), balance); assert.equal(server.balance(), memberBalance); assert.equal(page.calls.length, requests)
      assert.match(page.node('notice').textContent, guest ? /登录/ : /不足/)
    }
  })

  check('each browser selection adds only 1/10/100/1000 and an unchanged session refunds in full', async t => {
    const server = backend(t), page = await setup(game, server)
    const scenes = page.sceneCount(); let invested = 0
    for (const amount of [1, 10, 100, 1000]) {
      await page.select(amount); invested += amount
      assert.equal(page.api.state().credit, invested); assert.equal(page.balance(), 5000 - invested)
      assert.equal(page.journal().invested, invested); assert.equal(server.balance(), 5000)
    }
    assert.equal(page.sceneCount(), scenes)
    await page.click('cashout'); assert.equal(page.balance(), 5000); assert.equal(page.api.state().credit, 0)
    assert.equal(page.calls.length, 0)
  })

  check('each member selection debits only its chosen amount and matching receipts refund in full', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 0, source: 'member' }); let invested = 0
    for (const amount of [1, 10, 100, 1000]) {
      await page.select(amount); invested += amount
      assert.equal(page.journal().offlineMember, false); assert.equal(page.api.state().credit, invested)
      assert.equal(page.journal().invested, invested); assert.equal(page.node('member-coins').textContent, (5000 - invested).toLocaleString('zh-CN'))
      assert.equal(server.balance(), 5000 - invested)
    }
    await page.click('cashout'); assert.equal(server.balance(), 5000); assert.equal(page.api.state().credit, 0)
    assert.deepEqual(page.calls.filter(call => call.action === 'deposit').map(call => call.count), [1, 10, 100, 1000])
    assert.deepEqual(page.calls.find(call => call.action === 'cashout')!.tickets, page.calls.filter(call => call.action === 'deposit').map(call => call.requestId))
    assert.equal(page.calls.length, 5); assert.equal(server.transactions(), 5)
  })

  check('insufficient native balance never silently tops up or changes funding source', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100 })
    await page.select(1)
    await Promise.allSettled([page.api.prepare(20), page.api.prepare(20)])
    page.setBet(100); await page.tick()
    await assert.rejects(page.api.sdk.settle([{ type: 'debit', amount: 2 }]))
    assert.equal(page.balance(), 99); assert.equal(server.balance(), 5000)
    assert.equal(page.api.state().credit, 1); assert.equal(page.journal().source, 'browser')
    assert.equal(page.journal().invested, 1); assert.equal(page.calls.length, 0)
  })

  check('preparing a round before any selection rejects without borrowing from either wallet', async t => {
    const server = backend(t), page = await setup(game, server)
    await assert.rejects(page.api.prepare(1), /投币|不足/)
    assert.throws(() => page.api.begin(), /投币|结算/)
    assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000)
    assert.equal(page.api.state().credit, 0); assert.equal(page.journal(), null)
    assert.equal(page.calls.length, 0); assert.equal(server.transactions(), 0)
  })

  check('delayed account lookup does not retire a browser session funded during login', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100, deferAccount: true })
    await page.select(10)
    assert.equal(page.api.state().credit, 10); assert.equal(page.balance(), 90)
    const receipt = page.journal().receipts[0]
    await page.releaseAccount()
    assert.equal(page.api.state().credit, 10); assert.equal(page.balance(), 90)
    assert.equal(page.journal().receipts[0], receipt); assert.equal(page.journal().source, 'browser')
    assert.equal(server.balance(), 5000); assert.equal(page.calls.length, 0)
    await page.event('pagehide'); assert.equal(page.balance(), 100)
  })

  check('an explicit browser-to-member switch returns its prior funds and fraction before using member coins', async t => {
    const server = backend(t, 500), page = await setup(game, server, { browser: 15 })
    await page.select(10); await page.api.sdk.settle([{ type: 'debit', amount: 1 }, { type: 'credit', amount: 2.25 }])
    const scenes = page.sceneCount(); await page.chooseSource('member'); await page.select(100)
    assert.equal(page.balance(), 16); assert.equal(page.api.state().credit, 100)
    assert.equal(page.journal().source, 'member'); assert.equal(page.journal().invested, 100)
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!).browser.amount, 0.25)
    assert.equal(page.storage.has(rankKey(game)), false); assert.equal(page.sceneCount(), scenes)
    await page.click('cashout'); assert.equal(server.balance(), 500); assert.equal(page.balance(), 16)
    assert.equal(page.calls.length, 2)
  })

  check('an explicit member-to-browser switch returns member funds and keeps its fraction with that member', async t => {
    const server = backend(t, 500), page = await setup(game, server, { browser: 100, source: 'member' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }])
    const journal = page.storage.get(journalKey(game)), scenes = page.sceneCount()
    await page.chooseSource('browser')
    assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(server.balance(), 490); assert.equal(page.balance(), 100)
    await page.select(100)
    assert.equal(page.journal().source, 'browser'); assert.equal(page.api.state().credit, 100); assert.equal(page.balance(), 0)
    assert.equal(server.balance(), 502); assert.equal(JSON.parse(page.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
    assert.equal(page.storage.has(rankKey(game)), false); assert.equal(page.sceneCount(), scenes)
    assert.deepEqual(page.calls.map(call => call.action), ['deposit', 'cashout'])
    assert.deepEqual(page.calls[1].tickets, [page.calls[0].requestId])
    await page.click('cashout'); assert.equal(page.balance(), 100); assert.equal(server.balance(), 502)
  })

  check('active and spinning rounds reject a confirmed source switch without touching either wallet', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100 })
    await page.select(10); const journal = page.storage.get(journalKey(game)), updates = page.updates.length
    await page.chooseSource('member')
    page.api.roundEnded(true); await page.select(100)
    assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.updates.length, updates)
    page.api.roundEnded(false); page.api.begin(); await page.select(100)
    assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.updates.length, updates)
    assert.equal(page.balance(), 90); assert.equal(server.balance(), 5000); assert.equal(page.api.state().credit, 10)
    assert.equal(page.calls.length, 0); page.api.end()
  })

  check('a failed source-switch refund preserves the original receipt and performs no target debit', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 100, source: 'member', rejectBeforeCommit: 'cashout' })
    await page.select(10); const receipt = page.journal().receipts[0]
    await page.chooseSource('browser'); await page.select(100)
    assert.equal(page.journal().source, 'member'); assert.equal(page.journal().credit, 10)
    assert.deepEqual(page.journal().receipts, [receipt]); assert.equal(page.journal().pending.kind, 'refund')
    assert.equal(page.balance(), 100); assert.equal(server.balance(), 90)
    assert.deepEqual(page.calls.map(call => call.action), ['deposit', 'cashout'])
    const refundId = page.journal().pending.id
    const recovered = await setup(game, server, { storage: page.storage })
    assert.equal(recovered.calls[0].requestId, refundId); assert.equal(recovered.journal(), null)
    assert.equal(recovered.api.state().credit, 0); assert.equal(recovered.balance(), 100); assert.equal(server.balance(), 100)
  })

  check('a failed new deposit after a source refund retains its pending request without fallback', async t => {
    const server = backend(t, 500), page = await setup(game, server, { browser: 100, rejectBeforeCommit: 'deposit' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }])
    await page.chooseSource('member'); await page.select(100)
    assert.equal(page.balance(), 102); assert.equal(server.balance(), 500); assert.equal(page.api.state().credit, 0)
    assert.equal(page.journal().source, 'member'); assert.equal(page.journal().pending.kind, 'deposit')
    assert.equal(page.journal().pending.requested, 100); assert.equal(page.calls.length, 1)
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!).browser.amount, 0.25)
    const requestId = page.journal().pending.id
    const recovered = await setup(game, server, { storage: page.storage })
    assert.equal(recovered.calls[0].requestId, requestId); assert.equal(recovered.journal(), null)
    assert.equal(recovered.api.state().credit, 0); assert.equal(recovered.balance(), 102); assert.equal(server.balance(), 500)
    assert.equal(server.transactions(), 2); assert.equal(page.storage.has(rankKey(game)), false)
  })

  check('a member short of the selected amount uses only its available funds', async t => {
    const server = backend(t, 37), page = await setup(game, server, { browser: 5000, source: 'member' })
    await page.select(100)
    assert.equal(page.api.state().credit, 37); assert.equal(page.journal().invested, 37)
    assert.equal(page.balance(), 5000); assert.equal(page.node('member-coins').textContent, '0'); assert.equal(server.balance(), 0)
    const journal = page.storage.get(journalKey(game)); await page.select(1)
    assert.equal(page.storage.get(journalKey(game)), journal); assert.equal(page.api.state().credit, 37)
    assert.equal(page.balance(), 5000); assert.equal(page.calls.length, 1)
    await page.event('pagehide'); assert.equal(server.balance(), 37); assert.equal(page.balance(), 5000)
  })

  check('a selected member session keeps its source when browser coins later become available', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member' })
    await page.select(10); page.storage.set(balanceKey, '100'); await page.select(10)
    assert.equal(page.journal().source, 'member'); assert.equal(page.api.state().credit, 20)
    assert.equal(page.balance(), 100); assert.equal(page.node('member-coins').textContent, '80'); assert.equal(server.balance(), 80)
    await page.event('pagehide'); assert.equal(server.balance(), 100)
  })

  check('rapid duplicate clicks cannot reserve twice while the operation is pending', async t => {
    for (const browser of [5000, 0]) {
      const server = backend(t), page = await setup(game, server, { browser, source: browser ? 'browser' : 'member' })
      page.node('coin-amount').value = '100'
      page.node('paid-coin').onclick(); page.node('paid-coin').onclick(); await drain()
      assert.equal(page.api.state().credit, 100); assert.equal(page.journal().receipts.length, 1)
      assert.equal(page.balance(), browser ? 4900 : 0); assert.equal(server.balance(), browser ? 5000 : 4900)
    }
  })

  check('cascade/free-spin locks prevent extra funding and premature refunds', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100 })
    await page.select(10); page.api.roundEnded(true)
    const updates = page.updates.length
    await page.select(100); await page.click('cashout'); await page.api.prepare(100)
    assert.equal(page.balance(), 90); assert.equal(page.api.state().credit, 10); assert.equal(page.updates.length, updates)
    page.api.begin(); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }]); page.api.roundEnded(false); page.api.end()
    await page.event('pagehide'); assert.equal(page.balance(), 102)
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!).browser.amount, 0.25)
  })

  check('forced browser exit and reentry refund confirmed funds once without ranking', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100 })
    await page.select(10); await page.api.sdk.settle([{ type: 'debit', amount: 2 }, { type: 'credit', amount: 7.25 }])
    await page.event('pagehide'); await page.event('pagehide'); await page.event('online')
    assert.equal(page.balance(), 105); assert.equal(page.storage.has(rankKey(game)), false)
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(next.balance(), 105); assert.equal(next.api.state().credit, 0)
    assert.equal(JSON.parse(next.storage.get(fractionKey(game))!).browser.amount, 0.25)
    assert.equal(server.balance(), 5000); assert.equal(page.calls.length + next.calls.length, 0)
  })

  check('an applied browser deposit recovers exactly once after another page changes the wallet balance', async t => {
    const server = backend(t), storage = new Map<string, string>([
      [balanceKey, '100'],
      [fractionKey(game), JSON.stringify({ browser: { amount: 0.25, id: 'previous-carry' } })],
    ])
    const page = await setup(game, server, { storage, interruptBrowserCommit: 'deposit' })
    await page.select(10)
    assert.equal(page.balance(), 90); assert.equal(page.api.state().credit, 0)
    assert.equal(page.journal().pending.kind, 'deposit'); assert.equal(page.journal().pending.browserApplied, true)
    assert.equal(page.journal().pending.before, 100); assert.equal(page.journal().pending.amount, 10)
    storage.set(balanceKey, '97') // An unrelated page earned seven coins after the committed debit.
    const recovered = await setup(game, server, { storage })
    assert.equal(recovered.balance(), 107); assert.equal(recovered.api.state().credit, 0); assert.equal(recovered.journal(), null)
    assert.equal(JSON.parse(storage.get(fractionKey(game))!).browser.amount, 0.25)
    const again = await setup(game, server, { storage })
    assert.equal(again.balance(), 107); assert.equal(again.api.state().credit, 0)
    assert.equal(JSON.parse(storage.get(fractionKey(game))!).browser.amount, 0.25)
    assert.equal(storage.has(rankKey(game)), false); assert.equal(server.balance(), 5000)
    assert.equal(page.calls.length + recovered.calls.length + again.calls.length, 0)
  })

  check('an applied browser refund only restores its fraction when the balance changed before reentry', async t => {
    const server = backend(t), page = await setup(game, server, { browser: 100, interruptBrowserCommit: 'refund' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }]); await page.event('pagehide')
    assert.equal(page.balance(), 102); assert.equal(page.journal().pending.kind, 'refund')
    assert.equal(page.journal().pending.browserApplied, true); assert.equal(page.journal().pending.fraction, 0.25)
    const requestId = page.journal().pending.id
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!).browser.amount, 0)
    page.storage.set(balanceKey, '109') // The refund is already included; only this separate seven-coin credit is new.
    const recovered = await setup(game, server, { storage: page.storage })
    assert.equal(recovered.balance(), 109); assert.equal(recovered.api.state().credit, 0); assert.equal(recovered.journal(), null)
    assert.deepEqual(JSON.parse(page.storage.get(fractionKey(game))!).browser, { amount: 0.25, id: requestId })
    const again = await setup(game, server, { storage: page.storage })
    assert.equal(again.balance(), 109); assert.equal(again.journal(), null)
    assert.deepEqual(JSON.parse(page.storage.get(fractionKey(game))!).browser, { amount: 0.25, id: requestId })
    assert.equal(page.storage.has(rankKey(game)), false); assert.equal(server.balance(), 5000)
    assert.equal(page.calls.length + recovered.calls.length + again.calls.length, 0)
  })

  check('pagehide during an in-flight member refund reuses its receipt and never doubles the refund', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', deferPost: 'cashout' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }])
    await page.click('cashout')
    assert.equal(server.balance(), 102); assert.equal(page.journal().pending.kind, 'refund')
    const requestId = page.journal().pending.id
    await page.event('pagehide'); await page.event('online')
    assert.equal(page.sessionHeld(), true, 'the shared session lock must stay held while refund confirmation is pending')
    await page.releasePost()
    assert.equal(server.balance(), 102); assert.equal(server.transactions(), 2); assert.equal(page.journal(), null)
    assert.equal(page.sessionHeld(), false)
    assert.ok(page.calls.filter(call => call.action === 'cashout').every(call => call.requestId === requestId))
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(next.api.state().credit, 0); assert.equal(server.balance(), 102)
  })

  check('a delayed refund response cannot clear or overwrite a replacement session journal', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', deferPost: 'cashout' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }]); await page.click('cashout')
    assert.equal(server.balance(), 102); assert.equal(page.journal().pending.kind, 'refund')
    const oldRefund = page.journal().pending.id
    // Simulate recovery elsewhere while the old document still has an unresolved
    // response. Both recovery and the replacement deposit use the real handlers.
    const replacement = await setup(game, server, { storage: page.storage })
    assert.equal(replacement.journal(), null); assert.equal(replacement.calls[0].requestId, oldRefund)
    await replacement.chooseSource('member'); await replacement.select(10)
    assert.equal(server.balance(), 92); assert.equal(replacement.api.state().credit, 10.25)
    const newJournal = page.storage.get(journalKey(game)), newFraction = page.storage.get(fractionKey(game)), newRanks = page.storage.get(rankKey(game))
    assert.equal(replacement.journal().pending, null); assert.equal(replacement.journal().receipts.length, 1)
    await page.releasePost()
    assert.equal(page.storage.get(journalKey(game)), newJournal)
    assert.equal(page.storage.get(fractionKey(game)), newFraction); assert.equal(page.storage.get(rankKey(game)), newRanks)
    assert.equal(replacement.api.state().credit, 10.25); assert.equal(server.balance(), 92); assert.equal(server.transactions(), 3)
    assert.match(page.node('notice').textContent, /记录已变化/)
    await replacement.event('pagehide')
    assert.equal(server.balance(), 102); assert.equal(replacement.journal(), null)
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
  })

  check('a member deposit committed as the page closes stays recoverable with its original receipt', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', deferPost: 'deposit' })
    await page.select(10)
    assert.equal(server.balance(), 90); assert.equal(page.journal().pending.kind, 'deposit')
    const requestId = page.journal().pending.id
    await page.event('pagehide'); await page.releasePost()
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(server.balance(), 100); assert.equal(server.transactions(), 2); assert.equal(next.api.state().credit, 0)
    assert.equal(next.journal(), null)
    const returns = [...page.calls, ...next.calls].filter(call => call.action === 'cashout')
    assert.ok(returns.length > 0); assert.ok(returns.every(call => call.tickets.includes(requestId)))
  })

  check('lost member exit response retries the same committed net receipt exactly once', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', exitSettlement: true, dropAfterCommit: 'net' })
    await page.select(10); await page.api.sdk.settle([{ type: 'debit', amount: 2 }, { type: 'credit', amount: 0.25 }])
    await page.event('pagehide')
    assert.equal(server.balance(), 98); assert.equal(page.journal().pending.kind, 'refund')
    const requestId = page.journal().pending.id
    await page.event('online'); await page.event('online')
    assert.equal(server.balance(), 98); assert.equal(server.transactions(), 1); assert.equal(page.journal(), null)
    assert.equal(page.calls.length, 2); assert.ok(page.calls.every(call => call.requestId === requestId && call.keepalive === true && call.delta === -2))
    assert.equal(JSON.parse(page.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
    assert.equal(page.storage.has(rankKey(game)), false)
  })

  check('failed member settlement remains journaled and reentry completes its original receipt', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', exitSettlement: true, rejectBeforeCommit: 'net' })
    await page.select(10); await page.api.sdk.settle([{ type: 'debit', amount: 2 }]); await page.event('pagehide')
    const requestId = page.journal().pending.id
    assert.equal(server.balance(), 100); assert.equal(server.transactions(), 0)
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(server.balance(), 98); assert.equal(server.transactions(), 1); assert.equal(next.api.state().credit, 0)
    assert.equal(next.journal(), null); assert.equal(next.calls[0].requestId, requestId)
    assert.equal(next.storage.has(rankKey(game)), false)
  })

  check('killing a local member session before pagehide preserves only its net result on reentry', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', exitSettlement: true })
    await page.select(10); await page.api.sdk.settle([{ type: 'debit', amount: 2 }, { type: 'credit', amount: 7.25 }])
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(server.balance(), 105); assert.equal(server.transactions(), 1); assert.equal(next.api.state().credit, 0)
    assert.equal(next.calls[0].delta, 5); assert.equal(next.storage.has(rankKey(game)), false)
    assert.equal(JSON.parse(next.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
  })

  check('a legacy deposit with a lost response is reconciled and refunded without another debit on reentry', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', exitSettlement: false, dropAfterCommit: 'deposit' })
    await page.select(10)
    assert.equal(server.balance(), 90); assert.equal(page.api.state().credit, 0); assert.equal(page.journal().pending.kind, 'deposit')
    const requestId = page.journal().pending.id
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(server.balance(), 100); assert.equal(next.api.state().credit, 0); assert.equal(next.journal(), null)
    assert.equal(next.calls.find(call => call.action === 'deposit')!.requestId, requestId)
    assert.equal(server.transactions(), 2); assert.equal(next.balance(), 0)
  })

  check('a legacy refund committed before response loss is not paid twice', async t => {
    const server = backend(t, 100), page = await setup(game, server, { browser: 0, source: 'member', exitSettlement: false, dropAfterCommit: 'cashout' })
    await page.select(10); await page.api.sdk.settle([{ type: 'credit', amount: 2.25 }]); await page.event('pagehide')
    assert.equal(server.balance(), 102); assert.equal(page.journal().pending.kind, 'refund')
    const requestId = page.journal().pending.id
    const next = await setup(game, server, { storage: page.storage })
    assert.equal(server.balance(), 102); assert.equal(server.transactions(), 2); assert.equal(next.journal(), null)
    assert.equal(next.calls[0].requestId, requestId); assert.equal(next.balance(), 0)
    assert.equal(JSON.parse(next.storage.get(fractionKey(game))!)[member.id].amount, 0.25)
  })
}
