import type { DatabaseLike } from './postgres-d1.server.ts'
type Member={id:string;displayName:string}
const validId=(id:string)=>/^[a-f0-9-]{36}$/.test(id||'')
export async function depositSdmg641Coins(db:DatabaseLike,member:Member,requestId:string){
 if(!validId(requestId))throw Error('请求标识无效')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{coin_balance:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='sdmg2641c:deposit:'+requestId
  const old=await tx.prepare('SELECT amount,balance_after,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number;balance_after:number;reason:string}>()
  if(old&&old.reason!=='sdmg2641c_fun')throw Error('投币记录已结清')
  if(old)return {receipt:requestId,amount:-Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const amount=10,balance=Number(locked.coin_balance)-amount
  if(balance<0)throw Error('游戏币不足10个')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,?,?)").bind(member.id,-amount,balance,'sdmg2641c_fun',key).run()
  return {receipt:requestId,amount,balance,duplicate:false}
 })
}
