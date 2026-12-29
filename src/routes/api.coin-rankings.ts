import { createFileRoute } from '@tanstack/react-router'

import { memberDb } from '#/lib/member-auth.server'

type TotalRow = { member_id: string; display_name: string; player_number: number; is_vip: number; coin_balance: number }
type DailyRow = { member_id: string; display_name: string; player_number: number; is_vip: number; coins_gained: number }
type RankingPayload = {
  levels: Array<{ rank: number; displayName: string; playerNumber: number; isVip: boolean; playtimeMs: number; levelTimeMs: number }>
  date: string
  total: Array<{ rank: number; displayName: string; playerNumber: number; isVip: boolean; coins: number }>
  daily: Array<{ rank: number; displayName: string; playerNumber: number; isVip: boolean; coins: number }>
}

const CACHE_MS = 3_600_000
let rankingCache: { expiresAt: number; payload: RankingPayload } | null = null

export const Route = createFileRoute('/api/coin-rankings')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const force = new URL(request.url).searchParams.get('refresh') === '1'
        const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10)
        if (!force && rankingCache && rankingCache.payload.date === today && rankingCache.expiresAt > Date.now()) {
          return Response.json(rankingCache.payload, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300' } })
        }
        const current = await memberDb().prepare(`
          SELECT id AS member_id, display_name, player_number, is_vip, coin_balance
          FROM members WHERE player_number IS NOT NULL
          ORDER BY coin_balance DESC, player_number ASC LIMIT 10
        `).all<TotalRow>()
        const total = current.results.map((row:TotalRow,index:number)=>({...row,rank:index+1}))

        const daily = await memberDb().prepare(`
          SELECT m.id AS member_id, m.display_name, m.player_number, m.is_vip,
            (t.browser_to_member + t.vip_to_member) AS coins_gained
          FROM member_daily_transfers t
          JOIN members m ON m.id = t.member_id
          WHERE t.transfer_date = ? AND (t.browser_to_member + t.vip_to_member) > 0
            AND m.player_number IS NOT NULL
          ORDER BY coins_gained DESC, m.player_number ASC LIMIT 10
        `).bind(today).all<DailyRow>()

        const levels = await memberDb().prepare(`
          SELECT m.display_name, m.player_number, m.is_vip, p.total_ms, p.total_ms + p.vip_bonus_ms AS level_ms
          FROM member_playtime_totals p
          JOIN members m ON m.id = p.member_id
          WHERE p.total_ms > 0 AND m.player_number IS NOT NULL
          ORDER BY p.total_ms DESC, m.player_number ASC LIMIT 10
        `).all<{ display_name: string; player_number: number; is_vip: number; total_ms: number | string; level_ms: number | string }>()
        const payload: RankingPayload = {
          date: today,
          levels: levels.results.map((row, index) => ({
            rank: index + 1,
            displayName: row.display_name,
            playerNumber: row.player_number, isVip: row.is_vip === 1,
            playtimeMs: Number(row.total_ms), levelTimeMs: Number(row.level_ms),
          })),
          total: total.map((row:TotalRow & {rank:number}) => ({ rank: row.rank, displayName: row.display_name, playerNumber: row.player_number, isVip: row.is_vip === 1, coins: row.coin_balance })),
          daily: daily.results.map((row:DailyRow, index:number) => ({ rank: index + 1, displayName: row.display_name, playerNumber: row.player_number, isVip: row.is_vip === 1, coins: row.coins_gained })),
        }
        rankingCache = { expiresAt: Date.now() + CACHE_MS, payload }
        return Response.json(payload, { headers: { 'Cache-Control': force ? 'private, no-store' : 'public, max-age=30, s-maxage=60, stale-while-revalidate=300' } })
      },
    },
  },
})
