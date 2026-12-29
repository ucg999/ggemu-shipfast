import { getRequest, setResponseHeader } from '@tanstack/react-start/server'
import { memberDb, memberSessionTokenHash } from './member-auth.server'
import { exclusiveHeaders } from './exclusive-games'

// Require a real, unexpired session even on hosts with a development owner fallback.
export async function hasExclusiveAccess(request: Request) {
  try {
    const token = await memberSessionTokenHash(request)
    if (!token) return false
    const session = await memberDb().prepare(`
      SELECT 1 AS allowed FROM member_sessions s JOIN members m ON m.id = s.member_id
      WHERE s.id = ? AND s.expires_at > CURRENT_TIMESTAMP AND m.is_vip = 1
    `).bind(token).first<{ allowed: number }>()
    return !!session
  } catch {
    console.warn('Exclusive game session verification failed')
    return false
  }
}

export function verifyExclusiveRequest() {
  for (const [key, value] of Object.entries(exclusiveHeaders)) setResponseHeader(key, value)
  return hasExclusiveAccess(getRequest())
}
