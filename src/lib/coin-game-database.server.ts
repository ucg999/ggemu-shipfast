import { AsyncLocalStorage } from 'node:async_hooks'

type DatabaseScope = 'member' | 'coin-game'
const databaseScope = new AsyncLocalStorage<DatabaseScope>()
const directArcadeWalletGames = new Set(['cjddzsp', 'dahuaxy', 'wildbandito', 'mahjongways', 'emojiriches'])

export async function runWithMemberDatabase<T>(request: Request, next: () => T | Promise<T>): Promise<T> {
  const url = new URL(request.url)
  if (url.pathname === '/api/member') return databaseScope.run('member', next)
  if (url.pathname === '/api/local-coin-settlement' && request.method === 'POST') {
    const body = await request.clone().json().catch(() => null) as { game?: string } | null
    if (directArcadeWalletGames.has(body?.game ?? '') || body?.game === 'msaiche') return databaseScope.run('coin-game', next)
  }
  const isWalletMethod = request.method === 'GET' || request.method === 'POST'
  if (['/api/msaiche', '/api/jzcf'].includes(url.pathname) && isWalletMethod) return databaseScope.run('coin-game', next)
  if (url.pathname !== '/api/raiden' || !directArcadeWalletGames.has(url.searchParams.get('game') ?? '')) return next()
  if (request.method === 'GET' && url.searchParams.get('account') === '1' && url.searchParams.get('visits') !== '1') {
    return databaseScope.run('coin-game', next)
  }
  if (request.method === 'POST') {
    const body = await request.clone().json().catch(() => null) as { action?: string } | null
    if (body?.action === 'deposit' || body?.action === 'cashout') return databaseScope.run('coin-game', next)
  }
  return next()
}

export function directMemberDatabaseUrl(config: {
  MEMBER_SUPABASE_DIRECT?: string
  COIN_GAMES_SUPABASE_DIRECT?: string
  SUPABASE_DATABASE_URL?: string
}) {
  const scope = databaseScope.getStore()
  if ((scope === 'member' && config.MEMBER_SUPABASE_DIRECT === '1')
    || (scope === 'coin-game' && config.COIN_GAMES_SUPABASE_DIRECT === '1')) {
    return config.SUPABASE_DATABASE_URL
  }
}
