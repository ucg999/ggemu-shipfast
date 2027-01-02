type Limiter = { limit: (input: { key: string }) => Promise<{ success: boolean }> }
export type CostGuardBindings = {
  API_IP_LIMIT?: Limiter
  API_READ_LIMIT?: Limiter
  API_WRITE_LIMIT?: Limiter
  AUTH_BURST_LIMIT?: Limiter
}

function reject(status: number, error: string, retryAfter?: number) {
  return Response.json({ error }, { status, headers: {
    'Cache-Control': 'private, no-store',
    ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}),
  } })
}

async function exceedsBodyLimit(request: Request, maximum: number) {
  const length = request.headers.get('content-length')
  if (length !== null) return !/^\d+$/.test(length) || Number(length) > maximum
  if (!request.body) return false
  const reader = request.clone().body!.getReader()
  let bytes = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) return false
      bytes += chunk.value.byteLength
      if (bytes > maximum) return true
    }
  } finally { void reader.cancel().catch(() => {}) }
}

export async function guardRequestCost(request: Request, bindings: CostGuardBindings): Promise<Response | null> {
  const url = new URL(request.url)
  const path = url.pathname
  if (/^\/(?:\.env(?:[./]|$)|\.git(?:\/|$)|wp-admin(?:\/|$)|wp-includes(?:\/|$)|wp-content(?:\/|$)|phpmyadmin(?:\/|$))|\.php(?:\/|$)/i.test(path)) {
    return reject(404, '页面不存在')
  }
  if (path.startsWith('/__ranking-cache/') || path.startsWith('/__hourly-api-cache/')) return reject(404, '页面不存在')
  if (!path.startsWith('/api/')) return null
  if (url.href.length > 8192) return reject(414, '请求地址过长')
  const ip = request.headers.get('cf-connecting-ip')
  const limited = () => reject(429, '操作过于频繁，请稍后再试', 60)
  if (ip && bindings.API_IP_LIMIT && !(await bindings.API_IP_LIMIT.limit({ key: ip })).success) return limited()
  if (path === '/api/wanted' && ['GET', 'HEAD'].includes(request.method) && ip && bindings.API_READ_LIMIT) {
    if (!(await bindings.API_READ_LIMIT.limit({ key: 'wanted-ip:' + ip })).success) return limited()
  }
  // Image proxy requests share the generous IP ceiling, but not the much
  // smaller per-session API-read allowance used for player databases.
  if (path === '/api/image') return null
  // One cabinet has over 180 content-addressed chunks. Keep the IP guard
  // and the authenticated asset handler, separate from database read quotas.
  if (['GET','HEAD'].includes(request.method) && /^\/api\/dcity\/data\/r2\/[a-f0-9]{24}\.bin$/.test(path)) return null
  if (path === '/api/member' && request.method === 'POST' && ip && bindings.AUTH_BURST_LIMIT) {
    if (!(await bindings.AUTH_BURST_LIMIT.limit({ key: ip })).success) return limited()
  }
  const session = request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-ucg999_member=([^;]{1,256})(?:;|$)/)?.[1]
  if (session) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session))
    const actor = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    const limiter = ['GET', 'HEAD'].includes(request.method) ? bindings.API_READ_LIMIT : bindings.API_WRITE_LIMIT
    if (limiter && !(await limiter.limit({ key: actor })).success) return limited()
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const maximum = ['/api/fc-save', '/api/poke-arena', '/api/ai-companion-transcribe'].includes(path) ? 1_048_576 : path === '/api/mu/vip' ? 220_000 : path === '/api/mu/save' ? 105_000 : 65_536
    if (await exceedsBodyLimit(request, maximum)) return reject(413, '提交内容过大')
  }
  return null
}
