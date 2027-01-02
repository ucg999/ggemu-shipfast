import type { Locale } from './ggemu'

// Prepend new releases; this order powers the latest-games view.
const COIN_ENTERTAINMENT_CATALOG = [
  { id: 'coin-ylwq', name: '鱼乐无穷99炮', poster: 'ylwq-ucg999-v2', path: '/api/ylwq/index.html' },
  { id: 'coin-dcity', name: '疯狂魔鬼城', poster: 'dcity', path: '/api/dcity/index.html' },
  { id: 'coin-xfkddz', name: '新疯狂斗地主（两副牌）', poster: 'xfkddz', path: '/arcade-xfkddz/index.html' },
  { id: 'coin-iqblocka', name: '数字乐园', poster: 'shuzi-leyuan-2bb4dff1f0', path: '/arcade-iqblocka/index.html' },
  { id: 'coin-shuihu', name: '水浒传', poster: 'shuihu-zhongyitang-9da55af003', path: '/arcade-shuihu/index.html' },
  { id: 'coin-kitchen', name: '蔬菜斩呀斩', poster: 'kitchen', path: '/kitchen/index.html' },
  { id: 'coin-qiandd', name: '钱多多', poster: 'qiandd', path: '/arcade-qiandd/index.html' },
  { id: 'coin-meirenxj', name: '美人心计', poster: 'meirenxj', path: '/arcade-meirenxj/index.html' },
  { id: 'coin-baowang', name: '豹王', poster: 'baowang', path: '/arcade-baowang/index.html' },
  { id: 'coin-wildbountyshowdown', name: '狂野赏金对决', poster: 'wild-bounty-showdown-happy', path: '/wild-bounty-showdown/index.html' },
  { id: 'coin-mahjongways2', name: '麻将胡了2', poster: 'mahjong-ways-2-wild', path: '/mahjong-ways-2/index.html' },
  { id: 'coin-cjbq', name: '超级憋七', poster: 'cjbq', path: '/arcade-cjbq/index.html' },
  { id: 'coin-xydn', name: '西游斗牛', poster: 'xydn-20261211', path: '/arcade-xydn/index.html' },
  { id: 'coin-tenkaibb', name: '天开眼', poster: 'tenkaibb-challenge5000-20261208', path: '/arcade-tenkaibb/index.html' },
  { id: 'coin-mjelctrb', name: '电子基盘', poster: 'mjelctrb-challenge-20261207', path: '/arcade-mjelctrb/index.html' },
  { id: 'coin-cjddzsp', name: '超级斗地主特别版', poster: 'cjddzsp', path: '/arcade-cjddzsp/index.html' },
  { id: 'coin-jzcf', name: '金猪赐福', poster: 'jzcf', path: '/arcade-jzcf/index.html' },
  { id: 'coin-kof97boss', name: '拳皇97·大蛇挑战赛', poster: 'kof97-orochi-96fbbfe9d322', path: '/kof97-boss/index.html' },
  { id: 'coin-supermarketspree', name: '超市大血拼', poster: 'supermarket-spree', path: '/supermarket-spree/index.html' },
  { id: 'coin-dahuaxy', name: '大话西游', poster: 'dahuaxy', path: '/arcade-dahuaxy/index.html' },
  { id: 'coin-lthyp', name: '龙腾虎跃·麻将也可以对战', poster: 'lthyp', path: '/arcade-lthyp/index.html' },
  { id: 'coin-mgdh', name: '满贯大亨', poster: 'mgdh', path: '/arcade-mgdh/index.html' },
  { id: 'coin-wildbandito', name: '亡灵大盗', poster: 'wild-bandito', path: '/wild-bandito/index.html' },
  { id: 'coin-emojiriches', name: '钞级表情包', poster: 'emoji-riches', path: '/emoji-riches/index.html' },
  { id: 'coin-mahjongways', name: '麻将胡了', poster: 'mahjong-ways', path: '/mahjong-ways/index.html' },
  { id: 'coin-jbell', name: '铃儿响叮铛', poster: 'jbell', path: '/arcade-jbell/index.html' },
  { id: 'coin-xypmd', name: '幸运跑马地 Super', poster: 'xypmd', path: '/arcade-xypmd/index.html' },
  { id: 'coin-chessc2', name: '象棋挑战赛2', poster: 'chessc2', path: '/arcade-chessc2/index.html' },
  { id: 'coin-tarzanc', name: '泰山闯天关', poster: 'tarzanc', path: '/arcade-tarzanc/index.html' },
  { id: 'coin-tswxp', name: '泰山五线·五转轮连线版', poster: 'tswxp', path: '/arcade-tswxp/index.html' },
  { id: 'coin-klxyj104cn', name: '快乐西游记', poster: 'klxyj104cn', path: '/arcade-klxyj/index.html' },
  // Keep the existing card ID so its accumulated heart/click count is retained.
  { id: 'coin-sdmg2p', name: '超级大满贯·无限大满贯版', poster: 'sdmg2641c-rules-20261205', path: '/arcade-sdmg2641c/index.html' },
  { id: 'coin-wlcc', name: '万里长城', poster: 'wlcc', path: '/arcade-mahjong/wlcc.html' },
  { id: 'coin-ougonhai', name: '麻将黄金之牌', poster: 'ougonhai-fun10-20261205', path: '/arcade-ougonhai/index.html' },
  { id: 'coin-poker-king', name: '扑克王', poster: 'poker-king', route: 'poker-king' },
  { id: 'coin-poke-arena', name: '宝可梦竞技台', poster: 'poke-arena', route: 'poke-arena' },
  { id: 'coin-red-blue-arena', name: '红蓝竞技场', poster: 'red-blue-arena', route: 'red-blue-arena' },
  { id: 'coin-ghost-hunter', name: '幽灵捕手', poster: 'ghost-hunter', route: 'ghost-hunter' },
  { id: 'coin-fruit', name: '金钱豹', poster: 'msaiche', path: '/arcade-msaiche/index.html' },
] as const

const offlineCoinGames = new Set<string>()
export const COIN_ENTERTAINMENT_GAMES = COIN_ENTERTAINMENT_CATALOG.filter(game => !offlineCoinGames.has(game.id))

export function getCoinEntertainmentHref(id: string | undefined, locale: Locale) {
  const game = COIN_ENTERTAINMENT_GAMES.find(game => game.id === id)
  return game ? ('path' in game ? game.path : `/${locale}/${game.route}`) : undefined
}

export function getCoinEntertainmentTitle(locale: Locale) {
  return locale === 'en' ? 'Earn Coins Games' : locale === 'ja' ? 'コインを獲得できるゲーム' : locale === 'zh-TW' ? '可以賺遊戲幣的遊戲' : '可以赚游戏币的游戏'
}
