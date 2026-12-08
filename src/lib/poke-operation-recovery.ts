import type { BattlePlan } from './poke-arena.ts'

export function leagueBets(round: BattlePlan | null | undefined): number[] | undefined {
  if (!round || round.capture || round.stakes?.length !== 3) return undefined
  if (!round.stakes.every(value => Number.isInteger(value) && value >= 0 && value <= 100)) return undefined
  return [...round.stakes]
}

// Only a confirmed rejection permits dropping an idempotency journal.
export function rejectedPokeOperation(status: number, data: { operationRejected?: boolean; error?: string }): boolean {
  return status >= 400 && status < 500 && (data.operationRejected === true || /^(会员游戏币不足|浏览器游戏币数量无效)$/.test(data.error ?? ''))
}
