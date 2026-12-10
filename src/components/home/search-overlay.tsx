import { searchGameSections } from '#/lib/game-section-search'
import { Link } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'

import {
  GameCardPreviewVideo,
  gameCardPreviewHandlers,
} from '#/components/game-card-preview'
import type { GameFilterOptions, GameSearchResult, Locale, PublicGame } from '#/lib/ggemu'
import { searchGames } from '#/lib/ggemu'

import { getSearchPlaceholder } from './shared'
import { getPlatformLabel } from '#/lib/platform-label'
import { getGameCardDisplayName } from '#/lib/game-display-name'
import type { Filters, HomeCopy } from './types'

const emptyFilters: Filters = { query: '', platform: '', category: '', sort: 'newest' }

function validFilters(value: Partial<Filters> | null): value is Filters {
  return !!value && typeof value.query === 'string' && typeof value.platform === 'string'
    && typeof value.category === 'string' && ['newest', 'popular', 'oldest', 'name_asc'].includes(value.sort ?? '')
}

export function HomeSearchOverlay({
  filterOptions,
  gameTotal,
  isOpen,
  initialQuery = '',
  lang,
  onClose,
  t,
}: {
  filterOptions: GameFilterOptions
  gameTotal: number
  isOpen: boolean
  initialQuery?: string
  lang: Locale
  onClose: () => void
  t: HomeCopy
}) {
  const runSearch = useServerFn(searchGames)
  const memoryKey = JSON.stringify(['game-search', lang, initialQuery])
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const submitted = useRef<Filters | null>(null)
  const request = useRef(0)
  const [result, setResult] = useState<GameSearchResult | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [applied, setApplied] = useState<Filters | null>(() => initialQuery.trim() ? { ...emptyFilters, query: initialQuery } : null)
  const sectionGames = applied ? searchGameSections(applied.query, lang, applied.platform, applied.category, applied.sort) : []
  const searchGamesList = result?.games ?? []
  const searchPlaceholder = getSearchPlaceholder(t, gameTotal)

  useEffect(() => {
    if (!isOpen) return
    let draft = { ...emptyFilters, query: initialQuery }
    let lastSearch: Filters | null = initialQuery.trim() ? draft : null
    try {
      const saved = JSON.parse(sessionStorage.getItem(memoryKey) ?? 'null')
      if (validFilters(saved?.draft)) {
        draft = saved.draft
        lastSearch = validFilters(saved.submitted) ? saved.submitted : null
      }
    } catch { /* Storage is optional. */ }
    setFilters(draft)
    setApplied(lastSearch)
    submitted.current = lastSearch
    setResult(null)
    setIsSearching(false)
    if (lastSearch) void searchOverlayGames(lastSearch)
    return () => { request.current++ }
  }, [initialQuery, isOpen, memoryKey])

  function remember(draft: Filters) {
    try { sessionStorage.setItem(memoryKey, JSON.stringify({ draft, submitted: submitted.current })) } catch {}
  }

  async function searchOverlayGames(nextFilters: Filters) {
    const id = ++request.current
    setIsSearching(true)

    try {
      const nextResult = await runSearch({
        data: {
          query: nextFilters.query,
          limit: 24,
          locale: lang,
          page: 1,
          platform: nextFilters.platform,
          category: nextFilters.category,
          sort: nextFilters.sort,
        },
      })

      if (id === request.current) setResult(nextResult)
    } catch {
      if (id === request.current) setResult({ games: [], pagination: { total: 0, page: 1, limit: 24, pages: 1 } })
    } finally {
      if (id === request.current) setIsSearching(false)
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit(filters)
  }

  function submit(next: Filters) {
    setApplied(next)
    submitted.current = next
    remember(next)
    void searchOverlayGames(next)
  }

  function updateFilter<Key extends keyof Filters>(key: Key, value: Filters[Key]) {
    const next = { ...filters, [key]: value }
    setFilters(next)
    remember(next)
  }

  function resetSearch() {
    request.current++
    setApplied(null)
    submitted.current = null
    setFilters(emptyFilters)
    remember(emptyFilters)
    setIsSearching(false)
    setResult(null)
  }

  return (
    <>
      <aside
        className="mx-auto flex w-full max-w-6xl flex-col bg-base-100"
      >
        <header className="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <h1 className="text-xl font-semibold">{t.search}</h1>
          <button className="btn btn-ghost btn-sm btn-square" onClick={onClose} type="button">
            <i className="ri-close-line text-xl" />
          </button>
        </header>

        <form className="grid gap-3 border-b border-base-300 p-4" onSubmit={handleSearch}>
          <div className="flex items-center gap-1 rounded-full border border-base-300 bg-base-100 py-1 pl-4 pr-1">
          <input
            autoFocus={isOpen}
            className="h-9 min-w-0 flex-1 bg-transparent text-base-content outline-none"
            onChange={(event) => updateFilter('query', event.currentTarget.value)}
            placeholder={searchPlaceholder}
            type="search"
            value={filters.query}
          />
          <button className="btn btn-sm shrink-0 rounded-full border-0 bg-red-600 text-white hover:bg-red-700" disabled={isSearching} type="submit">
            <i className="ri-search-line" />
            {t.search}
          </button>
          <button className="btn btn-ghost btn-sm shrink-0 rounded-full" onClick={resetSearch} disabled={isSearching} type="button">
            <i className="ri-refresh-line" />{t.reset}
          </button>
          </div>

          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
            <select aria-label={t.allPlatforms} className="select select-bordered w-auto shrink-0" value={filters.platform} onChange={(event) => updateFilter('platform', event.currentTarget.value)}>
              <option value="">{t.allPlatforms}</option>
              {filterOptions.platforms.map((platform) => <option key={platform.name} value={platform.name}>{getPlatformLabel(platform.name, lang)}</option>)}
            </select>
            <select aria-label={t.allCategories} className="select select-bordered w-auto shrink-0" value={filters.category} onChange={(event) => updateFilter('category', event.currentTarget.value)}>
              <option value="">{t.allCategories}</option>
              {filterOptions.categories.map((category) => <option key={category.name} value={category.name}>{category.name}</option>)}
            </select>
            {([
              ['newest', t.newest], ['popular', t.popular], ['oldest', t.oldest], ['name_asc', t.nameAsc],
            ] as const).map(([sort, label]) => (
              <button key={sort} type="button" aria-pressed={filters.sort === sort} disabled={isSearching}
                className={`shrink-0 whitespace-nowrap px-3 py-2 text-sm ${filters.sort === sort ? 'font-medium text-red-600' : 'text-base-content/70'}`}
                onClick={() => {
                  const next = { ...filters, sort }
                  setFilters(next)
                  submit(next)
                }}>{label}</button>
            ))}
          </div>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {result || sectionGames.length ? (
            searchGamesList.length + sectionGames.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {sectionGames.map(game => (
                  <a key={game.section + game.id} href={game.href} className="overflow-hidden rounded-lg border border-base-300 shadow-sm hover:border-primary/40">
                    <img loading="lazy" alt="" src={game.cover} className="aspect-square w-full object-cover" />
                    <div className="p-2 text-xs"><small>{game.label}</small><div className="font-medium">{game.title}</div></div>
                  </a>
                ))}
                {searchGamesList.map((game) => (
                  <SearchResultCard
                    game={game}
                    key={game._id ?? game.url_slug ?? game.name}
                    lang={lang}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-box border border-base-300 p-8 text-center text-sm text-base-content/60">
                {t.empty}
              </div>
            )
          ) : (
            <div className="rounded-box border border-dashed border-base-300 p-8 text-center text-sm text-base-content/60">
              {t.search}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}

function SearchResultCard({
  game,
  lang,
}: {
  game: PublicGame
  lang: Locale
}) {
  const gameId = game.url_slug || game._id || ''
  const displayName = getGameCardDisplayName(game, lang)

  return (
    <Link
      className="group overflow-hidden rounded-lg border border-base-300 bg-base-100 shadow-sm transition hover:border-primary/40 hover:shadow-md"
      {...gameCardPreviewHandlers}
      params={{ gameId, locale: lang }}
      search={{}}
      to="/$locale/games/$gameId"
    >
      <div className="relative aspect-square overflow-hidden bg-base-200">
        {game.game_cover ? (
          <img
            alt={displayName}
            className="h-full w-full object-cover"
            loading="lazy"
            src={game.game_cover}
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-base-content/50">
            Retro
          </div>
        )}
        <GameCardPreviewVideo src={game.game_video} />
      </div>
      <div className="p-2 text-[12px] font-medium leading-tight">
        <span className="line-clamp-2">{displayName}</span>
      </div>
    </Link>
  )
}
