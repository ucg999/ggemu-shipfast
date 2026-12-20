import { mahjongHallIds } from './coin-card-rankings'
import { getPcGames } from './pc-library'
import gba from '../../public/gba-web-player/catalog.json'
import { mdMinitoolGames } from './md-minitool-games'
import { arcadeLibrary } from './arcade-library'
import { COIN_ENTERTAINMENT_GAMES, getCoinEntertainmentHref } from './coin-entertainment-games'
import type { Locale } from './ggemu'

export const miniLibraryGames = [
  ...gba.map(g => ({ ...g, platform: 'GBA', cover: '/gba-web-player/cartridges/' + g.cover, href: '/gba?cartridge=' + encodeURIComponent(g.id) })),
  ...mdMinitoolGames,
]
const mahjongIds = new Set(['coin-tenkaibb','coin-mjelctrb','coin-lthyp','coin-mgdh','coin-mahjongways','coin-mahjongways2','coin-sdmg2p','coin-wlcc','coin-ougonhai'])
function coinKeywords(id: string) {
  if (mahjongHallIds.some(game => game === id)) return '麻将 麻將 麻雀 mahjong 经典麻将馆 經典麻將館'
  if (mahjongIds.has(id)) return '麻将 麻將 麻雀 mahjong'
  if (id === 'coin-qiandd' || id === 'coin-meirenxj' || id === 'coin-baowang' || id === 'coin-fruit') return '水果机 水果機 娱乐电玩城 娛樂電玩城'
  if (id === 'coin-jzcf') return '水果机 水果機'
  return ''
}
const sections = {
  online: ['怀旧网游', '懷舊網遊', 'Classic Online Games', 'オンラインゲーム'],
  pc: ['PC游戏', 'PC遊戲', 'PC Games', 'PCゲーム'],
  coin: ['赚币游戏', '賺幣遊戲', 'Earn Coins Games', 'コインゲーム', '赚币区 賺幣區 赚游戏币'],
  companion: ['改版街机游戏（可陪玩）', '改版街機遊戲（可陪玩）', 'Modified Arcade Games (Companions Available)', 'AIコンパニオンゲーム', '陪玩游戏 陪玩遊戲 Companion Games AI陪玩 陪玩小姐姐'],
  mini: ['小红书游戏', '小紅書遊戲', 'Mini Games', 'ミニゲーム', '小工具游戏 小工具遊戲 Xiaohongshu RedNote'],
}
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '')
export function searchGameSections(q: string, locale: Locale, platform = '', category = '', sort = '') {
  const records = [
    { section: 'online' as const, id: 'mu-classic', title: '奇迹 MU · 怀旧版', alias: '奇蹟 MU 奇跡 MU MU Online UCG999奇迹区', cover: '/mu-classic-poster.png', href: '/' + locale + '/online-games#mu-classic', platform: 'HTML5', genre: '角色扮演' },
    ...getPcGames(locale).map(g => ({ section: 'pc' as const, id: g.id, title: g.title, alias: [g.foreignTitle, ...g.aliases].join(' '), cover: g.cover, href: '/' + locale + '/platform/pc/' + g.id, platform: 'PC', genre: g.genre })),
    ...COIN_ENTERTAINMENT_GAMES.map(g => ({ section: 'coin' as const, id:g.id, title:g.name, alias:coinKeywords(g.id), cover:'/coin-game-posters/'+g.poster+'.webp', href:getCoinEntertainmentHref(g.id,locale)!, platform:'', genre:'' })),
    ...arcadeLibrary.map(g => ({ ...g, section:'companion' as const, title:locale==='en'?g.english:g.title, alias:g.english+' '+g.title, href:'/'+locale+'/multiplayer?companion=1&game='+encodeURIComponent(g.id) })),
    ...miniLibraryGames.map(g => ({ ...g, section:'mini' as const, alias:'' })),
  ]
  const words=q.trim().split(/\s+/).map(norm).filter(Boolean)
  if (!words.length && !category && !platform) return []
  const idx = {'zh-CN':0,'zh-TW':1,en:2,ja:3}[locale]
  const hits = records.filter(g => (!platform || norm(platform)===norm(g.platform)) &&
    (!category || [g.genre,...sections[g.section]].some(c=>norm(c)===norm(category))) &&
    words.every(w=>norm([g.title,g.alias,g.id,g.platform,g.genre,...sections[g.section]].join(' ')).includes(w)))
  if(sort==='name_asc') hits.sort((a,b)=>a.title.localeCompare(b.title,locale))
  return hits.map(g=>({...g,label:sections[g.section][idx]}))
}
