import { MEMBER_LIMIT_SQL } from './member-coin-limits.ts'
import { applyPokeInput, levelRankingForm, POKEMON, newPokeState, rankingRecords, upgradePokeState, type PokeInput, type PokeState } from './poke-arena.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'
import { CHALLENGE_SCHEMA } from './poke-challenge-schema.ts'
import { replayOfflinePoke, type PokeOfflineBatch } from './poke-offline.ts'

export const POKE_SCHEMA = [
  ...CHALLENGE_SCHEMA,
  `CREATE TABLE IF NOT EXISTS poke_arena_profiles(member_id TEXT PRIMARY KEY, nickname TEXT NOT NULL, state_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, busy_operation_id TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS poke_arena_operations(member_id TEXT NOT NULL, operation_id TEXT NOT NULL, request_json TEXT NOT NULL, next_state_json TEXT NOT NULL, delta INTEGER NOT NULL, base_version INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', error TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(member_id,operation_id))`,
  `CREATE TABLE IF NOT EXISTS poke_arena_rankings(member_id TEXT PRIMARY KEY, nickname TEXT NOT NULL, pokemon_count INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, best_streak INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  ...['pokemon_count','wins','best_streak'].map(metric=>`CREATE INDEX IF NOT EXISTS idx_poke_rank_${metric} ON poke_arena_rankings(${metric} DESC, updated_at, member_id)`),
  `CREATE INDEX IF NOT EXISTS idx_poke_snapshot_cleanup ON poke_arena_operations(member_id,operation_id) WHERE status IN ('done','failed') AND next_state_json <> '{}'`,
]
type Profile = {member_id:string;nickname:string;state_json:string;version:number;busy_operation_id:string|null}
type Operation = {member_id:string;operation_id:string;request_json:string;next_state_json:string;delta:number;base_version:number;status:string;error:string|null}
export type PokeStores = {game:DatabaseLike;wallet:DatabaseLike}
export class PokeOperationRejected extends Error {}
export async function ensurePokeSchema(db:DatabaseLike){await db.batch(POKE_SCHEMA.map(query=>db.prepare(query)))}
export async function pokeBalance(db:DatabaseLike,memberId:string){const row=await db.prepare('SELECT coin_balance FROM members WHERE id = ?').bind(memberId).first<{coin_balance:number}>();if(!row)throw new Error('会员账户不存在');return Number(row.coin_balance)}

export async function applyPokeWallet(db:DatabaseLike,memberId:string,operationId:string,delta:number,strictCredit=false,namespace:'poke-arena'|'poke-challenge'='poke-arena'){
  if(!delta)return
  const key=`${namespace}:${operationId}`
  // The first statement locks the member row before checking the receipt. The
  // debit/credit and receipt share one wallet transaction, including retries.
  await db.batch([
    db.prepare('UPDATE members SET coin_balance = coin_balance WHERE id = ?').bind(memberId),
    db.prepare(`INSERT OR IGNORE INTO member_coin_transactions(member_id, amount, balance_after, reason, idempotency_key)
      SELECT id, CASE WHEN coin_balance + ? > coin_balance AND coin_balance + ? > ${MEMBER_LIMIT_SQL} THEN CASE WHEN coin_balance >= ${MEMBER_LIMIT_SQL} THEN 0 ELSE ${MEMBER_LIMIT_SQL} - coin_balance END ELSE ? END,
      CASE WHEN coin_balance + ? > coin_balance AND coin_balance + ? > ${MEMBER_LIMIT_SQL} THEN CASE WHEN coin_balance >= ${MEMBER_LIMIT_SQL} THEN coin_balance ELSE ${MEMBER_LIMIT_SQL} END ELSE coin_balance + ? END, 'poke_arena', ?
      FROM members WHERE id = ? AND coin_balance + ? >= 0 AND (? = 0 OR coin_balance + ? <= ${MEMBER_LIMIT_SQL})`).bind(delta,delta,delta,delta,delta,delta,key,memberId,delta,strictCredit?1:0,delta),
    db.prepare(`UPDATE members SET coin_balance = (SELECT balance_after FROM member_coin_transactions WHERE member_id = ? AND idempotency_key = ?), updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND changes() = 1`).bind(memberId,key,memberId),
  ])
  const receipt=await db.prepare('SELECT amount FROM member_coin_transactions WHERE member_id = ? AND idempotency_key = ?').bind(memberId,key).first<{amount:number}>()
  if(!receipt&&strictCredit&&delta>0)throw new Error('会员余额将超过上限，请先使用部分游戏币再取回')
  if(!receipt||((delta<0||strictCredit)&&Number(receipt.amount)!==delta))throw new Error(delta<0?'会员游戏币不足':'游戏币记账待恢复，请重试')
}

async function completeOperation(stores:PokeStores,profile:Profile,op:Operation){
  if(op.status==='failed')throw new PokeOperationRejected(op.error??'此操作未完成')
  if(op.status==='done')return
  if(profile.busy_operation_id!==op.operation_id)throw new Error('游戏状态已更新，请刷新后重试')
  try {await applyPokeWallet(stores.wallet,op.member_id,op.operation_id,Number(op.delta))}
  catch(error){
    // Business rejections release the reservation. Network errors retain it so
    // a retry can recover an already-applied wallet receipt without duplicates.
    const message=error instanceof Error?error.message:''
    if(message==='会员游戏币不足'&&JSON.parse(op.request_json)?.mode!=='offline-settle')await stores.game.batch([
      stores.game.prepare(`UPDATE poke_arena_operations SET status = 'failed', error = ?, next_state_json = '{}' WHERE member_id = ? AND operation_id = ?`).bind(message,op.member_id,op.operation_id),
      stores.game.prepare(`UPDATE poke_arena_profiles SET busy_operation_id = NULL WHERE member_id = ? AND busy_operation_id = ?`).bind(op.member_id,op.operation_id),
    ])
    throw error
  }
  const state=JSON.parse(op.next_state_json) as PokeState,rank=rankingRecords(state)
  await stores.game.batch([
    stores.game.prepare(`UPDATE poke_arena_profiles SET state_json = ?, version = version + 1, busy_operation_id = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE member_id = ? AND version = ? AND busy_operation_id = ?`).bind(op.next_state_json,op.member_id,op.base_version,op.operation_id),
    // Compact only after the profile commit, in the same transaction. Pending
    // operations retain their complete snapshot for cross-database recovery.
    stores.game.prepare(`UPDATE poke_arena_operations SET status = 'done', next_state_json = '{}' WHERE member_id = ? AND operation_id = ?
      AND EXISTS(SELECT 1 FROM poke_arena_profiles WHERE member_id = ? AND version > ?)`).bind(op.member_id,op.operation_id,op.member_id,op.base_version),
    stores.game.prepare(`INSERT INTO poke_arena_rankings(member_id,nickname,pokemon_count,wins,best_streak)
      SELECT ?,?,?,?,? FROM poke_arena_profiles WHERE member_id = ? AND version = ?
      ON CONFLICT(member_id) DO UPDATE SET nickname=excluded.nickname,pokemon_count=excluded.pokemon_count,wins=excluded.wins,best_streak=excluded.best_streak,updated_at=CURRENT_TIMESTAMP
      WHERE nickname <> excluded.nickname OR pokemon_count <> excluded.pokemon_count OR wins <> excluded.wins OR best_streak <> excluded.best_streak`)
      .bind(op.member_id,profile.nickname,rank.pokemon_count,rank.wins,rank.best_streak,op.member_id,op.base_version+1),
  ])
}

export async function readPokeProfile(stores:PokeStores,memberId:string,nickname:string){
  let profile=await stores.game.prepare('SELECT * FROM poke_arena_profiles WHERE member_id = ?').bind(memberId).first<Profile>()
  if(!profile){
    await stores.game.prepare(`INSERT OR IGNORE INTO poke_arena_profiles(member_id,nickname,state_json) VALUES(?,?,?)`).bind(memberId,nickname,JSON.stringify(newPokeState())).run()
    profile=await stores.game.prepare('SELECT * FROM poke_arena_profiles WHERE member_id = ?').bind(memberId).first<Profile>()
  }
  if(!profile)throw new Error('无法读取游戏进度')
  if(profile.busy_operation_id){const op=await stores.game.prepare('SELECT * FROM poke_arena_operations WHERE member_id = ? AND operation_id = ?').bind(memberId,profile.busy_operation_id).first<Operation>();if(!op)throw new Error('上次操作待恢复，请稍后重试');await completeOperation(stores,profile,op);profile=(await stores.game.prepare('SELECT * FROM poke_arena_profiles WHERE member_id = ?').bind(memberId).first<Profile>())!}
  if(profile.nickname!==nickname){await stores.game.batch([stores.game.prepare('UPDATE poke_arena_profiles SET nickname = ? WHERE member_id = ?').bind(nickname,memberId),stores.game.prepare('UPDATE poke_arena_rankings SET nickname = ? WHERE member_id = ?').bind(nickname,memberId)]);profile.nickname=nickname}
  return profile
}

// Run explicitly during maintenance, never on the gameplay request path.
export async function compactPokeOperations(db:DatabaseLike,limit=50){
  if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('压缩批次必须为 1—50 条')
  const rows=(await db.prepare(`SELECT member_id,operation_id FROM poke_arena_operations o
    WHERE status IN ('done','failed') AND next_state_json <> '{}'
    AND NOT EXISTS(SELECT 1 FROM poke_arena_profiles p WHERE p.member_id=o.member_id AND p.busy_operation_id=o.operation_id)
    ORDER BY member_id,operation_id LIMIT ?`).bind(limit).all<{member_id:string;operation_id:string}>()).results
  if(!rows.length)return 0
  const results=await db.batch(rows.map(row=>db.prepare(`UPDATE poke_arena_operations SET next_state_json='{}'
    WHERE member_id=? AND operation_id=? AND status IN ('done','failed') AND next_state_json <> '{}'
    AND NOT EXISTS(SELECT 1 FROM poke_arena_profiles p WHERE p.member_id=poke_arena_operations.member_id AND p.busy_operation_id=poke_arena_operations.operation_id)`)
    .bind(row.member_id,row.operation_id)))
  return results.reduce((total,result)=>total+Number(result.meta?.changes??0),0)
}

export async function executePokeOperation(stores:PokeStores,memberId:string,nickname:string,operationId:string,input:PokeInput,now=Date.now(),random=Math.random){
  if(!/^[a-f0-9-]{36}$/i.test(operationId))throw new Error('操作编号无效')
  const request=JSON.stringify(input)
  const previous=await stores.game.prepare('SELECT * FROM poke_arena_operations WHERE member_id = ? AND operation_id = ?').bind(memberId,operationId).first<Operation>()
  if(previous&&previous.request_json!==request)throw new Error('操作编号已用于另一项请求')
  const profile=await readPokeProfile(stores,memberId,nickname)
  if(previous){const fresh=(await stores.game.prepare('SELECT * FROM poke_arena_operations WHERE member_id = ? AND operation_id = ?').bind(memberId,operationId).first<Operation>())!;if(fresh.status==='failed')throw new PokeOperationRejected(fresh.error??'此操作已拒绝');if(fresh.status!=='done')await completeOperation(stores,profile,fresh);return pokeView(stores,memberId,nickname)}
  const currentState=JSON.parse(profile.state_json)
  let result:ReturnType<typeof applyPokeInput>
  try{result=applyPokeInput(currentState,input,now,random,operationId)}
  catch(error){throw new PokeOperationRejected(error instanceof Error?error.message:'游戏操作无效')}
  const {state,delta:gameDelta}=result
  const browserCoins=input.browserCoins??0
  if(!Number.isSafeInteger(browserCoins)||browserCoins<0||browserCoins>Math.max(0,-gameDelta))throw new PokeOperationRejected('浏览器游戏币数量无效')
  const delta=gameDelta+browserCoins
  const op:Operation={member_id:memberId,operation_id:operationId,request_json:request,next_state_json:JSON.stringify(state),delta,base_version:profile.version,status:'pending',error:null}
  await stores.game.batch([
    stores.game.prepare(`INSERT OR IGNORE INTO poke_arena_operations(member_id,operation_id,request_json,next_state_json,delta,base_version)
      SELECT ?,?,?,?,?,? FROM poke_arena_profiles WHERE member_id = ? AND version = ? AND busy_operation_id IS NULL`)
      .bind(memberId,operationId,request,op.next_state_json,delta,profile.version,memberId,profile.version),
    stores.game.prepare(`UPDATE poke_arena_profiles SET busy_operation_id = ? WHERE member_id = ? AND version = ? AND busy_operation_id IS NULL
      AND EXISTS(SELECT 1 FROM poke_arena_operations WHERE member_id = ? AND operation_id = ? AND status = 'pending')`).bind(operationId,memberId,profile.version,memberId,operationId),
  ])
  const reserved=await stores.game.prepare('SELECT * FROM poke_arena_profiles WHERE member_id = ?').bind(memberId).first<Profile>()
  if(!reserved||reserved.busy_operation_id!==operationId)throw new Error('另一项操作正在更新，请刷新后重试')
  await completeOperation(stores,reserved,op)
  return pokeView(stores,memberId,nickname)
}
export async function executePokeOffline(stores: PokeStores, memberId: string, nickname: string, batch: PokeOfflineBatch, now = Date.now()) {
  if (batch.expectedMember !== memberId || !/^[a-f0-9-]{36}$/i.test(batch.operationId)) throw new PokeOperationRejected('本地记录属于其他账号')
  const request = JSON.stringify({ ...batch, mode: 'offline-settle' })
  const previous = await stores.game.prepare('SELECT * FROM poke_arena_operations WHERE member_id = ? AND operation_id = ?').bind(memberId, batch.operationId).first<Operation>()
  if (previous && previous.request_json !== request) throw new PokeOperationRejected('结算编号不能用于其他本地记录')
  const profile = await readPokeProfile(stores, memberId, nickname)
  if (previous) {
    const fresh = await stores.game.prepare('SELECT * FROM poke_arena_operations WHERE member_id=? AND operation_id=?').bind(memberId, batch.operationId).first<Operation>()
    if (!fresh) throw Error('本地结算回执待恢复')
    if (fresh.status !== 'done') await completeOperation(stores, profile, fresh)
    return pokeView(stores, memberId, nickname)
  }
  if (profile.version !== batch.baseVersion) throw new PokeOperationRejected('账号进度已在其他页面更新，本地记录已保留，请导出后处理冲突')
  const outcome = replayOfflinePoke(JSON.parse(profile.state_json), batch, now)
  const op: Operation = { member_id: memberId, operation_id: batch.operationId, request_json: request, next_state_json: JSON.stringify(outcome.state), delta: outcome.delta, base_version: profile.version, status: 'pending', error: null }
  await stores.game.batch([
    stores.game.prepare(`INSERT OR IGNORE INTO poke_arena_operations(member_id,operation_id,request_json,next_state_json,delta,base_version)
      SELECT ?,?,?,?,?,? FROM poke_arena_profiles WHERE member_id=? AND version=? AND busy_operation_id IS NULL`)
      .bind(memberId, op.operation_id, request, op.next_state_json, op.delta, profile.version, memberId, profile.version),
    stores.game.prepare(`UPDATE poke_arena_profiles SET busy_operation_id=? WHERE member_id=? AND version=? AND busy_operation_id IS NULL
      AND EXISTS(SELECT 1 FROM poke_arena_operations WHERE member_id=? AND operation_id=? AND status='pending')`)
      .bind(op.operation_id, memberId, profile.version, memberId, op.operation_id),
  ])
  const reserved = await stores.game.prepare('SELECT * FROM poke_arena_profiles WHERE member_id=?').bind(memberId).first<Profile>()
  if (!reserved || reserved.busy_operation_id !== op.operation_id) throw Error('另一项结算正在进行，本地记录已保留')
  await completeOperation(stores, reserved, op)
  return pokeView(stores, memberId, nickname)
}
export async function pokeView(stores:PokeStores,memberId:string,nickname:string){const profile=await readPokeProfile(stores,memberId,nickname);return{state:upgradePokeState(JSON.parse(profile.state_json) as PokeState),balance:await pokeBalance(stores.wallet,memberId),version:profile.version,serverNow:Date.now()}}
export const readPokeMetricLeaders = async(db:DatabaseLike,metric:'pokemon_count'|'wins'|'best_streak',limit:3|10)=>(await db.prepare(`SELECT member_id,nickname,${metric} AS value FROM poke_arena_rankings WHERE ${metric} > 0 ORDER BY ${metric} DESC, updated_at ASC, member_id ASC LIMIT ?`).bind(limit).all<{member_id:string;nickname:string;value:number}>()).results
export async function readPokeRankings(db:DatabaseLike){
  const petLevels=async()=>{
    const rows=(await db.prepare(`WITH pet_levels AS (
      SELECT p.member_id,p.nickname,p.updated_at,CASE WHEN owned.value=7 THEN 234 ELSE CAST(owned.value AS INTEGER) END AS pokemon_index,
      MAX(1,CAST(COALESCE(json_extract(p.state_json,'$.levels."' || owned.value || '"'),1) AS INTEGER)) AS value,
      json_extract(p.state_json,'$.seen') AS seen_json
      FROM poke_arena_profiles p, json_each(p.state_json,'$.owned') owned
      WHERE owned.type='integer' AND owned.value >= 0 AND owned.value < ?
    ), ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY member_id ORDER BY value DESC,pokemon_index ASC) AS member_rank
      FROM pet_levels
    )
    SELECT member_id,nickname,pokemon_index,value,seen_json FROM ranked
    WHERE member_rank <= 2
    ORDER BY value DESC,updated_at ASC,member_id ASC,pokemon_index ASC LIMIT 10`).bind(POKEMON.length).all<{member_id:string;nickname:string;pokemon_index:number;value:number;seen_json:string}>()).results
    return rows.map(({seen_json,...row})=>({...row,pokemon_index:levelRankingForm(row.pokemon_index,row.value,JSON.parse(seen_json??'[]'))}))
  }
  const [pokemon,wins,streak,level]=await Promise.all([readPokeMetricLeaders(db,'pokemon_count',10),readPokeMetricLeaders(db,'wins',10),readPokeMetricLeaders(db,'best_streak',10),petLevels()]);return{pokemon,wins,streak,level}
}
