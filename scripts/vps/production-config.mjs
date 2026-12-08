// Production must never silently use the isolated test database or account.
export function productionConfig(input) {
  if (input.VPS_ENV && !['production','test'].includes(input.VPS_ENV)) throw Error('Unknown VPS environment')
  if (input.VPS_ENV !== 'production') return null
  const required = ['SUPABASE_DATABASE_URL', 'SUPABASE_PUBLIC_API_URL', 'SUPABASE_PUBLIC_API_KEY', 'RESEND_API_KEY', 'MEMBER_RECOVERY_FROM', 'ROM_ACCESS_SECRET', 'VPS_LEADERBOARD_DB_PATH']
  const missing = required.filter(key => !input[key]?.trim() || input[key].includes('REQUIRED'))
  if (missing.length) throw Error('Production configuration missing: ' + missing.join(', '))
  const database = new URL(input.SUPABASE_DATABASE_URL)
  if (!['postgres:', 'postgresql:'].includes(database.protocol) || !database.password || database.hostname === 'localhost') throw Error('Production member database connection is invalid')
  if (!input.VPS_LEADERBOARD_DB_PATH.startsWith('/var/lib/ggemu-production/')) throw Error('Production leaderboard path must use its dedicated data directory')
  if (input.TEST_LOGIN_PASSWORD || input.TEST_DB_PATH) throw Error('Test database/account configuration is forbidden in production')
  return Object.fromEntries(required.map(key => [key, input[key]]))
}
