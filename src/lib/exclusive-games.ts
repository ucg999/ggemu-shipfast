const exclusiveGames = [
  ['wiggie waggie', '6aa523cd44df121bb82414d1', 'wiggie-waggie-arcade-1994', '美女弹珠打砖块', '美女彈珠打磚塊'],
  ['wow new fantasia', '6a8fd99f407b36a9717cbf69', 'wow-new-fantasia-arcade-2002', '美女天蚕变', '美女天蠶變'],
  ['excelsior', '6a8fd92d407b36a9717cbf4c', 'excelsior-arcade-1995', '美女打钻', '美女打鑽', '美女打砖', '美女打磚'],
] as const

export const exclusiveArcadeRoutes = exclusiveGames.map(([, id, slug]) => ({ id, slug }))
export const exclusiveQueries = exclusiveGames.map(([query]) => query)
// A local disc has no upstream catalog entry. Never search the external API for it.
export const yakyukenId = 'yakyuken-special-ps1'
export const yakyukenPath = '/api/yakyuken/'
export const yakyukenGame = {
  _id: yakyukenId, url_slug: yakyukenId, name: '野球拳 SPECIAL', original_name: 'Yakyuken Special',
  platform: 'PlayStation 1', keywords: '野球拳,石头剪刀布,猜拳,PS1,PSX,じゃんけん',
  game_cover: yakyukenPath + 'cover.png',
}
const identifiers = new Set<string>([...exclusiveGames.flat(), yakyukenId,
  yakyukenGame.name.toLowerCase(), yakyukenGame.original_name.toLowerCase(), '野球拳'])
type GameIdentity = { id?: string; _id?: string; url_slug?: string; name?: string; original_name?: string }

function matches(value?: string) {
  if (!value) return false
  try {
    return identifiers.has(decodeURIComponent(value).normalize('NFKC').trim().toLowerCase())
  } catch {
    return false
  }
}

export function isExclusiveGame(game?: string | GameIdentity) {
  return typeof game === 'string' ? matches(game)
    : matches(game?.id) || matches(game?._id) || matches(game?.url_slug) || matches(game?.name) || matches(game?.original_name)
}

export function isExclusivePath(path: string) {
  if (path.startsWith(yakyukenPath)) return true
  const parts = path.split('/').filter(Boolean)
  return (parts[1] === 'platform' && parts[2] === 'coin') || (parts[1] === 'games' && matches(parts[2]))
}

export const exclusiveHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  Vary: 'Cookie',
}
