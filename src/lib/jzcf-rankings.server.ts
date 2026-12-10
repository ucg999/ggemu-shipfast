import type { DatabaseLike } from './postgres-d1.server.ts'

export const jzcfSeason = 'jzcf-net-20261210'

export async function recordJzcfResult(db: DatabaseLike, member: { id: string; displayName: string }, result: { sessionId: string; invested: number; returned: number }, game = jzcfSeason) {
  const { sessionId, invested, returned } = result
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    || !Number.isSafeInteger(invested) || invested < 0
    || (invested === 0 && !['coin-kof97boss-net-v1','coin-tarzanc-net-v1','coin-wlcc-net-v1'].includes(game)) || invested > 2147483647
    || !Number.isSafeInteger(returned) || returned < 0 || returned > (game === jzcfSeason ? 65535 : 999999)) throw RangeError('无效的结算记录')
  await db.batch([
    db.prepare('INSERT INTO leaderboard_players(player_id,nickname) VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET nickname=excluded.nickname').bind(member.id, member.displayName),
    db.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,?,?,?) ON CONFLICT(submission_key) DO NOTHING').bind(game + ':' + member.id + ':' + sessionId, game, member.id, returned - invested),
  ])
}

export async function jzcfTopTen(db: DatabaseLike, game = jzcfSeason) {
  const { results } = await db.prepare(`
    SELECT s.player_id, p.nickname, SUM(s.score) AS net
    FROM leaderboard_submissions s JOIN leaderboard_players p ON p.player_id=s.player_id
    WHERE s.game_id=? GROUP BY s.player_id,p.nickname HAVING SUM(s.score)>0
    ORDER BY net DESC,s.player_id LIMIT 10
  `).bind(game).all<{ player_id: string; nickname: string; net: number }>()
  return results
}
