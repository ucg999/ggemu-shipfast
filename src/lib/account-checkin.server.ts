import { VIP_COIN_BALANCE } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
export function accountCheckinDay(now = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
type Row = { day: string; streak: number; request_id: string }
export async function ensureAccountCheckinSchema(db: DatabaseLike) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS member_account_checkins(member_id TEXT NOT NULL,day TEXT NOT NULL,streak INTEGER NOT NULL,request_id TEXT NOT NULL,PRIMARY KEY(member_id,day),UNIQUE(member_id,request_id))`,
    )
    .run()
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS member_checkin_origins(member_id TEXT PRIMARY KEY)`,
    )
    .run()
}
export async function readAccountCheckin(
  db: DatabaseLike,
  memberId: string,
  now = Date.now(),
) {
  const day = accountCheckinDay(now),
    yesterday = accountCheckinDay(now - 86400000)
  const row = await db
    .prepare(
      'SELECT day,streak,request_id FROM member_account_checkins WHERE member_id=? AND day<=? ORDER BY day DESC LIMIT 1',
    )
    .bind(memberId, day)
    .first<Row>()
  const streak = Number(row?.streak) || 0,
    completed = row?.day === day,
    nextStreak = completed ? streak : row?.day === yesterday ? streak + 1 : 1
  const initialized =
    !!row ||
    !!(await db
      .prepare('SELECT member_id FROM member_checkin_origins WHERE member_id=?')
      .bind(memberId)
      .first())
  return {
    memberId,
    day,
    initialized,
    lastDate: row?.day || '',
    streak,
    completed,
    nextStreak,
    reward: nextStreak * 10,
  }
}
export async function claimAccountCheckin(
  db: DatabaseLike,
  memberId: string,
  requestId: string,
  capacity: number,
  now = Date.now(),
) {
  if (!memberId) throw Error('请先登录账号')
  if (
    !/^[a-f0-9-]{36}$/i.test(requestId) ||
    !Number.isSafeInteger(capacity) ||
    capacity < 0 ||
    capacity > VIP_COIN_BALANCE
  )
    throw Error('签到请求无效')
  const operation = async (tx: DatabaseLike) => {
    if (db.transaction) {
      const member = await tx
        .prepare('UPDATE members SET id=id WHERE id=? RETURNING id')
        .bind(memberId)
        .first()
      if (!member) throw Error('请先登录账号')
    }
    const receipt = await tx
      .prepare(
        'SELECT day,streak,request_id FROM member_account_checkins WHERE member_id=? AND request_id=?',
      )
      .bind(memberId, requestId)
      .first<Row>()
    let state = await readAccountCheckin(tx, memberId, now)
    if (receipt)
      return {
        state,
        amount: Number(receipt.streak) * 10,
        receipt: requestId,
        claimedDay: receipt.day,
      }
    if (state.completed)
      return { state, amount: 0, receipt: requestId, claimedDay: state.day }
    if (state.reward > capacity)
      throw Error('浏览币空间不足，请先使用或转存部分浏览币后再签到')
    await tx
      .prepare(
        'INSERT INTO member_account_checkins(member_id,day,streak,request_id) VALUES(?,?,?,?) ON CONFLICT(member_id,day) DO NOTHING',
      )
      .bind(memberId, state.day, state.nextStreak, requestId)
      .run()
    const winner = await tx
      .prepare(
        'SELECT day,streak,request_id FROM member_account_checkins WHERE member_id=? AND day=?',
      )
      .bind(memberId, state.day)
      .first<Row>()
    state = await readAccountCheckin(tx, memberId, now)
    return {
      state,
      amount: winner?.request_id === requestId ? Number(winner.streak) * 10 : 0,
      receipt: requestId,
      claimedDay: state.day,
    }
  }
  return db.transaction ? db.transaction(operation) : operation(db)
}

export async function initializeAccountCheckin(
  db: DatabaseLike,
  memberId: string,
  legacy?: { lastDate?: string; streak?: number },
  now = Date.now(),
) {
  if (!memberId) throw Error('请先登录账号')
  const existing = await readAccountCheckin(db, memberId, now)
  if (existing.initialized) return existing
  const day = accountCheckinDay(now),
    lastDate = String(legacy?.lastDate || ''),
    streak = Number(legacy?.streak)
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(lastDate) &&
    Number.isFinite(Date.parse(lastDate + 'T00:00:00+08:00')) &&
    lastDate <= day &&
    Number.isSafeInteger(streak) &&
    streak > 0 &&
    streak < 2147483647
  const origin = (tx: DatabaseLike) =>
    tx
      .prepare(
        'INSERT INTO member_checkin_origins(member_id) VALUES(?) ON CONFLICT(member_id) DO NOTHING',
      )
      .bind(memberId)
  if (db.transaction)
    await db.transaction(async (tx) => {
      await tx
        .prepare('UPDATE members SET id=id WHERE id=?')
        .bind(memberId)
        .run()
      const result = await origin(tx).run()
      if (result.meta.changes && valid)
        await tx
          .prepare(
            'INSERT INTO member_account_checkins(member_id,day,streak,request_id) VALUES(?,?,?,?) ON CONFLICT(member_id,day) DO NOTHING',
          )
          .bind(memberId, lastDate, streak, 'legacy-initial')
          .run()
    })
  else if (valid)
    await db.batch([
      origin(db),
      db
        .prepare(
          'INSERT INTO member_account_checkins(member_id,day,streak,request_id) SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(member_id,day) DO NOTHING',
        )
        .bind(memberId, lastDate, streak, 'legacy-initial'),
    ])
  else await origin(db).run()
  return readAccountCheckin(db, memberId, now)
}
