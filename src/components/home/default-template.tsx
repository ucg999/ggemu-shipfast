import { getCoinEntertainmentTitle } from '#/lib/coin-entertainment-games'
import { markMiniRandomGame } from '#/lib/mini-game-tasks'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'

import {
  GamesSection,
  HomeLatestGamesRow,
  HomeMostPlayedGamesSection,
} from './shared'
import { useRecentPlayedGames } from './recent-played-games'
import type { HomeTemplateProps } from './types'
import type { PublicGame } from '#/lib/ggemu'
import { getHomeMahjongGames, getGameDetail, getRandomPlayableGame, searchGames, searchLiveRooms } from '#/lib/ggemu'
import { getI18n } from '#/lib/i18n'
import { getPlatformLabel } from '#/lib/platform-label'
import { setDailyGameCoinMultiplier } from '#/lib/coin-wallet'
import { confirmResourceDownload, unlockPaidResource } from '#/lib/paid-resource'
import { useServerFn } from '@tanstack/react-start'
import { readHomeCards, saveHomeCards } from '#/lib/home-card-cache'
import { GameCardPreviewVideo, gameCardPreviewHandlers } from '#/components/game-card-preview'
import { preloadProModeAssets } from '#/lib/pro-asset-preload'
import { useMemberSession } from '#/lib/member-client'
import { markWantedFeaturedGame } from '#/components/wanted-playtime-tracker'
import { getHomeHeroGameName } from '#/lib/game-display-name'
import { isArcadeMahjongGame } from '#/lib/arcade-mahjong-games'
import { getCachedImageUrl } from '#/lib/image-url'
import { isCartridgeLibraryNew } from '#/lib/cartridge-library-update'

export function DefaultHomeTemplate(
  props: HomeTemplateProps & { onCoinsEarned?: (amount: number) => void },
) {
  const {
    filterOptions,
    filters,
    lang,
    latestGames,
    mostPlayedGames,
    onFilterChange,
    onHomeRecommendations,
    onCoinsEarned,
    t,
  } = props
  const visibleMostPlayedGames = useMemo(() => mostPlayedGames.filter(game => !isHiddenHomeGame(game)), [mostPlayedGames])
  const visibleLatestGames = useMemo(() => latestGames.filter(game => !isHiddenHomeGame(game)), [latestGames])
  const visibleMobileLatestGames = useMemo(() => (props.mobileLatestGames ?? latestGames).filter(game => !isHiddenHomeGame(game)), [props.mobileLatestGames, latestGames])
  const visibleHomeGames = useMemo(() => props.games.filter(game => !isHiddenHomeGame(game)), [props.games])
  const desktopHeroGamePool = useMemo(
    () => dedupeVideoGames([...visibleHomeGames, ...visibleLatestGames, ...visibleMostPlayedGames]),
    [visibleHomeGames, visibleLatestGames, visibleMostPlayedGames],
  )
  const [mahjongGames, setMahjongGames] = useState<PublicGame[]>([])
  const loadHomeMahjong = useServerFn(getHomeMahjongGames)
  useEffect(() => {
    let active = true
    void loadHomeMahjong({ data: { locale: lang } }).then(games => {
      if (active) setMahjongGames(games.filter(game => !isHiddenHomeGame(game)))
    }).catch(() => {})
    return () => { active = false }
  }, [lang, loadHomeMahjong])
  const [showMobileRecent, setShowMobileRecent] = useState(false)
  const [rankingRows, setRankingRows] = useState<{ weekly: PublicGame[]; rising: PublicGame[] }>({ weekly: [], rising: [] })
  const loadRanking = useServerFn(searchGames)
  const [rankingRetry, setRankingRetry] = useState(0)
  const [rankingFailed, setRankingFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    const cachedRankings = readHomeCards<{ weekly: PublicGame[]; rising: PublicGame[] }>(`${lang}:rankings`)
    setRankingRows(cachedRankings ? {
      weekly: cachedRankings.weekly.filter(game => !isHiddenHomeGame(game)),
      rising: cachedRankings.rising.filter(game => !isHiddenHomeGame(game)),
    } : { weekly: [], rising: [] })
    setRankingFailed(false)
    for (const sort of ['weekly', 'rising'] as const) {
      void loadRanking({ data: { locale: lang, query: '', sort, page: 1, limit: 20 } })
        .then((result) => {
          if (!cancelled && result.games.length > 0) setRankingRows((current) => {
            const next = { ...current, [sort]: result.games.filter(game => !isHiddenHomeGame(game)) }
            saveHomeCards(`${lang}:rankings`, next)
            return next
          })
          else if (!cancelled) setRankingFailed(true)
        }).catch(() => { if (!cancelled) setRankingFailed(true) })
    }
    return () => { cancelled = true }
  }, [lang, loadRanking, rankingRetry])
  const [randomVideoGames, setRandomVideoGames] = useState(() =>
    selectHourlyDesktopHeroGames(desktopHeroGamePool, visibleMostPlayedGames, lang),
  )
  const [mobileVideoGames, setMobileVideoGames] = useState(() =>
    visibleMostPlayedGames.filter(game => Boolean(game.game_video?.trim())).slice(0, 4),
  )
  const [desktopVideoBatch, setDesktopVideoBatch] = useState<PublicGame[] | null>(null)
  const mobileVideoPool = useMemo(() => desktopHeroGamePool.filter(game => Boolean(game.game_video?.trim())), [desktopHeroGamePool])
  const [dailyBestGames, setDailyBestGames] = useState(() =>
    visibleMostPlayedGames.slice(0, 8),
  )
  const [featuredPopularGame, setFeaturedPopularGame] = useState<PublicGame | null>(() =>
    [...visibleHomeGames, ...visibleMostPlayedGames, ...visibleLatestGames].find(isKof97PlusGame) ?? null,
  )
  const [heroRotationSlot, setHeroRotationSlot] = useState(() => Math.floor(Date.now() / 600_000))
  useEffect(() => {
    let timer: number
    function syncRotation() {
      window.clearTimeout(timer)
      const now = Date.now()
      setHeroRotationSlot(Math.floor(now / 600_000))
      timer = window.setTimeout(syncRotation, 600_000 - now % 600_000)
    }
    syncRotation()
    window.addEventListener('pageshow', syncRotation)
    document.addEventListener('visibilitychange', syncRotation)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pageshow', syncRotation)
      document.removeEventListener('visibilitychange', syncRotation)
    }
  }, [])
  const [leftHeroOffset, setLeftHeroOffset] = useState(0)
  const [rightHeroOffset, setRightHeroOffset] = useState(0)
  const desktopHeroGames = useMemo(() => {
    const gta = gtaFeaturedGames[(heroRotationSlot + rightHeroOffset) % gtaFeaturedGames.length]
    const selected = placeRotatingMahjongGameFirst(desktopVideoBatch ?? randomVideoGames, mahjongGames.length ? mahjongGames : desktopHeroGamePool.filter(isArcadeMahjongGame), lang, heroRotationSlot + leftHeroOffset)
    const otherGames = dedupeVideoGames([...selected, ...desktopHeroGamePool]).filter(game => getGameId(game) !== gta.url_slug)
    return [...otherGames.slice(0, 2), gta]
  }, [desktopHeroGamePool, desktopVideoBatch, lang, randomVideoGames, heroRotationSlot, mahjongGames, leftHeroOffset, rightHeroOffset])
  const [randomPopupGame, setRandomPopupGame] = useState<PublicGame | null>(null)
  const [randomPopupMultiplier, setRandomPopupMultiplier] = useState(2)
  const [isRandomGameLoading, setIsRandomGameLoading] = useState(false)
  const [challengeCompleted, setChallengeCompleted] = useState(false)
  const [challengeReward, setChallengeReward] = useState(10)
  const [streakDays, setStreakDays] = useState(0)
  const loadRandomGame = useServerFn(getRandomPlayableGame)
  const loadGameDetail = useServerFn(getGameDetail)
  const loadLiveRooms = useServerFn(searchLiveRooms)
  const [liveRoomCount, setLiveRoomCount] = useState<number | null>(null)
  const recentPlayedGames = useRecentPlayedGames()
  const member = useMemberSession()
  const shuffleLabel = lang === 'zh-TW' ? '換一批' : lang === 'en' ? 'Shuffle' : lang === 'ja' ? '入れ替え' : '换一批'

  useEffect(() => {
    let cancelled = false
    void loadLiveRooms({ data: { limit: 1, page: 1 } })
      .then(result => { if (!cancelled) setLiveRoomCount(Math.max(0, result.pagination.total)) })
      .catch(() => { /* Keep the homepage usable when live data is temporarily unavailable. */ })
    return () => { cancelled = true }
  }, [loadLiveRooms])

  useEffect(() => {
    const preloadOnIntent = (event: Event) => {
      const target = event.target
      if (target instanceof Element && target.closest('a[href*="/PRO"]')) preloadProModeAssets('expanded')
    }
    document.addEventListener('pointerover', preloadOnIntent, { passive: true })
    document.addEventListener('focusin', preloadOnIntent)
    return () => {
      document.removeEventListener('pointerover', preloadOnIntent)
      document.removeEventListener('focusin', preloadOnIntent)
    }
  }, [])

  useEffect(() => {
    const refreshDesktopHeroGames = () => {
      if (desktopHeroGamePool.length > 0) {
        setRandomVideoGames(selectHourlyDesktopHeroGames(desktopHeroGamePool, visibleMostPlayedGames, lang))
      }
    }
    refreshDesktopHeroGames()
    const hourlyRefreshTimer = window.setInterval(refreshDesktopHeroGames, 60_000)
    if (visibleMostPlayedGames.length > 0) {
      setMobileVideoGames(selectDailyVideoGames(
        visibleMostPlayedGames.filter(game => Boolean(game.game_video?.trim())),
        4,
      ))
    }
    return () => window.clearInterval(hourlyRefreshTimer)
  }, [desktopHeroGamePool, lang, visibleMostPlayedGames])

  useEffect(() => {
    if (visibleMostPlayedGames.length > 0) setDailyBestGames(selectDailyBestGames(visibleMostPlayedGames, 8))
  }, [visibleMostPlayedGames])

  useEffect(() => {
    const localMatch = [...visibleHomeGames, ...visibleMostPlayedGames, ...visibleLatestGames].find(isKof97PlusGame)
    if (localMatch) {
      setFeaturedPopularGame(localMatch)
      return
    }

    let cancelled = false
    void loadRanking({
      data: { locale: lang, query: "The King of the Fighters '97 Plus", sort: 'popular', page: 1, limit: 10 },
    }).then((result) => {
      if (!cancelled) setFeaturedPopularGame(result.games.find(isKof97PlusGame) ?? null)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [lang, loadRanking, visibleHomeGames, visibleLatestGames, visibleMostPlayedGames])

  const popularFeatureGames = useMemo(() => {
    const games = featuredPopularGame
      ? [featuredPopularGame, ...visibleHomeGames.filter(game => getGameId(game) !== getGameId(featuredPopularGame))]
      : visibleHomeGames
    return games.slice(0, 3)
  }, [featuredPopularGame, visibleHomeGames])

  useEffect(() => {
    const progress = readDailyChallengeProgress()
    setChallengeCompleted(progress.completedToday)
    setChallengeReward(getDailyChallengeReward(progress))
    setStreakDays(progress.streak)
  }, [])

  async function showOneRandomGame() {
    if (isRandomGameLoading) return

    setIsRandomGameLoading(true)

    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const randomGame = await loadRandomGame({ data: {} })
        const gameId = randomGame?.url_slug?.trim() || randomGame?._id?.trim()
        if (!gameId) continue
        const game = await loadGameDetail({ data: { id: gameId } })
        if (isHiddenHomeGame(game)) continue
        setRandomPopupGame(game)
        setRandomPopupMultiplier(member ? pickWeightedRandomCoinMultiplier() : 1)
        const progress = completeDailyChallenge()
        if (progress.newlyCompleted) {
          onCoinsEarned?.(progress.streak * 10)
        }
        setChallengeCompleted(true)
        setChallengeReward(progress.streak * 10)
        setStreakDays(progress.streak)
        break
      }
    } finally {
      setIsRandomGameLoading(false)
    }
  }

  useEffect(() => {
    const openRandomGame = () => {
      void showOneRandomGame()
    }
    window.addEventListener('home-random-game-request', openRandomGame)
    const params = new URLSearchParams(window.location.search)
    if (params.get('miniTask') === 'random') {
      params.delete('miniTask')
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? '?' + params.toString() : ''}${window.location.hash}`)
      openRandomGame()
    }
    return () => window.removeEventListener('home-random-game-request', openRandomGame)
  })
  const mobileRecentGames = recentPlayedGames.filter(game => !isHiddenHomeGame(game)).map((game) => ({
    _id: game.id,
    game_cover: game.cover,
    name: game.name,
    url_slug: game.id,
  }))
  const mobileRecentPagination = {
    limit: Math.max(mobileRecentGames.length, 1),
    page: 1,
    pages: 1,
    total: mobileRecentGames.length,
  }
  const orderedPlatforms = orderHomePlatforms(filterOptions.platforms)
  const mobileModeLabels = getMobileModeLabels(lang)
  const mobileModes = [
    ...(lang === 'zh-CN' || lang === 'zh-TW' || lang === 'en' ? [{ label: lang === 'en' ? 'Console Mode' : lang === 'zh-TW' ? '主機模式' : '主机模式', to: '/$locale/PRO' as const }] : []),
    { label: mobileModeLabels.coin, platformId: 'coin' },
  ]
  return (
    <div className="awwwards-home w-full min-w-0 max-w-full overflow-x-clip">
      {rankingFailed ? <div role="status" className="flex items-center gap-2 px-4 py-1 text-xs">
        <span>{lang === 'en' ? 'Rankings could not refresh.' : lang === 'ja' ? 'ランキングを更新できませんでした。' : lang === 'zh-TW' ? '榜單更新失敗，已保留原卡片。' : '榜单更新失败，已保留原卡片。'}</span>
        <button type="button" className="underline" onClick={() => setRankingRetry((value) => value + 1)}>{lang === 'en' ? 'Retry' : lang === 'ja' ? '再試行' : '重试'}</button>
      </div> : null}
      <nav className="home-multiplayer-bar home-rainbow-bar hidden w-full grid-cols-6 items-stretch divide-x divide-white/30 lg:grid text-white">
        <a href={`/${lang}/mahjong`} className="col-start-1 flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm font-bold hover:bg-white/10">
          <span className="text-lg font-bold">{getCoinEntertainmentTitle(lang)}</span>
          {lang === 'zh-CN' || lang === 'zh-TW' ? (
            <span className="text-[10px] leading-tight font-normal text-white/85">
              {lang === 'zh-TW' ? '黃金牌、泰山、麻將……' : '黄金牌、泰山、麻将……'}
            </span>
          ) : null}
        </a>
        <a href={`/${lang}/multiplayer`} className="col-start-2 flex min-w-0 items-center justify-center gap-2 px-2 py-3 text-sm font-bold transition hover:bg-white/10 lg:gap-3 lg:px-4 lg:text-lg">
          <img src="/shared/ai-companion/avatars/xiaomei.webp" alt="" width="24" height="24" className="h-6 w-6 shrink-0 rounded-full object-cover" />{lang === 'en' ? 'Modified Arcade Games (Companions Available)' : lang === 'zh-TW' ? '改版街機遊戲（可陪玩）' : '改版街机游戏（可陪玩）'}
        </a>
        <a href={`/${lang}/platform/mahjong`} className="col-start-3 flex min-w-0 items-center justify-center gap-2 bg-amber-400/20 px-2 py-3 text-lg font-bold hover:bg-amber-400/30"><span aria-hidden="true" className="inline-flex h-7 w-5 shrink-0 items-center justify-center rounded-sm border border-green-800/30 bg-amber-50 text-base font-black leading-none text-green-700 shadow-sm">發</span>{lang === 'en' ? 'Arcade Mahjong' : lang === 'zh-TW' ? '街機麻將' : '街机麻将'}</a>
        <a href={`/${lang}/platform/classic`} className="col-start-4 flex min-w-0 items-center justify-center gap-2 px-2 py-3 text-lg font-bold hover:bg-white/10">{mobileModeLabels.mahjong}</a>
        <a href="/gba" className="col-start-5 hidden min-w-0 items-center justify-center whitespace-nowrap px-4 py-3 text-base font-semibold hover:underline lg:flex">
          {lang === 'en' ? 'Mini Games' : lang === 'zh-TW' ? '小紅書遊戲-存檔互通' : lang === 'ja' ? 'ミニゲーム' : '小红书游戏-存档互通'}
        </a>
        <a href={`/${lang}/pokemon`} className="col-start-6 flex min-w-0 items-center justify-center gap-2 px-2 py-3 text-base font-semibold hover:bg-white/10"><span aria-hidden="true">◓</span>{lang === 'en' ? 'Pokémon' : lang === 'zh-TW' ? '寶可夢專題' : lang === 'ja' ? 'ポケモン特集' : '宝可梦专题'}</a>
      </nav>
      <nav className="home-multiplayer-bar w-full lg:hidden bg-linear-to-r from-indigo-700 to-sky-600 text-white">
        <a href={`/${lang}/mahjong`} className="flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap px-1 py-3 text-sm font-bold hover:bg-white/10">
          <span>{getCoinEntertainmentTitle(lang)}</span>
          {lang === 'zh-CN' || lang === 'zh-TW' ? (
            <span className="text-[10px] leading-tight font-normal text-white/85">
              {lang === 'zh-TW' ? '黃金牌、泰山、麻將……' : '黄金牌、泰山、麻将……'}
            </span>
          ) : null}
        </a>
      </nav>
      <nav aria-label="PSP, Switch, Switch 2, PC" className="grid w-full grid-cols-4 bg-blue-600 text-white lg:hidden">
        <Link
          className="flex h-9 items-center justify-center border-r border-white/25 text-sm font-medium transition hover:bg-blue-700"
          params={{ locale: lang, platformId: 'psp' }}
          to="/$locale/platform/$platformId"
        >
          <span className={isCartridgeLibraryNew('psp') ? 'text-yellow-300' : undefined}>PSP</span>
        </Link>
        <Link
          className="flex h-9 items-center justify-center border-r border-white/25 text-sm font-medium transition hover:bg-blue-700"
          params={{ locale: lang, platformId: 'switch' }}
          to="/$locale/platform/$platformId"
        >
          <span className={isCartridgeLibraryNew('switch') ? 'text-yellow-300' : undefined}>Switch</span>
        </Link>
        <Link className="flex h-9 items-center justify-center whitespace-nowrap text-sm font-medium transition hover:bg-blue-700" to="/$locale/platform/$platformId" params={{ locale: lang, platformId: 'switch2' }}>Switch 2</Link>
        <Link className="flex h-9 items-center justify-center whitespace-nowrap text-sm font-medium transition hover:bg-blue-700" to="/$locale/platform/$platformId" params={{ locale: lang, platformId: 'pc' }}>{lang === 'en' ? 'PC Games' : lang === 'zh-TW' ? 'PC遊戲' : lang === 'ja' ? 'PCゲーム' : 'PC游戏'}</Link>
      </nav>
      <nav className="grid w-full grid-cols-2 divide-x divide-yellow-700/25 bg-yellow-400 text-yellow-950 lg:hidden">
        <a href={`/${lang}/platform/mahjong`} className="flex min-h-12 items-center justify-center gap-1 px-2 py-3 text-sm font-black hover:bg-yellow-300 active:bg-yellow-500"><span aria-hidden="true" className="inline-flex h-7 w-5 shrink-0 items-center justify-center rounded-sm border border-green-800/30 bg-amber-50 text-base font-black leading-none text-green-700 shadow-sm">發</span>{lang === 'en' ? 'Arcade Mahjong' : lang === 'zh-TW' ? '街機麻將' : '街机麻将'}</a>
        <a href={`/${lang}/platform/classic`} className="flex min-h-12 items-center justify-center gap-1 px-2 py-3 text-sm font-black hover:bg-yellow-300 active:bg-yellow-500">{mobileModeLabels.mahjong}</a>
      </nav>
      <nav aria-label="卡带收藏和小红书游戏" className="grid w-full grid-cols-3 bg-gray-300 text-gray-900 lg:hidden">
        <Link
          className="flex h-9 items-center justify-center border-r border-black/15 text-sm font-semibold transition hover:bg-gray-400"
          params={{ locale: lang, platformId: 'fc-cartridges' }}
          to="/$locale/platform/$platformId"
        >
          <span className={isCartridgeLibraryNew('fc-cartridges') ? 'text-yellow-700' : undefined}>{lang === 'en' ? 'FC Cartridges' : lang === 'zh-TW' ? 'FC卡帶收藏' : 'FC卡带收藏'}</span>
        </Link>
        <a href="/gba" className="flex h-9 flex-col items-center justify-center border-r border-black/15 px-1 text-center leading-tight transition hover:bg-gray-400">
          <span className="text-sm font-semibold">{lang === 'en' ? 'Mini Games' : lang === 'zh-TW' ? '小紅書遊戲' : lang === 'ja' ? 'ミニゲーム' : '小红书游戏'}</span>
          <span className="text-[10px] text-gray-700">{lang === 'en' ? 'Shared saves' : lang === 'zh-TW' ? '存檔互通' : lang === 'ja' ? 'セーブ共有' : '存档互通'}</span>
        </a>
        <Link
          className="flex h-9 items-center justify-center text-sm font-semibold transition hover:bg-gray-400"
          params={{ locale: lang, platformId: 'gb-cartridges' }}
          to="/$locale/platform/$platformId"
        >
          <span className={isCartridgeLibraryNew('gb-cartridges') ? 'text-yellow-600' : undefined}>{lang === 'en' ? 'GB Cartridges' : lang === 'zh-TW' ? 'GB卡帶收藏' : 'GB卡带收藏'}</span>
        </Link>
      </nav>
      <nav className="home-multiplayer-bar grid w-full grid-cols-[1.35fr_1fr_1.15fr] divide-x divide-white/25 lg:hidden bg-emerald-800 text-white max-[370px]:[&>a]:text-xs">
        <a href={`/${lang}/multiplayer`} className="flex min-w-0 items-center justify-center gap-1 px-1 py-3 text-sm font-bold transition hover:bg-white/10 lg:gap-3 lg:px-4 lg:text-lg">
          <img src="/shared/ai-companion/avatars/xiaomei.webp" alt="" width="24" height="24" className="h-6 w-6 shrink-0 rounded-full object-cover" /><span className="text-center">{lang === 'en' ? 'Modified Arcade Games (Companions Available)' : <>{lang === 'zh-TW' ? '改版街機遊戲' : '改版街机游戏'}<span className="inline-block">（可陪玩）</span></>}</span>
        </a>
        <Link className="flex min-w-0 items-center justify-center gap-1 whitespace-nowrap px-1 py-3 text-sm font-bold hover:bg-white/10" to="/$locale/online-games" params={{ locale: lang }}><i className="ri-earth-line" aria-hidden="true" />{lang === 'en' ? 'Online' : lang === 'zh-TW' ? '懷舊網遊' : lang === 'ja' ? 'ネット' : '怀旧网游'}</Link>
        <a href={`/${lang}/pokemon`} className="flex min-w-0 items-center justify-center gap-1 px-1 py-3 text-sm font-bold hover:bg-white/10"><span aria-hidden="true">◓</span>{lang === 'en' ? 'Pokémon' : lang === 'zh-TW' ? '寶可夢專題' : lang === 'ja' ? 'ポケモン特集' : '宝可梦专题'}</a>
      </nav>
      <nav
        aria-label={modeCopyLabel(lang)}
        className="mx-3 border-b border-base-300 bg-base-100 px-1 sm:mx-4 lg:hidden"
      >
        <div className="flex items-center gap-x-2 py-1.5">
          {mobileModes.map((mode) => mode.to ? (
            <Link className="btn btn-ghost btn-xs min-w-0 flex-1 rounded-full border-0 px-1 text-xs font-normal text-base-content/75" key={mode.label} params={{ locale: lang }} search={{ platform: undefined }} title={mode.to === '/$locale/PRO' ? (lang === 'en' ? 'A beautiful visual guide to classic game consoles' : lang === 'zh-TW' ? '各種遊戲機的精美圖鑑' : '各种游戏机的精美图鉴') : undefined} to={mode.to}>
              {mode.label}
            </Link>
          ) : (
            <Link className={mode.platformId === 'mahjong' ? "flex min-h-12 min-w-0 flex-[1.35] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-linear-to-b from-amber-200 to-amber-400 px-2 py-2 text-base font-black text-amber-950 shadow-sm active:scale-[0.98]" : "btn btn-ghost btn-xs min-w-0 flex-1 rounded-full border-0 px-1 text-xs font-normal text-base-content/75"} key={mode.label} params={{ locale: lang, platformId: mode.platformId! }} title={mode.platformId === 'mahjong' ? (lang === 'zh-TW' ? '經典的麻將遊戲' : lang === 'en' ? 'Classic mahjong games' : lang === 'ja' ? 'クラシック麻雀ゲーム' : '经典的麻将游戏') : undefined} to="/$locale/platform/$platformId">
              {mode.label}
            </Link>
          ))}
        </div>
      </nav>

      <section className="desktop-home-hero hidden bg-base-100 lg:block">
        <div className="desktop-home-hero-inner flex w-full flex-wrap items-start gap-8 px-4 py-6 sm:px-6 lg:px-8 xl:flex-nowrap">
          <div className="desktop-home-title w-fit">
            <p className="desktop-home-tagline">{getI18n(lang).layout.siteSlogan}</p>
            <DesktopGameWordmark lang={lang} platforms={orderedPlatforms.map((platform) => platform.name)} />
            <p className="mt-3 text-base font-normal text-black/60">
              {lang === 'zh-TW'
                ? `本站現在擁有 ${props.pagination.total.toLocaleString()} 款遊戲可在線遊玩`
                : lang === 'en'
                  ? `${props.pagination.total.toLocaleString()} games are currently available to play online.`
                  : lang === 'ja'
                    ? `現在、${props.pagination.total.toLocaleString()}本のゲームをオンラインで遊べます。`
                    : `本站现在拥有 ${props.pagination.total.toLocaleString()} 款游戏可在线游玩`}
            </p>
            <div className="desktop-daily-video-grid">
              {desktopHeroGames.slice(0, 3).map((game, index) => {
                const gameId = game.url_slug || game._id || ''
                const displayName = getHomeHeroGameName(game, lang)
                const wantedTimeMultiplier = index === 1 ? getHourlyDesktopWantedMultiplier(gameId, lang) : 10
                return (
                  <div className="min-w-0" key={gameId}>
                    <Link
                      className="desktop-daily-video-card group relative isolate"
                      {...gameCardPreviewHandlers}
                      onClick={() => markWantedFeaturedGame(gameId, wantedTimeMultiplier)}
                      params={{ gameId, locale: lang }}
                      search={{}}
                      to="/$locale/games/$gameId"
                    >
                      {index === 1 && game.game_video?.trim() ? (
                        <DeferredHeroVideo cover={getCachedImageUrl(game.game_cover, 720)} src={game.game_video} />
                      ) : (
                        <>
                          <img
                            alt={game.name || ''}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                            decoding="async"
                            fetchPriority="high"
                            src={getCachedImageUrl(game.game_cover || '', 720)}
                          />
                          <GameCardPreviewVideo src={game.game_video} />
                        </>
                      )}
                    </Link>
                    <div className="flex min-w-0 flex-col items-center gap-1 px-1 pt-3 text-center">
                      <strong className="w-full truncate text-sm font-semibold text-black" title={displayName}>{displayName}</strong>
                      <span className="text-xs text-black/55">{getPlatformLabel(game.platform || '', lang)}</span>
                      {index !== 1 && (
                        <button
                          className="mt-3 px-2 py-1 text-xs text-base-content/70 underline-offset-2 hover:underline focus-visible:underline"
                          type="button"
                          onClick={() => {
                            if (index === 0) setLeftHeroOffset(value => value + 1)
                            else setRightHeroOffset(value => value + 1)
                          }}
                        >{lang === 'en' ? 'Another game' : lang === 'zh-TW' ? '換一款' : lang === 'ja' ? '別のゲーム' : '换一款'}</button>
                      )}
                      {index === 1 ? <>
                        {desktopHeroGamePool.length > desktopHeroGames.length ? (
                          <button
                            className="mt-3 px-2 py-1 text-xs text-base-content/70 underline-offset-2 hover:underline focus-visible:underline"
                            onClick={() => setDesktopVideoBatch(selectNextHeroBatch(desktopHeroGamePool, desktopHeroGames, true))}
                            type="button"
                          >{shuffleLabel}</button>
                        ) : null}
                        <Link
                          className="mt-1 inline-flex items-center gap-3 rounded-full bg-black px-6 py-3 text-base font-normal text-white transition hover:bg-black/80 [&_.live-watch-eye]:h-[23px] [&_.live-watch-eye]:w-[34px] [&_.live-watch-pupil]:!bg-black"
                          params={{ locale: lang }}
                          to="/$locale/live"
                        >
                          <span aria-hidden="true" className="live-watch-eye border-white bg-white text-black">
                            <span className="live-watch-pupil" />
                          </span>
                          <span>{lang === 'en' ? 'See what others are playing right now?' : lang === 'zh-TW' ? '看看此時別人在玩什麼遊戲？' : lang === 'ja' ? '今、みんなは何を遊んでいる？' : '看此时别人在玩什么游戏？'}</span>
                          <b className="min-w-6 rounded-full bg-white/20 px-2 py-0.5 text-center text-sm font-semibold" aria-label={lang === 'en' ? `${liveRoomCount ?? 0} live rooms` : `当前${liveRoomCount ?? 0}个直播`}>{liveRoomCount ?? '—'}</b>
                        </Link>
                      </> : null}
                    </div>
                  </div>
                )
              })}
            </div>
            <DesktopConsoleSelector lang={lang} />
            <section className="desktop-home-popular-section">
              <p className="desktop-home-tagline">{getI18n(lang).layout.siteSlogan}</p>
              <h2 className="desktop-home-best-title">{lang === 'zh-TW' ? '熱門遊戲' : lang === 'en' ? 'Popular Games' : lang === 'ja' ? '人気ゲーム' : '热门游戏'}</h2>
              <p className="desktop-home-game-caption">
                {lang === 'zh-TW' ? '回到童年的快樂，想玩的都會有' : lang === 'en' ? 'Rediscover childhood joy — everything you want to play is here.' : lang === 'ja' ? '子どもの頃の楽しさへ。遊びたいゲームがここにある。' : '回到童年的快乐，想玩的都会有'}
              </p>
              <div className="desktop-daily-video-grid">
                {popularFeatureGames.map((game) => {
                  const gameId = getGameId(game)
                  const displayName = getHomeHeroGameName(game, lang)
                  return (
                    <div className="min-w-0" key={`popular-${gameId}`}>
                      <Link className="desktop-daily-video-card group relative isolate" {...gameCardPreviewHandlers} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">
                        <img alt={displayName} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" decoding="async" loading="lazy" src={getCachedImageUrl(game.game_cover, 480)} />
                        <GameCardPreviewVideo src={game.game_video} />
                      </Link>
                      <strong className="block w-full truncate px-1 pt-3 text-center text-sm font-semibold text-black" title={displayName}>{displayName}</strong>
                    </div>
                  )
                })}
              </div>
            </section>
            <section className="desktop-home-best-section">
              <p className="desktop-home-tagline">{getI18n(lang).layout.siteSlogan}</p>
              <DesktopBestTitle lang={lang} />
              <p className="desktop-home-game-caption">
                {lang === 'zh-TW' ? '回到童年的快樂，想玩的都會有' : lang === 'en' ? 'Rediscover childhood joy — everything you want to play is here.' : lang === 'ja' ? '子どもの頃の楽しさへ。遊びたいゲームがここにある。' : '回到童年的快乐，想玩的都会有'}
              </p>
              <div className="desktop-home-best-grid desktop-home-best-grid-eight">
                {dailyBestGames.map((game) => {
                  const gameId = game.url_slug || game._id || ''
                  return (
                    <Link className="desktop-daily-video-card group relative isolate" {...gameCardPreviewHandlers} key={`best-${gameId}`} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">
                      <img alt={game.name || ''} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" decoding="async" loading="lazy" src={getCachedImageUrl(game.game_cover, 480)} />
                      <GameCardPreviewVideo src={game.game_video} />
                    </Link>
                  )
                })}
              </div>
              <section className="desktop-home-latest-section">
                <p className="desktop-home-tagline">{getI18n(lang).layout.siteSlogan}</p>
                <h2 className="desktop-home-best-title">{getI18n(lang).layout.latestGames}</h2>
                <p className="desktop-home-game-caption">
                  {lang === 'zh-TW' ? '回到童年的快樂，想玩的都會有' : lang === 'en' ? 'Rediscover childhood joy — everything you want to play is here.' : lang === 'ja' ? '子どもの頃の楽しさへ。遊びたいゲームがここにある。' : '回到童年的快乐，想玩的都会有'}
                </p>
                <div className="desktop-home-best-grid desktop-home-best-grid-eight">
                  {visibleLatestGames.slice(0, 8).map((game) => {
                    const gameId = getGameId(game)
                    return (
                      <Link className="desktop-daily-video-card group relative isolate" {...gameCardPreviewHandlers} key={`latest-${gameId}`} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">
                        <img alt={game.name || ''} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" decoding="async" loading="lazy" src={getCachedImageUrl(game.game_cover, 480)} />
                        <GameCardPreviewVideo src={game.game_video} />
                      </Link>
                    )
                  })}
                </div>
              </section>
              <section className="desktop-home-mahjong-section">
                <p className="desktop-home-tagline">{getI18n(lang).layout.siteSlogan}</p>
                <h2 className="desktop-home-best-title">
                  {lang === 'zh-TW' ? '街機麻將' : lang === 'en' ? 'Arcade Mahjong' : lang === 'ja' ? 'アーケード麻雀' : '街机麻将'}
                </h2>
                <p className="desktop-home-game-caption">
                  {lang === 'zh-TW' ? '回到童年的快樂，想玩的都會有' : lang === 'en' ? 'Rediscover childhood joy — everything you want to play is here.' : lang === 'ja' ? '子どもの頃の楽しさへ。遊びたいゲームがここにある。' : '回到童年的快乐，想玩的都会有'}
                </p>
                <div className="desktop-home-best-grid desktop-home-best-grid-eight">
                  {HOME_MAHJONG_GAMES.map((game) => {
                    const gameId = getGameId(game)
                    return (
                      <Link className="desktop-daily-video-card group relative isolate" {...gameCardPreviewHandlers} key={`mahjong-${gameId}`} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">
                        <img alt={game.name || ''} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" decoding="async" loading="lazy" src={getCachedImageUrl(game.game_cover, 480)} />
                        <GameCardPreviewVideo src={game.game_video} />
                      </Link>
                    )
                  })}
                </div>
              </section>
            </section>
          </div>
        </div>
      </section>

      <div className="lg:hidden">
        <HomeMostPlayedGamesSection
          challengeCompleted={challengeCompleted}
          challengeReward={challengeReward}
          games={mobileVideoGames}
          isRandomGameLoading={isRandomGameLoading}
          lang={lang}
          mobile
          onRandomGame={showOneRandomGame}
          streakDays={streakDays}
          wantedTimeMultiplier={100}
        />
        <div className="flex flex-col items-center gap-1 px-4 pb-5">
          {mobileVideoPool.length > Math.min(mobileVideoGames.length, 3) ? (
            <button
              className="px-3 py-1 text-xs text-base-content/70 underline-offset-2 hover:underline focus-visible:underline"
              onClick={() => setMobileVideoGames(selectNextHeroBatch(mobileVideoPool, mobileVideoGames.slice(0, 3)))}
              type="button"
            >{shuffleLabel}</button>
          ) : null}
          <Link
            className="inline-flex max-w-full items-center justify-center gap-2 rounded-full bg-black px-4 py-2.5 text-sm font-normal text-white transition active:scale-[.98] [&_.live-watch-eye]:h-[18px] [&_.live-watch-eye]:w-[27px] [&_.live-watch-pupil]:!bg-black"
            params={{ locale: lang }}
            to="/$locale/live"
          >
            <span aria-hidden="true" className="live-watch-eye shrink-0 border-white bg-white text-black">
              <span className="live-watch-pupil" />
            </span>
            <span className="truncate">{lang === 'en' ? 'See what others are playing?' : lang === 'zh-TW' ? '看看此時別人在玩什麼？' : lang === 'ja' ? 'みんなは今、何を遊んでいる？' : '看此时别人在玩什么游戏？'}</span>
            <b className="min-w-5 shrink-0 rounded-full bg-white/20 px-1.5 py-0.5 text-center text-xs font-semibold" aria-label={lang === 'en' ? `${liveRoomCount ?? 0} live rooms` : `当前${liveRoomCount ?? 0}个直播`}>{liveRoomCount ?? '—'}</b>
          </Link>
        </div>
        <HomeLatestGamesRow games={visibleMobileLatestGames} lang={lang} />
        <HomeLatestGamesRow games={rankingRows.weekly} lang={lang} title={t.weeklyPopularGames} />
        <HomeLatestGamesRow games={rankingRows.rising} lang={lang} title={t.fastestGrowingGames} />
      </div>

      <nav
        aria-label={t.mobilePlatformNavigation}
        className="mx-3 border-y border-base-300 bg-base-100 px-1 sm:mx-4 lg:hidden"
      >
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto py-1.5">
          <button
            className={`btn btn-xs shrink-0 rounded-full border-0 px-2 text-[11px] ${showMobileRecent || filters.platform || filters.category || filters.query || filters.sort !== 'popular' ? 'btn-ghost text-base-content/65' : 'bg-base-content text-base-100'}`}
            onClick={() => {
              setShowMobileRecent(false)
              onHomeRecommendations()
            }}
            type="button"
          >
            {getI18n(lang).layout.allGames}
          </button>
          <button
            className={`btn btn-xs shrink-0 rounded-full border-0 px-3 ${showMobileRecent ? 'bg-base-content text-base-100' : 'btn-ghost text-base-content/65'}`}
            onClick={() => setShowMobileRecent(true)}
            type="button"
          >
            {t.recentlyPlayed}
          </button>
          {orderedPlatforms.map((platform) => (
            <button
              className={`btn btn-xs shrink-0 rounded-full border-0 px-3 ${filters.platform === platform.name ? 'bg-base-content text-base-100' : 'btn-ghost text-base-content/65'}`}
              key={platform.name}
              onClick={() => { setShowMobileRecent(false); onFilterChange('platform', platform.name) }}
              type="button"
            >
              {getPlatformLabel(platform.name, lang)}
            </button>
          ))}
        </div>
      </nav>

      <div className="lg:hidden">
        <GamesSection
          {...props}
          games={showMobileRecent ? mobileRecentGames : visibleHomeGames}
          gridClassName="game-mosaic-grid grid grid-flow-dense grid-cols-12 gap-2 sm:grid-cols-12"
          mobileItemLimit={36}
          page={showMobileRecent ? 1 : props.page}
          pages={showMobileRecent ? 1 : props.pages}
          pagination={
            showMobileRecent ? mobileRecentPagination : props.pagination
          }
          sectionClassName="flex w-full min-w-0 flex-col gap-1 px-3 py-1 sm:px-4"
          showHeader={false}
        />
      </div>

      {randomPopupGame ? (
        <RandomGameModal
          game={randomPopupGame}
          lang={lang}
          multiplier={randomPopupMultiplier}
          onClose={() => setRandomPopupGame(null)}
          onRandomAgain={showOneRandomGame}
        />
      ) : null}
    </div>
  )
}

function DesktopConsoleSelector({ lang }: { lang: HomeTemplateProps['lang'] }) {
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const node = container.current
    if (!node) return
    const scrollFromConsole = (event: MessageEvent) => {
      const frame = node.querySelector('iframe')
      if (event.origin !== window.location.origin || event.source !== frame?.contentWindow || event.data?.type !== 'home-console-scroll') return
      const delta = Number(event.data.deltaY)
      if (!Number.isFinite(delta)) return
      const factor = event.data.deltaMode === 1 ? 16 : event.data.deltaMode === 2 ? window.innerHeight : 1
      const rect = node.getBoundingClientRect()
      const topInset = 16
      const bottomInset = 16
      const fullyVisible = rect.top >= topInset - 2 && rect.bottom <= window.innerHeight - bottomInset + 2
      if (fullyVisible) {
        if (Math.abs(delta) > 2) frame?.contentWindow?.postMessage({ type: 'home-console-platform-wheel', direction: Math.sign(delta) }, window.location.origin)
        return
      }
      let distance = Math.max(-2000, Math.min(2000, delta * factor))
      if (distance > 0 && rect.bottom > window.innerHeight - bottomInset && rect.height <= window.innerHeight - topInset - bottomInset) {
        distance = Math.min(distance, rect.bottom - (window.innerHeight - bottomInset))
      } else if (distance < 0 && rect.top < topInset && rect.height <= window.innerHeight - topInset - bottomInset) {
        distance = Math.max(distance, rect.top - topInset)
      }
      window.scrollBy({ top: distance, behavior: 'instant' })
    }
    window.addEventListener('message', scrollFromConsole)
    const desktop = window.matchMedia('(min-width: 1024px)')
    const resize = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    resize.observe(node)
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && desktop.matches) setReady(true)
    }, { rootMargin: '200px' })
    observer.observe(node)
    const onViewport = () => { if (!desktop.matches) setReady(false); else { observer.unobserve(node); observer.observe(node) } }
    desktop.addEventListener('change', onViewport)
    return () => { window.removeEventListener('message', scrollFromConsole); resize.disconnect(); observer.disconnect(); desktop.removeEventListener('change', onViewport) }
  }, [])
  return <section id="home-console" className="mt-6 hidden min-w-0 self-stretch lg:block" style={{ width: 'calc(100% + 32px)', marginLeft: -16, scrollMarginTop: 16 }} aria-label={lang === 'en' ? 'Choose a console' : '选择主机'}>
    <div ref={container} className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-950" style={{ width: 'min(100%, calc((100dvh - 32px) * 16 / 9))', marginInline: 'auto', aspectRatio: '16 / 9' }}>
      {ready && width > 0 ? <iframe title={lang === 'en' ? 'Console selector' : '主机选择'} src={`/${lang}/PRO?embed=home`} width="1600" height="900" className="absolute left-0 top-0 origin-top-left border-0" style={{ width: 1600, height: 900, maxWidth: 'none', transform: `scale(${width / 1600})` }} loading="lazy" allow="fullscreen" /> : <div className="flex h-full items-center justify-center text-white/70">{lang === 'en' ? 'Console selector' : '主机选择'}</div>}
    </div>
  </section>
}

function DesktopGameWordmark({ lang, platforms }: { lang: HomeTemplateProps['lang']; platforms: string[] }) {
  const navigate = useNavigate()
  const openRandomPlatform = () => {
    const candidates = platforms.filter((platform) => platform.trim().length > 0)
    if (candidates.length === 0) {
      void navigate({ params: { locale: lang }, search: { platform: undefined }, to: '/$locale/PRO' })
      return
    }
    const platform = candidates[Math.floor(Math.random() * candidates.length)]
    void navigate({ params: { locale: lang }, search: { platform }, to: '/$locale/PRO' })
  }

  return (
    <h1 aria-label="G.A.M.E." className="rainbow-title hidden whitespace-nowrap text-[clamp(2rem,3.7vw,4rem)] font-bold leading-tight sm:flex">
      <span>G</span><Link aria-label={lang === 'en' ? 'Open Arcade games' : '进入街机游戏页面'} className="desktop-home-title-dot desktop-home-title-dot-link" params={{ locale: lang }} search={{}} to="/$locale/arcade" />
      <span>A</span><Link aria-label={lang === 'en' ? 'Open FC games' : '进入FC游戏页面'} className="desktop-home-title-dot desktop-home-title-dot-link" params={{ locale: lang, platformId: 'famicom' }} to="/$locale/platform/$platformId" />
      <span>M</span><button aria-label={lang === 'en' ? 'Open a random game platform' : '随机进入一个游戏平台'} className="desktop-home-title-dot desktop-home-title-dot-link" onClick={openRandomPlatform} type="button" />
      <span>E</span><DesktopProDot lang={lang} />
    </h1>
  )
}

function DesktopProDot({ lang }: { lang: HomeTemplateProps['lang'] }) {
  if (lang === 'ja') return <i className="desktop-home-title-dot" />
  return <Link aria-label={lang === 'en' ? 'Thrilling' : lang === 'zh-TW' ? '刺激' : '刺激'} className="desktop-home-title-dot desktop-home-title-dot-link desktop-pro-dot" params={{ locale: lang }} search={{ platform: undefined }} to="/$locale/PRO"><span aria-hidden="true">{lang === 'en' ? 'Thrilling' : '刺激'}</span></Link>
}

function DesktopBestTitle({ lang }: { lang: HomeTemplateProps['lang'] }) {
  return (
    <h2 className="desktop-home-best-title">
      {lang === 'zh-TW' ? '今日最佳' : lang === 'en' ? "Today's Best" : lang === 'ja' ? '今日のベスト' : '今日最佳'}
    </h2>
  )
}

const HOME_MAHJONG_GAMES: PublicGame[] = [
  {
    "name": "黄金牌",
    "url_slug": "huang-jin-pai-arcade-1991",
    "game_cover": "https://storage.ggemu.com/games/6b16678447faa39557f756c9/game_cover.jpg"
  },
  {
    "name": "天开眼",
    "url_slug": "tenkai-arcade-1999",
    "game_cover": "https://storage.ggemu.com/games/6aacc68a806bdbb48ec3c031/game_cover.jpg",
    "game_video": "https://storage.ggemu.com/games/6aacc68a806bdbb48ec3c031/game_video.mp4"
  },
  {
    "name": "电子基盘",
    "url_slug": "mahjong-denshi-kiban-html5-1981",
    "game_cover": "https://storage.ggemu.com/games/6aaccc97806bdbb48ec4231a/game_cover.jpg"
  },
  {
    "name": "超级大满贯 2",
    "url_slug": "mahjong-chao-ji-man-guan-2-arcade-2002",
    "game_cover": "https://storage.ggemu.com/games/6aad6993a27576390300f504/game_cover.jpg"
  },
  {
    "name": "双龙抢珠 3",
    "url_slug": "shuang-long-qiang-zhu-3-arcade-1999",
    "game_cover": "https://storage.ggemu.com/games/6ab00e04168f88a31a0646f5/game_cover.jpg"
  },
  {
    "name": "龙虎榜 2",
    "url_slug": "long-hu-bang-2-arcade-1996",
    "game_cover": "https://storage.ggemu.com/games/6aacd01a806bdbb48ec4591c/game_cover.jpg"
  },
  {
    "name": "泰山闯天关2",
    "url_slug": "tarzan-chuan-tian-guan-2-arcade-1998",
    "game_cover": "https://storage.ggemu.com/games/6aacbc27806bdbb48ec33379/game_cover.jpg"
  },
  {
    "name": "超级斗地主",
    "url_slug": "chao-ji-dou-di-zhu-arcade-2007",
    "game_cover": "https://storage.ggemu.com/games/6aad6889a27576390300e8a0/game_cover.jpg"
  }
]

function normalizeHomeGameName(value: string | undefined) {
  return (value ?? '').normalize('NFKC').toLowerCase().replaceAll(/\s+/g, '')
}

function isHiddenHomeGame(game: { _id?: string; id?: string; name?: string; url_slug?: string }) {
  const identity = [game.name, game.url_slug, game._id, game.id]
    .map(normalizeHomeGameName)
    .join('|')
  return identity.includes('美女天蚕变') || identity.includes('wownewfantasia')
}

const DAILY_CHALLENGE_STORAGE_KEY = 'game-adventure-daily-challenge'

type DailyChallengeProgress = {
  completedToday: boolean
  lastCompletedDate: string
  newlyCompleted: boolean
  streak: number
}

function readDailyChallengeProgress(): DailyChallengeProgress {
  const today = getLocalDateKey(new Date())

  try {
    const stored = window.localStorage.getItem(DAILY_CHALLENGE_STORAGE_KEY)
    const parsed = stored ? (JSON.parse(stored) as Partial<DailyChallengeProgress>) : null
    return {
      completedToday: parsed?.lastCompletedDate === today,
      lastCompletedDate: parsed?.lastCompletedDate ?? '',
      newlyCompleted: false,
      streak: Math.max(0, Number(parsed?.streak) || 0),
    }
  } catch {
    return { completedToday: false, lastCompletedDate: '', newlyCompleted: false, streak: 0 }
  }
}

function completeDailyChallenge(): DailyChallengeProgress {
  const current = readDailyChallengeProgress()
  if (current.completedToday) return current

  const now = new Date()
  const today = getLocalDateKey(now)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const streak = current.lastCompletedDate === getLocalDateKey(yesterday) ? current.streak + 1 : 1
  const next = { completedToday: true, lastCompletedDate: today, newlyCompleted: true, streak }

  try {
    window.localStorage.setItem(DAILY_CHALLENGE_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // The challenge still works for the current visit when storage is unavailable.
  }

  return next
}

function getLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getDailyChallengeReward(progress: DailyChallengeProgress) {
  if (progress.completedToday) return Math.max(1, progress.streak) * 10

  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  return progress.lastCompletedDate === getLocalDateKey(yesterday)
    ? (progress.streak + 1) * 10
    : 10
}

function RandomGameModal({
  game,
  lang,
  multiplier,
  onClose,
  onRandomAgain,
}: {
  game: PublicGame
  lang: HomeTemplateProps['lang']
  multiplier: number
  onClose: () => void
  onRandomAgain: () => void | Promise<void>
}) {
  const gameId = getGameId(game)
  const t = getI18n(lang).home
  const displayName = getHomeHeroGameName(game, lang)

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/65 p-4" role="presentation" onClick={onClose}>
      <section
        aria-label={t.randomGame}
        aria-modal="true"
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white text-black shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <figure className="relative aspect-[4/3] bg-base-200">
          {game.game_cover ? (
            <img alt={displayName} className="h-full w-full object-cover" src={getCachedImageUrl(game.game_cover, 720)} />
          ) : null}
          {game.platform ? (
            <span className="absolute bottom-3 right-3 rounded bg-black/70 px-2 py-1 text-xs text-white">
              {getPlatformLabel(game.platform, lang)}
            </span>
          ) : null}
          <button aria-label={t.close} className="btn btn-circle btn-sm absolute right-3 top-3" onClick={onClose} type="button">✕</button>
        </figure>
        <div className="bg-white p-4 text-black">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="min-w-0 truncate text-xl font-semibold">{displayName}</h3>
            <span className="flex shrink-0 items-center gap-1 text-sm font-black text-amber-600">
              <img alt="" aria-hidden="true" className="h-5 w-5 [image-rendering:pixelated]" src="/images/coin-rewards/pixel-reward-coin.webp" />
              ×{multiplier}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="btn btn-warning" onClick={onRandomAgain} type="button">{t.randomAgain}</button>
            <Link className="btn btn-primary" onClick={() => { markMiniRandomGame(gameId); setDailyGameCoinMultiplier(gameId, multiplier) }} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">{t.playNow}</Link>
          </div>
        </div>
      </section>
    </div>
  )
}

function pickWeightedRandomCoinMultiplier() {
  const choices = Math.random() < 0.8
    ? [
        { multiplier: 2, weight: 4 },
        { multiplier: 3, weight: 3 },
        { multiplier: 4, weight: 2 },
        { multiplier: 5, weight: 1 },
      ]
    : [
        { multiplier: 6, weight: 5 },
        { multiplier: 7, weight: 4 },
        { multiplier: 8, weight: 3 },
        { multiplier: 9, weight: 2 },
        { multiplier: 10, weight: 1 },
      ]
  const totalWeight = choices.reduce((sum, choice) => sum + choice.weight, 0)
  let draw = Math.random() * totalWeight

  for (const choice of choices) {
    draw -= choice.weight
    if (draw < 0) return choice.multiplier
  }

  return 2
}

function selectDailyBestGames(games: PublicGame[], limit: number) {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const dateKey = getLocalDateKey(yesterday)
  const uniqueGames = Array.from(
    new Map(games.map(game => [getGameId(game), game])).values(),
  ).filter(game => getGameId(game))

  return uniqueGames
    .sort((left, right) => (
      dailyGameScore(`${dateKey}:best:${getGameId(left)}`) -
      dailyGameScore(`${dateKey}:best:${getGameId(right)}`)
    ))
    .slice(0, limit)
}

const WEEKLY_VIDEO_CARD_HISTORY_KEY = 'game-adventure-weekly-video-card-history'
const RECENT_VIDEO_CARD_LIMIT = 84

type WeeklyVideoCardHistory = {
  recentIds: Array<string>
  selections: Record<string, Array<string>>
  weekKey: string
}

function selectDailyVideoGames(games: Array<PublicGame>, limit: number) {
  const today = new Date()
  const dayOfWeek = (today.getDay() + 6) % 7
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  weekStart.setDate(weekStart.getDate() - dayOfWeek)
  const weeklyKey = getLocalDateKey(weekStart)
  const todayKey = getLocalDateKey(today)
  const weeklyGames = dedupeVideoGames(games)
    .sort(
      (left, right) =>
        dailyGameScore(`${weeklyKey}:${getGameId(left)}`) -
        dailyGameScore(`${weeklyKey}:${getGameId(right)}`),
    )
  if (weeklyGames.length <= limit || typeof window === 'undefined') return weeklyGames.slice(0, limit)

  const history = readWeeklyVideoCardHistory()
  const isCurrentWeek = history?.weekKey === weeklyKey
  const selections = isCurrentWeek ? history.selections : {}
  const recentIds = isCurrentWeek
    ? history.recentIds
    : Array.from(new Set([...(history?.recentIds ?? []), ...Object.values(history?.selections ?? {}).flat()])).slice(-RECENT_VIDEO_CARD_LIMIT)
  const savedIds = selections[todayKey] ?? []
  const gamesById = new Map(weeklyGames.map((game) => [getGameId(game), game]))
  const savedGames = savedIds.map((id) => gamesById.get(id)).filter((game): game is PublicGame => Boolean(game))
  const usedThisWeek = new Set(Object.values(selections).flat())
  const unseenRecently = weeklyGames.filter((game) => {
    const id = getGameId(game)
    return !usedThisWeek.has(id) && !recentIds.includes(id)
  })
  const unseenThisWeek = weeklyGames.filter((game) => !usedThisWeek.has(getGameId(game)))
  const nextGames = [...savedGames]

  for (const candidates of [unseenRecently, unseenThisWeek, weeklyGames]) {
    for (const game of candidates) {
      if (nextGames.length >= limit) break
      if (!nextGames.some((item) => getGameId(item) === getGameId(game))) nextGames.push(game)
    }
  }

  if (nextGames.length > 0) {
    const nextSelections = { ...selections, [todayKey]: nextGames.map(getGameId) }
    saveWeeklyVideoCardHistory({ recentIds, selections: nextSelections, weekKey: weeklyKey })
  }

  return nextGames
}

function dedupeVideoGames(games: Array<PublicGame>) {
  const seen = new Set<string>()
  return games.filter((game) => {
    const id = getGameId(game)
    if (!id || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

function selectNextHeroBatch(pool: PublicGame[], current: PublicGame[], keepMiddleVideo = false) {
  const currentIds = new Set(current.map(getGameId))
  const shuffled = pool.map(game => ({ game, order: Math.random() }))
    .sort((left, right) => left.order - right.order)
    .map(({ game }) => game)
  const candidates = [
    ...shuffled.filter(game => !currentIds.has(getGameId(game))),
    ...shuffled.filter(game => currentIds.has(getGameId(game))),
  ]
  const middle = keepMiddleVideo ? candidates.find(game => Boolean(game.game_video?.trim())) : undefined
  if (!middle) return candidates.slice(0, 3)
  const batch = candidates.filter(game => game !== middle).slice(0, 2)
  batch.splice(1, 0, middle)
  return batch
}

function DeferredHeroVideo({ cover, src }: { cover: string; src: string }) {
  const [loadVideo, setLoadVideo] = useState(false)
  const [videoReady, setVideoReady] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setLoadVideo(true), 700)
    return () => window.clearTimeout(timer)
  }, [src])

  return <>
    <img
      alt=""
      className="h-full w-full object-cover"
      decoding="async"
      fetchPriority="high"
      src={cover}
    />
    {loadVideo ? <video
      autoPlay
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${videoReady ? 'opacity-100' : 'opacity-0'}`}
      loop
      muted
      playsInline
      poster={cover}
      preload="metadata"
      src={src}
      onCanPlay={() => setVideoReady(true)}
    /> : null}
  </>
}

function getShanghaiDateTimeKey(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    month: '2-digit',
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return { dayKey: `${values.year}-${values.month}-${values.day}`, hourKey: `${values.year}-${values.month}-${values.day}:${values.hour}` }
}

const gtaFeaturedGames: PublicGame[] = [
  {
    url_slug: 'grand-theft-auto-v-html5-2013',
    name: 'Grand Theft Auto V',
    platform: 'HTML5',
    game_cover: 'https://storage.ggemu.com/games/6b1ca45c816fad0d20e03453/game_cover.jpg',
  },
  {
    "url_slug": "grand-theft-auto-iii-html5-2001",
    "name": "Grand Theft Auto III",
    "platform": "HTML5",
    "game_cover": "https://storage.ggemu.com/games/6b189071c3ff3c885378b80a/game_cover.webp"
  },
  {
    "url_slug": "vice-city-html5-2002",
    "name": "GTA: Vice City",
    "platform": "HTML5",
    "game_cover": "https://storage.ggemu.com/games/6a28fe61ec40576a7a47667d/game_cover.jpg",
    "game_video": "https://storage.ggemu.com/games/6a28fe61ec40576a7a47667d/game_video.mp4"
  },
  {
    "url_slug": "san-andreas-html5-2004",
    "name": "GTA: San Andreas",
    "platform": "HTML5",
    "game_cover": "https://storage.ggemu.com/games/6b188499c3ff3c885377c474/game_cover.jpg"
  }
]

function selectHourlyDesktopHeroGames(
  allGames: Array<PublicGame>,
  videoGames: Array<PublicGame>,
  locale: string,
) {
  const uniqueGames = dedupeVideoGames(allGames)
  if (uniqueGames.length < 3) return uniqueGames

  const now = new Date()
  const { dayKey, hourKey } = getShanghaiDateTimeKey(now)
  const sideGames = [...uniqueGames].sort((left, right) => (
    dailyGameScore(`${dayKey}:desktop-side:${locale}:${getGameId(left)}`) -
    dailyGameScore(`${dayKey}:desktop-side:${locale}:${getGameId(right)}`)
  ))
  const leftGame = sideGames[0]
  const rightGame = sideGames.find(game => getGameId(game) !== getGameId(leftGame)) ?? sideGames[1]
  const sideIds = new Set([getGameId(leftGame), getGameId(rightGame)])
  const hourlyVideos = dedupeVideoGames(videoGames)
    .filter(game => Boolean(game.game_video?.trim()) && !sideIds.has(getGameId(game)))
    .sort((left, right) => (
      dailyGameScore(`${hourKey}:desktop-middle:${locale}:${getGameId(left)}`) -
      dailyGameScore(`${hourKey}:desktop-middle:${locale}:${getGameId(right)}`)
    ))
  const middleGame = hourlyVideos[0] ?? sideGames.find(game => Boolean(game.game_video?.trim()) && !sideIds.has(getGameId(game)))
  return middleGame ? [leftGame, middleGame, rightGame] : [leftGame, rightGame]
}

function placeRotatingMahjongGameFirst(
  heroGames: Array<PublicGame>,
  mahjongGames: Array<PublicGame>,
  locale: string,
  rotationSlot: number,
) {
  const candidates = dedupeVideoGames(mahjongGames).filter(game => getGameId(game))
  if (candidates.length === 0) return heroGames

  const dayKey = String(Math.floor(rotationSlot / 144))
  const dailyMahjongGame = [...candidates].sort((left, right) => (
    dailyGameScore(`${dayKey}:desktop-mahjong-hero:${locale}:${getGameId(left)}`) -
    dailyGameScore(`${dayKey}:desktop-mahjong-hero:${locale}:${getGameId(right)}`)
  ))[rotationSlot % candidates.length]
  const dailyGameId = getGameId(dailyMahjongGame)
  const hourlyVideoGame = heroGames[1]
  const hourlyVideoGameId = hourlyVideoGame ? getGameId(hourlyVideoGame) : ''

  return [
    dailyMahjongGame,
    ...(hourlyVideoGame && hourlyVideoGameId !== dailyGameId ? [hourlyVideoGame] : []),
    ...heroGames.filter((game) => {
      const gameId = getGameId(game)
      return gameId !== dailyGameId && gameId !== hourlyVideoGameId
    }),
  ].slice(0, 3)
}

function getHourlyDesktopWantedMultiplier(gameId: string, locale: string) {
  const multipliers = [20, 50, 100, 150, 200] as const
  const now = new Date()
  const { hourKey } = getShanghaiDateTimeKey(now)
  return multipliers[dailyGameScore(`${hourKey}:desktop-middle-multiplier:${locale}:${gameId}`) % multipliers.length]
}

function readWeeklyVideoCardHistory(): WeeklyVideoCardHistory | undefined {
  try {
    const value = window.localStorage.getItem(WEEKLY_VIDEO_CARD_HISTORY_KEY)
    const parsed = value ? JSON.parse(value) as Partial<WeeklyVideoCardHistory> : undefined
    if (!parsed || typeof parsed.weekKey !== 'string' || !parsed.selections || typeof parsed.selections !== 'object') return undefined
    return {
      recentIds: Array.isArray(parsed.recentIds) ? parsed.recentIds.filter((id): id is string => typeof id === 'string') : [],
      selections: parsed.selections as Record<string, Array<string>>,
      weekKey: parsed.weekKey,
    }
  } catch {
    return undefined
  }
}

function saveWeeklyVideoCardHistory(history: WeeklyVideoCardHistory) {
  try {
    window.localStorage.setItem(WEEKLY_VIDEO_CARD_HISTORY_KEY, JSON.stringify(history))
  } catch {
    // The deterministic weekly ordering remains available without local storage.
  }
}

function dailyGameScore(value: string) {
  let hash = 2166136261

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

function getGameId(game: PublicGame) {
  return game.url_slug?.trim() || game._id?.trim() || ''
}

function isKof97PlusGame(game: PublicGame) {
  const gameId = getGameId(game).toLowerCase()
  const name = (game.name || '').replace(/[\s·・_-]+/g, '').toLowerCase()
  return gameId === 'the-king-of-fighters-97-plus-arcade-1997'
    || name.includes('拳皇97大蛇版')
    || name.includes("thekingofthefighters'97plus")
}

function getMobileModeLabels(lang: HomeTemplateProps['lang']) {
  if (lang === 'zh-TW') return { arcade: '街機模式', famicom: '小霸王模式', gba: 'GBA模式', web: '網頁模式', coin: '段位遊戲', mahjong: '一些經典的老遊戲' }
  if (lang === 'en') return { arcade: 'Arcade Mode', famicom: 'Famicom Mode', gba: 'GBA Mode', web: 'Web Mode', coin: 'Rank Games', mahjong: 'Classic Games' }
  if (lang === 'ja') return { arcade: 'アーケードモード', famicom: 'FCモード', gba: 'GBAモード', web: 'ウェブモード', coin: 'ランクゲーム', mahjong: '懐かしのゲーム' }
  return { arcade: '街机模式', famicom: '小霸王模式', gba: 'GBA模式', web: '网页模式', coin: '段位游戏', mahjong: '一些经典的老游戏' }
}

function modeCopyLabel(lang: HomeTemplateProps['lang']) {
  if (lang === 'zh-TW') return '遊戲模式'
  if (lang === 'en') return 'Game modes'
  if (lang === 'ja') return 'ゲームモード'
  return '游戏模式'
}

function orderHomePlatforms<T extends { name: string }>(platforms: Array<T>) {
  const normalizedName = (platform: T) => platform.name.trim().toLowerCase()
  const byName = new Map(platforms.map((platform) => [normalizedName(platform), platform]))
  const arcade = byName.get('arcade')
  const famicom = byName.get('famicom')
  const gba = byName.get('game boy advance')
  const atari = byName.get('atari jaguar')
  const movedNames = new Set(
    [arcade, famicom, gba, atari]
      .filter((platform): platform is T => Boolean(platform))
      .map(normalizedName),
  )
  const remaining = platforms.filter(
    (platform) => !movedNames.has(normalizedName(platform)),
  )
  const arcadeIndex = arcade
    ? platforms.findIndex((platform) => normalizedName(platform) === 'arcade')
    : -1
  const insertionIndex =
    arcadeIndex >= 0
      ? platforms
          .slice(0, arcadeIndex)
          .filter((platform) => !movedNames.has(normalizedName(platform))).length
      : 0

  remaining.splice(
    insertionIndex,
    0,
    ...[arcade, famicom, gba].filter(
      (platform): platform is T => Boolean(platform),
    ),
  )

  if (atari) {
    remaining.push(atari)
  }

  return remaining
}

export function MobileQuickLinks({ lang }: { lang: HomeTemplateProps['lang'] }) {
  const t = getI18n(lang).home
  const [mobileFriendsOpen, setMobileFriendsOpen] = useState(false)
  const paidLink = (resourceId: string, cost = 10) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!confirmResourceDownload(lang, cost)) {
      event.preventDefault()
      return
    }
    if (unlockPaidResource(resourceId, cost)) return
    event.preventDefault()
    window.alert(getMobileResourceCoinCopy(lang))
  }

  return (
    <section className="px-4 pb-4 sm:px-6 lg:hidden">
      <div className="rounded-2xl bg-base-100 p-3">
        <Link
          className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 font-medium hover:bg-base-200"
          params={{ locale: lang }}
          search={{}}
          to="/$locale/play-my-rom"
        >
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-base-200">
            <i className="ri-cpu-line" />
          </span>
          {t.superEmulator}
        </Link>

        <details open>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 font-medium hover:bg-base-200">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-base-200">
              <i className="ri-gift-line" />
            </span>
            <span className="flex-1 whitespace-nowrap">{t.usefulResources}</span>
            <span className="inline-flex h-3.5 shrink-0 items-center rounded bg-red-500 px-1 text-[8px] font-bold leading-none text-white">HOT</span>
            <i className="ri-arrow-down-s-line" />
          </summary>
          <ul className="menu menu-sm ml-11">
            <li>
              <a href="https://www.kdocs.cn/l/coH3Z1VLgop3" onClick={paidLink('psp-library', 20)} rel="noreferrer" target="_blank">
                {t.pspLibrary} · 20
              </a>
            </li>
            <li>
              <a href="https://www.kdocs.cn/l/cl536kMzB2WN" onClick={paidLink('psv-library', 20)} rel="noreferrer" target="_blank">
                {t.psvLibrary} · 20
              </a>
            </li>
            <li>
              <a href="https://www.kdocs.cn/l/cs8H4NUI4lC4" onClick={paidLink('switch-library', 20)} rel="noreferrer" target="_blank">
                {t.switchLibrary} · 20
              </a>
            </li>
            <li>
              <a
                href="https://www.kdocs.cn/etapps/query/q/zPCu5XAr?share_origin=re_share_conditionshome"
                onClick={paidLink('arcade-library', 20)}
                rel="noreferrer"
                target="_blank"
              >
                {t.arcadeLibrary} · 20
              </a>
            </li>
            <li>
              <a href="https://kdocs.cn/l/cqE4v1WZxdnc" onClick={paidLink('popular-library', 50)} rel="noreferrer" target="_blank">
                {t.popularGameLibrary} · 50
              </a>
            </li>
            <li>
              <a href="https://www.kdocs.cn/l/cn3lNtXTnq5W" onClick={paidLink('mahjong-slots', 50)} rel="noreferrer" target="_blank">
                {t.mahjongSlots} · 50
              </a>
            </li>
          </ul>
        </details>

        <details onToggle={event => setMobileFriendsOpen(event.currentTarget.open)} open={mobileFriendsOpen}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-2.5 font-medium hover:bg-base-200">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-base-200">
              <i className="ri-user-add-line" />
            </span>
            <span className="flex-1">{t.findFriends}</span>
            <i className="ri-arrow-down-s-line" />
          </summary>
          <div className="ml-11 grid grid-cols-2 gap-3 p-2">
            <details className="rounded-xl bg-base-200 p-2">
              <summary className="cursor-pointer list-none text-center text-sm font-medium">
                <i className="ri-wechat-fill mr-1 text-[#07c160]" />
                {t.wechat}
              </summary>
              {mobileFriendsOpen ? <img
                alt={t.wechatQrAlt}
                className="mt-2 w-full rounded-lg bg-white object-contain"
                decoding="async"
                loading="lazy"
                src="/wechat-qr.png"
              /> : null}
            </details>
            <details className="rounded-xl bg-base-200 p-2">
              <summary className="cursor-pointer list-none text-center text-sm font-medium">
                <i className="ri-qq-fill mr-1" />
                QQ
              </summary>
              {mobileFriendsOpen ? <img
                alt={t.qqQrAlt}
                className="mt-2 w-full rounded-lg object-contain"
                decoding="async"
                loading="lazy"
                src="/qq-qr.jpg"
              /> : null}
            </details>
          </div>
        </details>
      </div>
    </section>
  )
}

function getMobileResourceCoinCopy(lang: HomeTemplateProps['lang']) {
  if (lang === 'zh-CN') return '余额不足。游戏币随处可见，玩游戏、看别人玩都可获得。'
  if (lang === 'zh-TW') return '餘額不足。遊戲幣隨處可見，玩遊戲、看別人玩都可獲得。'
  if (lang === 'ja') return 'コイン残高が不足しています。ゲームや視聴でコインを獲得できます。'
  return 'Not enough coins. Play games or watch others play to earn more.'
}
