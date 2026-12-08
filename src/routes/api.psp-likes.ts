import { createFileRoute } from '@tanstack/react-router'

import { assertSameOrigin, getMemberFromRequest, jsonError, leaderboardDb } from '#/lib/member-auth.server'
import { cachedPublicRanking } from '#/lib/edge-ranking-cache.server'
let batchSchema: Promise<unknown> | undefined

export const Route = createFileRoute('/api/psp-likes')({
  server: { handlers: {
    GET: async ({ request }) => {
      try {
        const db = leaderboardDb()
        const [rows, member] = await Promise.all([
          cachedPublicRanking<{ results: { game_id: string; like_count: number }[] }>('psp-game-likes-hourly-v1', 3600, () => db.prepare('SELECT game_id, like_count FROM psp_game_likes ORDER BY game_id').all<{ game_id: string; like_count: number }>(), new URL(request.url).searchParams.get('refresh') === '1'),
          getMemberFromRequest(request),
        ])
        const liked = member ? await db.prepare('SELECT game_id FROM psp_game_like_members WHERE member_id = ?').bind(member.id).all<{ game_id: string }>() : { results: [] }
        return Response.json({ likes: Object.fromEntries(rows.results.map(row => [row.game_id, Math.max(0, Number(row.like_count) || 0)])), liked: liked.results.map(row => row.game_id) }, { headers: { 'Cache-Control': 'private, no-store' } })
      } catch (error) {
        console.error('Unable to load game likes', error instanceof Error ? error.message : error)
        return jsonError('点赞数据暂时无法读取', 503)
      }
    },
    POST: async ({ request }) => {
      try {
        assertSameOrigin(request)
        const body = await request.json() as { gameId?: unknown; count?: unknown; batchId?: unknown }
        const gameId = typeof body.gameId === 'string' ? body.gameId.trim().slice(0, 100) : ''
        if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(gameId)) return jsonError('游戏信息不正确')
        const db = leaderboardDb()
        const count = body.count ?? 1
        if (!Number.isInteger(count) || Number(count) < 1 || Number(count) > 1000) return jsonError('爱心数量无效')
        let incremented = true
        if (body.batchId !== undefined) {
          if (typeof body.batchId !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.batchId)) return jsonError('同步标记无效')
          batchSchema ??= db.prepare(`CREATE TABLE IF NOT EXISTS psp_game_like_batches (batch_id TEXT PRIMARY KEY, game_id TEXT NOT NULL, amount INTEGER NOT NULL, applied INTEGER NOT NULL DEFAULT 0)`).run().catch(error => { batchSchema = undefined; throw error })
          await batchSchema
          const results = await db.batch([
            db.prepare('INSERT INTO psp_game_like_batches (batch_id,game_id,amount) VALUES (?,?,?) ON CONFLICT(batch_id) DO NOTHING').bind(body.batchId, gameId, count),
            db.prepare(`INSERT INTO psp_game_likes (game_id,like_count)
              SELECT game_id,amount FROM psp_game_like_batches WHERE batch_id=? AND applied=0
              ON CONFLICT(game_id) DO UPDATE SET like_count=psp_game_likes.like_count+excluded.like_count,updated_at=CURRENT_TIMESTAMP`).bind(body.batchId),
            db.prepare('UPDATE psp_game_like_batches SET applied=1 WHERE batch_id=? AND applied=0').bind(body.batchId),
          ])
          incremented = Boolean(results[1]?.meta.changes)
        } else {
          await db.prepare(`INSERT INTO psp_game_likes (game_id, like_count) VALUES (?, ?)
            ON CONFLICT(game_id) DO UPDATE SET like_count = psp_game_likes.like_count + excluded.like_count, updated_at = CURRENT_TIMESTAMP`).bind(gameId, count).run()
        }
        const row = await db.prepare('SELECT like_count FROM psp_game_likes WHERE game_id = ?').bind(gameId).first<{ like_count: number }>()
        return Response.json({ gameId, likeCount: Math.max(0, Number(row?.like_count) || 0), liked: true, incremented })
      } catch (error) {
        if (error instanceof Response) return error
        console.error('Unable to save game like', error instanceof Error ? error.message : error)
        return jsonError('点赞失败，请稍后再试', 500)
      }
    },
  } },
})
