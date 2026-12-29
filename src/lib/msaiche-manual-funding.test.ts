import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { depositMsaicheCoins, returnMsaicheCoins } from './msaiche-wallet.server.ts'
import { settleLocalCoins } from './local-coin-settlement.server.ts'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'

const { JSDOM, VirtualConsole } = createRequire(import.meta.url)('jsdom')
const KEY = 'ucg-msaiche-wallet-v1', BALANCE = 'game-adventure-coin-balance'
const member = { id: 'msaiche-isolated-test-member', displayName: '隔离测试会员' }
const walletSource = fs.readFileSync(new URL('../../public/arcade-msaiche/wallet.js', import.meta.url), 'utf8')
const localSource = fs.readFileSync(new URL('../../public/shared/local-member-wallet.js', import.meta.url), 'utf8')
async function drain() {
  // Native payout and pending-exit waits cross timer tasks, not just microtasks.
  for (let i = 0; i < 4; i++) await new Promise(resolve => setTimeout(resolve, 2))
  for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve))
}

// The only backend is in-memory SQLite running the real receipt handlers.
function backend(t: TestContext, initialBalance = 5000) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE members(id TEXT PRIMARY KEY,coin_balance INTEGER,updated_at TEXT,is_vip INTEGER DEFAULT 0);
    CREATE TABLE member_coin_transactions(member_id TEXT,amount INTEGER,balance_after INTEGER,reason TEXT,idempotency_key TEXT,UNIQUE(member_id,idempotency_key));`)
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
    tail = result.catch(() => {}); return result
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

async function setup(t: TestContext, server: ReturnType<typeof backend>, options: {
  browser?: number; signedIn?: boolean; storage?: Map<string, string>; record?: unknown;
  dropAfterCommit?: string; rejectBeforeCommit?: string; deferAccount?: boolean; deferPost?: string;
  wrongMember?: boolean; rejectCommand?: boolean; rejectAccount?: boolean;
} = {}) {
  const virtualConsole = new VirtualConsole()
  let navigations = 0
  virtualConsole.on('jsdomError', (error: Error) => {
    if (/Not implemented: navigation/.test(error.message)) navigations++
    else throw error
  })
  const dom = new JSDOM(fs.readFileSync(new URL('../../public/arcade-msaiche/index.html', import.meta.url), 'utf8'), { url: 'http://fixture.test/arcade-msaiche/', runScripts: 'outside-only', virtualConsole })
  const win = dom.window
  t.after(() => win.close())
  for (const dialog of win.document.querySelectorAll('dialog')) {
    dialog.showModal = function () { this.open = true }
    dialog.close = function () { this.open = false; this.dispatchEvent(new win.Event('close')) }
  }
  const storage = options.storage ?? new Map<string, string>()
  if (!storage.has(BALANCE)) storage.set(BALANCE, String(options.browser ?? 5000))
  if (options.record !== undefined) storage.set(KEY, JSON.stringify(options.record))
  Object.defineProperty(win, 'localStorage', { value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, String(value)),
    removeItem: (key: string) => storage.delete(key),
    key: (i: number) => [...storage.keys()][i] ?? null,
    get length() { return storage.size },
  } })
  win.AbortSignal = AbortSignal
  let now = 10000, sessionHeld = false, input = 0, accountReads = 0
  Object.defineProperty(win.performance, 'now', { value: () => now })
  const native: Record<string, any> = { msaicheCredit: 0, msaicheBetTotal: 0, msaicheWin: 0, msaicheActive: false, msaicheCollect: false, msaichePaying: false, msaicheBooting: false }
  const commands: Record<string, any>[] = []
  Object.defineProperty(native, 'msaicheInput', {
    get: () => input,
    set: value => { input = value; if (value & (1 << 14)) native.msaicheCredit %= 10 },
  })
  Object.defineProperty(native, 'msaicheWalletCommand', { set: value => {
    commands.push(value)
    const ok = !options.rejectCommand && value.before === native.msaicheCredit
    if (ok) native.msaicheCredit += value.delta
    native.msaicheWalletAck = { seq: value.seq, ok }
  } })
  win.Module = native
  win.UcgCoinTrial = { allowed: () => true, check: () => true, consume: () => true }
  win.UcgMemberAccess = { check: async () => ({ member: null }) }
  let coinTail: Promise<unknown> = Promise.resolve(), browserGate: Promise<void> | null = null
  Object.defineProperty(win.navigator, 'locks', { value: { request: (name: string, arg: any, callback?: any) => {
    const run = () => (callback || arg)({})
    if (name === 'ucg-msaiche-session') {
      sessionHeld = true; return Promise.resolve(run()).finally(() => { sessionHeld = false })
    }
    const result = coinTail.then(async () => { if (browserGate) await browserGate; return run() }); coinTail = result.catch(() => {}); return result
  } } })
  const calls: Record<string, any>[] = []
  let drop = options.dropAfterCommit, reject = options.rejectBeforeCommit
  let releaseAccount: (() => void) | undefined, releasePost: (() => void) | undefined
  const accountGate = options.deferAccount ? new Promise<void>(resolve => { releaseAccount = resolve }) : Promise.resolve()
  const postGate = options.deferPost ? new Promise<void>(resolve => { releasePost = resolve }) : Promise.resolve()
  win.fetch = async (url: string, init?: any) => {
    if (init?.method !== 'POST') {
      accountReads++; await accountGate
      if (options.rejectAccount) throw Error('simulated account request failure')
      return { ok: true, json: async () => ({ member: options.signedIn === false ? null : { ...member, id: options.wrongMember ? 'another-member' : member.id, coinBalance: server.balance() } }) }
    }
    const body = JSON.parse(init.body), kind = url === '/api/local-coin-settlement' ? 'net' : body.action
    calls.push({ url, ...body, keepalive: init.keepalive })
    if (reject === kind) { reject = undefined; throw Error('simulated connection failure before commit') }
    let result: unknown
    try {
      if (body.expectedMember !== member.id) throw Error('账号已切换')
      if (kind === 'net') result = await settleLocalCoins(server.db, member.id, body)
      else if (kind === 'deposit') result = await depositMsaicheCoins(server.db, member, body.requestId, body.count)
      else if (kind === 'cashout') result = await returnMsaicheCoins(server.db, member, body.requestId, body.tickets, body.count)
      else throw Error(`Unexpected request: ${kind}`)
    } catch (error) { return { ok: false, status: 409, json: async () => ({ error: (error as Error).message }) } }
    if (options.deferPost === kind) await postGate
    if (drop === kind) { drop = undefined; throw Error('simulated response loss after commit') }
    return { ok: true, status: 200, json: async () => result }
  }
  // Accelerate native polling/payout waits, never the actual wallet logic.
  const realTimeout = win.setTimeout.bind(win)
  win.setTimeout = (fn: Function, ms: number) => realTimeout(fn, Math.min(ms, 1))
  ;(win as any).UcgMemberAccess={check:async()=>options.signedIn===false?null:{...member,coinBalance:server.balance()}}
  win.eval(fs.readFileSync(new URL('../../public/shared/browser-only-coins.js',import.meta.url),'utf8'))
  win.document.dispatchEvent(new win.Event('DOMContentLoaded'))
  win.eval(localSource)
  win.eval(walletSource)
  await drain()
  const node = (id: string) => win.document.getElementById(id)
  return {
    win, native, storage, calls, commands, node, api: win.MsaicheWallet,
    sessionHeld: () => sessionHeld, accountReads: () => accountReads, navigations: () => navigations,
    balance: () => Number(storage.get(BALANCE)), journal: () => JSON.parse(storage.get(KEY) || 'null'),
    async click(id: string, detail = 0) { node(id).dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail })); await drain() },
    async source(value: string) { node('coin-source').value = value; node('coin-source').dispatchEvent(new win.Event('change', { bubbles: true })); await drain() },
    async select(amount: number) { node('coin-amount').value = String(amount); node('paid-coin').click(); await drain() },
    async event(name: string) { win.dispatchEvent(new win.Event(name)); await drain() },
    async frame() { now += 1000; win.MsaicheWallet.frame(); await drain() },
    async releaseAccount() { releaseAccount?.(); await drain() },
    async releasePost() { releasePost?.(); await drain() },
    holdBrowserLock() { browserGate = new Promise<void>(() => {}) },
  }
}

test('msaiche entry, native frames, coin-pool clicks and account events never deposit automatically', async t => {
  const server = backend(t), page = await setup(t, server)
  assert.equal(page.node('funding-dialog').open, true)
  page.node('funding-dialog').close()
  await page.click('coin-pool', 1); await page.click('coin-pool', 2)
  page.node('coin-pool').dispatchEvent(new page.win.MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }))
  for (let i = 0; i < 50; i++) await page.frame()
  assert.equal(page.accountReads(), 0)
  await page.event('ucg-member-access-changed')
  assert.equal(page.node('funding-dialog').open, true)
  assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000)
  assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal(), null); assert.equal(page.calls.length, 0)
})

test('msaiche native amount choices are exactly 1/10/100/999 and changing one does not fund', async t => {
  const server = backend(t), page = await setup(t, server)
  assert.deepEqual([...page.node('coin-amount').options].map((option: any) => Number(option.value)), [1, 10, 100, 999])
  page.node('coin-amount').value = '999'; page.node('coin-amount').dispatchEvent(new page.win.Event('change', { bubbles: true }))
  page.node('funding-dialog').close(); await drain()
  assert.equal(page.balance(), 5000); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.calls.length, 0)
})

test('msaiche each explicit browser denomination transfers only that quantity and refunds all unchanged credit', async t => {
  const server = backend(t), page = await setup(t, server); let total = 0
  for (const amount of [1, 10, 100, 999]) {
    await page.select(amount); total += amount
    assert.equal(page.native.msaicheCredit, total); assert.equal(page.balance(), 5000 - total)
    assert.equal(server.balance(), 5000); assert.equal(page.journal().source, 'browser')
  }
  await page.api.cashout(); await drain()
  assert.equal(page.native.msaicheCredit, 0); assert.equal(page.balance(), 5000); assert.equal(page.journal(), null)
  assert.equal(page.calls.length, 0)
})

test('msaiche each member selection uses real deposit receipts rather than deferred net debit', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 0 }); let total = 0
  await page.source('member')
  for (const amount of [1, 10, 100, 999]) {
    await page.select(amount); total += amount
    assert.equal(page.native.msaicheCredit, total); assert.equal(server.balance(), 5000 - total)
    assert.notEqual(page.journal().offlineMember, true)
  }
  const tickets = page.calls.filter(call => call.action === 'deposit').map(call => call.requestId)
  await page.api.cashout(); await drain()
  assert.equal(server.balance(), 5000); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal(), null)
  assert.deepEqual(page.calls.filter(call => call.action === 'deposit').map(call => call.count), [1, 10, 100, 999])
  assert.deepEqual(page.calls.find(call => call.action === 'cashout')!.tickets, tickets)
  assert.equal(page.calls.some(call => call.url === '/api/local-coin-settlement'), false)
  assert.equal(server.transactions(), 5)
})

test('msaiche absent, invalid and out-of-range direct requests cannot reserve funds', async t => {
  const server = backend(t), page = await setup(t, server)
  for (const value of [undefined, 0, -1, 2, 1.5, 1000, NaN, Infinity]) await page.api.fund(value)
  assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000); assert.equal(page.native.msaicheCredit, 0)
  assert.equal(page.journal(), null); assert.equal(page.calls.length, 0)
})

test('msaiche short browser funds stay separate from member funds until spent and explicitly funded again', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 7 })
  await page.select(10)
  assert.equal(page.native.msaicheCredit, 7); assert.equal(page.balance(), 0); assert.equal(server.balance(), 100)
  await page.select(10)
  assert.equal(page.native.msaicheCredit, 7); assert.equal(server.balance(), 100)
  page.native.msaicheCredit = 0; await page.frame()
  assert.equal(server.balance(), 100); assert.equal(page.native.msaicheCredit, 0)
  await page.select(10)
  assert.equal(server.balance(), 100); assert.equal(page.native.msaicheCredit, 0)
  await page.source('member'); await page.select(10)
  assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 10); assert.equal(page.journal().source, 'member')
})

test('msaiche a short member balance transfers only the available coins', async t => {
  const server = backend(t, 7), page = await setup(t, server, { browser: 0 })
  await page.source('member')
  await page.select(999)
  assert.equal(server.balance(), 0); assert.equal(page.native.msaicheCredit, 7); assert.equal(page.balance(), 0)
  await page.api.cashout(); assert.equal(server.balance(), 7)
})

test('msaiche account still loading does not block browser funding or reset its session on response', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100, deferAccount: true })
  await page.select(10)
  assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 10)
  await page.releaseAccount()
  assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 10); assert.equal(page.journal().source, 'browser')
  assert.equal(page.calls.length, 0)
})

test('msaiche duplicate confirmations during the same transfer cannot debit twice', async t => {
  for (const browser of [1000, 0]) {
    const server = backend(t, 1000), page = await setup(t, server, { browser })
    await page.source(browser ? 'browser' : 'member')
    await Promise.all([page.api.fund(100), page.api.fund(100)])
    assert.equal(page.native.msaicheCredit, 100)
    assert.equal(page.balance(), browser ? 900 : 0); assert.equal(server.balance(), browser ? 1000 : 900)
    assert.equal(page.commands.filter(command => command.delta > 0).length, 1)
  }
})

test('msaiche active spins, collect, pending wins and payout prevent fund and cashout', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100 })
  await page.select(10)
  for (const key of ['msaicheActive', 'msaicheCollect', 'msaicheWin', 'msaichePaying']) {
    page.native[key] = key === 'msaicheWin' ? 5 : true
    await page.api.fund(10); await page.api.cashout()
    assert.equal(page.native.msaicheCredit, 10); assert.equal(page.balance(), 90)
    page.native[key] = key === 'msaicheWin' ? 0 : false
  }
  page.native.msaicheBetTotal = 1; await page.api.cashout()
  assert.equal(page.balance(), 90); assert.equal(page.journal().refund, undefined)
})

test('msaiche losing all native credit never invokes another browser or member deposit', async t => {
  for (const browser of [100, 0]) {
    const server = backend(t, 100), page = await setup(t, server, { browser })
    await page.source(browser ? 'browser' : 'member')
    await page.select(10); page.native.msaicheCredit = 0
    for (let i = 0; i < 40; i++) await page.frame()
    await page.event('ucg-member-access-changed')
    assert.equal(page.native.msaicheCredit, 0); assert.equal(page.balance(), browser ? 90 : 0)
    assert.equal(server.balance(),100); assert.equal(page.calls.filter(call => call.action === 'deposit').length,0)
  }
})

test('msaiche forced browser exit refunds the latest native checkpoint once', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100 })
  await page.select(10); page.native.msaicheCredit = 13; await page.frame()
  await page.event('pagehide'); await page.event('pagehide')
  assert.equal(page.balance(), 103); assert.equal(page.journal(), null); assert.equal(page.sessionHeld(), false)
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(next.balance(), 103); assert.equal(next.native.msaicheCredit, 0); assert.equal(next.calls.length, 0)
})

test('msaiche a member deposit response lost after commit recovers its original receipt without a second debit', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, dropAfterCommit: 'deposit' })
  await page.source('member')
  await page.select(10)
  assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 0)
  const pending = page.journal().deposit.id
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(next.native.msaicheCredit, 0); assert.equal(server.balance(), 100); assert.equal(next.journal(), null)
  assert.equal(next.calls.find(call => call.action === 'deposit')!.requestId, pending); assert.equal(server.transactions(), 2)
})

test('msaiche a pending deposit with no server commit remains recoverable under the original request', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, rejectBeforeCommit: 'deposit' })
  await page.source('member')
  await page.select(10)
  assert.equal(server.balance(), 100); const pending = page.journal().deposit.id
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(server.balance(), 100); assert.equal(next.journal(), null)
  assert.equal(next.calls.find(call => call.action === 'deposit')!.requestId, pending)
})

test('msaiche definite insufficient-member response removes an unpaid pending deposit', async t => {
  const server = backend(t, 0), page = await setup(t, server, { browser: 0 })
  await page.source('member')
  await page.select(10)
  assert.equal(server.balance(), 0); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal(), null)
  assert.equal(server.transactions(), 0)
})

test('msaiche a committed refund with a lost response is not credited twice on reentry', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, dropAfterCommit: 'cashout' })
  await page.source('member')
  await page.select(10); page.native.msaicheCredit = 12; await page.frame(); await page.api.cashout()
  assert.equal(server.balance(), 102); const request = page.journal().refund.id
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(server.balance(), 102); assert.equal(server.transactions(), 2); assert.equal(next.journal(), null)
  assert.equal(next.calls.find(call => call.action === 'cashout')!.requestId, request)
})

test('msaiche pagehide waits for a member deposit response before settling the same receipt', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, deferPost: 'deposit' })
  await page.source('member')
  await page.select(10); assert.equal(server.balance(), 90)
  const request = page.journal().deposit.id
  await page.event('pagehide'); assert.equal(page.sessionHeld(), true)
  await page.releasePost()
  assert.equal(server.balance(), 100); assert.equal(page.journal(), null); assert.equal(page.sessionHeld(), false)
  assert.equal(server.transactions(), 2); assert.deepEqual(page.calls.find(call => call.action === 'cashout')!.tickets, [request])
})

test('msaiche pagehide waits for an in-flight refund and cannot replay it with a new request', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, deferPost: 'cashout' })
  await page.source('member')
  await page.select(10)
  const pending = page.api.cashout(); await drain()
  assert.equal(server.balance(), 100); const request = page.journal().refund.id
  await page.event('pagehide'); assert.equal(page.sessionHeld(), true)
  await page.releasePost(); await pending; await drain()
  assert.equal(server.balance(), 100); assert.equal(server.transactions(), 2); assert.equal(page.journal(), null)
  assert.equal(page.sessionHeld(), false); assert.ok(page.calls.filter(call => call.action === 'cashout').every(call => call.requestId === request))
})

for (const [phase, balance] of [['prepared', 100], ['prepared', 90], ['paid', 90]] as const) {
  test(`msaiche old browser deposit ${phase}/${balance} reconciles without double credit`, async t => {
    const server = backend(t)
    const record = { id: crypto.randomUUID(), source: 'browser', credit: 0, receipts: [], deposit: { id: crypto.randomUUID(), requested: 10, amount: 10, before: 100, phase } }
    const page = await setup(t, server, { browser: balance, record })
    assert.equal(page.balance(), 100); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal(), null); assert.equal(page.calls.length, 0)
  })
}

test('msaiche an acknowledged native failure preserves already paid browser funds for reentry refund', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100, rejectCommand: true })
  await page.select(10)
  assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal().deposit.phase, 'paid')
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(next.balance(), 100); assert.equal(next.journal(), null); assert.equal(next.native.msaicheCredit, 0)
})

test('msaiche reentry returns previous credit when an added browser deposit never acquired the balance lock', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 500 })
  await page.select(100)
  assert.equal(page.balance(), 400); assert.equal(page.native.msaicheCredit, 100)
  page.holdBrowserLock(); await page.select(10)
  assert.equal(page.journal().credit, 100); assert.equal(page.journal().deposit.phase, 'prepared')
  assert.equal(page.journal().deposit.amount, 0); assert.equal(page.journal().deposit.before, undefined)
  page.win.close()
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(next.balance(), 500); assert.equal(next.journal(), null); assert.equal(next.native.msaicheCredit, 0)
  assert.equal(server.balance(), 5000); assert.equal(page.calls.length + next.calls.length, 0)
})

test('msaiche historical offlineMember journal settles only its net amount before the new manual session', async t => {
  const server = backend(t, 100), ticket = crypto.randomUUID()
  const record = { id: crypto.randomUUID(), source: 'member', memberId: member.id, offlineMember: true, baseMemberBalance: 100, receipts: [ticket], localDeposits: { [ticket]: { amount: 10, balance: 90 } }, credit: 7 }
  const page = await setup(t, server, { browser: 0, record })
  await page.source('member')
  assert.equal(server.balance(), 97); assert.equal(page.journal(), null); assert.equal(page.native.msaicheCredit, 0)
  assert.equal(page.calls.length, 1); assert.equal(page.calls[0].url, '/api/local-coin-settlement'); assert.equal(page.calls[0].delta, -3)
  await page.select(10)
  assert.equal(server.balance(), 87); assert.notEqual(page.journal().offlineMember, true)
  assert.equal(page.calls.at(-1)!.action, 'deposit')
})

test('msaiche a lost historical net-settlement response retries the same request once', async t => {
  const server = backend(t, 100), ticket = crypto.randomUUID()
  const record = { id: crypto.randomUUID(), source: 'member', memberId: member.id, offlineMember: true, baseMemberBalance: 100, receipts: [ticket], localDeposits: { [ticket]: { amount: 10, balance: 90 } }, credit: 7 }
  const page = await setup(t, server, { browser: 0, record, dropAfterCommit: 'net' })
  await page.source('member')
  assert.equal(server.balance(), 97); const request = page.journal().refund.id
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(server.balance(), 97); assert.equal(server.transactions(), 1); assert.equal(next.journal(), null); assert.equal(next.calls[0].requestId, request)
})

test('msaiche restoring a different member preserves the original journal and never settles to the wrong account', async t => {
  const server = backend(t, 100), ticket = crypto.randomUUID()
  await depositMsaicheCoins(server.db, member, ticket, 10)
  const record = { id: crypto.randomUUID(), source: 'member', memberId: member.id, receipts: [ticket], credit: 10 }
  const page = await setup(t, server, { browser: 0, record, wrongMember: true })
  await page.source('member')
  assert.equal(server.balance(), 90); assert.equal(page.journal().memberId, member.id); assert.equal(page.calls.length, 0)
  assert.match(page.node('status').textContent, /原|账号|会员/)
})

test('msaiche explicit exit is blocked during a spin, pending bet, collect or unpaid win', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100 })
  await page.select(10)
  for (const key of ['msaicheActive', 'msaicheCollect', 'msaicheWin', 'msaicheBetTotal', 'msaichePaying']) {
    page.native[key] = ['msaicheWin', 'msaicheBetTotal'].includes(key) ? 5 : true
    await page.api.exit()
    assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 10)
    assert.equal(page.api.state().closing, false); assert.equal(page.sessionHeld(), true); assert.equal(page.navigations(), 0)
    assert.equal(page.journal().refund, undefined)
    page.native[key] = ['msaicheWin', 'msaicheBetTotal'].includes(key) ? 0 : false
  }
})

test('msaiche explicit idle exit returns money before releasing the session and requesting navigation', async t => {
  for (const browser of [100, 0]) {
    const server = backend(t, 100), page = await setup(t, server, { browser })
    await page.source(browser ? 'browser' : 'member')
    await page.select(10); await page.api.exit(); await drain()
    assert.equal(page.balance(), browser); assert.equal(server.balance(), 100); assert.equal(page.native.msaicheCredit, 0)
    assert.equal(page.journal(), null); assert.equal(page.sessionHeld(), false); assert.equal(page.api.state().closing, true)
    assert.equal(page.navigations(), 1)
    await page.event('pagehide')
    assert.equal(page.balance(), browser); assert.equal(server.balance(), 100)
  }
})

test('msaiche failed explicit member exit retains the receipt and session without navigating', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0, rejectBeforeCommit: 'cashout' })
  await page.source('member')
  await page.select(10); await page.api.exit(); await drain()
  assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 0)
  assert.ok(page.journal().refund.id); assert.equal(page.sessionHeld(), true); assert.equal(page.api.state().closing, false)
  assert.equal(page.navigations(), 0)
  const request = page.journal().refund.id
  await page.api.exit(); await drain()
  assert.equal(server.balance(), 100); assert.equal(page.journal(), null); assert.equal(page.navigations(), 1)
  assert.ok(page.calls.filter(call => call.action === 'cashout').every(call => call.requestId === request))
})

test('msaiche browser capacity refusal preserves the full refund checkpoint for later recovery', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 999999 })
  await page.select(10); page.native.msaicheCredit = 20; await page.frame(); await page.api.cashout()
  assert.equal(page.balance(), 999989); assert.equal(page.journal().refund.amount, 20)
  assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal().refund.phase, 'cleared')
  page.storage.set(BALANCE, '999900')
  const next = await setup(t, server, { storage: page.storage })
  assert.equal(next.balance(), 999920); assert.equal(next.journal(), null); assert.equal(next.native.msaicheCredit, 0)
})

test('msaiche failed account lookup reports failure while browser funds remain usable manually', async t => {
  const server = backend(t), page = await setup(t, server, { browser: 100, rejectAccount: true })
  assert.equal(page.node('member-coins').textContent, '账号连接失败')
  assert.equal(page.node('funding-dialog').open, true)
  await page.select(10)
  assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 10)
  assert.equal(page.journal().source, 'browser'); assert.equal(page.calls.length, 0); assert.equal(server.balance(), 5000)
})

test('msaiche defaults to browser coins even when only the member wallet has funds', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 0 })
  assert.equal(page.node('coin-source').value, 'browser')
  assert.deepEqual([...page.node('coin-source').options].map((o: any) => o.value), ['browser', 'member'])
  await page.select(10)
  assert.equal(server.balance(), 100); assert.equal(page.native.msaicheCredit, 0); assert.equal(page.journal(), null)
  assert.match(page.node('status').textContent, /浏览币不足/)
  await page.source('member'); await page.select(10)
  assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 10); assert.equal(page.balance(), 0)
})

test('msaiche source selection itself does nothing and confirmation returns both original sources exactly', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 100 })
  await page.select(10); page.native.msaicheCredit = 14; await page.frame()
  const previous = page.journal()
  await page.source('member'); page.node('funding-dialog').close(); await page.click('coin-pool')
  assert.deepEqual(page.journal(), previous); assert.equal(page.balance(), 90); assert.equal(server.balance(), 100)
  assert.equal(page.native.msaicheCredit, 14); assert.equal(page.calls.length, 0)
  await page.select(10)
  assert.equal(page.balance(), 104); assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 10)
  assert.equal(page.journal().source, 'member'); const receipt = page.journal().receipts[0]
  await page.source('browser')
  assert.equal(server.balance(), 90); assert.equal(page.balance(), 104)
  await page.select(1)
  assert.equal(server.balance(), 100); assert.equal(page.balance(), 103); assert.equal(page.native.msaicheCredit, 1)
  assert.equal(page.journal().source, 'browser')
  assert.deepEqual(page.calls.find(call => call.action === 'cashout')!.tickets, [receipt])
  assert.equal(server.transactions(), 2)
})

test('msaiche switching source requires idle native state before either wallet is changed', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 100 })
  await page.select(10); const previous = page.journal(); await page.source('member')
  for (const key of ['msaicheActive', 'msaicheCollect', 'msaicheWin', 'msaicheBetTotal', 'msaichePaying']) {
    page.native[key] = ['msaicheWin', 'msaicheBetTotal'].includes(key) ? 5 : true
    await page.api.fund(10)
    assert.deepEqual(page.journal(), previous); assert.equal(page.balance(), 90); assert.equal(server.balance(), 100)
    assert.equal(page.native.msaicheCredit, 10); assert.equal(page.calls.length, 0)
    page.native[key] = ['msaicheWin', 'msaicheBetTotal'].includes(key) ? 0 : false
  }
})

test('msaiche a zero target balance preserves the current source in both switching directions', async t => {
  const emptyMember = backend(t, 0), browserPage = await setup(t, emptyMember, { browser: 100 })
  await browserPage.select(10); const browserRecord = browserPage.journal()
  await browserPage.source('member'); await browserPage.select(10)
  assert.deepEqual(browserPage.journal(), browserRecord); assert.equal(browserPage.balance(), 90)
  assert.equal(browserPage.native.msaicheCredit, 10); assert.equal(emptyMember.balance(), 0); assert.equal(browserPage.calls.length, 0)
  const server = backend(t, 100), memberPage = await setup(t, server, { browser: 0 })
  await memberPage.source('member'); await memberPage.select(10); const memberRecord = memberPage.journal()
  await memberPage.source('browser'); await memberPage.select(10)
  assert.deepEqual(memberPage.journal(), memberRecord); assert.equal(memberPage.balance(), 0)
  assert.equal(memberPage.native.msaicheCredit, 10); assert.equal(server.balance(), 90); assert.equal(memberPage.calls.length, 1)
})

test('msaiche guests cannot select member funds or make a source change withdraw their browser credit', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 100, signedIn: false })
  assert.equal(page.node('coin-source').querySelector('[value="member"]').disabled, true)
  await page.select(10); const previous = page.journal()
  await page.source('member')
  assert.equal(page.node('paid-coin').disabled, true); assert.match(page.node('funding-source-status').textContent, /未登录|请登录/)
  await page.api.fund(10)
  assert.deepEqual(page.journal(), previous); assert.equal(page.balance(), 90); assert.equal(page.native.msaicheCredit, 10)
  assert.equal(server.balance(), 100); assert.equal(page.calls.length, 0)
  await page.source('browser'); await page.select(1); assert.equal(page.balance(), 89)
})

test('msaiche a failed original-source refund prevents the destination deposit', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 50, rejectBeforeCommit: 'cashout' })
  await page.source('member'); await page.select(10); const ticket = page.journal().receipts[0]
  await page.source('browser'); await page.select(10)
  assert.equal(page.balance(), 50); assert.equal(server.balance(), 90); assert.equal(page.native.msaicheCredit, 0)
  assert.equal(page.journal().source, 'member'); assert.deepEqual(page.journal().receipts, [ticket])
  assert.ok(page.journal().refund.id); assert.equal(page.calls.filter(c => c.action === 'deposit').length, 1)
  await page.api.cashout(); await page.select(10)
  assert.equal(server.balance(), 100); assert.equal(page.balance(), 40); assert.equal(page.journal().source, 'browser')
})

test('msaiche leaving during a source-switch refund never starts a new destination deposit', async t => {
  const server = backend(t, 100), page = await setup(t, server, { browser: 50, deferPost: 'cashout' })
  await page.source('member'); await page.select(10)
  await page.source('browser'); await page.select(10)
  assert.equal(server.balance(), 100); assert.equal(page.api.state().busy, true)
  await page.event('pagehide'); await page.releasePost()
  assert.equal(page.balance(), 50); assert.equal(server.balance(), 100); assert.equal(page.native.msaicheCredit, 0)
  assert.equal(page.journal(), null); assert.equal(page.sessionHeld(), false)
  assert.equal(page.calls.filter(c => c.action === 'deposit').length, 1)
})

test('msaiche the visible amount affordance reopens funding without resetting the source or charging', async t => {
  const server = backend(t), page = await setup(t, server)
  assert.match(page.node('coin-pool').textContent, /＋投币/)
  assert.equal(page.node('coin-pool').getAttribute('aria-controls'), 'funding-dialog')
  await page.source('member'); page.node('funding-dialog').close()
  await page.click('coin-pool')
  assert.equal(page.node('funding-dialog').open, true); assert.equal(page.node('coin-source').value, 'member')
  assert.equal(page.balance(), 5000); assert.equal(server.balance(), 5000); assert.equal(page.journal(), null)
})
