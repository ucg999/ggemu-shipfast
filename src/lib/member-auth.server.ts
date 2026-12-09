import { directMemberDatabaseUrl } from './coin-game-database.server'
import { MAX_MEMBER_COIN_BALANCE } from './member-coin-limits.ts'
import { env } from 'cloudflare:workers'
import { pbkdf2Sync } from 'node:crypto'
import { postgresDatabase } from './postgres-d1.server'

const SESSION_COOKIE = '__Host-ucg999_member'
const DAY_SECONDS = 24 * 60 * 60
const SESSION_MAX_AGE = 365 * DAY_SECONDS
const SESSION_RENEW_INTERVAL = 30 * DAY_SECONDS
const PASSWORD_ITERATIONS = 100_000
const WEB_CRYPTO_PBKDF2_LIMIT = 100_000
type MemberRow = {
  id: string
  username: string
  display_name: string
  password_hash: string
  password_salt: string
  password_iterations: number
  coin_balance: number
  player_number: number
  recovery_hash: string | null
  recovery_salt: string | null
  recovery_iterations: number | null
}

export type MemberView = {
  id: string
  username: string
  displayName: string
  coinBalance: number
  playerNumber: number
  needsNickname: boolean
}

export function memberDb() {
  const local = localPreviewMemberDb()
  if (local) return local
  const direct = directMemberDatabaseUrl(env as typeof env & { COIN_GAMES_SUPABASE_DIRECT?: string; MEMBER_SUPABASE_DIRECT?: string })
  if (direct) return postgresDatabase(direct)
  if (env.HYPERDRIVE?.connectionString) return postgresDatabase(env.HYPERDRIVE.connectionString, { hyperdrive: true })
  if (env.SUPABASE_DATABASE_URL) return postgresDatabase(env.SUPABASE_DATABASE_URL)
  const db = env.LEADERBOARD_DB
  if (!db) throw new Error('玩家数据库尚未绑定')
  return db
}

function localPreviewMemberDb() {
  return import.meta.env.DEV && (env as typeof env & { LOCAL_PREVIEW_MEMBER_DB?: ReturnType<typeof postgresDatabase> }).LOCAL_PREVIEW_MEMBER_DB
}

// Original-game rankings stay on Cloudflare D1 so score writes and reads use
// the same edge database without waiting on the member database connection.
export function leaderboardDb() {
  const db = env.LEADERBOARD_DB
  if (!db) return memberDb()
  return db
}

export function originalGamesUseSupabase() {
  // Storage is a code decision; deployments must preserve Cloudflare variables.
  return false
}

// Original-game reads and writes always use D1, regardless of legacy variables.
export function originalGameDb() {
  const db = env.LEADERBOARD_DB || localPreviewMemberDb()
  if (!db) throw new Error('原创游戏 D1 数据库尚未绑定')
  return db
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status })
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || origin !== new URL(request.url).origin) {
    throw new Response('Forbidden', { status: 403 })
  }
}

export async function checkAuthRateLimit(request: Request, action: string) {
  const db = memberDb()
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
  const digest = await sha256(`${action}:${ip}`)
  const now = Date.now()
  const windowMs = 15 * 60_000
  const row = await db.prepare('SELECT attempts, window_started_at FROM member_auth_limits WHERE key = ?').bind(digest).first<{ attempts: number; window_started_at: number }>()
  if (!row || now - row.window_started_at >= windowMs) {
    await db.prepare('INSERT INTO member_auth_limits (key, attempts, window_started_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET attempts = 1, window_started_at = excluded.window_started_at').bind(digest, now).run()
    return true
  }
  if (row.attempts >= 10) return false
  await db.prepare('UPDATE member_auth_limits SET attempts = attempts + 1 WHERE key = ?').bind(digest).run()
  return true
}

export function validateCredentials(username: unknown, password: unknown) {
  const normalizedUsername = typeof username === 'string' ? username.trim().toLocaleLowerCase('en-US') : ''
  if (!normalizedUsername || normalizedUsername.length > 20) return { error: '用户名或密码不正确' }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return { error: '密码需为 8–72 位' }
  }
  return { normalizedUsername, password }
}

export function validateRegistrationCredentials(username: unknown, password: unknown) {
  const credentials = validateCredentials(username, password)
  if ('error' in credentials) return credentials
  if (credentials.password.length > 12) {
    return { error: '密码需为 8–12 位' }
  }
  if (!/^[a-z0-9_]{6,20}$/i.test(credentials.normalizedUsername)) {
    return { error: '用户名只允许字母、数字和下划线，长度为 6–20 位' }
  }
  return credentials
}

export function validateNickname(value: unknown) {
  const nickname = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  const characters = [...nickname]
  const chineseCount = characters.filter(character => /\p{Script=Han}/u.test(character)).length
  if (characters.length < 1 || characters.length > 12 || !/^[\p{Script=Han}A-Za-z0-9]+$/u.test(nickname)) {
    return { error: '昵称只能使用中文、英文字母和数字，总长度为 1–12 个字符' }
  }
  if (chineseCount > 6) {
    return { error: '昵称中的中文最多为 6 个字' }
  }
  return { nickname }
}

export async function hashPassword(password: string, salt = randomHex(16), iterations = PASSWORD_ITERATIONS) {
  if (iterations > WEB_CRYPTO_PBKDF2_LIMIT) {
    const hash = pbkdf2Sync(password, Buffer.from(salt, 'hex'), iterations, 32, 'sha256').toString('hex')
    return { hash, salt, iterations }
  }
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(salt), iterations }, material, 256)
  return { hash: bytesToHex(new Uint8Array(bits)), salt, iterations }
}

export function passwordNeedsRehash(iterations: number) {
  return iterations !== PASSWORD_ITERATIONS
}

export async function verifyPassword(member: MemberRow, password: string) {
  const candidate = await hashPassword(password, member.password_salt, member.password_iterations)
  return timingSafeEqual(candidate.hash, member.password_hash)
}

export async function createRecoveryCode() {
  const code = `${randomHex(3).toUpperCase()}-${randomHex(3).toUpperCase()}-${randomHex(3).toUpperCase()}`
  const salt = randomHex(16)
  return { code, password: { hash: await sha256(`${salt}:${code}`), salt, iterations: 0 } }
}

export async function verifyRecoveryCode(member: MemberRow, code: string) {
  if (!member.recovery_hash || !member.recovery_salt || member.recovery_iterations === null) return false
  const normalizedCode = code.trim().toUpperCase()
  const hash = member.recovery_iterations === 0
    ? await sha256(`${member.recovery_salt}:${normalizedCode}`)
    : (await hashPassword(normalizedCode, member.recovery_salt, member.recovery_iterations)).hash
  return timingSafeEqual(hash, member.recovery_hash)
}

function sessionTimestamp(secondsFromNow: number) {
  return new Date(Date.now() + secondsFromNow * 1000).toISOString().replace('T', ' ').replace('Z', '')
}

function sessionCookie(request: Request, rawToken: string) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${secure ? SESSION_COOKIE : 'ucg999_member'}=${rawToken}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE}`
}

export async function createSession(memberId: string, request: Request, db = memberDb()) {
  const rawToken = randomHex(32)
  const tokenHash = await sha256(rawToken)
  await db.prepare('INSERT INTO member_sessions (id, member_id, expires_at) VALUES (?, ?, ?)').bind(tokenHash, memberId, sessionTimestamp(SESSION_MAX_AGE)).run()
  return { cookie: sessionCookie(request, rawToken) }
}

export async function getMemberIdentityFromRequest(request: Request, sql?: { query: (query: string, values?: unknown[]) => Promise<{ rows: Record<string, any>[] }> }): Promise<Pick<MemberView, 'id' | 'needsNickname'> | null> {
  const existing = !sql && requestMembers.get(request)
  if (existing) {
    const member = await existing
    return member && { id: member.id, needsNickname: member.needsNickname }
  }
  const requestUrl = new URL(request.url)
  if (import.meta.env.DEV && !localPreviewMemberDb() && !env.HYPERDRIVE?.connectionString && !env.SUPABASE_DATABASE_URL && !env.LEADERBOARD_DB) return getMemberFromRequest(request)
  const token = readCookie(request.headers.get('cookie'), requestUrl.protocol === 'https:' ? SESSION_COOKIE : 'ucg999_member')
  if (!token) return getLocalDevelopmentOwner(requestUrl)
  // Identity-only game requests do not read or recalculate account coins.
  const tokenHash = await sha256(token)
  const row = sql ? (await sql.query(`SELECT m.id, m.display_name
    FROM member_sessions s JOIN members m ON m.id = s.member_id
    WHERE s.id = $1 AND s.expires_at > CURRENT_TIMESTAMP`, [tokenHash])).rows[0]
    : await memberDb().prepare(`SELECT m.id, m.display_name
    FROM member_sessions s JOIN members m ON m.id = s.member_id
    WHERE s.id = ? AND s.expires_at > CURRENT_TIMESTAMP`).bind(tokenHash).first<{ id: string; display_name: string }>()
  return row ? { id: row.id, needsNickname: !row.display_name.trim() } : getLocalDevelopmentOwner(requestUrl)
}

const requestMembers = new WeakMap<Request, Promise<MemberView | null>>()
export function getMemberFromRequest(request: Request): Promise<MemberView | null> {
  const existing = requestMembers.get(request)
  if (existing) return existing
  const result = readMemberFromRequest(request)
  requestMembers.set(request, result)
  return result
}
export async function readMemberFromRequest(request: Request, responseHeaders?: Headers) {
  const requestUrl = new URL(request.url)
  // An isolated local preview cannot validate cookies from an earlier dev session.
  if (import.meta.env.DEV && !localPreviewMemberDb() && !env.HYPERDRIVE?.connectionString && !env.SUPABASE_DATABASE_URL && !env.LEADERBOARD_DB
    && ['localhost', '127.0.0.1', '[::1]'].includes(requestUrl.hostname)) return getLocalDevelopmentOwner(requestUrl)
  const token = readCookie(request.headers.get('cookie'), requestUrl.protocol === 'https:' ? SESSION_COOKIE : 'ucg999_member')
  if (!token) return getLocalDevelopmentOwner(requestUrl)
  const tokenHash = await sha256(token)
  const row = await memberDb().prepare(`
    SELECT m.id, m.username, m.display_name, m.coin_balance, m.player_number,
      CASE WHEN s.expires_at < ? THEN 1 ELSE 0 END AS renewal_due
    FROM member_sessions s JOIN members m ON m.id = s.member_id
    WHERE s.id = ? AND s.expires_at > CURRENT_TIMESTAMP
  `).bind(sessionTimestamp(SESSION_MAX_AGE - SESSION_RENEW_INTERVAL), tokenHash).first<
    Pick<MemberRow, 'id' | 'username' | 'display_name' | 'coin_balance' | 'player_number'> & { renewal_due: number }
  >()
  if (!row) return getLocalDevelopmentOwner(requestUrl)
  if (responseHeaders && Number(row.renewal_due) === 1) {
    const renewed = await memberDb().prepare(`
      UPDATE member_sessions SET expires_at = ? WHERE id = ? AND expires_at > CURRENT_TIMESTAMP
    `).bind(sessionTimestamp(SESSION_MAX_AGE), tokenHash).run()
    if (!renewed.meta.changes) return null
    responseHeaders.set('Set-Cookie', sessionCookie(request, token))
  }
  return toMemberView(row)
}

export const pendingMemberDepositPredicate = `EXISTS (
        SELECT 1 FROM member_coin_transactions p
        WHERE p.member_id = t.member_id
          AND p.idempotency_key = 'browser_coin_deposit_pending:' || t.transfer_date
      )
      AND NOT EXISTS (
        SELECT 1 FROM member_coin_transactions c
        WHERE c.member_id = t.member_id
          AND c.idempotency_key = 'browser_coin_deposit_settlement:' || t.transfer_date
      )`

export async function settleMaturedMemberDeposits(memberId: string) {
  const today = getShanghaiDateKey()
  const pending = await memberDb().prepare(`
    SELECT transfer_date, browser_to_member AS amount
    FROM member_daily_transfers t
    WHERE t.member_id = ? AND t.transfer_date < ?
      AND ${pendingMemberDepositPredicate}
    ORDER BY transfer_date ASC
  `).bind(memberId, today).all<{ transfer_date: string; amount: number }>()
  const amount = pending.results.reduce((sum, row) => sum + Math.max(0, Number(row.amount) || 0), 0)
  if (amount < 1) return 0

  const account = await memberDb().prepare('SELECT coin_balance FROM members WHERE id = ?').bind(memberId).first<{ coin_balance: number }>()
  if (!account) return 0
  const credited = Math.min(amount, Math.max(0, MAX_MEMBER_COIN_BALANCE - Number(account.coin_balance || 0)))
  const nextBalance = Math.min(MAX_MEMBER_COIN_BALANCE, Number(account.coin_balance || 0) + credited)
  let remainingCredit = credited
  const settlements = pending.results.map(row => {
    const rowAmount = Math.max(0, Number(row.amount) || 0)
    const applied = Math.min(rowAmount, remainingCredit)
    remainingCredit -= applied
    return { ...row, applied }
  })
  await memberDb().batch([
    memberDb().prepare(`
      UPDATE members SET coin_balance = CASE
        WHEN coin_balance + ? > ${MAX_MEMBER_COIN_BALANCE} THEN ${MAX_MEMBER_COIN_BALANCE}
        ELSE coin_balance + ?
      END, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).bind(credited, credited, memberId),
    ...settlements.map(row => memberDb().prepare(`
      INSERT OR IGNORE INTO member_coin_transactions (member_id, amount, balance_after, reason, idempotency_key)
      VALUES (?, ?, ?, 'browser_coin_deposit_settlement', ?)
    `).bind(memberId, row.applied, nextBalance, `browser_coin_deposit_settlement:${row.transfer_date}`)),
  ])
  return credited
}

async function getLocalDevelopmentOwner(url: URL) {
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1' && url.hostname !== '[::1]') return null
  try {
    const owner = await memberDb().prepare(`
      SELECT id, username, display_name, coin_balance, player_number
      FROM members WHERE player_number = 1 LIMIT 1
    `).first<Pick<MemberRow, 'id' | 'username' | 'display_name' | 'coin_balance' | 'player_number'>>()
    if (owner) return toMemberView(owner)
  } catch (error) {
    console.warn('Local member database is unavailable; using the owner test profile')
  }
  return {
    id: 'local-owner-00001',
    username: 'game-adventure',
    displayName: '游戏历险记',
    coinBalance: MAX_MEMBER_COIN_BALANCE,
    playerNumber: 1,
    needsNickname: false,
  }
}

export async function memberSessionTokenHash(request: Request) {
  const cookieName = new URL(request.url).protocol === 'https:' ? SESSION_COOKIE : 'ucg999_member'
  const token = readCookie(request.headers.get('cookie'), cookieName)
  return token ? sha256(token) : null
}

export async function deleteSession(request: Request) {
  const cookieName = new URL(request.url).protocol === 'https:' ? SESSION_COOKIE : 'ucg999_member'
  const token = readCookie(request.headers.get('cookie'), cookieName)
  if (token) await memberDb().prepare('DELETE FROM member_sessions WHERE id = ?').bind(await sha256(token)).run()
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${cookieName}=; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=0`
}

export async function findMemberByUsername(username: string) {
  return memberDb().prepare('SELECT * FROM members WHERE username = ?').bind(username).first<MemberRow>()
}

export function toMemberView(row: Pick<MemberRow, 'id' | 'username' | 'display_name' | 'coin_balance' | 'player_number'>): MemberView {
  return { id: row.id, username: row.username, displayName: row.display_name, coinBalance: row.coin_balance, playerNumber: row.player_number, needsNickname: !row.display_name.trim() }
}

function readCookie(header: string | null, name: string) {
  for (const part of header?.split(/;\s*/) ?? []) {
    const equals = part.indexOf('=')
    if (equals >= 0 && part.slice(0, equals) === name) return part.slice(equals + 1)
  }
  return null
}

function randomHex(bytes: number) {
  const value = new Uint8Array(bytes)
  crypto.getRandomValues(value)
  return bytesToHex(value)
}

function getShanghaiDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return bytesToHex(new Uint8Array(digest))
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(value: string) {
  return Uint8Array.from(value.match(/.{1,2}/g)?.map(byte => Number.parseInt(byte, 16)) ?? [])
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  return difference === 0
}
