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
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

test('100 + 200 rounds seed only the two native payout meters and mirrors once',async t=>{
  const sql=new DatabaseSync(':memory:')
  t.after(()=>sql.close())
  const db=previewDatabase(sql)
  for (const rounds of [100,200]) {
    await recordMachine(db,{sessionId:crypto.randomUUID(),invested:500,wagered:8*rounds,
      rounds,awards:7*rounds,returned:500-rounds})
  }
  const totals=await machineTotals(db)
  assert.equal(totals.rounds,300)
  const source=readFileSync(new URL('../../public/arcade-jzcf/wallet.js',import.meta.url),'utf8')
  const heap=new Uint8Array(2048)
  for (const i of [512,768]) {
    for(let j=i;j<i+64;j+=4) heap[j+3]=85
    heap.set([100,0,100^85,0,0,85],i+64)
  }
  const expected=heap.slice()
  const seed=runInNewContext(source.slice(source.indexOf('let historyClosed'),source.indexOf('async function fund('))+';seedMachineHistory',
    {window:{HEAPU8:heap},localStorage:{getItem:()=>JSON.stringify(totals)}})
  seed(100)
  for(const i of [512,768]) expected.set([96,9,0,60,52,8,0,105],i)
  assert.deepEqual(heap,expected)
  heap[512]++
  seed(100)
  assert.equal(heap[512],97)
})
