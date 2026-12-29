import { MEMBER_PLAYTIME_SCHEMA } from './member-playtime.server.ts'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { DatabaseLike, DatabaseStatement } from './postgres-d1.server.ts'
import { COIN_PLAYTIME_SCHEMA } from './coin-playtime-rankings.server.ts'

mkdirSync(fileURLToPath(new URL('../../tmp/', import.meta.url)), { recursive: true })
const sqlite = new DatabaseSync(fileURLToPath(new URL('../../tmp/coin-playtime-preview.sqlite', import.meta.url)))
sqlite.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, display_name TEXT NOT NULL, player_number INTEGER UNIQUE);
  INSERT OR IGNORE INTO members(id,display_name,player_number) VALUES('local-owner-00001','游戏历险记',1);`)
if (!sqlite.prepare('PRAGMA table_info(members)').all().some(row => row.name === 'is_vip')) {
  sqlite.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
}
if (!(sqlite.prepare('PRAGMA table_info(members)').all() as { name: string }[]).some(column => column.name === 'coin_balance')) {
  sqlite.exec('ALTER TABLE members ADD COLUMN coin_balance INTEGER NOT NULL DEFAULT 0')
}
sqlite.exec(`CREATE TABLE IF NOT EXISTS member_coin_transactions (
  member_id TEXT NOT NULL, amount INTEGER NOT NULL, balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL, idempotency_key TEXT NOT NULL, UNIQUE(member_id,idempotency_key))`)
MEMBER_PLAYTIME_SCHEMA.concat(COIN_PLAYTIME_SCHEMA).forEach(sql => sqlite.exec(sql))
if (!sqlite.prepare('PRAGMA table_info(member_playtime_totals)').all().some(row => row.name === 'vip_bonus_ms'))
  sqlite.exec('ALTER TABLE member_playtime_totals ADD COLUMN vip_bonus_ms INTEGER NOT NULL DEFAULT 0')
function prepare(sql: string, values: unknown[] = []): DatabaseStatement {
  return {
    bind: (...next) => prepare(sql, next),
    first: async <T>() => (sqlite.prepare(sql).get(...values as never[]) as T) ?? null,
    all: async <T>() => ({ results: sqlite.prepare(sql).all(...values as never[]) as T[] }),
    run: async () => ({ success: true, meta: { changes: Number(sqlite.prepare(sql).run(...values as never[]).changes) } }),
  }
}
let queue: Promise<unknown> = Promise.resolve()
export const localCoinPlaytimeDb: DatabaseLike = {
  prepare,
  batch: async statements => Promise.all(statements.map(statement => statement.run())),
  transaction: operation => {
    const work = queue.then(async () => {
      sqlite.exec('BEGIN')
      try { const result = await operation(localCoinPlaytimeDb); sqlite.exec('COMMIT'); return result }
      catch (error) { sqlite.exec('ROLLBACK'); throw error }
    })
    queue = work.catch(() => {})
    return work
  },
}
