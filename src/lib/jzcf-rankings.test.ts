import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { recordJzcfResult, jzcfTopTen } from './jzcf-rankings.server.ts'
import { browserFixture, browserShared, flushTurns } from './fixtures/jzcf-browser-wallet.ts'

test('top ten deducts each stake once and includes losing sessions', async t => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url), 'utf8'))
  const db = previewDatabase(sqlite)
  for (let i = 1; i <= 12; i++) {
    const member = { id: String(i), displayName: '玩家' + i }
    const round = { sessionId: crypto.randomUUID(), invested: 100, returned: 100 + i }
    await recordJzcfResult(db, member, round)
    await recordJzcfResult(db, member, round)
  }
  await recordJzcfResult(db, { id:'12', displayName:'玩家12' }, { sessionId:crypto.randomUUID(), invested:100, returned:88 })
  assert.deepEqual((await jzcfTopTen(db)).map(row => row.net), [11,10,9,8,7,6,5,4,3,2])
})

test('a failed ranking upload never blocks refund and recovery retries the same signed result', async () => {
  const shared = browserShared(), requests: any[] = []
  let online = false
  const f = browserFixture(shared, { fetch: async (url, init) => {
    assert.equal(url, '/api/jzcf-rankings')
    requests.push(JSON.parse(init.body))
    return new Response(null, {status:online ? 200 : 503})
  } })
  await flushTurns()
  await f.wallet.fund(100)
  f.state.credit = 75
  await f.wallet.cashout()
  await flushTurns()
  assert.equal(shared.balance(), 975)
  assert.equal(shared.row(), null)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].season, "jzcf-net-20261210")
  assert.equal(requests[0].invested, 100)
  assert.equal(requests[0].returned, 75)
  assert.equal(requests[0].expectedMember, 'fixture-member')
  online = true
  await f.journal.recoverAbandoned()
  await flushTurns()
  assert.deepEqual(requests, [requests[0], requests[0]])
  await f.journal.recoverAbandoned()
  await flushTurns()
  assert.equal(requests.length, 2)
})
