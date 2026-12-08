import type { DatabaseLike } from './postgres-d1.server.ts'

// Registration history intentionally survives account reclamation.
export const MEMBER_INVITATION_REGISTRY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS member_invitation_registrations (
    invitation_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL,
    player_number INTEGER NOT NULL CHECK (player_number BETWEEN 1 AND 99999),
    registered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS idx_member_invitation_player_number ON member_invitation_registrations(player_number)',
]
const ready = new WeakSet<object>()
export async function ensureInvitationRegistry(db:DatabaseLike){
  if(ready.has(db))return
  await db.batch(MEMBER_INVITATION_REGISTRY_SCHEMA.map(sql=>db.prepare(sql)))
  ready.add(db)
}
export function invitationRegistrationStatement(db:DatabaseLike,invitationHash:string,memberId:string,username:string,playerNumber:number){
  return db.prepare(`INSERT INTO member_invitation_registrations
    (invitation_hash,member_id,username,player_number) VALUES (?,?,?,?)`)
    .bind(invitationHash,memberId,username,playerNumber)
}
export async function findInvitationRegistration(db:DatabaseLike,invitationCode:string){
  await ensureInvitationRegistry(db)
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(invitationCode.trim().toUpperCase()))
  const hash=Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('')
  return db.prepare(`SELECT r.member_id,r.username,r.player_number,r.registered_at,
    m.display_name,CASE WHEN m.id IS NULL THEN 0 ELSE 1 END AS account_exists
    FROM member_invitation_registrations r LEFT JOIN members m ON m.id=r.member_id
    WHERE r.invitation_hash=?`).bind(hash).first<{
      member_id:string;username:string;player_number:number;registered_at:string;
      display_name:string|null;account_exists:number
    }>()
}
