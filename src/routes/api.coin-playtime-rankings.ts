import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberIdentityFromRequest, memberDb } from '#/lib/member-auth.server'
import { readCachedCoinPlaytimeRankings } from '#/lib/coin-playtime-cache.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
import { latestCoinSettlementDay, settleCoinPlaytimeDays } from '#/lib/coin-playtime-rewards.server'
import { CoinPlaytimeError, readCoinPlaytimeRankings, recordCoinGamePlaytime } from '#/lib/coin-playtime-rankings.server'

async function playtimeDb() {
  if (import.meta.env.DEV && process.env.LOCAL_VIP_PREVIEW !== '1') {
    return (await import('#/lib/coin-playtime-local.server')).localCoinPlaytimeDb
  }
  return memberDb()
}

export const Route = createFileRoute('/api/coin-playtime-rankings')({
  server: { handlers: {
    GET: async ({ request }) => {
      try {
        const payload = await readCachedCoinPlaytimeRankings(request,
          async () => {
            const db = await playtimeDb()
            const environment = import.meta.env.DEV ? 'local' : 'production'
            if(process.env.VPS_READ_ONLY!=='1')await cachedPublicRanking(`coin-game-time-awards-v1:${environment}:${latestCoinSettlementDay()}`, 3600,
              () => settleCoinPlaytimeDays(db))
            return readCoinPlaytimeRankings(db)
          }, import.meta.env.DEV ? 'local' : 'production')
        return Response.json(payload, { headers: { 'Cache-Control': 'no-store' } })
      } catch (error) {
        console.error('Coin game playtime rankings unavailable', error)
        return Response.json({ error: '游戏时间榜暂时无法读取，请稍后重试' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
      }
    },
    POST: async ({ request }) => {
      try {
        assertSameOrigin(request)
        const member = await getMemberIdentityFromRequest(request)
        if (!member) return Response.json({ error: '请登录会员账号' }, { status: 401 })
        const raw = await request.text()
        if (raw.length > 12_000) return Response.json({ error: '游戏时长数据过长' }, { status: 413 })
        let body
        try { body = JSON.parse(raw) }
        catch { return Response.json({ error: '游戏时长数据无效' }, { status: 400 }) }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: '游戏时长数据无效' }, { status: 400 })
        const result = await recordCoinGamePlaytime(await playtimeDb(), member.id, body)
        return Response.json({ accepted: true, ...result, serverNow: Date.now() }, { headers: { 'Cache-Control': 'private, no-store' } })
      } catch (error) {
        if (error instanceof Response) return error
        if (error instanceof CoinPlaytimeError) return Response.json({ error: error.message }, { status: error.status })
        console.error('Coin game playtime submission failed', error)
        return Response.json({ error: '游戏时长暂未同步，请稍后重试' }, { status: 503 })
      }
    },
  } },
})
