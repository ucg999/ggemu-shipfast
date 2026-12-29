import type { DatabaseLike } from './postgres-d1.server.ts'
import { coinPlaytimeDayKey } from './coin-playtime-rankings.ts'
import { VIP_COIN_BALANCE, VIP_DAILY_REWARD } from './member-coin-limits.ts'
import { pendingMemberDepositPredicate } from './member-deposit.server.ts'

export function vipRewardKey(now = Date.now()) {
  return 'vip_daily_reward:' + coinPlaytimeDayKey(now)
}

// Caller owns the transaction. Serialize with deposits, cancellations and other
// payouts before checking the unique daily receipt and any reserved deposits.
export async function creditVipReward(tx: DatabaseLike, id: string, now = Date.now()) {
  const account = await tx.prepare(`UPDATE members SET coin_balance=coin_balance
    WHERE id=? AND is_vip=1 RETURNING coin_balance`).bind(id).first<{coin_balance:number}>()
  if (!account) return null
  const balance = Number(account.coin_balance)
  const after = balance + VIP_DAILY_REWARD
  if (after > VIP_COIN_BALANCE) return { balance, paid: false }

  const receipt = await tx.prepare(`INSERT INTO member_coin_transactions
    (member_id,amount,balance_after,reason,idempotency_key)
    SELECT ?,?,?,'vip_daily_reward',?
    WHERE COALESCE((SELECT SUM(t.browser_to_member) FROM member_daily_transfers t
      WHERE t.member_id=? AND ${pendingMemberDepositPredicate}),0) <= ?
    ON CONFLICT(member_id,idempotency_key) DO NOTHING RETURNING amount`)
    .bind(id, VIP_DAILY_REWARD, after, vipRewardKey(now), id, VIP_COIN_BALANCE - after).first()
  if (!receipt) return { balance, paid: false }

  await tx.prepare('UPDATE members SET coin_balance=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .bind(after, id).run()
  return { balance: after, paid: true }
}

export async function settleDailyVipRewards(db: DatabaseLike, now = Date.now()) {
  if (!db.transaction) throw Error('VIP rewards require transaction support')
  const { results } = await db.prepare(`SELECT id FROM members m WHERE is_vip=1
    AND coin_balance<=? AND NOT EXISTS (SELECT 1 FROM member_coin_transactions c
      WHERE c.member_id=m.id AND c.idempotency_key=?)`)
    .bind(VIP_COIN_BALANCE - VIP_DAILY_REWARD, vipRewardKey(now)).all<{id:string}>()
  let paid = 0
  const failures: unknown[] = []
  for (const { id } of results) {
    try {
      const result = await db.transaction(tx => creditVipReward(tx, id, now))
      if (result?.paid) paid++
    } catch (error) {
      failures.push(error)
    }
  }
  if (failures.length) throw new AggregateError(failures, 'VIP reward payments failed')
  return { paid, coins: paid * VIP_DAILY_REWARD }
}
