import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { previewDatabase } from './raiden-preview-database.server.ts'
import {
  accountCheckinDay,
  ensureAccountCheckinSchema,
  claimAccountCheckin,
  readAccountCheckin,
} from './account-checkin.server.ts'
const date = (d: number) => Date.UTC(2026, 11, d, 8)
async function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(
    "CREATE TABLE members(id TEXT PRIMARY KEY);INSERT INTO members VALUES('a'),('b')",
  )
  const db = previewDatabase(sqlite)
  await ensureAccountCheckinSchema(db)
  return { db, sqlite }
}
test('same member shared across concurrent device requests receives one daily record and one reward', async () => {
  const { db, sqlite } = await setup()
  const results = await Promise.all(
    Array.from({ length: 3 }, (_, i) =>
      claimAccountCheckin(
        db,
        'a',
        `${i}0000000-0000-4000-8000-000000000000`,
        999999,
        date(8),
      ),
    ),
  )
  assert.equal(
    results.reduce((n, r) => n + r.amount, 0),
    10,
  )
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS n FROM member_account_checkins').get()!
      .n,
    1,
  )
  assert.equal((await readAccountCheckin(db, 'a', date(8))).completed, true)
  assert.equal((await readAccountCheckin(db, 'b', date(8))).completed, false)
})
test('same request retries are recoverable; new request cannot sign twice; days follow Beijing midnight', async () => {
  const { db } = await setup(),
    id = '00000000-0000-4000-8000-000000000000'
  assert.equal(
    (await claimAccountCheckin(db, 'a', id, 999999, date(8))).amount,
    10,
  )
  assert.equal((await claimAccountCheckin(db, 'a', id, 0, date(8))).amount, 10)
  assert.equal(
    (
      await claimAccountCheckin(
        db,
        'a',
        '10000000-0000-4000-8000-000000000000',
        999999,
        date(8),
      )
    ).amount,
    0,
  )
  assert.equal(accountCheckinDay(Date.UTC(2026, 11, 8, 15, 59)), '2026-12-08')
  assert.equal(accountCheckinDay(Date.UTC(2026, 11, 8, 16)), '2026-12-09')
})
test('consecutive days pay streak times ten without a day seven cap; breaks reset to one', async () => {
  const { db } = await setup()
  for (let d = 1; d <= 10; d++) {
    const r = await claimAccountCheckin(
      db,
      'a',
      `${String(d).padStart(8, '0')}-0000-4000-8000-000000000000`,
      999999,
      date(d),
    )
    assert.equal(r.amount, d * 10)
  }
  assert.equal(
    (
      await claimAccountCheckin(
        db,
        'a',
        '99999999-0000-4000-8000-000000000000',
        999999,
        date(12),
      )
    ).amount,
    10,
  )
})
test('guest identifiers and inadequate browser capacity never create a signed day', async () => {
  const { db } = await setup()
  await assert.rejects(
    claimAccountCheckin(
      db,
      '',
      '00000000-0000-4000-8000-000000000000',
      999999,
      date(8),
    ),
  )
  await assert.rejects(
    claimAccountCheckin(
      db,
      'a',
      '00000000-0000-4000-8000-000000000000',
      9,
      date(8),
    ),
  )
  assert.equal((await readAccountCheckin(db, 'a', date(8))).completed, false)
})
import { initializeAccountCheckin } from './account-checkin.server.ts'
test('first-device legacy migration is once-only and does not pay again for a day already checked', async () => {
  const { db } = await setup()
  const now = date(8)
  const states = await Promise.all([
    initializeAccountCheckin(
      db,
      'a',
      { lastDate: '2026-12-08', streak: 12 },
      now,
    ),
    initializeAccountCheckin(
      db,
      'a',
      { lastDate: '2026-12-08', streak: 999 },
      now,
    ),
  ])
  assert.equal(states[0].streak, 12)
  assert.equal(states[1].streak, 12)
  assert.equal(
    (
      await claimAccountCheckin(
        db,
        'a',
        '11111111-0000-4000-8000-000000000000',
        999999,
        now,
      )
    ).amount,
    0,
  )
  assert.equal(
    (
      await initializeAccountCheckin(
        db,
        'a',
        { lastDate: '2026-12-08', streak: 1000 },
        now,
      )
    ).streak,
    12,
  )
})
test('inherited yesterday continues the streak, and an initialized empty account never imports another device later', async () => {
  const { db } = await setup()
  await initializeAccountCheckin(
    db,
    'a',
    { lastDate: '2026-12-07', streak: 14 },
    date(8),
  )
  assert.equal(
    (
      await claimAccountCheckin(
        db,
        'a',
        '11111111-0000-4000-8000-000000000000',
        999999,
        date(8),
      )
    ).amount,
    150,
  )
  await initializeAccountCheckin(db, 'b', undefined, date(8))
  assert.equal(
    (
      await initializeAccountCheckin(
        db,
        'b',
        { lastDate: '2026-12-08', streak: 500 },
        date(8),
      )
    ).streak,
    0,
  )
})
test('D1-style atomic initialization and daily unique records also reject competing devices',async()=>{const {db}=await setup();const d1={prepare:db.prepare,batch:db.batch};await initializeAccountCheckin(d1,'a',{lastDate:'2026-12-07',streak:8},date(8));await initializeAccountCheckin(d1,'a',{lastDate:'2026-12-08',streak:999},date(8));const result=await Promise.all([claimAccountCheckin(d1,'a','11111111-0000-4000-8000-000000000000',999999,date(8)),claimAccountCheckin(d1,'a','22222222-0000-4000-8000-000000000000',999999,date(8))]);assert.equal(result.reduce((n,r)=>n+r.amount,0),90)})
