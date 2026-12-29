import type { DatabaseLike } from './postgres-d1.server.ts'
import { BROWSER_COIN_TRANSFER_INTERVAL_MS, MAX_BROWSER_COIN_TRANSFER, VIP_COIN_BALANCE, coinLimit } from './member-coin-limits.ts'

export const pendingMemberDepositPredicate = `EXISTS (
  SELECT 1 FROM member_coin_transactions p
  WHERE p.member_id=t.member_id AND p.idempotency_key='browser_coin_deposit_pending:' || t.transfer_date
) AND NOT EXISTS (
  SELECT 1 FROM member_coin_transactions c
  WHERE c.member_id=t.member_id AND c.idempotency_key='browser_coin_deposit_settlement:' || t.transfer_date
)`

export class DepositError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

async function lockAccount(tx: DatabaseLike, id: string) {
  const row = await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip')
    .bind(id).first<{ coin_balance: number; is_vip: number }>()
  if (!row) throw new DepositError('玩家账号不存在', 404)
  return { balance: Number(row.coin_balance), isVip: row.is_vip === 1 }
}

export async function depositBrowserCoins(db: DatabaseLike, id: string, amount: number, requestId: string, now = Date.now()) {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > VIP_COIN_BALANCE) throw new DepositError('请输入正确的转入数量')
  if (!/^[a-zA-Z0-9:_-]{8,96}$/.test(requestId)) throw new DepositError('转入请求标识无效')
  if (!db.transaction) throw Error('数据库需要事务支持')
  return db.transaction(async tx => {
    const { balance, isVip } = await lockAccount(tx, id)
    const key = 'browser_deposit:' + requestId
    const receipt = await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?')
      .bind(id, key).first<{ amount: number; reason: string }>()
    const next = isVip ? null : await tx.prepare('SELECT next_transfer_at_ms FROM member_browser_coin_transfer_cooldowns WHERE member_id=?')
      .bind(id).first<{ next_transfer_at_ms: number }>()
    const nextTransferAt = Number(next?.next_transfer_at_ms || 0)
    if (receipt) {
      const immediate = receipt.reason === 'browser_coin_deposit_vip'
      if (immediate ? Number(receipt.amount) !== amount : receipt.reason !== 'browser_coin_queued:' + amount)
        throw new DepositError('转入请求数量不一致', 409)
      return { balance, isVip, nextTransferAt, immediate, duplicate: true }
    }
    if (!isVip && amount > MAX_BROWSER_COIN_TRANSFER) throw new DepositError(`单次转入数量需为 1–${MAX_BROWSER_COIN_TRANSFER} 个`)
    if (nextTransferAt > now) throw new DepositError('每12小时只能转入一次，请稍后再试', 429)
    const pending = await tx.prepare(`SELECT SUM(t.browser_to_member) AS amount FROM member_daily_transfers t
      WHERE t.member_id=? AND ${pendingMemberDepositPredicate}`).bind(id).first<{ amount: number }>()
    const limit = coinLimit(isVip)
    if (balance + Number(pending?.amount || 0) + amount > limit)
      throw new DepositError(`会员币和待到账金额合计不能超过 ${limit.toLocaleString('en-US')}`)
    const day = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
    const after = isVip ? balance + amount : balance
    const cooldown = isVip ? 0 : now + BROWSER_COIN_TRANSFER_INTERVAL_MS
    if (isVip) {
      await tx.prepare('UPDATE members SET coin_balance=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(after, id).run()
    } else {
      await tx.prepare(`INSERT INTO member_browser_coin_transfer_cooldowns(member_id,next_transfer_at_ms) VALUES (?,?)
        ON CONFLICT(member_id) DO UPDATE SET next_transfer_at_ms=excluded.next_transfer_at_ms`).bind(id, cooldown).run()
      await tx.prepare(`INSERT OR IGNORE INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
        VALUES (?,0,?,'browser_coin_deposit_pending',?)`).bind(id, balance, 'browser_coin_deposit_pending:' + day).run()
    }
    // Keep immediate amounts separate so an upgrade mid-day cannot pay them again tomorrow.
    await tx.prepare(`INSERT INTO member_daily_transfers(member_id,transfer_date,browser_to_member,vip_to_member)
      VALUES (?,?,?,?) ON CONFLICT(member_id,transfer_date) DO UPDATE SET
      browser_to_member=member_daily_transfers.browser_to_member+excluded.browser_to_member,
      vip_to_member=member_daily_transfers.vip_to_member+excluded.vip_to_member,updated_at=CURRENT_TIMESTAMP`)
      .bind(id, day, isVip ? 0 : amount, isVip ? amount : 0).run()
    await tx.prepare(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
      VALUES (?,?,?,?,?)`).bind(id, isVip ? amount : 0, after, isVip ? 'browser_coin_deposit_vip' : 'browser_coin_queued:' + amount, key).run()
    return { balance: after, isVip, nextTransferAt: cooldown, immediate: isVip, duplicate: false }
  })
}

export async function settleMaturedMemberDeposits(db: DatabaseLike, id: string, today: string) {
  if (!db.transaction) throw Error('数据库需要事务支持')
  return db.transaction(async tx => {
    const { balance, isVip } = await lockAccount(tx, id)
    const pending = await tx.prepare(`SELECT transfer_date,browser_to_member AS amount FROM member_daily_transfers t
      WHERE t.member_id=? AND t.transfer_date<? AND ${pendingMemberDepositPredicate} ORDER BY transfer_date`)
      .bind(id, today).all<{ transfer_date: string; amount: number }>()
    let after = balance
    for (const row of pending.results) {
      const amount = Number(row.amount)
      if (!Number.isSafeInteger(amount) || amount < 0 || after + amount > coinLimit(isVip)) break // Leave the entire deposit pending when space is short.
      after += amount
      await tx.prepare(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
        VALUES (?,?,?,'browser_coin_deposit_settlement',?)`).bind(id, amount, after, 'browser_coin_deposit_settlement:' + row.transfer_date).run()
    }
    if (after !== balance) await tx.prepare('UPDATE members SET coin_balance=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(after, id).run()
    return after - balance
  })
}
