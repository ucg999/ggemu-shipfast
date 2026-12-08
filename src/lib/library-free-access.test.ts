import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import ts from 'typescript'

function setup(route: string, signedIn: boolean) {
  const sqlite = new DatabaseSync(':memory:')
  for (const file of ['0029_game_library_collections.sql', '0033_secure_library_downloads.sql', '0024_gb_cartridge_collections.sql']) sqlite.exec(readFileSync(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'))
  sqlite.exec('CREATE TABLE member_fc_cartridges(member_id TEXT, cartridge_id TEXT, collected_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(member_id,cartridge_id))')
  const statement = (sql: string, values: any[] = []): any => ({
    bind: (...args: any[]) => statement(sql, args),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...values).changes) } }),
  })
  const db = { prepare: statement, batch: async (queries: any[]) => { sqlite.exec('BEGIN');try { const result = await Promise.all(queries.map(q => q.run()));sqlite.exec('COMMIT');return result } catch (error) { sqlite.exec('ROLLBACK');throw error } } }
  const member = signedIn ? { id: 'member-1', coin_balance: 0 } : null
  const deps: Record<string, any> = {
    '#/lib/library-collection-price': { GUEST_LIBRARY_COLLECTION_PRICE: 0 },
    '@tanstack/react-router': { createFileRoute: () => (config: any) => config },
    '#/lib/library-downloads.server': { getLibraryDownloadUrl: (platform: string, id: string) => ['psp', 'switch'].includes(platform) && id === 'valid-game' ? 'https://example.com/game' : '' },
    '#/lib/edge-ranking-cache.server': { cachedPublicRanking: (_key: string, _time: number, load: () => any) => load() },
    '#/lib/member-auth.server': {
      assertSameOrigin: () => {}, getMemberFromRequest: async () => member,
      jsonError: (error: string, status = 400) => Response.json({ error }, { status }),
      leaderboardDb: () => db, toMemberView: (value: any) => value,
      memberDb: () => ({ prepare: (sql: string) => { assert.ok(sql.startsWith('SELECT'), 'Free collections must never mutate the wallet');return { bind: () => ({ first: async () => member }) } } }),
    },
  }
  const source = readFileSync(new URL(`../routes/${route}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports: any = {}
  new Function('require', 'exports', compiled)((id: string) => { assert.ok(deps[id], id);return deps[id] }, exports)
  return { handlers: exports.Route.server.handlers, sqlite }
}

for (const platform of ['psp', 'switch', 'fc', 'gb']) {
  for (const signedIn of [false, true]) test(`${platform}: ${signedIn ? 'zero-coin member collects free with records' : 'guest collects free with records'}`, async () => {
    const cartridges = platform === 'fc' || platform === 'gb'
    const { handlers, sqlite } = setup(cartridges ? `api.${platform}-cartridges.ts` : 'api.library-collections.ts', signedIn)
    const id = platform === 'fc' ? 'lode-runner' : platform === 'gb' ? 'pokemon-gold' : 'valid-game'
    const guestId = 'guest-browser-12345678'
    const body = cartridges ? { cartridgeId: id, guestId } : { platform, gameId: id, guestId }
    for (let n = 0; n < 2; n++) {
      const response = await handlers.POST({ request: new Request('https://site.test/api', { method: 'POST', body: JSON.stringify(body) }) })
      assert.equal(response.status, 200)
    }
    const table = cartridges ? `member_${platform}_cartridges` : 'game_library_collections'
    assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n, 1)
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM game_library_collection_events').get()!.n, 2)
    if (cartridges) sqlite.exec(`UPDATE ${table} SET collected_at='2000-01-01'`)
    const response = await handlers.GET({ request: new Request(`https://site.test/api?guestId=${guestId}&platform=${platform}&gameId=${id}`) })
    const result = await response.json()
    if (cartridges) { assert.deepEqual(result.owned, [id]);assert.equal(result.collectionCounts[id], 2) }
    else { assert.equal(result.collected, true);assert.equal(result.downloadUrl, 'https://example.com/game');assert.equal(result.count, 2) }
    const invalid = await handlers.POST({ request: new Request('https://site.test/api', { method: 'POST', body: JSON.stringify({ ...body, cartridgeId: 'invalid', gameId: 'invalid' }) }) })
    assert.equal(invalid.status, 400)
    sqlite.close()
  })
}
