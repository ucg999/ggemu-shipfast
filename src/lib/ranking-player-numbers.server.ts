import { memberDb } from './member-auth.server'

export async function rankingPlayerNumbers(memberIds: string[]) {
  const ids = [...new Set(memberIds)]
  if (!ids.length) return new Map<string, number>()
  const players = await memberDb().prepare(
    `SELECT id, player_number FROM members WHERE id IN (${ids.map(() => '?').join(',')})`
  ).bind(...ids).all<{ id: string; player_number: number }>()
  return new Map(players.results.map(p => [p.id, Number(p.player_number)] as const))
}
