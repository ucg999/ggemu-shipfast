import type { DatabaseLike } from './postgres-d1.server.ts'

export const INVITATION_EXCHANGE_PRICE = 100
export type InvitationExchange = {
  invitation_code: string
  status: 'reserved' | 'active'
  used: number
}

export function findInvitationExchange(db: DatabaseLike, requestHash: string) {
  return db.prepare(`SELECT e.invitation_code, e.status,
    CASE WHEN u.key IS NULL AND r.invitation_hash IS NULL THEN 0 ELSE 1 END AS used
    FROM member_invitation_exchanges e
    LEFT JOIN member_auth_limits u ON u.key = 'invite:' || e.invitation_hash
    LEFT JOIN member_invitation_registrations r ON r.invitation_hash = e.invitation_hash
    WHERE e.request_hash = ?`).bind(requestHash).first<InvitationExchange>()
}

export async function reserveInvitationExchange(db: DatabaseLike, requestHash: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await db.prepare(`INSERT OR IGNORE INTO member_invitation_exchanges
      (request_hash, invitation_hash, invitation_code)
      SELECT ?, p.invitation_hash, p.invitation_code FROM member_invitation_code_pool p
      WHERE NOT EXISTS (SELECT 1 FROM member_auth_limits u WHERE u.key = 'invite:' || p.invitation_hash)
        AND NOT EXISTS (SELECT 1 FROM member_invitation_registrations r WHERE r.invitation_hash = p.invitation_hash)
        AND NOT EXISTS (SELECT 1 FROM member_invitation_exchanges e WHERE e.invitation_hash = p.invitation_hash)
      ORDER BY p.invitation_hash LIMIT 1`).bind(requestHash).run()
    const exchange = await findInvitationExchange(db, requestHash)
    if (exchange) return exchange
  }
  throw new Error('暂无可兑换的邀请码，请联系站长')
}

export async function activateInvitationExchange(db: DatabaseLike, requestHash: string) {
  await db.prepare(`UPDATE member_invitation_exchanges SET status = 'active'
    WHERE request_hash = ? AND status = 'reserved'`).bind(requestHash).run()
  return findInvitationExchange(db, requestHash)
}

export async function isInvitationReserved(db: DatabaseLike, invitationHash: string) {
  return Boolean(await db.prepare(`SELECT 1 AS found FROM member_invitation_exchanges
    WHERE invitation_hash = ? AND status = 'reserved'`).bind(invitationHash).first())
}
