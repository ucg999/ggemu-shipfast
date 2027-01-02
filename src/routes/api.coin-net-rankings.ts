import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberFromRequest, originalGameDb } from '#/lib/member-auth.server'
import { jzcfTopTen, recordJzcfResult } from '#/lib/jzcf-rankings.server'
import { rankingPlayerNumbers } from '#/lib/ranking-player-numbers.server'

import { extraCashoutGame, recordTenkaibbCashout, tenkaibbLeaders } from '#/lib/tenkaibb-rankings.server'
import { isNetBoard } from '#/lib/coin-card-rankings'
import { coinBoardDb } from '#/lib/coin-board-db.server'

const headers = { 'Cache-Control': 'no-store' }
export const Route = createFileRoute('/api/coin-net-rankings')({ server: { handlers: {
  GET: async ({ request }) => {
    const game = new URL(request.url).searchParams.get('game') || ''
    if (!isNetBoard(game)) return Response.json({ error: '游戏无效' }, { status: 400, headers })
    const single = extraCashoutGame(game)
    const rows = single ? (await tenkaibbLeaders(originalGameDb(),10,single)).map(r => ({player_id:r.memberId,nickname:r.name,net:r.value})) : await jzcfTopTen(await coinBoardDb(game), game + '-net-v1')
    const numbers = await rankingPlayerNumbers(rows.map(row => row.player_id)).catch(error=>{
      if(import.meta.env.DEV && import.meta.env.MODE==='local-preview' && (game==='coin-dcity'||game==='coin-ylwq'))return new Map<string,number>()
      throw error
    })
    return Response.json({ rankings: rows.map(row => ({ name: row.nickname, net: Number(row.net), playerNumber: numbers.get(row.player_id) })) }, { headers })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    const member = await getMemberFromRequest(request)
    if (!member) return Response.json({ error: '请先登录' }, { status: 401, headers })
    const result = await request.json().catch(() => null)
    if (!result || typeof result !== 'object') return Response.json({ error: '结算记录无效' }, { status: 400, headers })
    if (result.expectedMember !== member.id) return Response.json({ error: '请使用本局账号' }, { status: 409, headers })
    if (!isNetBoard(result.game)) return Response.json({ error: '游戏无效' }, { status: 400, headers })
    try { const single = extraCashoutGame(result.game)
      if (single) { if (result.returned !== 0) await recordTenkaibbCashout(originalGameDb(),member,{sessionId:result.sessionId,amount:result.returned},single) }
      else await recordJzcfResult(await coinBoardDb(result.game), member, result, result.game + '-net-v1' + (result.settledProfit === true && ['coin-wlcc','coin-tarzanc'].includes(result.game) ? '-profit' : '')) }
    catch (error) { if (!(error instanceof RangeError)) throw error; return Response.json({ error: error.message }, { status: 400, headers }) }
    return Response.json({ ok: true }, { headers })
  },
} } })
