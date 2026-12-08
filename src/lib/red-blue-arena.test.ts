import test from 'node:test'
import assert from 'node:assert/strict'

import { ARENA_MAX_HEALTH, advanceArenaCollisionClock, arenaAcceleratedSpeed, arenaPhysicsStep, applyArenaShield, arenaPayout, arenaResult, arenaWeaponDamage, healArenaHealth, weaponCollisionDamage } from './red-blue-arena.ts'

test('no-contact acceleration repeats every three seconds and retains partial time', () => {
  assert.deepEqual(advanceArenaCollisionClock(0, 2.99, false), { seconds: 2.99, levels: 0 })
  assert.deepEqual(advanceArenaCollisionClock(2.99, .01, false), { seconds: 0, levels: 1 })
  assert.deepEqual(advanceArenaCollisionClock(0, 9.5, false), { seconds: .5, levels: 3 })
  let seconds = 0; let levels = 0
  for (let frame = 0; frame < 540; frame++) {
    const clock = advanceArenaCollisionClock(seconds, 1 / 60, false)
    seconds = clock.seconds; levels += clock.levels
  }
  assert.equal(levels, 3)
})

test('ball contact resets the interval, including contact at the speed-up boundary', () => {
  assert.deepEqual(advanceArenaCollisionClock(2.99, .02, true), { seconds: 0, levels: 0 })
  assert.equal(advanceArenaCollisionClock(0, 2.9, false).levels, 0)
  assert.equal(advanceArenaCollisionClock(2.9, .1, false).levels, 1)
})

test('physics steps shorten with speed to keep movement below the ball radius', () => {
  const ball = { active: true, health: 10, vx: 20, vy: 0, radius: .047 }
  const step = arenaPhysicsStep([ball], .025)
  assert.ok(step * ball.vx < ball.radius / 2)
  assert.equal(arenaPhysicsStep([{ ...ball, active: false }], .025), .025)
  assert.equal(arenaPhysicsStep([{ ...ball, vx: 0 }], .025), .025)
})

test('winning bet returns the stake and an equal profit', () => {
  assert.equal(arenaPayout('red', 'red', 50), 100)
  assert.equal(arenaPayout('blue', 'red', 50), 0)
})

test('draw refunds the original stake', () => {
  assert.equal(arenaPayout('red', 'draw', 25), 25)
})

test('result uses remaining health', () => {
  assert.equal(arenaResult(4, 2), 'red')
  assert.equal(arenaResult(0, 0), 'draw')
})

test('body collisions only hurt a fighter when the opponent has a weapon', () => {
  assert.deepEqual(weaponCollisionDamage(null, null), { red: 0, blue: 0 })
  assert.deepEqual(weaponCollisionDamage('sword', null), { red: 0, blue: 2 })
  assert.deepEqual(weaponCollisionDamage('axe', 'blade'), { red: 1, blue: 3 })
  assert.deepEqual(weaponCollisionDamage('reaper', null), { red: 0, blue: 4 })
  assert.deepEqual(weaponCollisionDamage('staff', null), { red: 0, blue: 0 })
})

test('weapons use their configured base damage', () => {
  assert.equal(arenaWeaponDamage('axe'), 3)
  assert.equal(arenaWeaponDamage('reaper'), 4)
  assert.equal(arenaWeaponDamage('sword'), 2)
  assert.equal(arenaWeaponDamage('hammer'), 1)
  assert.equal(arenaWeaponDamage('blade'), 1)
  assert.equal(arenaWeaponDamage('bow'), 1)
  assert.equal(arenaWeaponDamage('staff'), 1)
})

test('food heals exactly one heart and can exceed starting health', () => {
  assert.equal(healArenaHealth(4), 5)
  assert.equal(healArenaHealth(ARENA_MAX_HEALTH), ARENA_MAX_HEALTH + 1)
})

test('shield blocks one hit and is then consumed', () => {
  assert.deepEqual(applyArenaShield(2, true), { damage: 0, shield: false })
  assert.deepEqual(applyArenaShield(2, false), { damage: 2, shield: false })
})

test('repeated acceleration never exceeds the current speed ceiling', () => {
  assert.equal(arenaAcceleratedSpeed(.88, 1, .44, 1.32), 1.32)
  assert.equal(arenaAcceleratedSpeed(1.3, 1, .44, 1.32), 1.32)
  assert.equal(arenaAcceleratedSpeed(1.32, 20, .44, 1.32), 1.32)
  assert.equal(arenaAcceleratedSpeed(2.5, 1, .44, 2.64), 2.64)
})
