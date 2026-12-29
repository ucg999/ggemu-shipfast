import { creditVipReward } from './member-vip-reward.server.ts'
import { randomInt, timingSafeEqual } from 'node:crypto'
import { env } from 'cloudflare:workers'
import { checkAuthRateLimit, createSession, toMemberView, findMemberByUsername, getMemberFromRequest, jsonError, memberDb, sha256, verifyPassword } from './member-auth.server'

const lifetime = 30 * 60_000

export function hashEmailVerificationCode(code: string) {
  const mail = env as unknown as { RESEND_API_KEY?: string }
  if (!mail.RESEND_API_KEY) throw Error('邮箱验证暂不可用')
  return sha256(mail.RESEND_API_KEY + ':' + code)
}

export function normalizeRecoveryEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : ''
}

type Db = ReturnType<typeof memberDb>
const newAccount = '!new'
function loginKey(email: string) { return 'email-login@' + email }

export async function lockEmailBindings(db: Db) {
  if (!('dialect' in db && db.dialect === 'sqlite')) await db.prepare('SELECT pg_advisory_xact_lock(22291217)').run()
}

export async function boundMembers(db: Db, email: string) {
  return (await db.prepare(`SELECT m.id,m.username,m.display_name,m.player_number,m.coin_balance,m.is_vip
    FROM member_recovery_emails e JOIN members m ON m.id=e.member_id
    WHERE lower(trim(e.email))=? LIMIT 2`).bind(email).all<{
      id: string; username: string; display_name: string; player_number: number; coin_balance: number; is_vip: number
    }>()).results
}

function loginCodeHash(email: string, identity: string, code: string) {
  return hashEmailVerificationCode('email-login:' + email + ':' + identity + ':' + code)
}
function ticketFor(email: string, hash: string) {
  return hashEmailVerificationCode('invitation-exchange:' + email + ':' + hash)
}
function sameHash(a: string, b: string) {
  return /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
}

export async function authorizeInvitationReservation(tx: Db, address: unknown, ticket: unknown) {
  const email = normalizeRecoveryEmail(address)
  if (!email || typeof ticket !== 'string') return false
  const row = await tx.prepare('SELECT code_hash FROM member_registration_emails WHERE email=? AND username=? AND expires_at>? AND attempts<5')
    .bind(loginKey(email), newAccount, Date.now()).first<{code_hash: string}>()
  if (!row || !sameHash(await ticketFor(email, row.code_hash), ticket)) return false
  const claimed = await tx.prepare('INSERT INTO member_auth_limits(key,attempts,window_started_at) VALUES (?,1,?) ON CONFLICT(key) DO NOTHING RETURNING key')
    .bind('invite-proof:' + await sha256(ticket), Date.now()).first()
  return !!claimed
}

export async function verifyEmailLogin(request: Request, body: Record<string, unknown>) {
  const email = normalizeRecoveryEmail(body.email)
  const code = String(body.emailCode ?? '').trim()
  if (!email || !/^\d{6}$/.test(code)) return jsonError('请输入邮箱和 6 位验证码')
  if (!await checkAuthRateLimit(request, 'email-code-login')) return jsonError('尝试次数过多，请稍后再试',429)
  const db = memberDb()
  if (!db.transaction) return jsonError('邮箱登录暂不可用',503)
  await ensureRegistrationEmailSchema(db)
  return db.transaction(async tx => {
    await lockEmailBindings(tx)
    const key = loginKey(email)
    const attempt = await tx.prepare(`UPDATE member_registration_emails SET attempts=attempts+1
      WHERE email=? AND expires_at>? AND attempts<5 RETURNING username,code_hash`)
      .bind(key, Date.now()).first<{username:string;code_hash:string}>()
    if (!attempt || !sameHash(await loginCodeHash(email,attempt.username,code), attempt.code_hash))
      return jsonError('验证码无效或已过期，请重新获取',401)
    const members = await boundMembers(tx,email)
    const target = members[0]
    if (members.length>1 || (target?.id ?? newAccount)!==attempt.username)
      return jsonError('邮箱绑定已变化，请重新获取验证码或使用旧账号登录',409)
    if (!target) {
      if (!body.invitationCode) {
        // A correct code can be resubmitted with an invitation without using another attempt.
        await tx.prepare('UPDATE member_registration_emails SET attempts=attempts-1 WHERE email=?').bind(key).run()
        return Response.json({ needsInvitation:true, exchangeTicket:await ticketFor(email,attempt.code_hash) },{headers:{'Cache-Control':'private, no-store'}})
      }
      return {email, key, marker:newAccount, hash:attempt.code_hash}
    }
    await tx.prepare('DELETE FROM member_registration_emails WHERE email=?').bind(key).run()
    await tx.prepare('UPDATE members SET last_login_at=CURRENT_TIMESTAMP WHERE id=?').bind(target.id).run()
    const session = await createSession(target.id,request,tx)
    if (target.is_vip === 1) {
      const reward = await creditVipReward(tx, target.id)
      if (reward) target.coin_balance = reward.balance
    }
    return Response.json({member:toMemberView(target),serverNow:Date.now()},{headers:{'Set-Cookie':session.cookie,'Cache-Control':'private, no-store'}})
  })
}

let registrationSchema: Promise<unknown> | undefined
export function ensureRegistrationEmailSchema(db: ReturnType<typeof memberDb>) {
  return registrationSchema ??= db.transaction!(async tx => {
    await tx.prepare('CREATE TABLE IF NOT EXISTS member_registration_emails (email TEXT PRIMARY KEY, username TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at BIGINT NOT NULL)').run()
    await tx.prepare('ALTER TABLE member_registration_emails ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0').run()
    await tx.prepare('ALTER TABLE member_registration_emails ENABLE ROW LEVEL SECURITY').run()
    await tx.prepare(`CREATE TABLE IF NOT EXISTS member_recovery_emails (
      member_id TEXT PRIMARY KEY, email TEXT, pending_email TEXT, pending_hash TEXT, pending_expires BIGINT
    )`).run()
    await tx.prepare('ALTER TABLE member_recovery_emails ADD COLUMN IF NOT EXISTS pending_attempts INTEGER NOT NULL DEFAULT 0').run()
    await tx.prepare('ALTER TABLE member_recovery_emails ENABLE ROW LEVEL SECURITY').run()
  }).catch(error => { registrationSchema = undefined; throw error })
}

export async function handleRecoveryEmail(request: Request, body: Record<string, unknown>, ensureResetTable: () => Promise<unknown>) {
  const mail = env as unknown as { RESEND_API_KEY?: string; MEMBER_RECOVERY_FROM?: string; LOCAL_PREVIEW_MAIL_TO?: string }
  if (mail.LOCAL_PREVIEW_MAIL_TO && (!['email-code-send', 'email-bind-send', 'email-bind-confirm'].includes(String(body.action)) ||
      normalizeRecoveryEmail(body.email) !== mail.LOCAL_PREVIEW_MAIL_TO ||
      !['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname))) {
    return jsonError('本地预览仅支持指定收件邮箱的验证码', 403)
  }
  if (!mail.RESEND_API_KEY || !mail.MEMBER_RECOVERY_FROM) return jsonError('邮箱找回暂未启用，可使用恢复码', 503)
  const action = String(body.action)
  if (!await checkAuthRateLimit(request, action)) return jsonError('操作过于频繁，请稍后再试', 429)

  const db = memberDb()
  if (!db.transaction) return jsonError('邮箱找回暂不可用', 503)
  const now = Date.now()
  const verificationCode = String(randomInt(1_000_000)).padStart(6, '0')
  const success = (message: string) => Response.json({ message }, { headers: { 'Cache-Control': 'no-store' } })
  const send = async (to: string, subject: string, text: string) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + mail.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: mail.MEMBER_RECOVERY_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw Error('邮件发送暂不可用，请稍后再试')
  }

  const username = String(body.username ?? '').trim().toLowerCase()
  if (action === 'registration-email-send' || action === 'email-code-send') {
    const email = normalizeRecoveryEmail(body.email)
    const login = action === 'email-code-send'
    if (!email || (!login && !/^[a-z0-9_]{6,20}$/.test(username))) return jsonError('请输入有效的用户名和邮箱')
    await ensureRegistrationEmailSchema(db)
    const members = login ? await boundMembers(db,email) : []
    const marker = login ? members[0]?.id ?? newAccount : username
    const key = login ? loginKey(email) : email
    const hash = login ? await loginCodeHash(email,marker,verificationCode) : await hashEmailVerificationCode(verificationCode)
    const saved = await db.prepare(`INSERT INTO member_registration_emails(email,username,code_hash,expires_at)
      VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET username=excluded.username,
      code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0
      WHERE member_registration_emails.expires_at<=? RETURNING email`)
      .bind(key, marker, hash, now + lifetime, now + lifetime - 60_000).first()
    if (!saved) return jsonError('请在一分钟后再发送验证码', 429)
    try {
      await send(email, login ? '怀旧游戏厅登录验证码' : '怀旧游戏厅注册邮箱验证', '请在 30 分钟内输入验证码：' + verificationCode)
    } catch {
      await db.prepare('DELETE FROM member_registration_emails WHERE email=? AND code_hash=?').bind(key, hash).run()
      return jsonError('邮件发送暂不可用，请稍后再试', 503)
    }
    return success('验证码已发送，请查看邮箱。')
  }
  if (action === 'email-reset-send' && (!username || username.length > 20)) return success('如果该账号已绑定找回邮箱，系统会发送重置邮件。')
  const session = action === 'email-reset-send' ? null : await getMemberFromRequest(request)
  const member = await findMemberByUsername(session?.username ?? username)
  if (action !== 'email-reset-send' && (!session || !member || member.id !== session.id ||
      !await verifyPassword(member, String(body.currentPassword ?? '').slice(0, 73)))) {
    return jsonError('请登录并输入正确的当前密码', 401)
  }
  const accepted = () => success('如果该账号已绑定找回邮箱，系统会发送重置邮件。')
  if (!member) return accepted()
  await ensureRegistrationEmailSchema(db)

  if (action === 'email-reset-send') {
    await ensureResetTable()
    const code = 'RESET-' + crypto.randomUUID().replaceAll('-', '').toUpperCase()
    const hash = await sha256(code)
    const address = await db.transaction(async tx => {
      // Serialize reset issuance with email replacement for this account.
      const row = await tx.prepare('UPDATE member_recovery_emails SET email=email WHERE member_id=? AND email IS NOT NULL RETURNING email')
        .bind(member.id).first<{ email: string }>()
      if (!row) return null
      const created = await tx.prepare(`INSERT INTO member_password_reset_codes(member_id,code_hash,expires_at)
        VALUES (?,?,?) ON CONFLICT(member_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at
        WHERE member_password_reset_codes.expires_at<=? RETURNING member_id`).bind(member.id, hash, now + lifetime, now).first()
      return created ? row.email : null
    })
    if (!address) return accepted()
    const fragment = new URLSearchParams({ resetAccount: member.username, resetCode: code })
    try {
      await send(address, '怀旧游戏厅密码重置', '请在 30 分钟内打开链接设置新密码。\nhttps://ucg999.com/zh-CN#' + fragment + '\n也可在忘记密码页面填写一次性重置码：' + code)
    } catch {
      await db.prepare('DELETE FROM member_password_reset_codes WHERE member_id=? AND code_hash=?').bind(member.id, hash).run()
    }
    return accepted()
  }

  const existing = await db.prepare("SELECT 1 AS linked FROM member_recovery_emails WHERE member_id=? AND trim(email)<>''")
    .bind(member.id).first()
  if (existing) return jsonError('此账号已有登录邮箱', 409)

  if (action === 'email-bind-confirm') {
    await ensureResetTable()
    const code = String(body.code ?? '').trim()
    if (!/^\d{6}$/.test(code)) return jsonError('请输入 6 位邮箱验证码')
    const hash = await hashEmailVerificationCode(code)
    const attempt = await db.prepare(`UPDATE member_recovery_emails SET pending_attempts=pending_attempts+1
      WHERE member_id=? AND pending_expires>? AND pending_attempts<5 RETURNING member_id`).bind(member.id, now).first()
    if (!attempt) return jsonError('验证码已过期或尝试次数用完，请重新发送')
    const confirmed = await db.transaction(async tx => {
      await lockEmailBindings(tx)
      const pending = await tx.prepare(`SELECT pending_email FROM member_recovery_emails
        WHERE member_id=? AND pending_hash=? AND pending_expires>? AND COALESCE(trim(email),'')=''
        AND lower(trim(pending_email))=COALESCE(CAST(? AS TEXT),lower(trim(pending_email)))`)
        .bind(member.id, hash, now, body.email == null ? null : normalizeRecoveryEmail(body.email)).first<{pending_email: string}>()
      if (!pending) return false
      const address = normalizeRecoveryEmail(pending.pending_email)
      if (!address) return false
      if ((await boundMembers(tx, address)).length) throw jsonError('此邮箱已用于其他账号', 409)
      const updated = await tx.prepare(`UPDATE member_recovery_emails SET email=?,
        pending_email=NULL,pending_hash=NULL,pending_expires=NULL
        WHERE member_id=? AND pending_hash=? AND COALESCE(trim(email),'')='' RETURNING member_id`)
        .bind(address, member.id, hash).first()
      if (updated) await tx.prepare('DELETE FROM member_password_reset_codes WHERE member_id=?').bind(member.id).run()
      return Boolean(updated)
    })
    return confirmed ? success('邮箱已绑定，下次可用邮箱验证码登录这个账号。') : jsonError('邮箱验证码无效或已过期', 400)
  }

  const email = normalizeRecoveryEmail(body.email)
  if (!email) return jsonError('请输入有效邮箱')
  if ((await boundMembers(db, email)).length) return jsonError('此邮箱已用于其他账号', 409)
  const hash = await hashEmailVerificationCode(verificationCode)
  const saved = await db.prepare(`INSERT INTO member_recovery_emails(member_id,pending_email,pending_hash,pending_expires)
    VALUES (?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET pending_email=excluded.pending_email,
    pending_hash=excluded.pending_hash,pending_expires=excluded.pending_expires,pending_attempts=0
    WHERE COALESCE(trim(member_recovery_emails.email),'')='' AND
      (member_recovery_emails.pending_expires IS NULL OR member_recovery_emails.pending_expires<=?)
    RETURNING member_id`).bind(member.id, email, hash, now + lifetime, now + lifetime - 60_000).first()
  if (!saved) return jsonError('请在一分钟后再发送验证码', 429)
  try {
    await send(email, '怀旧游戏厅登录邮箱验证', '请在 30 分钟内回到登录页面输入验证码：' + verificationCode)
  } catch {
    await db.prepare('UPDATE member_recovery_emails SET pending_email=NULL,pending_hash=NULL,pending_expires=NULL WHERE member_id=? AND pending_hash=?').bind(member.id, hash).run()
    return jsonError('邮件发送暂不可用，请稍后再试', 503)
  }
  return success('验证码已发送，请查看邮箱。')
}
