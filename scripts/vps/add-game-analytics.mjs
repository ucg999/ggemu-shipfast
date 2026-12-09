import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import config from '../../siteconfig.js'

// Standalone games bypass the React root and are served directly by nginx.
const id = (process.env.GOOGLE_ANALYTICS_ID || config.GOOGLE_ANALYTICS_ID).trim()
if (id) {
  if (!/^G-[A-Z0-9]+$/.test(id)) throw Error('Invalid GA4 measurement ID')
  const tag = `<script async src="/shared/google-analytics.js" data-measurement-id="${id}"></script>`
  for (const entry of await readdir('public', {recursive:true, withFileTypes:true})) {
    if (!entry.isFile() || !['index.html', 'wlcc.html'].includes(entry.name) || entry.parentPath.includes('mame-test')) continue
    const path = join('dist/client', relative('public', entry.parentPath), entry.name)
    const html = await readFile(path, 'latin1')
    if (html.includes('/shared/google-analytics.js')) continue
    const opening = /<head\b[^>]*>/i.exec(html) || /<!doctype\s+html[^>]*>/i.exec(html)
    const offset = opening ? opening.index + opening[0].length : 0
    await writeFile(path, html.slice(0, offset) + tag + html.slice(offset), 'latin1')
  }
}
