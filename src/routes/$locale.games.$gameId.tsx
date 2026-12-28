import { newMu } from '#/lib/online-games'
import { PriorityGameOverview } from '#/components/priority-game-overview'
import { GameDownloadGate } from '#/components/library-collection-gate'
import {
  Await,
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useRouterState,
} from '@tanstack/react-router'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'

import {
  GameCardPreviewVideo,
  gameCardPreviewHandlers,
} from '#/components/game-card-preview'
import { SiteLayout } from '#/components/site-layout'
import { GameFavoriteButton } from '#/components/game-favorite-button'
import { Kof97PlusIntroduction } from '#/components/kof97-plus-introduction'
import { Kof97Introduction } from '#/components/kof97-introduction'
import { GameComments } from '#/components/game-comments'
import { ClassicGtaIntroduction } from '#/components/classic-gta-introduction'
import { ViceCityIntroduction } from '#/components/vice-city-introduction'
import { ContraNesIntroduction } from '#/components/contra-nes-introduction'
import { SuperGrandSlam2Introduction } from '#/components/super-grand-slam-2-introduction'
import { ElectronicBoardIntroduction } from '#/components/electronic-board-introduction'
import { TianKaiYanIntroduction } from '#/components/tian-kai-yan-introduction'
import { CelebrityMahjongIntroduction } from '#/components/celebrity-mahjong-introduction'
import { LuckyFullHouseIntroduction } from '#/components/lucky-full-house-introduction'
import { ArcadeGameIntroduction } from '#/components/arcade-game-introduction'
import { saveRecentPlayedGame } from '#/components/home/recent-played-games'
import { getGameCardDisplayName, getHomeHeroGameName } from '#/lib/game-display-name'
import { getGameDetailReturnUrl } from '#/lib/game-detail-return'
import {
  applyChineseGameGuide,
  getChineseGameGuide,
  type ChineseGameGuide,
} from '#/lib/chinese-game-guides'
import {
  getCoinModeGameMinimumBalance,
  getCoinModeGameRequiredRank,
  getGameDetailPageData,
  getRelatedGamePageData,
  type Locale,
  type PublicGame,
} from '#/lib/ggemu'
import {
  buildGameDetailSeo,
  getGameDetailFaqs,
  getI18n,
  normalizeLocale,
} from '#/lib/i18n'
import { getAlternateLinksFromCanonical } from '#/lib/seo'
import { getPlatformLabel } from '#/lib/platform-label'
import { consumeRandomGameCoinMultiplier, hasCoinRank, markGamePlayStarted } from '#/lib/coin-wallet'
import { requestMemberLogin, useMemberSession } from '#/lib/member-client'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type InstallPromptWindow = Window & {
  __GGEMU_INSTALL_PROMPT__?: BeforeInstallPromptEvent | null
}

const defaultManifestHref = '/manifest.webmanifest'
const SHOW_EXTENDED_GAME_DETAILS = false

function getRankGameCopy(locale: Locale, rank: 'bronze' | 'silver' | 'gold' | 'platinum') {
  const names = rank === 'platinum' ? ['铂金', '鉑金', 'Platinum', 'プラチナ'] : rank === 'gold' ? ['黄金', '黃金', 'Gold', 'ゴールド'] : rank === 'silver' ? ['白银', '白銀', 'Silver', 'シルバー'] : ['青铜', '青銅', 'Bronze', 'ブロンズ']
  const name = locale === 'zh-TW' ? names[1] : locale === 'en' ? names[2] : locale === 'ja' ? names[3] : names[0]
  if (locale === 'zh-TW') return { label: `${name}段位`, insufficient: `需要達到${name}段位才可以開始遊戲。` }
  if (locale === 'en') return { label: `${name} rank`, insufficient: `${name} rank is required to start this game.` }
  if (locale === 'ja') return { label: `${name}ランク`, insufficient: `このゲームを始めるには${name}ランクが必要です。` }
  return { label: `${name}段位`, insufficient: `需要达到${name}段位才可以开始游戏。` }
}

export const Route = createFileRoute('/$locale/games/$gameId')({
  headers: () => ({
    'Cache-Control': 'public, max-age=60, s-maxage=1800, stale-while-revalidate=86400',
  }),
  beforeLoad: ({ location, params }) => {
    if (params.gameId === 'jie-ji-shui-hu-zhuan-html5-1997' || params.gameId === '6b2ae60c57d8feff7dcdcf6d') {
      throw redirect({ href: '/arcade-shuihu/index.html', replace: true })
    }
    if (params.gameId === 'shu-zi-le-yuan-html5-2008' || params.gameId === '6b29026b0e4e832395c6a24d') {
      throw redirect({ href: '/arcade-iqblocka/index.html', replace: true })
    }
    if (params.gameId === 'coin-ougonhai') {
      throw redirect({ to: '/$locale/games/$gameId', params: { locale: params.locale, gameId: 'huang-jin-pai-arcade-1991' }, replace: true })
    }
    if (location.pathname.endsWith('/play') || !location.searchStr) {
      return
    }

    throw redirect({
      params,
      replace: true,
      to: '/$locale/games/$gameId',
    })
  },
  loader: async ({ params }) => {
    const locale = normalizeLocale(params.locale)
    const detail = await getGameDetailPageData({
      data: { id: params.gameId, locale },
    })
    const currentId = getGameRouteId(detail.game) || params.gameId
    const chineseGuide = locale === 'zh-CN' ? getChineseGameGuide(detail.game) : undefined
    const localizedGame = locale === 'en' && currentId === 'kartrider-html5-2026'
      ? { ...detail.game, name: 'KartRider', keywords: 'KartRider, PopKart, KartRider online, kart racing, drifting' }
      : applyChineseGameGuide(detail.game, chineseGuide)

    return {
      ...detail,
      chineseGuide,
      game: {
        ...localizedGame,
        ...(currentId === newMu.id ? { game_cover: newMu.cover } : {}),
        name: getHomeHeroGameName(localizedGame, locale),
      },
      relatedGamesPromise: getRelatedGamePageData({
        data: {
          category: detail.game.categories?.[0],
          currentId,
          platform: detail.game.platform,
        },
      }),
    }
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) {
      return {}
    }

    const { canonicalUrl, game } = loaderData
    const locale = normalizeLocale(params.locale)
    const seo = buildGameDetailSeo(game, locale)
    const image = game.game_cover
    const faqItems = getGameDetailFaqs(game, locale)
    const playPath = buildGamePlayPath(locale, params.gameId)
    const structuredData = buildGameStructuredData({
      canonicalUrl,
      faqItems,
      game,
      locale,
      seo,
    })

    return {
      links: [
        { rel: 'preconnect', href: 'https://ggemu.com' },
        { rel: 'dns-prefetch', href: 'https://ggemu.com' },
        { rel: 'preconnect', href: 'https://storage.ggemu.com' },
        { rel: 'dns-prefetch', href: 'https://storage.ggemu.com' },
        { rel: 'canonical', href: canonicalUrl },
        {
          rel: 'manifest',
          href: buildGameManifestHref({
            description: seo.description,
            name: game.name,
            startUrl: playPath,
          }),
        },
        ...getAlternateLinksFromCanonical(canonicalUrl),
      ],
      meta: [
        { title: seo.title },
        { name: 'description', content: seo.description },
        { name: 'keywords', content: seo.keywords },
        { property: 'og:title', content: seo.title },
        { property: 'og:description', content: seo.description },
        { property: 'og:type', content: 'website' },
        { property: 'og:url', content: canonicalUrl },
        { property: 'og:locale', content: toOpenGraphLocale(locale) },
        ...(image ? [{ property: 'og:image', content: image }] : []),
        { name: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
        { name: 'twitter:title', content: seo.title },
        { name: 'twitter:description', content: seo.description },
        ...(image ? [{ name: 'twitter:image', content: image }] : []),
      ],
      scripts: [
        {
          type: 'application/ld+json',
          children: serializeJsonLd(structuredData),
        },
      ],
    }
  },
  component: LocalizedGameDetailPage,
})

function getGameRouteId(game: PublicGame) {
  return game.url_slug?.trim() || game._id?.trim() || ''
}

function buildGamePlayPath(locale: Locale, gameId: string) {
  return `/${locale}/games/${encodeURIComponent(gameId)}/play`
}

function buildGameManifestHref({
  description,
  name,
  startUrl,
}: {
  description: string
  name?: string
  startUrl: string
}) {
  const params = new URLSearchParams({
    description,
    name: name?.trim() || 'GGEMU',
    start_url: startUrl,
  })

  return `/manifest.webmanifest?${params.toString()}`
}

function toOpenGraphLocale(locale: Locale) {
  if (locale === 'zh-CN') {
    return 'zh_CN'
  }

  if (locale === 'zh-TW') {
    return 'zh_TW'
  }

  return locale
}

function serializeJsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

function buildGameStructuredData({
  canonicalUrl,
  faqItems,
  game,
  locale,
  seo,
}: {
  canonicalUrl: string
  faqItems: ReturnType<typeof getGameDetailFaqs>
  game: PublicGame
  locale: Locale
  seo: ReturnType<typeof buildGameDetailSeo>
}) {
  const homeUrl = new URL(`/${locale}`, canonicalUrl).toString()
  const gameSchema = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    '@id': `${canonicalUrl}#game`,
    name: game.name,
    description: seo.description,
    url: canonicalUrl,
    image: game.game_cover,
    gamePlatform: game.platform,
    applicationCategory: 'Game',
    genre: game.categories,
    inLanguage: game.languages,
    numberOfPlayers: game.players,
    publisher: game.developer && !(game.url_slug === 'kartrider-html5-2026' && game.developer === 'UNKNOWN')
      ? {
          '@type': 'Organization',
          name: game.developer,
        }
      : undefined,
  }
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: getI18n(locale).detail.home,
        item: homeUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: game.name,
        item: canonicalUrl,
      },
    ],
  }
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }

  return [removeEmptySchemaValues(gameSchema), breadcrumbSchema, faqSchema]
}

function removeEmptySchemaValues<T extends Record<string, unknown>>(schema: T) {
  return Object.fromEntries(
    Object.entries(schema).filter(([, value]) => {
      if (Array.isArray(value)) {
        return value.length > 0
      }

      return value !== undefined && value !== ''
    }),
  )
}

function LocalizedGameDetailPage() {
  const { canonicalUrl, chineseGuide, game, relatedGamesPromise } = Route.useLoaderData()
  const { gameId, locale } = Route.useParams()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const locationHash = useRouterState({ select: (state) => state.location.hash })
  const isProStandalone = locationHash === 'PRO' || locationHash === '#PRO'
  const member = useMemberSession()
  const isInlinePlaying = pathname.endsWith('/play')
  const lang = normalizeLocale(locale)
  const t = getI18n(lang).detail
  const categories = game.categories ?? []
  const languages = game.languages ?? []
  const keywords = getKeywordItems(game.keywords)
  const faqItems = getGameDetailFaqs(game, lang)
  const playPath = buildGamePlayPath(lang, gameId)
  const manifestHref = buildGameManifestHref({
    description: buildGameDetailSeo(game, lang).description,
    name: game.name,
    startUrl: playPath,
  })
  const requiredCoinRank = getCoinModeGameRequiredRank(game)
  const minimumCoinBalance = getCoinModeGameMinimumBalance(game)
  const normalizedGameName = game.name?.replaceAll(/\s+/g, '') ?? ''
  const isLuckyFullHouse = normalizedGameName.includes('幸运满贯') || normalizedGameName.includes('幸運滿貫')
  const isSuperGrandSlam2 = normalizedGameName.includes('超级大满贯2') || normalizedGameName.includes('超級大滿貫2')
  const isElectronicBoard = normalizedGameName.includes('电子基盘') || normalizedGameName.includes('電子基盤')
  const isTianKaiYan = normalizedGameName.includes('天开眼') || normalizedGameName.includes('天開眼')
  const isCelebrityMahjong = normalizedGameName.includes('明星三缺一')
  const isKof97Plus = normalizedGameName.includes('拳皇97大蛇版') || normalizedGameName.toLowerCase().includes("thekingofthefighters'97plus")
  const isKof97 = gameId === 'the-king-of-fighters-97-arcade-1997'
  const isViceCity = gameId === 'vice-city-html5-2002' || normalizedGameName.toLowerCase().includes('vicecity')
  const isContraNes = gameId === 'contra-nes-1988'
  const isArcadeGame = game.platform?.trim().toLowerCase() === 'arcade'
  const isChineseArcadePage = isArcadeGame && (lang === 'zh-CN' || lang === 'zh-TW')
  const hasDedicatedIntroduction = isKof97Plus || isKof97 || isSuperGrandSlam2 || isElectronicBoard || isTianKaiYan || isCelebrityMahjong || isLuckyFullHouse
  const gameDetailTip = isLuckyFullHouse
    ? '提升胡牌率：进入游戏，按键盘 0 进入系统，按 D，再按 1 连输密码，再按 D，然后按 N 把机率调到最高，按 1 保存再退出就可以了。'
    : isSuperGrandSlam2
      ? '提升胡牌率：进入游戏，按键盘 0 进入系统，按 E，再按 1 连输密码，再按 C，然后按 N 把机率调到最高，按 0 保存再退出就可以了。'
      : isContraNes
        ? '在线玩 1988 年北美 NES 版《魂斗罗》。它的英文标题画面带有 Nintendo of America 授权字样，可与日版 Famicom 区分。本页整理原版 NES 操作、30 条命输入、双人选择方式和实用关卡攻略。'
      : isKof97
        ? '《拳皇97》在线玩-经典的街机格斗游戏。是 SNK 于 1997 年发布的经典格斗游戏，《拳皇》系列的巅峰之作。本作引入了 Advance 和 Extra 两种操作模式，剧情围绕“大蛇篇”的终极对决展开，是全球街机厅普及率最高、影响力最深的格斗游戏之一。'
      : isViceCity
        ? '本页提供 2002 年《Grand Theft Auto: Vice City》的罪恶都市网页版入口。桌面端实测已完成首次资源下载，并从浏览器启动器进入英文主菜单；启动器中可见 Play Game、Save Manager、Mod Manager 和 FPS 限制设置。'
      : isKof97Plus
        ? '《拳皇97风云再起》对应 kof97pls，是未知作者基于 SNK 1997 年原作制作的非官方 Neo Geo MVS 改版。它保留三人组队和 ADVANCED／EXTRA，同时把暴走八神、暴走莉安娜与觉醒新面孔队三人直接放进选人表，ADVANCED 每场以 3 格 POW 开局。本页说明它与原版、重出江湖 Plus 2003 的边界，并整理网页键位与实用打法。'
        : isChineseArcadePage
          ? `《${game.name}》在线玩——经典街机游戏。无需下载或安装模拟器，打开页面即可在浏览器中开始游玩；本页同时整理中文简介、操作方式、实用攻略和开始前须知。`
          : ''

  useEffect(() => {
    consumeRandomGameCoinMultiplier(gameId)
  }, [gameId])

  const startGame = (event: MouseEvent<HTMLAnchorElement>) => {
    if (requiredCoinRank && !member) {
      event.preventDefault()
      requestMemberLogin()
      return
    }
    if (requiredCoinRank && member && (!hasCoinRank(requiredCoinRank, member.coinBalance) || member.coinBalance < minimumCoinBalance)) {
      event.preventDefault()
      window.alert(minimumCoinBalance > 0 ? `需要达到青铜段位并拥有至少 ${minimumCoinBalance} 个游戏币才可以开始游戏，游戏币不会扣除。` : getRankGameCopy(lang, requiredCoinRank).insufficient)
      return
    }
    markGamePlayStarted(gameId)
    saveRecentPlayedGame(game, gameId)
  }

  useEffect(() => {
    if (!isInlinePlaying) return

    window.requestAnimationFrame(() => {
      document.querySelector('[data-inline-game-player]')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    })
  }, [isInlinePlaying])

  return (
    <SiteLayout locale={lang}>
      <div className="bg-base-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-4 sm:px-6 sm:py-8 lg:px-8">
          <section>
            <div className="breadcrumbs text-sm">
              <ul className="min-w-0">
                <li>
                  <button className="inline-flex items-center gap-1" onClick={() => returnToPreviousGameSelection(lang)} type="button">
                    <i className="ri-arrow-left-line" aria-hidden="true" />
                    {getDetailBackLabel(lang)}
                  </button>
                </li>
                <li className="min-w-0">
                  <span className="block max-w-[min(70vw,32rem)] truncate">{game.name}</span>
                </li>
              </ul>
            </div>
          </section>

          <section className={`relative grid rounded-box bg-base-200 ${isInlinePlaying && isKof97 ? 'overflow-visible' : 'overflow-hidden'} ${isInlinePlaying ? 'p-0' : 'gap-4 p-4 lg:grid-cols-[minmax(320px,440px)_1fr] lg:gap-8 lg:p-6'}`}>
            {!isInlinePlaying ? <>
            <div className="relative aspect-[4/3] w-full self-start overflow-hidden rounded-box border border-base-300 bg-base-200 shadow-sm">
              {game.game_video?.trim() ? (
                <video
                  autoPlay
                  className="h-full w-full object-cover"
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  src={game.game_video}
                />
              ) : game.game_cover ? (
                <img
                  alt={game.name ?? 'Game cover'}
                  className="h-full w-full object-cover"
                  decoding="async"
                  fetchPriority="high"
                  src={game.game_cover}
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-base-300 text-base-content/40">
                  Retro
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-col justify-start gap-6 lg:self-stretch">
              <h1 className="max-w-4xl text-3xl font-semibold leading-tight sm:text-5xl">
                {game.name}
              </h1>
              {(lang === 'zh-CN' || lang === 'en') && gameId === 'kartrider-html5-2026' && (
                <p className="text-sm leading-6 text-base-content/75">
                  {lang === 'en' ? 'KartRider · HTML5 racing' : 'KartRider · HTML5 休闲竞速'}{' '}<a className="link link-primary" href="#kart-corners">{lang === 'en' ? 'Learn how to drift' : '查看漂移过弯技巧'} ↓</a>
                </p>
              )}

              <div className="relative flex items-start gap-3">
                <div className="min-w-0 flex-1 lg:flex-none">
                  <Link
                    className="btn btn-primary btn-lg w-full px-3 text-primary-content hover:text-primary-content lg:w-auto lg:px-8"
                    onClick={startGame}
                    params={{ gameId, locale: lang }}
                    hash={isProStandalone ? 'PRO' : undefined}
                    search={{ autoplay: '1', inline: '1' }}
                    to="/$locale/games/$gameId/play"
                  >
                    <i className="ri-play-fill text-xl" />
                    {t.play}
                    {requiredCoinRank ? (
                      <span className="ml-1 flex items-center gap-1 rounded-full bg-black/25 px-2 py-1 text-sm font-black">
                        {getRankGameCopy(lang, requiredCoinRank).label}{minimumCoinBalance > 0 ? ` · ${minimumCoinBalance}币` : ''}
                      </span>
                    ) : null}
                  </Link>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-base-content/60">
                    <span>
                      {t.plays}：<span className="font-semibold text-base-content">{game.plays_count ?? 0}</span>
                    </span>
                    <span>
                      {t.views}：<span className="font-semibold text-base-content">{game.views_count ?? 0}</span>
                    </span>
                  </div>
                </div>
                <PreGameTips />
              </div>

              {SHOW_EXTENDED_GAME_DETAILS ? (
                <>

                  <GameShareActions canonicalUrl={canonicalUrl} game={game} labels={t} />
                  <Stat label={t.plays} value={game.plays_count ?? 0} />
                  <Stat label={t.views} value={game.views_count ?? 0} />
                </>
              ) : null}
              <div className="mt-auto flex flex-col items-start gap-3">
                {isLuckyFullHouse ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    一款由 IGS 开发的经典台湾街机麻将游戏，采用传统 13 张麻将玩法，并带有特殊的下注和赢分倍数机制。
                  </p>
                ) : null}
                {isSuperGrandSlam2 ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    一款经典街机麻将游戏，采用传统玩法机制，并强化了视觉效果与竞技计分系统。
                  </p>
                ) : null}
                {isElectronicBoard ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    一款开创性的日本街机麻将游戏，普及了一对一麻将机台格式，采用经典立直麻将规则和特殊的换牌机制。
                  </p>
                ) : null}
                {isTianKaiYan ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    一款数字麻将赌场游戏，具有独特的“开眼”机制，可以揭示牌或电脑对手手牌的隐藏信息。
                  </p>
                ) : null}
                {isCelebrityMahjong ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    由 IGS 开发的一款非常受欢迎的台湾 16 张麻将游戏，以其幽默的漫画形象和知名台湾及中国名人的真实配音而闻名。
                  </p>
                ) : null}
                {gameDetailTip ? (
                  <p className="max-w-2xl text-xs leading-relaxed text-base-content/65 sm:text-sm">
                    {gameDetailTip}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2"><GameFavoriteButton gameId={gameId} locale={lang} name={game.name || gameId} cover={game.game_cover} platform={game.platform} className="w-fit" /><GameInstallButton locale={lang} gameSlug={game.url_slug || gameId} labels={t} manifestHref={manifestHref} /></div>
              </div>
            </div>
            </> : null}

            {isInlinePlaying ? (
              <div className="game-player-reveal min-w-0 bg-black" data-inline-game-player>
                <Outlet />
              </div>
            ) : null}
          </section>

          <GameInformationSections
            categories={categories}
            game={game}
            keywords={keywords}
            lang={lang}
            languages={languages}
            labels={t}
          />
          <PriorityGameOverview game={game} locale={lang} />
          {isKof97Plus ? <Kof97PlusIntroduction /> : null}
          {isKof97 ? <Kof97Introduction /> : null}
          {isViceCity ? <ViceCityIntroduction /> : null}
          {lang === 'zh-CN' ? <ClassicGtaIntroduction gameId={gameId} /> : null}
          {isContraNes ? <ContraNesIntroduction /> : null}
          {isSuperGrandSlam2 ? <SuperGrandSlam2Introduction /> : null}
          {isElectronicBoard ? <ElectronicBoardIntroduction /> : null}
          {isTianKaiYan ? <TianKaiYanIntroduction /> : null}
          {isCelebrityMahjong ? <CelebrityMahjongIntroduction /> : null}
          {isLuckyFullHouse ? <LuckyFullHouseIntroduction /> : null}
          {isChineseArcadePage && !hasDedicatedIntroduction ? <ArcadeGameIntroduction game={game} /> : null}
          {SHOW_EXTENDED_GAME_DETAILS ? (
            <section className="grid gap-6">
              {chineseGuide ? <ChineseGameGuideSection guide={chineseGuide} /> : null}
              <ContentPanel title={t.howToPlay} value={game.how_to_play} />

            </section>
          ) : null}
          <FaqSection items={faqItems} title={t.faq} />
          <GameComments gameId={gameId} />
          <Await promise={relatedGamesPromise} fallback={<RelatedGamesFallback title="相关游戏" />}>
            {(related) => (
              <div className="grid gap-8">
                <RelatedGameSection games={related.relatedByPlatform} lang={lang} moreHref={`/${lang}/platform/${encodeURIComponent(game.platform || '')}`} title={`${getPlatformLabel(game.platform || '同平台', lang)}相关游戏`} />
                <RelatedGameSection games={related.relatedByCategory} lang={lang} moreHref={`/${lang}/search?q=${encodeURIComponent(categories[0] || '')}`} title={`${categories[0] || '同类型'}相关游戏`} />
              </div>
            )}
          </Await>
        </div>
      </div>
    </SiteLayout>
  )
}

function getDetailBackLabel(locale: Locale) {
  if (locale === 'zh-TW') return '返回'
  if (locale === 'en') return 'Back'
  if (locale === 'ja') return '戻る'
  return '返回'
}

function returnToPreviousGameSelection(locale: Locale) {
  window.location.assign(getGameDetailReturnUrl(locale))
}

function GameInformationSections({
  categories,
  game,
  keywords,
  lang,
  languages,
  labels,
}: {
  categories: Array<string>
  game: PublicGame
  keywords: Array<string>
  lang: Locale
  languages: Array<string>
  labels: ReturnType<typeof getI18n>['detail']
}) {
  return (
      <section className="w-fit max-w-full rounded-box border border-base-300 bg-base-100 p-5 shadow-sm sm:p-6">
        <h2 className="text-xl font-semibold">{labels.details}</h2>
        <dl className="mt-4 grid max-w-full gap-0 text-sm lg:flex lg:flex-nowrap lg:overflow-visible">
          <Fact
            icon="ri-gamepad-line"
            label={labels.platform}
            value={game.platform ? getPlatformLabel(game.platform, lang) : undefined}
          />
          {!(game.url_slug === 'kartrider-html5-2026' && game.developer === 'UNKNOWN') && (
            <Fact icon="ri-building-2-line" label={labels.developer} value={game.developer} />
          )}
          <Fact icon="ri-calendar-line" label={labels.released} value={game.released_year} />
          <Fact icon="ri-user-line" label={labels.players} value={String(game.players ?? 1)} />
          <Fact icon="ri-price-tag-3-line" label={labels.categories} value={categories.join('、')} />
          <Fact icon="ri-translate-2" label={labels.languages} value={languages.join('、')} />
          <Fact expandable icon="ri-key-2-line" label={labels.keywords} value={keywords.join('、')} />
        </dl>
      </section>
  )
}

function GameInstallButton({
  gameSlug,
  locale,
  labels,
  manifestHref,
}: {
  locale: Locale
  gameSlug: string
  labels: ReturnType<typeof getI18n>['detail']
  manifestHref: string
}) {
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [downloadUrl, setDownloadUrl] = useState('')
  async function authorizeDownload() {
    try {
      const response = await fetch('/api/member?action=ggemu-download&' + new URLSearchParams({ locale, game: gameSlug }), { cache: 'no-store', credentials: 'same-origin' })
      if (response.status === 401) { requestMemberLogin(); setMessage(locale === 'en' ? 'Sign in to download games.' : '下载游戏需要登录会员账号。'); return }
      if (!response.ok) throw new Error('Download unavailable')
      const { url } = await response.json()
      return url as string
    } catch { setMessage(locale === 'en' ? 'Unable to verify membership. Please retry.' : '暂时无法验证会员身份，请重试。') }
  }
  const [message, setMessage] = useState('')

  useEffect(() => {
    syncManifestLink(manifestHref)
    setStoredInstallPrompt(setInstallPrompt)

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault()
      const prompt = event as BeforeInstallPromptEvent

      ;(window as InstallPromptWindow).__GGEMU_INSTALL_PROMPT__ = prompt
      setInstallPrompt(prompt)
      setIsGuideOpen(false)
      setMessage('')
    }

    function handleStoredInstallPrompt() {
      setStoredInstallPrompt(setInstallPrompt)
      setIsGuideOpen(false)
      setMessage('')
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('ggemu:installprompt', handleStoredInstallPrompt)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('ggemu:installprompt', handleStoredInstallPrompt)
      syncManifestLink(defaultManifestHref)
    }
  }, [manifestHref])

  async function handleInstall() {
    setMessage('')

    if (!installPrompt) {
      setIsGuideOpen(true)
      return
    }

    await installPrompt.prompt()
    const choice = await installPrompt.userChoice

    ;(window as InstallPromptWindow).__GGEMU_INSTALL_PROMPT__ = null
    setInstallPrompt(null)

    if (choice.outcome === 'dismissed') {
      setMessage(labels.installDismissed)
    }
  }

  return (
    <>
      <button
        className="btn btn-outline gap-2 w-fit"
        onClick={async () => { const url = await authorizeDownload(); if (url) { setMessage(''); setDownloadUrl(url) } }}
        type="button"
      >
        <i className="ri-download-cloud-2-line text-xl" />
        {labels.install}
      </button>

      {message ? (
        <div className="toast toast-top toast-center z-50">
          <div className="alert alert-info py-2 text-sm">{message}</div>
        </div>
      ) : null}

      {isGuideOpen ? (
        <InstallGuideModal labels={labels} onClose={() => setIsGuideOpen(false)} />
      ) : null}
      {downloadUrl ? <GameDownloadGate authorizedUrl={downloadUrl} locale={locale} gameSlug={gameSlug} onClose={() => setDownloadUrl('')} onContinue={async () => { setDownloadUrl(''); if (await authorizeDownload()) void handleInstall() }} /> : null}
    </>
  )
}

function setStoredInstallPrompt(
  setInstallPrompt: (prompt: BeforeInstallPromptEvent | null) => void,
) {
  setInstallPrompt((window as InstallPromptWindow).__GGEMU_INSTALL_PROMPT__ ?? null)
}

function InstallGuideModal({
  labels,
  onClose,
}: {
  labels: ReturnType<typeof getI18n>['detail']
  onClose: () => void
}) {
  return (
    <div className="modal modal-open">
      <div className="modal-box max-w-md">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">{labels.installGuideTitle}</h2>
            <p className="mt-2 text-sm leading-6 text-base-content/70">
              {labels.installGuideIntro}
            </p>
          </div>
          <button
            aria-label="Close"
            className="btn btn-ghost btn-sm btn-circle"
            onClick={onClose}
            type="button"
          >
            <i className="ri-close-line text-xl" />
          </button>
        </div>

        <div className="mt-5 grid gap-3 text-sm">
          <InstallGuideStep icon="ri-share-forward-line" text={labels.installGuideIos} />
          <InstallGuideStep icon="ri-more-2-fill" text={labels.installGuideAndroid} />
          <InstallGuideStep icon="ri-computer-line" text={labels.installGuideDesktop} />
        </div>

        <div className="modal-action">
          <button className="btn btn-primary" onClick={onClose} type="button">
            {labels.installGuideClose}
          </button>
        </div>
      </div>
      <button
        aria-label="Close"
        className="modal-backdrop"
        onClick={onClose}
        type="button"
      />
    </div>
  )
}

function InstallGuideStep({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="flex gap-3 rounded-box border border-base-300 bg-base-200/60 p-3">
      <i className={`${icon} mt-0.5 text-lg text-primary`} />
      <p className="leading-6 text-base-content/80">{text}</p>
    </div>
  )
}

function syncManifestLink(href: string) {
  const links = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]'),
  )

  if (links.length === 0) {
    const link = document.createElement('link')

    link.rel = 'manifest'
    link.href = href
    document.head.append(link)
    return
  }

  links.forEach((link) => {
    link.href = href
  })
}

function GameShareActions({
  canonicalUrl,
  game,
  labels,
}: {
  canonicalUrl: string
  game: PublicGame
  labels: ReturnType<typeof getI18n>['detail']
}) {
  const dropdownRef = useRef<HTMLDetailsElement>(null)
  const [posterUrl, setPosterUrl] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false)
  const title = game.name || 'GGEMU'

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (!dropdownRef.current?.open) {
        return
      }

      if (dropdownRef.current.contains(event.target as Node)) {
        return
      }

      closeDropdown()
    }

    document.addEventListener('pointerdown', handlePointerDown)

    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  function closeDropdown() {
    if (dropdownRef.current) {
      dropdownRef.current.open = false
    }
  }

  async function handleGeneratePoster() {
    closeDropdown()
    setIsGeneratingPoster(true)

    try {
      setPosterUrl(await createPosterDataUrl({ cta: labels.posterScanCta, game, url: canonicalUrl }))
    } finally {
      setIsGeneratingPoster(false)
    }
  }

  async function handleSystemShare() {
    closeDropdown()
    setShareMessage('')

    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: title,
          url: canonicalUrl,
        })
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }

        await copyShareLink(canonicalUrl)
      }
      return
    }

    await copyShareLink(canonicalUrl)
  }

  async function copyShareLink(url: string) {
    await navigator.clipboard?.writeText(url).catch(() => undefined)
    setShareMessage(labels.shareUnavailableCopied)
  }

  return (
    <>
      <details className="dropdown" ref={dropdownRef}>
        <summary className="btn btn-outline gap-2 w-fit">
          <i className="ri-share-line text-xl" />
          {labels.share}
        </summary>
        <ul className="menu dropdown-content z-50 mt-2 w-44 rounded-box border border-base-300 bg-base-100 p-2 shadow-xl">
          <li>
            <button
              disabled={isGeneratingPoster}
              onClick={() => void handleGeneratePoster()}
              type="button"
            >
              <i className={isGeneratingPoster ? 'loading loading-spinner loading-xs' : 'ri-image-line'} />
              {labels.generatePoster}
            </button>
          </li>
          <li>
            <button onClick={() => void handleSystemShare()} type="button">
              <i className="ri-share-forward-line" />
              {labels.systemShare}
            </button>
          </li>
        </ul>
      </details>

      {shareMessage ? (
        <div className="toast toast-top toast-center z-50">
          <div className="alert alert-info py-2 text-sm">{shareMessage}</div>
        </div>
      ) : null}

      {posterUrl ? (
        <div className="modal modal-open">
          <div className="modal-box max-w-sm p-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">{labels.posterTitle}</h2>
              <button
                aria-label="Close"
                className="btn btn-ghost btn-sm btn-circle"
                onClick={() => setPosterUrl('')}
                type="button"
              >
                <i className="ri-close-line text-xl" />
              </button>
            </div>
            <img
              alt={labels.posterTitle}
              className="mt-4 w-full rounded-box border border-base-300 bg-base-200"
              decoding="async"
              loading="lazy"
              src={posterUrl}
            />
            <div className="modal-action">
              <a
                className="btn btn-primary"
                download={`${getPosterFileName(title)}.png`}
                href={posterUrl}
              >
                <i className="ri-download-line" />
                {labels.downloadPoster}
              </a>
            </div>
          </div>
          <button
            aria-label="Close"
            className="modal-backdrop"
            onClick={() => setPosterUrl('')}
            type="button"
          />
        </div>
      ) : null}
    </>
  )
}

async function createPosterDataUrl({
  cta,
  game,
  url,
}: {
  cta: string
  game: PublicGame
  url: string
}) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  if (!context) {
    return ''
  }

  canvas.width = 720
  canvas.height = 1080
  drawPosterBackground(context)
  await drawPosterCover(context, game)
  const titleBottom = drawPosterTitle(context, game.name || 'GGEMU')
  drawPosterKeywords(context, game.keywords, titleBottom + 14)
  drawPosterQrCard(context)
  await drawPosterQr(context, url)
  drawPosterCta(context, cta)

  return canvas.toDataURL('image/png')
}

function drawPosterBackground(context: CanvasRenderingContext2D) {
  const gradient = context.createLinearGradient(0, 0, 720, 1080)

  gradient.addColorStop(0, '#0b1020')
  gradient.addColorStop(0.42, '#172554')
  gradient.addColorStop(0.7, '#0f766e')
  gradient.addColorStop(1, '#101827')
  context.fillStyle = gradient
  context.fillRect(0, 0, 720, 1080)

  const glow = context.createRadialGradient(590, 760, 20, 590, 760, 420)

  glow.addColorStop(0, 'rgba(45, 212, 191, 0.38)')
  glow.addColorStop(0.48, 'rgba(45, 212, 191, 0.12)')
  glow.addColorStop(1, 'rgba(45, 212, 191, 0)')
  context.fillStyle = glow
  context.fillRect(0, 0, 720, 1080)

  context.fillStyle = 'rgba(255, 255, 255, 0.08)'
  context.beginPath()
  context.moveTo(0, 650)
  context.lineTo(170, 590)
  context.lineTo(0, 930)
  context.closePath()
  context.fill()
}

async function drawPosterCover(context: CanvasRenderingContext2D, game: PublicGame) {
  const coverUrl = game.game_cover ? getImageProxyUrl(game.game_cover) : ''

  context.save()
  roundedRect(context, 32, 32, 656, 492, 24)
  context.clip()

  if (coverUrl) {
    const cover = await loadImage(coverUrl).catch(() => null)

    if (cover) {
      drawCoverImage(context, cover, 32, 32, 656, 492)
    } else {
      drawPosterCoverFallback(context)
    }
  } else {
    drawPosterCoverFallback(context)
  }

  context.restore()
}

function drawPosterCoverFallback(context: CanvasRenderingContext2D) {
  const fallback = context.createLinearGradient(32, 32, 688, 524)

  fallback.addColorStop(0, '#334155')
  fallback.addColorStop(1, '#0f766e')
  context.fillStyle = fallback
  context.fillRect(32, 32, 656, 492)
}

function drawPosterTitle(context: CanvasRenderingContext2D, title: string) {
  context.font = '800 44px Arial, sans-serif'
  const titleLines = getPosterTitleLines(context, title, 600, 2)

  context.fillStyle = '#ffffff'
  context.textBaseline = 'top'

  titleLines.forEach((line, index) => {
    context.fillText(line, 48, 552 + index * 56, 624)
  })

  return 552 + titleLines.length * 56
}

function drawPosterKeywords(
  context: CanvasRenderingContext2D,
  keywords: string | undefined,
  y: number,
) {
  context.font = '600 22px Arial, sans-serif'
  const lines = getPosterKeywordLines(context, keywords, 640, 2)

  if (lines.length === 0) {
    return
  }

  context.fillStyle = 'rgba(255, 255, 255, 0.72)'
  context.textBaseline = 'top'

  lines.forEach((line, index) => {
    context.fillText(line, 48, y + index * 30, 640)
  })
}

function drawPosterQrCard(context: CanvasRenderingContext2D) {
  context.fillStyle = 'rgba(255, 255, 255, 0.94)'
  context.beginPath()
  roundedRect(context, 214, 710, 292, 292, 22)
  context.fill()
}

async function drawPosterQr(context: CanvasRenderingContext2D, url: string) {
  const qrDataUrl = await QRCode.toDataURL(url, {
    errorCorrectionLevel: 'M',
    margin: 1,
    scale: 10,
    type: 'image/png',
    width: 260,
  })
  const qr = await loadImage(qrDataUrl)

  context.drawImage(qr, 246, 742, 228, 228)
}

function drawPosterCta(context: CanvasRenderingContext2D, cta: string) {
  context.fillStyle = '#ffffff'
  context.font = '800 24px Arial, sans-serif'
  const lines = getCenteredTextLines(context, cta, 390)

  context.textAlign = 'center'
  context.textBaseline = 'middle'

  lines.forEach((line, index) => {
    context.fillText(line, 360, 1014 + index * 30, 520)
  })

  context.textAlign = 'start'
}

function getCenteredTextLines(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const words = text.includes(' ') ? text.split(' ') : Array.from(text)
  const lines: Array<string> = []
  let line = ''

  for (const word of words) {
    const separator = text.includes(' ') && line ? ' ' : ''
    const nextLine = `${line}${separator}${word}`

    if (context.measureText(nextLine).width <= maxWidth) {
      line = nextLine
      continue
    }

    if (line) {
      lines.push(line)
    }

    line = word
  }

  if (line) {
    lines.push(line)
  }

  return lines.slice(0, 2)
}

function getPosterKeywordLines(
  context: CanvasRenderingContext2D,
  keywords: string | undefined,
  maxWidth: number,
  maxLines: number,
) {
  const text = getKeywordItems(keywords).join(' · ')
  const lines: Array<string> = []
  let line = ''

  if (!text) {
    return lines
  }

  let hasMore = false

  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    const nextLine = `${line}${char}`

    if (context.measureText(nextLine).width <= maxWidth) {
      line = nextLine
      continue
    }

    if (line) {
      lines.push(line)
    }

    if (lines.length === maxLines) {
      hasMore = true
      break
    }

    line = char
  }

  if (line && lines.length < maxLines) {
    lines.push(line)
  }

  if (hasMore && lines.length > 0) {
    lines[lines.length - 1] = truncateTextLine(context, lines[lines.length - 1], maxWidth)
  }

  return lines
}

function truncateTextLine(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  let truncated = text

  while (truncated && context.measureText(`${truncated}...`).width > maxWidth) {
    truncated = truncated.slice(0, -1)
  }

  return truncated ? `${truncated}...` : ''
}

function drawCoverImage(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const sourceWidth = width / scale
  const sourceHeight = height / scale
  const sourceX = (image.naturalWidth - sourceWidth) / 2
  const sourceY = (image.naturalHeight - sourceHeight) / 2

  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height)
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.arcTo(x + width, y, x + width, y + height, radius)
  context.arcTo(x + width, y + height, x, y + height, radius)
  context.arcTo(x, y + height, x, y, radius)
  context.arcTo(x, y, x + width, y, radius)
  context.closePath()
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()

    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = src
  })
}

function getImageProxyUrl(url: string) {
  return `/api/share-image?url=${encodeURIComponent(url)}`
}

function getPosterTitleLines(
  context: CanvasRenderingContext2D,
  title: string,
  maxWidth: number,
  maxLines: number,
) {
  const normalized = title.trim()
  const lines: Array<string> = []
  let line = ''

  for (const char of normalized) {
    const nextLine = `${line}${char}`

    if (context.measureText(nextLine).width <= maxWidth) {
      line = nextLine
      continue
    }

    if (line) {
      lines.push(line)
    }

    line = char

    if (lines.length === maxLines) {
      break
    }
  }

  if (line && lines.length < maxLines) {
    lines.push(line)
  }

  if (lines.length === maxLines && lines.join('').length < normalized.length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}...`
  }

  return lines
}

function getPosterFileName(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'game-poster'
}

function Stat({
  label,
  value,
}: {
  label: string
  value: number
}) {
  return (
    <div>
      <div className="text-sm text-base-content/60">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  )
}

function ContentPanel({ title, value }: { title: string; value?: string }) {
  if (!value) {
    return null
  }

  return (
    <section className="rounded-box border border-base-300 bg-base-100 p-6 shadow-sm">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <i className="ri-file-text-line text-primary" />
        {title}
      </h2>
      <p className="mt-4 whitespace-pre-line leading-7 text-base-content/75">{value}</p>
    </section>
  )
}

function ChineseGameGuideSection({ guide }: { guide: ChineseGameGuide }) {
  const items = [
    ['核心玩法', guide.gameplay],
    ['操作方法', guide.controls],
    ['出招与进阶操作', guide.moves],
    ['存档说明', guide.save],
    ['双人／多人说明', guide.multiplayer],
  ] as const

  return (
    <section className="rounded-box border border-base-300 bg-base-100 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-xl font-semibold">{guide.name} 中文玩法指南</h2>
        <p className="text-sm text-base-content/55">别名：{guide.aliases.join('、')}</p>
      </div>
      <p className="mt-3 leading-7 text-base-content/75">{guide.summary}</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {items.map(([title, value]) => (
          <article className="rounded-xl bg-base-200/70 p-4" key={title}>
            <h3 className="font-semibold text-base-content">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-base-content/70">{value}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

function PreGameTips() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="min-w-0 flex-1 lg:max-w-2xl lg:flex-none">
      <button
        aria-expanded={isOpen}
        className="btn btn-outline btn-lg w-full gap-1 px-2 text-[10px] lg:w-fit lg:gap-2 lg:px-4 lg:text-sm"
        onClick={() => setIsOpen(current => !current)}
        type="button"
      >
        <i className="ri-lightbulb-line text-warning" />
        <span className="whitespace-nowrap">游戏前的小提示</span>
        <i className={`ri-arrow-down-s-line transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen ? <ol className="absolute inset-x-0 top-full z-30 mt-3 space-y-2 rounded-box border border-base-300 bg-base-100 p-5 text-sm leading-6 text-base-content/65 shadow-xl lg:relative lg:inset-auto lg:top-auto lg:w-[min(42rem,70vw)] lg:p-6">
        <li>
          <strong className="mr-1 text-base-content">1.</strong>
          游戏建议（电脑&gt;安卓&gt;苹果）尽量使用以下浏览器
        </li>
        <li>
          <strong className="mr-1 text-base-content">2.</strong>
          浏览器建议（建议使用最新版 Chrome、Edge 或 Safari）
        </li>
        <li>
          <strong className="mr-1 text-base-content">3.</strong>
          点击“开始游戏”后，首次启动需要加载游戏资源，速度取决于游戏大小和当前网络，请稍等片刻，不需要另外安装模拟器。
        </li>
        <li>
          <strong className="mr-1 text-base-content">4.</strong>
          黑屏或加载失败时，先在游戏页面内点击或轻触一次，再尝试刷新。如果仍然无法启动，可以暂时关闭内容拦截扩展，或换一个网络后重试。
        </li>
        <li>
          <strong className="mr-1 text-base-content">5.</strong>
          想增加游戏体验，可以连接手柄或摇杆来游玩，特别是手机，体验会更好！
        </li>
        <li>
          <strong className="mr-1 text-base-content">6.</strong>
          游戏内的功能，设置（重点是滤镜，个人建议打开，怀旧感拉满），可自由设置按键位，可聊天，可存档，还可录像发朋友圏。
        </li>
      </ol> : null}
    </div>
  )
}

function getKeywordItems(value?: string) {
  return (
    value
      ?.split(/[,，;；]/)
      .map((keyword) => keyword.trim())
      .filter(Boolean) ?? []
  )
}

function FaqSection({
  items,
  title,
}: {
  items: ReturnType<typeof getGameDetailFaqs>
  title: string
}) {
  return (
    <section className="rounded-box border border-base-300 bg-base-100 p-6 shadow-sm">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-4 grid gap-4">
        {items.map((item) => (
          <article key={item.question}>
            <h3 className="text-base font-semibold">{item.question}</h3>
            <p className="mt-2 leading-7 text-base-content/75">{item.answer}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

function RelatedGameSection({
  games,
  lang,
  moreHref,
  title,
}: {
  games: Array<PublicGame>
  lang: Locale
  moreHref: string
  title: string
}) {
  if (games.length === 0) {
    return null
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        <a className="btn btn-ghost btn-sm" href={moreHref}>查看更多 <i className="ri-arrow-right-line" /></a>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {games.map((game) => (
          <RelatedGameCard game={game} key={game.url_slug ?? game._id} lang={lang} />
        ))}
      </div>
    </section>
  )
}

function RelatedGamesFallback({ title }: { title: string }) {
  return (
    <section>
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            className="overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-sm"
            key={index}
          >
            <div className="aspect-[4/3] animate-pulse bg-base-300" />
            <div className="space-y-2 p-3">
              <div className="h-4 w-4/5 animate-pulse rounded bg-base-300" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-base-300" />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function RelatedGameCard({ game, lang }: { game: PublicGame; lang: Locale }) {
  const gameId = game.url_slug || game._id || ''
  const displayName = getGameCardDisplayName(game, lang)

  if (!gameId) {
    return null
  }

  return (
    <Link
      className="group overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
      {...gameCardPreviewHandlers}
      params={{ gameId, locale: lang }}
      search={{}}
      to="/$locale/games/$gameId"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-base-300">
        {game.game_cover ? (
          <img
            alt={displayName}
            className="h-full w-full object-cover"
            loading="lazy"
            src={game.game_cover}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-base-content/40">
            Retro
          </div>
        )}
        <GameCardPreviewVideo src={game.game_video} />
      </div>
      <div className="p-3">
        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-snug">
          {displayName}
        </h3>
        {game.platform ? (
          <p className="mt-2 truncate text-xs text-base-content/60">
            {getPlatformLabel(game.platform, lang)}
          </p>
        ) : null}
      </div>
    </Link>
  )
}

function Fact({
  expandable = false,
  icon,
  label,
  value,
}: {
  expandable?: boolean
  icon: string
  label: string
  value?: string
}) {
  return (
    <div className="group relative flex min-w-0 items-start justify-between gap-4 border-b border-base-300 py-3 first:pt-0 last:border-0 last:pb-0 lg:min-w-32 lg:shrink-0 lg:flex-col lg:justify-start lg:gap-1 lg:border-b-0 lg:border-r lg:px-4 lg:py-0 lg:first:pl-0 lg:last:border-0 lg:last:pr-0">
      <dt className="flex items-center gap-2 whitespace-nowrap text-base-content/55">
        <i className={icon} />
        {label}
      </dt>
      {expandable ? (
        <dd className="min-w-0 max-w-[60%] text-right font-medium lg:hidden">
          <details>
            <summary className="block cursor-pointer truncate list-none [&::-webkit-details-marker]:hidden">
              {value || '-'}
            </summary>
            <p className="mt-2 break-words text-right leading-6 text-base-content/75">{value || '-'}</p>
          </details>
        </dd>
      ) : (
        <dd className="max-w-[60%] break-words text-right font-medium lg:max-w-40 lg:truncate lg:text-left" title={value || '-'}>{value || '-'}</dd>
      )}
      {expandable ? <dd className="hidden max-w-40 truncate font-medium lg:block" title={value || '-'}>{value || '-'}</dd> : null}
      <span className="pointer-events-none absolute left-2 top-full z-50 mt-2 hidden max-w-sm whitespace-normal rounded-md bg-neutral px-3 py-2 text-xs leading-5 text-neutral-content shadow-xl lg:group-hover:block">
        {value || '-'}
      </span>
    </div>
  )
}
