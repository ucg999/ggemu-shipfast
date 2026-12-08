import { createFileRoute } from '@tanstack/react-router'

import { assertSameOrigin, getMemberFromRequest, jsonError, leaderboardDb, memberDb, toMemberView } from '#/lib/member-auth.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'

const RANKING_CACHE_MS = 60_000
type RankingRows = {
  popularRows: { results: { cartridge_id: string; collection_count: number }[] }
  collectorRows: { results: { member_id: string; collection_count: number }[] }
}
let rankingCache: { expiresAt: number; value: RankingRows } | undefined
let rankingPending: Promise<RankingRows> | undefined

const CARTRIDGE_IDS = new Set([
  'lode-runner', 'tennis', 'pinball', 'duck-hunt', 'fengshenbang',
  'donkey-kong', 'donkey-kong-jr', 'popeye', 'gomoku-narabe', 'mahjong', 'mario-bros',
  'popeye-english', 'baseball', 'donkey-kong-jr-math', 'urban-champion', 'happy-cat', 'karateka-street-fighter',
  'baoxiao-sanguo', 'prison-break-nine-characters', 'contra-underwater-eight-levels', 'green-beret-captain-america',
  'balloon-fight', 'ice-climber', 'galaga', 'soccer', 'championship-lode-runner', 'kung-fu', 'wrecking-crew',
  'dragon-ball-shenlong-no-nazo',
  'sangokushi-ii-haou-no-tairiku',
])

export const Route = createFileRoute('/api/fc-cartridges')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const member = await getMemberFromRequest(request)
        const ownerId = member?.id ?? guestOwnerId(new URL(request.url).searchParams.get('guestId'))
        const db = leaderboardDb()
        const [rows, rankings] = await Promise.all([
          ownerId
            ? db.prepare(`SELECT cartridge_id FROM member_fc_cartridges WHERE member_id = ? ORDER BY cartridge_id ASC`).bind(ownerId).all<{ cartridge_id: string }>()
            : Promise.resolve({ results: [] as { cartridge_id: string }[] }),
          cachedPublicRanking('fc-cartridge-use-rankings-v2', 60, () => getRankingRows(db)),
        ])
        const { popularRows, collectorRows } = rankings
        const collectorIds = collectorRows.results.map(row => row.member_id)
        let profiles: { id: string; display_name: string; player_number: number }[] = []
        if (collectorIds.length) {
          const placeholders = collectorIds.map(() => '?').join(', ')
          try {
            const result = await memberDb().prepare(`SELECT id, display_name, player_number FROM members WHERE id IN (${placeholders})`).bind(...collectorIds).all<{ id: string; display_name: string; player_number: number }>()
            profiles = result.results
          } catch (error) {
            console.warn('Unable to load FC collector profiles', error instanceof Error ? error.message : error)
          }
        }
        const profileById = new Map(profiles.map(profile => [profile.id, profile]))
        return Response.json({
          authenticated: Boolean(member),
          memberId: member?.id ?? null,
          owned: rows.results.map(row => row.cartridge_id).filter(id => CARTRIDGE_IDS.has(id)),
          collectionCounts: Object.fromEntries(popularRows.results.filter(row => CARTRIDGE_IDS.has(row.cartridge_id)).map(row => [row.cartridge_id, Number(row.collection_count) || 0])),
        }, { headers: { 'Cache-Control': 'private, no-store' } })
      },
      POST: async ({ request }) => {
        assertSameOrigin(request)
        const member = await getMemberFromRequest(request)
      if (!member) return jsonError('请先登录会员账号后收藏卡带', 401)
        const body = await request.json() as { cartridgeId?: unknown; guestId?: unknown }
        const ownerId = member?.id ?? guestOwnerId(body.guestId)
        if (!ownerId) return jsonError('无法登记，请启用浏览器本地存储', 400)
        const cartridgeId = typeof body.cartridgeId === 'string' && CARTRIDGE_IDS.has(body.cartridgeId) ? body.cartridgeId : ''
        if (!cartridgeId) return jsonError('卡带信息无效')
        const db = leaderboardDb()
        const owned = await db.prepare('SELECT 1 AS found FROM member_fc_cartridges WHERE member_id = ? AND cartridge_id = ?').bind(ownerId, cartridgeId).first<{ found: number }>()
        if (!owned) await db.prepare('INSERT OR IGNORE INTO member_fc_cartridges (member_id, cartridge_id) VALUES (?, ?)').bind(ownerId, cartridgeId).run()
        if (owned) await db.prepare(`INSERT OR IGNORE INTO game_library_collection_events (event_key, owner_key, platform, game_id)
          SELECT ?, ?, 'fc', ? WHERE NOT EXISTS (SELECT 1 FROM game_library_collection_events WHERE owner_key = ? AND platform = 'fc' AND game_id = ?)`)
          .bind(`legacy:fc:${ownerId}:${cartridgeId}`, ownerId, cartridgeId, ownerId, cartridgeId).run()
        await db.prepare('INSERT INTO game_library_collection_events (event_key, owner_key, platform, game_id) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), ownerId, 'fc', cartridgeId).run()
        rankingCache = undefined
        const rows = await db.prepare(`
          SELECT cartridge_id FROM member_fc_cartridges
          WHERE member_id = ? ORDER BY cartridge_id ASC
        `).bind(ownerId).all<{ cartridge_id: string }>()
        const updatedMember = member ? await memberDb().prepare('SELECT id, username, display_name, coin_balance, player_number FROM members WHERE id = ?').bind(member.id).first<{ id: string; username: string; display_name: string; coin_balance: number; player_number: number }>() : null
        return Response.json({ authenticated: Boolean(member), memberId: member?.id ?? null, owned: rows.results.map(row => row.cartridge_id).filter(id => CARTRIDGE_IDS.has(id)), member: updatedMember ? toMemberView(updatedMember) : undefined }, { headers: { 'Cache-Control': 'private, no-store' } })
      },
    },
  },
})

function guestOwnerId(value: unknown) {
  const id = typeof value === 'string' ? value.trim() : ''
  return /^[a-z0-9-]{16,80}$/i.test(id) ? `guest:${id}` : ''
}

async function getRankingRows(db: ReturnType<typeof leaderboardDb>): Promise<RankingRows> {
  if (rankingCache && rankingCache.expiresAt > Date.now()) return rankingCache.value
  if (!rankingPending) {
    rankingPending = Promise.all([
      db.prepare(`SELECT cartridge_id, SUM(total) AS collection_count FROM (SELECT game_id AS cartridge_id, COUNT(*) AS total FROM game_library_collection_events WHERE platform = 'fc' GROUP BY game_id UNION ALL SELECT c.cartridge_id, COUNT(*) AS total FROM member_fc_cartridges c WHERE NOT EXISTS (SELECT 1 FROM game_library_collection_events e WHERE e.platform = 'fc' AND e.game_id = c.cartridge_id AND e.owner_key = c.member_id) GROUP BY c.cartridge_id) GROUP BY cartridge_id ORDER BY collection_count DESC, cartridge_id ASC`).all<{ cartridge_id: string; collection_count: number }>(),
      Promise.resolve({ results: [] as { member_id: string; collection_count: number }[] }),
    ]).then(([popularRows, collectorRows]) => {
      const value = { popularRows, collectorRows }
      rankingCache = { expiresAt: Date.now() + RANKING_CACHE_MS, value }
      return value
    }).finally(() => { rankingPending = undefined })
  }
  return rankingPending
}
