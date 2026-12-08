type RankingApiConfig = { SUPABASE_PUBLIC_API_URL?: string; SUPABASE_PUBLIC_API_KEY?: string }

// This endpoint accepts public ranking selectors only, never SQL or account credentials.
export async function readSupabasePublicRanking(config: RankingApiConfig, game: string, board: string) {
  if (!config.SUPABASE_PUBLIC_API_URL || !config.SUPABASE_PUBLIC_API_KEY) return null
  if (!['scores-times', 'payout', 'time'].includes(board)) return null
  if (!['tarzanc','ougonhaib1','tswxp','klxyj104cn','sdmg2p','chessc2','xypmd','jbell','mahjongways','emojiriches','wlcc','wildbandito','mgdh','lthyp'].includes(game)) return null
  const response = await fetch(config.SUPABASE_PUBLIC_API_URL.replace(/\/$/, '') + '/rest/v1/rpc/ucg_public_arcade_ranking', {
    method: 'POST',
    headers: {
      apikey: config.SUPABASE_PUBLIC_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requested_game: game, requested_board: board }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error('Supabase public ranking unavailable: ' + response.status)
  const data = await response.json() as {scores?: unknown; times?: unknown} | null
  if (!data || !Array.isArray(data.scores) || !Array.isArray(data.times)) throw new Error('Supabase ranking response invalid')
  if (board === 'time') return { times: data.times }
  if (board === 'payout') return { payouts: data.scores }
  return { scores: data.scores, times: data.times }
}
