import { classicGameCopy } from '#/lib/classic-game-copy'
import { ClassicGuide, ClassicGuideNav } from '#/components/classic-guide'
import { classicLibraryHref } from '#/lib/arcade-mahjong-games'
import { getGameAlphabetIndex } from '#/lib/game-alphabet-index'
import { exclusiveArcadeRoutes, yakyukenId, yakyukenPath } from '#/lib/exclusive-games'
import { gameCardLinkEvents } from '#/components/game-card-entry'
import { PspLikeButton } from '#/components/psp-like-button'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import type { MouseEvent } from 'react'

import { SiteLayout } from '#/components/site-layout'
import { recordCoinGameClick } from '#/components/coin-game-visits'
import { RedBlueArenaCard } from '#/components/red-blue-arena-card'
import { PokeArenaCard } from '#/components/poke-arena-card'
import { PokerKingCard } from '#/components/poker-king-card'
import { GameCardPreviewVideo, gameCardPreviewHandlers } from '#/components/game-card-preview'
import type { Locale, PublicGame } from '#/lib/ggemu'
import { searchGames } from '#/lib/ggemu'
import { getI18n, normalizeLocale } from '#/lib/i18n'
import { getPlatformLabel } from '#/lib/platform-label'
import { getGameCardDisplayName } from '#/lib/game-display-name'
import { getLocalizedSeoLinks, getSeoOrigin } from '#/lib/seo'
import { requestMemberLogin, useMemberSession } from '#/lib/member-client'

const ARCADE_PAGE_SIZE = 100
const ARCADE_VISIBLE_PAGE_SIZE = 48
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#']

export const Route = createFileRoute('/$locale/arcade')({
  loader: async ({ params }) => {
    const locale = normalizeLocale(params.locale)
    const [seoOrigin, firstPage] = await Promise.all([
      getSeoOrigin(),
      loadArcadePage(locale, 1),
    ])
    const remainingPages = await Promise.all(
      Array.from(
        { length: Math.max(0, firstPage.pagination.pages - 1) },
        (_, index) => loadArcadePage(locale, index + 2),
      ),
    )

    return {
      games: dedupeGames([
        ...firstPage.games,
        ...remainingPages.flatMap((result) => result.games),
      ]),
      seoOrigin,
    }
  },
  head: ({ loaderData, params }) => {
    const locale = normalizeLocale(params.locale)
    const t = getI18n(locale).arcade

    return {
      links: loaderData?.seoOrigin
        ? getLocalizedSeoLinks({ locale, origin: loaderData.seoOrigin, path: '/arcade' })
        : undefined,
      meta: [
        { title: t.seoTitle },
        { name: 'description', content: t.description },
      ],
    }
  },
  component: ArcadeModePage,
})

function ArcadeModePage() {
  const { games } = Route.useLoaderData()
  const { locale } = Route.useParams()
  const lang = normalizeLocale(locale)
  const t = getI18n(lang).arcade

  return <ArcadeLibraryContent description={t.description} games={games} lang={lang} />
}

type ArcadeLibraryFilter = 'all' | 'classic' | 'fighting' | 'action' | 'shooting' | 'sports' | 'puzzle' | 'street-fighter' | 'king-of-fighters'

function ArcadeLibraryContent({ description, games, lang }: { description: string; games: Array<PublicGame>; lang: Locale }) {
  const t = getI18n(lang).arcade
  const [filter, setFilter] = useState<ArcadeLibraryFilter>('all')
  const [query, setQuery] = useState('')
  const [letter, setLetter] = useState('ALL')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [page, setPage] = useState(1)
  const filters: Array<{ id: ArcadeLibraryFilter; label: string }> = [
    { id: 'all', label: lang === 'en' ? 'All Games' : '所有游戏' },
    { id: 'classic', label: lang === 'en' ? 'Classic Arcade' : '经典街机' },
    { id: 'fighting', label: lang === 'en' ? 'Fighting' : '格斗游戏' },
    { id: 'action', label: lang === 'en' ? 'Action & Beat ’em Up' : '闯关动作' },
    { id: 'shooting', label: lang === 'en' ? 'Shooters' : '射击游戏' },
    { id: 'sports', label: lang === 'en' ? 'Sports' : '体育游戏' },
    { id: 'puzzle', label: lang === 'en' ? 'Puzzle' : '益智游戏' },
  ]
  const collections: Array<{ id: ArcadeLibraryFilter; label: string }> = [
    { id: 'street-fighter', label: lang === 'en' ? 'Street Fighter' : '街霸' },
    { id: 'king-of-fighters', label: lang === 'en' ? 'The King of Fighters' : '拳皇' },
  ]
  const visibleGames = useMemo(() => games
    .filter((game) => matchesArcadeFilter(game, filter) && matchesArcadeQuery(game, query, lang))
    .filter((game) => query.trim() || letter === 'ALL' || getGameAlphabetIndex(game) === letter)
    .sort((left, right) => (right.plays_count ?? 0) - (left.plays_count ?? 0)), [filter, games, lang, letter, query])
  const pageCount = Math.max(1, Math.ceil(visibleGames.length / ARCADE_VISIBLE_PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const displayedGames = visibleGames.slice((currentPage - 1) * ARCADE_VISIBLE_PAGE_SIZE, currentPage * ARCADE_VISIBLE_PAGE_SIZE)

  useEffect(() => {
    setPage(1)
  }, [filter, letter, query])

  return <SiteLayout locale={lang}>
    <div className="flex w-full items-start">
      <aside className="sticky top-[72px] hidden h-[calc(100dvh-72px)] w-52 shrink-0 overflow-y-auto border-r border-base-300 bg-base-100 p-3 lg:block">
        <details open>
          <summary className="cursor-pointer list-none rounded-lg px-3 py-2 text-sm font-black">
            <i className="ri-gamepad-line mr-2" />{lang === 'en' ? 'Game Library (Arcade)' : '游戏库（街机游戏）'}
          </summary>
          <nav className="mt-1 space-y-0.5" aria-label={lang === 'en' ? 'Arcade categories' : '街机游戏分类'}>
            {filters.map(item => <ArcadeSidebarButton active={filter === item.id} key={item.id} label={item.label} onClick={() => { setFilter(item.id); setLetter('ALL') }} />)}
          </nav>
        </details>
        <div className="my-3 border-t border-base-300" />
        <p className="px-3 py-1 text-xs font-black uppercase tracking-wider text-base-content/45">{lang === 'en' ? 'Collections' : '游戏合集'}</p>
        <nav className="mt-1 space-y-0.5">
          {collections.map(item => <ArcadeSidebarButton active={filter === item.id} key={item.id} label={item.label} onClick={() => { setFilter(item.id); setLetter('ALL') }} />)}
        </nav>
        <div className="my-3 border-t border-base-300" />
        <Link className="flex items-center rounded-lg px-3 py-2 text-sm font-semibold transition hover:bg-base-200" params={{ locale: lang }} to="/$locale/blog"><i className="ri-article-line mr-2" />{lang === 'en' ? 'Blog' : '博客'}</Link>
      </aside>

      <main className="min-w-0 flex-1">
        <section className="border-b border-base-300 bg-base-100 px-4 py-7 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end gap-3">
            <h1 className="text-3xl font-black tracking-tight sm:text-5xl">{lang === 'en' ? 'Play Arcade Games Online for Free' : '免费在线畅玩街机游戏'}</h1>
            <span className="pb-1 text-base font-medium text-base-content/60">{formatGameTotal(visibleGames.length, lang)}</span>
          </div>
          <p className="mt-4 max-w-5xl text-base font-medium leading-relaxed text-base-content/70 sm:text-lg">{lang === 'en' ? description : '无需登录，在你的浏览器中免费在线畅玩海量经典街机游戏——从《拳皇》《恐龙快打》到《合金弹头》《街头霸王》，上百款街机神作一网打尽。智能AI随时带飞，带你一秒重温街机厅的黄金时代！'}</p>
        </section>

        <nav aria-label={lang === 'en' ? 'Arcade game index' : '街机游戏索引'} className="sticky top-[72px] z-30 border-b border-base-300 bg-base-100/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex gap-1 overflow-x-auto py-3">
            <LetterButton active={letter === 'ALL'} label={t.allGames} onClick={() => setLetter('ALL')} />
            {LETTERS.map(item => <LetterButton active={letter === item} key={item} label={item === '#' ? (lang === 'en' ? '0–9 / Other' : '数字 / 其他') : item} onClick={() => setLetter(item)} />)}
            <button aria-label={getI18n(lang).home.search} className={`btn btn-sm btn-square shrink-0 rounded-full border-0 ${isSearchOpen ? 'bg-base-content text-base-100' : 'btn-ghost'}`} onClick={() => setIsSearchOpen(current => !current)} title={getI18n(lang).home.search} type="button">
              <i className="ri-search-line text-lg" />
            </button>
            {isSearchOpen ? <label className="flex h-8 w-56 shrink-0 items-center gap-2 rounded-full border border-base-300 bg-base-100 px-3">
              <i className="ri-search-line text-base-content/45" />
              <input autoFocus className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-base-content/40" onChange={event => setQuery(event.currentTarget.value)} placeholder={t.searchPlaceholder} type="search" value={query} />
            </label> : null}
          </div>
        </nav>

        <div className="px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-base-300 bg-base-100 p-3 sm:flex-row sm:items-center">
          <select className="select select-sm select-bordered w-full sm:hidden" onChange={event => { setFilter(event.currentTarget.value as ArcadeLibraryFilter); setLetter('ALL') }} value={filter}>
            <optgroup label={lang === 'en' ? 'Game Library (Arcade)' : '游戏库（街机游戏）'}>{filters.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>
            <optgroup label={lang === 'en' ? 'Collections' : '游戏合集'}>{collections.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>
          </select>
          <span className="hidden min-w-0 flex-1 text-sm font-semibold text-base-content/55 sm:block">{filter === 'all' ? (lang === 'en' ? 'Popular arcade games' : '热门街机游戏') : [...filters, ...collections].find(item => item.id === filter)?.label}</span>
          <span className="whitespace-nowrap text-xs font-semibold text-base-content/50">{visibleGames.length} {lang === 'en' ? 'games' : '款游戏'}</span>
        </div>

        {displayedGames.length ? <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {displayedGames.map(game => <ArcadeLibraryGameCard game={game} key={game.url_slug || game._id} lang={lang} />)}
        </div> : <div className="rounded-2xl border border-base-300 p-12 text-center text-base-content/55">{t.empty}</div>}

        {visibleGames.length > ARCADE_VISIBLE_PAGE_SIZE ? <nav aria-label={lang === 'en' ? 'Arcade pagination' : '街机游戏翻页'} className="mt-8 flex items-center justify-center gap-3">
          <button className="btn btn-outline btn-sm min-w-24 rounded-full" disabled={currentPage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))} type="button">
            <i className="ri-arrow-left-s-line" />{lang === 'en' ? 'Previous' : '上一页'}
          </button>
          <span className="min-w-20 text-center text-sm font-semibold text-base-content/65">{currentPage} / {pageCount}</span>
          <button className="btn btn-outline btn-sm min-w-24 rounded-full" disabled={currentPage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))} type="button">
            {lang === 'en' ? 'Next' : '下一页'}<i className="ri-arrow-right-s-line" />
          </button>
        </nav> : null}

        </div>
      </main>
    </div>
  </SiteLayout>
}

function ArcadeSidebarButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return <button className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-sm transition ${active ? 'bg-black font-bold text-white' : 'hover:bg-base-200'}`} onClick={onClick} type="button">{label}</button>
}

function arcadeSearchText(game: PublicGame) {
  return [getGameCardDisplayName(game, 'zh-CN'), game.original_name, game.name, game.keywords, game.description, game.developer, ...(game.categories ?? [])].filter(Boolean).join(' ').toLocaleLowerCase()
}

function matchesArcadeQuery(game: PublicGame, query: string, lang: Locale) {
  const terms = query.trim().toLocaleLowerCase(lang).split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const text = arcadeSearchText(game)
  return terms.every(term => text.includes(term))
}

function matchesArcadeFilter(game: PublicGame, filter: ArcadeLibraryFilter) {
  if (filter === 'all') return true
  const text = arcadeSearchText(game)
  const year = Number(game.released_year ?? 0)
  if (filter === 'classic') return year > 0 && year <= 2000
  if (filter === 'king-of-fighters') return /king of fighters|拳皇|格斗之王|\bkof\b/.test(text)
  if (filter === 'street-fighter') return /street fighter|街头霸王|街霸/.test(text)
  if (filter === 'fighting') return /fighting|fighter|格斗|对战/.test(text)
  if (filter === 'action') return /action|beat.?em.?up|platform|adventure|动作|闯关|冒险/.test(text)
  if (filter === 'shooting') return /shoot|shooter|gun|射击|飞机/.test(text)
  if (filter === 'sports') return /sport|football|soccer|basketball|baseball|tennis|体育|足球|篮球|棒球|网球/.test(text)
  return /puzzle|quiz|board|mahjong|益智|解谜|方块|麻将/.test(text)
}

export function PlatformModeContent({
  body,
  classic = false,
  showViews = false,
  description,
  games,
  lang,
  layout = 'list',
  requireMember = false,
  showCoinChallenge = false,
  title,
}: {
  body: string
  classic?: boolean
  showViews?: boolean
  description: string
  games: Array<PublicGame>
  lang: Locale
  layout?: 'cards' | 'library-cards' | 'list'
  requireMember?: boolean
  showCoinChallenge?: boolean
  title: string
}) {
  const t = getI18n(lang).arcade
  const home = getI18n(lang).home
  const [letter, setLetter] = useState('ALL')
  const [query, setQuery] = useState('')
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const member = useMemberSession()
  const requireLogin = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!requireMember || member) return
    event.preventDefault()
    event.stopPropagation()
    requestMemberLogin()
  }
  const totalGamesLabel = t.allGames
  const coinChallengeTitle = getCoinChallengeTitle(lang)
  const redBlueArenaTitle = lang === 'en' ? 'Red vs Blue Arena' : lang === 'ja' ? '赤青アリーナ' : lang === 'zh-TW' ? '紅藍競技場' : '红蓝竞技场'
  const normalizedQuery = query.trim().toLocaleLowerCase(lang)
  const showPokeArenaCard=showCoinChallenge&&(letter==='ALL'||letter==='P'||letter==='B')&&(!normalizedQuery||'宝可梦竞技台 寶可夢競技台 pokemon pokémon poke arena ポケモン 游戏币'.includes(normalizedQuery))
  const showPokerKingCard=showCoinChallenge&&(letter==='ALL'||letter==='P')&&(!normalizedQuery||'扑克王 撲克王 poker king ポーカーキング 游戏币'.includes(normalizedQuery))
  const showCoinChallengeCard =
    showCoinChallenge &&
    letter === 'ALL' &&
    (!normalizedQuery ||
      coinChallengeTitle.toLocaleLowerCase(lang).includes(normalizedQuery))
  const showRedBlueArenaCard =
    showCoinChallenge &&
    letter === 'ALL' &&
    (!normalizedQuery ||
      redBlueArenaTitle.toLocaleLowerCase(lang).includes(normalizedQuery) ||
      'red blue 游戏币 投注 竞技'.includes(normalizedQuery))
  const visibleGames = useMemo(
    () => {
      const normalizedQuery = query.trim().toLocaleLowerCase(lang)

      if (normalizedQuery) {
        const terms = normalizedQuery.split(/\s+/).filter(Boolean)

        return games.filter((game) => {
          const searchableText = [
            getGameCardDisplayName(game, lang),
            game.name?.startsWith('GTA ') ? 'Grand Theft Auto 侠盗猎车手 侠盗飞车 ' + game.name.replace('GTA ', 'GTA') : '',
            classic ? classicGameCopy[game.url_slug ?? '']?.aliases : '',
            classic && game.platform === 'HTML5' ? '网页版' : '',
            game.original_name,
            game.name,
            game.keywords,
            game.description,
            game.developer,
            game.platform,
            game.platform ? getPlatformLabel(game.platform, lang) : undefined,
            ...(game.categories ?? []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLocaleLowerCase(lang)

          return terms.every((term) => searchableText.includes(term))
        })
      }

      // The mahjong catalog already arrives in descending view order.
      if (letter === 'ALL' || (letter === 'HOT' && showViews)) return games
      if (letter === 'HOT') return [...games].sort((left, right) => (right.plays_count ?? 0) - (left.plays_count ?? 0))
      return games.filter((game) => getGameAlphabetIndex(game) === letter)
    },
    [classic, games, lang, letter, query, showViews],
  )

  return (
    <SiteLayout locale={lang}>
      <section className="bg-base-100 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-baseline gap-2">
          <h1 className="text-4xl font-black tracking-tight sm:text-6xl">{title}</h1>
          {(lang === 'zh-CN' || lang === 'zh-TW' || lang === 'en') ? <Link className="btn btn-sm btn-outline ml-auto rounded-full" to="/$locale/PRO" params={{ locale: lang }} search={{ platform: undefined }}>
            <i className="ri-gamepad-line" />{lang === 'en' ? 'Console Mode' : lang === 'zh-TW' ? '主機模式' : '主机模式'}
          </Link> : null}
          <span className="text-base font-medium text-base-content/65 sm:text-lg">
            {formatGameTotal(games.length + (showCoinChallenge ? 2 : 0), lang)}
          </span>
        </div>
        {classic ? <div className="mt-4 max-w-5xl">
          <p className="text-sm leading-6 sm:text-base">{description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {games.filter(g => ['grand-theft-auto-v-html5-2013','vice-city-html5-2002','san-andreas-html5-2004','grand-theft-auto-iii-html5-2001'].includes(g.url_slug ?? '')).map(g =>
              <a key={g.url_slug} className="rounded-lg border border-base-300 px-3 py-2 text-sm font-semibold hover:text-primary" href={'/' + lang + '/games/' + g.url_slug}>{g.name}</a>)}
          </div>
          {lang === 'zh-CN' ? <>
            <ClassicGuideNav />
            <label className="mt-4 flex max-w-xl items-center gap-2 rounded-xl border border-base-300 bg-base-100 px-3 py-2">
              <i aria-hidden="true" className="ri-search-line" />
              <input aria-label="搜索经典老游戏" className="min-w-0 flex-1 bg-transparent text-base outline-none" type="search" placeholder="搜索游戏名或别名，如 GTA、红警、仙剑" value={query} onChange={e => setQuery(e.currentTarget.value)} />
            </label>
          </> : <p className="mt-3 text-sm leading-6 text-base-content/75">{body}</p>}
        </div> : <>
        <div className="hidden lg:block">
          <p className="mt-3 text-lg font-medium leading-relaxed text-base-content/75">{description}</p>
          <div className="mt-5 max-w-5xl whitespace-pre-line text-base leading-relaxed text-base-content/65">{body}</div>
        </div>
        <details className="mt-3 text-sm text-base-content/65 lg:hidden">
          <summary className="cursor-pointer py-2">{lang === 'en' ? 'About these games' : '游戏介绍（展开查看）'}</summary>
          <p className="mt-2 leading-relaxed">{description}</p>
          {body !== description ? <p className="mt-2 whitespace-pre-line leading-relaxed">{body}</p> : null}
        </details>
        </>}
      </section>

      <nav
        aria-label={title}
        className="sticky top-[61px] z-30 border-y border-base-300 bg-base-100/95 px-4 backdrop-blur sm:px-6 lg:px-8"
      >
        <div className="flex gap-1 overflow-x-auto py-3">
          <LetterButton active={letter === 'ALL'} label={totalGamesLabel} onClick={() => setLetter('ALL')} />
          <LetterButton active={letter === 'HOT'} label={t.mostPopular} onClick={() => setLetter('HOT')} />
          {LETTERS.map((item) => (
            <LetterButton active={letter === item} key={item} label={item === '#' ? (lang === 'en' ? '0–9 / Other' : '数字 / 其他') : item} onClick={() => setLetter(item)} />
          ))}
          <button
            hidden={classic && lang === 'zh-CN'}
            aria-label={home.search}
            className={`btn btn-sm btn-square shrink-0 rounded-full border-0 ${isSearchOpen ? 'bg-base-content text-base-100' : 'btn-ghost'}`}
            onClick={() => setIsSearchOpen((current) => !current)}
            title={home.search}
            type="button"
          >
            <i className="ri-search-line text-lg" />
          </button>
          {isSearchOpen ? (
            <label className="flex h-8 w-56 shrink-0 items-center gap-2 rounded-full border border-base-300 bg-base-100 px-3">
              <i className="ri-search-line text-base-content/45" />
              <input
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-sm text-base-content outline-none placeholder:text-base-content/40"
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder={t.searchPlaceholder}
                type="search"
                value={query}
              />
            </label>
          ) : null}
        </div>
      </nav>

      <section className="px-4 py-6 sm:px-6 lg:px-8">
        {visibleGames.length > 0 || showCoinChallengeCard || showRedBlueArenaCard || showPokerKingCard || showPokeArenaCard ? (
          <div className={layout !== 'list' ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5' : 'flex flex-col gap-2'}>
            {showRedBlueArenaCard ? <RedBlueArenaCard lang={lang} /> : null}
            {showCoinChallengeCard ? <CoinChallengeGameCard lang={lang} /> : null}
            {showPokerKingCard ? <PokerKingCard lang={lang} coinMode /> : null}
            {showPokeArenaCard ? <PokeArenaCard lang={lang} coinMode /> : null}
            {visibleGames.map((game) => layout === 'cards' ? (
              <CoinModeGameCard game={game} key={game.url_slug || game._id} lang={lang} />
            ) : layout === 'library-cards' ? (
              <ArcadeLibraryGameCard game={game} key={game.url_slug || game._id} lang={lang} showViews={showViews} onClickCapture={requireLogin} />
            ) : (
              <ArcadeGameRow game={game} key={game.url_slug || game._id} lang={lang} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-base-300 p-12 text-center text-base-content/60">
            {t.empty}
          </div>
        )}
      </section>
      {classic && lang === 'zh-CN' && <ClassicGuide games={games} />}
    </SiteLayout>
  )
}

function ArcadeLibraryGameCard({ game, lang, onClickCapture, showViews = false }: { game: PublicGame; lang: Locale; showViews?: boolean; onClickCapture?: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const gameId = game.url_slug?.trim() || game._id?.trim() || ''
  const displayName = getGameCardDisplayName(game, lang)
  const categories = game.categories?.slice(0, 1).join('')
  const language = game.languages?.slice(0, 1).join('')

  const href = classicLibraryHref(gameId, lang)
  const props = { ...gameCardPreviewHandlers, onClickCapture, className: 'group overflow-hidden rounded-xl bg-white text-black shadow-sm transition hover:-translate-y-0.5 hover:shadow-md' }
  const content = <>
      <figure className="relative aspect-[616/353] overflow-hidden bg-neutral-100">
        {game.game_cover ? <img alt={displayName} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" loading="lazy" src={game.game_cover} /> : null}
        <GameCardPreviewVideo src={game.game_video} />
      </figure>
      <div className="p-2.5 sm:py-4">
        <div className="flex items-center gap-2"><h2 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-lg" title={displayName}>{displayName}</h2>{showViews && <span className="ml-auto flex shrink-0 items-center gap-1 text-xs tabular-nums text-black/50" title="浏览次数" aria-label={`浏览次数 ${game.views_count ?? 0}`}><i className="ri-heart-line" aria-hidden="true" />{Math.max(0, game.views_count ?? 0).toLocaleString(lang)}</span>}</div>
        <p className="mt-1.5 overflow-hidden text-ellipsis whitespace-nowrap text-[9px] text-black/55 sm:mt-2 sm:text-xs">
          <span>{game.platform ? getPlatformLabel(game.platform, lang) : 'Arcade'}</span>
          {language ? <> · <span>{language}</span></> : null}
          {categories ? <> · <span>{categories}</span></> : null}
          {game.released_year ? <> · <span>{game.released_year}</span></> : null}
        </p>
      </div>
  </>
  return href ? <a {...props} href={href}>{content}</a> : (
    <Link {...props} params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">{content}</Link>
  )
}

function CoinChallengeGameCard({ lang }: { lang: Locale }) {
  const title = getCoinChallengeTitle(lang)
  const modeLabel = getCoinChallengeModeLabel(lang)

  return (
    <a
      className="group min-w-0"
      href="/arcade-msaiche/index.html"
      onClick={() => recordCoinGameClick('coin-fruit')}
      onAuxClick={event => { if (event.button === 1) recordCoinGameClick('coin-fruit') }}
    >
      <article className="relative aspect-square overflow-hidden rounded-lg border border-base-300 bg-base-100 transition hover:-translate-y-0.5 hover:border-amber-400">
        <figure className="relative aspect-square overflow-hidden bg-black">
          <img
            alt={title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            src="/coin-game-posters/msaiche.webp"
          />
        </figure>
        <div className="absolute inset-x-0 bottom-0 bg-black/75 p-2.5 text-white">
          <h2 className="truncate text-sm font-bold sm:text-base">{title}</h2>
          <p className="mt-1 truncate text-xs text-white/75">{modeLabel}</p>
        </div>
      </article>
    </a>
  )
}

function getCoinChallengeTitle(locale: Locale) {
  if (locale === 'zh-TW') return '金錢豹'
  if (locale === 'en') return 'Golden Leopard'
  if (locale === 'ja') return '金钱豹'
  return '金钱豹'
}

function getCoinChallengeModeLabel(locale: Locale) {
  if (locale === 'zh-TW') return '街機水果機'
  if (locale === 'en') return 'Arcade Fruit Machine'
  if (locale === 'ja') return 'アーケードフルーツ'
  return '街机水果机'
}

function CoinModeGameCard({ game, lang }: { game: PublicGame; lang: Locale }) {
  const gameId = game.url_slug?.trim() || game._id?.trim() || ''
  const t = getI18n(lang).arcade

  const localDisc = gameId === yakyukenId
  const heartId = exclusiveArcadeRoutes.find(route => route.id === gameId)?.slug ?? gameId
  const entry = gameCardLinkEvents(heartId, 'psp')

  return (
    <article {...gameCardPreviewHandlers} className="group relative min-w-0 self-start overflow-hidden rounded-lg border border-base-300 bg-base-100 transition hover:-translate-y-0.5 hover:border-amber-400">
      <figure className={localDisc ? 'relative aspect-[3/4] bg-neutral-950' : 'relative aspect-[4/3] overflow-hidden bg-base-200'}>
        {game.game_cover ? (
          <img alt={game.name ?? t.title} className={localDisc ? 'h-full w-full object-contain' : 'h-full w-full object-cover transition duration-300 group-hover:scale-105'} loading={localDisc ? 'eager' : 'lazy'} src={game.game_cover} />
        ) : null}
        <GameCardPreviewVideo src={game.game_video} />
        {!localDisc && <span className="absolute bottom-2 right-2 rounded-full bg-black/75 px-2 py-1 text-xs font-black text-yellow-300">VIP</span>}
      </figure>
      <div className="flex items-center gap-2 p-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold sm:text-base">
            {localDisc ? (
              <a {...entry} className="after:absolute after:inset-0" href={yakyukenPath + 'index.html'}>{game.name}</a>
            ) : (
              <Link {...entry} className="after:absolute after:inset-0" params={{ gameId, locale: lang }} search={{}} to="/$locale/games/$gameId">{game.name}</Link>
            )}
          </h2>
          <p className="mt-1 flex items-center gap-2 text-xs text-base-content/55">
            <span className="truncate">{game.platform ? getPlatformLabel(game.platform, lang) : t.gameInfo}</span>
            {localDisc && <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] font-black text-yellow-300">VIP</span>}
          </p>
        </div>
        <PspLikeButton className="psp-library-like" gameId={heartId} locale={lang} />
      </div>
    </article>
  )
}

function LetterButton({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      className={`btn btn-sm shrink-0 rounded-full border-0 ${active ? 'bg-base-content text-base-100' : 'btn-ghost'}`}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  )
}

function ArcadeGameRow({ game, lang }: { game: PublicGame; lang: Locale }) {
  const gameId = game.url_slug?.trim() || game._id?.trim() || ''
  const t = getI18n(lang).arcade
  const detail = getI18n(lang).detail
  const information = [
    game.platform ? getPlatformLabel(game.platform, lang) : '',
    game.released_year,
    game.developer,
  ].filter(Boolean)

  return (
    <article className="flex items-center gap-4 rounded-xl border border-base-300 bg-base-100 p-3 transition hover:border-base-content/25 sm:gap-5">
      <Link
        className="group relative h-20 w-24 shrink-0 overflow-hidden rounded-lg bg-base-200 sm:h-24 sm:w-32"
        {...gameCardPreviewHandlers}
        params={{ gameId, locale: lang }}
        search={{}}
        to="/$locale/games/$gameId"
      >
        {game.game_cover ? (
          <img alt={game.name ?? t.title} className="h-full w-full object-cover" loading="lazy" src={game.game_cover} />
        ) : null}
        <GameCardPreviewVideo src={game.game_video} />
      </Link>

      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-bold sm:text-xl">{game.name}</h2>
        <p className="mt-1 truncate text-xs text-base-content/55 sm:text-sm">
          {information.length > 0 ? information.join(' · ') : t.gameInfo}
        </p>
        {game.description ? (
          <p className="mt-1 line-clamp-1 text-xs text-base-content/65 sm:text-sm">{game.description}</p>
        ) : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-base-content/55">
          <span><i className="ri-play-circle-line mr-1" />{detail.plays} {formatCount(game.plays_count ?? 0, lang)}</span>
          <span><i className="ri-eye-line mr-1" />{detail.views} {formatCount(game.views_count ?? 0, lang)}</span>
        </p>
      </div>

      <Link
        className="btn btn-primary btn-sm shrink-0 rounded-full sm:btn-md"
        params={{ gameId, locale: lang }}
        search={{ autoplay: undefined }}
        to="/$locale/games/$gameId/play"
      >
        <i className="ri-play-fill" />
        <span className="hidden sm:inline">{t.startGame}</span>
      </Link>
    </article>
  )
}

function formatCount(value: number, locale: Locale) {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    notation: 'compact',
  }).format(value)
}

function formatGameTotal(value: number, locale: Locale) {
  const total = new Intl.NumberFormat(locale).format(value)
  if (locale === 'zh-CN') return `${total}款`
  if (locale === 'zh-TW') return `${total}款`
  if (locale === 'ja') return `${total}本`
  return `${total} games`
}

function loadArcadePage(locale: Locale, page: number) {
  return searchGames({
    data: {
      limit: ARCADE_PAGE_SIZE,
      locale,
      page,
      platform: 'Arcade',
      query: '',
      sort: 'name_asc',
    },
  })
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
