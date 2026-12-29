import type { DatabaseLike } from './postgres-d1.server.ts'
import { creditVipReward } from './member-vip-reward.server.ts'

// One calendar month in Beijing time. Clamp Jan 29–31 to the last day of February.
export function nextVipMonth(now: number) {
  const offset = 8 * 60 * 60 * 1000
  const local = new Date(now + offset)
  const day = local.getUTCDate()
  local.setUTCMonth(local.getUTCMonth() + 2, 0)
  local.setUTCDate(Math.min(day, local.getUTCDate()))
  return local.getTime() - offset
}

// The first-month receipt survives expiry and cancellation. A deployment retry
// must never renew an expired grant or shorten an existing permanent membership.
export async function grantFirstVipMonth(db: DatabaseLike, player: string, now = Date.now()) {
  if (!db.transaction || !/^\d{5}$/.test(player) || !Number(player)) throw Error('无效的玩家 ID 或数据库')
  return db.transaction(async tx => {
    const until = nextVipMonth(now)
    const { results } = await tx.prepare(`UPDATE members
      SET is_vip=1, vip_month_started_ms=?, vip_until_ms=?, updated_at=CURRENT_TIMESTAMP
      WHERE player_number=? AND is_vip=0 AND vip_month_started_ms IS NULL AND vip_until_ms IS NULL
      RETURNING id`).bind(now, until, Number(player)).all<{ id: string }>()
    if (results.length > 1) throw Error('玩家 ID 不唯一')
    const { results: rows } = await tx.prepare(`SELECT display_name, is_vip, vip_month_started_ms, vip_until_ms
      FROM members WHERE player_number=?`).bind(Number(player)).all<{
        display_name: string; is_vip: number; vip_month_started_ms: number | string | null; vip_until_ms: number | string | null
      }>()
    if (rows.length !== 1) throw Error('玩家 ID 不存在或不唯一')
    const row = rows[0]
    if (!results.length && row.vip_month_started_ms == null) throw Error('账号已有其他 VIP 权益，未覆盖')
    const reward = results.length ? await creditVipReward(tx, results[0].id, now) : null
    return {
      player, nickname: row.display_name, grantedNow: results.length === 1,
      active: row.is_vip === 1 && (row.vip_until_ms == null || Number(row.vip_until_ms) > now),
      startedAt: new Date(Number(row.vip_month_started_ms)).toISOString(),
      expiresAt: row.vip_until_ms == null ? null : new Date(Number(row.vip_until_ms)).toISOString(),
      dailyRewardPaidNow: reward?.paid ?? false,
    }
  })
}

export async function expireVipTerms(db: DatabaseLike, now = Date.now()) {
  return db.prepare(`UPDATE members SET is_vip=0, updated_at=CURRENT_TIMESTAMP
    WHERE is_vip=1 AND vip_until_ms IS NOT NULL AND vip_until_ms<=?`).bind(now).run()
}

// Discover new grants once a minute per VPS process. On restart or after idle
// time the first request checks the database before reading any VIP privileges.
export function createVipExpiryCheck() {
  let nextCheck = 0
  let checking: Promise<void> | undefined
  return async (db: DatabaseLike, now = Date.now()) => {
    if (now < nextCheck) return
    if (!checking) {
      checking = (async () => {
        const row = await db.prepare(`SELECT vip_until_ms FROM members
          WHERE is_vip=1 AND vip_until_ms IS NOT NULL ORDER BY vip_until_ms LIMIT 1`)
          .first<{ vip_until_ms: number | string }>()
        const deadline = row ? Number(row.vip_until_ms) : Infinity
        if (deadline <= now) {
          await expireVipTerms(db, now)
          // Re-read the next deadline before serving another request.
          nextCheck = 0
        } else nextCheck = Math.min(deadline, now + 60_000)
      })().finally(() => { checking = undefined })
    }
    await checking
  }
}

export const checkVipDeadlines = createVipExpiryCheck()
