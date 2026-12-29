import { VIP_COIN_BALANCE, MEMBER_LIMIT_SQL, coinLimit } from './member-coin-limits.ts'
import { validatePokerOfflineSnapshot, type PokerOfflineSnapshot } from './poker-offline.ts'
import { PAYOUTS } from './poker-king.ts'
import { pokerCoinAction, pokerCoinPayment, pokerCoinView, type PokerCoinAction, type PokerCoinState, type PokerCoinView } from './poker-coin-game.ts'

export type PokerSql = { query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, any>[] }> }
export type PokerStore = PokerSql & { dialect?: 'postgres'; rankingsEnabled?: boolean; transaction: <T>(run: (tx: PokerSql) => Promise<T>) => Promise<T> }
export type PokerCoinResponse = { state: PokerCoinView; balance: number; cost: number; credited: number; preview?: boolean }
export type PokerFundingAction = ({ action: 'deposit'; amount: number } | { action: 'load'; amount: number; browserAmount: number } | { action: 'cashout'; browserCapacity?: number } | { action: 'exit'; browserCapacity?: number } | { action: 'offline-open' } | { action: 'checkpoint' }) & { offline?: PokerOfflineSnapshot }
export type PokerFundingResponse = { state: PokerCoinView | null; balance: number; accountBalance: number; cost: number; credited: number; browserReturned?: number; offlineState?: PokerCoinState | null; preview?: boolean }
export type PokerRankings = { champions: { hand: string; playerNumber?: number; displayName: string; count: number }[]; coins: { playerNumber?: number; displayName: string; coins: number }[]; weeklyCoins: { playerNumber?: number; displayName: string; coins: number }[] }
const POKER_WEEKLY_REWARD = 1000

export function pokerWeekKey(now = new Date()) {
  const china = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const monday = new Date(Date.UTC(china.getUTCFullYear(), china.getUTCMonth(), china.getUTCDate() - (china.getUTCDay() + 6) % 7))
  return monday.toISOString().slice(0, 10)
}

export const POKER_COIN_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS poker_king_sessions (member_id TEXT PRIMARY KEY, state_json TEXT NOT NULL DEFAULT 'null', credit_coins BIGINT NOT NULL DEFAULT 0, credit_enabled INTEGER NOT NULL DEFAULT 0, return_to_browser INTEGER NOT NULL DEFAULT 0, offline_visit_id TEXT, visit_net_coins BIGINT NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS poker_king_receipts (member_id TEXT NOT NULL, operation_id TEXT NOT NULL, request_json TEXT NOT NULL, response_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(member_id, operation_id))`,
  `CREATE TABLE IF NOT EXISTS poker_king_hand_counts (member_id TEXT NOT NULL, hand_name TEXT NOT NULL, hit_count BIGINT NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(member_id, hand_name))`,
  `CREATE INDEX IF NOT EXISTS idx_poker_hand_champion ON poker_king_hand_counts(hand_name, hit_count DESC, updated_at, member_id)`,
  `CREATE TABLE IF NOT EXISTS poker_king_coin_totals (member_id TEXT PRIMARY KEY, won_coins BIGINT NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE INDEX IF NOT EXISTS idx_poker_coin_champion ON poker_king_coin_totals(won_coins DESC, updated_at, member_id)`,
  `CREATE TABLE IF NOT EXISTS poker_king_closed_visits (member_id TEXT NOT NULL, visit_id TEXT NOT NULL, PRIMARY KEY(member_id,visit_id))`,
  `CREATE TABLE IF NOT EXISTS poker_king_visit_totals_v2 (member_id TEXT PRIMARY KEY, net_coins BIGINT NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE INDEX IF NOT EXISTS idx_poker_visit_totals_v2 ON poker_king_visit_totals_v2(net_coins DESC,updated_at,member_id)`,
  `CREATE TABLE IF NOT EXISTS poker_king_weekly_net_v2 (period_key TEXT NOT NULL, member_id TEXT NOT NULL, net_coins BIGINT NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(period_key,member_id))`,
  `CREATE INDEX IF NOT EXISTS idx_poker_weekly_net_v2 ON poker_king_weekly_net_v2(period_key,net_coins DESC,updated_at,member_id)`,
  `CREATE TABLE IF NOT EXISTS poker_king_weekly_awards_v2 (period_key TEXT PRIMARY KEY, member_id TEXT NOT NULL, net_coins BIGINT NOT NULL, reward_applied INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
]

// Only the trusted SQL connection may access these wallet-related tables.
export const POKER_COIN_PRIVATE_TABLES = ['poker_king_sessions', 'poker_king_receipts', 'poker_king_hand_counts', 'poker_king_coin_totals', 'poker_king_closed_visits', 'poker_king_visit_totals_v2', 'poker_king_weekly_net_v2', 'poker_king_weekly_awards_v2'] as const

export async function executePokerCoin(store: PokerStore, memberId: string, operationId: string, roundId: string | null, input: PokerCoinAction, random = Math.random, visitId?: string): Promise<PokerCoinResponse> {
  return store.transaction(async tx => {
    // Game rounds lock only their reserved CREDIT, never the account wallet.
    const row = (await tx.query(`SELECT state_json, credit_coins, credit_enabled, offline_visit_id,
      (SELECT request_json FROM poker_king_receipts WHERE member_id=$1 AND operation_id=$2) AS request_json,
      (SELECT response_json FROM poker_king_receipts WHERE member_id=$1 AND operation_id=$2) AS response_json,
      (SELECT 1 FROM poker_king_closed_visits WHERE member_id=$1 AND visit_id=$3) AS visit_closed
      FROM poker_king_sessions WHERE member_id=$1 FOR UPDATE`,[memberId,operationId,visitId??null])).rows[0]
    if(!row)throw new Error('请先加入CREDIT，再开始游玩')
    const requestJson=JSON.stringify({roundId,input,visitId})
    if(row.response_json){
      if(row.request_json!==requestJson)throw new Error('请求编号已用于另一项操作')
      return {...JSON.parse(row.response_json),balance:Number(row.credit_coins)}
    }
    if(row.offline_visit_id)throw new Error('本局正在本地游玩，请先退出并结算')
    if(row.visit_closed)throw new Error('本次游玩已退出，请重新进入')
    if (!Number(row.credit_enabled)) throw new Error('请先加入CREDIT，再开始游玩')
    const previous = JSON.parse(row.state_json) as PokerCoinState | null
    if (input.action !== 'deal' && previous?.id !== roundId) throw new Error('牌局已切换，请刷新后重试')
    // A stale tab must not replace a newer completed round either.
    if (input.action === 'deal' && (previous?.id ?? null) !== roundId) throw new Error('牌局已切换，请刷新后重试')
    const outcome = pokerCoinAction(previous, input, operationId, random)
    const payment = pokerCoinPayment(Number(row.credit_coins), outcome)
    outcome.state.pool = Math.min(input.action === 'guess' ? previous!.pool - outcome.cost + payment.credited : payment.credited, payment.balance)
    const response = { state: pokerCoinView(outcome.state), balance: payment.balance, cost: outcome.cost, credited: payment.credited }
    if (store.dialect === 'postgres') {
      // Commit all award records in one round trip, within the locked transaction.
      await tx.query(`WITH saved AS (
        UPDATE poker_king_sessions SET state_json=$1,credit_coins=$2,visit_net_coins=visit_net_coins+$8 WHERE member_id=$3
      ), receipt AS (
        INSERT INTO poker_king_receipts(member_id,operation_id,request_json,response_json) VALUES ($3,$4,$5,$6)
      ), hit AS (
        INSERT INTO poker_king_hand_counts(member_id,hand_name,hit_count)
        SELECT $3,$7::text,1 WHERE $7::text IS NOT NULL
        ON CONFLICT(member_id,hand_name) DO UPDATE SET hit_count=poker_king_hand_counts.hit_count+1,updated_at=CURRENT_TIMESTAMP
      ) SELECT 1`, [JSON.stringify(outcome.state),payment.balance,memberId,operationId,requestJson,JSON.stringify(response),store.rankingsEnabled === false ? null : outcome.handHit,payment.delta])
      return response
    }
    const writes:Promise<unknown>[]=[
      tx.query('UPDATE poker_king_sessions SET state_json = $1, credit_coins = $2, visit_net_coins = visit_net_coins + $4 WHERE member_id = $3',[JSON.stringify(outcome.state),payment.balance,memberId,payment.delta]),
      tx.query('INSERT INTO poker_king_receipts(member_id,operation_id,request_json,response_json) VALUES ($1,$2,$3,$4)',[memberId,operationId,requestJson,JSON.stringify(response)]),
    ]
    if(store.rankingsEnabled !== false && outcome.handHit)writes.push(tx.query(`INSERT INTO poker_king_hand_counts(member_id,hand_name,hit_count) VALUES ($1,$2,1)
      ON CONFLICT(member_id,hand_name) DO UPDATE SET hit_count=poker_king_hand_counts.hit_count+1,updated_at=CURRENT_TIMESTAMP`,[memberId,outcome.handHit]))
    await Promise.all(writes)

    return response
  })
}

export async function executePokerFunding(store: PokerStore, memberId: string, operationId: string, input: PokerFundingAction, visitId?: string): Promise<PokerFundingResponse> {
  if ((input.action === 'deposit'||input.action==='load') && (!Number.isSafeInteger(input.amount) || input.amount < 1 || input.amount > 99_999)) throw new Error('加入游戏币须为1～99,999的整数')
  if(input.action==='load'&&(!Number.isSafeInteger(input.browserAmount)||input.browserAmount<0||input.browserAmount>input.amount))throw new Error('浏览器游戏币数量无效')
  if((input.action==='cashout'||input.action==='exit')&&input.browserCapacity!==undefined&&(!Number.isSafeInteger(input.browserCapacity)||input.browserCapacity<0||input.browserCapacity>VIP_COIN_BALANCE))throw new Error('游戏币袋容量无效')
  return store.transaction(async tx => {
    // Funding always locks the account before the session. Game rounds never
    // lock accounts, so simultaneous cashouts cannot deadlock a game round.
    const member = (await tx.query('SELECT coin_balance,is_vip FROM members WHERE id = $1 FOR UPDATE', [memberId])).rows[0]
    if (!member) throw new Error('玩家账号不存在')
    await tx.query('INSERT INTO poker_king_sessions(member_id) VALUES ($1) ON CONFLICT(member_id) DO NOTHING', [memberId])
    const row = (await tx.query('SELECT state_json, credit_coins, credit_enabled, return_to_browser, offline_visit_id, visit_net_coins FROM poker_king_sessions WHERE member_id = $1 FOR UPDATE', [memberId])).rows[0]
    const requestJson = JSON.stringify({ funding: input, visitId })
    const receipt = (await tx.query('SELECT request_json,response_json FROM poker_king_receipts WHERE member_id = $1 AND operation_id = $2', [memberId, operationId])).rows[0]
    if (receipt) {
      if (receipt.request_json !== requestJson) throw new Error('请求编号已用于另一项操作')
      return { ...JSON.parse(receipt.response_json), balance: Number(row.credit_coins), accountBalance: Number(member.coin_balance) }
    }
    if(visitId){
      const closed=(await tx.query('SELECT 1 AS closed FROM poker_king_closed_visits WHERE member_id=$1 AND visit_id=$2',[memberId,visitId])).rows.length>0
      if(closed){
        if(input.action!=='exit')throw new Error('本次游玩已退出，请重新进入')
        const current=JSON.parse(row.state_json) as PokerCoinState|null
        return {state:current?pokerCoinView(current):null,balance:Number(row.credit_coins),accountBalance:Number(member.coin_balance),cost:0,credited:0,browserReturned:0}
      }
      if(input.action==='exit')await tx.query('INSERT INTO poker_king_closed_visits(member_id,visit_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[memberId,visitId])
    }
    let accountBalance = Number(member.coin_balance), balance = Number(row.credit_coins), upgradeRefund = 0, visitNet = Number(row.visit_net_coins)
    let state = JSON.parse(row.state_json) as PokerCoinState | null
    // Legacy rounds had already used the account wallet. Return an unfinished
    // deal's stake once before switching to reserved CREDIT; paid wins stay put.
    if (!Number(row.credit_enabled)) {
      const refund = state?.phase === 'hold' ? Math.min(state.bet, Math.max(0, coinLimit(member.is_vip === 1) - accountBalance)) : 0
      if (refund) {
        upgradeRefund = refund
        accountBalance += refund
        await tx.query(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES ($1,$2,$3,'poker_king_credit_upgrade',$4)`, [memberId, refund, accountBalance, 'poker-credit-upgrade:v1'])
      }
      state = null; balance = 0
    }
    let offlineVisit = (row.offline_visit_id ?? null) as string | null
    if (input.action === 'offline-open') {
      if (!visitId) throw new Error('缺少游玩标记')
      if (offlineVisit && offlineVisit !== visitId) throw new Error('扑克王已在另一处游玩，请先退出那个页面')
      if (!offlineVisit) visitNet = 0
      offlineVisit = visitId
    } else if (offlineVisit || input.offline) {
      if (!visitId || offlineVisit !== visitId || !input.offline) throw new Error('本地游玩进度不匹配，请重新连接')
      const snapshot = validatePokerOfflineSnapshot(input.offline)
      balance = snapshot.balance; state = snapshot.state; visitNet += snapshot.netCoins ?? 0
      for (const [name, count] of Object.entries(snapshot.handCounts)) {
        if (store.rankingsEnabled !== false && count > 0) await tx.query(`INSERT INTO poker_king_hand_counts(member_id,hand_name,hit_count) VALUES ($1,$2,$3)
          ON CONFLICT(member_id,hand_name) DO UPDATE SET hit_count=poker_king_hand_counts.hit_count+excluded.hit_count,updated_at=CURRENT_TIMESTAMP`, [memberId,name,count])
      }
    }
    let cost = 0, credited = 0, browserReturned = 0
    let returnToBrowser = offlineVisit ? 1 : Number(row.return_to_browser)||0
    if (input.action === 'deposit'||input.action==='load') {
      const memberCost=input.amount-(input.action==='load'?input.browserAmount:0)
      if (accountBalance < memberCost) throw new Error('账户游戏币不足')
      if (balance + input.amount > 99_999) throw new Error('CREDIT最多可存99,999游戏币')
      cost = input.amount; accountBalance -= memberCost; balance += cost
      if(input.action==='load')returnToBrowser=1
    } else if (input.action !== 'offline-open' && input.action !== 'checkpoint') {
      if (state?.phase === 'hold'&&input.action!=='exit') throw new Error('请先完成当前换牌，再退币')
      if (balance < 1&&input.action!=='exit') throw new Error('没有可退回的CREDIT')
      if(input.browserCapacity!==undefined)returnToBrowser=1
      credited = Math.min(balance,returnToBrowser?(input.browserCapacity??coinLimit(member.is_vip === 1)):Math.max(0, coinLimit(member.is_vip === 1) - accountBalance))
      if (credited < 1&&input.action!=='exit') throw new Error('账户游戏币已满，CREDIT将继续保留')
      if(returnToBrowser)browserReturned=credited;else accountBalance+=credited
      balance -= credited
      if(input.action==='exit'){
        state=null;offlineVisit=null
        if (visitId && store.rankingsEnabled !== false) {
          await addPokerProfit(tx,memberId,visitNet)
        }
        visitNet=0
      }
      if (state) state.pool = Math.min(state.pool, balance)
    }
    const accountDelta=accountBalance-Number(member.coin_balance)
    const transferDelta=accountDelta-upgradeRefund
    const response={state:state?pokerCoinView(state):null,balance,accountBalance,cost,credited,browserReturned,...(offlineVisit?{offlineState:state}:{})}
    const session = [JSON.stringify(state), balance, returnToBrowser, offlineVisit, memberId, visitNet]
    const receiptValues = [operationId, requestJson, JSON.stringify(response)]
    const reason = cost ? 'poker_king_deposit' : 'poker_king_cashout'
    const ledgerKey = `poker-funding:${operationId}`
    if (store.dialect === 'postgres') {
      await tx.query(`WITH saved AS (
        UPDATE poker_king_sessions SET state_json=$1,credit_coins=$2,credit_enabled=1,return_to_browser=$3,offline_visit_id=$4,visit_net_coins=$6 WHERE member_id=$5
      ), wallet AS (
        UPDATE members SET coin_balance=$10,updated_at=CURRENT_TIMESTAMP WHERE id=$5 AND $11::bigint<>0
      ), ledger AS (
        INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
        SELECT $5,$12::bigint,$10,$13,$14 WHERE $12::bigint<>0
      ) INSERT INTO poker_king_receipts(member_id,operation_id,request_json,response_json) VALUES ($5,$7,$8,$9)`,
      [...session, ...receiptValues, accountBalance, accountDelta, transferDelta, reason, ledgerKey])
      return response
    }
    if(accountDelta)await tx.query('UPDATE members SET coin_balance=$1,updated_at=CURRENT_TIMESTAMP WHERE id=$2',[accountBalance,memberId])
    if(transferDelta)await tx.query(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key) VALUES ($1,$2,$3,$4,$5)`,[memberId,transferDelta,accountBalance,reason,ledgerKey])
    await tx.query('UPDATE poker_king_sessions SET state_json=$1,credit_coins=$2,credit_enabled=1,return_to_browser=$3,offline_visit_id=$4,visit_net_coins=$6 WHERE member_id=$5',session)
    await tx.query('INSERT INTO poker_king_receipts(member_id,operation_id,request_json,response_json) VALUES ($1,$2,$3,$4)', [memberId, ...receiptValues])
    return response
  })
}

export async function settlePokerWeeklyRewards(store: PokerStore, now = new Date()) {
  const currentWeek = pokerWeekKey(now)
  await store.query(`INSERT INTO poker_king_weekly_awards_v2(period_key,member_id,net_coins)
    SELECT period_key,member_id,net_coins FROM (
      SELECT n.period_key,n.member_id,n.net_coins,
        ROW_NUMBER() OVER (PARTITION BY n.period_key ORDER BY n.net_coins DESC,n.updated_at ASC,n.member_id ASC) AS place
      FROM poker_king_weekly_net_v2 n
      WHERE n.period_key < $1 AND n.net_coins > 0
        AND NOT EXISTS (SELECT 1 FROM poker_king_weekly_awards_v2 a WHERE a.period_key=n.period_key)
    ) ranked WHERE place=1 ON CONFLICT(period_key) DO NOTHING`, [currentWeek])
}

export async function readPokerWeeklyAwards(db: PokerSql, memberId: string) {
  const { rows } = await db.query('SELECT period_key FROM poker_king_weekly_awards_v2 WHERE member_id=$1 AND reward_applied=0 ORDER BY period_key', [memberId])
  return rows.map(row => ({ periodKey: String(row.period_key), coins: POKER_WEEKLY_REWARD }))
}

export async function claimPokerWeeklyReward(store: PokerStore, memberId: string, periodKey: string) {
  return store.transaction(async tx => {
    const applied = await tx.query('UPDATE poker_king_weekly_awards_v2 SET reward_applied=1 WHERE period_key=$1 AND member_id=$2 AND reward_applied=0 RETURNING period_key', [periodKey, memberId])
    if (!applied.rows.length) return 0
    const credit = await tx.query(`UPDATE members SET coin_balance=coin_balance+$1,updated_at=CURRENT_TIMESTAMP WHERE id=$2 AND coin_balance<=${MEMBER_LIMIT_SQL}-$1 RETURNING coin_balance`, [POKER_WEEKLY_REWARD, memberId])
    if (!credit.rows.length) throw new Error('账号游戏币空间不足，请先使用游戏币再领奖')
    await tx.query(`INSERT INTO member_coin_transactions(member_id,amount,balance_after,reason,idempotency_key)
      VALUES ($1,$2,$3,'poker_king_weekly_reward',$4)`, [memberId, POKER_WEEKLY_REWARD, credit.rows[0].coin_balance, `poker-weekly-v2:${periodKey}`])
    return POKER_WEEKLY_REWARD
  })
}

export async function readPokerNetLeaders(db: PokerSql, limit: 3 | 10) {
  return (await db.query(`SELECT t.member_id, m.display_name, t.net_coins FROM poker_king_visit_totals_v2 t JOIN members m ON m.id = t.member_id
    WHERE t.net_coins > 0 ORDER BY t.net_coins DESC,t.updated_at ASC,t.member_id ASC LIMIT ${limit}`)).rows
}

export async function readPokerRankings(db: PokerSql, playerNumbers?: (ids: string[]) => Promise<Map<string, number>>): Promise<PokerRankings> {
  const champions = (await db.query(`SELECT member_id, hand_name, display_name, hit_count FROM (
    SELECT h.member_id, h.hand_name, m.display_name, h.hit_count,
      ROW_NUMBER() OVER(PARTITION BY h.hand_name ORDER BY h.hit_count DESC,h.updated_at ASC,h.member_id ASC) AS place
    FROM poker_king_hand_counts h JOIN members m ON m.id = h.member_id WHERE h.hit_count > 0
  ) ranked WHERE place = 1`)).rows
  const coins = await readPokerNetLeaders(db, 10)
  const weeklyCoins = (await db.query(`SELECT t.member_id, m.display_name, t.net_coins FROM poker_king_weekly_net_v2 t JOIN members m ON m.id = t.member_id
    WHERE t.period_key=$1 AND t.net_coins > 0 ORDER BY t.net_coins DESC,t.updated_at ASC,t.member_id ASC LIMIT 3`,[pokerWeekKey()])).rows
  const numbers = await playerNumbers?.([...champions, ...coins, ...weeklyCoins].map(row => row.member_id))
  return { champions: PAYOUTS.flatMap(hand => {
    const champion = champions.find(row => row.hand_name === hand.name)
    return champion ? [{ hand: hand.name, playerNumber: numbers?.get(champion.member_id), displayName: champion.display_name, count: Number(champion.hit_count) }] : []
  }), coins: coins.map(row => ({ playerNumber: numbers?.get(row.member_id), displayName: row.display_name, coins: Number(row.net_coins) })), weeklyCoins: weeklyCoins.map(row => ({ playerNumber: numbers?.get(row.member_id), displayName: row.display_name, coins: Number(row.net_coins) })) }
}

// Rank-only settlement. Never debit or credit either wallet from a local report.
export async function recordLocalPokerResult(store: PokerStore, memberId: string, visitId: string, raw: unknown) {
  if (!raw || typeof raw !== 'object') return false
  const {balance,funded,handCounts,netCoins,wonCoins}=raw as Record<string,any>
  if (!Number.isSafeInteger(funded) || funded<1 || funded>1e12 || netCoins!==balance-funded ||
      !Number.isSafeInteger(balance) || balance<0 || balance>99999 ||
      !Number.isSafeInteger(wonCoins) || wonCoins<Math.max(0,netCoins) || wonCoins>1e12 ||
      !handCounts || typeof handCounts!=='object' || Array.isArray(handCounts)) return false
  const hits=Object.entries(handCounts) as [string,number][]
  if (hits.some(([name,n])=>!PAYOUTS.some(p=>p.name===name)||!Number.isSafeInteger(n)||n<1||n>1000000)) return false
  if (netCoins>0 && !hits.length) return false
  await store.transaction(async tx=>{
    const receipt=await tx.query(`INSERT INTO poker_king_closed_visits(member_id,visit_id)
      VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING visit_id`,[memberId,visitId])
    if (!receipt.rows.length) return
    for (const [name,count] of hits) {
      await tx.query(`INSERT INTO poker_king_hand_counts(member_id,hand_name,hit_count) VALUES ($1,$2,$3)
        ON CONFLICT(member_id,hand_name) DO UPDATE SET hit_count=poker_king_hand_counts.hit_count+excluded.hit_count,updated_at=CURRENT_TIMESTAMP`,[memberId,name,count])
    }
    if (netCoins>0) await addPokerProfit(tx,memberId,netCoins)
  })
  return true
}

async function addPokerProfit(tx: PokerSql, memberId: string, visitNet: number) {
  await tx.query(`INSERT INTO poker_king_visit_totals_v2(member_id,net_coins) VALUES ($1,$2)
    ON CONFLICT(member_id) DO UPDATE SET net_coins=poker_king_visit_totals_v2.net_coins+excluded.net_coins,updated_at=CURRENT_TIMESTAMP`,[memberId,Math.max(0,visitNet)])
  await tx.query(`INSERT INTO poker_king_weekly_net_v2(period_key,member_id,net_coins) VALUES ($1,$2,$3)
    ON CONFLICT(period_key,member_id) DO UPDATE SET net_coins=poker_king_weekly_net_v2.net_coins+excluded.net_coins,updated_at=CURRENT_TIMESTAMP`,[pokerWeekKey(),memberId,Math.max(0,visitNet)])
}
