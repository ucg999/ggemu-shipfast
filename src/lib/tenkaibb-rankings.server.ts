import type { DatabaseLike } from './postgres-d1.server.ts'

export function extraCashoutGame(id: string) {
  if (id === 'coin-ougonhai') return 'ougonhai-single-cashout'
  if (id === 'coin-sdmg2p') return 'sdmg2p-single-cashout'
}
type CashoutGame = 'ougonhai-single-cashout' | 'sdmg2p-single-cashout' | 'tenkaibb-single-cashout' | 'mjelctrb-single-cashout'
export async function recordTenkaibbCashout(db: DatabaseLike, member: {id: string; displayName: string}, receipt: {sessionId: string; amount: number}, game: CashoutGame = 'tenkaibb-single-cashout') {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receipt.sessionId) ||
      !Number.isSafeInteger(receipt.amount) || receipt.amount < 1) throw new RangeError('退币记录无效')
  await db.batch([
    db.prepare('INSERT INTO leaderboard_players(player_id,nickname) VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET nickname=excluded.nickname').bind(member.id, member.displayName),
    db.prepare('INSERT INTO leaderboard_submissions(submission_key,game_id,player_id,score) VALUES(?,?,?,?) ON CONFLICT(submission_key) DO NOTHING').bind(game + ':' + member.id + ':' + receipt.sessionId,game,member.id,receipt.amount),
  ])
}

export async function tenkaibbLeaders(db: DatabaseLike, limit: 3 | 10, game: CashoutGame = 'tenkaibb-single-cashout') {
  const { results } = await db.prepare(`
    SELECT s.player_id AS member_id, p.nickname AS name, MAX(s.score) AS value
    FROM leaderboard_submissions s JOIN leaderboard_players p ON p.player_id=s.player_id
    WHERE s.game_id=? GROUP BY s.player_id,p.nickname
    ORDER BY value DESC,s.player_id LIMIT ?
  `).bind(game,limit).all<{member_id:string; name:string; value:number}>()
  return results.map(r=>({memberId:r.member_id,name:r.name,value:Number(r.value)}))
}
