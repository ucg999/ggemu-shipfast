import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb, jsonError } from '#/lib/member-auth.server'
import { settleLocalCoins, type LocalCoinSettlement } from '#/lib/local-coin-settlement.server'
export const Route = createFileRoute('/api/local-coin-settlement')({ server: { handlers: {
  POST: async ({ request }) => {
    try {
      assertSameOrigin(request)
      const member = await getMemberFromRequest(request)
      if (!member) return jsonError('请登录本局原会员账号后结算', 401)
      const body = await request.json() as LocalCoinSettlement
      const db = import.meta.env.DEV ? (await import('#/lib/raiden-local.server')).localRaidenDb : memberDb()
      return Response.json(await settleLocalCoins(db, member.id, body), { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
      if (error instanceof Response) return error
      return jsonError(error instanceof Error ? error.message : '结算未完成，本地记录已保留', 409)
    }
  },
} } })
