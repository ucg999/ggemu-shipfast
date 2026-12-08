import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createActivityThrottle, getWantedGameSurface, WantedActivityClock, weightedPlayMinutes, isWantedPlayableRoute } from './wanted-activity.ts'
import { startCartridgePlaytime, hasActiveCartridge, subscribeCartridgePlaytime } from './cartridge-playtime.ts'

test('standalone FC and GB count as gameplay while browsing their library does not',()=>{
 for(const path of ['/fc','/gb','/fc/','/gb/','/zh-CN/games/test/play'])assert.equal(isWantedPlayableRoute(path),true)
 for(const path of ['/zh-CN/fc','/zh-CN/gb','/zh-CN','/gb-player-help','/fc-guide'])assert.equal(isWantedPlayableRoute(path),false)
})

test('the new clock distinguishes game pages from their libraries', () => {
 for (const page of ['poker-king', 'poke-arena', 'red-blue-arena', 'ghost-hunter', 'coin-challenge']) {
  assert.equal(getWantedGameSurface('/zh-CN/' + page, ''), null)
 }
 assert.equal(getWantedGameSurface('/gba', '?cartridge=gba-rhythm-tengoku-v11-cn'), 'gba')
 for (const page of ['/gba', '/zh-CN/multiplayer', '/zh-CN/mahjong', '/zh-CN', '/fc', '/gb']) {
  assert.equal(getWantedGameSurface(page, ''), null)
 }
})

test('cartridge dialog starts timing on open and stops after the last player closes',()=>{
 let changes=0
 const unsubscribe=subscribeCartridgePlaytime(()=>changes++)
 const closeFirst=startCartridgePlaytime(),closeSecond=startCartridgePlaytime()
 assert.equal(hasActiveCartridge(),true)
 closeFirst();assert.equal(hasActiveCartridge(),true)
 closeSecond();assert.equal(hasActiveCartridge(),false)
 assert.equal(changes,4);unsubscribe()
})
test('one trusted interaction unlocks the multiplier for the whole completed session', () => {
 const clock = new WantedActivityClock()
 clock.interact(true)
 for (let i=0;i<24;i++) clock.tick(5000)
 assert.equal(clock.activeMinutes(2),2)
 assert.equal(weightedPlayMinutes(2,clock.activeMinutes(2),10),20)
 clock.interact(false)
 for (let i=0;i<12;i++) clock.tick(5000)
 assert.equal(clock.activeMinutes(3),3)
 clock.interact(true)
 assert.equal(clock.activeMinutes(3),3)
})
test('missing or invalid activity receives base time and counts are capped', () => {
 assert.equal(weightedPlayMinutes(5,undefined,200),5)
 assert.equal(weightedPlayMinutes(5,Infinity,200),5)
 assert.equal(weightedPlayMinutes(5,-1,200),5)
 assert.equal(weightedPlayMinutes(5,99,10),50)
 assert.equal(weightedPlayMinutes(5,2,1),5)
})

test('continuous pointer movement processes once a second while the elapsed clock keeps the full active time', () => {
 const accept = createActivityThrottle(1000)
 const clock = new WantedActivityClock()
 let processed = 0
 let previous = 0
 for (let now = 0; now <= 60000; now += 4) {
  if (!accept(now)) continue
  processed++
  clock.interact(true)
  clock.tick(now - previous)
  previous = now
 }
 assert.equal(processed, 61)
 assert.equal(clock.elapsed, 60000)
 assert.equal(clock.activeMinutes(1), 1)
})

test('two-second timer ticks preserve elapsed minutes and a clock adjustment cannot disable interaction tracking', () => {
 const clock = new WantedActivityClock()
 for (let i = 0; i < 30; i++) clock.tick(2000)
 assert.equal(clock.elapsed, 60000)
 const accept = createActivityThrottle(1000)
 assert.equal(accept(10000), true)
 assert.equal(accept(10500), false)
 assert.equal(accept(9000), true)
 assert.equal(accept(10000), true)
})
