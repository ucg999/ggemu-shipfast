import { createFileRoute, redirect } from '@tanstack/react-router'
import { CoinMachineWelcome } from '#/components/coin-machine-welcome'

import type { Locale, PublicGame } from '#/lib/ggemu'
import { searchCoinModeGames, searchGames } from '#/lib/ggemu'
import { getI18n, normalizeLocale } from '#/lib/i18n'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'
import { PlatformModeContent } from './$locale.arcade'
import { DownloadLibrary, SwitchDownloadLibrary } from '#/components/switch-download-library'
import { PspDownloadLibrary } from '#/components/psp-download-library'
import { FcCartridgeLibrary } from '#/components/fc-cartridge-library'
import { GbCartridgeLibrary } from '#/components/gb-cartridge-library'
import { GbaCartridgeLibrary, getGbaCartridgeCopy } from '#/components/gba-cartridge-library'
import { CLASSIC_OLD_GAME_QUERIES, CLASSIC_OLD_GAMES, ARCADE_MAHJONG_NEW_GAMES, ARCADE_MAHJONG_GAME_QUERIES, normalizeArcadeMahjongGameName } from '#/lib/arcade-mahjong-games'
import { PSP_LIBRARY_GAMES } from '#/lib/psp-library'
import { SWITCH_LIBRARY_GAMES, SWITCH2_LIBRARY_GAMES } from '#/lib/switch-library'

const PAGE_SIZE = 100
const PLATFORM_MODES = {
  psp: {
    apiPlatform: 'psp-library',
    descriptionKey: 'gbaDescription',
    seoTitleKey: 'gbaSeoTitle',
    subtitleKey: 'gbaSubtitle',
    titleKey: 'gbaTitle',
  },
  famicom: {
    apiPlatform: 'Famicom',
    descriptionKey: 'famicomDescription',
    seoTitleKey: 'famicomSeoTitle',
    subtitleKey: 'famicomSubtitle',
    titleKey: 'famicomTitle',
  },
  gba: {
    apiPlatform: 'Game Boy Advance',
    descriptionKey: 'gbaDescription',
    seoTitleKey: 'gbaSeoTitle',
    subtitleKey: 'gbaSubtitle',
    titleKey: 'gbaTitle',
  },
  flash: {
    apiPlatform: 'web',
    descriptionKey: 'flashDescription',
    seoTitleKey: 'flashSeoTitle',
    subtitleKey: 'flashSubtitle',
    titleKey: 'flashTitle',
  },
  coin: {
    apiPlatform: 'coin',
    descriptionKey: 'flashDescription',
    seoTitleKey: 'flashSeoTitle',
    subtitleKey: 'flashSubtitle',
    titleKey: 'flashTitle',
  },
  classic: {
    apiPlatform: 'classic-curated',
    descriptionKey: 'flashDescription',
    seoTitleKey: 'flashSeoTitle',
    subtitleKey: 'flashSubtitle',
    titleKey: 'flashTitle',
  },
  mahjong: {
    apiPlatform: 'mahjong-curated',
    descriptionKey: 'flashDescription',
    seoTitleKey: 'flashSeoTitle',
    subtitleKey: 'flashSubtitle',
    titleKey: 'flashTitle',
  },
  switch: {
    apiPlatform: 'switch-library',
    descriptionKey: 'gbaDescription',
    seoTitleKey: 'gbaSeoTitle',
    subtitleKey: 'gbaSubtitle',
    titleKey: 'gbaTitle',
  },
  switch2: {
    apiPlatform: 'switch-library',
    descriptionKey: 'gbaDescription', seoTitleKey: 'gbaSeoTitle', subtitleKey: 'gbaSubtitle', titleKey: 'gbaTitle',
  },
  'fc-cartridges': {
    apiPlatform: 'fc-cartridge-library',
    descriptionKey: 'famicomDescription',
    seoTitleKey: 'famicomSeoTitle',
    subtitleKey: 'famicomSubtitle',
    titleKey: 'famicomTitle',
  },
  'gb-cartridges': {
    apiPlatform: 'gb-cartridge-library',
    descriptionKey: 'famicomDescription',
    seoTitleKey: 'famicomSeoTitle',
    subtitleKey: 'famicomSubtitle',
    titleKey: 'famicomTitle',
  },
  'gba-cartridges': {
    apiPlatform: 'gba-cartridge-library',
    descriptionKey: 'gbaDescription',
    seoTitleKey: 'gbaSeoTitle',
    subtitleKey: 'gbaSubtitle',
    titleKey: 'gbaTitle',
  },
} as const

type PlatformModeId = keyof typeof PLATFORM_MODES

export const Route = createFileRoute('/$locale/platform/$platformId')({
  headers: () => ({
    'Cache-Control': 'public, max-age=60, s-maxage=1800, stale-while-revalidate=86400',
  }),
  loader: async ({ params }) => {
    const locale = normalizeLocale(params.locale)
    const mode = getPlatformMode(params.platformId)

    if (!mode) {
      throw redirect({ params: { locale }, to: '/$locale' })
    }

    const [seoOrigin, games] = await Promise.all([
      getSeoOrigin(),
      loadModeGames(locale, mode.apiPlatform),
    ])

    return {
      games,
      modeId: params.platformId as PlatformModeId,
      seoOrigin,
    }
  },
  head: ({ loaderData, params }) => {
    const locale = normalizeLocale(params.locale)
    const copy = getModeCopy(locale, loaderData?.modeId)
    const canonicalUrl = loaderData?.seoOrigin
      ? `${loaderData.seoOrigin.replace(/\/$/, '')}/${locale}/platform/${params.platformId}`
      : undefined
    const seoItems = getStaticLibrarySeoItems(loaderData?.modeId)

    return {
      links: loaderData?.seoOrigin
        ? getLocalizedSeoLinks({
            locale,
            origin: loaderData.seoOrigin,
            path: `/platform/${params.platformId}`,
          })
        : undefined,
      meta: [
        { title: copy.seoTitle },
        { name: 'description', content: copy.description },
        ...(loaderData?.modeId === 'mahjong' ? [{ name: 'keywords', content: getMahjongKeywords(locale) }] : []),
        { property: 'og:title', content: copy.seoTitle },
        { property: 'og:description', content: copy.description },
        { property: 'og:type', content: 'website' },
        ...(canonicalUrl ? [{ property: 'og:url', content: canonicalUrl }] : []),
        { name: 'twitter:card', content: 'summary' },
        { name: 'twitter:title', content: copy.seoTitle },
        { name: 'twitter:description', content: copy.description },
      ],
      scripts: canonicalUrl
        ? [{
            type: 'application/ld+json',
            children: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'CollectionPage',
              description: copy.description,
              inLanguage: locale,
              name: copy.title,
              url: canonicalUrl,
              ...(seoItems.length ? {
                mainEntity: {
                  '@type': 'ItemList',
                  numberOfItems: seoItems.length,
                  itemListElement: seoItems.map((item, index) => ({
                    '@type': 'ListItem',
                    position: index + 1,
                    name: item.title,
                    url: `${canonicalUrl}/${encodeURIComponent(item.id)}`,
                  })),
                },
              } : {}),
            }).replace(/</g, '\\u003c'),
          }]
        : undefined,
    }
  },
  component: PlatformModePage,
})

function getStaticLibrarySeoItems(modeId: PlatformModeId | undefined) {
  if (modeId === 'switch2') return SWITCH2_LIBRARY_GAMES
  if (modeId === 'switch') return SWITCH_LIBRARY_GAMES
  if (modeId === 'psp') return PSP_LIBRARY_GAMES
  return []
}

function PlatformModePage() {
  const { games, modeId } = Route.useLoaderData()
  const { locale } = Route.useParams()
  const lang = normalizeLocale(locale)
  const copy = getModeCopy(lang, modeId)

  if (modeId === 'switch2') return <DownloadLibrary lang={lang} platform="switch2" />
  if (modeId === 'switch') return <SwitchDownloadLibrary lang={lang} />
  if (modeId === 'psp') return <PspDownloadLibrary lang={lang} />
  if (modeId === 'fc-cartridges') return <FcCartridgeLibrary lang={lang} />
  if (modeId === 'gb-cartridges') return <GbCartridgeLibrary lang={lang} />
  if (modeId === 'gba-cartridges') return <GbaCartridgeLibrary lang={lang} />

  return (
    <>
    {modeId === 'coin' ? <CoinMachineWelcome lang={lang} /> : null}
    <PlatformModeContent
      body={copy.subtitle}
      description={copy.description}
      games={games}
      lang={lang}
      layout={modeId === 'coin' ? 'cards' : (modeId === 'mahjong' || modeId === 'classic') ? 'library-cards' : 'list'}
      showCoinChallenge={false}
      title={copy.title}
    />
    </>
  )
}

function getPlatformMode(value: string) {
  return value in PLATFORM_MODES
    ? PLATFORM_MODES[value as PlatformModeId]
    : undefined
}

function getModeCopy(locale: Locale, modeId: PlatformModeId | undefined) {
  if (modeId === 'classic') {
    const title = locale === 'en' ? 'Classic Games' : locale === 'zh-TW' ? '一些經典的老遊戲' : '一些经典的老游戏'
    const description = locale === 'en' ? 'Revisit classic PC games.' : '重温大富翁、扑克总督、全民斗地主等经典老游戏。'
    return { title, seoTitle: title, description, subtitle: description }
  }
  if (modeId === 'coin') return getCoinModeCopy(locale)
  if (modeId === 'mahjong') return getMahjongModeCopy(locale)
  if (modeId === 'switch2') {
    const copy = getSwitchLibraryCopy(locale)
    return Object.fromEntries(Object.entries(copy).map(([key, value]) => [key, typeof value === 'string' ? value.replace(/\bSwitch\b/g, 'Switch 2') : value])) as typeof copy
  }
  if (modeId === 'switch') return getSwitchLibraryCopy(locale)
  if (modeId === 'psp') {
    const copy = getSwitchLibraryCopy(locale)
    return { description: copy.description.replaceAll('Switch', 'PSP'), seoTitle: copy.seoTitle.replaceAll('Switch', 'PSP'), subtitle: copy.subtitle.replaceAll('Switch', 'PSP'), title: copy.title.replaceAll('Switch', 'PSP') }
  }
  if (modeId === 'fc-cartridges') return getFcCartridgeLibraryCopy(locale)
  if (modeId === 'gb-cartridges') return getGbCartridgeLibraryCopy(locale)
  if (modeId === 'gba-cartridges') {
    const { title, description } = getGbaCartridgeCopy(locale)
    return { title, description, subtitle: description, seoTitle: title }
  }
  const t = getI18n(locale).arcade
  const mode = modeId ? PLATFORM_MODES[modeId] : PLATFORM_MODES.famicom

  return {
    description: t[mode.descriptionKey],
    seoTitle: t[mode.seoTitleKey],
    subtitle: t[mode.subtitleKey],
    title: t[mode.titleKey],
  }
}

function getMahjongModeCopy(locale: Locale) {
  if (locale === 'zh-TW') return { description: '匯集明星三缺一、全民鬥地主、幸運滿貫、電子基盤等經典街機麻將與休閒棋牌作品。', seoTitle: '街機麻將遊戲｜懷舊遊戲廳', subtitle: '經典街機麻將、鬥地主與棋牌遊戲即點即玩。', title: '街機麻將' }
  if (locale === 'en') return { description: 'A hand-picked collection of classic arcade mahjong and casual tabletop games.', seoTitle: 'Arcade Mahjong | Retro Game Hall', subtitle: 'Play classic arcade mahjong and tabletop games in your browser.', title: 'Arcade Mahjong' }
  if (locale === 'ja') return { description: '定番のアーケード麻雀やテーブルゲームを集めました。', seoTitle: 'アーケード麻雀｜懐かしゲームセンター', subtitle: 'ブラウザーですぐに遊べる定番の麻雀とテーブルゲーム。', title: 'アーケード麻雀' }
  return { description: `街机麻将在线玩，免下载重温经典麻将馆与棋牌室的热闹手感！精选${ARCADE_MAHJONG_GAME_QUERIES.join('、')}等热门作品，涵盖台湾16张麻将、日式立直麻将、斗地主、扑克与经典街机棋牌。随时开局挑战胡牌、连庄与高分纪录。`, seoTitle: '街机麻将在线玩｜经典麻将、斗地主与棋牌游戏大全｜怀旧游戏厅', subtitle: '经典街机麻将、斗地主与棋牌游戏即点即玩。', title: '街机麻将' }
}

function getMahjongKeywords(locale: Locale) {
  if (locale !== 'zh-CN') return 'arcade mahjong, online mahjong, classic mahjong games'
  return ['街机麻将', '麻将在线玩', '免费麻将游戏', '经典麻将游戏', '台湾麻将', '日式麻将', '立直麻将', '斗地主在线玩', '棋牌游戏', '怀旧街机', ...ARCADE_MAHJONG_GAME_QUERIES].join(', ')
}

function getSwitchLibraryCopy(locale: Locale) {
  if (locale === 'zh-TW') return { description: '瀏覽中文 Switch 遊戲資料庫，查看遊戲封面、截圖、發行日期、廠商、語言與版本資訊，並依名稱、類型及更新日期尋找遊戲。', seoTitle: 'Switch遊戲庫｜中文遊戲資料、截圖與版本資訊', subtitle: '瀏覽 Switch 遊戲。', title: 'Switch遊戲庫' }
  if (locale === 'en') return { description: 'Browse the Nintendo Switch game library with covers, screenshots, release dates, publishers, languages and version information.', seoTitle: 'Switch Game Library | Game Information and Screenshots', subtitle: 'Browse available Switch games.', title: 'Switch Game Library' }
  if (locale === 'ja') return { description: 'Switchゲームの一覧です。', seoTitle: 'Switchゲームライブラリ｜懐かしゲームセンター', subtitle: 'Switchゲームを探せます。', title: 'Switchゲームライブラリ' }
  return { description: '浏览中文 Switch 游戏资料库，查看游戏封面、截图、发行日期、厂商、语言与版本信息，并可按名称、类型和更新时间查找游戏。', seoTitle: 'Switch游戏库｜中文游戏资料、截图与版本信息', subtitle: '浏览 Switch 游戏。', title: 'Switch游戏库' }
}

function getFcCartridgeLibraryCopy(locale: Locale) {
  if (locale === 'en') return { description: 'Browse collectible FC and NES cartridges with cartridge artwork, release dates and publishers, then launch owned games in the dedicated FC player.', seoTitle: 'FC and NES Cartridge Collection | Play Classic Games', subtitle: 'Browse collected FC cartridges.', title: 'FC Cartridge Collection' }
  if (locale === 'zh-TW') return { description: '瀏覽已收藏的 FC 卡帶，並在 FC 收藏館中直接遊玩。', seoTitle: 'FC卡帶收藏｜懷舊遊戲廳', subtitle: '瀏覽已收藏的 FC 卡帶。', title: 'FC卡帶收藏' }
  if (locale === 'ja') return { description: '収集したFCカセットを閲覧してプレイできます。', seoTitle: 'FCカセットコレクション｜懐かしゲームセンター', subtitle: 'FCカセット一覧。', title: 'FCカセットコレクション' }
  return { description: '浏览 FC 与小霸王卡带收藏，查看卡带图片、编号、发行日期和制造商；收藏后可在专用 FC 游戏机中直接换卡游玩。', seoTitle: 'FC卡带收藏｜小霸王与经典FC游戏卡带库', subtitle: '浏览已收藏的 FC 卡带。', title: 'FC卡带收藏' }
}

function getGbCartridgeLibraryCopy(locale: Locale) {
  if (locale === 'en') return { description: 'Browse collectible Game Boy and Game Boy Color cartridges with artwork, release information and publishers, then play owned games in the dedicated GB player.', seoTitle: 'Game Boy Cartridge Collection | GB and GBC Games', subtitle: 'Browse collectible GB cartridges.', title: 'GB Cartridge Collection' }
  if (locale === 'zh-TW') return { description: '收藏 GB 卡帶，並在手機 GB 遊戲機中換卡遊玩。', seoTitle: 'GB卡帶收藏｜懷舊遊戲廳', subtitle: '瀏覽可收藏的 GB 卡帶。', title: 'GB卡帶收藏' }
  if (locale === 'ja') return { description: 'GBカセットを収集し、GBプレイヤーで遊べます。', seoTitle: 'GBカセットコレクション｜懐かしゲームセンター', subtitle: 'GBカセット一覧。', title: 'GBカセットコレクション' }
  return { description: '浏览 Game Boy 与 Game Boy Color 卡带收藏，查看卡带图片、编号、发行日期和制造商；收藏后可在专用 GB 游戏机中换卡游玩。', seoTitle: 'GB卡带收藏｜Game Boy与GBC经典游戏库', subtitle: '浏览可收藏的 GB 卡带。', title: 'GB卡带收藏' }
}

async function loadModeGames(locale: Locale, platform: string) {
  if (platform === 'classic-curated') return loadCuratedGames(locale, CLASSIC_OLD_GAME_QUERIES, CLASSIC_OLD_GAMES)
  if (platform === 'switch-library' || platform === 'psp-library' || platform === 'fc-cartridge-library' || platform === 'gb-cartridge-library' || platform === 'gba-cartridge-library') return []
  if (platform === 'mahjong-curated') return loadMahjongGames(locale)
  if (platform === 'coin') {
    return (await searchCoinModeGames({ data: { locale } })).games
  }

  const platforms = platform === 'web' ? ['FLASH', 'HTML5', 'DOS'] : [platform]
  const groups = await Promise.all(platforms.map((item) => loadAllPlatformPages(locale, item)))
  return dedupeGames(groups.flat())
}

async function loadMahjongGames(locale: Locale) {
  return loadCuratedGames(locale, ARCADE_MAHJONG_GAME_QUERIES, ARCADE_MAHJONG_NEW_GAMES)
}

async function loadCuratedGames(locale: Locale, queries: readonly string[], additions: readonly PublicGame[]) {
  const results = await Promise.all(queries.map(query => searchGames({
    data: { locale, query, sort: 'popular', page: 1, limit: 10 },
  })))

  const selected = results.flatMap((result, index) => {
    const query = normalizeArcadeMahjongGameName(queries[index])
    const exact = result.games.find(game => normalizeArcadeMahjongGameName(game.name) === query)
      ?? result.games.find(game => {
        const identity = normalizeArcadeMahjongGameName(`${game.name ?? ''} ${game.keywords ?? ''}`)
        return identity.includes(query) || query.includes(normalizeArcadeMahjongGameName(game.name))
      })
    return exact ? [exact] : []
  })
  return dedupeGames([...additions, ...selected])
}

async function loadAllPlatformPages(locale: Locale, platform: string) {
  const firstPage = await loadPlatformPage(locale, platform, 1)
  const remainingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, firstPage.pagination.pages - 1) },
      (_, index) => loadPlatformPage(locale, platform, index + 2),
    ),
  )
  return dedupeGames([...firstPage.games, ...remainingPages.flatMap((result) => result.games)])
}

function loadPlatformPage(locale: Locale, platform: string, page: number) {
  return searchGames({
    data: {
      limit: PAGE_SIZE,
      locale,
      page,
      platform,
      query: '',
      sort: 'name_asc',
    },
  })
}

function getCoinModeCopy(locale: Locale) {
  if (locale === 'zh-TW') return {
    description: '段位遊戲依累計遊玩時間等級解鎖，開始遊戲不會扣除遊戲幣。',
    seoTitle: '段位遊戲｜專屬遊戲｜懷舊遊戲廳',
    subtitle: '美女打鑽、美女彈珠打磚塊、美女天蠶變均需白銀等級（累計遊玩5小時）。達到條件即可遊玩，不扣遊戲幣。',
    title: '段位遊戲',
  }
  if (locale === 'en') return {
    description: 'Rank games unlock by lifetime playtime level. Starting a game does not spend coins.',
    seoTitle: 'Rank Games | Exclusive Games | Retro Game Hall',
    subtitle: 'Wiggie Waggie, Excelsior, and WOW New Fantasia require Silver (5 hours of lifetime playtime). Coins are not deducted.',
    title: 'Rank Games',
  }
  if (locale === 'ja') return {
    description: 'ランクゲームのゲームはランクで解放され、開始時にコインは消費されません。',
    seoTitle: 'ランクゲーム｜限定ゲーム｜レトロゲームセンター',
    subtitle: 'Wiggie Waggie、Excelsior、WOW New Fantasiaはシルバー（累計プレイ5時間）が必要です。コインは消費されません。',
    title: 'ランクゲーム',
  }
  return {
    description: '段位游戏按累计游戏时间等级解锁，开始游戏不会扣除游戏币。',
    seoTitle: '段位游戏｜段位专属游戏｜怀旧游戏厅',
    subtitle: '美女打钻、美女弹珠打砖块、美女天蚕变均需白银等级（累计游玩5小时）。达到条件即可游玩，不扣游戏币。',
    title: '段位游戏',
  }
}

function dedupeGames(games: Array<PublicGame>) {
  const seen = new Set<string>()

  return games.filter((game) => {
    const id = game.url_slug?.trim() || game._id?.trim()
    if (!id || seen.has(id)) return false
    seen.add(id)
    return true
  })
}
