import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

// New library entries must add an audited integration here before release.
const custom: Record<string,string> = {
 'coin-xfkddz':'public/arcade-xfkddz/wallet.js',
 'coin-iqblocka':'public/arcade-iqblocka/wallet.js',
 'coin-shuihu':'public/arcade-shuihu/wallet.js',
 'coin-kitchen':'public/kitchen/account.js',
 'coin-qiandd':'public/arcade-qiandd/wallet.js',
 'coin-meirenxj':'public/arcade-meirenxj/wallet.js',
 'coin-baowang':'public/arcade-baowang/wallet.js',
 'coin-wildbountyshowdown':'public/wild-bounty-showdown/wallet.js',
 'coin-mahjongways2':'public/mahjong-ways-2/wallet.js',
 'coin-jzcf':'public/arcade-jzcf/wallet.js','coin-fruit':'public/arcade-msaiche/wallet.js',
 'coin-dahuaxy':'public/arcade-dahuaxy/native-wallet.js','coin-kof97boss':'public/kof97-boss/assets/website-wallet.js',
 'coin-supermarketspree':'public/supermarket-spree/wallet.js','coin-wildbandito':'public/wild-bandito/wallet.js',
 'coin-emojiriches':'public/emoji-riches/wallet.js','coin-mahjongways':'public/mahjong-ways/wallet.js',
 'coin-poker-king':'src/lib/use-poker-coins.ts','coin-poke-arena':'src/components/poke-arena.tsx',
 'coin-red-blue-arena':'src/routes/$locale.red-blue-arena.tsx','coin-ghost-hunter':'src/routes/$locale.ghost-hunter.tsx',
}
const native=fs.readFileSync('public/shared/coin-guest-native.js','utf8')
for(const game of COIN_ENTERTAINMENT_GAMES)test(game.id+' has a five-round integration on its real library entry',()=>{
 if(custom[game.id]){assert.match(fs.readFileSync(custom[game.id],'utf8'),/consumeGuestRound|UcgCoinTrial[.?]*(?:consume)|UcgCoinTrial\??\.consume/);return}
 assert.ok('path' in game,'New game requires an audited guest integration')
 if(!('path' in game))return
 const dir=game.path.split('/')[1];assert.ok(native.includes("'"+dir+"'"),'Register a native round adapter for '+dir)
 const html=fs.readFileSync('public'+game.path,'utf8')
 assert.match(html,/member-game-gate\.js|coin-guest-native\.js/)
 if(['coin-cjbq','coin-xydn','coin-cjddzsp'].includes(game.id))assert.match(fs.readFileSync('public/'+dir+'/player.js','utf8'),/UcgCoinTrial\??\.allowInput/)
})
