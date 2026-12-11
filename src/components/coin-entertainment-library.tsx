import { useEffect, useState } from 'react'
import type { Locale } from '#/lib/ggemu'
import { COIN_ENTERTAINMENT_GAMES, getCoinEntertainmentHref, getCoinEntertainmentTitle } from '#/lib/coin-entertainment-games'
import { SiteLayout } from './site-layout'
import { recordCoinGameClick } from './coin-game-visits'
import { hourlyData } from '#/lib/hourly-data-client'
import { CoinTodayRankingRail, CoinTotalRankingDialog, useCoinTimeRankings } from './coin-playtime-rankings'
import { cardBoards, hasCardBoard, type CardRankings } from '#/lib/coin-card-rankings'
import { PlayerAvatar } from './player-avatar'
import { PspLikeButton } from './psp-like-button'

export function CoinEntertainmentLibrary({ locale }: { locale: Locale }) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [sort, setSort] = useState<'popular' | 'latest'>('popular')
  const [rankingOpen, setRankingOpen] = useState(false)
  const rankings = useCoinTimeRankings(rankingOpen)
  const [cardRanks, setCardRanks] = useState<CardRankings | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const response = await fetch('/api/coin-card-rankings', { signal: controller.signal })
        if (!response.ok) throw Error()
        const data: CardRankings = await response.json()
        if (!controller.signal.aborted) setCardRanks(previous => {
          const next = { ...previous }
          for (const [id, rows] of Object.entries(data)) {
            if (hasCardBoard(id) && (Array.isArray(rows) || !next[id])) next[id] = rows
          }
          return next
        })
      } catch { if (!controller.signal.aborted) setCardRanks(previous => previous ?? {}) }
    }
    void refresh()
    const timer = window.setInterval(refresh, 600_000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [])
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
      <div className="grid grid-cols-2 items-start gap-4 md:grid-cols-3 lg:grid-cols-4">
        {games.map(game => {
          const cover = `/coin-game-posters/${game.poster}.webp`
          const board = hasCardBoard(game.id) ? cardBoards[game.id] : undefined
          const rows = hasCardBoard(game.id) ? cardRanks?.[game.id] : undefined
          return <article key={game.id} className="relative overflow-hidden rounded-xl border border-base-content/15 bg-base-200 shadow-md">
            <a onClick={() => recordCoinGameClick(game.id)} onAuxClick={event => { if (event.button === 1) recordCoinGameClick(game.id) }} href={getCoinEntertainmentHref(game.id, locale)} aria-label={game.name} className="group block">
              <img src={cover} alt={game.name} className="aspect-[3/4] w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]" loading="lazy" />
            </a>
              <div className={'flex min-w-0 items-center gap-2 px-2.5 py-2.5 sm:px-3' + (game.id === 'coin-xydn' ? ' psp-library-info' : '')}>
                <a href={getCoinEntertainmentHref(game.id, locale)} onClick={() => recordCoinGameClick(game.id)} onAuxClick={event => { if (event.button === 1) recordCoinGameClick(game.id) }} className="flex min-w-0 flex-1 items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate text-xs font-medium sm:text-sm" title={game.name}>{game.name}</h2>
                {game.id !== 'coin-xydn' && <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-rose-600" title="每点击一次游戏卡片，爱心加1" aria-label={`${game.name}点击次数：${counts[game.id] ?? '读取中'}`}><span aria-hidden="true">♥</span>{counts[game.id]?.toLocaleString() ?? '—'}</span>}
                </a>
                {game.id === 'coin-xydn' && <PspLikeButton className="psp-library-like" gameId={game.id} locale={locale} />}
              </div>
            {board && <section className="border-t border-base-content/10 bg-base-100" aria-label={game.name + board.title + '前三名'}>
              {rows?.length ? <ol>
                {rows.map((row, index) => <li key={index} className={'flex items-center gap-1 px-2 py-1 text-[11px] sm:gap-2 sm:px-3 sm:text-sm' + (index === 0 ? ' bg-amber-400/10' : '')}>
                  <span aria-label={`第${index + 1}名`} className={'w-4 shrink-0 text-center text-sm font-bold ' + ['text-amber-600', 'text-slate-500', 'text-orange-700'][index]}>{index + 1}</span>
                  <PlayerAvatar playerNumber={row.playerNumber} size="1.35rem" />
                  <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
                  <strong className="shrink-0 tabular-nums">{row.value.toLocaleString(locale)}<small className="ml-0.5 font-normal">{board.unit}</small></strong>
                </li>)}
              </ol> : <p className="px-2 py-2 text-[11px] text-base-content/60 sm:px-3">{cardRanks === null ? '读取中…' : rows ? '暂无成绩' : '暂时无法读取'}</p>}
            </section>}
          </article>
        })}
      </div>
      </div>
    </section>
    <CoinTotalRankingDialog {...rankings} open={rankingOpen} onClose={() => setRankingOpen(false)} />
  </SiteLayout>
}
