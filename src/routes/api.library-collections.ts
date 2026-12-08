import { createFileRoute } from '@tanstack/react-router'

import { getLibraryDownloadUrl, type DownloadPlatform } from '#/lib/library-downloads.server'
import { assertSameOrigin, getMemberFromRequest, jsonError, leaderboardDb } from '#/lib/member-auth.server'

const PLATFORMS = new Set<DownloadPlatform>(['psp', 'switch'])

export const Route = createFileRoute('/api/library-collections')({ server: { handlers: {
  GET: async ({ request }) => {
    const url = new URL(request.url)
    const platform = normalizePlatform(url.searchParams.get('platform'))
    const gameId = normalizeGameId(url.searchParams.get('gameId'))
    if (!platform) return jsonError('游戏信息无效')
    if (!gameId) return Response.json({ rankings: [] }, { headers: { 'Cache-Control': 'public, max-age=60' } })
    const member = await getMemberFromRequest(request)
    const guest = member ? '' : guestOwner(url.searchParams.get('guestId'))
    const db = leaderboardDb()
    const ownerKey = member ? `member:${member.id}` : guest
    const [memberOwned, guestUnlock, count] = await Promise.all([
      ownerKey ? db.prepare('SELECT 1 AS found FROM game_library_collections WHERE owner_key = ? AND platform = ? AND game_id = ?').bind(ownerKey, platform, gameId).first<{ found: number }>() : null,
      guest ? db.prepare('SELECT expires_at_ms FROM game_library_guest_unlocks WHERE owner_key = ? AND platform = ? AND game_id = ? AND expires_at_ms > ?').bind(guest, platform, gameId, Date.now()).first<{ expires_at_ms: number }>() : null,
      collectionCount(db, platform, gameId),
    ])
    const unlocked = Boolean(memberOwned || guestUnlock)
    const downloadUrl = getLibraryDownloadUrl(platform, gameId)
    return Response.json({
      available: Boolean(downloadUrl), collected: Boolean(memberOwned), guestUnlocked: Boolean(guestUnlock), count,
      ...(unlocked && downloadUrl ? { downloadUrl } : {}),
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  },
  POST: async ({ request }) => {
    assertSameOrigin(request)
    const member = await getMemberFromRequest(request)
    const body = await request.json() as { platform?: unknown; gameId?: unknown; guestId?: unknown }
    const platform = normalizePlatform(body.platform)
    const gameId = normalizeGameId(body.gameId)
    const downloadUrl = platform && gameId ? getLibraryDownloadUrl(platform, gameId) : ''
    if (!platform || !gameId || !downloadUrl) return jsonError('收藏信息无效')
    const db = leaderboardDb()

    const ownerKey = member ? `member:${member.id}` : guestOwner(body.guestId)
    if (!ownerKey) return jsonError('无法登记，请启用浏览器本地存储', 400)
    await recordMemberCollection(db, ownerKey, platform, gameId)
    return Response.json({ collected: true, guestUnlocked: !member, count: await collectionCount(db, platform, gameId), downloadUrl, member, spent: 0 }, { headers: { 'Cache-Control': 'private, no-store' } })
  },
} } })

function normalizePlatform(value: unknown): DownloadPlatform | '' {
  return typeof value === 'string' && PLATFORMS.has(value as DownloadPlatform) ? value as DownloadPlatform : ''
}
function normalizeGameId(value: unknown) {
  const valueString = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[a-z0-9][a-z0-9-]{0,99}$/.test(valueString) ? valueString : ''
}
function normalizeToken(value: unknown) {
  const valueString = typeof value === 'string' ? value.trim() : ''
  return /^[a-z0-9-]{16,80}$/i.test(valueString) ? valueString : ''
}
function guestOwner(value: unknown) {
  const id = normalizeToken(value)
  return id ? `guest:${id}` : ''
}
function safeCount(value: unknown) { return Math.max(0, Number(value) || 0) }
async function collectionCount(db: ReturnType<typeof leaderboardDb>, platform: DownloadPlatform, gameId: string) {
  const row = await db.prepare('SELECT COUNT(*) AS total FROM game_library_collection_events WHERE platform = ? AND game_id = ?').bind(platform, gameId).first<{ total: number }>()
  return safeCount(row?.total)
}
async function recordMemberCollection(db: ReturnType<typeof leaderboardDb>, ownerKey: string, platform: DownloadPlatform, gameId: string) {
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO game_library_collections (owner_key, platform, game_id) VALUES (?, ?, ?)').bind(ownerKey, platform, gameId),
    db.prepare('INSERT OR IGNORE INTO game_library_collection_events (event_key, owner_key, platform, game_id) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), ownerKey, platform, gameId),
  ])
}
