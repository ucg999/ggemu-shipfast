import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseLike } from './postgres-d1.server.ts'
import { previewDatabase } from './raiden-preview-database.server.ts'
let sqlite: DatabaseSync | undefined
let adapter: DatabaseLike | undefined
export function localCheckinDatabase(memberId: string) {
  if (!sqlite) {
    mkdirSync(join(process.cwd(), 'tmp'), { recursive: true })
    sqlite = new DatabaseSync(
      join(process.cwd(), 'tmp', 'account-checkin-preview.sqlite'),
    )
    sqlite.exec('CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY)')
  }
  sqlite.prepare('INSERT OR IGNORE INTO members(id) VALUES(?)').run(memberId)
  return (adapter ??= previewDatabase(sqlite))
}
