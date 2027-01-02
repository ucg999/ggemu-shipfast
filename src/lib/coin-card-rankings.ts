export const netBoards = {
  'coin-ylwq': { title: '鱼乐无穷99炮净赢榜', unit: '币' },
  'coin-dcity': { title: '疯狂魔鬼城净赢榜', unit: '币' },
  'coin-xfkddz': { title: '新疯狂斗地主净赢榜', unit: '币' },
  'coin-iqblocka': { title: '数字乐园净赢榜', unit: '币' },
  'coin-shuihu': { title: '水浒传净赢榜', unit: '币' },
  'coin-qiandd': { title: '钱多多净赢榜', unit: '币' },
  'coin-meirenxj': { title: '美人心计净赢榜', unit: '币' },
  'coin-baowang': { title: '豹王净赢榜', unit: '币' },
  'coin-wildbountyshowdown': { title: '排行榜', unit: '币' },
  'coin-mahjongways2': { title: '排行榜', unit: '币' },
  'coin-cjbq': { title: '排行榜', unit: '币' },
  'coin-xydn': { title: '排行榜', unit: '币' },
  'coin-ougonhai': { title: '单次最高退币', unit: '币' },
  'coin-wlcc': { title: '排行榜', unit: '币' },
  'coin-klxyj104cn': { title: '排行榜', unit: '币' },
  'coin-tswxp': { title: '排行榜', unit: '币' },
  'coin-tarzanc': { title: '排行榜', unit: '币' },
  'coin-chessc2': { title: '排行榜', unit: '币' },
  'coin-xypmd': { title: '排行榜', unit: '币' },
  'coin-jbell': { title: '排行榜', unit: '币' },
  'coin-mahjongways': { title: '排行榜', unit: '币' },
  'coin-emojiriches': { title: '排行榜', unit: '币' },
  'coin-wildbandito': { title: '排行榜', unit: '币' },
  'coin-mgdh': { title: '排行榜', unit: '币' },
  'coin-lthyp': { title: '排行榜', unit: '币' },
  'coin-supermarketspree': { title: '排行榜', unit: '币' },
  'coin-kof97boss': { title: '排行榜', unit: '币' },
  'coin-cjddzsp': { title: '排行榜', unit: '币' },
  'coin-dahuaxy': { title: '排行榜', unit: '币' },
  'coin-sdmg2p': { title: '单次最高退币', unit: '币' },
  'coin-fruit': { title: '排行榜', unit: '币' },
} as const
export const isNetBoard = (id: string): id is keyof typeof netBoards => Object.hasOwn(netBoards, id)
export const fruitArcadeIds = ['coin-qiandd', 'coin-meirenxj', 'coin-baowang', 'coin-fruit'] as const
export const mahjongHallIds = ['coin-ougonhai','coin-tenkaibb','coin-mjelctrb','coin-sdmg2p','coin-wlcc','coin-mgdh','coin-lthyp'] as const
export const cardBoards = {
  'coin-kitchen': { title: '周榜 · 冠军1000币', unit: '个' },
  'mahjong-hall': { title: '累计得币榜', unit: '币' },
  'fruit-arcade': { title: '累计得币榜', unit: '币' },
  ...netBoards,
  'coin-poke-arena': { title: '宝可梦数量', unit: '只' },
  'coin-mjelctrb': { title: '单次最高退币', unit: '币' },
  'coin-tenkaibb': { title: '单次最高退币', unit: '币' },
  'coin-jzcf': { title: '排行榜', unit: '币' },
  'coin-poker-king': { title: '排行榜', unit: '币' },
  'coin-red-blue-arena': { title: '双球模式胜场', unit: '胜' },
  'coin-ghost-hunter': { title: '最高连续过关', unit: '关' },
} as const

export type CardBoardId = keyof typeof cardBoards
export type CardRank = { name: string; value: number; playerNumber?: number }
export type CardRankings = Partial<Record<CardBoardId, CardRank[] | null>>
export function hasCardBoard(id: string): id is CardBoardId {
  return Object.hasOwn(cardBoards, id)
}
