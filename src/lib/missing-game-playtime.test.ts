import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { getCoinPlaytimeGameId } from '../../public/shared/coin-game-playtime.js'
const source=fs.readFileSync(new URL('../../public/shared/wanted-static-game.js',import.meta.url),'utf8').replace(/^const .*await import.*;\r?\n/gm,'')
function clock(path:string,window:Record<string,any>) {
 let predicate:()=>boolean=()=>false,count=0,wanted=0
 vm.runInNewContext(source,{location:{pathname:path},window,getCoinPlaytimeGameId,
  startWantedGameplayClock(){wanted++},startMemberGameplayClock(fn:()=>boolean,_owner:unknown,identity:(id:string)=>void){count++;predicate=fn;identity('account')}})
 assert.equal(count,1);assert.equal(wanted,0)
 return predicate
}
test('both PG entries register one member clock and follow actual wallet gameplay',()=>{
 for(const path of ['/mahjong-ways-2/index.html','/wild-bounty-showdown/index.html']){
  const window:any={};const playing=clock(path,window)
  assert.equal(playing(),false)
  let active=false;window.mahjongWaysWallet={playing:()=>active}
  assert.equal(playing(),false);active=true;assert.equal(playing(),true)
  active=false;assert.equal(playing(),false)
 }
})
test('V641C excludes bet screen, loading, unpaid, paused, restoring and exit states',()=>{
 let phase=1,paid=true,allowed=true
 const window:any={__arcadeGame:{loaded:true,paused:false},sdmg641Wallet:{canPlay:()=>allowed,rankState:()=>({active:paid})},sdmg641Native:{read:()=>({phase})},MahjongSave:{}}
 const playing=clock('/arcade-sdmg2641c/index.html',window)
 assert.equal(playing(),false)
 for(phase of [2,4,5])assert.equal(playing(),true)
 paid=false;assert.equal(playing(),false);paid=true
 allowed=false;assert.equal(playing(),false);allowed=true
 window.__arcadeGame.paused=true;assert.equal(playing(),false);window.__arcadeGame.paused=false
 window.__arcadeGame.loaded=false;assert.equal(playing(),false);window.__arcadeGame.loaded=true
 window.MahjongSave.restoring=true;assert.equal(playing(),false);window.MahjongSave.restoring=false
 window.sdmg641SessionClosing=true;assert.equal(playing(),false)
})
