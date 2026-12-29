import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import type { SQLInputValue } from 'node:sqlite'
import type { DatabaseLike, DatabaseResult, DatabaseStatement } from './postgres-d1.server'

// Local preview has no Cloudflare bindings. Keep its test pool isolated from
// real accounts while exercising the same SQL transactions as production.
const sqlite = new DatabaseSync(fileURLToPath(new URL('../../tmp/coin-jackpot-preview.sqlite', import.meta.url)))
sqlite.exec(`CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, coin_balance INTEGER NOT NULL, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS member_coin_transactions(member_id TEXT, amount INTEGER, balance_after INTEGER, reason TEXT, idempotency_key TEXT, UNIQUE(member_id, idempotency_key));
  INSERT OR IGNORE INTO members(id,coin_balance,updated_at) VALUES ('local-owner-00001', 1000, NULL);`)
if (!sqlite.prepare('PRAGMA table_info(members)').all().some(row => row.name === 'is_vip')) {
  sqlite.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
}
type LocalStatement = DatabaseStatement & { execute: () => DatabaseResult }
function statement(sql: string, values: SQLInputValue[] = []): LocalStatement {
  const execute = (): DatabaseResult => {
    if (/\bRETURNING\b/i.test(sql)) {
      const results = sqlite.prepare(sql).all(...values)
      return { success: true, meta: { changes: results.length }, results }
    }
    return { success: true, meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }
  }
  return {
    execute, bind: (...args) => statement(sql, args as SQLInputValue[]),
    async first<T>() { return (sqlite.prepare(sql).get(...values) as T | undefined) ?? null },
    async all<T>() { return { results: sqlite.prepare(sql).all(...values) as T[] } },
    async run() { return execute() },
  }
}
export const localJackpotDb: DatabaseLike = {
  prepare: statement,
  async batch(statements) {
    sqlite.exec('BEGIN')
    try {
      const results = statements.map(item => (item as LocalStatement).execute())
      sqlite.exec('COMMIT')
      return results
    } catch (error) { sqlite.exec('ROLLBACK'); throw error }
  },
}
