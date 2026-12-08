import { useEffect, useRef, useState } from 'react'
import { RaidenVisitCount, recordCardEntry } from '#/components/raiden-visit-count'
import gbaCatalog from '../../public/gba-web-player/catalog.json'
import { mdMinitoolGames } from '#/lib/md-minitool-games'
import './mini-game-library.css'
import { MiniTaskCenter } from './mini-task-center'
import { AiCompanionFinder } from './ai-companion-finder'
import { MINI_TASK_EVENT, readMiniTasks, toggleMiniFavorite } from '#/lib/mini-game-tasks'

const genres = [
  ['all', '全部游戏'], ['rpg', '角色扮演'], ['action', '动作冒险'],
  ['adventure', '推理冒险'], ['strategy', '策略战棋'], ['board', '棋类'], ['rhythm', '音乐节奏'],
  ['shooter', '飞行射击'],
  ['fighting', '格斗对战'],
] as const
type LibraryGame = { id: string; title: string; genre: string; cover: string; href: string; platform: string; modified?: boolean; aiCompanion?: boolean }
const gbaGames: LibraryGame[] = gbaCatalog.map(game => ({ ...game, platform: 'GBA', cover: `/gba-web-player/cartridges/${game.cover}`, href: `/gba?cartridge=${encodeURIComponent(game.id)}` }))
const platforms = [['all', '全部游戏', 'ri-apps-2-line'], ['GBA', 'GBA 掌机', 'ri-gamepad-line'], ['MD', 'MD 主机', 'ri-gamepad-line'], ['FC', 'FC 红白机', 'ri-tv-2-line'], ['GB/GBC', 'GB / GBC', 'ri-gamepad-line'], ['favorites', '我的收藏', 'ri-heart-line']] as const

function matchesCategory(game: LibraryGame, category: string, favorites: string[]) {
  if (category === 'all') return true
  if (category === 'modified') return !!game.modified
  if (category === 'multiplayer') return !!game.aiCompanion
  if (category === 'favorites') return favorites.includes(game.id)
  return game.platform === category && (category !== 'arcade' || !game.modified)
}

export function MiniGameLibrary({ games: provided, title = '小工具游戏', arcade = false }: { games?: LibraryGame[]; title?: string; arcade?: boolean }) {
  const catalog = provided ?? [...gbaGames, ...mdMinitoolGames]
  const availableGenres = genres.filter(([id]) => id === 'all' || catalog.some(game => game.genre === id))
  const platformChoices = arcade ? [['all', '全部游戏', 'ri-apps-2-line'], ['arcade', '原版', 'ri-gamepad-line'], ['modified', '改版', 'ri-magic-line'], ['multiplayer', '联机', 'ri-team-line'], ['favorites', '我的收藏', 'ri-heart-line']] : platforms
  const pageRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState('all')
  const [platform, setPlatform] = useState('all')
  const [sort, setSort] = useState('name')
  const [help, setHelp] = useState(false)
  const [favorites, setFavorites] = useState<string[]>([])
  const [favoriteError, setFavoriteError] = useState('')
  useEffect(() => {
    function sync() { try { setFavorites(readMiniTasks().favorites) } catch { /* Keep the game list usable if storage is unavailable. */ } }
    sync()
    window.addEventListener(MINI_TASK_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(MINI_TASK_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  useEffect(() => {
    const header = document.querySelector('.desktop-clean-header')
    function resize() {
      const page = pageRef.current
      if (!page) return
      const pageTop = page.getBoundingClientRect().top + window.scrollY
      page.style.setProperty('--mini-page-height', `${Math.max(0, window.innerHeight - pageTop)}px`)
    }
    resize()
    const observer = new ResizeObserver(resize)
    if (header) observer.observe(header)
    window.addEventListener('resize', resize)
    return () => { observer.disconnect(); window.removeEventListener('resize', resize) }
  }, [])
  const search = query.trim().toLocaleLowerCase()
  const games = catalog.filter(game => matchesCategory(game, platform, favorites) && (genre === 'all' || game.genre === genre)
    && game.title.toLocaleLowerCase().includes(search))
  if (sort === 'name') games.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }))
  const filtered = !!query || genre !== 'all' || platform !== 'all'

  function reset() { setQuery(''); setGenre('all'); setPlatform('all') }

  return (
    <div className={`mini-library${arcade ? ' mini-library--arcade' : ''}`} ref={pageRef}>
      <div className="mini-library-inner">
        <header className="mini-library-header">
          <h1>{title}</h1>
          <div className="mini-library-actions">{arcade&&<AiCompanionFinder />}<MiniTaskCenter />
          <label className="mini-search"><i className="ri-search-line" aria-hidden="true" /><input type="search" aria-label={`搜索${title}`} placeholder="搜索游戏名称" value={query} onChange={event => setQuery(event.target.value)} />{query && <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>×</button>}</label>
          </div>
        </header>

        <section className="mini-save-guide" aria-label="存档互通说明">
          <button type="button" aria-expanded={help} aria-controls="mini-save-help" onClick={() => setHelp(!help)}>
            <span><strong>与小红书同款小工具存档互通</strong></span>
            <span className="mini-guide-more">问题反馈或解决（QQ群） <span aria-hidden="true">{help ? '−' : '+'}</span></span>
          </button>
          <div id="mini-save-help" hidden={!help} className="mini-help-content">
            <div><h2>用存档卡，把进度带过来</h2><p>在小红书同款小工具的「存档」中导出 PNG 存档卡，再到网页版同款游戏里导入并读档。请使用原图文件，避免截图、裁剪或聊天压缩。</p><p>存档需匹配同款游戏和兼容版本。遇到游戏问题，可以扫码加入交流群。</p></div>
            <img src="/gba-library-qq-group.jpg" alt="GBA 游戏交流 QQ 群二维码" width="936" height="963" loading="lazy" />
          </div>
        </section>

        <div className="mini-library-body">
          <aside className="mini-category-sidebar" aria-label="游戏分类侧栏">
            <h2>游戏分类</h2>
            <div className="mini-platforms" role="group" aria-label="游戏平台">{platformChoices.map(([id, label, icon]) => <button type="button" key={id} aria-pressed={platform === id} onClick={() => { setPlatform(id); setGenre('all') }}><i className={icon} aria-hidden="true" /><span>{label}</span><small>{catalog.filter(game => matchesCategory(game, id, favorites)).length}</small></button>)}</div>
            <h3>游戏类型</h3>
            <div className="mini-categories" role="group" aria-label="游戏类型">{availableGenres.map(([id, label]) => <button type="button" key={id} aria-pressed={genre === id} onClick={() => setGenre(id)}><span>{id === 'all' ? '全部类型' : label}</span></button>)}</div>
          </aside>
          <section className="mini-library-catalog" aria-label="选择游戏">
          <div className="mini-results-bar"><p aria-live="polite">{filtered ? '找到' : '全部'} <b>{games.length}</b> 款游戏{filtered && <button type="button" onClick={reset}>重置筛选</button>}</p><label>排序 <select aria-label="游戏排序" value={sort} onChange={event => setSort(event.target.value)}><option value="name">游戏名称</option><option value="catalog">目录顺序</option></select></label></div>
          <ul className="mini-game-grid">{games.map((game, index) => (
            <li className="mini-game-card" key={game.id}>
              <div className="mini-game-art">
              <a className="mini-game-cover" href={game.href} aria-label={`游玩${game.title}`} onClick={() => void recordCardEntry(game.id)}>
                <img src={game.cover} alt="" width="288" height="384" loading={index < 6 ? 'eager' : 'lazy'} decoding="async" />
              </a>
              <button className="mini-favorite" type="button" aria-label={`${favorites.includes(game.id) ? '取消收藏' : '收藏'}${game.title}`} aria-pressed={favorites.includes(game.id)} onClick={() => { setFavoriteError(''); void toggleMiniFavorite(game.id).catch(() => setFavoriteError('收藏保存失败，请检查浏览器存储后重试。')) }}>{favorites.includes(game.id) ? '★' : '☆'}</button>
              </div>
              <div className="mini-game-info"><h2><a href={game.href} onClick={() => void recordCardEntry(game.id)} title={game.title}>{game.title}</a></h2><RaidenVisitCount game={game.id} title={game.title} /></div>
              {arcade&&<div className="mini-game-companion"><button type="button" aria-label={`我需要陪玩：${game.title}`} onClick={()=>window.dispatchEvent(new CustomEvent('ucg-companion-open',{detail:{game:game.id}}))}>我需要陪玩</button></div>}
            </li>
          ))}</ul>
          {favoriteError && <p role="status">{favoriteError}</p>}
          {games.length === 0 && <div className="mini-empty"><span aria-hidden="true">⌕</span><h2>{platform === 'multiplayer' ? '暂无符合条件的 AI 联机游戏' : '暂时没找到这款游戏'}</h2><p>试试更短的名字，或换个分类看看。</p><button type="button" onClick={reset}>查看全部游戏</button></div>}
        </section>
        </div>
      </div>
    </div>
  )
}
