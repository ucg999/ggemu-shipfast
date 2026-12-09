import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { previewDatabase } from './raiden-preview-database.server.ts'
import { recordTenkaibbCashout, tenkaibbLeaders } from './tenkaibb-rankings.server.ts'

test('top ten and card top three use each player’s largest completed cashout', async t => {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync(new URL('../../migrations/0001_create_leaderboards.sql', import.meta.url),'utf8'))
  const db = previewDatabase(sql)
  for (let i=1;i<=12;i++) {
    const member={id:String(i), displayName:'玩家'+i}
    const receipt={sessionId:crypto.randomUUID(),amount:i*100}
    await recordTenkaibbCashout(db,member,receipt)
    await recordTenkaibbCashout(db,member,receipt)
    await recordTenkaibbCashout(db,member,{sessionId:crypto.randomUUID(),amount:90})
  }
  const ten=await tenkaibbLeaders(db,10)
  assert.deepEqual(ten.map(row=>row.value),[1200,1100,1000,900,800,700,600,500,400,300])
  assert.deepEqual(await tenkaibbLeaders(db,3),ten.slice(0,3))
})
