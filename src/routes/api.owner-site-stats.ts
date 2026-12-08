import { createFileRoute } from '@tanstack/react-router'

import { env } from 'cloudflare:workers'
import { readRecentVisitorActivity } from '#/lib/visitor-activity.server'
import { notifySiteStatsChanged, siteStatsRevision, waitForSiteStatsChange } from '#/lib/site-stats-changes.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
import { assertSameOrigin, getMemberFromRequest, jsonError, memberDb } from '#/lib/member-auth.server'


export const Route = createFileRoute('/api/owner-site-stats')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const member = await getMemberFromRequest(request)
        if (!member || member.playerNumber !== 1) return jsonError('无权查看网站统计', 403)
        const previous = new URL(request.url).searchParams.get('since')
        if (previous && previous === siteStatsRevision()) {
          await waitForSiteStatsChange(previous, request.signal)
          // Session lookups are memoized per Request. Recheck after waiting.
          const current = await getMemberFromRequest(request.clone())
          if (current?.playerNumber !== 1) return jsonError('无权查看网站统计', 403)
        }
        // Read the revision first so an intervening write triggers another read.
        const revision = siteStatsRevision()
        if (member.id === 'local-owner-00001') {
          return Response.json({ online: 1, today: 1, month: 1, updatedAt: Date.now(), preview: true, revision }, {
            headers: { 'Cache-Control': 'private, no-store' },
          })
        }

        const today = getShanghaiDateKey()
        const month = today.slice(0, 7)
        const activeCount = await readRecentVisitorActivity(env.LEADERBOARD_DB)
        const stats = await memberDb().prepare(`
          SELECT
           COUNT(CASE WHEN visit_date=? THEN 1 END) AS today,
           COUNT(DISTINCT visitor_key) AS month
          FROM site_visitor_daily WHERE visit_date>=?
        `).bind(today,month+'-01')
          .first<{today:number|string;month:number|string}>()

        return Response.json({
          online: activeCount,
          revision,
          today: Number(stats?.today || 0),
          month: Number(stats?.month || 0),
          updatedAt: Date.now(),
        }, { headers: { 'Cache-Control': 'private, no-store' } })
      },
      POST: async ({ request }) => {
        const body = await request.json().catch(() => ({})) as { guestKey?: unknown }
        assertSameOrigin(request)
        const visitorKey = normalizeGuestKey(body.guestKey)
        if (!visitorKey) return jsonError('访客信息无效')
        // Keep only the current month's visitor rows, once per shared cache window.
        const monthStart = getShanghaiDateKey().slice(0,7)+'-01'
        await cachedPublicRanking('visitor-retention:'+monthStart,86400,async()=>{
          await memberDb().prepare('DELETE FROM site_visitor_daily WHERE visit_date < ?').bind(monthStart).run()
          return { cleaned:true }
        })
        const inserted = await memberDb().prepare(`
          INSERT INTO site_visitor_daily (visitor_key, visit_date, first_seen_at, last_seen_at)
          VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          ON CONFLICT(visitor_key, visit_date) DO NOTHING
        `).bind(visitorKey, getShanghaiDateKey()).run()
        if (inserted.meta.changes > 0) notifySiteStatsChanged()
        return Response.json({ recorded: true }, { headers: { 'Cache-Control': 'no-store' } })
      },
    },
  },
})

function normalizeGuestKey(value: unknown) {
  const key = typeof value === 'string' ? value.trim() : ''
  return /^guest:[a-zA-Z0-9_-]{12,72}$/.test(key) ? key : null
}

function getShanghaiDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

