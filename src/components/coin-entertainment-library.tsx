import { gameCardLinkEvents } from './game-card-entry'
import { useEffect, useState } from 'react'
import type { Locale } from '#/lib/ggemu'
import { COIN_ENTERTAINMENT_GAMES, getCoinEntertainmentHref, getCoinEntertainmentTitle } from '#/lib/coin-entertainment-games'
import { SiteLayout } from './site-layout'
import { RaidenVisitCount } from './raiden-visit-count'
import { hourlyData } from '#/lib/hourly-data-client'
import { CoinTodayRankingRail, CoinTotalRankingDialog, useCoinTimeRankings } from './coin-playtime-rankings'
import { mahjongHallIds, fruitArcadeIds, cardBoards, hasCardBoard, type CardRankings } from '#/lib/coin-card-rankings'
import { PlayerAvatar, PlayerName } from './player-avatar'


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
    const confirmed: Record<string, number> = {}
    const update = () => {
      if (!alive) return
      setCounts(Object.fromEntries(COIN_ENTERTAINMENT_GAMES.map(game => [
        game.id,
        Math.max(confirmed[game.id] ?? 0, hourlyData()?.confirmed('arcade', game.id) ?? 0) + (hourlyData()?.pending('arcade', game.id) ?? 0),
      ])))
    }
    const refresh = async (manual = false) => {
      const rows = await Promise.all(COIN_ENTERTAINMENT_GAMES.map(async game => {
        try {
          const response = await fetch(`/api/raiden?game=${game.id}&visits=1${manual ? "&refresh=1" : ""}`, { cache: 'no-store' })
          if (!response.ok) return null
          const data = await response.json()
          if (Number.isSafeInteger(data.visits)) confirmed[game.id] = data.visits
          return Number.isSafeInteger(data.visits) ? [game.id, Math.max(data.visits, hourlyData()?.confirmed('arcade', game.id) ?? 0) + (hourlyData()?.pending('arcade', game.id) ?? 0)] as const : null
        } catch { return null }
      }))
      if (alive) setCounts(previous => ({ ...previous, ...Object.fromEntries(rows.filter(row => row !== null)) }))
    }
    void refresh()
    const manualRefresh = () => void refresh(true)
    window.addEventListener('ucg-hourly-data-refresh', manualRefresh)
    window.addEventListener('ucg-heart-queued', update)
    window.addEventListener('ucg-hearts-synced', update)
    const timer = window.setInterval(refresh, 3_600_000)
    return () => { alive = false; clearInterval(timer); window.removeEventListener('ucg-hourly-data-refresh', manualRefresh); window.removeEventListener('ucg-heart-queued', update); window.removeEventListener('ucg-hearts-synced', update) }
  }, [])
  const [hash, setHash] = useState('')
  useEffect(() => {
    const sync = () => setHash(window.location.hash.slice(1))
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  const arcadeTitle = locale === 'zh-TW' ? '娛樂電玩城' : locale === 'en' ? 'Fruit Arcade' : locale === 'ja' ? 'ゲームセンター' : '娱乐电玩城'
  const hallTitle = locale === 'zh-TW' ? '經典麻將館' : locale === 'en' ? 'Classic Mahjong Hall' : locale === 'ja' ? 'クラシック麻雀館' : '经典麻将馆'
  const collections: { id:string; name:string; poster:string; ids:readonly string[] }[] = [
    {id:'mahjong-hall',name:hallTitle,poster:'mahjong-hall',ids:mahjongHallIds},
    {id:'fruit-arcade',name:arcadeTitle,poster:'fruit-arcade',ids:fruitArcadeIds},
  ]
  const current = collections.find(group => group.id === hash)
  const games: {id:string; name:string; poster:string}[] = COIN_ENTERTAINMENT_GAMES.filter(game =>
    current ? current.ids.includes(game.id) : !collections.some(group => group.ids.includes(game.id)))
  if (!current) games.unshift(...collections)
  const heartCount = (id: string) => collections.find(group => group.id === id)?.ids.reduce(
    (sum, child) => sum + (counts[child] ?? 0), 0) ?? counts[id] ?? 0
  if (sort === 'popular') games.sort((a, b) => heartCount(b.id) - heartCount(a.id))
  return <SiteLayout locale={locale}>
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="mb-5 text-2xl font-black sm:text-4xl">{current ? current.name : getCoinEntertainmentTitle(locale)}</h1>
      {current && <a href="#" className="mb-4 inline-block font-semibold hover:underline">← {getCoinEntertainmentTitle(locale)}</a>}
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
          const collection = collections.some(group => group.id === game.id)
          const href = collection ? '#' + game.id : getCoinEntertainmentHref(game.id, locale)
          const events = collection ? {} : gameCardLinkEvents(game.id, 'arcade')
          const cover = `/coin-game-posters/${game.poster}.webp`
          const board = hasCardBoard(game.id) ? cardBoards[game.id] : undefined
          const rows = hasCardBoard(game.id) ? cardRanks?.[game.id] : undefined
          return <article key={game.id} className="relative overflow-hidden rounded-xl border border-base-content/15 bg-base-200 shadow-md">
            <a {...events} href={href} aria-label={game.name} className="group relative block" style={game.id === "coin-kitchen" ? {containerType:"inline-size"} : undefined}>
              <img src={cover} alt={game.name} className="aspect-[3/4] w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]" loading="lazy" />
              {game.id === 'coin-kitchen' && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 whitespace-nowrap text-center font-semibold text-white"
                  style={{fontSize:'clamp(9px, 3.8cqw, 13px)', padding:'3% 0 1.6%', background:'linear-gradient(transparent, #36140499)', textShadow:'0 1px 2px #361404'}}>
                  ucg999在线游戏 · 游戏历险记
                </span>
              )}
            </a>
            {(game.id === 'coin-dcity' || game.id === 'coin-ylwq') && (
              <a {...events} href={href + '#offline'} aria-label={game.name + '离线参战与战报'}
                className="absolute left-2 top-2 rounded-lg border border-amber-200 bg-amber-300 px-2.5 py-1.5 text-xs font-black text-amber-950 shadow-md hover:bg-amber-200 sm:text-sm">
                离线参战 ›
              </a>
            )}
              <div className={'flex min-w-0 items-center gap-2 px-2.5 py-2.5 sm:px-3' + (game.id === 'coin-xydn' ? ' psp-library-info' : '')}>
                <a href={href} {...events} className="flex min-w-0 flex-1 items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate text-xs font-medium sm:text-sm" title={game.name}>{game.name}</h2>
                </a>
                {collection ? <span className="flex shrink-0 items-center gap-1 text-xs text-rose-600" aria-label={game.name + '爱心总和 ' + heartCount(game.id)}>
                  <span aria-hidden="true">♥</span>{heartCount(game.id).toLocaleString(locale)}
                </span> : <RaidenVisitCount game={game.id} title={game.name} />}
              </div>
            {board && <section className="border-t border-base-content/10 bg-base-100" aria-label={game.name + board.title + '前三名'}>
              {rows?.length ? <ol>
                {rows.map((row, index) => <li key={index} className={'flex items-center gap-1 px-2 py-1 text-[11px] sm:gap-2 sm:px-3 sm:text-sm' + (index === 0 ? ' bg-amber-400/10' : '')}>
                  <span aria-label={`第${index + 1}名`} className={'w-4 shrink-0 text-center text-sm font-bold ' + ['text-amber-600', 'text-slate-500', 'text-orange-700'][index]}>{index + 1}</span>
                  <PlayerAvatar playerNumber={row.playerNumber} size="1.35rem" />
                  <span className="min-w-0 flex-1 truncate" title={row.name}><PlayerName playerNumber={row.playerNumber}>{row.name}</PlayerName></span>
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
