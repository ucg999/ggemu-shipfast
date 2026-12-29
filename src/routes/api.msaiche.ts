import { tryMsaicheWalletRpc } from '#/lib/msaiche-wallet-rpc.server'
import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, memberDb } from '#/lib/member-auth.server'
import { depositMsaicheCoins, returnMsaicheCoins } from '#/lib/msaiche-wallet.server'

const database = async () => import.meta.env.DEV
  ? (await import('#/lib/raiden-local.server')).localRaidenDb : memberDb()
export const Route = createFileRoute('/api/msaiche')({ server: { handlers: {
  GET: async ({ request }) => {
    const remote = await tryMsaicheWalletRpc(request, 'balance')
    if (remote) return remote
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ member: null }, { headers: { 'Cache-Control': 'no-store' } })
    const previewBalance = import.meta.env.DEV ? await (await database()).prepare('SELECT coin_balance FROM members WHERE id=?').bind(member.id).first<{ coin_balance: number }>() : null
    return Response.json({ member: { id: member.id, displayName: member.displayName, isVip: member.isVip, coinBalance: Number(previewBalance?.coin_balance ?? member.coinBalance) } }, { headers: { 'Cache-Control': 'no-store' } })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    const body = await request.json() as { action?: string; requestId?: string; expectedMember?: string; count?: number; tickets?: string[] }
    if (body.action !== 'deposit' && body.action !== 'cashout') return Response.json({ error: '操作无效' }, { status: 400 })
    const remote = await tryMsaicheWalletRpc(request, body.action, {
      p_member: body.expectedMember, p_request: body.requestId, p_count: body.count, p_tickets: body.tickets,
    })
    if (remote) return remote
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ error: '请先登录账号' }, { status: 401 })
    if (body.expectedMember !== member.id) return Response.json({ error: '账号已切换，请恢复原账号后重试' }, { status: 409 })
    try {
      const db = await database()
      const result = body.action === 'deposit'
        ? await depositMsaicheCoins(db, member, body.requestId!, body.count)
        : await returnMsaicheCoins(db, member, body.requestId!, body.tickets!, body.count!)
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : '结算失败，请重试' }, { status: 409 })
    }
  },
} } })
