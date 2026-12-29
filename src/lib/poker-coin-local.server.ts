import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { POKER_COIN_SCHEMA, type PokerStore, type PokerSql } from './poker-coin-store.ts'

const db = new DatabaseSync(fileURLToPath(new URL('../../tmp/poker-coin-preview.sqlite', import.meta.url)))
db.exec(`CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, display_name TEXT NOT NULL, coin_balance INTEGER NOT NULL, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS member_coin_transactions(member_id TEXT, amount INTEGER, balance_after INTEGER, reason TEXT, idempotency_key TEXT, UNIQUE(member_id,idempotency_key));
  INSERT OR IGNORE INTO members(id,display_name,coin_balance,updated_at) VALUES ('local-owner-00001','本地测试玩家',1000,NULL);`)
if (!db.prepare('PRAGMA table_info(members)').all().some(row => row.name === 'is_vip')) {
  db.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
}
for (const statement of POKER_COIN_SCHEMA) db.exec(statement)
const columns = db.prepare('PRAGMA table_info(poker_king_sessions)').all().map(row => row.name)
if (!columns.includes('credit_coins')) db.exec('ALTER TABLE poker_king_sessions ADD COLUMN credit_coins INTEGER NOT NULL DEFAULT 0')
if (!columns.includes('credit_enabled')) db.exec('ALTER TABLE poker_king_sessions ADD COLUMN credit_enabled INTEGER NOT NULL DEFAULT 0')
if (!columns.includes('return_to_browser')) db.exec('ALTER TABLE poker_king_sessions ADD COLUMN return_to_browser INTEGER NOT NULL DEFAULT 0')
if (!columns.includes('offline_visit_id')) db.exec('ALTER TABLE poker_king_sessions ADD COLUMN offline_visit_id TEXT')
if (!columns.includes('visit_net_coins')) db.exec('ALTER TABLE poker_king_sessions ADD COLUMN visit_net_coins INTEGER NOT NULL DEFAULT 0')
const sql: PokerSql = { query: async (query, values = []) => {
  const statement = db.prepare(query.replace(/ FOR UPDATE\b/g, ''))
  const params = Object.fromEntries(values.map((value, i) => [String(i + 1), value])) as Record<string, any>
  return { rows: statement.columns().length ? statement.all(params) : (statement.run(params), []) }
} }
let queue: Promise<unknown> = Promise.resolve()
export const localPokerStore: PokerStore = { ...sql, transaction(run) {
  const result = queue.then(async () => {
    db.exec('BEGIN')
    try { const value = await run(sql); db.exec('COMMIT'); return value }
    catch (error) { db.exec('ROLLBACK'); throw error }
  })
  queue = result.catch(() => {})
  return result
} }
