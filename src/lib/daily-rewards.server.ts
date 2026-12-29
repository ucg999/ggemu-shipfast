import type { DatabaseLike } from './postgres-d1.server.ts'
import { settleCoinPlaytimeDays } from './coin-playtime-rewards.server.ts'
import { settleDailyVipRewards } from './member-vip-reward.server.ts'

export async function settleDailyRewards(db: DatabaseLike, now = Date.now()) {
  // Finish both jobs before the VPS runner closes the database, even if one fails.
  const [playtime, vip] = await Promise.allSettled([
    settleCoinPlaytimeDays(db, now),
    settleDailyVipRewards(db, now),
  ])
  if (playtime.status === 'rejected') throw playtime.reason
  if (vip.status === 'rejected') throw vip.reason
  return { playtime: playtime.value, vip: vip.value }
}
