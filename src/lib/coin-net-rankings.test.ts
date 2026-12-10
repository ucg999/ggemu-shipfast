import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { netBoards } from './coin-card-rankings.ts'
import { recordJzcfResult, jzcfTopTen } from './jzcf-rankings.server.ts'

test('net boards isolate games, deduct losing rounds and ignore duplicate receipts', async t => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url), 'utf8'))
  const db = previewDatabase(sqlite)
  const boards = Object.keys(netBoards).map(id => id + '-net-v1')
  const sessionId = crypto.randomUUID()
  for (const [index, board] of boards.entries()) {
    const member = { id: 'player', displayName: '测试玩家' }
    const win = { invested: 100, returned: 150 + index, sessionId }
    await recordJzcfResult(db, member, win, board)
    await recordJzcfResult(db, member, win, board)
    await recordJzcfResult(db, member, { invested: 10, returned: 0, sessionId: crypto.randomUUID() }, board)
  }
  for (const [index, board] of boards.entries()) {
    assert.deepEqual((await jzcfTopTen(db, board)).map(row => row.net), [40 + index])
  }
  assert.deepEqual(await jzcfTopTen(db), [])
})

test('separate coin deposits and payouts sum once even when delivered out of order', async t => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url), 'utf8'))
  const db = previewDatabase(sqlite)
  const member = { id: 'player', displayName: '玩家' }
  for (const game of ['coin-wlcc', 'coin-tarzanc', 'coin-kof97boss']) {
    const board = game + '-net-v1'
    const payout = { sessionId:crypto.randomUUID(), invested:0, returned:25 }
    await recordJzcfResult(db, member, payout, board)
    await recordJzcfResult(db, member, { sessionId:crypto.randomUUID(), invested:10, returned:0 }, board)
    await recordJzcfResult(db, member, payout, board)
    assert.equal((await jzcfTopTen(db, board))[0].net, 15)
  }
})
