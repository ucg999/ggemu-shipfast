import { MAX_BROWSER_COIN_BALANCE, MAX_MEMBER_COIN_BALANCE } from '../lib/member-coin-limits.ts'
import { createFileRoute } from '@tanstack/react-router'

import { assertSameOrigin, getMemberFromRequest, jsonError, leaderboardDb, memberDb } from '#/lib/member-auth.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
import { isCoinPlaytimeSource } from '#/lib/wanted-activity'
import { wantedRankingCacheKey } from '#/lib/wanted-ranking-refresh'

type WantedRow = {
  participant_key: string
  member_id: string | null
  display_name: string
  raw_minutes: number
  weighted_minutes: number
}
type WantedAwardRow = { period_key: string; rank: number; reward_coins: number }

async function readPendingWantedRewards(participantKey: string) {
  const { results } = await leaderboardDb().prepare(`
    SELECT period_key, rank, reward_coins FROM wanted_weekly_awards
    WHERE participant_key = ? AND rank BETWEEN 1 AND 3 AND claimed_at IS NULL
      AND datetime('now') < datetime(period_key, '+7 days', '+19 hours')
    ORDER BY period_key ASC
  `).bind(participantKey).all<WantedAwardRow>()
  return results.map((row: WantedAwardRow) => ({ periodKey: row.period_key, rank: row.rank, coins: Number(row.reward_coins) }))
}

const WEEKLY_REWARDS = [5_000, 2_000, 1_000] as const
const ONLINE_TIME_REWARD = 500
const GAME_TIME_BUCKET_SECONDS = 3660
const ONLINE_TIME_BUCKET_SECONDS = 3660
let fairTimeTableReady: Promise<void> | null = null
const fairMigrationReady = new Map<string, Promise<void>>()

function ensureFairTimeTable() {
  fairTimeTableReady ??= (async () => {
    const db = leaderboardDb()
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS wanted_weekly_fair_time (
        participant_key TEXT NOT NULL,
        period_key TEXT NOT NULL,
        member_id TEXT,
        display_name TEXT NOT NULL,
        raw_minutes INTEGER NOT NULL DEFAULT 0,
        weighted_minutes INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (participant_key, period_key)
      )
    `).run()
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS wanted_fair_time_migrations (
        period_key TEXT NOT NULL,
        participant_key TEXT NOT NULL,
        migrated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (period_key, participant_key)
      )
    `).run()
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS wanted_weekly_online_time (
        participant_key TEXT NOT NULL,
        period_key TEXT NOT NULL,
        member_id TEXT,
        display_name TEXT NOT NULL,
        seconds INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (participant_key, period_key)
      )
    `).run()
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS wanted_time_guards (
        participant_key TEXT NOT NULL,
        timer_kind TEXT NOT NULL,
        available_seconds REAL NOT NULL DEFAULT 0,
        updated_at_ms INTEGER NOT NULL,
        PRIMARY KEY (participant_key, timer_kind)
      )
    `).run()
  })().catch((error: unknown) => {
    fairTimeTableReady = null
    throw error
  })
  return fairTimeTableReady
}

function ensureCurrentWeekFairMigration(periodKey: string) {
  let promise = fairMigrationReady.get(periodKey)
  if (promise) return promise
  promise = (async () => {
    const db = leaderboardDb()
    let formerLeaders: { results: Array<WantedRow & { updated_at: string }> }
    try {
      formerLeaders = await db.prepare(`
        SELECT participant_key, member_id, display_name, raw_minutes, weighted_minutes, updated_at
        FROM wanted_weekly_playtime
        WHERE period_key = ? AND weighted_minutes > 0 AND member_id IS NOT NULL
        ORDER BY weighted_minutes DESC, updated_at ASC
        LIMIT 6
      `).bind(periodKey).all<WantedRow & { updated_at: string }>()
    } catch (error) {
      console.warn('[wanted] No former weekly table available for fair-time migration', error)
      return
    }
    for (const leader of formerLeaders.results) {
      const marked = await db.prepare(`
        INSERT OR IGNORE INTO wanted_fair_time_migrations (period_key, participant_key)
        VALUES (?, ?)
      `).bind(periodKey, leader.participant_key).run()
      if (!marked.meta.changes) continue
      const actualSeconds = Math.max(0, Math.floor(Number(leader.raw_minutes) || 0)) * 60
      if (actualSeconds < 1) continue
      await db.prepare(`
        INSERT INTO wanted_weekly_fair_time
          (participant_key, period_key, member_id, display_name, raw_minutes, weighted_minutes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(participant_key, period_key) DO UPDATE SET
          member_id = COALESCE(excluded.member_id, member_id),
          display_name = excluded.display_name,
          raw_minutes = raw_minutes + excluded.raw_minutes,
          weighted_minutes = weighted_minutes + excluded.weighted_minutes,
          updated_at = CASE WHEN updated_at > excluded.updated_at THEN updated_at ELSE excluded.updated_at END
      `).bind(leader.participant_key, periodKey, leader.member_id, leader.display_name, actualSeconds, actualSeconds, leader.updated_at).run()
    }
  })().catch((error) => {
    fairMigrationReady.delete(periodKey)
    throw error
  })
  fairMigrationReady.set(periodKey, promise)
  return promise
}

export const Route = createFileRoute('/api/wanted')({
  server: { handlers: {
    GET: async ({ request }) => {
      const periodKey = getWantedWeekKey(Date.now())
      const memberPromise = getMemberFromRequest(request)
      const url = new URL(request.url)
      const guestKey = normalizeGuestKey(url.searchParams.get('guest'))
      if (url.searchParams.get('rewardsOnly') === '1') {
        const member = await memberPromise
        if (!member) return Response.json({ pendingRewards: [] }, { headers: { 'Cache-Control': 'private, no-store' } })
        await ensureFairTimeTable()
        await ensureCurrentWeekFairMigration(periodKey)
        await cachedPublicRanking(`wanted-game-awards-v4-${periodKey}`, 3600, async () => {
          await ensurePreviousWeekAwards()
          return true
        })
        return Response.json({ pendingRewards: await readPendingWantedRewards(`member:${member.id}`) }, { headers: { 'Cache-Control': 'private, no-store' } })
      }
      const publicRankingPromise = cachedPublicRanking(wantedRankingCacheKey(periodKey), 86400, async () => {
        await ensureFairTimeTable()
        await ensureCurrentWeekFairMigration(periodKey)
        await cachedPublicRanking(`wanted-game-awards-v4-${periodKey}`, 3600, async () => {
          await ensurePreviousWeekAwards()
          return true
        })
        const rows = await leaderboardDb().prepare(`
        SELECT participant_key, member_id, display_name, raw_minutes, weighted_minutes
        FROM wanted_weekly_fair_time
        WHERE period_key = ? AND weighted_minutes > 0 AND member_id IS NOT NULL
        ORDER BY weighted_minutes DESC, updated_at ASC LIMIT 6
        `).bind(periodKey).all<WantedRow>()
        const posterAssignments = await ensureWantedPosterAssignments(periodKey, rows.results.slice(0, 3))
        const lastWeekChampion = await leaderboardDb().prepare(`
          SELECT member_id, display_name FROM wanted_weekly_awards
          WHERE period_key < ? AND rank = 1
          ORDER BY period_key DESC LIMIT 1
        `).bind(periodKey).first<{ member_id: string | null; display_name: string }>()
        const ids = [...new Set([...rows.results.map(row => row.member_id), lastWeekChampion?.member_id].filter((id): id is string => Boolean(id)))]
        const players = ids.length ? (await memberDb().prepare(
          `SELECT id, player_number FROM members WHERE id IN (${ids.map(() => '?').join(',')})`
        ).bind(...ids).all<{ id: string; player_number: number }>()).results : []
        const numbers = new Map(players.map(player => [player.id, Number(player.player_number)] as const))
        return {
          leaders: rows.results.map((row, index) => ({ rank: index + 1, displayName: row.display_name, playerNumber: numbers.get(row.member_id ?? ''), seconds: row.weighted_minutes, posterNumber: posterAssignments.get(row.participant_key) })),
          onlineLeader: null,
          lastWeekChampion: lastWeekChampion?.display_name ?? null,
          lastWeekChampionNumber: numbers.get(lastWeekChampion?.member_id ?? ''),
        }
      }, url.searchParams.get('refresh') === '1')
      const [member, publicRanking] = await Promise.all([memberPromise, publicRankingPromise])

      const participantKey = member ? `member:${member.id}` : null
      const expiredRewards = participantKey ? await expireWantedRewards(participantKey) : []
      const pendingRewards = participantKey ? await readPendingWantedRewards(participantKey) : []
      return Response.json({
        periodKey,
        leaders: publicRanking.leaders,
        onlineLeader: publicRanking.onlineLeader,
        pendingRewards,
        rewardDestination: member ? 'member' : 'browser',
        expiredRewards,
        lastWeekChampion: publicRanking.lastWeekChampion,
        lastWeekChampionNumber: publicRanking.lastWeekChampionNumber,
      }, { headers: { 'Cache-Control': 'private, no-store' } })
    },
    POST: async ({ request }) => {
      const body = await request.json() as WantedSubmission & { submissions?: unknown }
      if (body.action === 'session-batch' && (!Array.isArray(body.submissions) || body.submissions.length < 1 || body.submissions.length > 16)) return jsonError('计时批次无效')
      if (body.sessionType === 'online') return Response.json({ ok: true, seconds: 0, disabled: true })
      const member = await getMemberFromRequest(request)
      if (!member) return jsonError('请先登录会员账号', 401)
      if ((body.action === 'session' || body.action === 'session-start') && body.expectedMember !== undefined && body.expectedMember !== member.id) {
        return jsonError('账号已切换，计时记录未提交', 409)
      }
      const explicitGame = (body as WantedSubmission & { gameId?: unknown }).gameId
      let sourcePath = ''
      try {
        const referer = new URL(request.headers.get('Referer') || '')
        if (referer.origin === new URL(request.url).origin) sourcePath = referer.pathname
      } catch { /* Older submissions may have no source URL. */ }
      if ((body.action === 'session' || body.action === 'session-start') && isCoinPlaytimeSource(explicitGame, sourcePath)) {
        return Response.json({ ok: true, seconds: 0, disabled: true })
      }
      if (body.action === 'session-batch' && isCoinPlaytimeSource(explicitGame, sourcePath)) {
        // Keep unclassified legacy queue entries for later reconciliation on their original routes.
        return Response.json({ ok: true, completed: [], disabled: true })
      }
      const currentPeriodKey = getWantedWeekKey(Date.now())
      await ensureFairTimeTable()
      await ensureCurrentWeekFairMigration(currentPeriodKey)
      if (body.action === 'session-batch') {
        const completed: string[] = []
        for (const item of body.submissions as unknown[]) {
          if (!item || typeof item !== 'object') continue
          const submission = item as WantedSubmission
          if (submission.action !== 'session' || submission.sessionType === 'online') continue
          if (submission.expectedMember !== undefined && submission.expectedMember !== member.id) continue
          if (isCoinPlaytimeSource((submission as WantedSubmission & { gameId?: unknown }).gameId)) {
            completed.push(String(submission.submissionKey)); continue
          }
          const result = await recordWantedSession(submission, member, currentPeriodKey)
          if (result.ok || result.status === 400) completed.push(String(submission.submissionKey))
        }
        return Response.json({ ok: true, completed })
      }
      if (body.action === 'claim') {
        assertSameOrigin(request)
        if (body.expectedMember !== undefined && body.expectedMember !== member?.id) return jsonError('账号已切换，请重新登录后领取', 409)
      }
      const guestKey = normalizeGuestKey(body.guestKey)
      const participantKey = member ? `member:${member.id}` : null
      if (!participantKey) return jsonError('参与者信息无效')


      if (body.action === 'session-start') {
        const sessionType = normalizeSessionType(body.sessionType)
        await initializeTimeGuard(participantKey, sessionType === 'online' ? 'online' : 'game')
        return Response.json({ ok: true })
      }

      if (body.action === 'session') return recordWantedSession(body, member, currentPeriodKey)

      if (body.action === 'claim') {
        await ensurePreviousWeekAwards()
        await expireWantedRewards(participantKey)
        const db = leaderboardDb()
        const awards = await db.prepare(`SELECT period_key, rank, reward_coins FROM wanted_weekly_awards WHERE participant_key = ? AND rank BETWEEN 1 AND 3 AND claimed_at IS NULL AND datetime('now') < datetime(period_key, '+7 days', '+19 hours') ORDER BY period_key ASC`).bind(participantKey).all<{ period_key: string; rank: number; reward_coins: number }>()
        const total = awards.results.reduce((sum, row) => sum + Math.max(0, Number(row.reward_coins) || 0), 0)
        if (total <= 0) return Response.json({ ok: true, coins: 0 })
        let credited = Math.min(total, MAX_BROWSER_COIN_BALANCE)
        if (member) {
          const rewardKey = `wanted-weekly:${awards.results.map(row => row.period_key).join(',')}`
          const account = await memberDb().prepare('SELECT coin_balance FROM members WHERE id = ?').bind(member.id).first<{ coin_balance: number }>()
          credited = Math.min(total, Math.max(0, MAX_MEMBER_COIN_BALANCE - (Number(account?.coin_balance) || 0)))
          if (account && credited > 0) await memberDb().batch([
            memberDb().prepare(`UPDATE members SET coin_balance = coin_balance + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND NOT EXISTS (SELECT 1 FROM member_coin_transactions WHERE member_id = ? AND idempotency_key = ?)`)
              .bind(credited, member.id, member.id, rewardKey),
            memberDb().prepare(`INSERT OR IGNORE INTO member_coin_transactions (member_id, amount, balance_after, reason, idempotency_key) SELECT id, ?, coin_balance, 'wanted_weekly_reward', ? FROM members WHERE id = ?`)
              .bind(credited, rewardKey, member.id),
          ])
        }
        await db.prepare(`UPDATE wanted_weekly_awards SET claimed_at = CURRENT_TIMESTAMP WHERE participant_key = ? AND rank BETWEEN 1 AND 3 AND claimed_at IS NULL`).bind(participantKey).run()
        return Response.json({ ok: true, coins: credited, destination: member ? 'member' : 'browser' })
      }
      return jsonError('不支持的操作')
    },
  } },
})

type WantedSubmission = { action?: unknown; expectedMember?: unknown; sessionType?: unknown; guestKey?: unknown; guestName?: unknown; seconds?: unknown; minutes?: unknown; submissionKey?: unknown }

async function recordWantedSession(body: WantedSubmission, member: NonNullable<Awaited<ReturnType<typeof getMemberFromRequest>>>, currentPeriodKey: string) {
  const participantKey = `member:${member.id}`
  const submissionKey = typeof body.submissionKey === 'string' ? body.submissionKey.trim().slice(0, 160) : ''
  if (!/^[a-zA-Z0-9:_-]{8,160}$/.test(submissionKey)) return jsonError('计时记录无效')
  const displayName = member?.displayName || normalizeGuestName(body.guestName, participantKey)
  // Older cached clients did not send a type and only recorded game sessions.
  const sessionType = normalizeSessionType(body.sessionType)
  const requestedSeconds = body.seconds === undefined ? Number(body.minutes) * 60 : Number(body.seconds)
  const claimedSeconds = Math.min(12 * 60 * 60, Math.max(0, Math.floor(requestedSeconds || 0)))
  if (claimedSeconds < 1) return jsonError('本次没有可累计的实时时间')
  const periodKey = currentPeriodKey
  const db = leaderboardDb()
  const accepted = await db.prepare(`INSERT OR IGNORE INTO wanted_playtime_submissions (submission_key, participant_key, period_key) VALUES (?, ?, ?)`)
    .bind(submissionKey, participantKey, periodKey).run()
  const seconds = accepted.meta.changes
    ? await claimVerifiedSeconds(participantKey, sessionType === 'online' ? 'online' : 'game', claimedSeconds)
    : 0
  if (sessionType === 'online') {
    if (seconds > 0) await db.prepare(`
      INSERT INTO wanted_weekly_online_time (participant_key, period_key, member_id, display_name, seconds)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(participant_key, period_key) DO UPDATE SET
        member_id = excluded.member_id,
        display_name = excluded.display_name,
        seconds = seconds + excluded.seconds,
        updated_at = CURRENT_TIMESTAMP
    `).bind(participantKey, periodKey, member?.id ?? null, displayName, seconds).run()
    return Response.json({ ok: true, sessionType, seconds })
  }
  let creditedSeconds = 0
  if (seconds > 0) {
    creditedSeconds = seconds
    if (creditedSeconds > 0) await db.batch([
      db.prepare(`
        INSERT INTO wanted_weekly_fair_time (participant_key, period_key, member_id, display_name, raw_minutes, weighted_minutes)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(participant_key, period_key) DO UPDATE SET
          member_id = excluded.member_id,
          display_name = excluded.display_name,
          raw_minutes = raw_minutes + excluded.raw_minutes,
          weighted_minutes = weighted_minutes + excluded.weighted_minutes,
          updated_at = CURRENT_TIMESTAMP
      `).bind(participantKey, periodKey, member?.id ?? null, displayName, creditedSeconds, creditedSeconds),
    ])
  }
  return Response.json({ ok: true, sessionType, seconds: creditedSeconds })
}

function normalizeGuestKey(value: unknown) {
  const key = typeof value === 'string' ? value.trim().slice(0, 80) : ''
  return /^guest:[a-zA-Z0-9_-]{12,72}$/.test(key) ? key : null
}

function normalizeSessionType(value: unknown): 'online' | 'pro' | 'handheld' | 'featured' | 'game' {
  return value === 'online'
    ? 'online'
    : value === 'pro'
      ? 'pro'
      : value === 'handheld'
        ? 'handheld'
        : value === 'featured'
          ? 'featured'
          : 'game'
}

async function initializeTimeGuard(participantKey: string, timerKind: 'online' | 'game') {
  const now = Date.now()
  await leaderboardDb().prepare(`
    INSERT OR IGNORE INTO wanted_time_guards (participant_key, timer_kind, available_seconds, updated_at_ms)
    VALUES (?, ?, 0, ?)
  `).bind(participantKey, timerKind, now).run()
}

async function claimVerifiedSeconds(participantKey: string, timerKind: 'online' | 'game', requestedSeconds: number) {
  const db = leaderboardDb()
  const capacity = timerKind === 'online' ? ONLINE_TIME_BUCKET_SECONDS : GAME_TIME_BUCKET_SECONDS
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const now = Date.now()
    await db.prepare(`
      INSERT OR IGNORE INTO wanted_time_guards (participant_key, timer_kind, available_seconds, updated_at_ms)
      VALUES (?, ?, 0, ?)
    `).bind(participantKey, timerKind, now).run()
    const guard = await db.prepare(`
      SELECT available_seconds, updated_at_ms FROM wanted_time_guards
      WHERE participant_key = ? AND timer_kind = ?
    `).bind(participantKey, timerKind).first<{ available_seconds: number; updated_at_ms: number }>()
    if (!guard) return 0
    const previousUpdatedAt = Math.max(0, Number(guard.updated_at_ms) || now)
    const elapsed = Math.max(0, Math.min(capacity, (now - previousUpdatedAt) / 1000))
    const available = Math.min(capacity, Math.max(0, Number(guard.available_seconds) || 0) + elapsed)
    const credited = Math.min(Math.max(0, Math.floor(requestedSeconds)), Math.floor(available))
    const remaining = Math.max(0, available - credited)
    const result = await db.prepare(`
      UPDATE wanted_time_guards SET available_seconds = ?, updated_at_ms = ?
      WHERE participant_key = ? AND timer_kind = ? AND updated_at_ms = ?
    `).bind(remaining, now, participantKey, timerKind, previousUpdatedAt).run()
    if (result.meta.changes) return credited
  }
  return 0
}

function normalizeGuestName(value: unknown, participantKey: string) {
  const name = typeof value === 'string' ? value.trim().slice(0, 20) : ''
  return name || `游客${participantKey.slice(-5).toUpperCase()}`
}

function getWantedWeekKey(timestamp: number) {
  const shifted = new Date(timestamp + 5 * 60 * 60 * 1000)
  const daysSinceMonday = (shifted.getUTCDay() + 6) % 7
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() - daysSinceMonday)).toISOString().slice(0, 10)
}

async function ensureWantedPosterAssignments(periodKey: string, leaders: WantedRow[]) {
  const db = leaderboardDb()
  for (const leader of leaders) {
    const assigned = await db.prepare(`
      SELECT poster_number FROM wanted_weekly_posters
      WHERE period_key = ? AND participant_key = ?
    `).bind(periodKey, leader.participant_key).first<{ poster_number: number }>()
    if (assigned) continue

    const firstPoster = stablePosterNumber(`${periodKey}:${leader.participant_key}`)
    for (let offset = 0; offset < 18; offset += 1) {
      const posterNumber = (firstPoster + offset - 1) % 18 + 1
      await db.prepare(`
        INSERT OR IGNORE INTO wanted_weekly_posters (period_key, participant_key, poster_number)
        VALUES (?, ?, ?)
      `).bind(periodKey, leader.participant_key, posterNumber).run()
      const created = await db.prepare(`
        SELECT poster_number FROM wanted_weekly_posters
        WHERE period_key = ? AND participant_key = ?
      `).bind(periodKey, leader.participant_key).first<{ poster_number: number }>()
      if (created) break
    }
  }

  const assignments = await db.prepare(`
    SELECT participant_key, poster_number FROM wanted_weekly_posters WHERE period_key = ?
  `).bind(periodKey).all<{ participant_key: string; poster_number: number }>()
  return new Map(assignments.results.map(row => [row.participant_key, row.poster_number]))
}

function stablePosterNumber(seed: string) {
  let hash = 2166136261
  for (const character of seed) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % 18 + 1
}

async function expireWantedRewards(participantKey: string) {
  const db = leaderboardDb()
  const expired = await db.prepare(`
    SELECT period_key, rank, reward_coins FROM wanted_weekly_awards
    WHERE participant_key = ? AND rank BETWEEN 1 AND 3 AND claimed_at IS NULL
      AND datetime('now') >= datetime(period_key, '+7 days', '+19 hours')
    ORDER BY period_key ASC
  `).bind(participantKey).all<{ period_key: string; rank: number; reward_coins: number }>()
  if (expired.results.length) await db.prepare(`
    UPDATE wanted_weekly_awards SET claimed_at = 'expired'
    WHERE participant_key = ? AND rank BETWEEN 1 AND 3 AND claimed_at IS NULL
      AND datetime('now') >= datetime(period_key, '+7 days', '+19 hours')
  `).bind(participantKey).run()
  return expired.results.map(row => ({ periodKey: row.period_key, rank: row.rank, coins: row.reward_coins }))
}

async function ensurePreviousWeekAwards() {
  const db = leaderboardDb()
  const currentKey = getWantedWeekKey(Date.now())
  const periods = await db.prepare(`
    SELECT period_key FROM (
      SELECT DISTINCT period_key FROM wanted_weekly_fair_time WHERE period_key < ?

    ) ORDER BY period_key ASC LIMIT 8
  `).bind(currentKey).all<{ period_key: string }>()
  for (const period of periods.results) {
    const leaders = await db.prepare(`
      SELECT participant_key, member_id, display_name, weighted_minutes
      FROM wanted_weekly_fair_time WHERE period_key = ? AND weighted_minutes > 0 AND member_id IS NOT NULL
      ORDER BY weighted_minutes DESC, updated_at ASC LIMIT 3
    `).bind(period.period_key).all<WantedRow>()
    if (leaders.results.length) await db.batch(leaders.results.map((row, index) => db.prepare(`
      INSERT OR IGNORE INTO wanted_weekly_awards
        (period_key, rank, participant_key, member_id, display_name, weighted_minutes, reward_coins)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(period.period_key, index + 1, row.participant_key, row.member_id, row.display_name, row.weighted_minutes, WEEKLY_REWARDS[index] ?? 0)))

  }
}
