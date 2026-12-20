import type { DatabaseLike } from './postgres-d1.server.ts'

export const jzcfSeason = 'jzcf-net-20261210'

export async function recordJzcfResult(db: DatabaseLike, member: { id: string; displayName: string }, result: { sessionId: string; invested: number; returned: number }, game = jzcfSeason) {
  const { sessionId, invested, returned } = result
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
    || !Number.isSafeInteger(invested) || invested < 0
    || (invested === 0 && !['coin-kof97boss-net-v1','coin-tarzanc-net-v1','coin-wlcc-net-v1','coin-wlcc-net-v1-profit','coin-tarzanc-net-v1-profit'].includes(game)) || invested > 2147483647
    || !Number.isSafeInteger(returned) || returned < 0 || returned > (game === jzcfSeason ? 65535 : 999999)) throw RangeError('无效的结算记录')
  await db.batch([
    db.prepare('INSERT INTO leaderboard_players(player_id,nickname) VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET nickname=excluded.nickname').bind(member.id, member.displayName),
    db.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,?,?,?) ON CONFLICT(submission_key) DO NOTHING').bind(game + ':' + member.id + ':' + sessionId, game, member.id, returned - invested),
  ])
}

// Match the individual boards: only positive settlement gains count.
export async function arcadeGainLeaders(db: DatabaseLike, ids: readonly string[], metric: "net" | "mahjong" = "net") {
  const legacy = metric === 'mahjong' && ids.includes('coin-wlcc')
  const boards = ids.map(id => {
    if (legacy && id === 'coin-wlcc') return 'coin-wlcc-net-v1-profit'
    if (metric === 'mahjong' && !['coin-mgdh','coin-lthyp'].includes(id))
      return id.replace(/^coin-/, '') + '-single-cashout'
    return id + '-net-v1'
  })
  const olderReceipts = legacy ? "UNION ALL SELECT player_id,SUM(score) FROM leaderboard_submissions WHERE game_id='coin-wlcc-net-v1' GROUP BY player_id HAVING SUM(score)>0" : ''
  const { results } = await db.prepare(`
    SELECT s.player_id, p.nickname, SUM(s.score) AS net
    FROM (
      SELECT player_id,score FROM leaderboard_submissions
      WHERE game_id IN (${boards.map(() => '?').join(',')}) AND score > 0
      ${olderReceipts}
    ) s JOIN leaderboard_players p ON p.player_id=s.player_id
    GROUP BY s.player_id,p.nickname ORDER BY net DESC,s.player_id LIMIT 3
  `).bind(...boards).all<{player_id:string;nickname:string;net:number}>()
  return results.map(r => ({memberId:r.player_id, name:r.nickname, value:Number(r.net)}))
}

export async function jzcfTopTen(db: DatabaseLike, game = jzcfSeason) {
  // Older split receipts lack round IDs. Preserve their net total as the starting score.
  if (game === 'coin-wlcc-net-v1' || game === 'coin-tarzanc-net-v1') {
    const { results } = await db.prepare(`
      SELECT p.player_id,p.nickname,SUM(t.points) AS net FROM (
        SELECT player_id,CASE WHEN SUM(score)>0 THEN SUM(score) ELSE 0 END AS points
          FROM leaderboard_submissions WHERE game_id=? GROUP BY player_id
        UNION ALL
        SELECT player_id,SUM(score) AS points FROM leaderboard_submissions
          WHERE game_id=? AND score>0 GROUP BY player_id
      ) t JOIN leaderboard_players p ON p.player_id=t.player_id
      GROUP BY p.player_id,p.nickname HAVING SUM(t.points)>0 ORDER BY net DESC,p.player_id LIMIT 10
    `).bind(game,game+'-profit').all<{player_id:string;nickname:string;net:number}>()
    return results
  }
  const { results } = await db.prepare(`
    SELECT s.player_id, p.nickname, SUM(s.score) AS net
    FROM leaderboard_submissions s JOIN leaderboard_players p ON p.player_id=s.player_id
    WHERE s.game_id=? AND s.score > 0 GROUP BY s.player_id,p.nickname HAVING SUM(s.score)>0
    ORDER BY net DESC,s.player_id LIMIT 10
  `).bind(game).all<{ player_id: string; nickname: string; net: number }>()
  return results
}
