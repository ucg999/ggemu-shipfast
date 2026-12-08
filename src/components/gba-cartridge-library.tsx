import { useEffect, useState } from 'react'

import { RaidenVisitCount, recordCardEntry } from '#/components/raiden-visit-count'
import { SiteLayout } from '#/components/site-layout'
import { MiniGameLibrary } from '#/components/mini-game-library'
import type { Locale } from '#/lib/ggemu'
import gbaCatalog from '../../public/gba-web-player/catalog.json'

const STORAGE_KEY = 'ggemu:gba-cartridge-collection'
const GENRES = ['rpg', 'action', 'strategy', 'adventure', 'board', 'rhythm', 'fighting'] as const
const PLATFORMS = ['GBA', 'FC', 'GB/GBC'] as const
const GBA_GAMES = gbaCatalog.map(game => ({
  ...game,
  platform: 'GBA',
  href: `/gba?cartridge=${encodeURIComponent(game.id)}`,
  cover: `/gba-web-player/cartridges/${game.cover}`,
}))
const GENRE_LABELS = {
  'zh-CN': { all: '全部', rpg: '角色扮演', action: '动作冒险', strategy: '策略战棋', rhythm: '音乐节奏', adventure: '推理冒险', board: '棋类', fighting: '格斗' },
  'zh-TW': { all: '全部', rpg: '角色扮演', action: '動作冒險', strategy: '策略戰棋', rhythm: '音樂節奏', adventure: '推理冒險', board: '棋類', fighting: '格鬥' },
  en: { all: 'All', rpg: 'Role-playing', action: 'Action adventure', strategy: 'Tactical RPG', rhythm: 'Rhythm', adventure: 'Mystery adventure', board: 'Board games', fighting: 'Fighting' },
  ja: { all: 'すべて', rpg: 'ロールプレイング', action: 'アクションアドベンチャー', strategy: '戦略RPG', rhythm: 'リズム', adventure: '推理アドベンチャー', board: 'ボードゲーム', fighting: '格闘' },
}

const COPY = {
  'zh-CN': { title: 'GBA卡带收藏', description: '收藏卡带，或在 GBA 游戏机中游玩。', collect: '收藏', collected: '已收藏', play: '游玩', failed: '无法保存收藏' },
  'zh-TW': { title: 'GBA卡帶收藏', description: '收藏卡帶，或在 GBA 遊戲機中遊玩。', collect: '收藏', collected: '已收藏', play: '遊玩', failed: '無法儲存收藏' },
  en: { title: 'GBA Cartridge Collection', description: 'Save cartridges or play them in the GBA console.', collect: 'Save', collected: 'Saved', play: 'Play', failed: 'Could not save collection' },
  ja: { title: 'GBAカセットコレクション', description: 'カセットを保存したり、GBAで遊んだりできます。', collect: '保存', collected: '保存済み', play: '遊ぶ', failed: '保存できませんでした' },
}

export function getGbaCartridgeCopy(lang: Locale) {
  return COPY[lang]
}

export function GbaCartridgeLibrary({ lang, showCollection = true }: { lang: Locale; showCollection?: boolean }) {
  const copy = getGbaCartridgeCopy(lang)
  const [owned, setOwned] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const [genre, setGenre] = useState<(typeof GENRES)[number] | 'all'>('all')
  const [platform, setPlatform] = useState<(typeof PLATFORMS)[number] | 'all'>('all')
  const catalog = GBA_GAMES
  const availableGenres = GENRES.filter(option => catalog.some(game => game.genre === option))
  const collator = new Intl.Collator(lang, { numeric: true })
  const games = catalog.filter(game => (platform === 'all' || game.platform === platform) && (genre === 'all' || game.genre === genre))
    .sort((a, b) => collator.compare(a.title, b.title))

  useEffect(() => {
    if (!showCollection) return
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
      if (Array.isArray(saved)) setOwned(saved.filter((id): id is string => typeof id === 'string'))
    } catch {
      setFailed(true)
    }
  }, [showCollection])

  function toggleCartridge(id: string) {
    const next = owned.includes(id) ? owned.filter(item => item !== id) : [...owned, id]
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setOwned(next)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <SiteLayout locale={lang}>
      {!showCollection ? <MiniGameLibrary /> : <>
      <div className="mx-auto w-full max-w-6xl px-3 pb-14 pt-3 sm:px-8 sm:pt-10">
        <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-base-300 pb-2 sm:gap-y-3 sm:pb-4">
          <h1 className="w-full text-xl font-bold tracking-tight sm:w-auto sm:text-3xl">{showCollection ? copy.title : '小工具游戏'}</h1>
          {!showCollection && (
            <div role="group" aria-label="游戏平台" className="flex w-full gap-1 overflow-x-auto whitespace-nowrap sm:w-auto sm:flex-wrap sm:gap-1.5">
              {(['all', ...PLATFORMS] as const).map(option => (
                <button type="button" aria-pressed={option === platform} className="btn btn-xs shrink-0 aria-pressed:btn-primary sm:btn-sm" key={option} onClick={() => setPlatform(option)}>
                  {option === 'all' ? '全部平台' : option}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label="游戏分类" className="flex w-full gap-1 overflow-x-auto whitespace-nowrap sm:w-auto sm:flex-wrap sm:gap-1.5">
            {(['all', ...availableGenres] as const).map(option => (
              <button type="button" aria-pressed={option === genre} className="shrink-0 rounded-full border border-base-300 bg-base-200 px-2 py-1 text-xs sm:px-2.5 sm:py-1.5 hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-content sm:text-sm" onClick={() => setGenre(option)} key={option}>
                {GENRE_LABELS[lang][option]}
              </button>
            ))}
          </div>
        </header>
        {!showCollection && (
          <section aria-label="存档共享与游戏交流" className="mt-2 rounded-xl border border-base-300 bg-base-200 px-2 py-1.5 text-xs sm:mt-4 sm:p-4 sm:text-sm">
            <details>
              <summary className="cursor-pointer">可与小红书同款小工具共享存档 · 游戏问题扫码加群</summary>
              <img alt="GBA 游戏交流 QQ 群二维码" className="mt-3 block h-auto w-40 max-w-full rounded-lg" decoding="async" height={963} src="/gba-library-qq-group.jpg" width={936} />
            </details>
          </section>
        )}
        {showCollection && <p className="mt-2 text-sm opacity-70">{copy.description}</p>}
        {failed ? <p className="mt-2 text-sm text-error" role="status">{copy.failed}</p> : null}
        <ul className="mt-3 grid grid-cols-3 sm:mt-5 gap-2 sm:gap-4 lg:grid-cols-5">
          {games.map(({ id, title, href, platform: gamePlatform, cover, coverWidth = 288, coverHeight = 360 }, index) => (
            <li key={id}>
              <div className="overflow-hidden rounded-xl border border-base-300 bg-base-200">
                <a onClick={gamePlatform === "GBA" ? () => void recordCardEntry(id) : undefined} aria-label={title} className="group block focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" href={href}>
                  {cover ? <img alt="" className="aspect-[3/4] w-full bg-base-300 object-contain transition group-hover:brightness-110" decoding="async" height={coverHeight} loading={index < 5 ? 'eager' : 'lazy'} src={cover} width={coverWidth} /> : <span className="grid aspect-[3/4] place-items-center px-2 text-center text-sm font-semibold">{title}</span>}
                </a>
                <div className="grid min-w-0 gap-1 px-2 py-2 sm:flex sm:items-center sm:justify-between sm:gap-2 sm:px-3">
                  <h2 className="line-clamp-2 min-h-8 min-w-0 text-xs font-semibold sm:min-h-0 sm:text-sm" title={title}>{title}</h2>
                  {gamePlatform === 'GBA' && <RaidenVisitCount game={id} title={title} />}
                </div>
              </div>
              {showCollection && (
                <button aria-label={`${owned.includes(id) ? copy.collected : copy.collect} ${title}`} aria-pressed={owned.includes(id)} className="btn btn-sm mt-2" onClick={() => toggleCartridge(id)} type="button">
                  {owned.includes(id) ? copy.collected : copy.collect}
                </button>
              )}
            </li>
          ))}
        </ul>
        {!showCollection && games.length === 0 && <p className="py-5 text-sm opacity-70">当前筛选下暂无小工具游戏。</p>}
      </div>
      </>}
    </SiteLayout>
  )
}
