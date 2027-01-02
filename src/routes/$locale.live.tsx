import {
  Link,
  Outlet,
  createFileRoute,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useCallback, useEffect, useRef, useState } from 'react'

import { SiteLayout } from '#/components/site-layout'
import { addCoinBalance, readCoinBalance } from '#/lib/coin-wallet'
import {
  searchLiveRooms,
  type Locale,
  type PublicLiveRoom,
} from '#/lib/ggemu'
import { getI18n, normalizeLocale } from '#/lib/i18n'
import { getPlatformLabel } from '#/lib/platform-label'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'
import { siteConfig } from '#/lib/site-config'
import { useCurrentSiteTheme } from '#/lib/use-site-theme'

const LIVE_ROOM_PAGE_SIZE = 24
const LIVE_ROOM_REFRESH_INTERVAL = 10_000
const LIVE_COIN_INTERVAL_MS = 60_000

type LiveRoomSearch = {
  page?: number
}

function normalizeSearchPage(value: unknown) {
  const page = Number(value)

  return Number.isInteger(page) && page > 0 ? page : 1
}

function validateLiveRoomSearch(
  search: Record<string, unknown>,
): LiveRoomSearch {
  const page = normalizeSearchPage(search.page)

  return page > 1 ? { page } : {}
}

export const Route = createFileRoute('/$locale/live')({
  validateSearch: validateLiveRoomSearch,
  loaderDeps: ({ search }) => ({
    page: normalizeSearchPage(search.page),
  }),
  loader: async ({ deps: { page }, params }) => {
    const [seoOrigin, result] = await Promise.all([
      getSeoOrigin(),
      searchLiveRooms({
        data: {
          locale: normalizeLocale(params.locale),
          limit: LIVE_ROOM_PAGE_SIZE,
          page,
        },
      }),
    ])

    return {
      ...result,
      seoOrigin,
    }
  },
  head: ({ loaderData, params }) => {
    const locale = normalizeLocale(params.locale)
    const t = getI18n(locale).live

    return {
      links: loaderData?.seoOrigin
        ? getLocalizedSeoLinks({
            locale,
            origin: loaderData.seoOrigin,
            path: '/live',
          })
        : undefined,
      meta: [
        { title: t.title },
        { name: 'description', content: t.description },
      ],
    }
  },
  errorComponent: LiveRoomError,
  component: LiveRoomListPage,
})

function LiveRoomListPage() {
  const initialResult = Route.useLoaderData()
  const runSearch = useServerFn(searchLiveRooms)
  const { locale } = Route.useParams()
  const { page = 1 } = Route.useSearch()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const lang = normalizeLocale(locale)
  const t = getI18n(lang).live
  const [result, setResult] = useState(initialResult)
  const [activeRoom, setActiveRoom] = useState<PublicLiveRoom | null>(null)
  const closeActiveRoom = useCallback(() => setActiveRoom(null), [])
  const { rooms, pagination } = result
  const pages = Math.max(pagination.pages, 1)

  useEffect(() => {
    setResult(initialResult)
  }, [initialResult])

  useEffect(() => {
    let isDisposed = false
    let isRequesting = false

    async function refreshRooms() {
      if (isRequesting) {
        return
      }

      isRequesting = true

      try {
        const nextResult = await runSearch({
          data: {
            locale: lang,
            limit: LIVE_ROOM_PAGE_SIZE,
            page,
          },
        })

        if (!isDisposed) {
          setResult((current) => ({ ...current, ...nextResult }))
        }
      } catch {
        // Keep the last successful result.
      } finally {
        isRequesting = false
      }
    }

    const intervalId = window.setInterval(
      refreshRooms,
      LIVE_ROOM_REFRESH_INTERVAL,
    )

    return () => {
      isDisposed = true
      window.clearInterval(intervalId)
    }
  }, [lang, page, runSearch])

  if (pathname !== `/${locale}/live`) {
    return <Outlet />
  }

  return (
    <SiteLayout locale={lang}>
      <section className="border-b border-base-300 bg-base-100">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-error">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-error opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-error" />
            </span>
            {t.eyebrow}
          </div>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">
            {t.title}
          </h1>
          <p className="mt-5 max-w-3xl text-base leading-7 text-base-content/70">
            {t.subtitle}
          </p>
          <p className="mt-4 text-sm font-medium text-base-content/55">
            {t.total.replace('{total}', String(pagination.total))}
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {rooms.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {rooms.map((room) => (
              <LiveRoomCard
                key={room.roomId}
                lang={lang}
                onOpen={setActiveRoom}
                room={room}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-box border border-base-300 bg-base-100 p-10 text-center">
            <i className="ri-live-line text-4xl text-base-content/35" />
            <p className="mt-3 text-base-content/65">{t.empty}</p>
          </div>
        )}

        {pages > 1 ? (
          <nav
            aria-label={t.page
              .replace('{page}', String(pagination.page))
              .replace('{pages}', String(pages))}
            className="mt-10 flex items-center justify-center gap-4"
          >
            {pagination.page > 1 ? (
              <Link
                className="btn btn-outline btn-sm"
                params={{ locale: lang }}
                search={
                  pagination.page > 2 ? { page: pagination.page - 1 } : {}
                }
                to="/$locale/live"
              >
                <i className="ri-arrow-left-line" />
                {t.previous}
              </Link>
            ) : (
              <span className="btn btn-outline btn-sm btn-disabled">
                <i className="ri-arrow-left-line" />
                {t.previous}
              </span>
            )}

            <span className="text-sm text-base-content/60">
              {t.page
                .replace('{page}', String(pagination.page))
                .replace('{pages}', String(pages))}
            </span>

            {pagination.page < pages ? (
              <Link
                className="btn btn-outline btn-sm"
                params={{ locale: lang }}
                search={{ page: pagination.page + 1 }}
                to="/$locale/live"
              >
                {t.next}
                <i className="ri-arrow-right-line" />
              </Link>
            ) : (
              <span className="btn btn-outline btn-sm btn-disabled">
                {t.next}
                <i className="ri-arrow-right-line" />
              </span>
            )}
          </nav>
        ) : null}
      </section>

      {activeRoom ? (
        <LiveRoomPlayerModal
          lang={lang}
          onClose={closeActiveRoom}
          room={activeRoom}
        />
      ) : null}
    </SiteLayout>
  )
}

function LiveRoomCard({
  lang,
  onOpen,
  room,
}: {
  lang: Locale
  onOpen: (room: PublicLiveRoom) => void
  room: PublicLiveRoom
}) {
  const t = getI18n(lang).live
  const labels = {
    en: { country: 'Country', platform: 'Platform', unknown: 'Unknown', play: 'Play this game' },
    ja: { country: '国', platform: '機種', unknown: '不明', play: 'このゲームで遊ぶ' },
    'zh-CN': { country: '国家', platform: '平台', unknown: '未知', play: '我也要玩' },
    'zh-TW': { country: '國家', platform: '平台', unknown: '未知', play: '我也要玩' },
  }[lang]
  const country = room.country?.trim()
  const countryName = country && /^[a-z]{2}$/i.test(country)
    ? new Intl.DisplayNames([lang], { type: 'region' }).of(country.toUpperCase())
    : country
  const gameId = room.game.url_slug || room.game._id

  return (
    <article className="group min-w-0 overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-sm transition duration-200 hover:border-error/40 hover:shadow-lg">
    <button
      aria-label={`${t.watchLive}: ${room.game.name}`}
      className="block w-full text-left"
      onClick={() => onOpen(room)}
      type="button"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-base-300">
        <img
          alt={room.game.name}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          loading="lazy"
          src={room.game.game_cover}
        />
        <span className="badge badge-error absolute left-3 top-3 gap-1 font-semibold text-error-content">
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
          LIVE
        </span>
      </div>

      <div className="p-3 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-sm font-semibold leading-snug sm:text-lg">
              {room.game.name}
            </h2>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-base-content/65 sm:text-sm">
              <span>{labels.country} · {countryName || labels.unknown}</span>
              <span>{labels.platform} · {room.game.platform ? getPlatformLabel(room.game.platform, lang) : labels.unknown}</span>
            </div>
          </div>
          <i className="ri-arrow-right-up-line shrink-0 text-xl text-base-content/35 transition group-hover:text-error" />
        </div>

      </div>
    </button>
    {gameId ? (
      <div className="px-3 pb-3 sm:px-5 sm:pb-5">
        <Link className="btn btn-primary btn-sm" params={{ gameId, locale: lang }} to="/$locale/games/$gameId">
          <i className="ri-play-fill" aria-hidden="true" />
          {labels.play}
        </Link>
      </div>
    ) : null}
    </article>
  )
}

function LiveRoomPlayerModal({
  lang,
  onClose,
  room,
}: {
  lang: Locale
  onClose: () => void
  room: PublicLiveRoom
}) {
  const t = getI18n(lang).live
  const theme = useCurrentSiteTheme()
  const embedSrc = buildLiveRoomEmbedUrl(lang, room.roomId, theme)
  const gameId = room.game.url_slug || room.game._id
  const coinLabels = getLiveCoinLabels(lang)
  const [settlement, setSettlement] = useState<LiveCoinSettlement | null>(null)
  const awardedCoinsRef = useRef(0)
  const sessionCoinsRef = useRef(0)
  const watchStartedAtRef = useRef(Date.now())
  const closeTimerRef = useRef<number | null>(null)

  const collectDueLiveCoins = useCallback(() => {
    const watchedTime = Date.now() - watchStartedAtRef.current
    const earnedCoins = Math.floor(watchedTime / LIVE_COIN_INTERVAL_MS)
    const newCoins = Math.max(0, earnedCoins - awardedCoinsRef.current)

    if (newCoins > 0) {
      sessionCoinsRef.current += addStoredLiveCoins(newCoins)
      awardedCoinsRef.current = earnedCoins
    }

    return {
      coins: sessionCoinsRef.current,
      minutes: Math.max(1, Math.ceil(watchedTime / 60_000)),
    }
  }, [])

  const settleAndClose = useCallback(() => {
    if (closeTimerRef.current !== null) return

    setSettlement(collectDueLiveCoins())
    closeTimerRef.current = window.setTimeout(onClose, 2_200)
  }, [collectDueLiveCoins, onClose])

  useEffect(() => {
    if (settlement) return

    const timer = window.setInterval(collectDueLiveCoins, 1_000)
    return () => window.clearInterval(timer)
  }, [collectDueLiveCoins, settlement])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement

    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        settleAndClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
      }

      if (previousFocus instanceof HTMLElement) {
        previousFocus.focus()
      }
    }
  }, [settleAndClose])

  return (
    <div
      aria-label={`${t.watchLive}: ${room.game.name}`}
      aria-modal="true"
      className="fixed inset-0 z-[100] grid place-items-center bg-black/75 p-2 backdrop-blur-sm sm:p-6 lg:p-10"
      role="dialog"
    >
      <section className="flex h-full max-h-[900px] w-full max-w-[1500px] flex-col overflow-hidden rounded-lg border border-base-300 bg-base-100 shadow-2xl sm:rounded-xl">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-base-300 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-error opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-error" />
            </span>
            <h2 className="min-w-0 truncate font-semibold">{room.game.name}</h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              className="btn btn-primary btn-xs shrink-0 sm:btn-sm"
              params={{ gameId, locale: lang }}
              to="/$locale/games/$gameId"
            >
              <i className="ri-play-fill" />
              Play Game
            </Link>

            <button
              aria-label={t.closePlayer}
              className="btn btn-circle btn-ghost btn-sm shrink-0"
              onClick={settleAndClose}
              title={t.closePlayer}
              type="button"
            >
              <i className="ri-close-line text-xl" />
            </button>
          </div>
        </header>

        <div className="relative min-h-0 flex-1 bg-black">
          <div className="absolute inset-0 grid place-items-center text-white/70">
            <span className="loading loading-spinner loading-lg" />
          </div>

          <iframe
            allow="autoplay; gamepad; fullscreen"
            allowFullScreen
            className="relative z-10 h-full w-full border-0 bg-black"
            src={embedSrc}
            title={room.game.name}
          />
        </div>
      </section>
      {settlement ? (
        <aside
          aria-live="polite"
          className="coin-reward-pop pointer-events-none fixed inset-0 z-[120] grid place-items-center p-4"
        >
          <div className="flex items-center gap-3 rounded-2xl border border-yellow-300/40 bg-black/90 px-5 py-4 text-white shadow-2xl backdrop-blur-sm">
            <img
              alt=""
              aria-hidden="true"
              className="h-14 w-14 object-contain [image-rendering:pixelated]"
              src="/images/coin-rewards/pixel-reward-coin.webp"
            />
            <div className="whitespace-nowrap">
              <p className="text-xs text-white/60">{coinLabels.settlement}</p>
              <p className="mt-0.5 text-xl font-black text-yellow-300">
                +{settlement.coins} {coinLabels.coins}
              </p>
              <p className="mt-0.5 text-xs text-white/70">
                {coinLabels.minutes.replace('{minutes}', String(settlement.minutes))}
              </p>
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  )
}

type LiveCoinSettlement = {
  coins: number
  minutes: number
}

function addStoredLiveCoins(amount: number) {
  const before = readCoinBalance()
  return Math.max(0, addCoinBalance(amount) - before)
}

function getLiveCoinLabels(locale: Locale) {
  if (locale === 'zh-CN') {
    return { coins: '游戏币', minutes: '本次观看 {minutes} 分钟', settlement: '直播观看结算' }
  }
  if (locale === 'zh-TW') {
    return { coins: '遊戲幣', minutes: '本次觀看 {minutes} 分鐘', settlement: '直播觀看結算' }
  }
  if (locale === 'ja') {
    return { coins: 'コイン', minutes: '今回の視聴：{minutes}分', settlement: 'ライブ視聴精算' }
  }
  return { coins: 'coins', minutes: 'Watched {minutes} minutes', settlement: 'Live viewing summary' }
}

function buildLiveRoomEmbedUrl(locale: Locale, roomId: string, theme: string) {
  const params = new URLSearchParams({
    embed: '1',
    r: siteConfig.GGEMU_REFCODE,
    theme,
  })

  return `https://ggemu.com/${locale}/playing/${encodeURIComponent(roomId)}?${params}`
}

function LiveRoomError() {
  const router = useRouter()
  const { locale } = Route.useParams()
  const lang = normalizeLocale(locale)
  const t = getI18n(lang).live

  return (
    <SiteLayout locale={lang}>
      <section className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-6 lg:px-8">
        <i className="ri-signal-wifi-error-line text-5xl text-error" />
        <p className="mx-auto mt-4 max-w-lg text-base-content/70">{t.error}</p>
        <button
          className="btn btn-primary mt-6"
          onClick={() => router.invalidate()}
          type="button"
        >
          <i className="ri-refresh-line" />
          {t.retry}
        </button>
      </section>
    </SiteLayout>
  )
}
