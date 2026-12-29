import { existsSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setupPreviewVipPlaytime } from './preview-vip-playtime.mjs'
import { COIN_PLAYTIME_SCHEMA } from '../src/lib/coin-playtime-rankings.server.ts'

function localMemberEnv() {
  const dir = join(process.env.LOCALAPPDATA || homedir(), 'ggemu-local-preview')
  if (process.env.LOCAL_VIP_PREVIEW === '1' && !process.env.VPS_ENV) {
    process.env.TEST_DB_PATH = join(process.cwd(), 'tmp/vip-check/preview.sqlite')
    const preview = new DatabaseSync(process.env.TEST_DB_PATH)
    try {
      setupPreviewVipPlaytime(preview)
      for (const sql of COIN_PLAYTIME_SCHEMA) preview.exec(sql)
    } finally { preview.close() }
    const require = createRequire(join(process.cwd(), 'package.json'))
    return { LOCAL_PREVIEW_MEMBER_DB: require('./scripts/vps/environment.ts').env.LEADERBOARD_DB }
  }
  const config = join(dir, 'mail.json')
  if (!existsSync(config)) return {}
  if (process.env.VPS_ENV === 'production') throw Error('Local preview requires an isolated database')
  const { recipient, sender, keyFile } = JSON.parse(readFileSync(config, 'utf8'))
  if (!recipient || !sender || !keyFile) throw Error('Incomplete local email preview configuration')
  const filename = join(dir, 'email-login.sqlite')
  if (!existsSync(filename)) throw Error('Local member database must be initialized first')
  const preview = new DatabaseSync(filename)
  try {
    if (!preview.prepare('PRAGMA table_info(members)').all().some(row => row.name === 'is_vip'))
      preview.exec('ALTER TABLE members ADD COLUMN is_vip INTEGER NOT NULL DEFAULT 0')
    if (!preview.prepare('PRAGMA table_info(member_daily_transfers)').all().some(row => row.name === 'vip_to_member'))
      preview.exec('ALTER TABLE member_daily_transfers ADD COLUMN vip_to_member INTEGER NOT NULL DEFAULT 0')
    setupPreviewVipPlaytime(preview)
  } finally { preview.close() }
  process.env.TEST_DB_PATH = filename
  const require = createRequire(join(process.cwd(), 'package.json'))
  const { env: sqlite } = require('./scripts/vps/environment.ts')
  return {
    LOCAL_PREVIEW_MEMBER_DB: sqlite.LEADERBOARD_DB,
    LOCAL_PREVIEW_MAIL_TO: recipient.trim().toLowerCase(),
    RESEND_API_KEY: readFileSync(keyFile, 'utf8').trim(),
    MEMBER_RECOVERY_FROM: sender,
  }
}

export const env = localMemberEnv()
