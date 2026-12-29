// Admin-only command. Credentials come from the server environment, never the browser.
// node scripts/member-vip.mjs 00001 status|on|off [--preview]
import { postgresDatabase, closeProductionDatabaseClients } from '../src/lib/postgres-d1.server.ts'
import { previewDatabase } from '../src/lib/raiden-preview-database.server.ts'
import { creditVipReward } from '../src/lib/member-vip-reward.server.ts'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { setupPreviewVipPlaytime } from './preview-vip-playtime.mjs'

const [id, action = 'status', flag, ...extra] = process.argv.slice(2)
if (!/^[0-9]{1,5}$/.test(id ?? '') || !Number(id) || !['status','on','off'].includes(action)
  || (flag && flag !== '--preview') || extra.length) {
  throw Error('用法 node scripts/member-vip.mjs 玩家ID status|on|off [--preview]')
}

const number = Number(id)
const preview = flag === '--preview'
const columns = 'id,player_number,display_name,is_vip' + (preview ? '' : ',vip_until_ms')

async function manageVip(db) {
  return db.transaction(async tx => {
    const statement = action === 'status'
      ? tx.prepare(`SELECT ${columns} FROM members WHERE player_number=?`).bind(number)
      : tx.prepare(`UPDATE members SET is_vip=?,${preview ? "" : "vip_until_ms=NULL,"}updated_at=CURRENT_TIMESTAMP WHERE player_number=? RETURNING ${columns}`)
          .bind(Number(action === 'on'), number)
    const { results } = await statement.all()
    if (results.length !== 1) throw Error('玩家 ID 不存在或不唯一，未更改账号')
    const [row] = results
    // Also cover upgrades after today's scheduled payout, even for offline players.
    const reward = action === 'on' ? await creditVipReward(tx, row.id) : null
    return {
      playerId: String(row.player_number).padStart(5,'0'), nickname: row.display_name, isVip: row.is_vip === 1 && (row.vip_until_ms == null || Number(row.vip_until_ms) > Date.now()),
      ...(row.vip_until_ms != null && { expiresAt: new Date(Number(row.vip_until_ms)).toISOString() }),
      ...(reward && { dailyRewardPaidNow: reward.paid }),
    }
  })
}

if (flag === '--preview') {
  if (process.env.VPS_ENV) throw Error('仅本地开发环境可使用预览库')
  const path = fileURLToPath(new URL('../tmp/vip-check/preview.sqlite', import.meta.url))
  const db = new DatabaseSync(path)
  try {
    setupPreviewVipPlaytime(db)
    console.log(await manageVip(previewDatabase(db)))
  }
  finally { db.close() }
} else {
  const url = process.env.SUPABASE_DATABASE_URL
  if (!url) throw Error('请在已配置会员数据库的服务器环境中操作，或加 --preview 操作独立预览库')
  try { console.log(await manageVip(postgresDatabase(url))) }
  finally { await closeProductionDatabaseClients() }
}
