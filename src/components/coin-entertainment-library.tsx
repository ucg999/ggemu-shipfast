import { useEffect, useState } from 'react'
import type { Locale } from '#/lib/ggemu'
import { COIN_ENTERTAINMENT_GAMES, getCoinEntertainmentHref, getCoinEntertainmentTitle } from '#/lib/coin-entertainment-games'
import { SiteLayout } from './site-layout'
import { recordCoinGameClick } from './coin-game-visits'
import { hourlyData } from '#/lib/hourly-data-client'
import { CoinTodayRankingRail, CoinTotalRankingDialog, useCoinTimeRankings } from './coin-playtime-rankings'

export function CoinEntertainmentLibrary({ locale }: { locale: Locale }) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [sort, setSort] = useState<'popular' | 'latest'>('popular')
  const [rankingOpen, setRankingOpen] = useState(false)
  const rankings = useCoinTimeRankings(rankingOpen)
  useEffect(() => {
    let alive = true
    const refresh = async () => {
      const rows = await Promise.all(COIN_ENTERTAINMENT_GAMES.map(async game => {
        try {
          const response = await fetch(`/api/raiden?game=${game.id}&visits=1`, { cache: 'no-store' })
          if (!response.ok) return null
          const data = await response.json()
          return Number.isSafeInteger(data.visits) ? [game.id, Math.max(data.visits, hourlyData()?.confirmed('arcade', game.id) ?? 0) + (hourlyData()?.pending('arcade', game.id) ?? 0)] as const : null
        } catch { return null }
      }))
      if (alive) setCounts(previous => ({ ...previous, ...Object.fromEntries(rows.filter(row => row !== null)) }))
    }
    void refresh()
    const timer = window.setInterval(refresh, 3_600_000)
    return () => { alive = false; clearInterval(timer) }
  }, [])
  const games = [...COIN_ENTERTAINMENT_GAMES]
  if (sort === 'popular') games.sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0))
  return <SiteLayout locale={locale}>
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="mb-5 text-2xl font-black sm:text-4xl">{getCoinEntertainmentTitle(locale)}</h1>
      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="游戏排序">
        {([['popular', '最受欢迎'], ['latest', '最新游戏']] as const).map(([value, label]) => <button
          key={value} type="button" aria-pressed={sort === value} onClick={() => setSort(value)}
          className={`rounded-full border px-4 py-2 text-sm transition-colors ${sort === value ? 'border-base-content bg-base-content text-base-100 font-semibold' : 'border-base-content/20 bg-base-200 text-base-content hover:bg-base-300'}`}
        >{label}</button>)}
        <button type="button" onClick={() => setRankingOpen(true)} aria-haspopup="dialog" className="rounded-full border border-amber-500/35 bg-amber-400/15 px-4 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-400/25">排行榜</button>
      </div>
      <div className="relative">
      <CoinTodayRankingRail {...rankings} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {games.map(game => {
          const cover = `/coin-game-posters/${game.poster}.webp`
          return <article key={game.id} className="relative overflow-hidden rounded-xl border border-base-content/15 bg-base-200 shadow-md">
            <a onClick={() => recordCoinGameClick(game.id)} onAuxClick={event => { if (event.button === 1) recordCoinGameClick(game.id) }} href={getCoinEntertainmentHref(game.id, locale)} aria-label={game.name} className="group block">
              <img src={cover} alt={game.name} className="aspect-[3/4] w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]" loading="lazy" />
              <div className="flex min-w-0 items-center gap-2 px-2.5 py-2.5 sm:px-3">
                <h2 className="min-w-0 flex-1 truncate text-xs font-medium sm:text-sm" title={game.name}>{game.name}</h2>
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-rose-600" title="每点击一次游戏卡片，爱心加1" aria-label={`${game.name}点击次数：${counts[game.id] ?? '读取中'}`}><span aria-hidden="true">♥</span>{counts[game.id]?.toLocaleString() ?? '—'}</span>
              </div>
            </a>
          </article>
        })}
      </div>
      </div>
    </section>
    <CoinTotalRankingDialog {...rankings} open={rankingOpen} onClose={() => setRankingOpen(false)} />
  </SiteLayout>
}
