import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HOUR, advanceMahjongWellbeing, mahjongDay, mahjongNextDay, mahjongWellbeingStatus, readMahjongWellbeing } from './mahjong-wellbeing.ts'
import { ARCADE_MAHJONG_GAME_QUERIES, ARCADE_MAHJONG_NEW_GAMES, isOrdinaryArcadeMahjongGame } from './arcade-mahjong-games.ts'
import { COIN_ENTERTAINMENT_GAMES } from './coin-entertainment-games.ts'

const noon = Date.parse('2026-12-06T12:00:00+08:00')
test('all ordinary category titles are covered and all 24 coin game IDs are excluded', () => {
  for (const name of [...ARCADE_MAHJONG_GAME_QUERIES, ...ARCADE_MAHJONG_NEW_GAMES.map(g => g.name)])
    assert.equal(isOrdinaryArcadeMahjongGame({ name }), true, name)
  for (const coin of COIN_ENTERTAINMENT_GAMES) {
    assert.equal(isOrdinaryArcadeMahjongGame({ name: coin.name }, coin.id), false, coin.id)
    assert.equal(isOrdinaryArcadeMahjongGame({ name: '万里长城', _id: coin.id }), false, coin.id)
  }
  assert.equal(isOrdinaryArcadeMahjongGame({ name: '超级马里奥' }), false)
})
function play(minutes: number, member = false, start = noon, initial = readMahjongWellbeing(null, start)) {
  let row = initial
  for (let elapsed = 0; elapsed < minutes * 60_000; elapsed += 1000)
    row = advanceMahjongWellbeing(row, start + elapsed, start + elapsed + 1000, true, member)
  return row
}
test('guest stops exactly at 60 minutes and must rest a full hour, including reloads', () => {
  const row = play(60), stop = noon + HOUR
  assert.equal(row.total, HOUR); assert.equal(row.restUntil, stop + HOUR)
  const restored = readMahjongWellbeing(JSON.stringify(row), stop + 1000)
  assert.equal(mahjongWellbeingStatus(restored, stop + HOUR - 1, false).reason, 'rest')
  const after = advanceMahjongWellbeing(restored, stop + HOUR, stop + HOUR, false, false)
  assert.equal(after.continuous, 0); assert.equal(after.total, HOUR)
  assert.equal(mahjongWellbeingStatus(after, stop + HOUR, false).reason, null)
})
test('account can play past 30 minutes but stops at one hour', () => {
  assert.equal(mahjongWellbeingStatus(play(59, true), noon + 59 * 60_000, true).reason, null)
  const row = play(60, true)
  assert.equal(row.restUntil, noon + 2 * HOUR); assert.equal(row.total, HOUR)
})
test('daily limits survive four play/rest cycles for both guest and account', () => {
  for (const member of [false, true]) {
    const session = 60
    let now = Date.parse('2026-12-06T00:00:00+08:00'), row = readMahjongWellbeing(null, now)
    for (let count = 0; count < (member ? 4 : 2); count++) {
      row = play(session, member, now, row); now += session * 60_000
      row = advanceMahjongWellbeing(row, now, now + HOUR, false, member); now += HOUR
    }
    assert.equal(row.total, (member ? 4 : 2) * HOUR)
    assert.equal(mahjongWellbeingStatus(row, now, member).reason, 'daily')
    assert.equal(mahjongWellbeingStatus(row, now, member).until, mahjongNextDay(now))
  }
})
test('changing games and refreshing keep the same continuous and daily totals', () => {
  const first = play(50)
  const second = play(10, false, noon + 50 * 60_000, readMahjongWellbeing(JSON.stringify(first), noon + 50 * 60_000))
  assert.equal(second.total, HOUR); assert.equal(second.continuous, HOUR)
  assert.equal(mahjongWellbeingStatus(second, noon + HOUR, false).reason, 'rest')
})
test('overlapping tabs count the interval once and both see the same lock', () => {
  let row = play(59)
  for (let n = 0; n < 60; n++) {
    const start = noon + 59 * 60_000 + n * 1000
    row = advanceMahjongWellbeing(row, start, start + 1000, true, false)
    row = advanceMahjongWellbeing(row, start, start + 1000, true, false)
  }
  assert.equal(row.total, HOUR); assert.equal(row.restUntil, noon + 2 * HOUR)
})
test('background and other game categories do not add time; short breaks retain continuous time', () => {
  let row = play(20)
  row = advanceMahjongWellbeing(row, noon + 20 * 60_000, noon + 30 * 60_000, false, false)
  assert.equal(row.total, 20 * 60_000); assert.equal(row.continuous, 20 * 60_000)
  row = play(10, false, noon + 30 * 60_000, row)
  assert.equal(row.restUntil, 0)
})
test('a voluntary full hour away resets continuous time but retains the daily total', () => {
  const row = advanceMahjongWellbeing(play(20), noon + 20 * 60_000, noon + 80 * 60_000, false, false)
  assert.equal(row.continuous, 0); assert.equal(row.total, 20 * 60_000)
})
test('Beijing midnight splits daily totals without removing continuous-time restrictions', () => {
  const start = Date.parse('2026-12-06T23:40:00+08:00'), row = play(60, false, start)
  assert.equal(row.day, mahjongDay(start + HOUR)); assert.equal(row.total, 40 * 60_000)
  assert.equal(row.continuous, HOUR)
  assert.equal(mahjongWellbeingStatus(row, start + HOUR, false).reason, 'rest')
})
test('a rest crossing midnight lasts the entire hour even after daily totals reset', () => {
  const start = Date.parse('2026-12-06T22:45:00+08:00'), row = play(60, false, start)
  const midnight = Date.parse('2026-12-07T00:00:00+08:00')
  const next = advanceMahjongWellbeing(row, midnight - 1000, midnight, false, false)
  assert.equal(next.total, 0); assert.equal(next.restUntil, start + 2 * HOUR)
  assert.equal(mahjongWellbeingStatus(next, midnight, false).reason, 'rest')
})
test('login cannot cancel an already required rest, and logout keeps the same continuous limit', () => {
  const blocked = play(60)
  assert.equal(mahjongWellbeingStatus(blocked, noon + HOUR, true).reason, 'rest')
  const account = play(45, true)
  const guest = advanceMahjongWellbeing(account, noon + 45 * 60_000, noon + 45 * 60_000 + 1000, true, false)
  assert.equal(mahjongWellbeingStatus(guest, noon + 45 * 60_000 + 1000, false).reason, null)
})
test('a wall-clock rollback cannot release an existing lock', () => {
  const row = play(60)
  assert.equal(mahjongWellbeingStatus(row, noon - HOUR, false).reason, 'rest')
})
