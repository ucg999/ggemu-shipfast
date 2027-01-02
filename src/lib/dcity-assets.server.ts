import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { checkDcityAccount } from './dcity-access.server.ts'

const contentTypes: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json',
  wasm: 'application/wasm', zip: 'application/zip', webp: 'image/webp', bin: 'application/octet-stream',
}
const allowed = /^(?:index\.html|cover\.webp|(?:game|lobby|touch)\.css|(?:game|guest|load|lobby|touch|warm|seats|team|sound)\.js|engine\/(?:boxedwine\.(?:html|css|js|wasm)|boxedwine-shell\.js|fsfs\.js)|codecs\/(?:brotli_dec_wasm_bg\.wasm|brotli_dec_wasm\.js|fflate\.js)|data\/(?:map\.json|wine-core\.zip|dcity-jit-modules\.zip|r2\/[0-9a-f]{24}\.bin))$/

// The emulator is served only through the authenticated same-origin handler.
// No static route, user-controlled disk path or public wallet mutation endpoint.
export async function serveDcity(request: Request, identify: (r: Request) => Promise<{id: string} | null>, offline = false) {
  const path = new URL(request.url).pathname
  const fish = path.startsWith('/api/ylwq/')
  const prefix = fish ? '/api/ylwq/' : '/api/dcity/'
  let owner = ''
  const denied = await checkDcityAccount(request, async r => {
    const account = await identify(r)
    owner = account?.id || ''
    return account
  })
  const headers = new Headers({
    'Cache-Control': 'private, no-store', Vary: 'Cookie, Accept-Encoding',
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  })
  if (denied) {
    if (denied.status === 401 && request.headers.get('sec-fetch-mode') === 'navigate' && path === prefix+'index.html') {
      headers.set('Location','/zh-CN?login=1')
      return new Response(null, { status: 303, headers })
    }
    return denied
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers })
  if (path === prefix+'session') return Response.json({id: owner, offline}, {headers})
  const file = path.slice(prefix.length)
  const valid=fish&&file.startsWith('data/') ? /^data\/(?:(?:fish(?:-jit-modules)?|wine-core)\.zip|layout\.json|(?:start|runtime|audio|reef|water|fish)\.bin)$/.test(file) : allowed.test(file)
  if (!path.startsWith(prefix) || !(valid || offline && file==='offline.js')) return new Response(null, { status: 404, headers })
  const own=fish&&(file.startsWith('data/')||['index.html','cover.webp','load.js'].includes(file))
  const disk = join(process.cwd(),process.env.VPS_ENV==='production'?'dist/server':'private',own?'ylwq':'dcity',file)
  const ext = file.split('.').at(-1)!
  let source = disk
  try {
    let info = await stat(disk)
    if (!info.isFile()) return new Response(null, {status:404,headers})
    if (/(?:^|,)\s*br\s*(?:,|$)/i.test(request.headers.get('accept-encoding') || '') && ['js','css','html','wasm'].includes(ext)) {
      const packed = await stat(disk+'.br').catch(() => null)
      if (packed?.isFile() && packed.mtimeMs >= info.mtimeMs) {
        source += '.br'
        headers.set('Content-Encoding','br')
        info = packed
      }
    }
    const engine = file === 'engine/boxedwine.html'
    headers.set('Content-Type',contentTypes[ext])
    headers.set('Content-Length',String(info.size))
    headers.set('Content-Security-Policy', [
      "default-src 'self'", "base-uri 'none'", "frame-ancestors 'self'", "object-src 'none'",
      "script-src 'self' 'wasm-unsafe-eval'" + (engine ? " 'unsafe-inline' 'unsafe-eval' blob:" : ''),
      "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "media-src 'self' blob: data:",
      "worker-src 'self' blob:", "connect-src 'self' blob: data:",
    ].join('; '))
    const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(source)) as ReadableStream<Uint8Array>
    return new Response(body, {headers})
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return new Response(null, {status:404,headers})
  }
}
