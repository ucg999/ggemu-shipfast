import { PlayerAvatar, PlayerName } from '#/components/player-avatar'
import { useCallback, useEffect, useRef, useState } from 'react'
import { COIN_PLAYTIME_REFRESH_MS, COIN_PLAYTIME_REWARD_START_DAY, coinPlaytimeDayKey, type CoinPlaytimeRankings } from '#/lib/coin-playtime-rankings'
import { fetchCoinTimeRankings, readCoinTimeCache } from '#/lib/coin-playtime-rankings-client'
import { loadCoinPlaytimeCollector } from '#/lib/coin-game-playtime-client'
import { getCurrentMemberSession } from '#/lib/member-client'

export function useCoinTimeRankings(open: boolean) {
  const [desktop, setDesktop] = useState(false)
  const [data, setData] = useState<CoinPlaytimeRankings | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    setData(readCoinTimeCache())
    const media = window.matchMedia('(min-width: 1024px)')
    const update = () => setDesktop(media.matches)
    update()
    media.addEventListener('change', update)
    return () => { mounted.current = false; media.removeEventListener('change', update) }
  }, [])
  const refresh = useCallback(async (manual = false) => {
    if (inFlight.current) return
    inFlight.current = true
    setLoading(true)
    try {
      if (manual) {
        const waits: Promise<unknown>[] = []
        const notify = (win: Window, depth = 0) => {
          try {
            win.dispatchEvent(new CustomEvent('ucg999-coin-playtime-sync', { detail: { waits } }))
            if (depth < 3) for (const frame of win.document.querySelectorAll('iframe')) if (frame.contentWindow) notify(frame.contentWindow, depth + 1)
          } catch { /* Cross-origin players keep their own upload schedule. */ }
        }
        notify(window)
        try { localStorage.setItem('ucg999-coin-playtime-sync-request', String(Date.now())) } catch { /* Other tabs may not share storage. */ }
        await Promise.allSettled(waits)
      }
      // A library page must also upload sealed journals left by a closed game.
      if (getCurrentMemberSession()?.id) {
        const uploader = await loadCoinPlaytimeCollector(null, () => getCurrentMemberSession()?.id ?? null)
        try { await uploader.flush(manual) } finally { uploader.stop() }
      }
      const result = await fetchCoinTimeRankings(manual)
      if (mounted.current) { setData(result); setError('') }
    } catch {
      if (mounted.current) setError('排行暂时读取失败，请稍后刷新')
    } finally {
      inFlight.current = false
      if (mounted.current) setLoading(false)
    }
  }, [])
  useEffect(() => {
    if (!desktop && !open) return
    const update = (fresh = false) => { if (document.visibilityState === 'visible') void refresh(fresh) }
    update()
    const resume = () => update()
    const timer = window.setInterval(resume, COIN_PLAYTIME_REFRESH_MS)
    document.addEventListener('visibilitychange', resume)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', resume) }
  }, [desktop, open, refresh])
  return { data, loading, error, refresh }
}

function duration(ms: number) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000)
  if (!minutes) return '不足1分钟'
  return minutes < 60 ? `${minutes}分钟` : `${Math.floor(minutes / 60)}小时${minutes % 60}分`
}

function RankNumber({ rank }: { rank: number }) {
  const color = rank === 1 ? 'bg-amber-400 text-amber-950' : rank === 2 ? 'bg-slate-300 text-slate-800' : rank === 3 ? 'bg-orange-300 text-orange-950' : 'bg-base-300 text-base-content/60'
  return <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-black tabular-nums ${color}`}>{rank}</span>
}

type Props = ReturnType<typeof useCoinTimeRankings>

export function CoinTodayRanking({ data, loading, error, refresh }: Props) {
  return <aside className="min-w-0 rounded-2xl border border-base-content/10 bg-base-100 p-4 shadow-sm" aria-label="今日游戏时间前十名">
    <div className="mb-1 flex items-center justify-between gap-2">
      <h2 className="text-base font-bold">今日游玩榜</h2>
      <button type="button" onClick={() => void refresh(true)} disabled={loading} className="rounded-lg px-2 py-1 text-xs text-base-content/65 hover:bg-base-300 disabled:opacity-40" aria-label="刷新今日排行">刷新</button>
    </div>
    <p className="mb-4 text-[11px] text-base-content/50">前 10 名 · 北京时间{data?.todayDate ? ` ${data.todayDate.slice(5)}` : ''}</p>
    <ol className="space-y-4">
      {data?.todayEntries.slice(0, 10).map(row => <li key={row.playerNumber} className="flex items-center gap-2.5">
        {row.rank === 1 ? <span className="grid h-7 w-7 shrink-0 place-items-center text-xl" role="img" aria-label="第一名皇冠">👑</span> : <RankNumber rank={row.rank} />}
        <PlayerAvatar playerNumber={row.playerNumber} /><div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={row.displayName}><PlayerName playerNumber={row.playerNumber}>{row.displayName}</PlayerName></p>
          <p className="mt-0.5 text-[11px] tabular-nums text-base-content/50">{duration(row.playtimeMs)}</p>
          {row.rank === 1 && <p className="mt-1 text-xs font-bold text-amber-600">奖励 1000 游戏币</p>}
        </div>
      </li>)}
    </ol>
    {!data && !error && <p className="py-5 text-center text-xs text-base-content/55" role="status">正在读取排行…</p>}
    {data && !data.todayEntries.length && <p className="py-5 text-center text-xs text-base-content/55">今天还没有游玩记录</p>}
    {error && <p className="mt-3 text-xs text-error" role="status">{error}{data ? '，当前显示上次结果。' : ''}</p>}
    {data?.previousChampion && <p className="mt-2 text-[11px] leading-5 text-base-content/55">👑 {data.previousChampion.dayKey.slice(5)} 冠军：<PlayerAvatar playerNumber={data.previousChampion.playerNumber} size="1.5rem" /> <PlayerName playerNumber={data.previousChampion.playerNumber}>{data.previousChampion.displayName}</PlayerName><br />{data.previousChampion.paid ? '1000 游戏币已到账' : '1000 游戏币待到账'}</p>}
  </aside>
}

export function CoinTodayRankingRail(props: Props) {
  const anchor = useRef<HTMLDivElement>(null)
  const [outside, setOutside] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    const element = anchor.current
    if (!element) return
    const measure = () => setOutside(element.getBoundingClientRect().left >= 300)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element.parentElement!)
    if (element.parentElement?.parentElement) observer.observe(element.parentElement.parentElement)
    window.addEventListener('resize', measure)
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  return <div ref={anchor} className="pointer-events-none absolute left-0 top-0 hidden lg:block" data-coin-ranking-rail>
    {outside ? <div className="pointer-events-auto absolute right-6 top-0 w-[220px]"><CoinTodayRanking {...props} /></div> : <div className="pointer-events-auto fixed left-[68px] top-44 z-30">
      <button type="button" aria-expanded={expanded} aria-controls="coin-today-floating" onClick={() => setExpanded(value => !value)} className="mb-2 rounded-r-xl border border-amber-400/40 bg-base-100 px-3 py-2 text-xs font-semibold shadow-md">👑 今日榜 {expanded ? '收起' : '展开'}</button>
      {expanded && <div id="coin-today-floating" className="max-h-[70vh] w-[220px] overflow-y-auto rounded-2xl shadow-xl"><CoinTodayRanking {...props} /></div>}
    </div>}
  </div>
}

export function CoinTotalRankingDialog({ open, onClose, data, loading, error, refresh }: Props & { open: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const beforeRewards = (data?.todayDate ?? coinPlaytimeDayKey(Date.now())) < COIN_PLAYTIME_REWARD_START_DAY
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  return <dialog ref={dialog} onClose={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }} className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-hidden rounded-2xl border border-base-content/15 bg-base-100 p-0 text-base-content shadow-2xl backdrop:bg-black/55" aria-labelledby="coin-time-ranking-title">
    <div className="flex max-h-[85dvh] flex-col">
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-base-content/10 p-5">
        <div className="min-w-0"><h2 id="coin-time-ranking-title" className="text-xl font-black">累计游玩时间榜</h2><p className="mt-1 text-xs text-base-content/55">前 10 名 · 赚游戏币游戏独立累计</p><p className="mt-2 break-words text-xs leading-5 text-amber-600">👑 每日游戏冠军奖币1000游戏币（{data?.todayEntries[0] && <PlayerAvatar playerNumber={data.todayEntries[0].playerNumber} size="1.5rem" />} <PlayerName playerNumber={data?.todayEntries[0]?.playerNumber}>{data?.todayEntries[0]?.displayName ?? (data ? '暂无' : '读取中')}</PlayerName>）</p><p className="mt-1 text-[11px] leading-5 text-base-content/55">{beforeRewards ? '12月4日开始计奖，今天不计奖' : '奖励自动发到会员游戏币余额'}</p></div>
        <button type="button" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-base-200 text-lg hover:bg-base-300" aria-label="关闭排行榜">×</button>
      </header>
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-3 text-xs text-base-content/55">
        <span>{loading ? '正在读取…' : data ? `更新于 ${new Date(data.totalUpdatedAt ?? data.updatedAt).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })} · 每天 05:00 更新` : '每天北京时间 05:00 更新'}</span>
      </div>
      {error && <p className="px-5 pb-3 text-xs text-error" role="status">{error}{data ? '，当前显示上次结果。' : ''}</p>}
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-5">
        <div className="mb-4 lg:hidden"><CoinTodayRanking {...{ data, loading, error, refresh }} /></div>
        <table className="w-full table-fixed text-left text-sm">
          <thead className="sticky top-0 bg-base-100 text-xs text-base-content/50"><tr><th className="w-12 py-3 font-normal">名次</th><th className="py-3 font-normal">玩家</th><th className="w-28 py-3 text-right font-normal sm:w-36">累计游戏时间</th></tr></thead>
          <tbody>{data?.entries.slice(0, 10).map(row => <tr key={row.playerNumber} className="border-t border-base-content/10"><td className="py-3"><RankNumber rank={row.rank} /></td><td className="min-w-0 py-3 pr-2"><div className="flex min-w-0 items-center gap-1"><PlayerAvatar playerNumber={row.playerNumber} /><p className="truncate font-medium" title={row.displayName}><PlayerName playerNumber={row.playerNumber}>{row.displayName}</PlayerName></p></div><p className="mt-0.5 text-[11px] text-base-content/45">玩家 {String(row.playerNumber).padStart(5, '0')}</p></td><td className="py-3 text-right text-xs font-semibold tabular-nums sm:text-sm">{duration(row.playtimeMs)}</td></tr>)}</tbody>
        </table>
        {!data && !error && <p role="status" className="py-10 text-center text-sm text-base-content/55">正在读取排行…</p>}
        {data && !data.entries.length && <p className="py-10 text-center text-sm text-base-content/55">还没有累计游玩记录</p>}
      </div>
    </div>
  </dialog>
}
