const HOUR = 3_600_000
const paths = new Set(['/api/member', '/api/raiden', '/api/msaiche', '/api/jzcf', '/api/wanted', '/api/coin-rankings', '/api/coin-jackpot', '/api/psp-likes', '/api/fc-cartridges', '/api/gb-cartridges', '/api/library-collections', '/api/game-wishes', '/api/game-comments', '/api/coin-challenge-community', '/api/home-share-reward'])
type Snapshot = { body: string; status: number; headers: [string, string][]; expires: number; refreshed: number; manual: boolean }
type Edge = Pick<Cache, 'match' | 'put'>
const memory = new Map<string, Snapshot>()
const pending = new Map<string, Promise<Snapshot | null>>()
const versions = new Map<string, string>()
const revisions = new Map<string, number>()
const namespace = 'https://ucg999.com/__hourly-api-cache/'

export function hourlyRead(request: Request) {
  const url = new URL(request.url)
  // A download grant must reflect logout and VIP revocation immediately.
  if (url.pathname === '/api/member' && url.searchParams.get('action') === 'ggemu-download') return false
  return request.method === 'GET' && (paths.has(url.pathname)
    || (url.pathname === '/api/poke-arena' && url.searchParams.get('rankings') === '1')
    || (url.pathname === '/api/poker-king' && ['rankings', 'rewardsOnly'].some(key => url.searchParams.get(key) === '1')))
}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}
function edgeCache(): Edge | undefined { return (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default }
async function version(actor: string, edge?: Edge) {
  try { const hit = await edge?.match(namespace + 'version/' + actor); if (hit) return await hit.text() } catch { /* Memory remains available during an edge outage. */ }
  return versions.get(actor) ?? '0'
}
async function read(key: string, edge?: Edge): Promise<Snapshot | undefined> {
  const hit = memory.get(key)
  if (hit && hit.expires > Date.now()) return hit
  memory.delete(key)
  try {
    const response = await edge?.match(namespace + key)
    if (response) { const value = await response.json() as Snapshot; if (value.expires > Date.now()) return value }
  } catch { /* Cache failures must not prevent the original request. */ }
}
function remember(key: string, value: Snapshot) {
  memory.delete(key)
  if (memory.size >= 128) memory.delete(memory.keys().next().value!)
  memory.set(key, value)
}
function response(value: Snapshot) {
  const headers = new Headers(value.headers)
  for (const name of ['Content-Length', 'Content-Encoding', 'Transfer-Encoding', 'ETag']) headers.delete(name)
  headers.set('Cache-Control', 'private, no-store')
  headers.set('X-Data-Updated-At', String(value.refreshed))
  const data = JSON.parse(value.body)
  if (typeof data?.serverNow === 'number') data.serverNow = Date.now()
  return new Response(JSON.stringify(data), { status: value.status, headers })
}

export async function hourlyApiResponse(request: Request, load: () => Promise<Response>): Promise<Response> {
  const url = new URL(request.url)
  const relevant = paths.has(url.pathname) || url.pathname === '/api/poker-king' || url.pathname === '/api/poke-arena' || url.pathname === '/api/local-coin-settlement'
  if (!relevant) return load()
  // Tokens never appear in cache URLs. Private responses stay isolated by session.
  const session = request.headers.get('cookie')?.match(/(?:^|;\s*)(?:__Host-ucg999_member|ucg999_member)=([^;]*)/)?.[1] ?? ''
  const actor = await digest(url.origin + ':' + session + ':' + (request.headers.get('authorization') ?? ''))
  const edge = edgeCache()
  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    const body = await request.clone().json().catch(() => null) as { action?: string } | null
    const result = await load()
    if (result.ok && url.pathname !== '/api/psp-likes' && !['visit', 'heart', 'time', 'game-playtime', 'presence', 'activity'].includes(body?.action ?? '')) {
      const next = crypto.randomUUID()
      versions.set(actor, next)
      if (versions.size > 256) versions.delete(versions.keys().next().value!)
      try { await edge?.put(namespace + 'version/' + actor, new Response(next, { headers: { 'Cache-Control': 'public, max-age=3600' } })) } catch { /* The successful transaction remains authoritative. */ }
    }
    return result
  }
  if (!hourlyRead(request)) return load()
  const generation = await version(actor, edge)
  const force = url.searchParams.get('refresh') === '1' || request.headers.get('X-Data-Refresh') === '1'
  url.searchParams.delete('refresh')
  url.searchParams.sort()
  const key = await digest(actor + ':' + generation + ':' + url.toString())
  const cached = await read(key, edge)
  // Coalesce repeated manual clicks while still allowing a deliberate update.
  if (cached && (!force || (cached.manual && Date.now() - cached.refreshed < 5000))) return response(cached)
  const pendingKey = key + (force ? ':manual' : '')
  const existing = pending.get(pendingKey)
  if (existing) { const value = await existing; if (value) return response(value); return load() }
  let fresh: Response | undefined
  if (force) revisions.set(key, (revisions.get(key) ?? 0) + 1)
  const revision = revisions.get(key) ?? 0
  if (revisions.size > 256) revisions.delete(revisions.keys().next().value!)
  const task = (async () => {
    fresh = await load()
    if (!fresh.ok || fresh.headers.has('Set-Cookie') || !fresh.headers.get('Content-Type')?.includes('application/json')) return null
    const body = await fresh.clone().text()
    if (body.length > 1_048_576) return null
    const deadline = url.pathname === '/api/member' ? JSON.parse(body)?.member?.vipUntilMs : undefined
    const expires = Number.isFinite(deadline) ? Math.min(Date.now() + HOUR, deadline) : Date.now() + HOUR
    const value: Snapshot = { body, status: fresh.status, headers: [...fresh.headers], expires, refreshed: Date.now(), manual: force }
    if (generation === await version(actor, edge) && revision === (revisions.get(key) ?? 0)) {
      remember(key, value)
      try { await edge?.put(namespace + key, Response.json(value, { headers: { 'Cache-Control': 'public, max-age=3600' } })) } catch { /* Fall back to the bounded in-process cache. */ }
    }
    return value
  })().finally(() => pending.delete(pendingKey))
  pending.set(pendingKey, task)
  const value = await task
  return value ? response(value) : fresh!
}
