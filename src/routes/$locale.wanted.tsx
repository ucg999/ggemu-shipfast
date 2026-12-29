import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'

import { PlayerAvatar, PlayerName } from '#/components/player-avatar'
import { SiteLayout } from '#/components/site-layout'
import { getWantedGuestKey } from '#/components/wanted-playtime-tracker'
import { normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks } from '#/lib/seo'
import { SITE_ORIGIN } from '#/lib/site-url'
import { getMemberSession, useMemberSession } from '#/lib/member-client'
import { addCoinBalance, readCoinBalance } from '#/lib/coin-wallet'
import { wantedRankingDay } from '#/lib/wanted-ranking-refresh'

type Leader = { playerNumber?: number; rank: number; displayName: string; seconds: number; posterNumber?: number }
type WantedData = { periodKey: string; leaders: Leader[]; onlineLeader?: { displayName: string; seconds: number; coins: number } | null; pendingRewards: Array<{ periodKey: string; rank: number; coins: number }>; rewardDestination?: 'member' | 'browser'; expiredRewards?: Array<{ periodKey: string; rank: number; coins: number }>; lastWeekChampionNumber?: number; lastWeekChampion?: string | null }

export const Route = createFileRoute('/$locale/wanted')({
  head: ({ params }) => ({
    links: getLocalizedSeoLinks({ locale: normalizeLocale(params.locale), origin: SITE_ORIGIN, path: '/wanted' }),
    meta: [{ title: '悬赏令｜每周游玩时长排行榜｜怀旧游戏厅' }, { name: 'description', content: '按有效游玩时间统计的每周悬赏令排行榜，前三名可获得游戏币奖励。' }],
  }),
  component: WantedPage,
})

const displayOrder = [2, 1, 3] as const
const rewards: Record<number, number> = { 1: 5_000, 2: 2_000, 3: 1_000 }
const wantedPosterCount = 18

function getWeeklyPosterSet(data: WantedData | null) {
  const used = new Set<number>()
  return displayOrder.map((rank) => {
    const leader = data?.leaders.find(item => item.rank === rank)
    const assignedPoster = Number(leader?.posterNumber)
    if (Number.isInteger(assignedPoster) && assignedPoster >= 1 && assignedPoster <= wantedPosterCount) {
      used.add(assignedPoster)
      return `/images/wanted/posters/${String(assignedPoster).padStart(3, '0')}.webp`
    }
    const seed = `${data?.periodKey || 'current'}:${leader?.displayName || `waiting-${rank}`}`
    let hash = 2166136261
    for (const character of seed) {
      hash ^= character.charCodeAt(0)
      hash = Math.imul(hash, 16777619)
    }
    let posterNumber = (hash >>> 0) % wantedPosterCount + 1
    while (used.has(posterNumber)) posterNumber = posterNumber % wantedPosterCount + 1
    used.add(posterNumber)
    return `/images/wanted/posters/${String(posterNumber).padStart(3, '0')}.webp`
  })
}

function WantedPage() {
  const lang = normalizeLocale(Route.useParams().locale)
  const [data, setData] = useState<WantedData | null>(null)
  const posterImages = useMemo(() => getWeeklyPosterSet(data), [data])
  const initialLoadRef = useRef(false)
  const refreshInFlight = useRef(false)
  const claimingRef = useRef(false)
  const [claiming, setClaiming] = useState(false)
  const member = useMemberSession()
  const [claimError, setClaimError] = useState('')
  const [claimedCoins, setClaimedCoins] = useState(0)
  const [claimDestination, setClaimDestination] = useState<'member' | 'browser'>('member')
  const [expiredRewardCoins, setExpiredRewardCoins] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  async function refresh(force = false) {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    setRefreshing(true)
    const guestKey = getWantedGuestKey()
    try {
      if (force) await (await import('#/lib/playtime-sync')).refreshPlaytime()
      const response = await fetch(`/api/wanted?guest=${encodeURIComponent(guestKey)}${force ? '&refresh=1' : ''}`, { credentials: 'same-origin', cache: 'no-store' })
      if (!response.ok) return
      const next = await response.json() as WantedData
      setData(next)
      const expiredCoins = (next.expiredRewards ?? []).reduce((sum, reward) => sum + reward.coins, 0)
      if (expiredCoins > 0) setExpiredRewardCoins(expiredCoins)
    } finally {
      refreshInFlight.current = false
      setRefreshing(false)
    }
  }

  useEffect(() => {
    if (initialLoadRef.current) return
    initialLoadRef.current = true
    void refresh(false)
  }, [])

  useEffect(() => {
    let day = wantedRankingDay()
    const check = () => {
      if (document.visibilityState !== 'visible' || day === wantedRankingDay()) return
      day = wantedRankingDay()
      void refresh(false)
    }
    // Local checks only: no request until the next daily boundary.
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check) }
  }, [])

  async function claimRewards(current: WantedData) {
    if (claimingRef.current) return
    claimingRef.current = true
    setClaiming(true)
    setClaimError('')
    const guestKey = getWantedGuestKey()
    try {
      const response = await fetch('/api/wanted', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'claim', guestKey }) })
      const result = await response.json() as { coins?: number; destination?: 'member' | 'browser'; error?: string }
      if (!response.ok) throw new Error(result.error || '领取失败，请重试。')
      let coins = Math.max(0, Number(result.coins) || 0)
      const destination = result.destination === 'browser' ? 'browser' : 'member'
      if (destination === 'browser') {
        const before = readCoinBalance()
        coins = Math.max(0, addCoinBalance(coins) - before)
      } else {
        await getMemberSession().catch(() => null)
      }
      setData({ ...current, pendingRewards: [] })
      setClaimDestination(destination)
      setClaimedCoins(coins)
    } catch (error) {
      setClaimError(error instanceof Error ? error.message : '暂时无法领取，请重试。')
    } finally {
      claimingRef.current = false
      setClaiming(false)
    }
  }

  return <SiteLayout hideFooter locale={lang}>
    <main className="wanted-page-main flex h-[calc(100dvh-61px)] min-h-0 flex-col items-center justify-start overflow-hidden bg-[#f0f0ed] text-[#35231d]">
      <div className="relative min-h-0 w-full flex-1">
        <button className="absolute right-3 top-3 z-20 rounded-full bg-white/85 px-3 py-1.5 text-xs font-semibold text-[#35231d] shadow-md disabled:opacity-50 sm:right-5" disabled={refreshing} onClick={() => void refresh(true)} type="button">
          {refreshing ? '刷新中…' : '手动刷新'}
        </button>
        <p className="absolute left-3 top-4 z-20 text-[10px] text-[#35231d]/65 sm:left-5">每天 05:00 更新 · 可手动刷新</p>
        <section className="wanted-poster-board relative mx-auto overflow-hidden">
          {displayOrder.map((rank, slot) => {
            const leader = data?.leaders.find(item => item.rank === rank)
            return <div className={`wanted-poster-slot wanted-poster-slot-${slot + 1}`} key={rank}>
              <img alt={`悬赏令第${rank}名海报`} className="wanted-poster-image" decoding="async" fetchPriority={slot === 1 ? 'high' : 'auto'} src={posterImages[slot]} />
              <WantedPosterText rank={rank} slot={slot} leader={leader} />
            </div>
          })}
        </section>
        <div className="wanted-chaser-ranks mx-auto mt-1 grid max-w-3xl grid-cols-3 items-center gap-1 px-2 text-center text-[10px] font-semibold text-[#35231d]/75 sm:gap-4 sm:px-4 sm:text-sm">
          {[4, 5, 6].map(rank => {
            const leader = data?.leaders.find(item => item.rank === rank)
            return <span key={rank} className="min-w-0">第{rank}名<br />{leader ? <><span className="flex min-w-0 items-center justify-center gap-1"><PlayerAvatar playerNumber={leader.playerNumber} size="1.5rem" /><b className="truncate" title={leader.displayName}><PlayerName playerNumber={leader.playerNumber} surface="light">{leader.displayName}</PlayerName></b></span>{leader.seconds.toLocaleString()}</> : '等待挑战'}</span>
          })}
        </div>
        <p className="wanted-last-champion mx-auto mt-1 px-4 text-center text-sm font-semibold sm:text-base">上周冠军获得者：<span className="text-[#9a281d]">{data?.lastWeekChampion && <PlayerAvatar playerNumber={data.lastWeekChampionNumber} size="1.5rem" />} <PlayerName playerNumber={data?.lastWeekChampionNumber} surface="light">{data?.lastWeekChampion || '暂无记录'}</PlayerName></span></p>
      </div>
    </main>
    {Boolean(member && data?.pendingRewards.length) || claimedCoins || expiredRewardCoins ? <div className="fixed inset-0 z-[250] grid place-items-center bg-black/55 p-4">
      <section className="w-full max-w-sm rounded-3xl bg-white p-6 text-center text-[#35231d] shadow-2xl">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-amber-100 text-3xl">🪙</div>
        <h2 className="text-xl font-black">{expiredRewardCoins ? '奖币已过期' : claimedCoins ? '奖励领取成功' : '悬赏令奖励待领取'}</h2>
        <p className="mt-2 text-sm leading-6 text-black/60">{expiredRewardCoins ? '你上周获得冠军，但领币已过时了，抱歉' : claimedCoins ? `恭喜你，奖励游戏币已经计入${claimDestination === 'browser' ? '当前浏览器游戏币' : '玩家账号'}！` : `恭喜你在上周悬赏令中脱颖而出！可领取 ${data?.pendingRewards.reduce((sum, reward) => sum + reward.coins, 0).toLocaleString()} 个游戏币。`}</p>
        {claimedCoins ? <strong className="mt-4 block text-3xl text-amber-600">+{claimedCoins.toLocaleString()}</strong> : null}
        {claimError ? <p role="alert" className="mt-3 text-sm text-red-700">{claimError}</p> : null}
        <button className="mt-5 w-full rounded-full bg-[#35231d] px-5 py-3 font-bold text-white disabled:opacity-50" disabled={claiming} onClick={() => expiredRewardCoins ? setExpiredRewardCoins(0) : claimedCoins ? setClaimedCoins(0) : data && void claimRewards(data)} type="button">
          {expiredRewardCoins || claimedCoins ? '确定' : claiming ? '领取中…' : '领取奖励'}
        </button>
      </section>
    </div> : null}
  </SiteLayout>
}

function WantedPosterText({ leader, rank, slot }: { leader?: Leader; rank: number; slot: number }) {
  const name = leader?.displayName || `等待第${rank}名`
  const length = Math.max(1, [...name].length)
  const scale = Math.max(.55, Math.min(1.15, 7 / length))
  return <div className={`wanted-poster-copy wanted-slot-${slot + 1}`}>
    <div className="flex items-center justify-center gap-1">{leader && <PlayerAvatar playerNumber={leader.playerNumber} size="clamp(2rem, 3.5vw, 3rem)" />}<strong className="min-w-0 truncate" style={{ width: "auto", margin: 0, transform: `scaleX(${Math.min(1, scale)})` }} title={name}><PlayerName playerNumber={leader?.playerNumber} surface="light">{name}</PlayerName></strong></div>
    <span>{leader ? leader.seconds.toLocaleString() : '---'}</span>
    <small>NO.{rank} · 🪙{rewards[rank].toLocaleString()}</small>
  </div>
}
