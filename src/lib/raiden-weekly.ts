import type { DatabaseLike } from './postgres-d1.server.ts'
import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'

export function raidenWeek(now=Date.now()){
 const date=new Date(now+8*3600000)
 date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7)
 return date.toISOString().slice(0,10)
}

export function arcadeWeek(actor:string, now=Date.now()){
 const scope=actor.startsWith('arcade:')?actor.split(':')[1]+':':''
 return scope+raidenWeek(now)
}

export async function purchaseRaidenCoin(db:DatabaseLike,actor:string,memberId:string|null,name:string,requestId:string,funding:'browser'|'member',now=Date.now()){
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  await tx.prepare('INSERT OR IGNORE INTO raiden_players(actor_key,member_id,display_name) VALUES (?,?,?)').bind(actor,memberId,name).run()
  await tx.prepare('UPDATE raiden_players SET display_name=? WHERE actor_key=?').bind(name,actor).run()
  const existing=await tx.prepare('SELECT actor_key,funding FROM raiden_coin_receipts WHERE request_id=?').bind(requestId).first<{actor_key:string;funding:string}>()
  if(existing){if(existing.actor_key!==actor||existing.funding!==funding)throw Error('投币记录不匹配');return {ticket:requestId,duplicate:true}}
  if(funding==='member'){
   if(!memberId)throw Error('请先登录会员账号')
   const row=await tx.prepare('UPDATE members SET coin_balance=coin_balance-1 WHERE id=? AND coin_balance>=1 RETURNING coin_balance').bind(memberId).first<{coin_balance:number}>()
   if(!row)throw Error('网站游戏币不足')
   await tx.prepare(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,-1,?,'raiden_coin',?)`).bind(memberId,row.coin_balance,'raiden:coin:'+requestId).run()
  }
  await tx.prepare('INSERT INTO raiden_coin_receipts(request_id,actor_key,funding,period_key,created_ms) VALUES (?,?,?,?,?)').bind(requestId,actor,funding,arcadeWeek(actor,now),now).run()
  return {ticket:requestId,duplicate:false}
 })
}

// Reserve a small, device-bound batch; retries reuse the same receipt IDs.
export async function reserveRaidenCoins(db:DatabaseLike,actor:string,memberId:string,name:string,device:string,ids:string[],now=Date.now()){
 if(!db.transaction)throw Error('数据库需要事务支持')
 if(ids.length<1||ids.length>10||new Set(ids).size!==ids.length||ids.some(id=>!/^[a-f0-9-]{36}$/.test(id)))throw Error('投币请求无效')
 return db.transaction(async tx=>{
  await tx.prepare('INSERT OR IGNORE INTO raiden_players(actor_key,member_id,display_name) VALUES (?,?,?)').bind(actor,memberId,name).run()
  await tx.prepare('UPDATE raiden_players SET display_name=? WHERE actor_key=?').bind(name,actor).run()
  const rows=await tx.prepare('SELECT request_id,actor_key,funding FROM raiden_coin_receipts WHERE request_id IN ('+ids.map(()=>'?').join(',')+')').bind(...ids).all<{request_id:string;actor_key:string;funding:string}>()
  if(rows.results.length){
   if(!rows.results.some(row=>row.request_id===ids[0])||rows.results.some(row=>row.actor_key!==actor||!(row.funding==='reserve:'+device||row.funding.startsWith('spent:'))))throw Error('投币记录不匹配')
   return {tickets:rows.results.filter(row=>row.funding==='reserve:'+device).map(row=>row.request_id),duplicate:true}
  }
  const member=await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=? RETURNING coin_balance').bind(memberId).first<{coin_balance:number}>()
  const count=Math.min(ids.length,Number(member?.coin_balance||0))
  if(count<1)throw Error('网站游戏币不足')
  const balance=Number(member!.coin_balance)-count
  await tx.prepare('UPDATE members SET coin_balance=? WHERE id=?').bind(balance,memberId).run()
  await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'raiden_coin',?)").bind(memberId,-count,balance,'raiden:reserve:'+ids[0]).run()
  await tx.prepare('INSERT INTO raiden_coin_receipts(request_id,actor_key,funding,period_key,created_ms) VALUES '+ids.slice(0,count).map(()=>'(?,?,?,?,?)').join(',')).bind(...ids.slice(0,count).flatMap(id=>[id,actor,'reserve:'+device,arcadeWeek(actor,now),now])).run()
  return {tickets:ids.slice(0,count),balance,duplicate:false}
 })
}

export async function activateRaidenCoin(db:DatabaseLike,actor:string,device:string,ticket:string,requestId:string,now=Date.now()){
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  const row=await tx.prepare('UPDATE raiden_coin_receipts SET funding=?,period_key=? WHERE request_id=? AND actor_key=? AND funding=? RETURNING request_id').bind('spent:'+requestId,arcadeWeek(actor,now),ticket,actor,'reserve:'+device).first()
  if(!row){const prior=await tx.prepare('SELECT funding FROM raiden_coin_receipts WHERE request_id=? AND actor_key=?').bind(ticket,actor).first<{funding:string}>();if(prior?.funding!=='spent:'+requestId)throw Error('投币额度不可用')}
  return {ticket}
 })
}

export async function saveRaidenWeekly(db:DatabaseLike,actor:string,ticket:string,score:number,now=Date.now()){
 if(!actor.includes('member:'))return
 const period=arcadeWeek(actor,now)
 await db.prepare(`INSERT INTO raiden_weekly_scores(period_key,actor_key,best_score,achieved_ms)
 SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM raiden_coin_receipts WHERE request_id=? AND actor_key=? AND period_key=? AND (funding IN ('browser','member') OR funding LIKE 'spent:%'))
 ON CONFLICT(period_key,actor_key) DO UPDATE SET best_score=excluded.best_score,achieved_ms=excluded.achieved_ms
 WHERE excluded.best_score>raiden_weekly_scores.best_score`).bind(period,actor,score,now,ticket,actor,period).run()
}

export async function settleRaidenWeeks(db:DatabaseLike,current=raidenWeek(),minimum=''){
 const periods=await db.prepare(`SELECT DISTINCT s.period_key FROM raiden_weekly_scores s LEFT JOIN raiden_weekly_awards a ON a.period_key=s.period_key WHERE s.period_key>=? AND s.period_key<? AND a.period_key IS NULL ORDER BY s.period_key LIMIT 8`).bind(minimum,current).all<{period_key:string}>()
 for(const row of periods.results)await db.prepare(`INSERT OR IGNORE INTO raiden_weekly_awards(period_key,actor_key,amount)
 SELECT period_key,actor_key,1000 FROM raiden_weekly_scores WHERE period_key=? AND actor_key LIKE '%member:%' AND best_score>0 ORDER BY best_score DESC,achieved_ms,actor_key LIMIT 1`).bind(row.period_key).run()
}

export async function claimRaidenWeekly(db:DatabaseLike,actor:string,memberId:string|null,period:string,requestId:string){
 if(!memberId)throw Error('请先登录会员账号')
 if(!db.transaction)throw Error('数据库需要事务支持')
 return db.transaction(async tx=>{
  await tx.prepare('UPDATE raiden_weekly_awards SET claimed=claimed WHERE period_key=? AND actor_key=?').bind(period,actor).run()
  const award=await tx.prepare('SELECT amount,claimed,claim_request FROM raiden_weekly_awards WHERE period_key=? AND actor_key=?').bind(period,actor).first<{amount:number;claimed:number;claim_request:string|null}>()
  if(!award)throw Error('没有可领取的周榜奖励')
  const amount=Number(award.amount)
  if(Number(award.claimed)){
   if(!memberId&&award.claim_request!==requestId)throw Error('奖励已领取')
   return {amount,destination:memberId?'member':'browser',receipt:'raiden:weekly:'+period,duplicate:true}
  }
  if(memberId){
   const key='raiden:weekly:'+period
   const prior=await tx.prepare('SELECT 1 AS found FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(memberId,key).first()
   if(!prior){
    const row=await tx.prepare('UPDATE members SET coin_balance=coin_balance+? WHERE id=? AND coin_balance<=? RETURNING coin_balance').bind(amount,memberId,MAX_MEMBER_COIN_BALANCE-amount).first<{coin_balance:number}>()
    if(!row)throw Error('账号游戏币空间不足，请先使用游戏币再领奖')
    await tx.prepare(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES (?,?,?,'raiden_weekly_reward',?)`).bind(memberId,amount,row.coin_balance,key).run()
   }
  }
  await tx.prepare('UPDATE raiden_weekly_awards SET claimed=1,claim_request=? WHERE period_key=? AND actor_key=?').bind(requestId,period,actor).run()
  return {amount,destination:memberId?'member':'browser',receipt:'raiden:weekly:'+period,duplicate:false}
 })
}
