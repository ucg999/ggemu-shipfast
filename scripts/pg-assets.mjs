import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Blob URLs live for the lifetime of the game page, including iframe restarts.
function installPgAssets(files) {
  const urls = new Map()
  window.pgStaticUrl = path => {
    if (typeof files[path] !== 'string') return
    if (!urls.has(path)) {
      const blob = new Blob([files[path]], { type: 'application/json' })
      urls.set(path, URL.createObjectURL(blob))
    }
    return urls.get(path)
  }
}

// Build one browser-cacheable file per game. Only include fingerprinted static
// JSON, never API replays, wallet state or unversioned configuration.
export function preparePgAssets(root) {
  for (const game of ['65', '74', '104', '114', '115', '135']) {
    const dir = join(root, game)
    const files = {}
    for (const name of readdirSync(dir, { recursive: true }).sort()) {
      const path = name.replaceAll('\\', '/')
      if (!/^(?:(?:assets|shared)\/.*\/)?[\w-]+\.[a-f0-9]{5,}\.json$/i.test(path)) continue
      files['/' + game + '/' + path] = readFileSync(join(dir, name), 'utf8')
    }
    const target = join(dir, 'startup-v1.js')
    const source = '(' + installPgAssets.toString() + ')(' + JSON.stringify(files) + ');\n'
    if (!existsSync(target) || readFileSync(target, 'utf8') !== source) writeFileSync(target, source)
  }
}
