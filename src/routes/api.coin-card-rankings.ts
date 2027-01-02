import { createFileRoute } from '@tanstack/react-router'
import { kitchenTop, kitchenWeek } from '#/lib/kitchen-rankings.server'
import { mahjongHallIds, fruitArcadeIds, cardBoards, isNetBoard, type CardBoardId } from '#/lib/coin-card-rankings'
import { readCommunityLeaders } from '#/lib/community-rankings.server'
import { extraCashoutGame, tenkaibbLeaders } from '#/lib/tenkaibb-rankings.server'
import { arcadeGainLeaders, jzcfSeason, jzcfTopTen } from '#/lib/jzcf-rankings.server'
import { originalGameDb } from '#/lib/member-auth.server'
import { pokeStores } from '#/lib/poke-arena.server'
import { readPokeMetricLeaders } from '#/lib/poke-arena-store'
import { readPokerNetLeaders } from '#/lib/poker-coin-store'
import { withPokerStore } from '#/lib/poker-coin.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
import { rankingPlayerNumbers } from '#/lib/ranking-player-numbers.server'
import { coinBoardDb } from '#/lib/coin-board-db.server'

async function leaders(id: CardBoardId): Promise<{ memberId: string; name: string; value: number }[]> {
  if (id === 'coin-kitchen') return kitchenTop(originalGameDb(),3,kitchenWeek())
  if (id === 'mahjong-hall') return arcadeGainLeaders(originalGameDb(), mahjongHallIds, 'mahjong')
  if (id === 'fruit-arcade') return arcadeGainLeaders(originalGameDb(), fruitArcadeIds)
  if (id === 'coin-poke-arena') {
    const rows = await readPokeMetricLeaders((await pokeStores()).game, 'pokemon_count', 3)
    return rows.map(row => ({memberId:row.member_id, name:row.nickname, value:Number(row.value)}))
  }
  const single = extraCashoutGame(id)
  if (single) return tenkaibbLeaders(originalGameDb(),3,single)
  if (id === 'coin-mjelctrb') return tenkaibbLeaders(originalGameDb(), 3, 'mjelctrb-single-cashout')
  if (id === 'coin-tenkaibb') return tenkaibbLeaders(originalGameDb(), 3)
  if (id === 'coin-jzcf' || isNetBoard(id)) {
    const rows = await jzcfTopTen(await coinBoardDb(id), isNetBoard(id) ? id + '-net-v1' : jzcfSeason)
    return rows.slice(0, 3).map(r => ({memberId:r.player_id, name:r.nickname, value:Number(r.net)}))
  }
  if (id === 'coin-poker-king') {
    const rows = await withPokerStore(db => readPokerNetLeaders(db, 3))
    return rows.map(r => ({memberId:r.member_id, name:r.display_name, value:Number(r.net_coins)}))
  }
  const arena = id === 'coin-red-blue-arena'
  const {results} = await readCommunityLeaders(originalGameDb(), arena ? 'red-blue-arena' : 'ghost-hunter', arena ? 'duel' : 'all', 3)
  return results.map(r => ({memberId:r.player_id, name:r.display_name, value:Number(r.score)}))
}

export const Route = createFileRoute('/api/coin-card-rankings')({ server: { handlers: {
  GET: async () => {
    const entries = await Promise.all((Object.keys(cardBoards) as CardBoardId[]).map(async id => {
      try {
        const rows = await cachedPublicRanking('coin-card-top3:' + (id === 'coin-kitchen' ? id + kitchenWeek() : id === 'coin-jzcf' ? jzcfSeason : extraCashoutGame(id) ?? id), 600, async () => {
          const list = await leaders(id)
          const numbers = await rankingPlayerNumbers(list.map(r => r.memberId)).catch(() => new Map<string, number>())
          return list.map(({memberId, name, value}) => ({name, value, playerNumber:numbers.get(memberId)}))
        },import.meta.env.DEV && import.meta.env.MODE==='local-preview' && (id==='coin-dcity'||id==='coin-ylwq'))
        return [id, rows] as const
      } catch { return [id, null] as const }
    }))
    return Response.json(Object.fromEntries(entries), {headers:{'Cache-Control': entries.some(([, rows]) => rows === null) ? 'no-store' : 'public, max-age=60'}})
  },
} } })
