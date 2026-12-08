import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'
import type { DatabaseLike } from './postgres-d1.server'
import { compareLossContribution, JACKPOT_MIN_ROUND_MS, type JackpotView } from './coin-jackpot-rules.ts'
import type { OfflineJackpotEvent } from './coin-jackpot-rules.ts'

export const JACKPOT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS coin_challenge_jackpot_presence (
    connection_id TEXT PRIMARY KEY, participant_key TEXT NOT NULL, last_seen_ms BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coin_jackpot_presence_seen ON coin_challenge_jackpot_presence(last_seen_ms)`,
  `CREATE TABLE IF NOT EXISTS coin_challenge_jackpot (
    id INTEGER PRIMARY KEY CHECK (id = 1), amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
    last_winner TEXT, last_award INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS coin_challenge_jackpot_rounds (
    round_id TEXT PRIMARY KEY, participant_key TEXT NOT NULL, member_id TEXT, display_name TEXT NOT NULL,
    target INTEGER NOT NULL, penalty_target INTEGER NOT NULL, penalty_amount INTEGER NOT NULL,
    created_at_ms BIGINT NOT NULL, start_bucket BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'prepared',
    award_amount INTEGER NOT NULL DEFAULT 0, pool_after INTEGER NOT NULL DEFAULT 0,
    UNIQUE(participant_key, start_bucket)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coin_jackpot_participant ON coin_challenge_jackpot_rounds(participant_key, created_at_ms)`,
  `INSERT INTO coin_challenge_jackpot(id) VALUES (1) ON CONFLICT(id) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS coin_challenge_jackpot_compares (
    round_id TEXT PRIMARY KEY, participant_key TEXT NOT NULL, contribution INTEGER NOT NULL,
    player_wins INTEGER NOT NULL, created_at_ms BIGINT NOT NULL, start_bucket BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'prepared', pool_after INTEGER NOT NULL DEFAULT 0,
    UNIQUE(participant_key, start_bucket)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_coin_jackpot_compare_participant ON coin_challenge_jackpot_compares(participant_key, created_at_ms)`,
]

export async function prepareJackpotCompare(db: DatabaseLike, round: {
  roundId: string; participant: string; stake: number; playerWins: boolean; now: number
}) {
  if (!Number.isInteger(round.stake) || round.stake < 1 || round.stake > 9999) return null
  const inserted = await db.prepare(`INSERT INTO coin_challenge_jackpot_compares
    (round_id, participant_key, contribution, player_wins, created_at_ms, start_bucket)
    SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM coin_challenge_jackpot_compares WHERE participant_key = ? AND created_at_ms > ?
    ) ON CONFLICT DO NOTHING RETURNING player_wins`).bind(round.roundId, round.participant,
      round.playerWins ? 0 : compareLossContribution(round.stake), round.playerWins ? 1 : 0,
      round.now, Math.floor(round.now / 1500), round.participant, round.now - 1500).first<{ player_wins: number }>()
  const row = inserted ?? await db.prepare(`SELECT player_wins FROM coin_challenge_jackpot_compares
    WHERE round_id = ? AND participant_key = ?`).bind(round.roundId, round.participant).first<{ player_wins: number }>()
  return row ? { roundId: round.roundId, playerWins: Number(row.player_wins) === 1 } : null
}

export async function finishJackpotCompare(db: DatabaseLike, roundId: string, participant: string, now: number) {
  const active = `SELECT 1 FROM coin_challenge_jackpot_compares WHERE round_id = ? AND participant_key = ? AND status = 'settling'`
  const result = await db.batch([
    db.prepare(`UPDATE coin_challenge_jackpot_compares SET status = 'settling'
      WHERE round_id = ? AND participant_key = ? AND status = 'prepared'
      AND created_at_ms <= ? AND created_at_ms >= ?`).bind(roundId, participant, now - 2000, now - 24 * 3600_000),
    db.prepare(`UPDATE coin_challenge_jackpot SET amount = amount + (
      SELECT contribution FROM coin_challenge_jackpot_compares WHERE round_id = ? AND participant_key = ?
    ) WHERE id = 1 AND EXISTS (${active})`).bind(roundId, participant, roundId, participant),
    db.prepare(`UPDATE coin_challenge_jackpot_compares SET status = 'settled',
      pool_after = (SELECT amount FROM coin_challenge_jackpot WHERE id = 1)
      WHERE round_id = ? AND participant_key = ? AND status = 'settling'
      RETURNING status, contribution, pool_after`).bind(roundId, participant),
  ])
  type Receipt = { status: string; contribution: number; pool_after: number }
  const returned = result.at(-1)?.results?.[0] as Receipt | undefined
  const row = returned ?? await db.prepare(`SELECT status, contribution, pool_after FROM coin_challenge_jackpot_compares
    WHERE round_id = ? AND participant_key = ?`).bind(roundId, participant).first<Receipt>()
  return row?.status === 'settled' ? { coins: 0, contribution: Number(row.contribution), amount: Number(row.pool_after), replayed: !returned } : null
}

export async function readJackpot(db: DatabaseLike): Promise<JackpotView> {
  const row = await db.prepare('SELECT amount FROM coin_challenge_jackpot WHERE id = 1').first<{ amount: number }>()
  return { amount: Number(row?.amount ?? 0) }
}

export async function updateJackpotPresence(db: DatabaseLike, connectionId: string, participant: string, now: number, leave = false) {
  if (leave) {
    await db.prepare('DELETE FROM coin_challenge_jackpot_presence WHERE connection_id = ? AND participant_key = ?').bind(connectionId, participant).run()
  } else {
    await db.batch([
      db.prepare(`INSERT INTO coin_challenge_jackpot_presence(connection_id,participant_key,last_seen_ms) VALUES (?,?,?)
        ON CONFLICT(connection_id) DO UPDATE SET participant_key=excluded.participant_key,last_seen_ms=excluded.last_seen_ms`).bind(connectionId,participant,now),
      db.prepare('DELETE FROM coin_challenge_jackpot_presence WHERE last_seen_ms < ?').bind(now-86400000),
    ])
  }
}

export async function readJackpotStatus(db: DatabaseLike, now: number): Promise<JackpotView> {
  const row = await db.prepare(`SELECT j.amount, j.last_winner, j.last_award,
    (SELECT COUNT(DISTINCT participant_key) FROM coin_challenge_jackpot_presence WHERE last_seen_ms > ?) AS online,
    (SELECT round_id FROM coin_challenge_jackpot_rounds WHERE status='settled' AND award_amount > 0
      AND display_name=j.last_winner AND award_amount=j.last_award ORDER BY created_at_ms DESC, round_id DESC LIMIT 1) AS winner_id
    FROM coin_challenge_jackpot j WHERE j.id=1`).bind(now-3_660_000).first<{amount:number;online:number;last_winner:string|null;last_award:number;winner_id:string|null}>()
  return { amount:Number(row?.amount??0),online:Number(row?.online??0),lastWinner:row?.winner_id?{id:row.winner_id,name:row.last_winner??'玩家',coins:Number(row.last_award)}:null }
}

export async function prepareJackpotRound(db: DatabaseLike, round: {
  roundId: string; participant: string; memberId: string | null; displayName: string;
  target: number; penaltyTarget: number; penalty: number; now: number
  mode?: 'normal' | 'gold' | 'ghost'
}) {
  if (round.mode && round.mode !== 'normal') return null
  const inserted = await db.prepare(`
    INSERT INTO coin_challenge_jackpot_rounds
      (round_id, participant_key, member_id, display_name, target, penalty_target, penalty_amount, created_at_ms, start_bucket)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM coin_challenge_jackpot_rounds WHERE participant_key = ? AND created_at_ms > ?
    ) ON CONFLICT DO NOTHING RETURNING target, penalty_target
  `).bind(round.roundId, round.participant, round.memberId, round.displayName, round.target, round.penaltyTarget, round.penalty, round.now, Math.floor(round.now / 4500), round.participant, round.now - 4500).first<{ target: number; penalty_target: number }>()
  // A normal start returns its stored plan directly. Only retries/rate-limited
  // starts need the additional indexed receipt lookup.
  const row = inserted ?? await db.prepare('SELECT target, penalty_target FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ?').bind(round.roundId, round.participant).first<{ target: number; penalty_target: number }>()
  return row ? { roundId: round.roundId, target: Number(row.target), penaltyTarget: Number(row.penalty_target) } : null
}

export async function finishJackpotRound(db: DatabaseLike, roundId: string, participant: string, deducted: number, now: number) {
  // The pool row serializes all completions. The status transition and account
  // credit share one transaction, including retries of the same round receipt.
  const active = `SELECT 1 FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ? AND status = 'settling'`
  const canWin = deducted > 0
  const result = await db.batch([
    db.prepare(`UPDATE coin_challenge_jackpot_rounds SET status = 'settling'
      WHERE round_id = ? AND participant_key = ? AND status = 'prepared'
        AND created_at_ms <= ? AND created_at_ms >= ?`)
      .bind(roundId, participant, now - JACKPOT_MIN_ROUND_MS, now - 24 * 3600_000),
    db.prepare(`UPDATE coin_challenge_jackpot SET amount = amount + 1 WHERE id = 1 AND EXISTS (${active})`).bind(roundId, participant),
    ...(canWin ? [db.prepare(`UPDATE members SET coin_balance = coin_balance WHERE id = (
      SELECT member_id FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ? AND status = 'settling'
    )`).bind(roundId, participant),
    db.prepare(`UPDATE coin_challenge_jackpot_rounds SET award_amount = CASE
      WHEN target = 9 AND penalty_amount > 0 AND ? > 0
        AND (SELECT amount FROM coin_challenge_jackpot WHERE id = 1) > 100
      THEN CASE
        WHEN member_id IS NULL THEN (SELECT amount FROM coin_challenge_jackpot WHERE id = 1)
        WHEN (SELECT coin_balance FROM members WHERE id = member_id) >= ${MAX_MEMBER_COIN_BALANCE} THEN 0
        WHEN (SELECT amount FROM coin_challenge_jackpot WHERE id = 1) < ${MAX_MEMBER_COIN_BALANCE} - COALESCE((SELECT coin_balance FROM members WHERE id = member_id), ${MAX_MEMBER_COIN_BALANCE})
        THEN (SELECT amount FROM coin_challenge_jackpot WHERE id = 1)
        ELSE ${MAX_MEMBER_COIN_BALANCE} - COALESCE((SELECT coin_balance FROM members WHERE id = member_id), ${MAX_MEMBER_COIN_BALANCE})
      END ELSE 0 END
      WHERE round_id = ? AND participant_key = ? AND status = 'settling'`).bind(deducted, roundId, participant),
    db.prepare(`UPDATE members SET coin_balance = coin_balance + (
      SELECT award_amount FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ? AND status = 'settling'
    ), updated_at = CURRENT_TIMESTAMP WHERE id = (
      SELECT member_id FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ? AND status = 'settling' AND award_amount > 0
    )`).bind(roundId, participant, roundId, participant),
    db.prepare(`INSERT INTO member_coin_transactions(member_id, amount, balance_after, reason, idempotency_key)
      SELECT r.member_id, r.award_amount, m.coin_balance, 'coin_jackpot_reward', 'coin-jackpot:' || r.round_id
      FROM coin_challenge_jackpot_rounds r JOIN members m ON m.id = r.member_id
      WHERE r.round_id = ? AND r.participant_key = ? AND r.status = 'settling' AND r.award_amount > 0
      ON CONFLICT(member_id, idempotency_key) DO NOTHING`).bind(roundId, participant),
    db.prepare(`UPDATE coin_challenge_jackpot SET
      amount = amount - (SELECT award_amount FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ?),
      last_winner = (SELECT display_name FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ?),
      last_award = (SELECT award_amount FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ?)
      WHERE id = 1 AND EXISTS (${active} AND award_amount > 0)`)
      .bind(roundId, participant, roundId, participant, roundId, participant, roundId, participant)] : []),
    db.prepare(`UPDATE coin_challenge_jackpot_rounds SET status = 'settled',
      pool_after = (SELECT amount FROM coin_challenge_jackpot WHERE id = 1)
      WHERE round_id = ? AND participant_key = ? AND status = 'settling'
      RETURNING status, award_amount, pool_after`).bind(roundId, participant),
  ])
  const returned = result.at(-1)?.results?.[0] as { status: string; award_amount: number; pool_after: number } | undefined
  // The successful transaction already returns the result. Replayed, early or
  // foreign receipts alone require a read to recover a previously saved result.
  const row = returned ?? await db.prepare('SELECT status, award_amount, pool_after FROM coin_challenge_jackpot_rounds WHERE round_id = ? AND participant_key = ?').bind(roundId, participant).first<{ status: string; award_amount: number; pool_after: number }>()
  return row?.status === 'settled' ? { coins: Number(row.award_amount), amount: Number(row.pool_after), replayed: !returned } : null
}

export async function settleOfflineJackpot(db: DatabaseLike, events: OfflineJackpotEvent[], participant: string, member: { id: string; displayName: string } | null, now: number) {
  if (!Array.isArray(events) || events.length < 1 || events.length > 256 || events.some(event =>
    !event || !/^[a-f0-9-]{36}$/i.test(event.roundId) || !['spin','compare'].includes(event.kind)
    || !Number.isInteger(event.target) || event.target < 0 || event.target > 23
    || !Number.isInteger(event.penaltyTarget) || event.penaltyTarget < 0 || event.penaltyTarget > 23
    || !Number.isInteger(event.penalty) || event.penalty < 0 || event.penalty > 99999
    || !Number.isInteger(event.deducted) || event.deducted < 0 || event.deducted > 99999
    || !Number.isInteger(event.stake) || event.stake < 0 || event.stake > 9999)) throw new Error('本地累计记录无效')
  let coins = 0
  const awards: Array<{ roundId: string; coins: number }> = []
  const acknowledged: string[] = []
  const ordinary = (event: OfflineJackpotEvent) => event.kind === 'spin' && !(event.target === 9 && event.penalty > 0 && event.deducted > 0)
  for (let index = 0; index < events.length; index++) {
    const event = events[index]
    if (ordinary(event)) {
      const group = [event]
      while (index + 1 < events.length && ordinary(events[index + 1])) group.push(events[++index])
      const ids = [...new Set(group.map(row => row.roundId))], placeholders = ids.map(() => '?').join(',')
      // Collapse ordinary local rounds into one atomic pool increment. Only
      // winning rounds and compare outcomes need their individual settlement.
      await db.batch([
        ...group.map(row => db.prepare(`INSERT INTO coin_challenge_jackpot_rounds
          (round_id,participant_key,member_id,display_name,target,penalty_target,penalty_amount,created_at_ms,start_bucket)
          VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(round_id) DO NOTHING`).bind(row.roundId, participant, member?.id ?? null, member?.displayName ?? '游客', row.target, row.penaltyTarget, row.penalty, now - JACKPOT_MIN_ROUND_MS, parseInt(row.roundId.replaceAll('-', '').slice(0, 12), 16))),
        db.prepare(`UPDATE coin_challenge_jackpot_rounds SET status='settling' WHERE participant_key=? AND status='prepared' AND round_id IN (${placeholders})`).bind(participant, ...ids),
        db.prepare(`UPDATE coin_challenge_jackpot SET amount=amount+(SELECT COUNT(*) FROM coin_challenge_jackpot_rounds WHERE participant_key=? AND status='settling' AND round_id IN (${placeholders})) WHERE id=1`).bind(participant, ...ids),
        db.prepare(`UPDATE coin_challenge_jackpot_rounds SET status='settled',award_amount=0,pool_after=(SELECT amount FROM coin_challenge_jackpot WHERE id=1) WHERE participant_key=? AND status='settling' AND round_id IN (${placeholders})`).bind(participant, ...ids),
      ])
      const rows = (await db.prepare(`SELECT round_id,participant_key,status,award_amount FROM coin_challenge_jackpot_rounds WHERE round_id IN (${placeholders})`).bind(...ids).all<{round_id:string;participant_key:string;status:string;award_amount:number}>()).results
      if (rows.length !== ids.length || rows.some(row => row.participant_key !== participant || row.status !== 'settled')) throw Error('累计记录未能结算，请保留进度后重试')
      acknowledged.push(...group.map(row => row.roundId))
      for (const row of rows) if (Number(row.award_amount) > 0) { coins += Number(row.award_amount); awards.push({roundId:row.round_id,coins:Number(row.award_amount)}) }
      continue
    }
    // A stable UUID-derived bucket avoids the old real-time registration limiter.
    const bucket = parseInt(event.roundId.replaceAll('-','').slice(0,12),16)
    let result
    if (event.kind === 'compare') {
      await db.prepare(`INSERT INTO coin_challenge_jackpot_compares
        (round_id,participant_key,contribution,player_wins,created_at_ms,start_bucket)
        VALUES (?,?,?,0,?,?) ON CONFLICT(round_id) DO UPDATE SET created_at_ms=excluded.created_at_ms
        WHERE coin_challenge_jackpot_compares.participant_key=excluded.participant_key AND coin_challenge_jackpot_compares.status='prepared'`).bind(event.roundId,participant,compareLossContribution(event.stake),now-2000,bucket).run()
      result = await finishJackpotCompare(db,event.roundId,participant,now)
    } else {
      await db.prepare(`INSERT INTO coin_challenge_jackpot_rounds
        (round_id,participant_key,member_id,display_name,target,penalty_target,penalty_amount,created_at_ms,start_bucket)
        VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(round_id) DO UPDATE SET created_at_ms=excluded.created_at_ms
        WHERE coin_challenge_jackpot_rounds.participant_key=excluded.participant_key AND coin_challenge_jackpot_rounds.status='prepared'`).bind(event.roundId,participant,member?.id??null,member?.displayName??`游客${participant.slice(-6).toUpperCase()}`,event.target,event.penaltyTarget,event.penalty,now-JACKPOT_MIN_ROUND_MS,bucket).run()
      result = await finishJackpotRound(db,event.roundId,participant,event.deducted,now)
    }
    if (!result) throw new Error('累计记录未能结算，请保留进度后重试')
    acknowledged.push(event.roundId)
    coins += result.coins
    if (result.coins > 0) awards.push({ roundId: event.roundId, coins: result.coins })
  }
  return { ...await readJackpot(db), coins, acknowledged, awards }
}
