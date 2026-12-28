import { notFound } from '@tanstack/react-router'
import { ARCADE_MAHJONG_NEW_GAMES, ARCADE_MAHJONG_GAME_QUERIES, normalizeArcadeMahjongGameName } from './arcade-mahjong-games'
import { createServerFn } from '@tanstack/react-start'

import { SITE_ORIGIN } from './site-url'
import { createThemeGameCache } from './theme-game-cache'

import { collectPreviewPage } from './home-console-previews'
import { arcadeLibrary } from './arcade-library'

const API_BASE_URL = 'https://ggemu.com'
const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 100
const NON_GCOIN_GAME = '0'
const PUBLIC_API_CACHE_TTL_MS = 5 * 60 * 1000
const PUBLIC_API_CACHE_LIMIT = 120
const publicApiCache = new Map<string, { expiresAt: number; value: Promise<unknown> }>()
export type CoinModeRequiredRank = 'bronze' | 'silver' | 'gold' | 'platinum'
const COIN_MODE_GAME_RANKS: Readonly<Record<string, CoinModeRequiredRank>> = {
  'wiggie waggie': 'silver',
  'wow new fantasia': 'silver',
  excelsior: 'silver',
  '美女弹珠打砖块': 'silver',
  '美女天蚕变': 'silver',
  '美女打钻': 'silver',
}
const COIN_MODE_GAME_QUERIES = ['wiggie waggie', 'wow new fantasia', 'excelsior'] as const
const COIN_MODE_CHINESE_NAMES: Readonly<Record<string, string>> = {
  varth: '威虎战机',
  'fire shark': '鲛鲛鲛',
  'wiggie waggie': '美女弹珠打砖块',
  'wow new fantasia': '美女天蚕变',
  excelsior: '美女打钻',
  'mahjong g-taste': '御姐麻将',
  'vs mahjong otome ryouran': '乙女缭乱',
  'governor of poker': '州长扑克',
  "the king of the fighters '97 plus": '拳皇97 大蛇版',
  'the king of fighters kyo': '拳皇 京',
}

export type Locale = 'zh-CN' | 'zh-TW' | 'en' | 'ja'
export type GameSearchSort =
  | 'newest'
  | 'popular'
  | 'weekly'
  | 'rising'
  | 'oldest'
  | 'name_asc'
  | 'likes'
  | 'plays_count'
  | 'views'
  | 'likes_count'
  | 'views_count'

export type PublicGame = {
  original_name?: string
  _id?: string
  url_slug?: string
  name?: string
  description?: string
  how_to_play?: string
  developer?: string
  released_year?: string
  keywords?: string
  platform?: string
  platform_slug?: string
  platformSlug?: string
  categories?: Array<string>
  languages?: Array<string>
  players?: number
  play_online?: number
  play_device?: number
  downloadable?: number
  is_gcoin_game?: number
  game_cover?: string
  game_video?: string
  likes_count?: number
  comments_count?: number
  views_count?: number
  plays_count?: number
}

export type Pagination = {
  total: number
  page: number
  limit: number
  pages: number
}

export type GameSearchResult = {
  games: Array<PublicGame>
  pagination: Pagination
}

export type PublicLiveRoom = {
  roomId: string
  country?: string | null
  game: {
    _id: string
    slug: string
    url_slug: string
    name: string
    game_cover: string
    platform: string
  }
}

export type LiveRoomSearchResult = {
  rooms: Array<PublicLiveRoom>
  pagination: Pagination
}

export type FilterOption = {
  name: string
  slug?: string
  href?: string
  count?: number
}

export type GameFilterOptions = {
  platforms: Array<FilterOption>
  categories: Array<FilterOption>
}

export type GameDetailPageData = {
  canonicalUrl: string
  game: PublicGame
}

export type RelatedGamesData = {
  relatedByCategory: Array<PublicGame>
  relatedByPlatform: Array<PublicGame>
}

export type BlogPost = {
  _id?: string
  title?: string
  slug?: string
  href?: string
  cover_image_url?: string
  comments_count?: number
  excerpt?: string
  content?: string
  created_at?: string
  updated_at?: string
}

export type BlogPostSearchResult = {
  blogPosts: Array<BlogPost>
  pagination: Pagination
}

export type BlogPostDetailPageData = {
  blogPost: BlogPost
  canonicalUrl: string
}

type GameSearchPayload = {
  query?: string
  locale?: Locale
  page?: number
  limit?: number
  platform?: string
  category?: string
  sort?: GameSearchSort
}

type GameDetailPayload = {
  id: string
  locale?: Locale
}

type LiveRoomSearchPayload = {
  page?: number
  limit?: number
}

type RandomGamePayload = {
  platform?: string
}

type RelatedGamesPayload = {
  category?: string
  currentId: string
  platform?: string
}

type BlogPostSearchPayload = {
  keyword?: string
  page?: number
  limit?: number
  includeContent?: boolean
}

type BlogPostDetailPayload = {
  id: string
  locale?: Locale
}

type FilterOptionResponse = {
  success: true
  data: Array<FilterOption>
}

type GameSearchResponse = {
  success: true
  data: Array<PublicGame>
  pagination: Pagination
}

type GameDetailResponse = {
  success: true
  data: PublicGame
}

type LiveRoomSearchResponse = {
  success: true
  count: number
  items: Array<PublicLiveRoom>
  pagination: Pagination
}

type RandomGame = Pick<PublicGame, '_id' | 'url_slug'>

type BlogPostSearchResponse = {
  success: true
  blogPosts: Array<BlogPost>
  pagination: Pagination
}

type BlogPostDetailResponse = {
  success: true
  blogPost: BlogPost
}

function normalizePage(page: unknown) {
  const parsed = Number(page)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1
}

function normalizeLimit(limit: unknown) {
  const parsed = Number(limit)

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return PAGE_SIZE
  }

  return Math.min(parsed, MAX_PAGE_SIZE)
}

function normalizeLocale(locale: unknown): Locale {
  return locale === 'zh-TW' || locale === 'en' || locale === 'ja'
    ? locale
    : 'zh-CN'
}

function normalizeSort(sort: unknown): GameSearchSort {
  if (
    sort === 'popular' ||
    sort === 'weekly' ||
    sort === 'rising' ||
    sort === 'oldest' ||
    sort === 'name_asc' ||
    sort === 'likes' ||
    sort === 'plays_count' ||
    sort === 'views' ||
    sort === 'likes_count' ||
    sort === 'views_count'
  ) {
    return sort
  }

  return 'newest'
}

function addOptionalParam(
  params: URLSearchParams,
  key: string,
  value: string | undefined,
) {
  const trimmed = value?.trim()

  if (trimmed) {
    params.set(key, trimmed)
  }
}

async function fetchJson<T>(path: string, params: URLSearchParams) {
  const query = params.toString()
  const url = `${API_BASE_URL}${path}${query ? `?${query}` : ''}`
  const now = Date.now()
  const cached = publicApiCache.get(url)
  if (cached && cached.expiresAt > now) return cached.value as Promise<T>
  if (cached) publicApiCache.delete(url)

  const value = fetchWithTimeoutRetry(url).then(async (response) => {
    if (response.status === 404 && (path === '/api/game/detail' || path.startsWith('/api/blog-posts/'))) {
      throw notFound()
    }
    if (!response.ok) throw new Error(`GGEMU API request failed with ${response.status}`)
    return response.json() as Promise<T>
  })
  publicApiCache.set(url, { expiresAt: now + PUBLIC_API_CACHE_TTL_MS, value })
  if (publicApiCache.size > PUBLIC_API_CACHE_LIMIT) {
    const oldestKey = publicApiCache.keys().next().value
    if (oldestKey) publicApiCache.delete(oldestKey)
  }
  value.catch(() => {
    if (publicApiCache.get(url)?.value === value) publicApiCache.delete(url)
  })
  return value
}

async function fetchGames(params: URLSearchParams, includeCoinMode = true) {
  const result = await fetchJson<GameSearchResponse>('/api/games/search', params)
  const games = includeCoinMode
    ? result.data
    : result.data.filter((game) => !isCoinModeGame(game))

  return {
    games,
    pagination: includeCoinMode
      ? result.pagination
      : { ...result.pagination, total: Math.max(0, result.pagination.total - (result.data.length - games.length)) },
  } satisfies GameSearchResult
}

function getGameId(game: PublicGame) {
  return game.url_slug?.trim() || game._id?.trim() || ''
}

function getAbsoluteGameUrl(origin: string, locale: Locale, game: PublicGame, fallbackId: string) {
  const id = encodeURIComponent(getGameId(game) || fallbackId)

  return `${origin}/${locale}/games/${id}`
}

function getBlogPostId(blogPost: BlogPost) {
  return blogPost.slug?.trim() || blogPost._id?.trim() || ''
}

function getAbsoluteBlogPostUrl(
  origin: string,
  locale: Locale,
  blogPost: BlogPost,
  fallbackId: string,
) {
  const id = encodeURIComponent(getBlogPostId(blogPost) || fallbackId)

  return `${origin}/${locale}/blog/${id}`
}

function isSameGame(game: PublicGame, id: string) {
  return getGameId(game) === id
}

function dedupeGames(games: Array<PublicGame>) {
  const seen = new Set<string>()

  return games.filter((game) => {
    const id = getGameId(game)

    if (!id || seen.has(id)) {
      return false
    }

    seen.add(id)
    return true
  })
}

function normalizeFilterOptions(options: Array<FilterOption>) {
  const seen = new Set<string>()

  return options.filter((option) => {
    const name = option.name?.trim()

    if (!name || seen.has(name)) {
      return false
    }

    seen.add(name)
    return true
  })
}

function normalizePlatformKey(value: string | undefined) {
  return value?.trim().toLowerCase() ?? ''
}

function getHrefLastSegment(href: string | undefined) {
  const cleaned = href?.trim().split(/[?#]/)[0]?.replace(/\/+$/, '')

  return cleaned?.split('/').pop()
}

function resolvePlatformName(value: string, platforms: Array<FilterOption>) {
  const key = normalizePlatformKey(value)
  const matched = platforms.find((platform) => {
    return [
      platform.name,
      platform.slug,
      getHrefLastSegment(platform.href),
    ].some((candidate) => normalizePlatformKey(candidate) === key)
  })

  return matched?.name?.trim() || value
}

function parseRandomPlatforms(value: string | undefined, platforms: Array<FilterOption>) {
  const seen = new Set<string>()
  const resolved = value
    ?.split(',')
    .map((platform) => platform.trim())
    .filter(Boolean)
    .map((platform) => resolvePlatformName(platform, platforms)) ?? []

  return resolved.filter((platform) => {
    const key = normalizePlatformKey(platform)

    if (!key || seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

function pickRandomItem<T>(items: Array<T>) {
  return items[Math.floor(Math.random() * items.length)]
}

function pickRandomPlatform(value: string | undefined, platforms: Array<FilterOption>) {
  const resolvedPlatforms = parseRandomPlatforms(value, platforms)

  return resolvedPlatforms.length > 0 ? pickRandomItem(resolvedPlatforms) : undefined
}

function isOnlinePlayableGame(game: PublicGame) {
  return game.play_online === 1 && (game.play_device === 0 || game.play_device === 2)
}

function toRandomGame(game: PublicGame): RandomGame {
  return {
    _id: game._id,
    url_slug: game.url_slug,
  }
}

async function fetchRandomPlayableGame(platform: string | undefined) {
  const randomPageSize = 20
  const baseParams = new URLSearchParams({
    limit: '1',
    page: '1',
    play_online: '1',
  })

  addOptionalParam(baseParams, 'platform', platform)

  const firstPage = await fetchGames(baseParams)
  const total = firstPage.pagination.total

  if (total <= 0) {
    return null
  }

  for (let attempt = 0; attempt < Math.min(total, 8); attempt += 1) {
    const params = new URLSearchParams(baseParams)
    params.set('limit', String(randomPageSize))
    params.set(
      'page',
      String(Math.floor(Math.random() * Math.ceil(total / randomPageSize)) + 1),
    )

    const result = await fetchGames(params)
    const playableGames = result.games.filter(isOnlinePlayableGame)

    if (playableGames.length > 0) {
      return toRandomGame(pickRandomItem(playableGames))
    }
  }

  return null
}

async function fetchRelatedGames({
  category,
  currentId,
  platform,
}: {
  category?: string
  currentId: string
  platform?: string
}) {
  const categoryParams = new URLSearchParams({
    is_gcoin_game: NON_GCOIN_GAME,
    limit: '12',
    page: '1',
    play_online: '1',
    sort: 'popular',
  })
  const platformParams = new URLSearchParams({
    is_gcoin_game: NON_GCOIN_GAME,
    limit: '12',
    page: '1',
    play_online: '1',
    sort: 'popular',
  })

  addOptionalParam(categoryParams, 'category', category)
  addOptionalParam(platformParams, 'platform', platform)

  const [categoryResult, platformResult] = await Promise.all([
    category ? fetchGames(categoryParams).catch(() => null) : null,
    platform ? fetchGames(platformParams).catch(() => null) : null,
  ])

  const relatedByCategory = dedupeGames(categoryResult?.games ?? [])
    .filter((game) => !isSameGame(game, currentId))
    .slice(0, 10)
  const relatedByPlatform = dedupeGames(platformResult?.games ?? [])
    .filter((game) => !isSameGame(game, currentId))
    .slice(0, 10)

  return { relatedByCategory, relatedByPlatform }
}

async function fetchBlogPosts(params: URLSearchParams) {
  const result = await fetchJson<BlogPostSearchResponse>('/api/blog-posts', params)

  return {
    blogPosts: result.blogPosts,
    pagination: result.pagination,
  } satisfies BlogPostSearchResult
}

export const searchGames = createServerFn({ method: 'GET' })
  .validator((payload: GameSearchPayload) => ({
    query: payload.query ?? '',
    locale: normalizeLocale(payload.locale),
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
    platform: payload.platform ?? '',
    category: payload.category ?? '',
    sort: normalizeSort(payload.sort),
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({
      is_gcoin_game: NON_GCOIN_GAME,
      page: String(data.page),
      limit: String(data.limit),
      play_online: '1',
    })

    addOptionalParam(params, 'query', resolveCoinModeSearchQuery(data.query))
    addOptionalParam(params, 'platform', data.platform)
    addOptionalParam(params, 'category', data.category)
    addOptionalParam(
      params,
      'sort',
      data.sort === 'weekly' || data.sort === 'rising' ? 'popular' : data.sort,
    )

    const result = await fetchGames(params)

    if (data.sort === 'weekly') {
      result.games.sort((left, right) => weeklyTrendScore(right) - weeklyTrendScore(left))
    } else if (data.sort === 'rising') {
      result.games.sort((left, right) => risingScore(right) - risingScore(left))
    }

    return {
      ...result,
      games: result.games.map(game => localizeCoinModeGame(game, data.locale)),
    }
  })

export const searchCoinModeGames = createServerFn({ method: 'GET' })
  .validator((payload: { locale?: Locale }) => ({
    locale: normalizeLocale(payload.locale),
  }))
  .handler(async ({ data }) => {
    const results = await Promise.all(
      COIN_MODE_GAME_QUERIES.map((query) =>
        fetchGames(new URLSearchParams({
          is_gcoin_game: NON_GCOIN_GAME,
          limit: '20',
          page: '1',
          play_online: '1',
          query,
          sort: 'name_asc',
        }), true),
      ),
    )
    const games = dedupeGames(results.flatMap((result) => result.games))
      .filter((game) => isCoinModeGame(game))
      .map(game => localizeCoinModeGame(game, data.locale))

    return {
      games,
      pagination: { limit: games.length || 1, page: 1, pages: 1, total: games.length },
    } satisfies GameSearchResult
  })

export function isCoinModeGame(game: Pick<PublicGame, 'name'> | string | undefined) {
  return getCoinModeGameRequiredRank(game) !== null
}

export function getCoinModeGameCost(game: Pick<PublicGame, 'name'> | string | undefined) {
  return getCoinModeGameRequiredRank(game) === null ? null : 0
}

export function getCoinModeGameRequiredRank(game: Pick<PublicGame, 'name'> | string | undefined) {
  const name = typeof game === 'string' ? game : game?.name
  const normalized = name?.trim().toLocaleLowerCase() ?? ''
  return COIN_MODE_GAME_RANKS[normalized] ?? null
}

export function getCoinModeGameMinimumBalance(_game: Pick<PublicGame, 'name'> | string | undefined) {
  return 0
}

function resolveCoinModeSearchQuery(query: string) {
  const normalized = query.trim().toLocaleLowerCase()
  const matched = Object.entries(COIN_MODE_CHINESE_NAMES)
    .find(([, chineseName]) => normalized.includes(chineseName.toLocaleLowerCase()))
  return matched ? matched[0] : query
}

function localizeCoinModeGame(game: PublicGame, locale: Locale) {
  const originalName = game.name?.trim() || ''
  const chineseName = COIN_MODE_CHINESE_NAMES[originalName.toLocaleLowerCase()]
  if (!chineseName) return game

  const searchAliases = [game.keywords, originalName, chineseName]
    .filter(Boolean)
    .join(', ')

  return {
    ...game,
    original_name: game.original_name || originalName,
    keywords: searchAliases,
    name: locale === 'zh-CN' || locale === 'zh-TW' ? chineseName : originalName,
  }
}

function weeklyTrendScore(game: PublicGame) {
  const week = Math.floor(Date.now() / 604_800_000)
  const identity = game.url_slug || game._id || game.name || ''
  let hash = week
  for (const character of identity) hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  const weeklyWeight = 0.72 + (hash % 57) / 100
  return ((game.plays_count ?? 0) * 2 + (game.views_count ?? 0) + (game.likes_count ?? 0) * 8) * weeklyWeight
}

function risingScore(game: PublicGame) {
  const views = Math.max(game.views_count ?? 0, 1)
  const plays = game.plays_count ?? 0
  const likes = game.likes_count ?? 0
  return (plays / views) * 10_000 + (likes / views) * 25_000 + Math.log10(views + 10) * 10
}

export async function loadMahjongGames(locale: Locale) {
  const games = await loadCuratedGames(locale, [...ARCADE_MAHJONG_GAME_QUERIES, ...ARCADE_MAHJONG_NEW_GAMES.map(game => game.name)], [])
  const catalog = ARCADE_MAHJONG_NEW_GAMES.map(game => ({
    ...games.find(item => item.url_slug === game.url_slug),
    ...game,
  }))
  return dedupeGames([...catalog, ...games])
    .sort((left, right) => (right.views_count ?? 0) - (left.views_count ?? 0))
}

export const getHomeMahjongGames = createServerFn({ method: 'GET' })
  .validator((payload: { locale: Locale }) => ({ locale: normalizeLocale(payload.locale) }))
  .handler(({ data }) => loadMahjongGames(data.locale))

export async function loadCuratedGames(locale: Locale, queries: readonly string[], additions: readonly PublicGame[]) {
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

// Room titles can be localized or decorated by the upstream service.
const rankedLiveIds = new Set([
  '6aa523cd44df121bb82414d1', 'wiggie-waggie-arcade-1994',
  '6a8fd99f407b36a9717cbf69', 'wow-new-fantasia-arcade-2002',
  '6a8fd92d407b36a9717cbf4c', 'excelsior-arcade-1995',
])

function isRankedLiveGame(game: PublicGame) {
  return rankedLiveIds.has(game._id ?? '') || rankedLiveIds.has(game.url_slug ?? '')
    || isCoinModeGame(game) || isCoinModeGame(game.original_name)
}

function localLiveGame(room: PublicGame, catalog: PublicGame[]) {
  const title = (name?: string) => normalizeArcadeMahjongGameName(name?.normalize('NFKC').replace(/\bgcoin\b/gi, '').replace(/[【】()[\]（）]/g,''))
  return catalog.find(g => (g._id && g._id === room._id) || (g.url_slug && g.url_slug === room.url_slug))
    ?? catalog.find(g => !!title(g.name) && title(g.name) === title(room.name))
}

export const searchLiveRooms = createServerFn({ method: 'GET' })
  .validator((payload: LiveRoomSearchPayload) => ({
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
  }))
  .handler(async ({ data }) => {
    const fetchPage = (page: number) => fetchJson<LiveRoomSearchResponse>(
      '/api/live/rooms', new URLSearchParams({ page: String(page), limit: '100' }),
    )
    const first = await fetchPage(1)
    const rooms = [...first.items]
    for (let page = 2; page <= first.pagination.pages; page++) {
      rooms.push(...(await fetchPage(page)).items)
    }
    const hasGCoin = (game: { name?: string; is_gcoin_game?: unknown }) =>
      Number(game.is_gcoin_game) === 1 || /\bgcoin\b/i.test((game.name ?? '').normalize('NFKC'))
    // Confirmed upstream-only live game. Match its identity across localized titles.
    const candidates = rooms.filter(({ game }) => game && !isRankedLiveGame(game) && game._id !== '6b1437c165ffd66a835a16d3' && game.url_slug !== 'golden-pig-blessing-fruit-machine-html-2010')
    let catalog: Promise<PublicGame[]> | undefined
    const matchCatalog = async (game: PublicGame) => localLiveGame(game, await (catalog ??= loadMahjongGames('zh-CN')))
    const localLinks = new Map<string,string>()
    const playable = new Set<string>()
    const ids = [...new Set(candidates.map(r => r.game?._id || r.game?.url_slug).filter(Boolean))]
    for (let offset = 0; offset < ids.length; offset += 8) {
      await Promise.all(ids.slice(offset, offset + 8).map(async id => {
        try {
          const { data: game } = await fetchJson<GameDetailResponse>('/api/game/detail', new URLSearchParams({ id }))
          if (!game || isRankedLiveGame(game)) return
          const roomGame = candidates.find(r => (r.game._id || r.game.url_slug) === id)!.game
          if (hasGCoin(game) || hasGCoin(roomGame)) {
            const local = await matchCatalog({...roomGame, ...game}) ?? await matchCatalog(roomGame)
            const link = local?.url_slug || local?._id
            if (!link) return
            localLinks.set(id, link)
          } else if (game.play_online !== 1) return
          playable.add(id)
        } catch { /* Omit rooms with unavailable game details for this refresh. */ }
      }))
    }
    const visible = [...new Map(candidates.filter(r => playable.has(r.game?._id || r.game?.url_slug)).map(r => [r.roomId, r])).values()]
    const start = (data.page - 1) * data.limit
    return {
      rooms: visible.slice(start, start + data.limit).map(room => {
        const local = localLinks.get(room.game._id || room.game.url_slug)
        return local ? {...room, game: {...room.game, url_slug:local}} : room
      }),
      pagination: { page: data.page, limit: data.limit, total: visible.length, pages: Math.ceil(visible.length / data.limit) },
    } satisfies LiveRoomSearchResult
  })

const themePlatformsCache = createThemeGameCache<Array<FilterOption>>(86_400_000)

const consolePreviewPools = createThemeGameCache<GameSearchResult>(86_400_000)
const companionNames = new Set(arcadeLibrary.map(game => game.english.toLowerCase()))

export const getHomeConsolePreviews = createServerFn({ method: 'GET' })
  .validator((value: { platform: string }) => ({ platform: String(value.platform).slice(0, 120) }))
  .handler(async ({ data }) => {
    const all = data.platform === 'all-games'
    const companions = data.platform === 'arcade-companions'
    const names = (await loadThemePlatforms()).map(item => item.name)
    const selection = all ? [''] : companions ? ['Arcade'] : names.filter(name => {
      if (data.platform === 'theme-merged-md') return ['genesis', 'sega genesis'].includes(name.toLowerCase())
      if (data.platform === 'theme-merged-flash') return ['flash', 'html5'].includes(name.toLowerCase())
      return name === data.platform
    })
    if (!selection.length) return { games: [], pagination: { page: 1, pages: 1, limit: 1, total: 0 } }
    return consolePreviewPools.load(data.platform, async () => {
      const parts = await Promise.all(selection.map(platform => collectPreviewPage(page => {
        const params = new URLSearchParams({ page: String(page), limit: '100', sort: 'popular', is_gcoin_game: NON_GCOIN_GAME, play_online: '1' })
        addOptionalParam(params, 'platform', platform)
        return fetchGames(params)
      }, companions ? game => companionNames.has((game.name || '').toLowerCase()) : undefined)))
      const games = parts.flatMap(part => part.games)
      const total = companions ? arcadeLibrary.length : parts.reduce((sum, part) => sum + part.pagination.total, 0)
      return { games, pagination: { page: 1, pages: 1, limit: games.length || 1, total } }
    })
  })

function loadThemePlatforms() {
  return themePlatformsCache.load('platforms', async () => {
    const result = await fetchJson<FilterOptionResponse>('/api/games/platforms', new URLSearchParams())
    return normalizeFilterOptions(result.data)
  })
}

export const getThemePlatforms = createServerFn({ method: 'GET' })
  .handler(async () => ({ platforms: await loadThemePlatforms() }))

export const getGameFilterOptions = createServerFn({ method: 'GET' })
  .handler(async () => {
    const emptyParams = new URLSearchParams()
    const [platformsResult, genresResult] = await Promise.all([
      fetchJson<FilterOptionResponse>('/api/games/platforms', emptyParams),
      fetchJson<FilterOptionResponse>('/api/games/genres', emptyParams),
    ])

    return {
      platforms: normalizeFilterOptions(platformsResult.data),
      categories: normalizeFilterOptions(genresResult.data),
    } satisfies GameFilterOptions
  })

export const getRandomPlayableGame = createServerFn({ method: 'GET' })
  .validator((payload: RandomGamePayload) => ({
    platform: payload.platform?.trim(),
  }))
  .handler(async ({ data }) => {
    const platformsResult = await fetchJson<FilterOptionResponse>(
      '/api/games/platforms',
      new URLSearchParams(),
    )
    const platform = pickRandomPlatform(
      data.platform,
      normalizeFilterOptions(platformsResult.data),
    )

    return fetchRandomPlayableGame(platform)
  })

export const getGameDetail = createServerFn({ method: 'GET' })
  .validator((payload: GameDetailPayload) => ({
    id: payload.id,
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({ id: data.id })
    const result = await fetchJson<GameDetailResponse>('/api/game/detail', params)

    return result.data
  })

export const getGameDetailPageData = createServerFn({ method: 'GET' })
  .validator((payload: GameDetailPayload) => ({
    id: payload.id,
    locale: normalizeLocale(payload.locale),
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({ id: data.id })
    const result = await fetchJson<GameDetailResponse>('/api/game/detail', params)
    const game = localizeCoinModeGame(result.data, data.locale)
    return {
      canonicalUrl: getAbsoluteGameUrl(SITE_ORIGIN, data.locale, game, data.id),
      game,
    } satisfies GameDetailPageData
  })

export const getRelatedGamePageData = createServerFn({ method: 'GET' })
  .validator((payload: RelatedGamesPayload) => ({
    category: payload.category,
    currentId: payload.currentId,
    platform: payload.platform,
  }))
  .handler(async ({ data }) => {
    return fetchRelatedGames(data) satisfies Promise<RelatedGamesData>
  })

export const searchBlogPosts = createServerFn({ method: 'GET' })
  .validator((payload: BlogPostSearchPayload) => ({
    keyword: payload.keyword ?? '',
    page: normalizePage(payload.page),
    limit: normalizeLimit(payload.limit),
    includeContent: payload.includeContent ?? false,
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({
      page: String(data.page),
      limit: String(data.limit),
    })

    addOptionalParam(params, 'keyword', data.keyword)

    if (data.includeContent) {
      params.set('includeContent', '1')
    }

    return fetchBlogPosts(params)
  })

export const getBlogPostDetailPageData = createServerFn({ method: 'GET' })
  .validator((payload: BlogPostDetailPayload) => ({
    id: payload.id,
    locale: normalizeLocale(payload.locale),
  }))
  .handler(async ({ data }) => {
    const result = await fetchJson<BlogPostDetailResponse>(
      `/api/blog-posts/${encodeURIComponent(data.id)}`,
      new URLSearchParams(),
    )
    return {
      blogPost: result.blogPost,
      canonicalUrl: getAbsoluteBlogPostUrl(
        SITE_ORIGIN,
        data.locale,
        result.blogPost,
        data.id,
      ),
    } satisfies BlogPostDetailPageData
  })
import { fetchWithTimeoutRetry } from '#/lib/fetch-with-timeout-retry'
