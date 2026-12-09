import { createFileRoute } from '@tanstack/react-router'
import { assertSameOrigin, getMemberIdentityFromRequest, memberDb } from '#/lib/member-auth.server'
import { MEMBER_PLAYTIME_SCHEMA, readMemberPlaytime, recordMemberPlaytime } from '#/lib/member-playtime.server'

let localSchema: Promise<unknown> | undefined
async function handle(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    if (request.method === 'POST') assertSameOrigin(request)
    const member = await getMemberIdentityFromRequest(request)
    if (!member || (!import.meta.env.DEV && member.id === 'local-owner-00001')) return new Response(null, { status: 401, headers })
    const db = memberDb()
    if (import.meta.env.DEV && 'dialect' in db && db.dialect === 'sqlite') {
      await (localSchema ??= db.batch(MEMBER_PLAYTIME_SCHEMA.map(sql => db.prepare(sql))).catch(error => {
        localSchema = undefined
        throw error
      }))
    }
    if (request.method === 'GET') {
      return Response.json({ memberId: member.id, playtimeMs: await readMemberPlaytime(db, member.id) }, { headers })
    }
    const body = await request.json()
    if (body.memberId !== member.id) return new Response(null, { status: 409, headers })
    const playtimeMs = await recordMemberPlaytime(db, member.id, body.intervals)
    return Response.json({ memberId: member.id, playtimeMs }, { headers })
  } catch (error) {
    if (error instanceof Response) return error
    if (error instanceof Error && /游戏时长(提交|范围)/.test(error.message)) return new Response(null, { status: 400, headers })
    return new Response(null, { status: 503, headers })
  }
}
export const Route = createFileRoute('/api/member-playtime')({
  server: { handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) } },
})
