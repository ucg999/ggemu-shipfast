import { createHash } from 'node:crypto'
import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberIdentityFromRequest, memberDb } from '#/lib/member-auth.server'
import { readAvatarPng } from '#/lib/member-avatar-image.server.mjs'
import { getMemberLevel } from '#/lib/member-level'
import { frameMemberAvatar } from '#/lib/member-avatar-frame'
import { readMemberPlaytime } from '#/lib/member-playtime.server'

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

function avatarSilhouette(memberId: string) {
  const hue = createHash('sha256').update(memberId).digest().readUInt16BE(0) % 360
  return `<rect width="64" height="64" fill="hsl(${hue}, 65%, 86%)"/><g fill="hsl(${hue}, 55%, 29%)"><circle cx="32" cy="24" r="10"/><path d="M12 56a20 20 0 0 1 40 0z"/></g>`
}

function avatarImage(memberId: string, png: string | null, playtimeMs?: number, cacheControl = 'private, no-store', animate = true, isVip = false) {
  if (playtimeMs === undefined && png) return new Response(new Uint8Array(Buffer.from(png, 'base64')), {
    headers: { ...headers, 'Content-Type': 'image/png' },
  })
  let content = png ? `<image href="data:image/png;base64,${png}" width="64" height="64"/>` : avatarSilhouette(memberId)
  if (playtimeMs !== undefined) {
    content = frameMemberAvatar(content, getMemberLevel(playtimeMs), animate, isVip)
  }
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${content}</svg>`, {
    headers: { ...headers, 'Cache-Control': cacheControl, 'Content-Type': 'image/svg+xml' },
  })
}

async function avatar(request: Request) {
  try {
    const url = new URL(request.url)
    const animate = url.searchParams.get('motion') !== 'still'
    if (request.method === 'GET' && url.searchParams.has('badges')) {
      const players = url.searchParams.get('badges')!.split(',')
      if (players.length > 50 || players.some(id => !/^[1-9]\d{0,4}$/.test(id))) return new Response(null, { status: 400, headers })
      const rows = await memberDb().prepare(`SELECT player_number FROM members
        WHERE is_vip=1 AND player_number IN (${players.map(() => '?').join(',')})`)
        .bind(...players.map(Number)).all<{ player_number: number }>()
      return Response.json(rows.results.map((row: { player_number: number }) => Number(row.player_number)), { headers: { 'Cache-Control': 'public, max-age=60' } })
    }
    if (request.method === 'GET' && url.searchParams.has('player')) {
      const player = url.searchParams.get('player') ?? ''
      if (!/^[1-9]\d{0,9}$/.test(player) || Number(player) > 2147483647) return new Response(null, { status: 400, headers })
      const row = await memberDb().prepare(`
        SELECT m.id, m.is_vip, a.png_base64, p.total_ms + p.vip_bonus_ms AS total_ms FROM members m LEFT JOIN member_avatars a ON a.member_id=m.id
        LEFT JOIN member_playtime_totals p ON p.member_id=m.id
        WHERE m.player_number=?
      `).bind(Number(player)).first<{ id: string; is_vip: number; png_base64: string | null; total_ms: number | string | null }>()
      if (!row) return new Response(null, { status: 404, headers })
      return avatarImage(row.id, row.png_base64, Number(row.total_ms ?? 0), 'public, max-age=60', animate, row.is_vip === 1)
    }
    if (request.method === 'PUT') assertSameOrigin(request)
    const member = await getMemberIdentityFromRequest(request)
    if (!member) return new Response(null, { status: 401, headers })
    if (url.searchParams.get('member') !== member.id) return new Response(null, { status: 409, headers })
    const preview = import.meta.env.DEV && member.id === 'local-owner-00001' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    const db = preview ? (await import('#/lib/member-avatar-preview.server')).previewAvatarDatabase() : memberDb()

    if (request.method === 'GET') {
      const row = await db.prepare(preview ? 'SELECT png_base64,0 AS is_vip FROM member_avatars WHERE member_id=?'
        : 'SELECT a.png_base64,m.is_vip FROM members m LEFT JOIN member_avatars a ON a.member_id=m.id WHERE m.id=?')
        .bind(member.id).first<{png_base64: string | null; is_vip: number}>()
      const playtime = url.searchParams.has('level') ? preview ? 0 : await readMemberPlaytime(memberDb(), member.id) : undefined
      return avatarImage(member.id, row?.png_base64 ?? null, playtime, 'private, no-store', animate, row?.is_vip === 1)
    }
    if (request.headers.get('content-type') !== 'application/octet-stream') return new Response(null, { status: 415, headers })
    const png = await readAvatarPng(request)
    if (!png) return new Response(null, { status: 400, headers })
    await db.prepare('INSERT INTO member_avatars(member_id,png_base64) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET png_base64=excluded.png_base64')
      .bind(member.id, png.toString('base64')).run()
    return new Response(null, { status: 204, headers })
  } catch (error) {
    if (error instanceof Response) return error
    console.error('Member avatar request failed', error instanceof Error ? error.name : 'unknown')
    return new Response(null, { status: 503, headers })
  }
}

export const Route = createFileRoute('/api/member-avatar')({
  server: { handlers: { GET: ({ request }) => avatar(request), PUT: ({ request }) => avatar(request) } },
})
