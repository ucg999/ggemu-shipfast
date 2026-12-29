import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { PlayerAvatar, PlayerName } from '#/components/player-avatar'
import { SiteLayout } from '#/components/site-layout'
import { formatPlaytime, getMemberLevel } from '#/lib/member-level'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks } from '#/lib/seo'
import { SITE_ORIGIN } from '#/lib/site-url'

type RankingPlayer = { isVip?: boolean; rank: number; displayName: string; playerNumber: number }
type RankingEntry = RankingPlayer & ({ coins: number } | { playtimeMs: number; levelTimeMs?: number })
type RankingData = { date: string; total: Array<RankingEntry>; daily: Array<RankingEntry>; levels: Array<RankingEntry> }

export const Route = createFileRoute('/$locale/rankings/coins')({
  head: ({ params }) => ({
    links: getLocalizedSeoLinks({ locale: normalizeLocale(params.locale), origin: SITE_ORIGIN, path: '/rankings/coins' }),
    meta: [{ title: '玩家排行榜｜怀旧游戏厅' }, { name: 'description', content: '查看游戏币总榜、本日游戏币榜和账号段位。' }],
  }),
  component: CoinRankingsPage,
})

function CoinRankingsPage() {
  const { locale } = Route.useParams()
  const lang = normalizeLocale(locale)
  const english = lang === 'en'
  const [data, setData] = useState<RankingData | null>(null)
  const [board, setBoard] = useState<'total' | 'daily' | 'levels'>('total')
  const [refreshing, setRefreshing] = useState(false)

  async function refresh(force = false) {
    setRefreshing(true)
    try {
      const response = await fetch(force ? '/api/coin-rankings?refresh=1' : '/api/coin-rankings', { cache: 'no-store' })
      if (response.ok) setData(await response.json() as RankingData)
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void refresh(false)
  }, [])

  const boards = {
    total: { title: english ? 'Total Coins' : '游戏币总榜', subtitle: data?.date },
    daily: { title: english ? "Today's Coins" : '本日游戏币榜', subtitle: english ? 'Coins deposited into accounts today' : '仅统计今日存入账号的游戏币' },
    levels: { title: english ? 'Account Ranks' : '账号段位', subtitle: english ? 'Ranked by actual playtime, excluding VIP bonuses' : '按实际游玩时长排名，VIP 加成只计入等级' },
  }

  return (
    <SiteLayout locale={lang}>
      <main className="mx-auto min-h-[70vh] w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-base-content/45">Player Rankings</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-6xl">{english ? 'Player Rankings' : '玩家排行榜'}</h1>
        <p className="mt-3 text-sm text-base-content/55">{english ? 'Rankings load once on opening. Use the button to refresh again.' : '打开时加载榜单，也可手动刷新。'}</p>
        <button className="mt-3 rounded-full border border-current/20 px-4 py-2 text-sm disabled:opacity-50" disabled={refreshing} onClick={() => void refresh(true)} type="button">{refreshing ? (english ? 'Refreshing…' : '刷新中…') : (english ? 'Refresh rankings' : '手动刷新')}</button>
        <div className="mt-8 grid grid-cols-3 gap-2" role="group" aria-label={english ? 'Rankings' : '榜单选项'}>
          {(Object.keys(boards) as Array<keyof typeof boards>).map(key => (
            <button
              key={key}
              type="button"
              aria-pressed={board === key}
              className={`rounded-xl border border-current/20 px-1 py-3 text-sm font-semibold sm:text-base ${board === key ? 'bg-primary text-primary-content' : 'bg-base-100'}`}
              onClick={() => setBoard(key)}
            >
              {boards[key].title}
            </button>
          ))}
        </div>
        <div className="mt-4">
          <RankingPanel entries={data?.[board] ?? []} loading={!data} english={english} {...boards[board]} />
        </div>
      </main>
    </SiteLayout>
  )
}

function RankingPanel({ entries, loading, english, subtitle, title }: { entries: Array<RankingEntry>; loading: boolean; english: boolean; subtitle?: string; title: string }) {
  return <section className="overflow-hidden rounded-3xl border border-black/10 bg-white shadow-sm">
    <header className="border-b border-black/10 px-5 py-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-black/45">{subtitle}</p>}
    </header>
    <ol className="divide-y divide-black/5">
      {entries.map(entry => <li key={entry.playerNumber} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 py-4 sm:grid-cols-[42px_minmax(0,1fr)_auto] sm:gap-3 sm:px-5">
        <b className={entry.rank <= 3 ? 'text-amber-500' : 'text-black/35'}>#{entry.rank}</b>
        <div className="flex min-w-0 items-center gap-2">
          <PlayerAvatar playerNumber={entry.playerNumber} size="3rem" />
          <div className="min-w-0">
            <strong className="flex items-center" title={entry.displayName}><span className="truncate"><PlayerName isVip={entry.isVip} surface="light">{entry.displayName}</PlayerName></span></strong>
            <span className="font-mono text-xs text-black/45">ID：{String(entry.playerNumber).padStart(5, '0')}</span>
          </div>
        </div>
        <span className="font-mono text-lg font-bold">{'coins' in entry ? entry.coins.toLocaleString() : <>
          <span className="block text-right">{english ? getMemberLevel(entry.levelTimeMs ?? entry.playtimeMs).id : getMemberLevel(entry.levelTimeMs ?? entry.playtimeMs).name}</span>
          <span className="block text-right text-xs font-normal">{formatPlaytime(entry.playtimeMs, english)}</span>
        </>}</span>
      </li>)}
      {loading ? <li className="px-5 py-12 text-center text-sm text-black/40">加载中…</li> : !entries.length && <li className="px-5 py-12 text-center text-sm text-black/40">暂无排行数据</li>}
    </ol>
  </section>
}
