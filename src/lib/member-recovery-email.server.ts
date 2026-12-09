import { randomInt } from 'node:crypto'
import { env } from 'cloudflare:workers'
import { checkAuthRateLimit, findMemberByUsername, getMemberFromRequest, jsonError, memberDb, sha256, verifyPassword } from './member-auth.server'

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
  const mail = env as unknown as { RESEND_API_KEY?: string; MEMBER_RECOVERY_FROM?: string }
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
  if (action === 'registration-email-send') {
    const email = normalizeRecoveryEmail(body.email)
    if (!email || !/^[a-z0-9_]{6,20}$/.test(username)) return jsonError('请输入有效的用户名和邮箱')
    await ensureRegistrationEmailSchema(db)
    const hash = await hashEmailVerificationCode(verificationCode)
    const saved = await db.prepare(`INSERT INTO member_registration_emails(email,username,code_hash,expires_at)
      VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET username=excluded.username,
      code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0
      WHERE member_registration_emails.expires_at<=? RETURNING email`)
      .bind(email, username, hash, now + lifetime, now + lifetime - 60_000).first()
    if (!saved) return jsonError('请在一分钟后再发送验证码', 429)
    try {
      await send(email, '怀旧游戏厅注册邮箱验证', '请在 30 分钟内输入注册验证码：' + verificationCode)
    } catch {
      await db.prepare('DELETE FROM member_registration_emails WHERE email=? AND code_hash=?').bind(email, hash).run()
      return jsonError('邮件发送暂不可用，请稍后再试', 503)
    }
    return success('注册验证码已发送，请查看邮箱。')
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

  if (action === 'email-bind-confirm') {
    await ensureResetTable()
    const code = String(body.code ?? '').trim()
    if (!/^\d{6}$/.test(code)) return jsonError('请输入 6 位邮箱验证码')
    const hash = await hashEmailVerificationCode(code)
    const attempt = await db.prepare(`UPDATE member_recovery_emails SET pending_attempts=pending_attempts+1
      WHERE member_id=? AND pending_expires>? AND pending_attempts<5 RETURNING member_id`).bind(member.id, now).first()
    if (!attempt) return jsonError('验证码已过期或尝试次数用完，请重新发送')
    const confirmed = await db.transaction(async tx => {
      const updated = await tx.prepare(`UPDATE member_recovery_emails SET email=pending_email,
        pending_email=NULL,pending_hash=NULL,pending_expires=NULL
        WHERE member_id=? AND pending_hash=? AND pending_expires>? RETURNING member_id`).bind(member.id, hash, now).first()
      if (updated) await tx.prepare('DELETE FROM member_password_reset_codes WHERE member_id=?').bind(member.id).run()
      return Boolean(updated)
    })
    return confirmed ? success('找回邮箱已绑定。') : jsonError('邮箱验证码无效或已过期', 400)
  }

  const email = String(body.email ?? '').trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError('请输入有效邮箱')
  const hash = await hashEmailVerificationCode(verificationCode)
  const saved = await db.prepare(`INSERT INTO member_recovery_emails(member_id,pending_email,pending_hash,pending_expires)
    VALUES (?,?,?,?) ON CONFLICT(member_id) DO UPDATE SET pending_email=excluded.pending_email,
    pending_hash=excluded.pending_hash,pending_expires=excluded.pending_expires,pending_attempts=0
    WHERE member_recovery_emails.pending_expires IS NULL OR member_recovery_emails.pending_expires<=?
    RETURNING member_id`).bind(member.id, email, hash, now + lifetime, now + lifetime - 60_000).first()
  if (!saved) return jsonError('请在一分钟后再发送验证码', 429)
  try {
    await send(email, '怀旧游戏厅邮箱绑定', '请在 30 分钟内到账号安全输入验证码：' + verificationCode)
  } catch {
    await db.prepare('UPDATE member_recovery_emails SET pending_email=NULL,pending_hash=NULL,pending_expires=NULL WHERE member_id=? AND pending_hash=?').bind(member.id, hash).run()
    return jsonError('邮件发送暂不可用，请稍后再试', 503)
  }
  return success('验证码已发送，请查看邮箱。')
}
