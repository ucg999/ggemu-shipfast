import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import vm from 'node:vm'
import { browserFixture, browserShared, journalKey, flushTurns, deferred } from './fixtures/jzcf-browser-wallet.ts'

function homepage(f: ReturnType<typeof browserFixture>, load = async (_url: string) => f.journal) {
  f.context.syncMemberCoinBalance = () => {}
  f.context.loadJournal = load
  const source = readFileSync(new URL('./jzcf-recovery.ts', import.meta.url), 'utf8').replace(/^import .*\r?\n/gm, '').replace('export function', 'function').replace('await import(/* @vite-ignore */ new URL(moduleUrl, window.location.href).href)', 'await loadJournal(moduleUrl)') + '\nflushJzcfReturn'
  return vm.runInContext(stripTypeScriptTypes(source), f.context) as () => Promise<void>
}

test('homepage shares the live session lock and returns an abandoned checkpoint once', async () => {
  const s = browserShared(), game = browserFixture(s); await flushTurns(); await game.wallet.fund(100)
  const home = browserFixture(s, { wallet: false }), recover = homepage(home)
  await recover(); assert.equal(s.balance(), 900); assert.equal(s.row().credit, 100)
  game.event('pagehide'); await flushTurns(); await recover(); await recover()
  assert.equal(s.balance(), 1000); assert.equal(s.row(), null)
})

test('homepage coalesces simultaneous imports and keeps unresolved payment evidence', async () => {
  const s = browserShared(77), f = browserFixture(s, { wallet: false }), gate = deferred<void>(); let imports = 0
  const row = { id: crypto.randomUUID(), source: 'browser', memberId: null, credit: 20, invested: 20, receipts: [], deposit: { id: crypto.randomUUID(), amount: 10, requested: 10, before: 100, phase: 'prepared' } }
  s.storage.setItem(journalKey, JSON.stringify(row))
  const recover = homepage(f, async url => { assert.equal(url, '/shared/jzcf-wallet-journal.js?v=net-season-2'); imports++; await gate.promise; return f.journal })
  const first = recover(), second = recover(); assert.equal(first, second); assert.equal(imports, 1)
  gate.resolve(); await Promise.all([first, second]); assert.equal(s.balance(), 77); assert.deepEqual(s.row(), row)
  await recover(); assert.equal(imports, 2); assert.equal(s.balance(), 77)
})
