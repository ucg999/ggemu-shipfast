import { coinLimit } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
import {tarzanDepositAmount} from './tarzan-wallet-rules.ts'
type Member={id:string;displayName:string}
const stockRows=(rows:Array<{idempotency_key:string;amount:number;reason:string}>)=>rows.filter(row=>row.reason==='tarzanc_reserved').map(row=>({ticket:row.idempotency_key.slice('tarzanc:deposit:'.length),amount:-Number(row.amount)}))
export async function tarzanCoinStock(db:DatabaseLike,member:Member){
 const account=await db.prepare('SELECT coin_balance FROM members WHERE id=?').bind(member.id).first<{coin_balance:number}>()
 if(!account)throw Error('请先登录会员账号')
 const rows=await db.prepare("SELECT idempotency_key,amount,reason FROM member_coin_transactions WHERE member_id=? AND reason='tarzanc_reserved' ORDER BY idempotency_key").bind(member.id).all<{idempotency_key:string;amount:number;reason:string}>()
 return {tickets:stockRows(rows.results),balance:Number(account.coin_balance)}
}
export async function reserveTarzanCoins(db:DatabaseLike,member:Member,tickets:string[],count?:number,replaceTickets:string[]=[]){
 if(!Array.isArray(tickets))throw Error('预备额度请求无效')
 if(count!==undefined&&![1,10,100,1000].includes(count))throw Error('投币数量无效')
 if(!Array.isArray(replaceTickets)||replaceTickets.length>256||new Set(replaceTickets).size!==replaceTickets.length||replaceTickets.some(id=>!/^[a-f0-9-]{36}$/.test(id))||replaceTickets.some(id=>tickets.includes(id)))throw Error('预备额度请求无效')
 const denomination=count??100,minimum=count===undefined?5:1
 if(!db.transaction)throw Error('数据库需要事务支持')
 if(!Array.isArray(tickets)||!tickets.length||tickets.length>10||new Set(tickets).size!==tickets.length||tickets.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('预备额度请求无效')
 return db.transaction(async tx=>{
  const account=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(member.id).first<{coin_balance:number; is_vip:number}>()
  if(!account)throw Error('请先登录会员账号')
  let balance=Number(account.coin_balance)
  const keys=tickets.map(id=>'tarzanc:deposit:'+id)
  const old=await tx.prepare(`SELECT idempotency_key,amount,reason FROM member_coin_transactions WHERE member_id=? AND idempotency_key IN (${keys.map(()=>'?').join(',')})`).bind(member.id,...keys).all<{idempotency_key:string;amount:number;reason:string}>()
  if(old.results.length)return {tickets:stockRows(old.results),balance,duplicate:true}
  if(replaceTickets.length){
   const replacedKeys=replaceTickets.map(id=>'tarzanc:deposit:'+id),marks=replacedKeys.map(()=>'?').join(',');
   const rows=await tx.prepare(`SELECT amount FROM member_coin_transactions WHERE member_id=? AND reason='tarzanc_reserved' AND idempotency_key IN (${marks})`).bind(member.id,...replacedKeys).all<{amount:number}>()
   if(rows.results.length!==replaceTickets.length)throw Error('预备额度已变化，请重试')
   balance+=rows.results.reduce((sum,row)=>sum-Number(row.amount),0)
   await tx.prepare(`UPDATE member_coin_transactions SET reason='tarzanc_deposit_returned' WHERE member_id=? AND idempotency_key IN (${marks})`).bind(member.id,...replacedKeys).run()
  }
  const open=await tx.prepare("SELECT COUNT(*) AS n FROM member_coin_transactions WHERE member_id=? AND reason IN ('tarzanc_reserved','tarzanc_deposit')").bind(member.id).first<{n:number}>()
  const capacity=Math.max(0,256-Number(open?.n||0)),reserved:Array<{ticket:string;amount:number}>=[]
  if(!capacity)throw Error('请先退币后再继续投币')
  if(balance<minimum)throw Error('游戏币不足，无法投币')
  let budget=1000
  for(const ticket of tickets.slice(0,capacity)){
   if(balance<minimum||budget<minimum)break
   const amount=Math.min(denomination,balance,budget);balance-=amount;budget-=amount
   await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'tarzanc_reserved',?)").bind(member.id,-amount,balance,'tarzanc:deposit:'+ticket).run()
   reserved.push({ticket,amount})
  }
  if(balance>Number(account.coin_balance)&&balance>coinLimit(account.is_vip===1))throw Error('账号游戏币空间不足，请先使用部分游戏币')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  return {tickets:reserved,balance,duplicate:false}
 })
}
export async function activateTarzanCoin(db:DatabaseLike,member:Member,ticket:string){
 if(!/^[a-f0-9-]{36}$/.test(ticket||''))throw Error('投币记录无效')
 const key='tarzanc:deposit:'+ticket
 await db.prepare("UPDATE member_coin_transactions SET reason='tarzanc_deposit' WHERE member_id=? AND idempotency_key=? AND reason='tarzanc_reserved'").bind(member.id,key).run()
 const row=await db.prepare('SELECT reason,amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{reason:string;amount:number}>()
 if(row?.reason!=='tarzanc_deposit')throw Error('投币记录不匹配或已退币')
 return {ticket,amount:-Number(row.amount)}
}
export async function depositTarzanCoins(db:DatabaseLike,member:Member,requestId:string){
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(member.id).first<{coin_balance:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='tarzanc:deposit:'+requestId
  const old=await tx.prepare('SELECT amount,balance_after FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number;balance_after:number}>()
  if(old)return {receipt:requestId,amount:-Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const amount=tarzanDepositAmount(Number(locked.coin_balance)),balance=Number(locked.coin_balance)-amount
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'tarzanc_deposit',?)").bind(member.id,-amount,balance,key).run()
  return {receipt:requestId,amount,balance,duplicate:false}
 })
}
export async function returnTarzanCoins(db:DatabaseLike,member:Member,requestId:string,receipts:string[],amount:number){
 if(!db.transaction)throw Error('数据库需要事务支持')
 if(!Number.isSafeInteger(amount)||amount<0||amount>999999||!Array.isArray(receipts)||receipts.length<1||receipts.length>256||new Set(receipts).size!==receipts.length||receipts.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('退币数据无效')
 return db.transaction(async tx=>{
  const locked=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance,is_vip').bind(member.id).first<{coin_balance:number; is_vip:number}>()
  if(!locked)throw Error('请先登录会员账号')
  const key='tarzanc:return:'+requestId
  const old=await tx.prepare('SELECT amount FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member.id,key).first<{amount:number}>()
  if(old)return {amount:Number(old.amount),balance:Number(locked.coin_balance),duplicate:true}
  const placeholders=receipts.map(()=>'?').join(',')
  const keys=receipts.map(id=>'tarzanc:deposit:'+id)
  const paid=await tx.prepare(`SELECT idempotency_key FROM member_coin_transactions WHERE member_id=? AND reason IN ('tarzanc_deposit','tarzanc_reserved') AND amount<0 AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).all()
  if(paid.results.length!==receipts.length){const valid=new Set(paid.results.map(row=>String(row.idempotency_key)));throw Object.assign(Error('投币记录不匹配或已退币'),{invalidTickets:receipts.filter(id=>!valid.has('tarzanc:deposit:'+id))})}
  const balance=Number(locked.coin_balance)+amount
  if(balance>coinLimit(locked.is_vip===1))throw Error('账号游戏币空间不足，请先使用游戏币后再重试')
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,member.id).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'tarzanc_return',?)").bind(member.id,amount,balance,key).run()
  await tx.prepare(`UPDATE member_coin_transactions SET reason='tarzanc_deposit_returned' WHERE member_id=? AND idempotency_key IN (${placeholders})`).bind(member.id,...keys).run()
  return {amount,balance,duplicate:false}
 })
}
