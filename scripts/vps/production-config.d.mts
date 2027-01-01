export function productionConfig(input: Record<string, string | undefined>): null | Record<
  'SUPABASE_DATABASE_URL' | 'SUPABASE_PUBLIC_API_URL' | 'SUPABASE_PUBLIC_API_KEY' |
  'RESEND_API_KEY' | 'MEMBER_RECOVERY_FROM' | 'ROM_ACCESS_SECRET' | 'VPS_LEADERBOARD_DB_PATH',
  string
>
