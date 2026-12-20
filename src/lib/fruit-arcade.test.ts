import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { recordJzcfResult, arcadeGainLeaders } from './jzcf-rankings.server.ts'
import { fruitArcadeIds } from './coin-card-rankings.ts'

test('fruit arcade totals positive receipts across games before selecting three players', async t => {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  sqlite.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url), 'utf8'))
  const db = previewDatabase(sqlite)
  async function score(game:string, id:string, gain:number) {
    const receipt = { sessionId:crypto.randomUUID(), invested:100, returned:100+gain }
    for (let i=0;i<2;i++) await recordJzcfResult(db, {id,displayName:'同名'}, receipt, game+'-net-v1')
  }
  for (const game of fruitArcadeIds) {
    for (const n of [60,70,80]) await score(game,game+n,n)
    await score(game,'both',50)
  }
  await score('coin-fruit','both',-20)
  await score('coin-elsewhere','other',500)
  const rows = await arcadeGainLeaders(db,fruitArcadeIds)
  assert.equal(rows[0].memberId,'both')
  assert.deepEqual(rows.map(row=>row.value),[100,80,80])
})
