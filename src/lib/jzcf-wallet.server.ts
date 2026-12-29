import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

type Member = { id: string; displayName: string }
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
const depositKey = (id: string) => 'jzcf:deposit:' + id
export const JZCF_DEPOSIT_COUNTS = [1, 10, 100, 1000] as const
export const JZCF_MAX_CASHOUT = 65_535

export async function depositJzcfCoins(db: DatabaseLike, member: Member, requestId: string, requested: number) {
  if (!validId(requestId)) throw Error('请求标识无效')
  if (!JZCF_DEPOSIT_COUNTS.some(count => count === requested)) throw Error('投币档位无效')
  if (!db.transaction) throw Error('数据库需要事务支持')
  return db.transaction(async tx => {
    const locked = await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{ coin_balance: number }>()
    if (!locked) throw Error('请先登录会员账号')
    const balanceBefore = Number(locked.coin_balance)
    const old = await tx.prepare('SELECT amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id, depositKey(requestId)).first<{ amount: number; reason: string }>()
    if (old && old.reason !== 'jzcf_deposit') throw Error('投币记录已结清')
    if (old) return { receipt: requestId, amount: -Number(old.amount), balance: balanceBefore, duplicate: true }
    if (!Number.isSafeInteger(balanceBefore) || balanceBefore < 1) throw Error('游戏币不足')
    const amount = Math.min(requested, balanceBefore), balance = balanceBefore - amount
    await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance, member.id).run()
    await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'jzcf_deposit',?)").bind(member.id, -amount, balance, depositKey(requestId)).run()
    return { receipt: requestId, amount, balance, duplicate: false }
  })
}

export async function returnJzcfCoins(db: DatabaseLike, member: Member, requestId: string, receipts: string[], amount: number) {
  if (!validId(requestId)) throw Error('请求标识无效')
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > JZCF_MAX_CASHOUT || !Array.isArray(receipts) || receipts.length < 1 || receipts.length > 256 || new Set(receipts).size !== receipts.length || receipts.some(id => !validId(id))) throw Error('退币数据无效')
  if (!db.transaction) throw Error('数据库需要事务支持')
  return db.transaction(async tx => {
    const locked = await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(member.id).first<{ coin_balance: number; is_vip:number }>()
    if (!locked) throw Error('请先登录会员账号')
    const key = 'jzcf:return:' + requestId
    const old = await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id, key).first<{ amount: number }>()
    if (old) return { amount: Number(old.amount), balance: Number(locked.coin_balance), duplicate: true }
    const placeholders = receipts.map(() => '?').join(','), keys = receipts.map(depositKey)
    const paid = await tx.prepare(`SELECT idempotency_key FROM member_coin_transactions WHERE member_id=? AND reason='jzcf_deposit' AND amount<0 AND idempotency_key IN (${placeholders})`).bind(member.id, ...keys).all<{ idempotency_key: string }>()
    if (paid.results.length !== receipts.length) {
      const valid = new Set(paid.results.map(row => row.idempotency_key))
      throw Object.assign(Error('投币记录不匹配或已退币'), { invalidTickets: receipts.filter(id => !valid.has(depositKey(id))) })
    }
    const balance = Number(locked.coin_balance) + amount
    if (!Number.isSafeInteger(balance) || balance < 0 || balance > coinLimit(locked.is_vip === 1)) throw Error('账号游戏币空间不足，请先使用游戏币后再重试')
    await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance, member.id).run()
    await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'jzcf_return',?)").bind(member.id, amount, balance, key).run()
    await tx.prepare(`UPDATE member_coin_transactions SET reason='jzcf_deposit_returned' WHERE member_id=? AND idempotency_key IN (${placeholders})`).bind(member.id, ...keys).run()
    return { amount, balance, duplicate: false }
  })
}
