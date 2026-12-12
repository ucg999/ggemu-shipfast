import { recordGameCardEntry } from './game-card-entry'
import { PspLikeButton, useGameLikeCounts } from './psp-like-button'
import { useEffect, useMemo, useRef, useState } from 'react'

import { SiteLayout } from '#/components/site-layout'
import { CartridgeControlsDialog, CartridgePlayerDialog } from '#/components/cartridge-controls-dialog'
import type { Locale } from '#/lib/ggemu'

const CARTRIDGES = [
  { id: 'castlevania-2', number: '198号', title: '恶魔城传说2', genre: '动作冒险', releaseDate: '1991-07-12', publisher: 'Konami', cover: '/gb-player/assets/cartridges/castlevania-2.webp' },
  { id: 'pokemon-gold', number: '908号', title: '宝可梦 金', genre: '角色扮演', releaseDate: '1999-11-21', publisher: 'Nintendo', cover: '/gb-player/assets/cartridges/pokemon-gold.webp' },
  { id: 'pokemon-silver', number: '909号', title: '宝可梦 银', genre: '角色扮演', releaseDate: '1999-11-21', publisher: 'Nintendo', cover: '/gb-player/assets/cartridges/pokemon-silver.webp' },
  { id: 'cyborg-kuro-chan-2', number: '1066号', title: '霹雳酷乐猫2', genre: '动作冒险', releaseDate: '2000-10-19', publisher: 'Konami', cover: '/gb-player/assets/cartridges/cyborg-kuro-chan-2.webp' },
  { id: 'pokemon-crystal', number: '1119号', title: '宝可梦 水晶', genre: '角色扮演', releaseDate: '2000-12-14', publisher: 'Nintendo', cover: '/gb-player/assets/cartridges/pokemon-crystal.webp' },
] as const
const CARTRIDGE_UPDATED_AT: Record<string, string> = {
  'pokemon-silver': '2026-10-08T22:26:28+08:00',
  'pokemon-gold': '2026-10-08T22:27:44+08:00',
  'pokemon-crystal': '2026-10-09T17:23:53+08:00',
  'castlevania-2': '2026-10-10T00:15:26+08:00',
  'cyborg-kuro-chan-2': '2026-10-10T00:15:28+08:00',
}

export function GbCartridgeLibrary({ lang }: { lang: Locale }) {
  const copy = getCopy(lang)
  const play = { en: 'Play', ja: '遊ぶ', 'zh-CN': '开始游戏', 'zh-TW': '開始遊戲' }[lang]
  const [previewing, setPreviewing] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const likeCounts = useGameLikeCounts()
  const [sortField, setSortField] = useState<'popular' | 'name' | 'random' | 'updatedAt' | 'releaseDate'>('popular')
  const [reverse, setReverse] = useState(false)
  const [searchField, setSearchField] = useState<'genre' | 'publisher' | null>(null)
  const [query, setQuery] = useState('')
  const [draftQuery, setDraftQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLFormElement>(null)

  const visibleCartridges = useMemo(() => {
    const keyword = query.trim().toLocaleLowerCase()
    const filtered = CARTRIDGES.filter((cartridge) => {
      if (!keyword) return true
      const value = searchField === 'genre'
        ? cartridge.genre
        : searchField === 'publisher'
          ? cartridge.publisher
          : `${cartridge.title} ${cartridge.number} ${cartridge.genre} ${cartridge.publisher} ${cartridge.releaseDate}`
      return value.toLocaleLowerCase().includes(keyword)
    })
    const result = [...filtered]
    if (sortField === 'popular') result.sort((a, b) => (likeCounts['gb-' + b.id] ?? 0) - (likeCounts['gb-' + a.id] ?? 0))
    else if (sortField === 'random') result.sort(() => Math.random() - 0.5)
    else if (sortField === 'name') result.sort((a, b) => a.title.localeCompare(b.title, lang))
    else if (sortField === 'updatedAt') result.sort((a, b) => Date.parse(CARTRIDGE_UPDATED_AT[b.id]) - Date.parse(CARTRIDGE_UPDATED_AT[a.id]))
    else result.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))
    return reverse ? result.reverse() : result
  }, [likeCounts, lang, query, reverse, sortField, searchField])

  useEffect(() => {
    if (!searchOpen) return
    const close = (event: MouseEvent) => {
      if (event.target instanceof Element && !searchRef.current?.contains(event.target) && !event.target.closest('[data-gb-filter]')) setSearchOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [searchOpen])

  function playCartridge(id: string) {
    if (window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) setPlaying(id)
    else window.location.assign('/gb?cartridge=' + encodeURIComponent(id))
  }
  return <SiteLayout locale={lang}>
    <main className="min-h-screen bg-[#f0f0ed] px-4 pb-20 pt-8 text-base-content sm:px-6 lg:px-10 lg:pt-10">
      <div className="mx-auto w-full max-w-[1500px]">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
          <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{copy.title}</h1><p className="mt-1 text-sm text-base-content/50">{copy.count(CARTRIDGES.length)}</p></div>
          <div className="relative flex items-center gap-1 text-sm">
            {([['popular', lang === 'en' ? 'Most popular' : '最受欢迎'], ['name', copy.gameName], ['random', copy.random], ['updatedAt', copy.updatedAt], ['genre', copy.genre], ['publisher', copy.publisher], ['releaseDate', copy.releaseDate]] as const).map(([field, label]) => <button
              className={`btn btn-ghost btn-sm ${sortField === field || searchField === field ? 'font-semibold text-error' : ''}`}
              data-gb-filter=""
              key={field}
              type="button"
              onClick={() => {
                if (field === 'genre' || field === 'publisher') {
                  setSearchField(field)
                  setDraftQuery(searchField === field ? query : '')
                  setSearchOpen(true)
                  return
                }
                setSearchOpen(false)
                setSearchField(null)
                setQuery('')
                setReverse(sortField === field && field !== 'random' ? !reverse : false)
                setSortField(field)
              }}
            >{label}{sortField === field && field !== 'random' ? <span aria-hidden="true">{reverse ? '↑' : '↓'}</span> : null}</button>)}
            <button aria-label={copy.search} className="btn btn-ghost btn-sm btn-square" data-gb-filter="" type="button" onClick={() => { setSearchField(null); setDraftQuery(searchField === null ? query : ''); setSearchOpen(true) }}><i className="ri-search-line text-lg" /></button>
            {searchOpen ? <form ref={searchRef} className="absolute right-0 top-full z-40 mt-1 flex h-10 w-72 items-center rounded-lg bg-white p-1 shadow-lg" onSubmit={(event) => { event.preventDefault(); setQuery(draftQuery); setSearchOpen(false) }}>
              <input autoFocus className="min-w-0 flex-1 bg-transparent px-2 text-sm text-black outline-none" placeholder={searchField === 'genre' ? copy.genre : searchField === 'publisher' ? copy.publisher : copy.searchPlaceholder} value={draftQuery} onChange={event => setDraftQuery(event.target.value)} />
              <button className="btn btn-neutral btn-sm" type="submit">{copy.confirm}</button>
            </form> : null}
          </div>
        </header>
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-4 lg:grid-cols-8">
          {visibleCartridges.map((cartridge, index) => <article className="psp-library-card group relative" key={cartridge.id}>
            <button aria-label={play + ' ' + cartridge.title} className="block w-full" type="button" onClick={() => { recordGameCardEntry(`gb-${cartridge.id}`, 'psp'); playCartridge(cartridge.id) }}>
              <div className="gb-cartridge-cover psp-library-cover aspect-[5/6] w-full overflow-visible rounded-lg bg-transparent">
                <img alt={`${cartridge.title} GB卡带`} className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.025]" decoding="async" fetchPriority={index < 3 ? 'high' : 'auto'} loading={index < 3 ? 'eager' : 'lazy'} src={cartridge.cover} />
              </div>
            </button>
            <div className="game-card-info psp-library-info bg-base-100 p-1.5 sm:p-2"><h2 className="truncate text-center text-sm font-semibold text-base-content sm:text-base" title={cartridge.title}><button className="max-w-full truncate" onClick={() => { recordGameCardEntry(`gb-${cartridge.id}`, 'psp'); setPreviewing(cartridge.id) }}>{cartridge.title}</button></h2><div className="mt-1 flex min-w-0 items-center gap-1.5 text-[10px] text-base-content/60 sm:text-xs"><span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-center">{cartridge.number} · {cartridge.releaseDate} · {cartridge.publisher}</span></div><PspLikeButton className="psp-library-like" gameId={`gb-${cartridge.id}`} locale={lang} /></div>
            <div className="pointer-events-none absolute inset-x-1 bottom-1 z-30 hidden rounded-lg bg-black/90 px-3 py-2 text-left text-xs leading-relaxed text-white shadow-xl group-hover:block"><strong className="block text-sm font-semibold">{cartridge.title}</strong><span className="block">{cartridge.number} · {cartridge.genre}</span><span className="block">{cartridge.releaseDate} · {cartridge.publisher}</span></div>
          </article>)}
        </div>
      </div>
      {previewing ? (() => {
        const cartridge = CARTRIDGES.find(item => item.id === previewing)
        return cartridge ? <CartridgeControlsDialog actionHint={lang === 'en' ? 'No loading · Dedicated emulator' : lang === 'zh-TW' ? '無需載入，專用模擬器' : '无需加载，专用模拟器'} actionLabel={play} cover={cartridge.cover} details={`${cartridge.number} · ${cartridge.genre} · ${cartridge.releaseDate} · ${cartridge.publisher}`} onAction={() => { setPreviewing(null); playCartridge(cartridge.id) }} onClose={() => setPreviewing(null)} title={cartridge.title} /> : null
      })() : null}
      {playing ? <CartridgePlayerDialog onClose={() => setPlaying(null)} src={`/gb-player/index.html?cartridge=${encodeURIComponent(playing)}`} title={CARTRIDGES.find(item => item.id === playing)?.title ?? 'GB游戏机'} /> : null}
    </main>
  </SiteLayout>
}

function getCopy(lang: Locale) {
  if (lang === 'en') return {
    title: 'GB Cartridge Collection',
    count: (n: number) => `${n} cartridges available`,
    gameName: 'Game name',
    random: 'Random',
    genre: 'Genre',
    publisher: 'Publisher',
    releaseDate: 'Release date',
    updatedAt: 'Last updated',
    search: 'Search',
    searchPlaceholder: 'Game name or keyword',
    confirm: 'Collect',
  }
  if (lang === 'zh-TW') return {
    title: 'GB卡帶收藏',
    count: (n: number) => `目前共有 ${n} 款卡帶`,
    gameName: '遊戲名稱',
    random: '隨機',
    genre: '遊戲類型',
    publisher: '遊戲廠商',
    releaseDate: '發行日期',
    updatedAt: '更新時間',
    search: '搜尋',
    searchPlaceholder: '遊戲名稱或關鍵詞',
    confirm: '確認收藏',
  }
  return {
    title: 'GB卡带收藏',
    count: (n: number) => `目前共有 ${n} 款卡带`,
    gameName: '游戏名称',
    random: '随机',
    genre: '游戏类型',
    publisher: '游戏厂商',
    releaseDate: '发行日期',
    updatedAt: '更新时间',
    search: '搜索',
    searchPlaceholder: '游戏名称或关键词',
    confirm: '确认收藏',
  }
}


