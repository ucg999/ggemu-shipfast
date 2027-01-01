import type { DatabaseLike } from './postgres-d1.server.ts'
import { KOF97_STAKES, kof97Multiplier } from './kof97-challenge.server.ts'
import { kitchenWeek } from './kitchen-rankings.server.ts'

const limit = 10_000
const weekMs = 7 * 86400000
const poolKey = (now: number) => 'kof97-pool:' + kitchenWeek(now)
type Request = { action: string; ticket?: string; stake?: number; clears?: number; frames?: number }
type Receipt = { score: number; duration_ms: number; player_id: string }

function receipt(db: DatabaseLike, key: string) {
  return db.prepare('SELECT score,duration_ms,player_id FROM leaderboard_submissions WHERE submission_key=?')
    .bind(key).first<Receipt>()
}

export async function kof97Pool(db: DatabaseLike, now = Date.now()) {
  const row = await receipt(db, poolKey(now))
  return { limit, remaining: Math.max(0, limit - (row?.score ?? 0)), resetAt: kitchenWeek(now) + weekMs }
}

// All browsers draw from one server counter. The ticket and payout receipts outlive weekly resets.
export async function settleKof97Pool(db: DatabaseLike, body: Request, now = Date.now()) {
  if (!db.transaction) throw Error('周奖池暂不可用')
  return db.transaction(async tx => {
    const pool = await kof97Pool(tx, now)
    const save = (key: string, kind: string, score: number, value: string) =>
      tx.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score,duration_ms) VALUES (?,?,?,?,?)')
        .bind(key, 'kof97-pool-' + kind, value, score, now).run()
    if (body.action === 'pool-start') {
      const stake = body.stake
      if (!stake || !KOF97_STAKES.some(n => n === stake)) throw Error('投币档位无效')
      if (!pool.remaining) throw Error('本周币池已发完，暂停投币')
      if (stake > pool.remaining) throw Error('奖池余额不足，请选择较小的投币档位')
      const ticket = crypto.randomUUID()
      await save('kof97-run:' + ticket, 'start', stake, 'browser')
      return { ticket, pool }
    }

    const bonus = body.action === 'pool-orochi'
    if (!bonus && body.action !== 'pool-claim') throw Error('奖池操作无效')
    if (typeof body.ticket !== 'string' || !/^[a-f0-9-]{36}$/.test(body.ticket)) throw Error('挑战标识无效')
    const { clears, frames } = body
    if (!clears || !Number.isInteger(clears) || clears < 1 || clears > (bonus ? 35 : 6)) throw Error('胜场无效')
    const run = 'kof97-run:' + body.ticket
    const entry = await receipt(tx, run)
    if (!entry) throw Error('挑战记录不存在')
    const key = run + (bonus ? ':orochi:' + clears : ':rush')
    const existing = await receipt(tx, key)
    if (existing) {
      if (existing.player_id !== String(clears)) throw Error('本轮已结算')
      return { amount: existing.score, pool }
    }
    let earliest = entry.duration_ms + clears * 1500
    if (bonus) {
      const prior = await receipt(tx, run + (clears === 1 ? ':rush' : ':orochi:' + (clears - 1)))
      if (prior?.player_id !== String(clears === 1 ? 6 : clears - 1)) throw Error('请按顺序完成挑战')
      earliest = prior.duration_ms + 1500
    }
    if (!Number.isSafeInteger(frames) || frames! < clears * 135 || now < earliest) throw Error('对战尚未完成，请稍后重试')

    // Gross payout, including the original stake. Losses and cancelled-entry refunds never claim.
    const amount = Math.min(pool.remaining, entry.score * (bonus ? 1 : kof97Multiplier(clears)))
    if (amount) {
      const result = await tx.prepare(`INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score)
        VALUES (?,'kof97-pool','pool',?) ON CONFLICT(submission_key) DO UPDATE SET score=leaderboard_submissions.score+excluded.score
        WHERE leaderboard_submissions.score+excluded.score<=?`).bind(poolKey(now), amount, limit).run()
      if (!result.meta.changes) throw Error('奖池余额已更新，请重试')
    }
    await save(key, bonus ? 'orochi' : 'rush', amount, String(clears))
    return { amount, pool: { ...pool, remaining: pool.remaining - amount } }
  })
}
