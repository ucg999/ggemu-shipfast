export const cardBoards = {
  'coin-mjelctrb': { title: '单次最高退币', unit: '币' },
  'coin-tenkaibb': { title: '单次最高退币', unit: '币' },
  'coin-jzcf': { title: '累计退币', unit: '币' },
  'coin-poker-king': { title: '累计净赢', unit: '币' },
  'coin-red-blue-arena': { title: '双球模式胜场', unit: '胜' },
  'coin-ghost-hunter': { title: '最高连续过关', unit: '关' },
} as const

export type CardBoardId = keyof typeof cardBoards
export type CardRank = { name: string; value: number; playerNumber?: number }
export type CardRankings = Partial<Record<CardBoardId, CardRank[] | null>>
export function hasCardBoard(id: string): id is CardBoardId {
  return Object.hasOwn(cardBoards, id)
}
