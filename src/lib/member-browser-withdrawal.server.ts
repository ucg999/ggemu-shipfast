import { coinLimit, VIP_COIN_BALANCE } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
export async function withdrawMemberCoins(db:DatabaseLike,memberId:string,requestId:string,amount:number){
 if(!/^[a-f0-9-]{36}$/i.test(requestId)||!Number.isSafeInteger(amount)||amount<1||amount>VIP_COIN_BALANCE)throw Error('请输入1至9999999的整数数量')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const member=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(memberId).first<{coin_balance:number;is_vip:number}>()
  if(!member)throw Error('请先登录账号')
  const key='member_browser_withdraw:'+requestId
  const previous=await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(memberId,key).first<{amount:number}>()
  if(previous){if(-Number(previous.amount)!==amount)throw Error('转出请求数量不一致');return{amount,balance:Number(member.coin_balance),duplicate:true}}
  if(amount>coinLimit(member.is_vip===1))throw Error('请输入1至999999的整数数量')
  const balance=Number(member.coin_balance)-amount
  if(balance<0)throw Error('会员币不足')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,memberId).run()
  await tx.prepare('INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,?,?)').bind(memberId,-amount,balance,'member_browser_withdraw',key).run()
  return{amount,balance,duplicate:false}
 })
}
