import { authorizeGgemuDownload } from '#/lib/ggemu-download.server'
import { withdrawMemberCoins } from '#/lib/member-browser-withdrawal.server'
import { authorizeInvitationReservation, boundMembers, lockEmailBindings, verifyEmailLogin, ensureRegistrationEmailSchema, hashEmailVerificationCode, handleRecoveryEmail, normalizeRecoveryEmail } from '#/lib/member-recovery-email.server'
import { BROWSER_COIN_TRANSFER_INTERVAL_MS, MAX_BROWSER_COIN_TRANSFER, MAX_MEMBER_COIN_BALANCE } from '../lib/member-coin-limits.ts'
import { createFileRoute } from '@tanstack/react-router'

import {
  assertSameOrigin,
  checkAuthRateLimit,
  createRecoveryCode,
  createSession,
  deleteSession,
  findMemberByUsername,
  getMemberFromRequest,
  readMemberFromRequest,
  hashPassword,
  jsonError,
  memberDb,
  passwordNeedsRehash,
  settleMaturedMemberDeposits,
  pendingMemberDepositPredicate,
  sha256,
  toMemberView,
  validateCredentials,
  validateNickname,
  validateRegistrationCredentials,
  verifyRecoveryCode,
  verifyPassword,
} from '#/lib/member-auth.server'
import { ensureInvitationRegistry, invitationRegistrationStatement } from '#/lib/member-invitation-registry'
import { MEMBER_INVITATION_CODE_HASHES } from '#/lib/member-invitation-codes.server'
import { recordMemberPlaytime } from '#/lib/member-playtime.server'
import { getMemberIdentityFromRequest } from '#/lib/member-auth.server'
import { reserveInvitationExchange, activateInvitationExchange, findInvitationExchange, INVITATION_EXCHANGE_PRICE, isInvitationReserved } from '#/lib/member-invitation-exchange'
import { nicknameConflict, availableMemberNickname, isMemberUsernameTaken, memberNameWriteLock, memberNicknameChangeStatements } from '#/lib/member-names'

async function getMemberAccountStatus(memberId: string) {
  const row = await memberDb().prepare(`
    SELECT coin_balance,
      COALESCE((SELECT total_ms FROM member_playtime_totals WHERE member_id=members.id),0) AS playtime_ms,
      COALESCE((SELECT next_transfer_at_ms FROM member_browser_coin_transfer_cooldowns WHERE member_id=members.id),0) AS next_transfer_at_ms,
      ${nicknameConflict} AS nickname_conflict,
      EXISTS (SELECT 1 FROM member_daily_transfers t
        WHERE t.member_id=members.id AND t.transfer_date<? AND ${pendingMemberDepositPredicate}) AS has_due_deposits
    FROM members WHERE id=?
  `).bind(getShanghaiDateKey(),memberId).first<{coin_balance:number;playtime_ms:number;next_transfer_at_ms:number;nickname_conflict:boolean|number;has_due_deposits:boolean|number}>()
  return {
    coinBalance: Math.max(0, Number(row?.coin_balance) || 0),
    playtimeMs: Math.max(0, Number(row?.playtime_ms) || 0),
    nextTransferAt: Math.max(0, Number(row?.next_transfer_at_ms) || 0),
    nicknameConflict: Boolean(row?.nickname_conflict),
    hasDueDeposits: Boolean(row?.has_due_deposits),
  }
}
async function getMemberAccountDetails(memberId: string) {
  try {
    const { playtimeMs, nicknameConflict } = await getMemberAccountStatus(memberId)
    return { playtimeMs, nicknameConflict }
  } catch {
    return {}
  }
}

export const Route = createFileRoute('/api/member')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (new URL(request.url).searchParams.get('action') === 'ggemu-download') return authorizeGgemuDownload(request)
        const headers = new Headers({ 'Cache-Control': 'private, no-store' })
        const member = await readMemberFromRequest(request, headers)
        let details: Awaited<ReturnType<typeof getMemberAccountStatus>> | undefined
        if (member && member.id !== 'local-owner-00001') {
          try {
            details = await getMemberAccountStatus(member.id)
            if (details.hasDueDeposits) {
              await settleMaturedMemberDeposits(member.id)
              details = await getMemberAccountStatus(member.id)
            }
          } catch {
            // Preserve the member and balance from the session read.
          }
        }
        const nextTransferAt = details?.nextTransferAt ?? 0
        const transferAvailable = !member || member.id === 'local-owner-00001' || Boolean(details)
        return Response.json({
          member: member ? { ...member, ...(details && { coinBalance: details.coinBalance, playtimeMs: details.playtimeMs, nicknameConflict: details.nicknameConflict }) } : null,
          serverNow: Date.now(),
          nextTransferAt,
          remainingToday: transferAvailable && nextTransferAt <= Date.now() ? MAX_BROWSER_COIN_TRANSFER : 0,
        }, { headers })
      },
      POST: async ({ request }) => {
        try {
          assertSameOrigin(request)
          const body = await request.json() as Record<string, unknown>
          if (['email-code-send', 'email-reset-send', 'email-bind-send', 'email-bind-confirm', 'registration-email-send'].includes(String(body.action))) {
            return await handleRecoveryEmail(request, body, ensurePasswordResetTable)
          }
          if (body.action === 'game-playtime') {
            const member = await getMemberIdentityFromRequest(request)
            if (!member || member.id === 'local-owner-00001') return jsonError('请登录会员账号', 401)
            if (body.memberId !== member.id) return jsonError('账号已切换，请重新登录', 409)
            try {
              const playtimeMs = await recordMemberPlaytime(memberDb(), member.id, body.intervals)
              return Response.json({ playtimeMs, serverNow: Date.now() }, { headers: { 'Cache-Control': 'private, no-store' } })
            } catch (error) {
              if (error instanceof Error && error.message.startsWith('游戏时长')) return jsonError(error.message)
              throw error
            }
          }
          if (body.action === 'reserve-invitation' || body.action === 'activate-invitation') {
            if (typeof body.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.requestId)) return jsonError('兑换请求无效')
            const requestHash = await sha256(body.requestId)
            const db = memberDb()
            let exchange = await findInvitationExchange(db, requestHash)
            if (!exchange && body.action === 'reserve-invitation' && db.transaction) {
              await ensureRegistrationEmailSchema(db)
              exchange = await db.transaction(async tx => {
                await lockEmailBindings(tx)
                const existing = await findInvitationExchange(tx, requestHash)
                if (existing) return existing
                if (!await authorizeInvitationReservation(tx, body.email, body.ticket)) throw jsonError('请先验证注册邮箱，或继续上次兑换',403)
                return reserveInvitationExchange(tx, requestHash)
              })
            }
            if (!exchange) return jsonError('兑换记录不存在',404)
            if (body.action === 'activate-invitation') exchange = await activateInvitationExchange(db, requestHash)
            if (!exchange) return jsonError('兑换记录不存在', 404)
            return Response.json({ code: exchange.invitation_code, active: exchange.status === 'active', used: Boolean(Number(exchange.used)), price: INVITATION_EXCHANGE_PRICE }, { headers: { 'Cache-Control': 'private, no-store' } })
          }
          const emailSignup = body.action === 'email-code-login' ? await verifyEmailLogin(request,body) : undefined
          if (emailSignup instanceof Response) return emailSignup
          if (emailSignup) {
            // The internal username keeps existing member data and game APIs compatible.
            body.action = 'register'
            body.username = 'u_' + crypto.randomUUID().replaceAll('-', '').slice(0,18)
            body.password = crypto.randomUUID().replaceAll('-', '').slice(0,12)
          }
          const action = body.action === 'register' ? 'register' : body.action === 'reset-password' ? 'reset-password' : 'login'
          if (!await checkAuthRateLimit(request, action)) return jsonError('尝试次数过多，请稍后再试', 429)
          const credentials = action === 'register'
            ? validateRegistrationCredentials(body.username, body.password)
            : validateCredentials(body.username, body.password)
          if ('error' in credentials) return jsonError(credentials.error ?? '账号信息不符合要求')
          if (action === 'reset-password' && credentials.password.length > 12) return jsonError('密码需为 8–12 位')

          if (action === 'register') {
            const db = memberDb()
            if (!db.transaction) return jsonError('邮箱注册暂不可用', 503)
            const email = normalizeRecoveryEmail(body.email)
            const emailCode = String(body.emailCode ?? '').trim().toUpperCase()
            if (!email || !/^\d{6}$/.test(emailCode)) return jsonError('请先验证注册邮箱')
            const emailCodeHash = emailSignup?.hash ?? await hashEmailVerificationCode(emailCode)
            await ensureRegistrationEmailSchema(db)
            const normalizedInvitationCode = typeof body.invitationCode === 'string' ? body.invitationCode.trim().toUpperCase() : ''
            const invitationHash = await sha256(normalizedInvitationCode)
            if (!MEMBER_INVITATION_CODE_HASHES.has(invitationHash)) return jsonError('邀请码无效，请兑换或向群主索取')
            if (await isInvitationReserved(db, invitationHash)) return jsonError('这个邀请码正在兑换中，请完成兑换后再注册', 409)
            const invitationKey = `invite:${invitationHash}`
            const invitationUsed = () => db.prepare('SELECT key FROM member_auth_limits WHERE key = ?').bind(invitationKey).first()
            if (await invitationUsed()) {
              return jsonError('这个群邀请码已经使用过，请向群主索取新的邀请码', 409)
            }
            if (await isMemberUsernameTaken(db, credentials.normalizedUsername)) return jsonError('这个用户名已被使用', 409)
            const attempt = emailSignup || await db.prepare(`UPDATE member_registration_emails SET attempts=attempts+1
              WHERE email=? AND username=? AND expires_at>? AND attempts<5 RETURNING email`)
              .bind(email, credentials.normalizedUsername, Date.now()).first()
            if (!attempt) return jsonError('验证码已过期或尝试次数用完，请重新发送')
            const password = await hashPassword(credentials.password)
            const memberId = crypto.randomUUID()
            const coinBalance = 0
            const playerNumber = await allocatePlayerNumber()
            if (!Number.isInteger(playerNumber) || playerNumber < 1 || playerNumber > 99_999) return jsonError('玩家 ID 已达到上限', 503)
            const generatedNickname = `玩家${String(playerNumber).padStart(5, '0')}`
            await ensureInvitationRegistry(db)
            let displayName: string
            try {
              displayName = await db.transaction(async tx => {
                await lockEmailBindings(tx)
                if ((await boundMembers(tx,email)).length) throw jsonError('邮箱已绑定，请直接用邮箱验证码登录',409)
                const verified = await tx.prepare('DELETE FROM member_registration_emails WHERE email=? AND username=? AND code_hash=? AND expires_at>? RETURNING email')
                  .bind(emailSignup?.key ?? email, emailSignup?.marker ?? credentials.normalizedUsername, emailCodeHash, Date.now()).first()
                if (!verified) throw jsonError('邮箱验证码无效或已过期', 400)
                await tx.prepare('INSERT INTO member_auth_limits (key, attempts, window_started_at) VALUES (?, 1, ?)').bind(invitationKey, Date.now()).run()
                const newMember = await tx.prepare(`
                  ${availableMemberNickname}
                  INSERT INTO members (id, username, display_name, password_hash, password_salt, password_iterations,
                    coin_balance, player_number, last_login_at)
                  VALUES (?, ?, (SELECT nickname FROM candidates WHERE NOT EXISTS (
                    SELECT 1 FROM members WHERE LOWER(TRIM(display_name)) = LOWER(candidates.nickname)
                  ) ORDER BY suffix DESC LIMIT 1), ?, ?, ?, 0, ?, CURRENT_TIMESTAMP)
                  RETURNING display_name
                `).bind(generatedNickname, generatedNickname, memberId, credentials.normalizedUsername, password.hash, password.salt, password.iterations, playerNumber).first<{display_name: string}>()
                if (!newMember?.display_name) throw Error('玩家昵称生成失败')
                await invitationRegistrationStatement(tx, invitationHash, memberId, credentials.normalizedUsername, playerNumber).run()
                await tx.prepare('INSERT INTO member_recovery_emails(member_id,email) VALUES (?,?)').bind(memberId, email).run()
                return newMember.display_name
              })
            } catch (error) {
              if (error instanceof Response) return error
              if (await isMemberUsernameTaken(db, credentials.normalizedUsername)) return jsonError('这个用户名已被使用', 409)
              if (await invitationUsed()) return jsonError('这个群邀请码已经使用过，请向群主索取新的邀请码', 409)
              return jsonError('创建账号失败，请稍后重试', 500)
            }
            const session = await createSession(memberId, request)
            return Response.json({ member: { id: memberId, username: credentials.normalizedUsername, displayName, coinBalance, playerNumber, needsNickname: false, playtimeMs: 0 }, serverNow: Date.now(), needsNickname: false }, { status: 201, headers: { 'Set-Cookie': session.cookie } })
          }

          if (action === 'reset-password') {
            const recoveryCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : ''
            const row = await findMemberByUsername(credentials.normalizedUsername)
            const temporary = recoveryCode.trim().toUpperCase().startsWith('RESET-')
            if (!row || (!temporary && !await verifyRecoveryCode(row, recoveryCode))) return jsonError('用户名或恢复码不正确', 401)
            await ensurePasswordResetTable()
            const password = await hashPassword(credentials.password)
            const recovery = row.recovery_hash ? await createRecoveryCode() : null
            const resetDb = memberDb()
            if (!resetDb.transaction) return jsonError('密码重置暂不可用', 503)
            await resetDb.transaction(async tx => {
              if (temporary) {
                const token = await tx.prepare('DELETE FROM member_password_reset_codes WHERE member_id=? AND code_hash=? AND expires_at>? RETURNING member_id')
                  .bind(row.id, await sha256(recoveryCode.trim().toUpperCase()), Date.now()).first()
                if (!token) throw jsonError('重置码无效、已使用或已过期', 401)
              }
            await tx.batch([
              tx.prepare(`UPDATE members SET password_hash = ?, password_salt = ?, password_iterations = ?,
                recovery_hash = ?, recovery_salt = ?, recovery_iterations = ?, updated_at = CURRENT_TIMESTAMP,
                last_login_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(password.hash, password.salt, password.iterations,
                recovery?.password.hash ?? null, recovery?.password.salt ?? null, recovery?.password.iterations ?? null, row.id),
              tx.prepare('DELETE FROM member_sessions WHERE member_id = ?').bind(row.id),
            ])
              await tx.prepare('DELETE FROM member_password_reset_codes WHERE member_id=?').bind(row.id).run()
            })
            const session = await createSession(row.id, request)
            return Response.json({ member: { ...toMemberView(row), ...await getMemberAccountDetails(row.id) }, serverNow: Date.now(), recoveryCode: recovery?.code }, { headers: { 'Set-Cookie': session.cookie } })
          }

          const row = await findMemberByUsername(credentials.normalizedUsername)
          if (!row) {
            // Keep a comparable response time for unknown users without doing a
            // second PBKDF2 calculation for every successful login.
            await hashPassword(credentials.password, '00000000000000000000000000000000')
            const reclaimed = await memberDb().prepare(`
              SELECT 1 AS found FROM member_account_reclamations
              WHERE username = ? AND reason = 'inactive_one_month'
            `).bind(credentials.normalizedUsername).first()
            if (reclaimed) return jsonError('账号因超过一个月未登录已回收，请联系站长重新注册', 410)
            return jsonError('用户名或密码不正确', 401)
          }
          if (!await verifyPassword(row, credentials.password)) return jsonError('用户名或密码不正确', 401)
          if (passwordNeedsRehash(row.password_iterations)) {
            const upgraded = await hashPassword(credentials.password)
            await memberDb().prepare(`
              UPDATE members SET password_hash = ?, password_salt = ?, password_iterations = ?,
                last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?
            `).bind(upgraded.hash, upgraded.salt, upgraded.iterations, row.id).run()
          } else {
            await memberDb().prepare('UPDATE members SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?').bind(row.id).run()
          }
          const session = await createSession(row.id, request)
          let suggestEmailBinding = false
          try {
            const db = memberDb()
            await ensureRegistrationEmailSchema(db)
            const linked = await db.prepare("SELECT 1 AS linked FROM member_recovery_emails WHERE member_id=? AND TRIM(email)<>''").bind(row.id).first()
            suggestEmailBinding = !linked
          } catch {
            // Password sign-in remains available if email storage is unavailable.
          }
          return Response.json({ member: { ...toMemberView(row), ...await getMemberAccountDetails(row.id) }, suggestEmailBinding, serverNow: Date.now() }, { headers: { 'Set-Cookie': session.cookie } })
        } catch (error) {
          if (error instanceof Response) return error
          return jsonError(error instanceof Error ? error.message : '玩家服务暂时不可用', 500)
        }
      },
      PUT: async ({ request }) => {
        try {
          assertSameOrigin(request)
          const member = await getMemberFromRequest(request)
          if (!member) return jsonError('请先登录玩家账号', 401)
          if (member.needsNickname) return jsonError('请先完成必填昵称设置', 428)
          const body = await request.json() as Record<string, unknown>
          if(body.action==='withdraw-browser'){
            if(body.expectedMember!==member.id)return jsonError('账号已切换，请恢复原账号后重试',409)
            let result
            try{result=await withdrawMemberCoins(memberDb(),member.id,String(body.requestId||''),Number(body.amount))}
            catch(error){if(error instanceof Error&&['会员币不足','请输入1至999999的整数数量'].includes(error.message))return jsonError(error.message,400);throw error}
            return Response.json({member:{...member,coinBalance:result.balance},withdrawn:result.amount,duplicate:result.duplicate},{headers:{'Cache-Control':'private, no-store'}})
          }
          const amount = Math.floor(Number(body.amount) || 0)
          const isSpend = body.action === 'spend'
          const maximumAmount = isSpend ? MAX_MEMBER_COIN_BALANCE : MAX_BROWSER_COIN_TRANSFER
          if (amount < 1 || amount > maximumAmount) return jsonError(isSpend ? '游戏币扣除数量不正确' : `单次转入数量需为 1–${MAX_BROWSER_COIN_TRANSFER} 个`)
          const requestedIdempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 96) : ''
          const idempotencyKey = /^[a-zA-Z0-9:_-]{8,96}$/.test(requestedIdempotencyKey) ? requestedIdempotencyKey : crypto.randomUUID()
          if (isSpend) {
            const previousSpend = await memberDb().prepare('SELECT 1 AS found FROM member_coin_transactions WHERE member_id = ? AND idempotency_key = ?').bind(member.id, idempotencyKey).first<{ found: number }>()
            if (previousSpend) {
              const current = await memberDb().prepare('SELECT id, username, display_name, coin_balance, player_number FROM members WHERE id = ?').bind(member.id).first<{ id: string; username: string; display_name: string; coin_balance: number; player_number: number }>()
              if (!current) return jsonError('玩家账号不存在', 404)
              return Response.json({ member: toMemberView(current), spent: 0, duplicate: true }, { headers: { 'Cache-Control': 'private, no-store' } })
            }
            const result = await memberDb().prepare(`
              UPDATE members SET coin_balance = coin_balance - ?, updated_at = CURRENT_TIMESTAMP
              WHERE id = ? AND coin_balance >= ?
            `).bind(amount, member.id, amount).run()
            if (!result.meta.changes) return jsonError('玩家游戏币不足')
            const updated = await memberDb().prepare('SELECT id, username, display_name, coin_balance, player_number FROM members WHERE id = ?').bind(member.id).first<{ id: string; username: string; display_name: string; coin_balance: number; player_number: number }>()
            if (!updated) return jsonError('玩家账号不存在', 404)
            await memberDb().prepare(`
              INSERT OR IGNORE INTO member_coin_transactions (member_id, amount, balance_after, reason, idempotency_key)
              VALUES (?, ?, ?, 'member_coin_spend', ?)
            `).bind(member.id, -amount, updated.coin_balance, idempotencyKey).run()
            return Response.json({ member: toMemberView(updated), spent: amount }, { headers: { 'Cache-Control': 'private, no-store' } })
          }
          const transferTime = Date.now()
          const nextTransferAt = transferTime + BROWSER_COIN_TRANSFER_INTERVAL_MS
          const transferDate = getShanghaiDateKey()
          const pending = await memberDb().prepare(`
            SELECT COALESCE(SUM(t.browser_to_member), 0) AS amount
            FROM member_daily_transfers t
            WHERE t.member_id = ?
              AND EXISTS (
                SELECT 1 FROM member_coin_transactions p
                WHERE p.member_id = t.member_id
                  AND p.idempotency_key = 'browser_coin_deposit_pending:' || t.transfer_date
              )
              AND NOT EXISTS (
                SELECT 1 FROM member_coin_transactions c
                WHERE c.member_id = t.member_id
                  AND c.idempotency_key = 'browser_coin_deposit_settlement:' || t.transfer_date
              )
          `).bind(member.id).first<{ amount: number }>()
          if (member.coinBalance + Math.max(0, Number(pending?.amount) || 0) + amount > MAX_MEMBER_COIN_BALANCE) return jsonError('玩家游戏币与待到账游戏币合计已达到 999,999 个上限')
          try {
            const results = await memberDb().batch([
              memberDb().prepare(`
                INSERT INTO member_browser_coin_transfer_cooldowns (member_id, next_transfer_at_ms)
                VALUES (?, ?)
                ON CONFLICT(member_id) DO UPDATE SET next_transfer_at_ms = excluded.next_transfer_at_ms
                WHERE member_browser_coin_transfer_cooldowns.next_transfer_at_ms <= ?
              `).bind(member.id, nextTransferAt, transferTime),
              memberDb().prepare(`
                INSERT INTO member_daily_transfers (member_id, transfer_date, browser_to_member)
                SELECT ?, ?, ? WHERE changes() > 0
                ON CONFLICT(member_id, transfer_date) DO UPDATE SET
                  browser_to_member = member_daily_transfers.browser_to_member + excluded.browser_to_member,
                  updated_at = CURRENT_TIMESTAMP
              `).bind(member.id, transferDate, amount),
              memberDb().prepare(`
                INSERT OR IGNORE INTO member_coin_transactions
                  (member_id, amount, balance_after, reason, idempotency_key)
                SELECT ?, 0, ?, 'browser_coin_deposit_pending', ? WHERE changes() > 0
              `).bind(member.id, member.coinBalance, `browser_coin_deposit_pending:${transferDate}`),
            ])
            if (!results[0].meta.changes) return jsonError('每12小时只能转入一次，请稍后再试', 429)
          } catch (error) {
            const message = error instanceof Error ? error.message : ''
            if (message.includes('CHECK constraint failed')) return jsonError('游戏币转入校验失败，请刷新账号后重试')
            throw error
          }
          const updated = await memberDb().prepare('SELECT id, username, display_name, coin_balance, player_number FROM members WHERE id = ?').bind(member.id).first<{ id: string; username: string; display_name: string; coin_balance: number; player_number: number }>()
          if (!updated) return jsonError('玩家账号不存在', 404)
          return Response.json(
            { member: toMemberView(updated), transferred: amount, pending: amount, availableTomorrow: true, remainingToday: 0, nextTransferAt },
            { headers: { 'Cache-Control': 'private, no-store' } },
          )
        } catch (error) {
          if (error instanceof Response) return error
          return jsonError(error instanceof Error ? error.message : '游戏币保存失败', 500)
        }
      },
      PATCH: async ({ request }) => {
        try {
          assertSameOrigin(request)
          const member = await getMemberFromRequest(request)
          if (!member) return jsonError('请先登录玩家账号', 401)
          const body = await request.json() as Record<string, unknown>

          if (body.action === 'set-nickname') {
            const validated = validateNickname(body.nickname)
            if ('error' in validated) return jsonError(validated.error ?? '昵称不符合要求')
            const db = memberDb()
            const threshold = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').replace('Z', '')
            const results = await db.batch([
              ...memberNameWriteLock(db),
              ...memberNicknameChangeStatements(db, member.id, validated.nickname, threshold),
            ])
            const updated = results.at(-1)?.results?.[0] as (Parameters<typeof toMemberView>[0] & {
              nickname_taken: boolean | number
              nickname_conflict: boolean | number
            }) | undefined
            if (!updated) return jsonError('玩家账号不存在', 404)
            if (updated.display_name !== validated.nickname || updated.nickname_conflict) {
              if (updated.nickname_taken) return jsonError('这个昵称已被使用', 409)
              if (updated.display_name !== validated.nickname) return jsonError('昵称每30天只能修改一次', 429)
            }
            return Response.json({ member: { ...toMemberView(updated), nicknameConflict: Boolean(updated.nickname_conflict) } })
          }

          if (member.needsNickname) return jsonError('请先完成必填昵称设置', 428)

          const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
          const row = await findMemberByUsername(member.username)
          if (!row || !await verifyPassword(row, currentPassword)) return jsonError('当前密码不正确', 401)

          if (body.action === 'change-password') {
            const nextPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
            if (nextPassword.length < 8 || nextPassword.length > 12) return jsonError('新密码需为 8–12 位')
            const password = await hashPassword(nextPassword)
            await memberDb().batch([
              memberDb().prepare('UPDATE members SET password_hash = ?, password_salt = ?, password_iterations = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').bind(password.hash, password.salt, password.iterations, member.id),
              memberDb().prepare('DELETE FROM member_sessions WHERE member_id = ?').bind(member.id),
            ])
            const session = await createSession(member.id, request)
            return Response.json({ ok: true, headers: undefined }, { headers: { 'Set-Cookie': session.cookie } })
          }

          if (body.action === 'new-recovery-code') {
            if (!row.recovery_hash) return jsonError('此账号使用绑定邮箱找回密码', 400)
            const recovery = await createRecoveryCode()
            await memberDb().prepare(`UPDATE members SET recovery_hash = ?, recovery_salt = ?, recovery_iterations = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
              .bind(recovery.password.hash, recovery.password.salt, recovery.password.iterations, member.id).run()
            return Response.json({ ok: true, recoveryCode: recovery.code })
          }
          return jsonError('不支持的操作')
        } catch (error) {
          if (error instanceof Response) return error
          return jsonError('密码操作失败，请稍后重试', 500)
        }
      },
      DELETE: async ({ request }) => {
        try {
          assertSameOrigin(request)
          return Response.json({ ok: true }, { headers: { 'Set-Cookie': await deleteSession(request) } })
        } catch (error) {
          if (error instanceof Response) return error
          return jsonError('退出失败', 500)
        }
      },
    },
  },
})

async function getNextTransferAt(memberId: string) {
  const row = await memberDb().prepare(`
    SELECT next_transfer_at_ms
    FROM member_browser_coin_transfer_cooldowns
    WHERE member_id = ?
  `).bind(memberId).first<{ next_transfer_at_ms: number }>()
  return Math.max(0, Number(row?.next_transfer_at_ms) || 0)
}

function getShanghaiDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function allocatePlayerNumber() {
  while (true) {
    const sequence = await memberDb().prepare('INSERT INTO member_number_sequence DEFAULT VALUES').run()
    const playerNumber = Number(sequence.meta.last_row_id)
    if (!Number.isInteger(playerNumber) || playerNumber > 99_999) return playerNumber
    if (!isReservedPlayerNumber(playerNumber)) return playerNumber
  }
}

function isReservedPlayerNumber(playerNumber: number) {
  if (playerNumber >= 2 && playerNumber <= 100) return true
  const fiveDigitId = String(playerNumber).padStart(5, '0')
  return /(.)\1{3}/.test(fiveDigitId)
}

let passwordResetTable: Promise<unknown> | undefined
function ensurePasswordResetTable() {
  return passwordResetTable ??= memberDb().prepare(
    'CREATE TABLE IF NOT EXISTS member_password_reset_codes(member_id TEXT PRIMARY KEY,code_hash TEXT NOT NULL,expires_at BIGINT NOT NULL)'
  ).run().catch(error => { passwordResetTable = undefined; throw error })
}
