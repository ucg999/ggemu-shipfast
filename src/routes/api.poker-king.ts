import { rankingPlayerNumbers } from '#/lib/ranking-player-numbers.server'
import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, getMemberIdentityFromRequest, jsonError } from '#/lib/member-auth.server'
import { pokerLocalPreview, withPokerStore } from '#/lib/poker-coin.server'
import { recordLocalPokerResult, claimPokerWeeklyReward, executePokerCoin, executePokerFunding, readPokerRankings, readPokerWeeklyAwards, settlePokerWeeklyRewards, type PokerFundingAction, type PokerFundingResponse, type PokerCoinResponse } from '#/lib/poker-coin-store'
import { pokerCoinView, type PokerCoinAction, type PokerCoinState } from '#/lib/poker-coin-game'

const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000
export const Route = createFileRoute('/api/poker-king')({ server: { handlers: {
  GET: async ({ request }) => {
    try {
      const params = new URL(request.url).searchParams
      const rankingsOnly = params.get('rankings') === '1'
      const rewardsOnly = params.get('rewardsOnly') === '1'
      const member = rankingsOnly ? null : await getMemberFromRequest(request)
      const result = await withPokerStore(async db => {
        if (rewardsOnly) {
          if (!member) return { pendingRewards: [] }
          await settlePokerWeeklyRewards(db)
          return { pendingRewards: await readPokerWeeklyAwards(db, member.id) }
        }
        if (rankingsOnly) { await settlePokerWeeklyRewards(db); return { rankings: await readPokerRankings(db, rankingPlayerNumbers) } }
        if (!member) return { state: null, balance: 0, accountBalance: null }
        const account = (await db.query('SELECT coin_balance FROM members WHERE id = $1', [member.id])).rows[0]
        const row = (await db.query('SELECT state_json,credit_coins,credit_enabled FROM poker_king_sessions WHERE member_id = $1', [member.id])).rows[0]
        const state = row?.credit_enabled ? JSON.parse(row.state_json) as PokerCoinState | null : null
        return { state: state ? pokerCoinView(state) : null, balance: Number(row?.credit_coins ?? 0), accountBalance: account ? Number(account.coin_balance) : null }
      })
      return Response.json({ ...result, preview: pokerLocalPreview() }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch { return jsonError('扑克王暂时无法连接，请稍后重试', 503) }
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    try {
      const started = performance.now()
      return await withPokerStore(async db => {
        const authStarted = performance.now()
        const member = await getMemberIdentityFromRequest(request, db)
        const authMs = performance.now() - authStarted
        if (!member) return jsonError('请先登录会员账号，用游戏币游玩并参与排行榜', 401)
        if (member.needsNickname) return jsonError('请先设置玩家昵称', 428)
        const body = await request.json() as { result?: unknown; action?: string; periodKey?: string; expectedMember?: string; operationId: string; roundId: string | null; input: PokerCoinAction | PokerFundingAction; visitId?: string }
        if(body.expectedMember!==undefined&&body.expectedMember!==member.id)return jsonError('账号已切换，请登录原账号后结算',409)
        if (body.action === 'local-result') {
          if (body.expectedMember!==member.id || !validId(body.visitId)) return jsonError('成绩标记无效')
          const recorded=await recordLocalPokerResult(db,member.id,body.visitId,body.result)
          return recorded ? Response.json({recorded}) : jsonError('成绩数据无效')
        }
        if (body.action === 'claim-weekly-reward') {
          if (body.expectedMember !== member.id) return jsonError('账号已切换，请重新登录后领取', 409)
          if (!/^\d{4}-\d{2}-\d{2}$/.test(body.periodKey ?? '')) return jsonError('奖励周次无效')
          return Response.json({ coins: await claimPokerWeeklyReward(db, member.id, body.periodKey!) }, { headers: { 'Cache-Control': 'private, no-store' } })
        }
        if(body.visitId!==undefined&&!validId(body.visitId))return jsonError('游玩标记无效')
        if (!validId(body.operationId) || (body.roundId !== null && !validId(body.roundId)) || !body.input || !['deal','draw','lucky','guess','deposit','cashout','load','exit','offline-open','checkpoint'].includes(body.input.action)) return jsonError('游戏操作无效')
        const input = body.input
        const gameStarted = performance.now()
        const result: PokerFundingResponse | PokerCoinResponse = await (input.action === 'deposit' || input.action === 'cashout' || input.action === 'load' || input.action === 'exit' || input.action === 'offline-open' || input.action === 'checkpoint'
          ? executePokerFunding(db, member.id, body.operationId, input, body.visitId)
          : executePokerCoin(db, member.id, body.operationId, body.roundId, input, random, body.visitId))
        return Response.json({ ...result, preview: pokerLocalPreview() }, { headers: {
          'Cache-Control': 'private, no-store',
          'Server-Timing': `auth;dur=${authMs.toFixed(1)}, game;dur=${(performance.now()-gameStarted).toFixed(1)}, total;dur=${(performance.now()-started).toFixed(1)}`,
        } })
      })
    } catch (cause) { return jsonError(cause instanceof Error ? cause.message : '游戏币结算失败，请稍后重试', 400) }
  },
} } })
