import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, originalGameDb } from '#/lib/member-auth.server'
import { tenkaibbLeaders, recordTenkaibbCashout } from '#/lib/tenkaibb-rankings.server'

const headers = { 'Cache-Control': 'no-store' }
export const Route = createFileRoute('/api/mjelctrb-rankings')({ server: { handlers: {
  GET: async () => {
    const rows = await tenkaibbLeaders(originalGameDb(), 10, 'mjelctrb-single-cashout')
    return Response.json({ rankings: rows.map(row => ({ name: row.name, value: row.value })) }, { headers })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ error: '请先登录' }, { status: 401, headers })
    const result = await request.json().catch(() => null)
    if (!result || typeof result !== 'object') return Response.json({ error: '结算记录无效' }, { status: 400, headers })
    if (result.expectedMember !== member.id) return Response.json({ error: '请使用本局账号' }, { status: 409, headers })
    try { await recordTenkaibbCashout(originalGameDb(), member, result, 'mjelctrb-single-cashout') }
    catch (error) { if (!(error instanceof RangeError)) throw error; return Response.json({ error: error.message }, { status: 400, headers }) }
    return Response.json({ ok: true }, { headers })
  },
} } })
