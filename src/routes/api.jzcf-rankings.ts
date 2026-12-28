import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, originalGameDb } from '#/lib/member-auth.server'
import { jzcfSeason, jzcfTopTen, recordJzcfResult } from '#/lib/jzcf-rankings.server'
import { rankingPlayerNumbers } from '#/lib/ranking-player-numbers.server'

const headers = { 'Cache-Control': 'no-store' }
export const Route = createFileRoute('/api/jzcf-rankings')({ server: { handlers: {
  GET: async ({ request }) => {
    if (new URL(request.url).searchParams.has('machine')) return Response.json({}, { headers })
    const rows = await jzcfTopTen(originalGameDb())
    const numbers = await rankingPlayerNumbers(rows.map(row => row.player_id))
    return Response.json({ rankings: rows.map(row => ({ name: row.nickname, net: Number(row.net), playerNumber: numbers.get(row.player_id) })) }, { headers })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    // Let older tabs retire their pending statistics without writing new rows.
    if (new URL(request.url).searchParams.has('machine')) return Response.json({}, { headers })
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ error: '请先登录' }, { status: 401, headers })
    const result = await request.json().catch(() => null)
    if (!result || typeof result !== 'object') return Response.json({ error: '结算记录无效' }, { status: 400, headers })
    if (result.expectedMember !== member.id) return Response.json({ error: '请使用本局账号' }, { status: 409, headers })
    if (result.season !== jzcfSeason) return Response.json({ ok: true, ranked: false }, { headers })
    try { await recordJzcfResult(originalGameDb(), member, result) }
    catch (error) { if (!(error instanceof RangeError)) throw error; return Response.json({ error: error.message }, { status: 400, headers }) }
    return Response.json({ ok: true }, { headers })
  },
} } })
