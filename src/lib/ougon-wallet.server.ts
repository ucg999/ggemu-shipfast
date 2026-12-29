import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
type Member={id:string;displayName:string}
const validId=(id:string)=>/^[a-f0-9-]{36}$/.test(id||'')
function ougonDepositAmount(balance:number){if(!Number.isSafeInteger(balance)||balance<1)throw Error('游戏币不足');return 1}
export async function depositOugonCoins(db:DatabaseLike,member:Member,requestId:string,fun=false){
 if(!validId(requestId))throw Error('请求标识无效')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{coin_balance:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='ougonhaib1:deposit:'+requestId
  const old=await tx.prepare('SELECT amount,balance_after,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number;balance_after:number;reason:string}>()
  if(old&&!['ougonhaib1_deposit','ougonhaib1_fun'].includes(old.reason))throw Error('投币记录已结清')
  if(old)return {receipt:requestId,amount:-Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const amount=(fun?10:ougonDepositAmount(Number(locked.coin_balance))),balance=Number(locked.coin_balance)-amount
  if(balance<0)throw Error('游戏币不足10个')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,?,?)").bind(member.id,-amount,balance,fun?'ougonhaib1_fun':'ougonhaib1_deposit',key).run()
  return {receipt:requestId,amount,balance,duplicate:false}
 })
}
export async function purchaseOugonGolden(db:DatabaseLike,member:Member,requestId:string){
 if(!validId(requestId))throw Error('请求标识无效')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const account=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{coin_balance:number}>()
  if(!account)throw Error('请先登录会员账号')
  const key='ougonhaib1:golden:'+requestId
  const old=await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first()
  if(old)return {balance:Number(account.coin_balance),duplicate:true}
  const balance=Number(account.coin_balance)-10
  if(balance<0)throw Error('游戏币不足10个')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'ougonhaib1_golden',?)").bind(member.id,-10,balance,key).run()
  return {balance,duplicate:false}
 })
}
export async function returnOugonCoins(db:DatabaseLike,member:Member,requestId:string,receipts:string[],amount:number){
 if(!validId(requestId))throw Error("请求标识无效")
 if(!db.transaction)throw Error('数据库需要事务支持')
 if(!Number.isSafeInteger(amount)||amount<0||amount>999999||!Array.isArray(receipts)||receipts.length<1||receipts.length>256||new Set(receipts).size!==receipts.length||receipts.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('退币数据无效')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(member.id).first<{coin_balance:number; is_vip:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='ougonhaib1:return:'+requestId
  const old=await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number}>()
  if(old)return {amount:Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const placeholders=receipts.map(()=>'?').join(',')
  const keys=receipts.map(id=>'ougonhaib1:deposit:'+id)
  const paid=await tx.prepare(`SELECT idempotency_key FROM member_coin_transactions WHERE member_id=? AND reason IN ('ougonhaib1_deposit','ougonhaib1_reserved') AND amount<0 AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).all()
  if(paid.results.length!==receipts.length){const valid=new Set(paid.results.map(row=>String(row.idempotency_key)));throw Object.assign(Error('投币记录不匹配或已退币'),{invalidTickets:receipts.filter(id=>!valid.has('ougonhaib1:deposit:'+id))})}
  const balance=Number(locked.coin_balance)+amount
  if(balance>coinLimit(locked.is_vip===1))throw Error('账号游戏币空间不足，请先使用游戏币后再重试')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'ougonhaib1_return',?)").bind(member.id,amount,balance,key).run()
  await tx.prepare(`UPDATE member_coin_transactions SET reason='ougonhaib1_deposit_returned' WHERE member_id=? AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).run()
  return {amount,balance,duplicate:false}
 })
}
