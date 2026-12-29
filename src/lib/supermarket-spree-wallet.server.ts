import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
type Member={id:string;displayName:string}
const validId=(id:string)=>/^[a-f0-9-]{36}$/.test(id||'')
function supermarketspreeDepositAmount(balance:number,requested:number){if(!Number.isSafeInteger(balance)||balance<1)throw Error('游戏币不足');return Math.min(requested,balance)}
export async function depositSupermarketSpreeCoins(db:DatabaseLike,member:Member,requestId:string,requested=100){
 if(!validId(requestId))throw Error('请求标识无效')
 if((!Number.isSafeInteger(requested)||requested<1||requested>999999))throw Error('投币档位无效')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{coin_balance:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='supermarketspree:deposit:'+requestId
  const old=await tx.prepare('SELECT amount,balance_after,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number;balance_after:number;reason:string}>()
  if(old&&old.reason!=='supermarketspree_deposit')throw Error('投币记录已结清')
  if(old)return {receipt:requestId,amount:-Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const amount=supermarketspreeDepositAmount(Number(locked.coin_balance),requested),balance=Number(locked.coin_balance)-amount
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'supermarketspree_deposit',?)").bind(member.id,-amount,balance,key).run()
  return {receipt:requestId,amount,balance,duplicate:false}
 })
}
export async function returnSupermarketSpreeCoins(db:DatabaseLike,member:Member,requestId:string,receipts:string[],amount:number){
 if(!validId(requestId))throw Error("请求标识无效")
 if(!db.transaction)throw Error('数据库需要事务支持')
 if(!Number.isSafeInteger(amount)||amount<0||amount>999999||!Array.isArray(receipts)||receipts.length<1||receipts.length>256||new Set(receipts).size!==receipts.length||receipts.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('退币数据无效')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(member.id).first<{coin_balance:number; is_vip:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='supermarketspree:return:'+requestId
  const old=await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number}>()
  if(old)return {amount:Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const placeholders=receipts.map(()=>'?').join(',')
  const keys=receipts.map(id=>'supermarketspree:deposit:'+id)
  const paid=await tx.prepare(`SELECT idempotency_key FROM member_coin_transactions WHERE member_id=? AND reason IN ('supermarketspree_deposit','supermarketspree_reserved') AND amount<0 AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).all()
  if(paid.results.length!==receipts.length){const valid=new Set(paid.results.map(row=>String(row.idempotency_key)));throw Object.assign(Error('投币记录不匹配或已退币'),{invalidTickets:receipts.filter(id=>!valid.has('supermarketspree:deposit:'+id))})}
  const balance=Number(locked.coin_balance)+amount
  if(balance>coinLimit(locked.is_vip===1))throw Error('账号游戏币空间不足，请先使用游戏币后再重试')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'supermarketspree_return',?)").bind(member.id,amount,balance,key).run()
  await tx.prepare(`UPDATE member_coin_transactions SET reason='supermarketspree_deposit_returned' WHERE member_id=? AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).run()
  return {amount,balance,duplicate:false}
 })
}
