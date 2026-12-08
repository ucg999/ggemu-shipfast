import type { PublicGame } from './ggemu'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

export const CLASSIC_OLD_GAMES = [
  { name: '大富翁2', platform: 'DOS', url_slug: 'richman-2-dos-1993', game_cover: 'https://storage.ggemu.com/games/69e383f1bfb6fa861b87e7ee/game_cover.jpg' },
  { name: '大富翁3', platform: 'DOS', url_slug: 'rich-man-3-dos-1996', game_cover: 'https://storage.ggemu.com/games/699b70abcce0d9634416f846/game_cover.jpeg' },
  { name: '大富翁4', platform: 'DOS', url_slug: 'richman-4-dos-1998', game_cover: 'https://storage.ggemu.com/games/6b0cf535181f11adbe186502/game_cover.jpg' },
  { name: '大富翁城市英雄', platform: 'DOS', url_slug: 'rich-man-city-of-heros-dos-1998', game_cover: 'https://storage.ggemu.com/games/69f0e69cb94257baccc24591/game_cover.jpg' },
] as const satisfies readonly PublicGame[]

export const ARCADE_MAHJONG_NEW_GAMES = [
  { name: '黄金牌', platform: 'ARCADE', url_slug: 'huang-jin-pai-arcade-1991', game_cover: 'https://storage.ggemu.com/games/6b16678447faa39557f756c9/game_cover.jpg' },
  { name: '大话西游', platform: 'ARCADE', url_slug: 'da-hua-xi-you-ren-shen-gui-arcade-2006', game_cover: 'https://storage.ggemu.com/games/6b0d2e89181f11adbe1ed5e6/game_cover.jpg' },
  { name: '泰山五线', platform: 'ARCADE', url_slug: 'tarzan-wuxian-plus-arcade-2006', game_cover: 'https://storage.ggemu.com/games/6b0d2cc5181f11adbe1e9d98/game_cover.jpg' },
  { name: '幸运跑马地', platform: 'ARCADE', url_slug: 'super-derby-arcade-2003', game_cover: 'https://storage.ggemu.com/games/6b0736079a769672429cb5be/game_cover.jpg' },
  { name: '明星三缺一 2002', platform: 'HTML5', url_slug: 'ming-xing-san-que-yi-2002-html5-2002', game_cover: 'https://storage.ggemu.com/games/6b07915e9a76967242a25d64/game_cover.jpg' },
] as const satisfies readonly PublicGame[]

export const CLASSIC_OLD_GAME_QUERIES = [
  '剑侠情缘外传 - 月影传说',
  '三国群英传2',
  '反恐精英',
  '我的世界',
  '新剑侠情缘',
  '剑侠情缘 - 贰',
  '帝国时代2',
  '红色警戒',
  '盟军敢死队',
  '金庸群侠传',
  '轩辕剑 贰',
  '跑跑卡丁车',
  '小丑牌',
  '三国杀',
  '仙剑奇侠传',
  '植物大战僵尸',
  '全民斗地主',
  'Governor of Poker',
  'Governor of Poker 2',
  '德州扑克总督2',
] as const

export const ARCADE_MAHJONG_GAME_QUERIES = [
  '明星三缺一',
  '幸运满贯',
  '龙虎榜',
  '电子基盘',
  '天开眼',
  '泰山闯天关2',
  '超级大满贯',
  '超级斗地主两副牌',
  '超级斗地主',
  '双龙抢珠',
  '天降神兵',
  'Mahjong G-Taste',
  'VS Mahjong Otome Ryouran',
  '快乐西游记',
  '万里长城',
] as const

const ARCADE_MAHJONG_GAME_ALIASES = [
  ...ARCADE_MAHJONG_GAME_QUERIES,
  ...ARCADE_MAHJONG_NEW_GAMES.map(game => game.name),
  'Super Derby',
  '幸運跑馬地',
  '幸運滿貫',
  '龍虎榜',
  '電子基盤',
  '天開眼',
  '泰山闖天關2',
  '雙龍搶珠',
  '御姐麻将',
  '御姐麻將',
  '乙女缭乱',
  '乙女繚亂',
].map(normalizeArcadeMahjongGameName)

const MEMBER_ONLY_ARCADE_MAHJONG_GAMES = [
  'Mahjong G-Taste',
  '御姐麻将',
  '御姐麻將',
  'VS Mahjong Otome Ryouran',
  '乙女缭乱',
  '乙女繚亂',
].map(normalizeArcadeMahjongGameName)

export function isArcadeMahjongGame(game: PublicGame) {
  const name = normalizeArcadeMahjongGameName(game.name)
  return ARCADE_MAHJONG_GAME_ALIASES.some(alias => name === alias || name.includes(alias))
}

export function isOrdinaryArcadeMahjongGame(game: PublicGame, gameId?: string) {
  const ids = [gameId, game._id, game.url_slug]
  return isArcadeMahjongGame(game) && !COIN_ENTERTAINMENT_GAMES.some(coin => ids.includes(coin.id))
}

export function requiresArcadeMahjongLogin(game: PublicGame) {
  const name = normalizeArcadeMahjongGameName(game.name)
  return MEMBER_ONLY_ARCADE_MAHJONG_GAMES.some(alias => name === alias || name.includes(alias))
}

export function normalizeArcadeMahjongGameName(value: string | undefined) {
  return (value ?? '').normalize('NFKC').toLowerCase().replaceAll(/\s+/g, '')
}
