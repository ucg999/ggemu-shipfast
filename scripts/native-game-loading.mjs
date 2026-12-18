import fs from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

// Limit development caching to native game resources, leaving APIs and wallets alone.
export function nativeGameLoadingPlugin() {
  return {
    name: 'native-game-loading',
    configureServer(server) {
      const root = path.resolve(server.config.publicDir)
      const cache = new Map()
      server.middlewares.use(async (req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method)) return next()
        let pathname
        try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname) } catch { return next() }
        // Private server imports must never be downloadable through Vite's source/FS URLs.
        const normalized = pathname.replaceAll('\\', '/')
        if (/(?:^|\/)src\/lib\/private\/(?:xydn|cjbq)(?:\.encrypted)?\.base64(?:$|\/)/i.test(normalized) || /^\/arcade-(?:xydn|cjbq)\/.*\.(zip|base64)$/i.test(normalized)) {
          res.statusCode = 404
          res.setHeader('Cache-Control', 'no-store')
          return res.end('Not found')
        }
        if(['/arcade-tswxp/tswxp.zip','/arcade-dahuaxy/dahuaxy.zip'].includes(pathname)){res.statusCode=404;return res.end('Not found')}
        if (!/^\/(65|74|135|114|104|115)\/.+\.(js|json|css|png|jpg|jpeg|webp|mp3|ogg|woff2?|bin)$/.test(pathname)) return next()
        const file = path.resolve(root, '.' + pathname)
        if (!file.startsWith(root + path.sep)) return next()
        try {
          const stat = await fs.stat(file)
          if (!stat.isFile()) return next()
          let item = cache.get(file)
          if (!item || item.stamp !== stat.mtimeMs || item.size !== stat.size) {
            const body = await fs.readFile(file)
            item = { stamp: stat.mtimeMs, size: stat.size, body, gzip: /\.(js|json|css)$/.test(file) ? gzipSync(body) : null, etag: '"' + stat.size.toString(16) + '-' + Math.trunc(stat.mtimeMs).toString(16) + '"' }
            if (cache.size >= 128) cache.delete(cache.keys().next().value)
            cache.set(file, item)
          }
          const types = { '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff': 'font/woff', '.woff2': 'font/woff2' }
          res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream')
          const versioned = pathname.endsWith("/startup-v1.js") || /\.[a-f0-9]{5,}\./i.test(pathname)
          res.setHeader('Cache-Control', versioned ? 'public, max-age=86400' : 'no-cache')
          res.setHeader('ETag', item.etag)
          res.setHeader('Vary', 'Accept-Encoding')
          if (req.headers['if-none-match'] === item.etag) { res.statusCode = 304; return res.end() }
          const gzip = item.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] || '')
          const body = gzip ? item.gzip : item.body
          if (gzip) res.setHeader('Content-Encoding', 'gzip')
          res.setHeader('Content-Length', body.length)
          res.end(req.method === 'HEAD' ? undefined : body)
        } catch { next() }
      })
    },
  }
}
