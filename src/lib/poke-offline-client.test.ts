import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

test('arena clean local snapshots survive twenty exits and reopenings without fetching', async () => {
  const storage = new Map<string, string>()
  storage.set('poke-offline-session-v1:a', JSON.stringify({ operationId: crypto.randomUUID(), expectedMember: 'a', baseVersion: 1, baseBalance: 100, balance: 100, state: {}, steps: [], pending: false, expiresAt: Date.now() + 3_600_000 }))
  const source = fs.readFileSync('src/lib/poke-offline-client.ts', 'utf8').replace(/^import .*\r?\n/gm, '').replace('export class PokeOfflineSession', 'class PokeOfflineSession')
  const compiled = ts.transpileModule(source + '\n(globalThis as any).Session = PokeOfflineSession', { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText
  let fetches = 0
  const context: any = { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) }, navigator: { locks: { request: (_: string, __: unknown, fn: Function) => fn({}) } }, Date, crypto, fetch: () => { fetches++; throw Error('unexpected server read') } }
  vm.runInNewContext(compiled, context)
  for (let i = 0; i < 20; i++) {
    const session = new context.Session('a')
    const view = await session.open(); assert.equal(view.balance, 100)
    await session.close()
  }
  assert.equal(fetches, 0)
})
