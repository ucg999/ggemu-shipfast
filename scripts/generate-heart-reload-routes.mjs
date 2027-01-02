import fs from 'node:fs'
import { exclusiveArcadeRoutes } from '../src/lib/exclusive-games.ts'
import { arcadeLibrary } from '../src/lib/arcade-library.ts'
import { mdMinitoolGames } from '../src/lib/md-minitool-games.ts'
import { COIN_ENTERTAINMENT_GAMES } from '../src/lib/coin-entertainment-games.ts'
const routes = {}
for (const g of [...arcadeLibrary,...mdMinitoolGames,...COIN_ENTERTAINMENT_GAMES]) {
  const href=g.href || g.path || '/'+g.route
  routes[href]=[g.id==='coin-xydn'?'psp':'arcade',g.id]
  if (href.endsWith('.html')) {
    const cabinet=['coin-dcity','coin-ylwq'].includes(g.id)
    const file=cabinet ? 'private/'+g.id.slice(5)+'/index.html' : 'public'+href
    const html=fs.readFileSync(file,'utf8')
    if (!/<script\b[^>]*\bsrc\s*=\s*["']\/shared\/hourly-data\.js(?:\?[^"']*)?["']/i.test(html)) {
      if (cabinet) throw new Error('Missing heart counter in precompressed private cabinet')
      const script='<script defer src="/shared/hourly-data.js"></script>'
      // Compact game pages can omit both head tags and the body tag.
      const anchor=/<\/head\s*>|<body\b|<script\b|<\/html\s*>/i
      const updated=html.replace(anchor, match => script + match)
      if (updated===html) throw new Error('Cannot install heart counter in '+file)
      fs.writeFileSync(file,updated)
    }
  }
}
// Both the catalog ID and the slug open the same VIP game.
for (const { id, slug } of exclusiveArcadeRoutes) {
  for (const key of [id, slug]) {
    routes['/games/' + key] = routes['/games/' + key + '/play'] = ['psp', slug]
  }
}
const file='public/shared/hourly-data.js', source=fs.readFileSync(file,'utf8')
const marker=/const reloadRoutes = .*?; \/\/ generated routes/
if (!marker.test(source)) throw new Error('Missing heart route marker in '+file)
fs.writeFileSync(file,source.replace(marker, 'const reloadRoutes = '+JSON.stringify(routes)+'; // generated routes'))
