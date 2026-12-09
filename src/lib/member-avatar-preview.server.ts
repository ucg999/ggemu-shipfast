import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { previewDatabase } from './raiden-preview-database.server'

// The development owner is synthetic and has no row in the member database.
let adapter: ReturnType<typeof previewDatabase> | undefined
export function previewAvatarDatabase() {
  if (!adapter) {
    const dir = join(process.env.LOCALAPPDATA || homedir(), 'ggemu-local-preview')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const db = new DatabaseSync(join(dir, 'preview-owner-avatar.sqlite'))
    db.exec('CREATE TABLE IF NOT EXISTS member_avatars (member_id TEXT PRIMARY KEY, png_base64 TEXT NOT NULL)')
    adapter = previewDatabase(db)
  }
  return adapter
}
