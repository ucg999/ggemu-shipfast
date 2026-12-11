import { gameCardLinkEvents } from './game-card-entry'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from '@tanstack/react-router'
import { SiteLayout } from '#/components/site-layout'
import { PspLikeButton, useGameLikeCounts } from '#/components/psp-like-button'
import { SwitchLibraryImage } from '#/components/switch-library-image'
import type { Locale } from '#/lib/ggemu'
import { SWITCH_LIBRARY_GAMES, SWITCH2_LIBRARY_GAMES } from '#/lib/switch-library'
import { PSP_LIBRARY_GAMES } from '#/lib/psp-library'
import updates from '#/lib/library-updates.json'
import { requestMemberLogin, useMemberSession } from '#/lib/member-client'
import { collectionApiUrl } from '#/lib/library-collection-client'

import { getPcGames } from '#/lib/pc-library'
import { PcGameCard } from './pc-library'

export function SwitchDownloadLibrary({ lang }: { lang: Locale }) {
  return <DownloadLibrary lang={lang} platform="switch" />
}

export function DownloadLibrary({ lang, platform }: { lang: Locale; platform: 'switch' | 'switch2' | 'psp' | 'pc' }) {
  const platformName = platform === 'pc' ? 'PC' : platform === 'psp' ? 'PSP' : platform === 'switch2' ? 'Switch 2' : 'Switch'
  const pcGames = useMemo(() => getPcGames(lang), [lang])
  const library = platform === 'pc' ? pcGames : platform === 'psp' ? PSP_LIBRARY_GAMES : platform === 'switch2' ? SWITCH2_LIBRARY_GAMES : SWITCH_LIBRARY_GAMES
  const copy = { ...getCopy(lang), title: getCopy(lang).title.replace('Switch', platformName) }
  const member = useMemberSession()
  const likeCounts = useGameLikeCounts()
  const [loginNotice, setLoginNotice] = useState('')
  const [sortField, setSortField] = useState<'random' | 'popular' | 'updatedAt' | 'releaseDate' | 'name'>('updatedAt')
  const [searchField, setSearchField] = useState<'genre' | 'publisher' | null>(null)
  const [draftField, setDraftField] = useState<'genre' | 'publisher' | null>(null)
  const [reverse, setReverse] = useState(false)
  const [randomIds, setRandomIds] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [draftQuery, setDraftQuery] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [collectionRankings, setCollectionRankings] = useState<{ rank: number; gameId: string; count: number }[]>([])
  const [rankingsOpen, setRankingsOpen] = useState(false)
  const returnCard = useLocation({ select: location => location.hash })
  const storageKey = `${platform}-library-return:${lang}`
  const restoredCard = useRef('')
  const scrollCard = useRef('')
  const searchFormRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!isSearchOpen) return
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (searchFormRef.current?.contains(target) || target.closest('[data-switch-search-trigger]')) return
      setIsSearchOpen(false)
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSearchOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [isSearchOpen])
  const games = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase()
    const filtered = library.filter((game) => {
      const values = searchField
        ? [game[searchField]]
        : [...('aliases' in game && Array.isArray(game.aliases) ? game.aliases : []), game.title, game.foreignTitle ?? '', game.genre, game.publisher, game.releaseDate, game.language, game.requiredSystem, game.description, game.shareVersion ?? '', game.downloadStatus ?? '', platformName]
      return values.some((value) => value.toLocaleLowerCase().includes(query))
    })
    return filtered.sort((a, b) => {
      let result = 0
      if (sortField === 'random') result = randomIds.indexOf(a.id) - randomIds.indexOf(b.id)
      else if (sortField === 'popular') result = (likeCounts[b.id] ?? 0) - (likeCounts[a.id] ?? 0) || (b.popularity ?? 0) - (a.popularity ?? 0)
      else if (sortField === 'name') result = a.title.localeCompare(b.title, lang, { numeric: true, sensitivity: 'base' })
      else if (sortField === 'releaseDate') result = b.releaseDate.localeCompare(a.releaseDate)
      else {
        const timestamps = updates as Record<string, { updatedAt?: string | null }>
        const time = (game: typeof a) => Date.parse(timestamps[platform + '/' + game.id]?.updatedAt ?? game.updatedAt ?? '') || 0
        result = time(b) - time(a)
      }
      return reverse ? -result : result
    })
  }, [sortField, reverse, randomIds, searchQuery, searchField, library, platform, platformName, lang, likeCounts])

  useEffect(() => {
    if (platform === 'psp' || !returnCard.startsWith('switch-card-') || restoredCard.current === returnCard) return
    const gameId = returnCard.slice('switch-card-'.length)
    if (!library.some(game => game.id === gameId)) return
    restoredCard.current = returnCard
    scrollCard.current = returnCard
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as {
        gameId: string; page: number; sortField: typeof sortField; reverse: boolean
        randomIds: string[]; searchQuery: string; searchField: typeof searchField
      } | null
      if (saved?.gameId === gameId) {
        setSortField(saved.sortField)
        setReverse(saved.reverse)
        setRandomIds(saved.randomIds)
        setSearchQuery(saved.searchQuery)
        setSearchField(saved.searchField)
        setPage(saved.page)
        return
      }
    } catch { /* The card can still be located without stored list state. */ }
    const index = games.findIndex(game => game.id === gameId)
    if (index >= 0) setPage(Math.floor(index / 20) + 1)
  }, [returnCard, platform, library, games, storageKey])

  function requireArchiveLogin(event: React.MouseEvent<HTMLElement>) {
    if (member) return
    event.preventDefault()
    event.stopPropagation()
    setLoginNotice(lang === 'en' ? 'Sign in to open game details and the complete archive.' : '登录玩家账号后才能打开游戏详情和全游戏档案')
    requestMemberLogin()
    window.setTimeout(() => setLoginNotice(''), 2400)
  }

  const pageCount = Math.max(1, Math.ceil(games.length / 20))
  const visibleGames = games.slice((page - 1) * 20, page * 20)
  useEffect(() => {
    if (!scrollCard.current) return
    const id = scrollCard.current
    if (!visibleGames.some(game => 'switch-card-' + game.id === id)) {
      const index = games.findIndex(game => 'switch-card-' + game.id === id)
      if (index >= 0) setPage(Math.floor(index / 20) + 1)
      return
    }
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById(id)
      if (!card) return
      card.scrollIntoView({ block: 'center' })
      scrollCard.current = ''
    })
    return () => cancelAnimationFrame(frame)
  }, [visibleGames, games])

  const filters = [
    ...(platform === 'psp' ? [{ field: 'name' as const, label: copy.gameName }] : []),
    { field: 'random' as const, label: copy.random },
    { field: 'popular' as const, label: copy.popular },
    { field: 'updatedAt' as const, label: copy.updatedAt },
    { field: 'genre' as const, label: copy.genre },
    { field: 'publisher' as const, label: copy.publisher },
    { field: 'releaseDate' as const, label: copy.releaseDate },
  ]
  return (
    <SiteLayout locale={lang} hideFooter brandAddon={
      <nav className="ml-1 flex items-center gap-1" aria-label={lang === 'en' ? 'Choose game library' : '游戏库切换'}>
        {(['psp', 'switch', 'switch2', 'pc'] as const).map((libraryPlatform) => (
          <Link
            key={libraryPlatform}
            to="/$locale/platform/$platformId"
            params={{ locale: lang, platformId: libraryPlatform }}
            aria-current={platform === libraryPlatform ? 'page' : undefined}
            className="whitespace-nowrap px-2 py-1.5 text-xs font-medium text-white sm:text-sm"
          >
            {libraryPlatform === 'pc' ? 'PC' : libraryPlatform === 'psp' ? 'PSP' : libraryPlatform === 'switch2' ? 'Switch 2' : 'Switch'}
          </Link>
        ))}
      </nav>
    }>
      <main className="min-h-screen bg-base-200 px-3 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-3xl font-bold text-base-content">{copy.title}</h1>
              {platform === 'switch' && (
                <Link className="btn btn-sm whitespace-nowrap" to="/$locale/platform/$platformId" params={{ locale: lang, platformId: 'switch2' }}>Switch 2</Link>
              )}
              <span className="text-xs font-normal text-base-content/55">{copy.gameCount(library.length)}</span>
              {platform !== 'pc' && platform !== 'switch2' && (lang === 'zh-CN' || lang === 'zh-TW' || lang === 'en') ? (
                <a
                  className="ml-2 whitespace-nowrap text-sm font-medium text-error hover:underline"
                  href={platform === 'psp' ? 'https://www.kdocs.cn/l/coH3Z1VLgop3' : 'https://www.kdocs.cn/l/cs8H4NUI4lC4'}
                  rel="noreferrer"
                  target="_blank"
                  onClickCapture={requireArchiveLogin}
                >
                  {platform === 'psp'
                    ? (lang === 'en' ? 'PSP Complete Game Archive' : lang === 'zh-TW' ? 'PSP全遊戲檔案' : 'PSP全游戏档案')
                    : (lang === 'en' ? 'Switch Complete Game Archive' : lang === 'zh-TW' ? 'Switch全遊戲檔案' : 'Switch全游戏档案')}
                </a>
              ) : null}
            </div>
            <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1 max-sm:w-full max-sm:flex-nowrap max-sm:justify-start max-sm:gap-0 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden max-sm:[&>.btn]:h-7 max-sm:[&>.btn]:min-h-7 max-sm:[&>.btn]:shrink-0 max-sm:[&>.btn]:gap-0.5 max-sm:[&>.btn]:px-1.5 max-sm:[&>.btn]:text-xs max-sm:[&>.btn]:whitespace-nowrap max-sm:[&>.btn-square]:w-7 max-sm:[&>.btn-square]:shrink-0 max-sm:[&>.btn>i]:text-sm">
              {filters.map(({ field, label }) => (
                <button
                  className={`btn btn-ghost btn-sm shrink-0 px-2 text-sm font-medium ${sortField === field || (searchField === field && searchQuery) ? 'text-error' : ''}`}
                  aria-pressed={sortField === field || (searchField === field && !!searchQuery)}
                  type="button"
                  key={field}
                  data-switch-search-trigger={field === 'genre' || field === 'publisher' ? '' : undefined}
                  onClick={() => {
                    if (field === 'genre' || field === 'publisher') {
                      setDraftField(field)
                      setDraftQuery(searchField === field ? searchQuery : '')
                      setIsSearchOpen(true)
                      return
                    }
                    if (field === 'random') {
                      const ids = library.map((game) => game.id)
                      for (let i = ids.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1))
                        ;[ids[i], ids[j]] = [ids[j], ids[i]]
                      }
                      setRandomIds(ids)
                    }
                    setReverse(field === sortField && field !== 'random' ? !reverse : false)
                    setSortField(field)
                    setPage(1)
                  }}
                >
                  {label}
                  {sortField === field && field !== 'random' ? <span aria-hidden="true">{(sortField === 'name' ? !reverse : reverse) ? '↑' : '↓'}</span> : null}
                </button>
              ))}
              <button data-switch-search-trigger="" className="btn btn-ghost btn-sm btn-square shrink-0" type="button" aria-label={copy.search} aria-expanded={isSearchOpen && draftField === null} onClick={() => { setDraftField(null); setDraftQuery(searchField === null ? searchQuery : ''); setIsSearchOpen(!isSearchOpen || draftField !== null) }}>
                <i className="ri-search-line text-lg" aria-hidden="true" />
              </button>
              {isSearchOpen ? (
                <form
                  ref={searchFormRef}
                  className="ml-1 flex h-8 w-64 max-w-full items-center gap-1 rounded-lg bg-base-100 px-1 shadow-sm max-sm:mt-1 max-sm:basis-full"
                  onSubmit={(event) => {
                    event.preventDefault()
                    setSearchQuery(draftQuery)
                    setSearchField(draftField)
                    setPage(1)
                    setIsSearchOpen(false)
                  }}
                >
                  <input
                    key={draftField ?? 'all'}
                    autoFocus
                    className="h-7 min-w-0 flex-1 appearance-none border-0 bg-transparent px-2 text-sm text-base-content shadow-none outline-none placeholder:text-base-content/45 focus:outline-none"
                    type="search"
                    aria-label={draftField ? `${copy.search} · ${copy[draftField]}` : lang === 'en' ? 'Enter a game title or keyword' : '输入游戏名称、关键词'}
                    value={draftQuery}
                    onChange={(event) => setDraftQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) event.preventDefault()
                    }}
                    placeholder={draftField ? `${copy.search} · ${copy[draftField]}` : lang === 'en' ? 'Enter a game title or keyword' : '输入游戏名称、关键词'}
                  />
                  <button className="btn btn-error btn-xs shrink-0 text-white" type="submit">{copy.confirm}</button>
                </form>
              ) : null}
            </div>
          </div>
          {loginNotice ? <div className="fixed left-1/2 top-20 z-[220] -translate-x-1/2 rounded-full bg-black px-5 py-2 text-sm font-medium text-white shadow-xl" role="status">{loginNotice}</div> : null}
          {searchQuery ? <button className="btn btn-ghost btn-sm mb-3" onClick={() => { setSearchQuery(''); setDraftQuery(''); setPage(1) }}>{copy.clear}: {searchQuery} ×</button> : null}
          {games.length === 0 ? <p className="py-12 text-center text-base-content/60">{copy.empty}</p> : null}
          <div className={`grid gap-3 sm:gap-4 ${platform === 'psp' ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-7' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'}`}>
            {visibleGames.map((game, index) => {
              if (platform === 'pc') return <PcGameCard lang={lang} key={game.id} game={game} />
              const pspCover = platform === 'psp' && 'boxCover' in game && typeof game.boxCover === 'string'
                ? game.boxCover
                : undefined
              return (
              <article id={platform !== 'psp' ? 'switch-card-' + game.id : undefined} className={`group relative ${platform === 'psp' ? 'psp-library-card' : 'overflow-hidden rounded-xl bg-base-100'}`} key={game.id}>
              <Link {...gameCardLinkEvents(game.id, 'psp')} onClick={() => {
                gameCardLinkEvents(game.id, 'psp').onClick()
                if (platform === 'psp') return
                try {
                  sessionStorage.setItem(storageKey, JSON.stringify({ gameId: game.id, page, sortField, reverse, randomIds, searchQuery, searchField }))
                } catch { /* The return link still carries the card ID. */ }
              }} params={{ gameId: game.id, locale: lang }} to={platform === 'psp' ? '/$locale/platform/psp/$gameId' : platform === 'switch2' ? '/$locale/platform/switch2/$gameId' : '/$locale/platform/switch/$gameId'}>
                <SwitchLibraryImage
                  clickable
                  className={`${platform === 'psp' ? 'psp-library-cover aspect-[353/600] [&_img]:object-contain' : 'aspect-[616/353] transition group-hover:scale-[1.02]'} w-full`}
                  src={pspCover ?? game.cover}
                  alt={`${game.title}${platform === 'psp' ? ' 封面' : ''}`}
                  eager={index < 3}
                  transparent={platform === 'psp'}
                />
              </Link>
                <div className={platform === 'psp' ? 'game-card-info psp-library-info bg-base-100 p-2 sm:py-2.5' : 'game-card-info p-2.5 sm:py-4'}>
                  <h2 className={`flex min-w-0 items-center gap-1 font-semibold text-base-content ${platform === 'psp' ? 'text-xs sm:text-sm' : 'text-sm sm:text-lg'}`} title={game.title}>
                    <span className="min-w-0 truncate">{game.title}</span>
                  </h2>
                  <div className={`overflow-hidden text-ellipsis whitespace-nowrap text-base-content/55 ${platform === 'psp' ? 'mt-1 text-[8px] sm:text-[10px]' : 'mt-1.5 text-[9px] sm:mt-2 sm:text-xs'}`}>
                    <span>{platform !== 'switch' ? platformName : getSwitchEditionLabel(game, lang)}</span>{' · '}<span>{getCardLanguage('cardLanguage' in game ? String(game.cardLanguage ?? game.language) : game.language, lang)}</span>{' · '}<span>{'cardGenre' in game ? String(game.cardGenre ?? game.genre.split('、')[0]) : game.genre.split('、')[0]}</span>{' · '}<time>{game.releaseDate}</time>
                  </div>
                  <PspLikeButton className="psp-library-like" gameId={game.id} locale={lang} />
                </div>
              </article>
              )
            })}
          </div>
          {pageCount > 1 ? <nav className="mt-8 flex items-center justify-center gap-4" aria-label={copy.pagination}>
            <button className="btn btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>{copy.previous}</button>
            <span className="text-sm" aria-live="polite">{page} / {pageCount}</span>
            <button className="btn btn-sm" disabled={page === pageCount} onClick={() => setPage(page + 1)}>{copy.next}</button>
          </nav> : null}
        </div>
      </main>
      {rankingsOpen ? <div className="fixed inset-0 z-[260] grid place-items-center bg-black/35 px-4" role="dialog" aria-modal="true" onClick={() => setRankingsOpen(false)}><section className="w-full max-w-md rounded-2xl bg-white p-5 text-black shadow-2xl" onClick={event => event.stopPropagation()}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{platformName}{lang === 'en' ? ' Top 5 Collections' : ' 收藏排行榜'}</h2><button className="btn btn-ghost btn-sm btn-circle text-xl" type="button" onClick={() => setRankingsOpen(false)}>×</button></div><ol className="space-y-2">{collectionRankings.length ? collectionRankings.map(item => { const game = library.find(entry => entry.id === item.gameId); return <li className="flex items-center gap-3 rounded-xl bg-base-200 px-3 py-2" key={item.gameId}><b className="w-6 text-center text-amber-600">{item.rank}</b><span className="min-w-0 flex-1 truncate">{game?.title ?? item.gameId}</span><span className="text-sm text-black/55">{item.count}{lang === 'en' ? '' : '人'}</span></li> }) : <li className="py-5 text-center text-black/45">{lang === 'en' ? 'No collection data yet' : '暂无收藏记录'}</li>}</ol></section></div> : null}
    </SiteLayout>
  )
}

function getCardLanguage(language: string, lang: Locale) {
  const first = language.split(/[、，,\/；;]/)[0].trim()
  if (lang === 'en') {
    const englishNames: Record<string, string> = { 中: 'Chinese', 日: 'Japanese', 英: 'English', 法: 'French', 德: 'German', 西: 'Spanish', 韩: 'Korean', 俄: 'Russian', 意: 'Italian', 葡: 'Portuguese' }
    return englishNames[first] ?? first
  }
  const names: Record<string, string> = { 中: '中文', 日: '日文', 英: '英文', 法: '法文', 德: '德文', 西: '西班牙文', 韩: '韩文', 俄: '俄文', 意: '意大利文', 葡: '葡萄牙文' }
  return names[first] ?? first
}

function getCopy(lang: Locale) {
  if (lang === 'zh-TW') return { gameName: '遊戲名稱', random: '隨機', popular: '最受歡迎', updatedAt: '更新時間', clear: '清除搜尋', empty: '沒有找到相關遊戲', pagination: '分頁', previous: '上一頁', next: '下一頁', title: 'Switch 遊戲庫', gameCount: (count: number) => `共 ${count} 款遊戲`, genre: '遊戲類型', publisher: '遊戲廠商', releaseDate: '發行日期', search: '搜尋', confirm: '確認' }
  if (lang === 'en') return { gameName: 'Game name', random: 'Random', popular: 'Most popular', updatedAt: 'Last updated', clear: 'Clear search', empty: 'No games found', pagination: 'Pagination', previous: 'Previous', next: 'Next', title: 'Switch Game Library', gameCount: (count: number) => `${count} games`, genre: 'Game genre', publisher: 'Publisher', releaseDate: 'Release date', search: 'Search ', confirm: 'Confirm' }
  if (lang === 'ja') return { gameName: 'ゲーム名', random: 'ランダム', popular: '人気順', updatedAt: '更新日時', clear: '検索をクリア', empty: 'ゲームが見つかりません', pagination: 'ページ', previous: '前へ', next: '次へ', title: 'Switch ゲームライブラリ', gameCount: (count: number) => `${count}本`, genre: 'ジャンル', publisher: 'メーカー', releaseDate: '発売日', search: '検索：', confirm: '確認' }
  return { gameName: '游戏名称', random: '随机', popular: '最受欢迎', updatedAt: '更新时间', clear: '清除搜索', empty: '没有找到相关游戏', pagination: '分页', previous: '上一页', next: '下一页', title: 'Switch游戏库', gameCount: (count: number) => `共 ${count} 款游戏`, genre: '游戏类型', publisher: '游戏厂商', releaseDate: '发行日期', search: '搜索', confirm: '确认' }
}

function getSwitchEditionLabel(game: { title: string; publisher: string; shareVersion?: string }, lang: Locale) {
  const isPort = /移[植埴]/.test([game.title, game.publisher, game.shareVersion].join(' '))
  const labels = {
    'zh-CN': ['原版', '移植版'],
    'zh-TW': ['原版', '移植版'],
    en: ['Original', 'Port'],
    ja: ['オリジナル版', '移植版'],
  }[lang]
  return labels[isPort ? 1 : 0]
}
