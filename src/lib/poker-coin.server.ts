import postgres from 'postgres'
import { env } from 'cloudflare:workers'
import { managedSchemaNoop } from './vps-managed-schema.ts'
import { POKER_COIN_SCHEMA, POKER_COIN_PRIVATE_TABLES, type PokerStore, type PokerSql } from './poker-coin-store.ts'

export const pokerLocalPreview = () => import.meta.env.DEV && !env.HYPERDRIVE?.connectionString && !env.SUPABASE_DATABASE_URL
let schemaReady: Promise<void> | undefined

export async function withPokerStore<T>(run: (store: PokerStore) => Promise<T>): Promise<T> {
  if (pokerLocalPreview()) return run((await import('./poker-coin-local.server')).localPokerStore)
  const connection = env.HYPERDRIVE?.connectionString ?? env.SUPABASE_DATABASE_URL
  if (!connection) throw new Error('扑克王 Supabase 数据库尚未连接')
  const hostname = new URL(connection).hostname
  const throughHyperdrive = !!env.HYPERDRIVE?.connectionString || hostname.endsWith('.hyperdrive.local') || hostname.endsWith('.workers.alt')
  const client = postgres(connection, { max: 1, prepare: false, fetch_types: false, connect_timeout: 10, ...(throughHyperdrive ? {} : { ssl: 'require' as const }) })
  const readOnly=process.env.VPS_ENV==='production'&&process.env.VPS_READ_ONLY==='1'
  const sql = (db: Pick<typeof client, 'unsafe'>,inTransaction=false): PokerSql => ({ query: async (query, values = []) => {
    const execute=async(executor:Pick<typeof client,'unsafe'>)=>({rows:process.env.VPS_ENV==='production'&&await managedSchemaNoop(executor as any,query)?[]:[...await executor.unsafe(query,values as any[])]})
    return readOnly&&!inTransaction?await client.begin('read only',tx=>execute(tx)) as any:await execute(db)
  } })
  const db: PokerStore = { dialect: 'postgres', ...sql(client), transaction: run => (readOnly?client.begin('read only',tx=>run(sql(tx,true))):client.begin(tx=>run(sql(tx,true)))) as Promise<any> }
  try {
    schemaReady ??= (async () => {
      for (const statement of POKER_COIN_SCHEMA) await db.query(statement)
      await db.query('ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS credit_coins BIGINT NOT NULL DEFAULT 0')
      await db.query('ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS credit_enabled INTEGER NOT NULL DEFAULT 0')
      await db.query('ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS return_to_browser INTEGER NOT NULL DEFAULT 0')
      await db.query('ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS offline_visit_id TEXT')
      await db.query('ALTER TABLE poker_king_sessions ADD COLUMN IF NOT EXISTS visit_net_coins BIGINT NOT NULL DEFAULT 0')
      for (const table of POKER_COIN_PRIVATE_TABLES) await db.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`)
    })().catch(error => { schemaReady = undefined; throw error })
    await schemaReady
    return await run(db)
  } finally { await client.end({ timeout: 1 }) }
}
