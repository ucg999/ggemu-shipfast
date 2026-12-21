import type { DatabaseLike } from './postgres-d1.server.ts'

export function previousWantedWeek(currentKey: string) {
  return new Date(Date.parse(currentKey + 'T00:00:00Z') - 7 * 86400000).toISOString().slice(0, 10)
}

export async function settleWantedWeeks(db: DatabaseLike, currentKey: string) {
  // Scan all completed periods: limiting the oldest periods starves newer weeks forever.
  const periods = await db.prepare('SELECT DISTINCT period_key FROM wanted_weekly_fair_time WHERE period_key < ? ORDER BY period_key ASC').bind(currentKey).all<{period_key:string}>()
  for (const {period_key} of periods.results) {
    const leaders = await db.prepare(`SELECT participant_key,member_id,display_name,weighted_minutes FROM wanted_weekly_fair_time
      WHERE period_key=? AND weighted_minutes>0 AND member_id IS NOT NULL
      ORDER BY weighted_minutes DESC,updated_at ASC,participant_key ASC LIMIT 3`).bind(period_key).all<{participant_key:string;member_id:string;display_name:string;weighted_minutes:number}>()
    if (leaders.results.length) await db.batch(leaders.results.map((row,index) => db.prepare(`INSERT OR IGNORE INTO wanted_weekly_awards
      (period_key,rank,participant_key,member_id,display_name,weighted_minutes,reward_coins) VALUES(?,?,?,?,?,?,?)`)
      .bind(period_key,index+1,row.participant_key,row.member_id,row.display_name,row.weighted_minutes,[5000,2000,1000][index])))
    const settled = await db.prepare('SELECT COUNT(*) AS count FROM wanted_weekly_awards WHERE period_key=? AND rank BETWEEN 1 AND 3').bind(period_key).first<{count:number}>()
    if (Number(settled?.count || 0) < leaders.results.length) {
      // Never cache an incomplete/conflicting settlement as successful.
      throw Error(`悬赏周结算未完成：${period_key}`)
    }
  }
}

export async function readPreviousWantedChampion(db: DatabaseLike, currentKey: string) {
  return db.prepare('SELECT member_id,display_name FROM wanted_weekly_awards WHERE period_key=? AND rank=1')
    .bind(previousWantedWeek(currentKey)).first<{member_id:string;display_name:string}>()
}
