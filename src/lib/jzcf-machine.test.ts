import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {previewDatabase} from './raiden-preview-database.server.ts'
import {machineTotals,recordMachine} from './jzcf-machine.server.ts'

test('separate players add once even after a repeated delivery',async t=>{
  const sql=new DatabaseSync(':memory:')
  t.after(()=>sql.close())
  const db=previewDatabase(sql)
  const a={sessionId:crypto.randomUUID(),invested:100,wagered:8,rounds:1,awards:3,returned:95}
  const b={...a,sessionId:crypto.randomUUID(),awards:20,returned:112}
  await Promise.all([a,b,a].map(data=>recordMachine(db,data)))
  assert.deepEqual(await machineTotals(db),{invested:200,wagered:16,rounds:2,awards:23,returned:207})
  await assert.rejects(recordMachine(db,{...a,rounds:-1}),RangeError)
})

import {browserShared,browserFixture,flushTurns} from './fixtures/jzcf-browser-wallet.ts'

test('retiring public counters preserves the wallet and private saves', async () => {
  const s=browserShared()
  s.storage.setItem('jzcf-public-totals-v1','{}')
  s.storage.setItem('jzcf-stat-v1:old','{}')
  s.storage.setItem('private-save','keep')
  const f=browserFixture(s)
  await flushTurns()
  assert.equal(s.storage.getItem('jzcf-public-totals-v1'),null)
  assert.equal(s.storage.getItem('jzcf-stat-v1:old'),null)
  await f.wallet.fund(100)
  assert.equal(s.balance(),900)
  await f.wallet.cashout()
  assert.equal(s.balance(),1000)
  assert.equal(s.storage.getItem('private-save'),'keep')
  assert.ok(!Array.from(s.data.keys()).some(key=>key.startsWith('jzcf-stat-v1:')))
})
