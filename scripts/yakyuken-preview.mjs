import { createReadStream, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const prefix = '/api/yakyuken/'
const names = [
  'index.html', 'cover.png', 'data/init.js', 'data/boot.gz', 'data/fast.js', 'data/loader.js',
  'data/seven-pad.js', 'data/seven-pad.css', 'data/slot.js', 'data/window.css',
  'data/version.json', 'data/emulator.min.js', 'data/emulator.min.css',
  'data/cores/pcsx_rearmed-wasm.data', 'data/cores/reports/pcsx_rearmed.json',
  'data/compression/extract7z.js', 'data/compression/extractzip.js', 'data/localization/zh-CN.json',
]
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
}

// Only mount this machine's verified copy. Neither the disc nor the boot snapshot goes in public/.
export function yakyukenPreviewPlugin() {
  const root = process.env.YAKYUKEN_DIR || resolve('../local-games/yakyuken-special')
  const rom = process.env.YAKYUKEN_PBP || 'E:/RetroBat/roms/psx/SCUSYQQ/EBOOT.PBP'
  const files = new Map(names.map(name => [name, join(root, name)]))
  files.set('EBOOT.PBP', rom)
  if (![...files.values()].every(file => statSync(file, { throwIfNoEntry: false })?.isFile())
    || statSync(rom).size !== 330467660) return false

  return {
    name: 'local-yakyuken-preview',
    apply: 'serve',
    config: () => ({ define: { 'import.meta.env.LOCAL_YAKYUKEN': 'true' } }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] || ''
        if (!path.startsWith(prefix)) return next()
        const local = ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
        if (!local || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '')
          || ['forwarded', 'x-forwarded-for', 'x-forwarded-host'].some(name => name in req.headers)) return res.writeHead(403).end()
        if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
        const file = files.get(path.slice(prefix.length) || 'index.html')
        if (!file) return res.writeHead(404).end()
        const stat = statSync(file, { throwIfNoEntry: false })
        if (!stat?.isFile()) return res.writeHead(404).end()
        // The local Emscripten 7z decoder uses cwrap. Only this isolated preview needs dynamic JS.
        res.writeHead(200, {
          'Content-Type': contentTypes[extname(file)] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex, nofollow',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Content-Security-Policy': "default-src 'self'; connect-src 'self' blob:; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'",
        })
        if (req.method === 'HEAD') return res.end()
        const stream = createReadStream(file)
        res.on('close', () => stream.destroy())
        stream.on('error', () => res.destroy())
        stream.pipe(res)
      })
    },
  }
}
