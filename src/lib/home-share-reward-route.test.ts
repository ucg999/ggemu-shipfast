import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { DatabaseSync } from 'node:sqlite'
import { ensureHomeShareSchema } from './home-share-schema.server.ts'

function handler(options: { member?: object; cleanupFails?: boolean; schemaFails?: boolean; queryFails?: boolean } = {}) {
  const calls: string[] = []
  const db = { prepare(sql: string) {
    calls.push(sql)
    return { bind() { return this }, async run() { if (options.cleanupFails) throw Error('cleanup unavailable'); return { meta: { changes: 0 } } }, async first() { if (options.queryFails) throw Error('read unavailable'); return null } }
  } }
  const source = readFileSync(new URL('../routes/api.home-share-reward.ts', import.meta.url), 'utf8').replace(/^import .*$/gm, '')
  const exports: any = {}
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, createFileRoute: () => (config: unknown) => config,
    MAX_MEMBER_COIN_BALANCE: 999999, Response, URL, Intl, Date, crypto,
    console: { warn() {}, error() {} }, assertSameOrigin() {},
    getMemberFromRequest: async () => options.member ?? null, memberDb: () => db,
    ensureHomeShareSchema: async () => { calls.push('schema'); if (options.schemaFails) throw Error('migration unavailable') },
    cachedPublicRanking: async (_key: string, _ttl: number, load: () => unknown) => load(),
    jsonError: (error: string, status: number) => Response.json({ error }, { status }),
  })
  return { calls, post: (data: object, cookie = '') => exports.Route.server.handlers.POST({ request: new Request('https://ucg999.com/api/home-share-reward', { method: 'POST', headers: { cookie }, body: JSON.stringify(data) }) }) }
}

test('ordinary anonymous homepage claim avoids schema, cleanup and reward queries', async () => {
  const h = handler({ schemaFails: true, cleanupFails: true })
  const r = await h.post({ action: 'claim' })
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { awarded: 0, pending: false })
  assert.equal(r.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(h.calls, [])
})
test('invalid actions, share targets and visit tokens do not touch database', async () => {
  const h = handler()
  for (const data of [{ action: 'wrong' }, { action: 'create', target: 'wrong' }, { action: 'visit', token: 'wrong' }]) assert.equal((await h.post(data)).status, 400)
  assert.deepEqual(h.calls, [])
})
test('schema migration precedes cleanup and valid missing-link lookup; cleanup failure is nonfatal', async () => {
  const h = handler({ cleanupFails: true })
  assert.equal((await h.post({ action: 'visit', token: '0'.repeat(32) })).status, 410)
  assert.equal(h.calls[0], 'schema')
  assert.match(h.calls[1], /^DELETE/)
  assert.match(h.calls[2], /^SELECT/)
})
test('asynchronous share lookup rejection stays in route error handling', async () => {
  const h = handler({ queryFails: true })
  assert.equal((await h.post({ action: 'claim' }, 'ucg_share_owner=owner')).status, 500)
})
test('failed migration retries rather than caching failure forever', async () => {
  const h = handler({ schemaFails: true })
  for (let i = 0; i < 2; i++) assert.equal((await h.post({ action: 'visit', token: '0'.repeat(32) })).status, 500)
  assert.deepEqual(h.calls, ['schema', 'schema'])
})
test('SQLite schema stores and expires 13-digit milliseconds while preserving unexpired rows', async () => {
  const sqlite = new DatabaseSync(':memory:')
  const db: any = { prepare(sql: string) { return { async run() { sqlite.exec(sql) } } } }
  await ensureHomeShareSchema(db)
  await ensureHomeShareSchema(db)
  const now = Date.UTC(2026, 11, 8)
  sqlite.prepare('INSERT INTO homepage_share_links(token,owner_hash,creator_ip_hash,share_day,created_at_ms) VALUES(?,?,?,?,?)').run('kept', 'owner', 'ip', '2026-12-08', now)
  sqlite.prepare('DELETE FROM homepage_share_links WHERE created_at_ms < ?').run(now - 172800000)
  assert.equal((sqlite.prepare('SELECT created_at_ms FROM homepage_share_links').get() as any).created_at_ms, now)
  sqlite.close()
})

test('PostgreSQL widens all timestamp columns in one transaction and skips already migrated columns', async () => {
  for (const migrated of [false, true]) {
    const statements: string[] = []
    let commits = 0
    const db: any = {
      transaction: async (operation: (connection: unknown) => Promise<void>) => { await operation(db); commits++ },
      prepare(sql: string) {
        statements.push(sql)
        return { bind() { return this }, async first() { return sql.includes('information_schema') ? { data_type: migrated ? 'bigint' : 'integer' } : { relrowsecurity: true } }, async run() {} }
      },
    }
    await ensureHomeShareSchema(db)
    assert.equal(commits, 1)
    const alters = statements.filter(sql => sql.includes('ALTER COLUMN'))
    assert.equal(alters.length, migrated ? 0 : 3)
    for (const sql of alters) assert.match(sql, /TYPE BIGINT$/)
    assert.ok(!statements.some(sql => sql.includes('ENABLE ROW LEVEL SECURITY')))
  }
})
