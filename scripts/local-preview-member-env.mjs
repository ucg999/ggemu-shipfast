import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

function localMemberEnv() {
  const dir = join(process.env.LOCALAPPDATA || homedir(), 'ggemu-local-preview')
  const config = join(dir, 'mail.json')
  if (!existsSync(config)) return {}
  if (process.env.VPS_ENV === 'production') throw Error('Local preview requires an isolated database')
  const { recipient, sender, keyFile } = JSON.parse(readFileSync(config, 'utf8'))
  if (!recipient || !sender || !keyFile) throw Error('Incomplete local email preview configuration')
  const filename = join(dir, 'email-login.sqlite')
  if (!existsSync(filename)) throw Error('Local member database must be initialized first')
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
