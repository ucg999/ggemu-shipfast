import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {COIN_ENTERTAINMENT_GAMES} from './coin-entertainment-games.ts'
for(const game of COIN_ENTERTAINMENT_GAMES)test(game.id+' loads the shared emulator settings lock',()=>{
 if('path' in game)assert.match(fs.readFileSync(game.path.startsWith('/api/')?'private/'+game.path.slice(5):'public'+game.path,'utf8'),/arcade-interface-lock\.js\?v=settings3/)
 else {
  assert.match(fs.readFileSync('src/components/site-layout.tsx','utf8'),/useCoinInterfaceLock\(location.pathname\)/)
  assert.match(fs.readFileSync('src/lib/use-coin-interface-lock.ts','utf8'),/arcade-interface-lock\.js\?v=settings3/)
 }
})
