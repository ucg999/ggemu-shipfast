import { VIP_COIN_BALANCE, MEMBER_LIMIT_SQL } from './member-coin-limits.ts'
import { applyPokeWallet, pokeBalance, readPokeProfile, type PokeStores } from './poke-arena-store.ts'
import { upgradePokeState } from './poke-arena.ts'
import { challengeBattle, shuffleChallengeDefender, transferChallengeFunds, validateChallengeSetup, type ChallengeSetup } from './poke-challenge.ts'

export type ChallengeInput={action:'join';team:number[];bankroll:number;maxStake:number}|{action:'exit';browserCapacity?:number}|{action:'match';order?:number[];targetId?:string;stake?:number}
type Entry={member_id:string;nickname:string;setup_json:string;bankroll:number;max_stake:number;status:string;version:number;busy_operation_id:string|null;last_operation_id:string|null;last_match_id:string|null;locked_until:number;wins:number;losses:number}
type Funding={member_id:string;operation_id:string;request_json:string;kind:string;delta:number;setup_json:string;status:string;error:string|null}
type Match={id:string;attacker:string;defender:string;attacker_name:string;defender_name:string;stake:number;attacker_won:number;seed:number;setup_json:string;started_at:number;ends_at:number;status:string}
const entry=(stores:PokeStores,id:string)=>stores.game.prepare('SELECT * FROM poke_challenge_entries WHERE member_id=?').bind(id).first<Entry>()
const setup=(row:Entry)=>({...JSON.parse(row.setup_json),bankroll:row.bankroll,maxStake:row.max_stake}) as ChallengeSetup
const matchView=(row:Match,memberId:string)=>({id:row.id,attacker:row.attacker_name,defender:row.defender_name,stake:row.stake,won:(row.attacker===memberId)===Boolean(row.attacker_won),startedAt:row.started_at,endsAt:row.ends_at})
function publicEntry(row:Entry){return{memberId:row.member_id,nickname:row.nickname,team:(JSON.parse(row.setup_json).team??[]) as number[],bankroll:row.bankroll,maxStake:row.max_stake,status:row.status,lockedUntil:row.locked_until,wins:row.wins,losses:row.losses,pending:Boolean(row.busy_operation_id)}}

async function recoverFunding(stores:PokeStores,row:Entry){
 if(!row.busy_operation_id)return
 const op=await stores.game.prepare('SELECT * FROM poke_challenge_funding WHERE member_id=? AND operation_id=?').bind(row.member_id,row.busy_operation_id).first<Funding>()
 if(!op)throw new Error('挑战资金操作待恢复，请稍后重试')
 if(op.status==='done')return
 if(op.status==='failed')throw new Error(op.error??'挑战资金操作失败')
 const browserExit=op.kind==='exit'&&JSON.parse(op.request_json).browserCapacity!==undefined
 try{if(!browserExit)await applyPokeWallet(stores.wallet,row.member_id,op.operation_id,Number(op.delta),true,'poke-challenge')}catch(error){
  const message=error instanceof Error?error.message:''
  if(message==='会员游戏币不足'||message.startsWith('会员余额将超过'))await stores.game.batch([
    stores.game.prepare("UPDATE poke_challenge_entries SET status=?,busy_operation_id=NULL WHERE member_id=? AND busy_operation_id=?").bind(op.kind==='join'?'closed':(JSON.parse(op.setup_json).previousStatus??(row.bankroll>0?'active':'out')),row.member_id,op.operation_id),
   stores.game.prepare("UPDATE poke_challenge_funding SET status='failed',error=?,setup_json='{}' WHERE member_id=? AND operation_id=?").bind(message,row.member_id,op.operation_id),
  ])
  throw error
 }
 const config=JSON.parse(op.setup_json) as ChallengeSetup,joining=op.kind==='join',bankroll=joining?config.bankroll:row.bankroll-op.delta
 await stores.game.batch([
  stores.game.prepare(`UPDATE poke_challenge_entries SET bankroll=?,status=?,busy_operation_id=NULL,last_operation_id=?,version=version+1,updated_at=CURRENT_TIMESTAMP
    WHERE member_id=? AND busy_operation_id=?`).bind(bankroll,joining?'active':bankroll>0?'parked':'closed',op.operation_id,row.member_id,op.operation_id),
  stores.game.prepare(`UPDATE poke_challenge_funding SET status='done',setup_json='{}' WHERE member_id=? AND operation_id=?
    AND EXISTS(SELECT 1 FROM poke_challenge_entries WHERE member_id=? AND last_operation_id=?)`).bind(row.member_id,op.operation_id,row.member_id,op.operation_id),
 ])
}

export async function challengeView(stores:PokeStores,memberId:string,now=Date.now()){
 let own=await entry(stores,memberId)
 if(own?.busy_operation_id){await recoverFunding(stores,own);own=await entry(stores,memberId)}
 const [stages,history,balance]=await Promise.all([
  stores.game.prepare("SELECT * FROM poke_challenge_entries WHERE status='active' AND bankroll>0 ORDER BY updated_at DESC,member_id LIMIT 20").all<Entry>(),
  stores.game.prepare("SELECT * FROM poke_challenge_matches WHERE (attacker=? OR defender=?) AND status='done' ORDER BY started_at DESC LIMIT 10").bind(memberId,memberId).all<Match>(),
  pokeBalance(stores.wallet,memberId),
 ])
 return{own:own?publicEntry(own):null,stages:stages.results.map(publicEntry),history:history.results.map(row=>matchView(row,memberId)),balance,serverNow:now}
}
export type ChallengeView=Awaited<ReturnType<typeof challengeView>>

export async function challengeDefenseReport(stores:PokeStores,memberId:string,since:number,now=Date.now()){
 const after=Number.isSafeInteger(since)&&since>=0?Math.min(since,now):0
 const filter="defender=? AND status='done' AND ends_at>? AND ends_at<=?"
 const [summary,matches]=await Promise.all([
  stores.game.prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN attacker_won=0 THEN 1 ELSE 0 END),0) AS wins,COALESCE(SUM(CASE WHEN attacker_won=0 THEN stake ELSE -stake END),0) AS coins FROM poke_challenge_matches WHERE ${filter}`).bind(memberId,after,now).first<{total:number;wins:number;coins:number}>(),
  stores.game.prepare(`SELECT * FROM poke_challenge_matches WHERE ${filter} ORDER BY ends_at DESC,id DESC LIMIT 10`).bind(memberId,after,now).all<Match>(),
 ])
 return{total:Number(summary?.total??0),wins:Number(summary?.wins??0),coins:Number(summary?.coins??0),matches:matches.results.map(row=>matchView(row,memberId)),through:now}
}
export type ChallengeDefenseReport=Awaited<ReturnType<typeof challengeDefenseReport>>

export async function readChallengeMatch(stores:PokeStores,memberId:string,id:string){
 const row=await stores.game.prepare("SELECT * FROM poke_challenge_matches WHERE id=? AND (attacker=? OR defender=?) AND status='done'").bind(id,memberId,memberId).first<Match>()
 if(!row)throw new Error('无法查看此挑战对战')
 const configs=JSON.parse(row.setup_json) as ChallengeSetup[]
 return{battle:challengeBattle(configs[0],configs[1],row.seed,row.started_at,row.id),match:matchView(row,memberId)}
}

async function fundChallenge(stores:PokeStores,memberId:string,nickname:string,id:string,input:ChallengeInput,now:number){
 const request=JSON.stringify(input)
 const prior=await stores.game.prepare('SELECT * FROM poke_challenge_funding WHERE member_id=? AND operation_id=?').bind(memberId,id).first<Funding>()
 if(prior){
  if(prior.request_json!==request)throw new Error('操作编号已用于另一项请求')
  if(prior.status==='failed')throw new Error(prior.error??'操作已拒绝')
  const row=await entry(stores,memberId);if(row?.busy_operation_id)await recoverFunding(stores,row)
  return input.action==='exit'&&input.browserCapacity!==undefined?Number(prior.delta):0
 }
 if(await stores.game.prepare('SELECT 1 AS found FROM poke_challenge_matches WHERE id=?').bind(id).first())throw new Error('操作编号已用于另一项请求')
 let row=await entry(stores,memberId)
 if(row?.busy_operation_id){await recoverFunding(stores,row);row=await entry(stores,memberId)}
 if(row&&row.locked_until>now)throw new Error('正在对战，请在本场结束后退出或调整')
 let config:ChallengeSetup,delta:number
 if(input.action==='join'){
  if(row&&row.status!=='closed'&&!(row.status==='out'&&row.bankroll===0))throw new Error('请先退出舞台并取回游戏币，再重新设置')
  const profile=await readPokeProfile(stores,memberId,nickname),state=upgradePokeState(JSON.parse(profile.state_json))
  config={team:input.team,bankroll:input.bankroll,maxStake:input.maxStake,levels:Object.fromEntries((Array.isArray(input.team)?input.team:[]).map(index=>[index,state.levels[index]??1]))}
  validateChallengeSetup(config,state.owned)
  delta=-config.bankroll
  await stores.game.prepare('INSERT OR IGNORE INTO poke_challenge_entries(member_id,nickname) VALUES(?,?)').bind(memberId,nickname).run()
 }else{
  if(!row||!['active','out','parked'].includes(row.status))throw new Error('当前没有可退出的挑战舞台')
  config={...setup(row),...{previousStatus:row.status}}
  const browserCapacity=input.action==='exit'?input.browserCapacity:undefined
  if(browserCapacity!==undefined&&(!Number.isSafeInteger(browserCapacity)||browserCapacity<0||browserCapacity>VIP_COIN_BALANCE))throw new Error('浏览器游戏币袋容量无效')
  delta=Math.min(row.bankroll,browserCapacity??Math.max(0,Number((await stores.wallet.prepare(`SELECT ${MEMBER_LIMIT_SQL}-coin_balance AS room FROM members WHERE id=?`).bind(memberId).first<{room:number}>())?.room || 0)))
  if(!delta&&row.bankroll>0)throw new Error(browserCapacity===undefined?'会员余额将超过上限，请先使用部分游戏币再取回':'浏览器游戏币袋已满，请先使用部分游戏币再取回')
 }
 const joining=input.action==='join',status=joining?'funding':'withdrawing'
 await stores.game.batch([
  stores.game.prepare(`UPDATE poke_challenge_entries SET status=?,busy_operation_id=?,nickname=?,setup_json=?,max_stake=?,version=version+1
    WHERE member_id=? AND version=? AND busy_operation_id IS NULL AND locked_until<=? AND ${joining?"(status='closed' OR (status='out' AND bankroll=0))":"status IN ('active','out','parked')"}`)
    .bind(status,id,nickname,JSON.stringify(config),config.maxStake,memberId,row?.version??0,now),
  stores.game.prepare(`INSERT OR IGNORE INTO poke_challenge_funding(member_id,operation_id,request_json,kind,delta,setup_json)
    SELECT ?,?,?,?,?,? FROM poke_challenge_entries WHERE member_id=? AND busy_operation_id=?`)
    .bind(memberId,id,request,input.action,delta,JSON.stringify(config),memberId,id),
 ])
 const reserved=await entry(stores,memberId)
 if(!reserved||reserved.busy_operation_id!==id)throw new Error('挑战状态刚刚变化，请刷新后重试')
 await recoverFunding(stores,reserved)
 return input.action==='exit'&&input.browserCapacity!==undefined?delta:0
}

async function createMatch(stores:PokeStores,memberId:string,id:string,now:number,seed:number,order?:number[],targetId?:string,requestedStake?:number){
 if(targetId!==undefined&&(typeof targetId!=='string'||!targetId.length||targetId.length>128||targetId===memberId))throw new Error('请选择其他训练家作为对手')
 if(requestedStake!==undefined&&(!Number.isSafeInteger(requestedStake)||requestedStake<1))throw new Error('挑战游戏币须为正整数')
 const old=await stores.game.prepare('SELECT * FROM poke_challenge_matches WHERE id=?').bind(id).first<Match>()
 if(old){if(old.attacker!==memberId||targetId&&old.defender!==targetId||requestedStake!==undefined&&old.stake!==requestedStake||order&&JSON.stringify((JSON.parse(old.setup_json) as ChallengeSetup[])[0].team)!==JSON.stringify(order))throw new Error('操作编号已使用');return{match:old,battle:undefined}}
 if(await stores.game.prepare('SELECT 1 AS found FROM poke_challenge_funding WHERE member_id=? AND operation_id=?').bind(memberId,id).first())throw new Error('操作编号已用于另一项请求')
 const a=await entry(stores,memberId)
 if(!a||a.status!=='active'||a.busy_operation_id||a.bankroll<1)throw new Error('请先携带游戏币加入挑战舞台')
 if(a.locked_until>now)throw new Error('本场尚未结束，请稍候')
 const target=targetId?await entry(stores,targetId):null
 if(targetId&&(!target||target.status!=='active'||target.busy_operation_id||target.locked_until>now||target.bankroll<1))throw new Error('这位训练家暂时无法接受挑战，请重新选择')
 const candidates=target?[target]:(await stores.game.prepare(`SELECT * FROM poke_challenge_entries WHERE status='active' AND locked_until<=? AND bankroll>0 AND busy_operation_id IS NULL AND member_id<>? ORDER BY updated_at,member_id LIMIT 100`).bind(now,memberId).all<Entry>()).results
 if(!candidates.length)throw new Error('暂时没有可挑战的玩家，请稍后再来')
 const b=candidates[seed%candidates.length],configs=[setup(a),setup(b)],limit=Math.min(a.max_stake,b.max_stake,a.bankroll,b.bankroll),stake=requestedStake??limit
 if(stake>limit)throw new Error(`本场挑战游戏币最多${limit}币，请调整金额`)
 if(order){if(!Array.isArray(order)||order.length!==3||new Set(order).size!==3||order.some(i=>!configs[0].team.includes(i)))throw new Error('本次出场顺序须由报名的三只宠物组成');configs[0].team=[...order]}
 // Freeze a fresh defensive order in this match snapshot so retries and replays agree.
 configs[1].team=shuffleChallengeDefender(configs[1].team,seed)
 const plan=challengeBattle(configs[0],configs[1],seed,now,id),winner=plan.won?a:b,loser=plan.won?b:a
 const transfer=transferChallengeFunds(winner.bankroll,loser.bankroll,stake),aFunds=plan.won?transfer.winner:transfer.loser,bFunds=plan.won?transfer.loser:transfer.winner
 await stores.game.batch([
  stores.game.prepare(`INSERT OR IGNORE INTO poke_challenge_matches(id,attacker,defender,attacker_name,defender_name,stake,attacker_won,seed,setup_json,started_at,ends_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,? FROM poke_challenge_entries a,poke_challenge_entries b
    WHERE a.member_id=? AND b.member_id=? AND a.version=? AND b.version=? AND a.status='active' AND b.status='active'
    AND a.busy_operation_id IS NULL AND b.busy_operation_id IS NULL AND a.locked_until<=? AND b.locked_until<=? AND a.bankroll>=? AND b.bankroll>=?`)
    .bind(id,memberId,b.member_id,a.nickname,b.nickname,stake,plan.won?1:0,seed,JSON.stringify(configs),now,now+plan.duration,memberId,b.member_id,a.version,b.version,now,now,stake,stake),
  ...[[a,aFunds,plan.won],[b,bFunds,!plan.won]].map(([raw,amounts,won])=>{
   const row=raw as Entry,bankroll=amounts as number
   return stores.game.prepare(`UPDATE poke_challenge_entries SET bankroll=?,status=?,locked_until=?,last_match_id=?,version=version+1,wins=wins+?,losses=losses+?,updated_at=CURRENT_TIMESTAMP
     WHERE member_id=? AND version=? AND EXISTS(SELECT 1 FROM poke_challenge_matches WHERE id=? AND status='pending')`)
     .bind(bankroll,bankroll?'active':'out',now+plan.duration,id,won?1:0,won?0:1,row.member_id,row.version,id)
  }),
  stores.game.prepare(`UPDATE poke_challenge_matches SET status='done' WHERE id=? AND status='pending'
    AND (SELECT COUNT(*) FROM poke_challenge_entries WHERE member_id IN (?,?) AND last_match_id=?)=2`).bind(id,memberId,b.member_id,id),
 ])
 const match=await stores.game.prepare('SELECT * FROM poke_challenge_matches WHERE id=?').bind(id).first<Match>()
 if(!match||match.status!=='done')throw new Error('对手刚被其他玩家挑战，请重新匹配')
 // Reuse only the plan matching the committed snapshot; a concurrent retry may have won the insert.
 const samePlan=match.seed===seed&&match.started_at===now&&match.setup_json===JSON.stringify(configs)
 return{match,battle:samePlan?plan:undefined}
}

export async function executeChallenge(stores:PokeStores,memberId:string,nickname:string,id:string,input:ChallengeInput,now=Date.now(),seed=Math.floor(Math.random()*4294967296)){
 if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error('操作编号无效')
 if(!input||!['join','exit','match'].includes(input.action))throw new Error('挑战操作无效')
 if(input.action==='match'){
  const {match,battle:computed}=await createMatch(stores,memberId,id,now,seed,input.order,input.targetId,input.stake)
  // Only compact setup snapshots and a seed persist; the full animation stays in memory.
  let battle=computed
  if(!battle){const configs=JSON.parse(match.setup_json) as ChallengeSetup[];battle=challengeBattle(configs[0],configs[1],match.seed,match.started_at,match.id)}
  return{...await challengeView(stores,memberId,now),battle,match:matchView(match,memberId)}
 }
 const browserReturned=await fundChallenge(stores,memberId,nickname,id,input,now)
 return {...await challengeView(stores,memberId,now),browserReturned}
}
