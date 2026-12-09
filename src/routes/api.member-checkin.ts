import { createFileRoute } from '@tanstack/react-router'
import {
  assertSameOrigin,
  getMemberIdentityFromRequest,
  memberDb,
} from '#/lib/member-auth.server'
import {
  ensureAccountCheckinSchema,
  readAccountCheckin,
  claimAccountCheckin,
  initializeAccountCheckin,
} from '#/lib/account-checkin.server'
let schema: Promise<void> | undefined
async function handle(request: Request, claim = false) {
  try {
    if (claim) assertSameOrigin(request)
    const member = await getMemberIdentityFromRequest(request)
    if (!member)
      return Response.json(
        { error: '请先登录账号' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
      )
    let db
    try {
      db = memberDb()
    } catch (e) {
      const url = new URL(request.url)
      if (
        import.meta.env.DEV &&
        ['localhost', '127.0.0.1'].includes(url.hostname)
      ) {
        const { localCheckinDatabase } =
          await import('#/lib/account-checkin-preview.server')
        db = localCheckinDatabase(member.id)
      } else throw e
    }
    await (schema ??= ensureAccountCheckinSchema(db).catch((e) => {
      schema = undefined
      throw e
    }))
    if (!claim)
      return Response.json(
        { state: await readAccountCheckin(db, member.id) },
        { headers: { 'Cache-Control': 'private, no-store' } },
      )
    const body = (await request.json()) as {
      memberId?: string
      requestId?: string
      capacity?: number
      action?: string
      legacy?: { lastDate?: string; streak?: number }
    }
    if (body.memberId !== member.id)
      return Response.json({ error: '账号已切换，请重新签到' }, { status: 409 })
    const state = await initializeAccountCheckin(db, member.id, body.legacy)
    if (body.action === 'initialize')
      return Response.json(
        { state },
        { headers: { 'Cache-Control': 'private, no-store' } },
      )
    return Response.json(
      await claimAccountCheckin(
        db,
        member.id,
        body.requestId || '',
        Number(body.capacity),
      ),
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : '签到暂时不可用，请稍后重试',
      },
      { status: 400, headers: { 'Cache-Control': 'private, no-store' } },
    )
  }
}
export const Route = createFileRoute('/api/member-checkin')({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request, true),
    },
  },
})
