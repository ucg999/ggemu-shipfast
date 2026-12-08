import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { assertSameOrigin, getMemberFromRequest, jsonError, memberDb } from '#/lib/member-auth.server'
import { chooseJackpotRound, COIN_COMPARE_WIN_CHANCE } from '#/lib/coin-jackpot-rules'
import { JACKPOT_SCHEMA, finishJackpotCompare, finishJackpotRound, prepareJackpotCompare, prepareJackpotRound, readJackpotStatus, updateJackpotPresence, settleOfflineJackpot } from '#/lib/coin-jackpot.server'
import type { JackpotView, OfflineJackpotEvent } from '#/lib/coin-jackpot-rules'

let schemaReady: Promise<void> | undefined
let snapshotMemory: (JackpotView & { preview: boolean; expiresAt: number }) | undefined
const isPreview = () => import.meta.env.DEV && !env.HYPERDRIVE && !env.SUPABASE_DATABASE_URL && !env.LEADERBOARD_DB
async function jackpotDb() {
  if (import.meta.env.DEV && isPreview()) return (await import('#/lib/coin-jackpot-local.server')).localJackpotDb
  return memberDb()
}
async function ensureSchema() {
  schemaReady ??= (async () => {
    const db = await jackpotDb()
    for (const sql of JACKPOT_SCHEMA) await db.prepare(sql).run()
  })().catch(error => { schemaReady = undefined; throw error })
  await schemaReady
}
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value)
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000

export const Route = createFileRoute('/api/coin-jackpot')({
  server: { handlers: {
    GET: async ({ request }) => {
      try {
        const force = new URL(request.url).searchParams.get('refresh') === '1'
        if (!force && snapshotMemory && snapshotMemory.expiresAt > Date.now()) {
          return Response.json({ amount: snapshotMemory.amount, online:snapshotMemory.online, lastWinner:snapshotMemory.lastWinner, preview: snapshotMemory.preview }, { headers: { 'Cache-Control': 'no-store' } })
        }
        await ensureSchema()
        const view = { ...await readJackpotStatus(await jackpotDb(),Date.now()), preview: isPreview() }
        snapshotMemory = { ...view, expiresAt: Date.now() + 5_000 }
        return Response.json(view, { headers: { 'Cache-Control': 'no-store' } })
      } catch {
        return jsonError('累计奖池暂时无法连接', 503)
      }
    },
    POST: async ({ request }) => {
      assertSameOrigin(request)
      try {
        const body = await request.json() as Record<string, unknown>
        if (!validId(body.guestId) || (!['offline-settle','presence','presence-leave'].includes(String(body.action)) && !validId(body.roundId))) return jsonError('游戏轮次无效')
        if (body.action === 'offline-settle' && (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > 256)) return jsonError('本地记录数量无效')
        if (body.action === 'prepareCompare' && (!Number.isInteger(body.stake) || Number(body.stake) < 1 || Number(body.stake) > 9999)) return jsonError('比倍游戏币无效')
        // Reject free spins before account lookups or any pool database access.
        if (body.action === 'prepare' && body.mode !== 'normal') return jsonError('免费转不计入累计奖池')
        if (body.action === 'prepare' && (!Array.isArray(body.bets) || body.bets.length !== 8 || body.bets.some(value => !Number.isInteger(value) || value < 0 || value > 9) || !body.bets.some(value => value > 0))) return jsonError('正常轮次需要有效投注')
        // Local preview identity and balances remain isolated from production.
        const member = await getMemberFromRequest(request)
        if (!member) return jsonError('请先登录会员账号', 401)
        const participant = member && body.guestOnly !== true ? `member:${member.id}` : `guest:${body.guestId}`
        await ensureSchema()
        const db = await jackpotDb()
        if (body.action === 'presence' || body.action === 'presence-leave') {
          if (!validId(body.connectionId)) return jsonError('在线标识无效')
          await updateJackpotPresence(db,body.connectionId as string,participant,Date.now(),body.action==='presence-leave')
          const view={...await readJackpotStatus(db,Date.now()),preview:isPreview()}
          snapshotMemory={...view,expiresAt:Date.now()+5000}
          return Response.json(view,{headers:{'Cache-Control':'private, no-store'}})
        }
        if (body.action === 'offline-settle') {
          const result = await settleOfflineJackpot(db,body.events as OfflineJackpotEvent[],participant,body.guestOnly === true ? null : member,Date.now())
          const view=await readJackpotStatus(db,Date.now())
          snapshotMemory = { ...view, preview: isPreview(), expiresAt: Date.now()+5000 }
          return Response.json({ ...result, ...view, destination:participant.startsWith('guest:')?'browser':'member', preview:isPreview() },{headers:{'Cache-Control':'private, no-store'}})
        }
        const roundId = body.roundId as string
        if (body.action === 'prepareCompare') {
          const round = await prepareJackpotCompare(db, {
            roundId: roundId, participant, stake: Number(body.stake), playerWins: random() < COIN_COMPARE_WIN_CHANCE, now: Date.now(),
          })
          return round ? Response.json({ ...round, preview: isPreview() }, { headers: { 'Cache-Control': 'private, no-store' } }) : jsonError('比倍登记失败，请稍后再试', 429)
        }
        if (body.action === 'finishCompare') {
          let result = await finishJackpotCompare(db, roundId, participant, Date.now())
          if (!result && member) result = await finishJackpotCompare(db, roundId, `guest:${body.guestId}`, Date.now())
          if (!result) return jsonError('比倍轮次尚未完成或已失效', 409)
          if (!result.replayed) snapshotMemory = { amount: result.amount, preview: isPreview(), expiresAt: Date.now() + 30_000 }
          return Response.json({ ...result, preview: isPreview() }, { headers: { 'Cache-Control': 'private, no-store' } })
        }
        if (body.action === 'prepare') {
          const mode = 'normal'
          const modeRounds = Math.min(3, Math.max(0, Math.floor(Number(body.modeRounds) || 0)))
          const available = Math.min(109_998, Math.max(0, Math.floor(Number(body.available) || 0)))
          const plan = chooseJackpotRound(body.bets as number[], mode, modeRounds, random, available)
          const round = await prepareJackpotRound(db, {
            roundId: roundId, participant, memberId: member?.id ?? null, displayName: member?.displayName ?? '游客', mode,
            target: plan.target, penaltyTarget: plan.penaltyTarget, penalty: Math.min(plan.penalty, available), now: Date.now(),
          })
          if (!round) return jsonError('上一轮尚未结束，请稍后再试', 429)
          return Response.json({ ...round, preview: isPreview() }, { headers: { 'Cache-Control': 'private, no-store' } })
        }
        if (body.action === 'finish') {
          const deducted = Math.min(99999, Math.max(0, Math.floor(Number(body.deducted) || 0)))
          let result = await finishJackpotRound(db, roundId, participant, deducted, Date.now())
          let destination = participant.startsWith('guest:') ? 'browser' : 'member'
          // Logging in must preserve the guest receipt's browser destination.
          if (!result && member) {
            result = await finishJackpotRound(db, roundId, `guest:${body.guestId}`, deducted, Date.now())
            destination = 'browser'
          }
          if (!result) return jsonError('轮次尚未完成或已失效', 409)
          if (!result.replayed) snapshotMemory = { amount: result.amount, preview: isPreview(), expiresAt: Date.now() + 30_000 }
          return Response.json({ ...result, destination, preview: isPreview() }, { headers: { 'Cache-Control': 'private, no-store' } })
        }
        return jsonError('操作无效')
      } catch (error) {
        console.warn('[coin-jackpot]', error instanceof Error ? error.message : 'request failed')
        return jsonError('累计奖池暂时无法连接', 503)
      }
    },
  } },
})
