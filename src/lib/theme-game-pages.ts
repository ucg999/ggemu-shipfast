import type { GameSearchResult, Locale } from './ggemu.ts'
import { createThemeGameCache } from './theme-game-cache.ts'

const pageCache = createThemeGameCache<GameSearchResult>(3_600_000, 'pro-pages-v2')
type FetchPage = (options: { data: { platform?: string; locale: Locale; page: number; limit: number; query: string; sort: 'newest' | 'name_asc' } }) => Promise<GameSearchResult>

// Merged platforms occupy consecutive ranges. Read only pages intersecting the
// visible range; the first page of each source supplies its count and is reused.
export async function loadThemeGamePage(
  fetchPage: FetchPage,
  options: { platforms: Array<string | undefined>; locale: Locale; page: number; query: string; newest?: boolean },
  current: () => boolean = () => true,
): Promise<GameSearchResult> {
  const limit = 24, query = options.query.trim(), sort = options.newest ? 'newest' : 'name_asc'
  const platforms = [...new Set(options.platforms)]
  const read = (platform: string | undefined, page: number) => {
    if (!current()) throw new DOMException('Superseded', 'AbortError')
    const data = { platform, locale: options.locale, page, limit, query, sort } as const
    return pageCache.load(JSON.stringify(data), () => fetchPage({ data }))
  }
  const first = await Promise.all(platforms.map(platform => read(platform, 1)))
  if (!current()) throw new DOMException('Superseded', 'AbortError')
  const total = first.reduce((sum, value) => sum + value.pagination.total, 0)
  const pages = Math.max(1, Math.ceil(total / limit)), page = Math.max(1, Math.min(options.page, pages))
  const start = (page - 1) * limit, end = start + limit, games: GameSearchResult['games'] = []
  let offset = 0
  for (let i = 0; i < platforms.length; i++) {
    const count = first[i].pagination.total
    const from = Math.max(0, start - offset), to = Math.min(count, end - offset)
    if (from < to) {
      for (let sourcePage = Math.floor(from / limit) + 1; sourcePage <= Math.ceil(to / limit); sourcePage++) {
        const result = sourcePage === 1 ? first[i] : await read(platforms[i], sourcePage)
        const base = (sourcePage - 1) * limit
        games.push(...result.games.slice(Math.max(0, from - base), Math.min(limit, to - base)))
      }
    }
    offset += count
  }
  return { games, pagination: { total, page, limit, pages } }
}
