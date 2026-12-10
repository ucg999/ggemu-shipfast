import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { netBoards } from './coin-card-rankings.ts'
import { recordJzcfResult, jzcfTopTen } from './jzcf-rankings.server.ts'

test('net boards isolate games, apply board-specific loss rules and ignore duplicate receipts', async t => {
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
    assert.deepEqual((await jzcfTopTen(db, board)).map(row => row.net), [(['coin-wlcc-net-v1','coin-tarzanc-net-v1'].includes(board) ? 40 : 50) + index])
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
    assert.equal((await jzcfTopTen(db, board))[0].net, game === 'coin-kof97boss' ? 25 : 15)
  }
})

test('KOF97 adds profit across winning rounds and ignores losses and returned principal', async t => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url), 'utf8'))
  const db = previewDatabase(sqlite), board = 'coin-kof97boss-net-v1'
  for (const returned of [40, 0, 10, 20]) {
    await recordJzcfResult(db, {id:'p', displayName:'玩家'}, {sessionId:crypto.randomUUID(), invested:10, returned}, board)
  }
  assert.equal((await jzcfTopTen(db, board))[0].net, 40)
})

test('split boards retain old net balance and add only new settled profit once', async t => {
  const sqlite=new DatabaseSync(':memory:')
  t.after(()=>sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql',import.meta.url),'utf8'))
  const db=previewDatabase(sqlite),member={id:'p',displayName:'玩家'}
  for (const game of ['coin-wlcc','coin-tarzanc']) {
    const board=game+'-net-v1'
    for(const [invested,returned] of [[10,0],[0,25]]) await recordJzcfResult(db,member,{invested,returned,sessionId:crypto.randomUUID()},board)
    for(const [invested,returned] of [[10,40],[10,0],[10,10],[10,20]]) {
      const receipt={invested,returned,sessionId:crypto.randomUUID()}
      await recordJzcfResult(db,member,receipt,board+'-profit')
      await recordJzcfResult(db,member,receipt,board+'-profit')
    }
    assert.equal((await jzcfTopTen(db,board))[0].net,55)
  }
})
