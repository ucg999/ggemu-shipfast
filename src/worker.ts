import server from '@tanstack/react-start/server-entry'
import { POKE_CLEANUP_CRON, runPokeMaintenance } from './lib/poke-arena-maintenance'
import type { DatabaseLike } from './lib/postgres-d1.server'
import { memberDb } from './lib/member-auth.server'
import { settleDailyRewards } from './lib/daily-rewards.server'
import { COIN_PLAYTIME_REWARD_CRON } from './lib/coin-playtime-rewards.server'

export default {
  fetch(...args: Parameters<typeof server.fetch>) {
    const [request] = args
    const url = new URL(request.url)
    if(['/arcade-tswxp/tswxp.zip','/arcade-dahuaxy/dahuaxy.zip'].includes(url.pathname))return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}})
    if (url.pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(null, {
        status: 301,
        headers: { Location: '/zh-CN' + url.search },
      })
    }
    return server.fetch(...args)
  },
  async scheduled(controller: { cron: string }, env: { LEADERBOARD_DB?: DatabaseLike }) {
    if (controller.cron === COIN_PLAYTIME_REWARD_CRON) {
      const result = await settleDailyRewards(memberDb())
      console.info('daily-rewards', result)
      return
    }
    if (controller.cron !== POKE_CLEANUP_CRON) return
    if (!env.LEADERBOARD_DB) throw new Error('Pokémon maintenance D1 binding missing')
    const result = await runPokeMaintenance(env.LEADERBOARD_DB)
    if (result.limitReached) console.warn('poke-snapshot-maintenance', result)
    else console.info('poke-snapshot-maintenance', result)
  },
}
