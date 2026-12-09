import type { DatabaseLike } from './postgres-d1.server.ts'

export type RankRow = { player_id: string; display_name: string; score: number; wins: number; losses: number; updated_at: string }
export function readCommunityLeaders(db: Pick<DatabaseLike, 'prepare'>, game: 'coin-challenge' | 'red-blue-arena' | 'ghost-hunter', periodKey: string, limit: 3 | 10) {
  const metric = game === 'red-blue-arena' ? 's.wins' : 's.score'
  return db.prepare(`
    SELECT s.player_id, p.nickname AS display_name, ${metric} AS score, s.wins, s.losses, s.updated_at
    FROM leaderboard_scores s JOIN leaderboard_players p ON p.player_id = s.player_id
    WHERE s.game_id = ? AND s.period_type = 'all' AND s.period_key = ? AND ${game === 'red-blue-arena' ? '(s.wins + s.losses)' : metric} > 0
    ORDER BY ${metric} DESC, s.losses ASC, s.updated_at ASC, s.player_id ASC LIMIT ?
  `).bind(game, periodKey, limit).all<RankRow>()
}
