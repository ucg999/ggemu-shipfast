import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { POKE_CLEANUP_CRON, runPokeMaintenance } from './poke-arena-maintenance.ts'
import type { DatabaseLike } from './postgres-d1.server.ts'

const db = {} as DatabaseLike
test('daily maintenance stops on an empty or partial batch and caps large backlogs', async () => {
  assert.deepEqual(await runPokeMaintenance(db, async () => 0), { compacted: 0, batches: 1, limitReached: false })
  let calls = 0
  const result = await runPokeMaintenance(db, async (database, limit) => {
    assert.equal(database, db);assert.equal(limit, 50)
    return ++calls === 3 ? 17 : 50
  })
  assert.deepEqual(result, { compacted: 117, batches: 3, limitReached: false })
  calls = 0
  assert.deepEqual(await runPokeMaintenance(db, async () => { calls++;return 50 }), { compacted: 500, batches: 10, limitReached: true })
  assert.equal(calls, 10)
  await assert.rejects(runPokeMaintenance(db, async () => { throw new Error('database unavailable') }), /database unavailable/)
})

test('worker retains the website fetch handler and invokes only its daily cleanup schedule', async () => {
  const calls: unknown[][] = []
  const fetch = (...args: unknown[]) => { calls.push(args); return new Response('website') }
  let runs = 0
  const source = readFileSync(new URL('../worker.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports: any = {}
  new Function('require', 'exports', code)((id: string) => {
    if (id === '@tanstack/react-start/server-entry') return { __esModule: true, default: { fetch } }
    if (id === './lib/poke-arena-maintenance') return { POKE_CLEANUP_CRON, runPokeMaintenance: async (database: DatabaseLike) => { assert.equal(database, db);runs++;return { compacted: 0 } } }
    if (id === './lib/member-auth.server') return { memberDb: () => db }
    if (id === './lib/coin-playtime-rewards.server') return { COIN_PLAYTIME_REWARD_CRON: '0 17 * * *', settleCoinPlaytimeDays: async () => { throw new Error('Unrelated reward schedule must not run') } }
    throw new Error(id)
  }, exports)
  const request = new Request('https://example.com/zh-CN/poke-arena')
  const env = {}, context = {}
  assert.equal(await (await exports.default.fetch(request, env, context)).text(), 'website')
  assert.deepEqual(calls[0], [request, env, context])
  for (const method of ['GET', 'HEAD']) {
    const response = await exports.default.fetch(new Request('https://example.com/?from=test', { method }), env, context)
    assert.equal(response.status, 301)
    assert.equal(response.headers.get('location'), '/zh-CN?from=test')
  }
  assert.equal(calls.length, 1)
  await exports.default.fetch(new Request('https://example.com/', { method: 'POST' }), env, context)
  assert.equal(calls.length, 2)
  await exports.default.scheduled({ cron: 'other' }, {})
  assert.equal(runs, 0)
  await assert.rejects(exports.default.scheduled({ cron: POKE_CLEANUP_CRON }, {}), /binding missing/)
  await exports.default.scheduled({ cron: POKE_CLEANUP_CRON }, { LEADERBOARD_DB: db })
  assert.equal(runs, 1)
  const config = JSON.parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'))
  assert.equal(config.main, 'src/worker.ts')
  assert.ok(config.triggers.crons.includes(POKE_CLEANUP_CRON))
  assert.equal(new Date('2026-11-01T20:00:00Z').toLocaleString('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', hourCycle: 'h23' }), '04')
})
