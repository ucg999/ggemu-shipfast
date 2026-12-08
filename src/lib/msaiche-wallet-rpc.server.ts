import { env } from 'cloudflare:workers'
import { memberSessionTokenHash } from './member-auth.server'

type RpcConfig = { MSAICHE_WALLET_RPC?: string; SUPABASE_PUBLIC_API_URL?: string; SUPABASE_MSAICHE_RPC_KEY?: string }
type WalletAction = 'balance' | 'deposit' | 'cashout'
const headers = { 'Cache-Control': 'no-store' }

export async function tryMsaicheWalletRpc(request: Request, action: WalletAction, payload: object = {}) {
  const config = env as unknown as RpcConfig
  if (config.MSAICHE_WALLET_RPC !== '1') return null
  const session = await memberSessionTokenHash(request)
  if (!session) return Response.json(action === 'balance' ? { member: null } : { error: '请先登录账号' }, { status: action === 'balance' ? 200 : 401, headers })
  const { SUPABASE_PUBLIC_API_URL: url, SUPABASE_MSAICHE_RPC_KEY: key } = config
  if (!url || !key) return unavailable()
  try {
    const endpoint = new URL('/rest/v1/rpc/msaiche_wallet_v1', url)
    if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.supabase.co')) return unavailable()
    const result = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}), 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, p_action: action, p_session: session }),
      signal: AbortSignal.timeout(10_000),
    })
    const value = await result.json()
    if (result.ok) return Response.json(value, { headers })
    if ([400, 401, 409].includes(result.status) && value?.code === 'PT' + result.status && typeof value.message === 'string') {
      return Response.json({ error: value.message }, { status: result.status, headers })
    }
  } catch { /* Retrying must keep the original wallet request identifier. */ }
  return unavailable()
}

function unavailable() {
  return Response.json({ error: '钱包服务暂时不可用，请稍后重试' }, { status: 503, headers })
}
