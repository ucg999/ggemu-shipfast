import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {COIN_ENTERTAINMENT_GAMES} from './coin-entertainment-games.ts'
import {isMemberGameRoute} from './member-level.ts'
import {getWantedGameSurface,isWantedPlayableRoute} from './wanted-activity.ts'
import {readEmbeddedGameplay} from './embedded-gameplay.ts'
import {getCoinPlaytimeGameId} from '../../public/shared/coin-game-playtime.js'
const read=(p:string)=>fs.readFileSync(new URL('../../public/'+p,import.meta.url),'utf8')
const standalone=(p:string)=>read(p).replace(/^import .*;\r?\n/gm,'').replace(/^const .*await import.*;\r?\n/gm,'')
test('every coin-library entry has independent and member time coverage, never wanted time',()=>{
 for(const game of COIN_ENTERTAINMENT_GAMES){
  if('route' in game){assert.equal(isMemberGameRoute('/zh-CN/'+game.route),true,game.id);assert.equal(getWantedGameSurface('/zh-CN/'+game.route,''),null,game.id);continue}
  const entry=game.id==='coin-xfkddz'?'arcade-xfkddz/playtime.js':game.id==='coin-kof97boss'?'kof97-boss/assets/playtime.js':game.id==='coin-fruit'?'arcade-msaiche/account-clock.js':'shared/wanted-static-game.js'
  const html=game.path.startsWith('/api/')?fs.readFileSync(new URL('../../private/'+game.path.slice(5),import.meta.url),'utf8'):read(game.path.slice(1))
  assert.equal(getCoinPlaytimeGameId(game.path),game.id)
  const inline=html.match(/<script type="module">import \{startMemberGameplayClock\} from ['"]\/shared\/member-static-playtime\.js\?v=[^'"]+['"];([^<]+)<\/script>/)
  if(inline){
   let active=false
   const hooks:{playing:()=>boolean;owner:()=>string}[]=[]
   const ctx={window:{iqPlaying:()=>active,ShuihuWallet:{playing:()=>active},UcgMemberAccess:{member:{id:'vip'}}},running:false,freeze:false,over:false,
    startMemberGameplayClock:(playing:()=>boolean,owner:()=>string)=>hooks.push({playing,owner})}
   vm.runInNewContext(inline[1],ctx)
   assert.equal(hooks.length,1,game.id)
   assert.equal(hooks[0].owner(),'vip',game.id)
   assert.equal(hooks[0].playing(),false,game.id)
   active=ctx.running=true
   assert.equal(hooks[0].playing(),true,game.id)
   continue
  }
  assert.ok(html.includes(entry.split('/').at(-1)+'?v='),game.id)
  const clocks:Function[]=[],member:Function[]=[]
  vm.runInNewContext(standalone(entry),{location:{pathname:game.path},window:{addEventListener(){}},getCoinPlaytimeGameId,startWantedGameplayClock:(p:Function)=>clocks.push(p),startMemberGameplayClock:(p:Function,_owner:Function,onIdentity:Function)=>{member.push(p);onIdentity?.('member-a')}})
  assert.equal(clocks.length,0,game.id);assert.equal(member.length,1,game.id)
 }
})
test('the shared adapter preserves member and wanted clocks for non-coin multiplayer paths',()=>{
 const paths=['raiden-online/index.html',...['fireshrk','karatblz','dino','dinodw','ffight','captcomm','wof','knights'].map(id=>'arcade-online/'+id+'/index.html')]
 const script=standalone('shared/wanted-static-game.js')
 for(const path of paths){
  let member=0,wanted=0;const window:any={__arcadeGame:{loaded:true,paused:false,getLeaderboardSnapshot:()=>({playing:true})}}
  const callbacks:Function[]=[]
  vm.runInNewContext(script,{location:{pathname:'/'+path},window,getCoinPlaytimeGameId,startWantedGameplayClock:(fn:Function)=>{wanted++;callbacks.push(fn)},startMemberGameplayClock:(_fn:Function,_owner:Function,onIdentity:Function)=>{member++;onIdentity?.('member-a')}})
  assert.equal(member,1,path);assert.equal(wanted,1,path);assert.equal(callbacks[0](),true)
  window.__arcadeGame.getLeaderboardSnapshot=()=>({playing:false});assert.equal(callbacks[0](),false)
 }
})
test('FC, GB, GBA, regular games and local ROM play are covered while collection pages are not gameplay',()=>{
 for(const path of ['/fc','/gb','/gba','/zh-CN/games/contra/play','/zh-CN/play-my-rom'])assert.equal(isMemberGameRoute(path),true,path)
 for(const path of ['/fc','/gb','/zh-CN/games/contra/play','/zh-CN/play-my-rom'])assert.equal(isWantedPlayableRoute(path),true,path)
 assert.equal(getWantedGameSurface('/gba','?cartridge=ace-attorney-cn'),'gba')
 for(const path of ['/zh-CN/mahjong','/zh-CN/multiplayer','/zh-CN/platform/fc-cartridges','/zh-CN']){assert.equal(isMemberGameRoute(path),false,path);assert.equal(getWantedGameSurface(path,''),null,path)}
 for(const route of ['lucky-grand-slam','poke-trainers'])assert.equal(getWantedGameSurface('/zh-CN/'+route,''),'coin-game')
})
test('embedded clocks prefer actual gameplay over emulator-ready signals, preserving pause and welcome gates',()=>{
 assert.equal(readEmbeddedGameplay({contentWindow:{GGEMU_GAME_RUNNING:()=>true,GGEMU_WANTED_GAME_RUNNING:()=>false}}),false)
 assert.equal(readEmbeddedGameplay({contentWindow:{GGEMU_GAME_RUNNING:()=>true,GGEMU_WANTED_GAME_RUNNING:()=>true}}),true)
 assert.equal(readEmbeddedGameplay({contentWindow:{GGEMU_GAME_RUNNING:()=>false}}),false)
 assert.equal(readEmbeddedGameplay({get contentWindow(){throw Error('cross origin')}}),null)
})
