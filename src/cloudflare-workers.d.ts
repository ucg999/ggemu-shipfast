declare module 'cloudflare:workers' {
  export const env: Record<string, unknown> & {
    GG_DEALS_API_KEY?: string
    LEADERBOARD_DB?: D1Database
    SUPABASE_DATABASE_URL?: string
    SUPABASE_PUBLIC_API_URL?: string
    SUPABASE_PUBLIC_API_KEY?: string
    ORIGINAL_GAME_RANKINGS_DB?: 'd1' | 'supabase'
    HYPERDRIVE?: { connectionString: string }
    API_IP_LIMIT?: { limit: (input: { key: string }) => Promise<{ success: boolean }> }
    API_READ_LIMIT?: { limit: (input: { key: string }) => Promise<{ success: boolean }> }
    API_WRITE_LIMIT?: { limit: (input: { key: string }) => Promise<{ success: boolean }> }
    AUTH_BURST_LIMIT?: { limit: (input: { key: string }) => Promise<{ success: boolean }> }
  }
}
