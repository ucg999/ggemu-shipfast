import type { DatabaseLike } from './postgres-d1.server.ts'

export function memberNameWriteLock(db: DatabaseLike) {
  // PostgreSQL needs to serialize the name checks with their writes. D1 batches
  // already run as serialized write transactions.
  return db.transaction ? [db.prepare('SELECT pg_advisory_xact_lock(22291217)')] : []
}

export function isMemberUsernameTaken(db: DatabaseLike, username: string) {
  return db.prepare('SELECT 1 FROM members WHERE LOWER(TRIM(username)) = ? LIMIT 1').bind(username).first()
}

const nicknameTaken = `EXISTS (
  SELECT 1 FROM members other WHERE LOWER(TRIM(other.display_name)) = LOWER(?) AND other.id <> ?
)`

// The oldest current claim keeps the name. For default names, use the account creation time.
export const nicknameConflict = `TRIM(members.display_name) <> '' AND members.id <> (
  SELECT candidate.id FROM members candidate
  WHERE LOWER(TRIM(candidate.display_name)) = LOWER(TRIM(members.display_name))
  ORDER BY COALESCE(
    (SELECT MAX(t.created_at) FROM member_coin_transactions t
     WHERE t.member_id = candidate.id AND t.reason = 'nickname_change'),
    candidate.created_at
  ), COALESCE(candidate.player_number, 100000), candidate.id
  LIMIT 1
)`

export async function hasHistoricalNicknameConflict(db: DatabaseLike, memberId: string) {
  const row = await db.prepare(`
    SELECT ${nicknameConflict} AS nickname_conflict FROM members WHERE id = ?
  `).bind(memberId).first<{ nickname_conflict: boolean | number }>()
  return Boolean(row?.nickname_conflict)
}

// Keep the usual Player + number format where available, appending a suffix
// only when a member has already claimed the generated name.
export const availableMemberNickname = `WITH RECURSIVE candidates(suffix, nickname) AS (
  SELECT 0, CAST(? AS TEXT)
  UNION ALL
  SELECT suffix + 1, CAST(? AS TEXT) || CAST(suffix + 1 AS TEXT)
  FROM candidates
  WHERE suffix < 99999 AND EXISTS (
    SELECT 1 FROM members WHERE LOWER(TRIM(display_name)) = LOWER(candidates.nickname)
  )
)`

export function memberNicknameChangeStatements(db: DatabaseLike, memberId: string, nickname: string, threshold: string) {
  return [
    db.prepare(`
      UPDATE members SET display_name = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND display_name <> ?
        AND NOT ${nicknameTaken}
        AND (NOT EXISTS (
          SELECT 1 FROM member_coin_transactions
          WHERE member_id = ? AND reason = 'nickname_change' AND created_at > ?
        ) OR (${nicknameConflict}))
    `).bind(nickname, memberId, nickname, nickname, memberId, memberId, threshold),
    db.prepare(`
      INSERT INTO member_coin_transactions (member_id, amount, balance_after, reason, idempotency_key)
      SELECT id, 0, coin_balance, 'nickname_change', ? FROM members WHERE id = ? AND changes() > 0
    `).bind(crypto.randomUUID(), memberId),
    db.prepare(`
      SELECT id, username, display_name, coin_balance, player_number, is_vip,
        ${nicknameTaken} AS nickname_taken, ${nicknameConflict} AS nickname_conflict
      FROM members WHERE id = ?
    `).bind(nickname, memberId, memberId),
  ]
}
