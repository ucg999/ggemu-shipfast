import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { getMemberSession } from './member-client.ts'
import { previewDatabase } from './raiden-preview-database.server.ts'
import {
  ensureAccountCheckinSchema,
  initializeAccountCheckin,
  readAccountCheckin,
  claimAccountCheckin,
} from './account-checkin.server.ts'
import {
  ACCOUNT_CHECKIN_KEY,
  claimAccountCheckinReward,
  readAccountCheckinSnapshot,
  refreshAccountCheckin,
} from './account-checkin-client.ts'
import {
  COIN_BALANCE_STORAGE_KEY,
  readCoinBalance,
  getDailyCheckInMultiplier,
} from './coin-wallet.ts'
async function setup() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(
    "CREATE TABLE members(id TEXT PRIMARY KEY);INSERT INTO members VALUES('a'),('b')",
  )
  const db = previewDatabase(sqlite)
  await ensureAccountCheckinSchema(db)
  let memberId: string | null = 'a',
    failPost = false
  const values = new Map<string, string>()
  let failKey = ''
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failKey === key) throw Error('storage blocked')
      values.set(key, value)
    },
    removeItem: (key: string) => values.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: storage,
  })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {},
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: storage, dispatchEvent() {} },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { documentElement: { dataset: {} } },
  })
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (url === '/api/member')
      return Response.json({
        member: memberId
          ? {
              id: memberId,
              username: memberId,
              displayName: memberId,
              coinBalance: 0,
              playerNumber: 1,
              needsNickname: false,
            }
          : null,
      })
    if (!memberId)
      return Response.json({ error: '请先登录账号' }, { status: 401 })
    if (!init?.method)
      return Response.json({ state: await readAccountCheckin(db, memberId) })
    const body = JSON.parse(String(init.body))
    if (body.memberId !== memberId)
      return Response.json({ error: '账号已切换' }, { status: 409 })
    await initializeAccountCheckin(db, memberId, body.legacy)
    if (body.action === 'initialize')
      return Response.json({ state: await readAccountCheckin(db, memberId) })
    const r = await claimAccountCheckin(
      db,
      memberId,
      body.requestId,
      body.capacity,
    )
    if (failPost) {
      failPost = false
      throw Error('network lost')
    }
    return Response.json(r)
  }
  await getMemberSession({ reuseRecent: false })
  return {
    db,
    values,
    storage,
    setFailure: (key: string) => (failKey = key),
    loseResponse: () => (failPost = true),
    async login(id: string | null) {
      memberId = id
      await getMemberSession({ reuseRecent: false })
    },
  }
}
test('separate browser stores for one account share a signed day and cannot get the reward twice', async () => {
  const t = await setup()
  await refreshAccountCheckin(true)
  assert.equal(await claimAccountCheckinReward(), 10)
  assert.equal(readCoinBalance(), 10)
  t.values.clear()
  await refreshAccountCheckin(true)
  assert.equal(readAccountCheckinSnapshot().completed, true)
  assert.equal(await claimAccountCheckinReward(), 0)
  assert.equal(readCoinBalance(), 0)
})
test('network retry and failed wallet writes resume one receipt and pay once', async () => {
  const t = await setup()
  t.loseResponse()
  await assert.rejects(claimAccountCheckinReward(), /network/)
  t.setFailure(COIN_BALANCE_STORAGE_KEY)
  await assert.rejects(claimAccountCheckinReward(), /blocked/)
  assert.equal(readCoinBalance(), 0)
  t.setFailure('')
  assert.equal(await claimAccountCheckinReward(), 10)
  assert.equal(await claimAccountCheckinReward(), 0)
  assert.equal(readCoinBalance(), 10)
})
test('guest cannot sign or reuse a previous member multiplier; changing accounts isolates status', async () => {
  const t = await setup()
  await claimAccountCheckinReward()
  await t.login('b')
  assert.equal(readAccountCheckinSnapshot().completed, false)
  assert.equal(await claimAccountCheckinReward(), 10)
  await t.login(null)
  await assert.rejects(claimAccountCheckinReward(), /登录/)
  assert.equal(readAccountCheckinSnapshot().completed, false)
  assert.equal(getDailyCheckInMultiplier(), 1)
})
test('first sign-in inherits current browser history once, while later devices cannot replace it', async () => {
  const t = await setup()
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(Date.now())
  t.values.set(
    'game-adventure-daily-challenge',
    JSON.stringify({ lastCompletedDate: today, streak: 12 }),
  )
  await refreshAccountCheckin(true)
  assert.equal(readAccountCheckinSnapshot().streak, 12)
  assert.equal(await claimAccountCheckinReward(), 0)
  assert.equal(readCoinBalance(), 0)
  t.values.clear()
  t.values.set(
    'game-adventure-daily-challenge',
    JSON.stringify({ lastCompletedDate: today, streak: 999 }),
  )
  await refreshAccountCheckin(true)
  assert.equal(readAccountCheckinSnapshot().streak, 12)
  assert.equal(await claimAccountCheckinReward(), 0)
})
test('refresh recovers a lost response, and a cache-finalization failure never credits coins twice', async () => {
  const t = await setup()
  t.loseResponse()
  await assert.rejects(claimAccountCheckinReward())
  await refreshAccountCheckin(true)
  assert.equal(readCoinBalance(), 10)
  await t.login('b')
  t.setFailure(ACCOUNT_CHECKIN_KEY + 'b')
  await assert.rejects(claimAccountCheckinReward(), /blocked/)
  assert.equal(readCoinBalance(), 20)
  t.setFailure('')
  await refreshAccountCheckin(true)
  assert.equal(readCoinBalance(), 20)
  assert.equal(readAccountCheckinSnapshot().completed, true)
})
test('overlapping controls in the same browser share one claim even without Web Locks', async () => {
  await setup()
  const a = claimAccountCheckinReward(),
    b = claimAccountCheckinReward()
  assert.equal(a, b)
  await Promise.all([a, b])
  assert.equal(readCoinBalance(), 10)
})
