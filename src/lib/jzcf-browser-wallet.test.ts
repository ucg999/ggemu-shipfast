import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browserShared, browserFixture, flushTurns, journalKey, balanceKey, deferred } from './fixtures/jzcf-browser-wallet.ts'

function seed(source: 'browser' | 'member' = 'browser', credit = 100, extra = {}) { return { id: crypto.randomUUID(), source, memberId: source === 'member' ? 'fixture-member' : null, credit, invested: credit, receipts: [], ...extra } }
test('paid round survives homepage recovery and a failed replacement without an extra fee', async () => {
  const shared = browserShared(), game = browserFixture(shared)
  await flushTurns()
  await game.wallet.fund(100)
  const slots = new Map<number, unknown>()
  game.context.indexedDB = { open() {
    const req:any = {result:{close(){}, transaction(){
      const tx:any = {objectStore:()=>({
        put(value:unknown, slot:number){slots.set(slot,structuredClone(value));return {}},
        get(slot:number){return {result:structuredClone(slots.get(slot))}}
      })}
      queueMicrotask(()=>tx.oncomplete())
      return tx
    }}}
    queueMicrotask(()=>req.onsuccess())
    return req
  }}
  const frame = { ...game.state, credit: 92, bet: 8, pending: 8, phase: 'idle' }
  game.context.window.JzcfPlayer = { captureRound: async () => ({ data: 'test-state', hash: 'a'.repeat(64), state: frame }) }
  await Promise.all([game.wallet.saveRound(), game.wallet.saveRound()])
  const first = shared.row().round
  assert.equal(first.credit, 92)
  assert.equal(shared.balance(), 890)
  shared.setFault(key => { if (key === balanceKey) throw Error('write failed') })
  await game.wallet.saveRound()
  shared.setFault(null)
  assert.deepEqual(shared.row().round, first)
  assert.equal(shared.row().roundChange, null)
  assert.equal(shared.balance(), 890)
  game.event('pagehide')
  await flushTurns()
  await game.journal.recoverAbandoned()
  assert.deepEqual(shared.row().round, first)
  assert.equal(shared.balance(), 890)
})

test('a transient invalid payout frame can finish without enabling inputs or committing an invalid credit', async () => {
  const shared = browserShared(), game = browserFixture(shared)
  await flushTurns()
  await game.wallet.fund(100)
  const state = game.state, module = game.context.Module
  Object.assign(state, { frame: 5000, active: true, idle: false, collect: false, win: 74 })
  game.wallet.frame()
  Object.assign(state, { frame: 5001, valid: false, credit: -1, fault: 0 })
  game.event('game-adventure-coin-balance-change')
  game.wallet.frame()
  assert.equal(module.jzcfWalletHold, false)
  assert.equal(game.wallet.canPlay(), false)
  assert.equal(game.wallet.canAction('cashout'), false)
  assert.equal(shared.row().credit, 100)
  Object.assign(state, { frame: 5002, valid: true, win: 0, credit: 174, idle: true, active: false })
  await game.wallet.cashout()
  assert.equal(shared.balance(), 1074)
  assert.equal(shared.row(), null)
})

test('a native fault or prolonged invalid balance still holds the machine', async () => {
  const shared = browserShared(), game = browserFixture(shared)
  await flushTurns()
  await game.wallet.fund(100)
  Object.assign(game.state, { frame: 5000, active: true, idle: false, collect: false, win: 74 })
  game.wallet.frame()
  Object.assign(game.state, { frame: 5001, valid: false, fault: 8, credit: -1 })
  game.wallet.frame()
  assert.equal(game.context.Module.jzcfWalletHold, true)
  Object.assign(game.state, { frame: 5031, fault: 0 })
  game.wallet.frame()
  assert.equal(game.context.Module.jzcfWalletHold, true)
  assert.equal(shared.row().credit, 100)
})

test('mutable native ACK cannot double the durable credit or pagehide refund', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  await f.wallet.fund(100)
  assert.equal(s.balance(), 900); assert.equal(f.state.credit, 100); assert.equal(s.row().credit, 100)
  f.event('pagehide'); await flushTurns()
  assert.equal(s.balance(), 1000); assert.equal(s.row(), null)
})

test('browser transfer and original-source return conserve coins before member funding', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); await f.wallet.fund(100)
  f.elements.get('coin-source').value = 'member'; await f.wallet.fund(10)
  assert.equal(s.balance(), 1000); assert.equal(f.account!.coinBalance, 990); assert.equal(f.state.credit, 10); assert.equal(s.row().source, 'member')
  await f.wallet.cashout(); assert.equal(f.account!.coinBalance, 1000); assert.equal(s.row(), null)
})

test('source with no funds leaves old source and native credits intact', async () => {
  const s = browserShared(), f = browserFixture(s, { member: { id: 'fixture-member', coinBalance: 0 } }); await flushTurns(); await f.wallet.fund(100)
  f.elements.get('coin-source').value = 'member'; await f.wallet.fund(10)
  assert.equal(s.balance(), 900); assert.equal(f.state.credit, 100); assert.equal(s.row().source, 'browser'); assert.equal(f.requests.length, 0)
})

test('same-origin browser lock serializes balance changes and second game/recovery cannot enter live session', async () => {
  const s = browserShared(50), first = browserFixture(s); await flushTurns()
  const gate = deferred<void>(), locked = s.locks.request('ggemu-browser-coins', async () => { await gate.promise; s.storage.setItem(balanceKey, '7') })
  const transfer = first.wallet.fund(100); await flushTurns(); assert.equal(first.commands.length, 0)
  const second = browserFixture(s); await flushTurns(); assert.equal(second.wallet.ready(), false)
  second.elements.get('status').textContent = '' // Core readiness must not erase a wallet lock failure.
  second.wallet.frame(); assert.match(second.elements.get('status').textContent, /另一个页面/)
  await second.journal.recoverAbandoned(); assert.equal(s.balance(), 50)
  gate.resolve(); await locked; await transfer
  assert.equal(s.balance(), 0); assert.equal(first.state.credit, 7); assert.equal(s.row().credit, 7)
  await first.wallet.cashout(); assert.equal(s.balance(), 7)
})

test('pagehide waits for pending member deposit before one idempotent cashout', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); f.elements.get('coin-source').value = 'member'
  const gate = deferred<void>(); f.beforePost(async body => { if (body.action === 'deposit') await gate.promise })
  const operation = f.wallet.fund(100); await flushTurns(); f.event('pagehide'); await flushTurns()
  assert(s.held.has('ucg-jzcf-session')); assert.equal(f.requests.filter(row => row.action === 'cashout').length, 0)
  gate.resolve(); await operation; await flushTurns()
  assert.equal(f.account!.coinBalance, 1000); assert.equal(s.balance(), 1000); assert.equal(s.row(), null); assert.equal(f.commands.length, 0)
  assert.equal(new Set(f.requests.filter(row => row.action === 'deposit').map(row => row.requestId)).size, 1)
})

test('pending browser deduction resumes once even after another tab changes the balance', async () => {
  const s = browserShared(73), f = browserFixture(s, { wallet: false })
  s.storage.setItem(journalKey, JSON.stringify(seed('browser', 20, { deposit: { id: crypto.randomUUID(), amount: 10, requested: 10, before: 100, phase: 'paid' } })))
  await f.journal.recoverHeld(); assert.equal(s.balance(), 103); assert.equal(s.row(), null)
  await f.journal.recoverHeld(); assert.equal(s.balance(), 103)
})

test('ambiguous legacy deduction preserves evidence without guessing a refund', async () => {
  const s = browserShared(73), f = browserFixture(s, { wallet: false })
  const record = seed('browser', 20, { deposit: { id: crypto.randomUUID(), amount: 10, requested: 10, before: 100, phase: 'prepared' } }); s.storage.setItem(journalKey, JSON.stringify(record))
  await assert.rejects(f.journal.recoverHeld(), /核对/); assert.equal(s.balance(), 73); assert.deepEqual(s.row(), record)
})

test('cleared browser refund and already-credited refund are each completed once', async () => {
  for (const phase of ['cleared', 'credited']) {
    const s = browserShared(phase === 'credited' ? 143 : 100), f = browserFixture(s, { wallet: false })
    s.storage.setItem(journalKey, JSON.stringify(seed('browser', 20, { refund: { id: crypto.randomUUID(), amount: 20, ...(phase === 'credited' ? { before: 100 } : {}), phase } })))
    await f.journal.recoverHeld(); assert.equal(s.balance(), phase === 'credited' ? 143 : 120); assert.equal(s.row(), null)
    await f.journal.recoverHeld(); assert.equal(s.balance(), phase === 'credited' ? 143 : 120)
  }
})

test('old asynchronous member return cannot clear or overwrite a new journal', async () => {
  const s = browserShared(), f = browserFixture(s, { wallet: false }), gate = deferred<any>()
  const old = seed('member', 20, { receipts: [crypto.randomUUID()], refund: { id: crypto.randomUUID(), amount: 20, phase: 'cleared' } })
  s.storage.setItem(journalKey, JSON.stringify(old)); const pending = f.journal.finishRefund(old, () => gate.promise)
  const newer = seed('browser', 30); s.storage.setItem(journalKey, JSON.stringify(newer)); gate.resolve({ balance: 1020 })
  await assert.rejects(pending, /变化/); assert.deepEqual(s.row(), newer); assert.equal(s.balance(), 1000)
})

test('journal write failure after browser deduction retains evidence and recovers exactly', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  let failed = false; s.setFault((key, value) => { if (!failed && key === journalKey && JSON.parse(value)?.deposit?.phase === 'paid') { failed = true; throw Error('quota') } })
  await f.wallet.fund(100); assert.equal(s.balance(), 900); assert.equal(f.state.credit, 0); assert(s.row().deposit)
  s.setFault(null); f.event('pagehide'); await flushTurns(); assert.equal(s.balance(), 1000); assert.equal(s.row(), null)
})

test('actual browser deduction is checked under lock against native 65535 capacity', async () => {
  const s = browserShared(10), f = browserFixture(s, { nativeCredit: 65520 }); await flushTurns()
  const gate = deferred<void>(), locked = s.locks.request('ggemu-browser-coins', async () => { await gate.promise; s.storage.setItem(balanceKey, '1000') })
  const operation = f.wallet.fund(1000); await flushTurns(); gate.resolve(); await locked; await operation
  assert.equal(s.balance(), 1000); assert.equal(f.state.credit, 65520); assert.equal(f.commands.length, 0)
})

test('256 member receipts stop further debits until the complete batch is returned', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); f.elements.get('coin-source').value = 'member'
  for (let i = 0; i < 256; i++) await f.wallet.fund(1)
  assert.equal(f.account!.coinBalance, 744); assert.equal(f.state.credit, 256); assert.equal(s.row().receipts.length, 256)
  await f.wallet.fund(1); assert.equal(f.account!.coinBalance, 744); assert.equal(f.requests.length, 256)
  await f.wallet.cashout(); assert.equal(f.account!.coinBalance, 1000); assert.equal(s.row(), null)
})

test('member transfer reserves requested capacity before a later account balance increase', async () => {
  const s = browserShared(), f = browserFixture(s, { nativeCredit: 65520, member: { id: 'fixture-member', coinBalance: 10 } }); await flushTurns(); f.elements.get('coin-source').value = 'member'
  f.beforePost(async () => { f.account!.coinBalance = 1000 })
  await f.wallet.fund(1000); assert.equal(f.account!.coinBalance, 10); assert.equal(f.state.credit, 65520); assert.equal(f.requests.length, 0)
})

test('browser partial balance can exactly fill the native limit without overcharging', async () => {
  const s = browserShared(15), f = browserFixture(s, { nativeCredit: 65520 }); await flushTurns()
  await f.wallet.fund(1000); assert.equal(s.balance(), 0); assert.equal(f.state.credit, 65535); assert.equal(s.row().credit, 65535)
})

test('failed balance write never grants native credits and can retire the unspent record', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  let failed = false; s.setFault(key => { if (!failed && key === balanceKey) { failed = true; throw Error('balance write blocked') } })
  await f.wallet.fund(100); assert.equal(s.balance(), 1000); assert.equal(f.state.credit, 0)
  s.setFault(null); f.event('pagehide'); await flushTurns(); assert.equal(s.balance(), 1000); assert.equal(s.row(), null)
})

test('persistent paid-marker failure preserves ambiguous evidence even if another tab restores the old balance', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  s.setFault((key, value) => { if (key === journalKey && JSON.parse(value)?.deposit?.phase === 'paid') throw Error('journal full') })
  await f.wallet.fund(100); assert.equal(s.balance(), 900); assert.equal(f.state.credit, 0)
  const evidence = s.row(); assert.equal(evidence.deposit.phase, 'prepared')
  s.setFault(null); s.storage.setItem(balanceKey, '1000')
  f.event('pagehide'); await flushTurns(); assert.equal(s.balance(), 1000); assert.deepEqual(s.row(), evidence)
})

test('credited-marker retry occurs under the same balance lock and cannot double-credit after other-tab spending', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); await f.wallet.fund(100)
  let failed = false; s.setFault((key, value) => { if (!failed && key === journalKey && JSON.parse(value)?.refund?.phase === 'credited') { failed = true; throw Error('journal write failed') } })
  await f.wallet.cashout(); assert.equal(s.balance(), 1000); assert.equal(f.state.credit, 0); assert.equal(s.row().refund.phase, 'credited')
  s.setFault(null); s.storage.setItem(balanceKey, '967'); f.event('pagehide'); await flushTurns()
  assert.equal(s.balance(), 967); assert.equal(s.row(), null)
})

test('browser-cap refusal keeps cleared native refund retryable after the user makes room', async () => {
  const s = browserShared(999999), f = browserFixture(s); await flushTurns(); await f.wallet.fund(100); f.state.credit = 300
  await f.wallet.cashout(); assert.equal(s.balance(), 999899); assert.equal(f.state.credit, 0); assert.equal(s.row().refund.phase, 'cleared')
  assert.equal(s.row().refund.before, undefined)
  s.storage.setItem(balanceKey, '999699'); await f.wallet.cashout(); assert.equal(s.balance(), 999999); assert.equal(s.row(), null)
})

test('old callbacks cannot overwrite a newer revision or resurrect a retired journal', async () => {
  const s = browserShared(), f = browserFixture(s, { wallet: false }), old = seed()
  s.storage.setItem(journalKey, JSON.stringify(old)); const newer = { ...old, credit: 130 }
  f.journal.saveJournal(newer)
  assert.throws(() => f.journal.saveJournal(old), /变化/); assert.throws(() => f.journal.clearJournal(old), /变化/)
  assert.equal(s.row().credit, 130); f.journal.clearJournal(newer)
  assert.throws(() => f.journal.saveJournal(old), /变化/); assert.equal(s.row(), null)
})

test('uncertain refund with a matching later balance does not guess or issue money again', async () => {
  for (const balance of [100, 120, 143]) {
    const s = browserShared(balance), f = browserFixture(s, { wallet: false }), row = seed('browser', 20, { refund: { id: crypto.randomUUID(), amount: 20, before: 100, phase: 'cleared' } })
    s.storage.setItem(journalKey, JSON.stringify(row)); await assert.rejects(f.journal.recoverHeld(), /核对/)
    assert.equal(s.balance(), balance); assert.deepEqual(s.row(), row)
  }
})

test('invalid receipt counts or oversized recovery cannot replace the last durable evidence', async () => {
  const s = browserShared(), f = browserFixture(s, { wallet: false }), row = seed('browser', 65530, { deposit: { id: crypto.randomUUID(), requested: 10, amount: 10, before: 1010, phase: 'paid' } })
  s.storage.setItem(journalKey, JSON.stringify(row)); await assert.rejects(f.journal.recoverHeld(), /超过/); assert.deepEqual(s.row(), row)
  const invalid = { ...row, receipts: Array.from({ length: 257 }, () => crypto.randomUUID()) }
  assert.throws(() => f.journal.saveJournal(invalid), /核对/); assert.deepEqual(s.row(), row)
})

test('native ACK with failed final journal commit stays frozen until recovery', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  s.setFault((key, value) => { const row = key === journalKey && JSON.parse(value); if (row?.credit === 100 && row.deposit === null && !row.refund) throw Error('commit blocked') })
  await f.wallet.fund(100); assert.equal(s.balance(), 900); assert.equal(f.state.credit, 100); assert.equal(s.row().deposit.phase, 'paid')
  assert.equal(f.wallet.canPlay(), false)
  s.setFault(null); f.event('pagehide'); await flushTurns(); assert.equal(s.balance(), 1000); assert.equal(s.row(), null)
})

test('refund preparation must be durable before repeated attempts can clear native winnings', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); await f.wallet.fund(100); f.state.credit = 300
  s.setFault((key, value) => { if (key === journalKey && JSON.parse(value)?.refund) throw Error('refund journal blocked') })
  await f.wallet.cashout(); await f.wallet.cashout()
  assert.equal(f.state.credit, 300); assert.equal(s.balance(), 900); assert.equal(s.row().refund, undefined)
  s.setFault(null); await f.wallet.cashout(); assert.equal(s.balance(), 1200); assert.equal(f.state.credit, 0); assert.equal(s.row(), null)
})

test('partial member response grants actual amount once and returns only its receipt', async () => {
  const s = browserShared(), f = browserFixture(s, { member: { id: 'fixture-member', coinBalance: 7 } }); await flushTurns(); f.elements.get('coin-source').value = 'member'
  await f.wallet.fund(1000); assert.equal(f.account!.coinBalance, 0); assert.equal(f.state.credit, 7); assert.equal(s.row().credit, 7); assert.equal(s.row().invested, 7)
  const receipt = s.row().receipts[0]; await f.wallet.cashout()
  assert.equal(f.account!.coinBalance, 7); assert.equal(s.balance(), 1000); assert.equal(f.requests[1].tickets[0], receipt); assert.equal(f.requests[1].count, 7)
})

test('lost successful member-deposit response retries its receipt and refunds once on pagehide', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); f.elements.get('coin-source').value = 'member'
  const original = f.context.fetch; let dropped = false
  f.context.fetch = async (url: string, init?: any) => { const response = await original(url, init); if (init?.method && JSON.parse(init.body).action === 'deposit' && !dropped) { dropped = true; throw Error('response lost') } return response }
  await f.wallet.fund(100); assert.equal(f.account!.coinBalance, 900); assert.equal(f.state.credit, 0); assert.equal(s.row().deposit.phase, 'prepared')
  f.event('pagehide'); await flushTurns()
  assert.equal(f.account!.coinBalance, 1000); assert.equal(s.row(), null); assert.equal(f.commands.length, 0)
  assert.equal(f.requests[0].requestId, f.requests[1].requestId); assert.equal(f.requests.filter(row => row.action === 'cashout').length, 1)
})

test('lost successful member-cashout response remains cleared and repeats the same refund ID', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); f.elements.get('coin-source').value = 'member'; await f.wallet.fund(100)
  const original = f.context.fetch; let dropped = false
  f.context.fetch = async (url: string, init?: any) => { const response = await original(url, init); if (init?.method && JSON.parse(init.body).action === 'cashout' && !dropped) { dropped = true; throw Error('response lost') } return response }
  await f.wallet.cashout(); assert.equal(f.account!.coinBalance, 1000); assert.equal(f.state.credit, 0); assert.equal(s.row().refund.phase, 'cleared')
  const refundId = s.row().refund.id; f.event('pagehide'); await flushTurns()
  assert.equal(f.account!.coinBalance, 1000); assert.equal(s.row(), null)
  assert(f.requests.filter(row => row.action === 'cashout').every(row => row.requestId === refundId)); assert.equal(f.returns.size, 1)
})

test('account switch while a deposit response is pending never assigns old balance to the new member', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns(); f.elements.get('coin-source').value = 'member'
  const original = f.context.fetch, gate = deferred<void>(); let switched = false
  f.context.fetch = async (url: string, init?: any) => {
    if (!init?.method && switched) return Response.json({ member: { id: 'second-member', coinBalance: 500 } })
    const response = await original(url, init); if (init?.method && JSON.parse(init.body).action === 'deposit') await gate.promise; return response
  }
  const funding = f.wallet.fund(100); await flushTurns(); switched = true; f.event('ucg-member-access-changed'); await flushTurns(); gate.resolve(); await funding
  assert.equal(f.wallet.memberId(), 'second-member'); assert.equal(f.elements.get('member-coins').textContent, '500'); assert.equal(f.wallet.canPlay(), false)
  assert.equal(s.row().memberId, 'fixture-member'); assert.equal(s.row().credit, 100); assert.equal(f.account!.coinBalance, 900)
})

test('pagehide retains session ownership until an already-issued native command acknowledges', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  const module = f.context.Module, commit = Object.getOwnPropertyDescriptor(module, 'jzcfWalletCommand')!.set!; let waiting: any
  Object.defineProperty(module, 'jzcfWalletCommand', { configurable: true, set(command) { waiting = command } })
  const funding = f.wallet.fund(100); await flushTurns(); assert(waiting)
  f.event('pagehide'); await flushTurns(); assert(s.held.has('ucg-jzcf-session')); assert.equal(s.balance(), 900)
  commit.call(module, waiting); await funding; await flushTurns()
  assert.equal(s.balance(), 1000); assert.equal(s.row(), null); assert.equal(s.held.has('ucg-jzcf-session'), false)
})

test('failed initial journal creation never charges and can be retried after storage returns', async () => {
  const s = browserShared(), f = browserFixture(s); await flushTurns()
  s.setFault(key => { if (key === journalKey) throw Error('storage unavailable') })
  await f.wallet.fund(100); assert.equal(s.balance(), 1000); assert.equal(s.row(), null); assert.equal(f.state.credit, 0)
  s.setFault(null); await f.wallet.fund(100); assert.equal(s.balance(), 900); assert.equal(f.state.credit, 100); assert.equal(s.row().credit, 100)
})

test('authentication and transient member-recovery errors preserve all original evidence', async () => {
  for (const message of ['账号已切换', '请先登录账号', '网络连接中断']) {
    const s = browserShared(), f = browserFixture(s, { wallet: false })
    const row = seed('member', 20, { receipts: [crypto.randomUUID()], deposit: { id: crypto.randomUUID(), requested: 10, amount: 0, phase: 'prepared' } })
    s.storage.setItem(journalKey, JSON.stringify(row))
    await assert.rejects(f.journal.recoverHeld(async () => { throw Object.assign(Error(message), { definitive: true }) }))
    assert.deepEqual(s.row(), row); assert.equal(s.balance(), 1000)
  }
})

test('quota exhaustion freezes play and retries the same balance without charging again', async () => {
  const shared = browserShared(), game = browserFixture(shared)
  await flushTurns()
  await game.wallet.fund(100)
  const before = shared.balance()
  let retry: (() => void) | undefined
  game.context.setTimeout = (fn: () => void, ms: number) => {
    assert.equal(ms, 5000)
    retry = fn
  }
  shared.setFault(key => {
    if (key === journalKey) throw new DOMException('full', 'QuotaExceededError')
  })
  Object.assign(game.state, { valid:true, idle:true, credit:88 })
  await new Promise(resolve => setTimeout(resolve, 110))
  game.wallet.frame()
  assert.equal(game.wallet.state().busy, true)
  assert.equal(game.context.Module.jzcfWalletHold, true)
  assert.equal(shared.row().credit, 100)
  assert.ok(retry)
  shared.setFault(null)
  retry()
  assert.equal(game.wallet.state().busy, false)
  assert.equal(shared.row().credit, 88)
  assert.equal(shared.balance(), before)
})

test('quota recovery frees only orphan slots and returns the exact deposit', async () => {
  const s = browserShared()
  const slot = 'ucg-jzcf-round-v1:1'
  s.storage.setItem(slot, 'x'.repeat(12000))
  s.storage.setItem('other-game-save', 'keep')
  s.setFault((key,value) => {
    if (s.data.has(slot) || value.length > 3000) throw new DOMException('full','QuotaExceededError')
  })
  const f = browserFixture(s)
  await flushTurns()
  await f.wallet.fund(100)
  assert.equal(s.balance(),900)
  assert.equal(s.row().credit,100)
  const reserve='ucg-jzcf-wallet-reserve-v1'
  assert.equal(s.storage.getItem(reserve)?.length,2048)
  s.setFault(key=>{if(key===journalKey && s.data.has(reserve)) throw new DOMException('full','QuotaExceededError')})
  await f.wallet.cashout()
  assert.equal(s.balance(),1000)
  assert.equal(s.row(),null)
  assert.equal(s.storage.getItem('other-game-save'),'keep')
})
