export type ArenaSide = 'red' | 'blue' | 'yellow' | 'green' | 'pink' | 'orange'
export type ArenaResult = ArenaSide | 'draw'

export const ARENA_MAX_HEALTH = 10
export const ARENA_ROUND_SECONDS = 60
export const ARENA_MIN_BET = 1
export const ARENA_MAX_BET = 100
export const ARENA_BET_OPTIONS = [1, 10, 50, 100] as const

export function advanceArenaCollisionClock(seconds: number, dt: number, collided: boolean) {
  if (collided) return { seconds: 0, levels: 0 }
  const elapsed = seconds + Math.max(0, dt)
  const levels = Math.floor((elapsed + 1e-9) / 3)
  return { seconds: Math.max(0, elapsed - levels * 3), levels }
}

export function arenaAcceleratedSpeed(speed: number, levels: number, increment: number, maximum: number) {
  return Math.min(maximum, speed + levels * increment)
}

export function arenaPhysicsStep(fighters: { active: boolean; health: number; vx: number; vy: number; radius: number }[], remaining: number) {
  let step = remaining
  for (const fighter of fighters) {
    if (!fighter.active || fighter.health <= 0) continue
    const speed = Math.hypot(fighter.vx, fighter.vy)
    if (speed > 0) step = Math.min(step, fighter.radius * .4 / speed)
  }
  return step
}

export function arenaPayout(betSide: ArenaSide, result: ArenaResult, stake: number, profitMultiplier = 1) {
  const safeStake = Math.max(0, Math.floor(stake))
  if (result === 'draw') return safeStake
  return result === betSide ? safeStake * (Math.max(1, profitMultiplier) + 1) : 0
}

export function arenaResult(redHealth: number, blueHealth: number): ArenaResult {
  if (redHealth === blueHealth) return 'draw'
  return redHealth > blueHealth ? 'red' : 'blue'
}

export function arenaWeaponDamage(kind: string | null) {
  if (!kind) return 0
  if (kind === 'reaper') return 4
  if (kind === 'axe') return 3
  if (kind === 'sword') return 2
  if (kind === 'hammer') return 1
  return 1
}

export function weaponCollisionDamage(redWeapon: string | null, blueWeapon: string | null) {
  return {
    red: blueWeapon === 'staff' ? 0 : arenaWeaponDamage(blueWeapon),
    blue: redWeapon === 'staff' ? 0 : arenaWeaponDamage(redWeapon),
  }
}

export function healArenaHealth(health: number) {
  return Math.max(0, Math.floor(health)) + 1
}

export function applyArenaShield(damage: number, shield: boolean) {
  return { damage: shield && damage > 0 ? 0 : damage, shield: shield && damage > 0 ? false : shield }
}
