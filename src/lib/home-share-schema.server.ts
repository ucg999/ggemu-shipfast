import type { DatabaseLike } from './postgres-d1.server.ts'

export async function ensureHomeShareSchema(db: DatabaseLike) {
  const initialize = async (connection: DatabaseLike) => {
    await connection.prepare(`CREATE TABLE IF NOT EXISTS homepage_share_links (
      token TEXT PRIMARY KEY, member_id TEXT, owner_hash TEXT NOT NULL,
      creator_ip_hash TEXT NOT NULL, share_day TEXT NOT NULL,
      created_at_ms BIGINT NOT NULL, visited_at_ms BIGINT,
      visitor_ip_hash TEXT, claimed_at_ms BIGINT
    )`).run()
    // PostgreSQL INTEGER is only 32 bits; SQLite INTEGER already holds 64 bits.
    if (db.transaction && (db as any).dialect !== 'sqlite') {
      for (const column of ['created_at_ms', 'visited_at_ms', 'claimed_at_ms']) {
        const metadata = await connection.prepare(`SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'homepage_share_links' AND column_name = ?`).bind(column).first<{ data_type: string }>()
        if (metadata?.data_type !== 'bigint') {
          await connection.prepare(`ALTER TABLE homepage_share_links ALTER COLUMN ${column} TYPE BIGINT`).run()
        }
      }
      const security = await connection.prepare(`SELECT relrowsecurity FROM pg_class WHERE oid = 'homepage_share_links'::regclass`).first<{ relrowsecurity: boolean }>()
      if (!security?.relrowsecurity) await connection.prepare('ALTER TABLE homepage_share_links ENABLE ROW LEVEL SECURITY').run()
    }
    await connection.prepare('CREATE INDEX IF NOT EXISTS idx_homepage_share_owner_day ON homepage_share_links(owner_hash, share_day)').run()
    await connection.prepare('CREATE INDEX IF NOT EXISTS idx_homepage_share_created_at ON homepage_share_links(created_at_ms)').run()
  }
  if (db.transaction) await db.transaction(initialize)
  else await initialize(db)
}
