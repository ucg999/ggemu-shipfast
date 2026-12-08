import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
process.env.TEST_DB_PATH=join(mkdtempSync(join(tmpdir(),'ggemu-test-db-')),'test.sqlite')
const {env}=await import('./environment.ts');const db=env.LEADERBOARD_DB
await db.prepare('CREATE TABLE counter(id INTEGER PRIMARY KEY,value INTEGER NOT NULL)').run()
await db.prepare('INSERT INTO counter VALUES(1,0)').run()
test('concurrent transactions serialize updates without lost writes',async()=>{await Promise.all(Array.from({length:20},()=>db.transaction(async(tx:any)=>{const r=await tx.prepare('SELECT value FROM counter WHERE id=1').first();await Promise.resolve();await tx.prepare('UPDATE counter SET value=? WHERE id=1').bind(r.value+1).run()})));assert.equal((await db.prepare('SELECT value FROM counter WHERE id=1').first()).value,20)})
test('failed batch rolls back its earlier writes',async()=>{await assert.rejects(db.batch([db.prepare('UPDATE counter SET value=99 WHERE id=1'),db.prepare('INSERT INTO counter VALUES(1,0)')]));assert.equal((await db.prepare('SELECT value FROM counter WHERE id=1').first()).value,20)})
test('nested batch participates in the enclosing transaction',async()=>{await db.transaction(async(tx:any)=>{await tx.batch([tx.prepare('UPDATE counter SET value=21 WHERE id=1')])});assert.equal((await db.prepare('SELECT value FROM counter WHERE id=1').first()).value,21)})
test('idempotent schema extension supports repeated wish-list initialization',async()=>{for(let i=0;i<2;i++)await db.prepare("ALTER TABLE counter ADD COLUMN IF NOT EXISTS era TEXT NOT NULL DEFAULT ''").run();assert.equal((await db.prepare('SELECT era FROM counter WHERE id=1').first()).era,'')})
test('batch SELECT and RETURNING retain rows for D1 consumers',async()=>{const rows=await db.batch([db.prepare('UPDATE counter SET value=22 WHERE id=1 RETURNING value'),db.prepare('SELECT value FROM counter WHERE id=1')]);assert.deepEqual(rows[0].results.map((r:any)=>r.value),[22]);assert.deepEqual(rows[1].results.map((r:any)=>r.value),[22]);assert.equal(rows[0].meta.changes,1);assert.equal(rows[1].meta.changes,0)})
