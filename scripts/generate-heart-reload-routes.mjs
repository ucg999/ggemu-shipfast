import fs from 'node:fs'
import { arcadeLibrary } from '../src/lib/arcade-library.ts'
import { mdMinitoolGames } from '../src/lib/md-minitool-games.ts'
import { COIN_ENTERTAINMENT_GAMES } from '../src/lib/coin-entertainment-games.ts'
const routes = {}
for (const g of [...arcadeLibrary,...mdMinitoolGames,...COIN_ENTERTAINMENT_GAMES]) {
  const href=g.href || g.path || '/'+g.route
  routes[href]=[g.id==='coin-xydn'?'psp':'arcade',g.id]
  if (href.endsWith('.html')) {
    const file='public'+href
    const html=fs.readFileSync(file,'utf8')
    if (!html.includes('/shared/hourly-data.js')) fs.writeFileSync(file,html.replace(/<\/head>/i,'<script defer src="/shared/hourly-data.js"></script></head>'))
  }
}
const file='public/shared/hourly-data.js', source=fs.readFileSync(file,'utf8')
fs.writeFileSync(file,source.replace(/const reloadRoutes = .*?; \/\/ generated routes/, 'const reloadRoutes = '+JSON.stringify(routes)+'; // generated routes'))
