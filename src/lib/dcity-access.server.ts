// Website only. The separate local preview never loads this middleware.
// Keep the game files and room handlers behind /api/dcity, outside public/.
export function isDcityRequest(path: string) {
  return /^\/(?:api\/(?:dcity|ylwq)|arcade-dcity|(?:zh-CN|zh-TW|en|ja)\/(?:dcity|games\/coin-dcity))(?:\/|$)/i.test(path)
}

type ReadIdentity = (request: Request) => Promise<{ id: string } | null>

export async function checkDcityAccount(request: Request, readIdentity: ReadIdentity) {
  const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' }
  try {
    const account = await readIdentity(request)
    if (account?.id) return null
    return Response.json({ error: new URL(request.url).pathname.startsWith('/api/ylwq/')?'请登录账号后再玩鱼乐无穷99炮。':'请登录账号后再玩疯狂魔鬼城。', code: 'LOGIN_REQUIRED' }, { status: 401, headers })
  } catch {
    return Response.json({ error: '暂时无法验证账号，请稍后再试。' }, { status: 503, headers })
  }
}
