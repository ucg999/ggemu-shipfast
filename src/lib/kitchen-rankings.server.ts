import type { DatabaseLike } from './postgres-d1.server.ts'

const game = 'kitchen-cuts-v1'
const active = 'kitchen-session-v1'
type Player = { id:string; displayName:string }
type Run = { id:string; member:string; action:'start'|'pickup'|'finish'; cuts:number; coins:number; bosses:number; ms:number }

import { coinLimit } from './member-coin-limits.ts'
const weekMs = 7*86400000
const offset = 5*3600000 // Monday 03:00 in Shanghai
export function kitchenWeek(now=Date.now()) {
  const d=new Date(now+offset)
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()-(d.getUTCDay()+6)%7)-offset
}
function stamp(ms:number){return new Date(ms).toISOString().slice(0,19).replace('T',' ')}
export async function kitchenTop(db:DatabaseLike, limit:1|3|10, start?:number) {
  const period=start===undefined?'':' AND created_at>=? AND created_at<?'
  const args=start===undefined?[]:[stamp(start),stamp(start+weekMs)]
  const {results}=await db.prepare(`
    WITH best AS (
      SELECT player_id,score,created_at,id,
        ROW_NUMBER() OVER(PARTITION BY player_id ORDER BY score DESC,created_at,id) AS rn
      FROM leaderboard_submissions WHERE game_id=? AND score>0 ${period}
    )
    SELECT s.player_id,p.nickname,s.score AS cuts FROM best s
    JOIN leaderboard_players p ON p.player_id=s.player_id WHERE s.rn=1
    ORDER BY s.score DESC,s.created_at,s.id LIMIT ?
  `).bind(game,...args,limit).all<{player_id:string;nickname:string;cuts:number}>()
  return results.map(r=>({memberId:r.player_id,name:r.nickname,value:Number(r.cuts)}))
}
export async function kitchenPrize(db:DatabaseLike,wallet:DatabaseLike,member:string|undefined,claim=false,now=Date.now()){
  const start=kitchenWeek(now)-weekMs
  const [winner]=await kitchenTop(db,1,start)
  const period=stamp(start+offset).slice(0,10)
  const info={period,champion:winner?.name,score:winner?.value,eligible:false,paid:false,credited:0}
  if(!member||winner?.memberId!==member)return info
  const key='kitchen-weekly:'+period
  const paid=async(tx:DatabaseLike)=>!!await tx.prepare('SELECT 1 FROM member_coin_transactions WHERE member_id=? AND idempotency_key=?').bind(member,key).first()
  if(!claim)return {...info,eligible:true,paid:await paid(wallet)}
  if(!wallet.transaction)throw Error('会员钱包暂不可用')
  return wallet.transaction(async tx=>{
    await tx.prepare('UPDATE members SET coin_balance=coin_balance WHERE id=?').bind(member).run()
    if(await paid(tx))return {...info,eligible:true,paid:true}
    const account=await tx.prepare('SELECT coin_balance,is_vip FROM members WHERE id=?').bind(member).first<{coin_balance:number;is_vip:number}>()
    if(!account||Number(account.coin_balance)>coinLimit(account?.is_vip === 1)-1000)throw new RangeError('会员币余额空间不足，请预留 1000 币后再领取')
    await tx.prepare('UPDATE members SET coin_balance=coin_balance+1000,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(member).run()
    await tx.prepare("INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) SELECT id,1000,coin_balance,'kitchen_weekly_reward',? FROM members WHERE id=?").bind(key,member).run()
    return {...info,eligible:true,paid:true,credited:1000}
  })
}

export async function kitchenRun(db:DatabaseLike, player:Player, run:Run) {
  if (!run || run.member!==player.id || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(run.id))
    throw new RangeError('请使用开局会员账号')
  const key=game+':'+player.id+':'+run.id
  if (run.action==='start') {
    await db.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score,duration_ms) VALUES(?,?,?,0,0) ON CONFLICT(submission_key) DO NOTHING')
      .bind(key,active,player.id).run()
    return {ok:true}
  }
  const {bosses,cuts,ms,coins}=run
  if (!['pickup','finish'].includes(run.action)||![bosses,cuts,ms,coins].every(n=>Number.isSafeInteger(n)&&n>=0)
    || ms>86400000 || coins>bosses*10 || bosses*31>cuts || cuts>14+Math.ceil(ms/100)+bosses*3 || (run.action==='pickup'&&!coins))
    throw new RangeError('本局成绩无效')
  const state=()=>db.prepare('SELECT game_id,score,duration_ms,created_at FROM leaderboard_submissions WHERE submission_key=? AND player_id=?')
    .bind(key,player.id).first<{game_id:string;score:number;duration_ms:number;created_at:string}>()
  const row=await state()
  if(!row) throw new RangeError('未找到该局')
  const age=Date.now()-Date.parse(String(row.created_at).replace(' ','T').replace(/(\d)$/,'$1Z'))
  if (row.game_id===game && run.action==='finish' && row.score===cuts) return {ok:true}
  if(row.game_id!==active||!Number.isFinite(age)||ms>age+5000||ms<row.duration_ms||bosses*3000>ms)
    throw new RangeError('本局时间或状态无效')
  if(run.action==='pickup')return grantPickup(db,player.id,key,coins,ms,Date.now())
  if(row.score!==coins)throw new RangeError('请先结算本局奖励')
  await db.batch([
    db.prepare('INSERT INTO leaderboard_players(player_id,nickname) VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET nickname=excluded.nickname').bind(player.id,Array.from(player.displayName||'会员').slice(0,24).join('')),
    db.prepare('UPDATE leaderboard_submissions SET game_id=?,score=?,duration_ms=?,created_at=CURRENT_TIMESTAMP WHERE submission_key=? AND game_id=? AND score=?')
      .bind(game,cuts,ms,key,active,coins),
  ])
  const saved=await state()
  if(saved?.game_id!==game||saved.score!==cuts)throw new RangeError('成绩未确认')
  return {ok:true}
}

export const kitchenPoolLimit=10000
const poolKey=(now:number)=>'kitchen-pool:'+kitchenWeek(now)
export async function kitchenPool(db:DatabaseLike,now=Date.now()){
  const key=poolKey(now)
  const row=await db.prepare('SELECT score FROM leaderboard_submissions WHERE submission_key=?').bind(key).first<{score:number}>()
  return {limit:kitchenPoolLimit,remaining:Math.max(0,kitchenPoolLimit-Number(row?.score||0)),resetAt:kitchenWeek(now)+weekMs}
}
async function grantPickup(db:DatabaseLike,member:string,key:string,coins:number,ms:number,now:number){
  if(!db.transaction)throw Error('奖池暂不可用')
  return db.transaction(async tx=>{
    const week=poolKey(now)
    // Serialize the shared weekly counter before checking the per-run receipt.
    await tx.prepare("INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,'kitchen-pool','pool',0) ON CONFLICT(submission_key) DO UPDATE SET score=leaderboard_submissions.score").bind(week).run()
    const activeRun=await tx.prepare('SELECT score FROM leaderboard_submissions WHERE submission_key=? AND game_id=?').bind(key,active).first<{score:number}>()
    if(!activeRun || activeRun.score>coins)throw new RangeError('请按顺序结算')
    const receipt=key+':collected'
    const prev=await tx.prepare('SELECT score FROM leaderboard_submissions WHERE submission_key=?').bind(receipt).first<{score:number}>()
    const pool=await kitchenPool(tx,now)
    const grant=Math.min(pool.remaining,coins-activeRun.score)
    const earned=Number(prev?.score||0)+grant
    if(activeRun.score!==coins){
      await tx.prepare('UPDATE leaderboard_submissions SET score=score+? WHERE submission_key=?').bind(grant,week).run()
      await tx.prepare("INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,'kitchen-pickup',?,?) ON CONFLICT(submission_key) DO UPDATE SET score=excluded.score").bind(receipt,member,earned).run()
      await tx.prepare('UPDATE leaderboard_submissions SET score=?,duration_ms=? WHERE submission_key=? AND game_id=?').bind(coins,ms,key,active).run()
    }
    return {ok:true,earned,pool:{...pool,remaining:pool.remaining-grant}}
  })
}
