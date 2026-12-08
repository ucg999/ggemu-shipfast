import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import sharp from 'sharp'
import { COIN_ENTERTAINMENT_GAMES, getCoinEntertainmentHref } from './coin-entertainment-games.ts'
import { isCoinPlaytimeSource } from './wanted-activity.ts'
import { getCoinPlaytimeGameId } from '../../public/shared/coin-game-playtime.js'

test('Jzcf is the latest coin-library game with a complete optimized poster and local entry', async () => {
  const game = COIN_ENTERTAINMENT_GAMES[0]
  assert.equal(game.id, 'coin-jzcf')
  assert.equal(COIN_ENTERTAINMENT_GAMES.filter(item => item.id === 'coin-jzcf').length, 1)
  assert.equal(game.name, '金猪赐福')
  for (const locale of ['zh-CN', 'zh-TW', 'en', 'ja'] as const) assert.equal(getCoinEntertainmentHref(game.id, locale), '/arcade-jzcf/index.html')
  const cover = await sharp('public/coin-game-posters/' + game.poster + '.webp').metadata()
  assert.equal(cover.format, 'webp'); assert.equal(cover.width, 720); assert.equal(cover.height, 960)
  assert.ok(fs.statSync('public/coin-game-posters/jzcf.webp').size < 250_000)
  assert.match(fs.readFileSync('public/arcade-jzcf/index.html', 'utf8'), /wanted-static-game\.js\?v=coin-independent1/)
})

test('Jzcf directory and entry map to independent coin time, excluding non-game paths', () => {
  for (const pathname of ['/arcade-jzcf/', '/arcade-jzcf/index.html']) {
    assert.equal(getCoinPlaytimeGameId(pathname), 'coin-jzcf')
    assert.equal(isCoinPlaytimeSource(null, pathname), true)
  }
  assert.equal(isCoinPlaytimeSource('coin-jzcf'), true)
  assert.equal(getCoinPlaytimeGameId('/arcade-jzcf/help.html'), null)
})

test('Jzcf clock uses wallet identity and real native play, never standby or uncollected wins', () => {
  const code = fs.readFileSync('public/shared/wanted-static-game.js', 'utf8').replace(/^const .*await import.*;\r?\n/gm, '')
  let playing: () => boolean, owner: () => string | null, members = 0, wanted = 0, permitted = true, memberId: string | null = 'isolated-member'
  const native = { ready: true, valid: true, active: true, collect: false, held: false, credit: 92, bet: 8, win: 0 }
  const window: any = { Module: { jzcfWalletState: native, jzcfWalletHold: false }, JzcfWallet: { canPlay: () => permitted, memberId: () => memberId } }
  vm.runInNewContext(code, { window, location: { pathname: '/arcade-jzcf/index.html' }, getCoinPlaytimeGameId,
    startMemberGameplayClock: (active: () => boolean, getOwner: () => string | null, identify: (id: string) => void) => { members++; playing = active; owner = getOwner; identify('isolated-member') },
    startWantedGameplayClock: () => { wanted++ },
  })
  assert.equal(members, 1); assert.equal(wanted, 0); assert.equal(playing!(), true); assert.equal(owner!(), 'isolated-member')
  for (const [property, value] of [['ready', false], ['valid', false], ['active', false], ['collect', true], ['held', true]] as const) {
    const before = native[property]; native[property] = value; assert.equal(playing!(), false, property); native[property] = before
  }
  permitted = false; assert.equal(playing!(), false); permitted = true
  window.Module.jzcfWalletHold = true; assert.equal(playing!(), false); window.Module.jzcfWalletHold = false
  native.active = false; native.win = 6; assert.equal(playing!(), false, 'waiting winnings do not accrue time')
  native.win = 0; native.credit = 100; assert.equal(playing!(), false, 'funded standby does not accrue time')
  memberId = null; assert.equal(owner!(), null)
  delete window.JzcfWallet; assert.equal(playing!(), false); assert.equal(owner!(), null)
})
