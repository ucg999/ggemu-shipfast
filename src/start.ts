import { checkVipDeadlines } from '#/lib/member-vip-term.server'
import { memberDb } from '#/lib/member-auth.server'
import { exclusiveHeaders, isExclusivePath } from '#/lib/exclusive-games'
import { runWithMemberDatabase } from '#/lib/coin-game-database.server'
import { createMiddleware, createStart } from '@tanstack/react-start'
import { setResponseHeaders } from '@tanstack/react-start/server'
import { env } from 'cloudflare:workers'
import { recordVisitorActivity } from '#/lib/visitor-activity.server'
import { guardRequestCost } from '#/lib/request-cost-guard.server'
import { hourlyApiResponse } from '#/lib/hourly-api-cache.server'

const securityHeaders = {
  'Content-Security-Policy': [
    "default-src 'self' https: data: blob:",
    "base-uri 'self'",
    "connect-src 'self' https: wss:",
    "font-src 'self' https: data:",
    "form-action 'self' https:",
    "frame-ancestors 'self'",
    "frame-src 'self' https:",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: data: blob:",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline' https:",
    "style-src 'self' 'unsafe-inline' https:",
    "worker-src 'self' blob:",
  ].join('; '),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
} as const

type EdgeCacheStorage = CacheStorage & { default?: Cache }

function isCacheableGamePage(request: Request) {
  if (request.method !== 'GET' || !request.headers.get('accept')?.includes('text/html')) return false
  const pathname = new URL(request.url).pathname
  return /^\/(?:zh-CN|en)\/games\/[^/]+(?:\/play)?\/?$/.test(pathname)
}

const responsePolicy = createMiddleware().server(async ({ next, request }) => {
  const url = new URL(request.url)
  // Send bare-domain visits straight to the canonical homepage before starting the router.
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    ['ucg999.com', 'www.ucg999.com'].includes(url.hostname) &&
    url.pathname === '/' && !url.search
  ) {
    return new Response(null, {
      status: 301,
      headers: {
        ...securityHeaders,
        Location: 'https://ucg999.com/zh-CN',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  }
  if (['ucg999.com', 'www.ucg999.com'].includes(url.hostname) && (url.protocol !== 'https:' || url.hostname !== 'ucg999.com')) {
    url.protocol = 'https:'
    url.hostname = 'ucg999.com'
    return new Response(null, { status: 308, headers: { Location: url.toString(), ...securityHeaders } })
  }
  const blocked = await guardRequestCost(request, env)
  if (blocked) return blocked
  await recordVisitorActivity(env.LEADERBOARD_DB, request)
  const acceptsHtml = request.headers.get('accept')?.includes('text/html') ?? false
  const exclusivePage = isExclusivePath(url.pathname)
  if (process.env.VPS_ENV === 'production' && process.env.VPS_READ_ONLY !== '1'
    && (url.pathname === '/api/member' || (request.headers.get('cookie')?.includes('__Host-ucg999_member=')
      && (exclusivePage || url.pathname.startsWith('/api/') || url.pathname.startsWith('/_serverFn/'))))) {
    await checkVipDeadlines(memberDb())
  }
  const cacheableGamePage = !exclusivePage && isCacheableGamePage(request)
  const edgeCache = (globalThis.caches as EdgeCacheStorage | undefined)?.default
  if (cacheableGamePage && edgeCache) {
    try {
      const cached = await edgeCache.match(request)
      if (cached) return cached
    } catch {
      // A cache outage must never prevent the game page from rendering.
    }
  }
  const cacheControl = request.method === 'GET' && acceptsHtml
    ? cacheableGamePage
      ? 'public, max-age=60, s-maxage=1800, stale-while-revalidate=86400'
      : 'public, max-age=0, s-maxage=300, stale-while-revalidate=600'
    : undefined

  setResponseHeaders(new Headers({
    ...securityHeaders,
    ...(/^\/(?:zh-CN|zh-TW|en|ja)\/multiplayer\/?$/.test(url.pathname) ? {
      'Content-Security-Policy': securityHeaders['Content-Security-Policy'].replace("connect-src 'self' https: wss:", "connect-src 'self' https: wss: http://localhost:* http://127.0.0.1:*"),
    } : {}),
    ...(cacheControl ? { 'Cache-Control': cacheControl } : {}),
    ...(exclusivePage ? exclusiveHeaders : {}),
    ...(url.pathname.startsWith('/api/yakyuken/') ? {
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' blob:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    } : {}),
    ...(url.pathname.startsWith('/api/mu/') ? {
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': securityHeaders['Content-Security-Policy'].replace("script-src 'self' 'unsafe-inline' https:", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'"),
    } : {}),
  }))

  const response = await runWithMemberDatabase(request, async () => {
    let result: Awaited<ReturnType<typeof next>> | undefined
    const value = await hourlyApiResponse(request, async () => {
      result = await next()
      return result.response
    })
    return result ? { ...result, response: value } : value
  })
  if (cacheableGamePage && edgeCache && response instanceof Response && response.ok && !response.headers.has('Set-Cookie')
    && !/private|no-store/i.test(response.headers.get('Cache-Control') ?? '')) {
    try {
      await edgeCache.put(request, response.clone())
    } catch {
      // Serve the freshly rendered page even when an edge cache write fails.
    }
  }
  return response
})

export const startInstance = createStart(() => ({
  requestMiddleware: [responsePolicy],
}))
