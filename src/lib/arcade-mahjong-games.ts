import type { PublicGame } from './ggemu'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

export const CLASSIC_OLD_GAMES = [
  {"name":"GTA 5 · 侠盗猎车手5","platform":"HTML5","url_slug":"grand-theft-auto-v-html5-2013","game_cover":"https://storage.ggemu.com/games/6b1ca45c816fad0d20e03453/game_cover.jpg"},
  {"name":"GTA 3 · 自由城","platform":"HTML5","url_slug":"grand-theft-auto-iii-html5-2001","game_cover":"https://storage.ggemu.com/games/6b189071c3ff3c885378b80a/game_cover.webp"},
  {"name":"GTA · 圣安地列斯","platform":"HTML5","url_slug":"san-andreas-html5-2004","game_cover":"https://storage.ggemu.com/games/6b188499c3ff3c885377c474/game_cover.jpg"},
  {"platform":"HTML5","url_slug":"vice-city-html5-2002","game_cover":"https://storage.ggemu.com/games/6a28fe61ec40576a7a47667d/game_cover.jpg","name":"GTA · 罪恶都市"},
  {"name":"GTA · 伦敦 1969","platform":"PS1","url_slug":"grand-theft-auto-london-1969-ps1-1999","game_cover":"https://storage.ggemu.com/games/69d19055eb21396d61959501/game_cover.jpg"},
  {"name":"GTA · 侠盗猎车手","platform":"PS1","url_slug":"grand-theft-auto-ps1-1997","game_cover":"https://storage.ggemu.com/games/69d1903feb21396d6195948b/game_cover.webp"},
  {"name":"GTA 2 · 侠盗猎车手2","platform":"PS1","url_slug":"grand-theft-auto-2-ps1-1999","game_cover":"https://storage.ggemu.com/games/69d1902ceb21396d6195942e/game_cover.jpg"},
  {"name":"GTA · 血战唐人街","platform":"NDS","url_slug":"grand-theft-auto-chinatown-wars-nds-2009","game_cover":"https://storage.ggemu.com/games/69d19a47eb21396d6195a036/game_cover.webp"},
  {"name":"GTA 6 · 侠盗猎车手6","platform":"PC","url_slug":"grand-theft-auto-vi","game_cover":"/pc-library/grand-theft-auto-vi/0.jpg"},
  {"name":"GTA 5 · Switch移植版","platform":"Switch","url_slug":"gta5-switch-port","game_cover":"/switch-library/gta5-switch-port/cover.webp"},
  {"name":"愤怒的小鸟2","platform":"HTML5","url_slug":"angry-birds-2-html5-2015","game_cover":"https://storage.ggemu.com/games/6b19f37c1b07d4797e027801/game_cover.jpg"},
  {"name":"星露谷物语","platform":"HTML5","url_slug":"stardew-valley-html5-2016","game_cover":"https://storage.ggemu.com/games/6b19f5921b07d4797e02b203/game_cover.jpg"},
  {"name":"Cut The Rope DX","platform":"HTML5","url_slug":"cut-the-rope-dx-html5-2014","game_cover":"https://storage.ggemu.com/games/6b193ef21b07d4797ef52581/game_cover.jpg"},
  {"name":"泡泡堂 FLASH","platform":"FLASH","url_slug":"crazyarcade-flash-2005","game_cover":"https://storage.ggemu.com/games/6b184c10c3ff3c885373b926/game_cover.jpg"},
  { name: '大富翁2', platform: 'DOS', url_slug: 'richman-2-dos-1993', game_cover: 'https://storage.ggemu.com/games/69e383f1bfb6fa861b87e7ee/game_cover.jpg' },
  { name: '大富翁3', platform: 'DOS', url_slug: 'rich-man-3-dos-1996', game_cover: 'https://storage.ggemu.com/games/699b70abcce0d9634416f846/game_cover.jpeg' },
  { name: '大富翁4', platform: 'DOS', url_slug: 'richman-4-dos-1998', game_cover: 'https://storage.ggemu.com/games/6b0cf535181f11adbe186502/game_cover.jpg' },
  { name: '大富翁城市英雄', platform: 'DOS', url_slug: 'rich-man-city-of-heros-dos-1998', game_cover: 'https://storage.ggemu.com/games/69f0e69cb94257baccc24591/game_cover.jpg' },
] as const satisfies readonly PublicGame[]

export const ARCADE_MAHJONG_NEW_GAMES = [
  {"name":"麻将至尊","platform":"HTML5","url_slug":"ma-jiang-zhi-zun-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f59a885c531b3961dd176/game_cover.webp"},
  {"name":"雀皇争霸","platform":"HTML5","url_slug":"que-huang-zheng-ba-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f591d85c531b3961db7c4/game_cover.webp"},
  {"name":"逍遥斗地主","platform":"HTML5","url_slug":"xiao-yao-dou-di-zhu-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f584985c531b3961d8ddc/game_cover.webp"},
  {"name":"超级接龙","platform":"HTML5","url_slug":"chao-ji-jie-long-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f575e85c531b3961d6507/game_cover.webp"},
  {"name":"金花争霸","platform":"HTML5","url_slug":"jin-hua-zheng-ba-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f569385c531b3961d41a9/game_cover.webp"},
  {"name":"超级大亨 2","platform":"HTML5","url_slug":"chao-ji-da-heng-2-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2f55dd85c531b3961d2185/game_cover.webp"},
  {"name":"欢乐六合一","platform":"Arcade","url_slug":"huan-le-liu-he-yi-arcade-2004","game_cover":"https://storage.ggemu.com/games/6b2918510e4e832395cacfea/game_cover.webp"},
  {"name":"王牌对决","platform":"HTML5","url_slug":"wang-pai-dui-jue-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2901320e4e832395c668f5/game_cover.webp"},
  {"name":"鲨鱼大亨","platform":"HTML5","url_slug":"sha-yu-da-heng-html5-2008","game_cover":"https://storage.ggemu.com/games/6b2900060e4e832395c631bf/game_cover.webp"},
  { name: '不倒翁一代', platform: 'HTML5', url_slug: 'bu-dao-weng-1-html5-2008', game_cover: 'https://storage.ggemu.com/games/6b22270bde1fa3e1c43e89ee/game_cover.webp' },
  { name: '不倒翁二代', platform: 'HTML5', url_slug: 'bu-dao-weng-2-html5-2008', game_cover: 'https://storage.ggemu.com/games/6b222789de1fa3e1c43e9f1d/game_cover.webp' },
  { name: '超级憋七', platform: 'HTML5', url_slug: 'super-bie-qi-html5-2008', game_cover: 'https://storage.ggemu.com/games/6b1fed1e41359e9e4a4b403f/game_cover.webp' },
  { name: '西游斗牛', platform: 'HTML5', url_slug: 'xi-you-dou-niu-html5-2008', game_cover: 'https://storage.ggemu.com/games/6b1febf141359e9e4a4afab3/game_cover.webp' },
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

export function classicLibraryHref(id: string, locale: string) {
  if (id === 'grand-theft-auto-vi') return '/' + locale + '/platform/pc/' + id
  if (id === 'gta5-switch-port') return '/' + locale + '/platform/switch/' + id
}
