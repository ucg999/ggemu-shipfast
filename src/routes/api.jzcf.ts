import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb } from '#/lib/member-auth.server'
import { depositJzcfCoins, returnJzcfCoins } from '#/lib/jzcf-wallet.server'
import type { DatabaseLike } from '#/lib/postgres-d1.server'

const headers = { 'Cache-Control': 'private, no-store' }
async function database(member: { id: string; displayName: string }): Promise<DatabaseLike> {
  if (!import.meta.env.DEV) return memberDb()
  const { localRaidenDb } = await import('#/lib/raiden-local.server')
  // Authentication remains the shared member login; preview coins never copy or change the live balance.
  await localRaidenDb.transaction!(tx => tx.prepare('INSERT OR IGNORE INTO members(id,display_name,coin_balance) VALUES(?,?,1000)').bind(member.id, member.displayName).run())
  return localRaidenDb
}

export const Route = createFileRoute('/api/jzcf')({ server: { handlers: {
  GET: async ({ request }) => {
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ member: null }, { headers })
    const preview = import.meta.env.DEV ? await (await database(member)).transaction!(tx => tx.prepare('SELECT coin_balance FROM members WHERE id=?').bind(member.id).first<{ coin_balance: number }>()) : null
    return Response.json({ member: { id: member.id, displayName: member.displayName, isVip: member.isVip, coinBalance: Number(preview?.coin_balance ?? member.coinBalance) } }, { headers })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    let body: { action?: string; requestId?: string; expectedMember?: string; count?: number; tickets?: string[] }
    try { body = await request.json() } catch { return Response.json({ error: '请求数据无效' }, { status: 400, headers }) }
    if (!body || (body.action !== 'deposit' && body.action !== 'cashout')) return Response.json({ error: '操作无效' }, { status: 400, headers })
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ error: '请先登录账号' }, { status: 401, headers })
    if (body.expectedMember !== member.id) return Response.json({ error: '账号已切换，请恢复原账号后重试' }, { status: 409, headers })
    try {
      const db = await database(member)
      const result = body.action === 'deposit'
        ? await depositJzcfCoins(db, member, body.requestId!, body.count!)
        : await returnJzcfCoins(db, member, body.requestId!, body.tickets!, body.count!)
      return Response.json(result, { headers })
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : '结算失败，请重试' }, { status: 409, headers })
    }
  },
} } })
