import { createFileRoute } from '@tanstack/react-router'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { Readable } from 'node:stream'
import { extname } from 'node:path'
import { hasExclusiveAccess } from '#/lib/exclusive-games.server'
import { exclusiveHeaders, yakyukenPath } from '#/lib/exclusive-games'
import manifest from '../../scripts/vps/yakyuken.sha256?raw'

const assets = new Set(manifest.trim().split(/\r?\n/).map(line => line.slice(66)))
const root = '/srv/ggemu-production/private/yakyuken-1437/'
const mime: Record<string,string> = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json', '.png':'image/png',
}
async function serve({request}: {request:Request}) {
  const name = new URL(request.url).pathname.slice(yakyukenPath.length)
  if (!assets.has(name)) return new Response(null,{status:404,headers:exclusiveHeaders})
  if (!(await hasExclusiveAccess(request))) return new Response(null,{status:403,headers:exclusiveHeaders})
  const path = root + name
  const stat = statSync(path,{throwIfNoEntry:false})
  if (!stat?.isFile()) return new Response(null,{status:503,headers:exclusiveHeaders})
  const headers = new Headers({...exclusiveHeaders,'Content-Type':mime[extname(name)] ?? 'application/octet-stream',
    'Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'})
  if (name === 'index.html') {
    const html = readFileSync(path,'utf8').replace(' · 本地试玩','')
    return new Response(request.method === 'HEAD' ? null : html,{headers})
  }
  headers.set('Content-Length',String(stat.size))
  const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(path)) as ReadableStream<Uint8Array>
  return new Response(body,{headers})
}

export const Route = createFileRoute('/api/yakyuken/$')({server:{handlers:{GET:serve, HEAD:serve}}})
