import type { DatabaseLike } from './postgres-d1.server.ts'
import { MAX_MEMBER_COIN_BALANCE, MEMBER_LIMIT_SQL } from './member-coin-limits.ts'

export const LOCAL_COIN_GAMES = new Set(['cjddzsp', 'mahjongways', 'emojiriches', 'wildbandito', 'supermarketspree', 'poker-king', 'dahuaxy', 'lthyp', 'mgdh', 'jbell', 'xypmd', 'chessc2', 'tswxp', 'klxyj104cn', 'sdmg2p', 'ougonhaib1', 'msaiche', 'tarzanc', 'wlcc'])
export type LocalCoinSettlement = { game: string; requestId: string; expectedMember: string; delta: number; returned: number }
export async function settleLocalCoins(db: DatabaseLike, memberId: string, input: LocalCoinSettlement) {
  if (!LOCAL_COIN_GAMES.has(input.game) || input.expectedMember !== memberId || !/^[a-f0-9-]{36}$/i.test(input.requestId)) throw Error('本地结算标记或账号无效')
  if (!Number.isSafeInteger(input.delta) || Math.abs(input.delta) > MAX_MEMBER_COIN_BALANCE || !Number.isSafeInteger(input.returned) || input.returned < 0 || input.returned > MAX_MEMBER_COIN_BALANCE) throw Error('本地结算金额无效')
  const key = `local-coin-exit:${input.game}:${input.requestId}`, reason = `local_coin_exit:${input.game}:${input.returned}:${input.delta}`
  const results = await db.batch([
    db.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=?').bind(memberId),
    db.prepare(`INSERT OR IGNORE INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
      SELECT id,?,coin_balance+?,?,? FROM members WHERE id=? AND coin_balance+? BETWEEN 0 AND ${MEMBER_LIMIT_SQL}`)
      .bind(input.delta, input.delta, reason, key, memberId, input.delta),
    db.prepare(`UPDATE members SET coin_balance=(SELECT balance_after FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?),updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()=1`).bind(memberId, key, memberId),
  ])
  const receipt = await db.prepare(`SELECT t.amount,t.reason,m.coin_balance FROM member_coin_transactions t JOIN members m ON m.id=t.member_id WHERE t.member_id=? AND t.idempotency_key=?`).bind(memberId, key).first<{amount:number;reason:string;coin_balance:number}>()
  if (!receipt) throw Error('当前会员余额不足或超过上限，本地结算记录已保留')
  if (receipt.reason !== reason || Number(receipt.amount) !== input.delta) throw Error('结算编号已用于其他记录')
  return { amount: input.returned, balance: Number(receipt.coin_balance), duplicate: !results[1]?.meta.changes }
}
