import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { createHash } from 'node:crypto'
import vm from 'node:vm'
import { protectedRom } from './protected-rom.ts'

test('arcade-ROM route dispatches jzcf private bytes and preserves all existing game branches', async () => {
  const source = readFileSync(new URL('../routes/api.arcade-rom.ts', import.meta.url), 'utf8')
    .replace(/^import .*\r?\n/gm, '').replace('export const Route', 'const Route')
    .replaceAll('import.meta.env.DEV', 'false') + '\nRoute'
  const route = vm.runInNewContext(stripTypeScriptTypes(source), {
    createFileRoute: () => (route: unknown) => route, protectedRom, URL, Uint8Array, atob, Date,
    env: { ROM_ACCESS_SECRET: 'test-only-secret-'.repeat(4) },
    encoded: Buffer.from('tswxp-fixture').toString('base64'),
    dahuaxyEncoded: Buffer.from('dahuaxy-fixture').toString('base64'),
    msaicheEncoded: Buffer.from('msaiche-fixture').toString('base64'),
    jzcfEncoded: readFileSync(new URL('./private/jzcf.base64', import.meta.url), 'utf8'),
  })
  for (const game of ['tswxp', 'dahuaxy', 'msaiche', 'jzcf']) {
    const headers = { Origin: 'https://example.com', 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', 'X-ROM-Game': game }
    const issue = await route.server.handlers.POST({ request: new Request('https://example.com/api/arcade-rom?game=' + game, { method: 'POST', headers }) })
    assert.equal(issue.status, 200)
    const ticket = await issue.json(), cookie = issue.headers.get('set-cookie').split(';')[0]
    const response = await route.server.handlers.GET({ request: new Request('https://example.com' + ticket.url, { headers: { ...headers, Cookie: cookie } }) })
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const bytes = Buffer.from(await response.arrayBuffer())
    if (game === 'jzcf') {
      assert.equal(bytes.length, 1771962)
      assert.equal(createHash('sha256').update(bytes).digest('hex'), '2ee59a4014be3009acf17f9c6f91452203d0a295fc36cbbc7493cf1c6d4a1706')
      const foreign = ticket.url.replace('game=jzcf', 'game=msaiche')
      assert.equal((await route.server.handlers.GET({ request: new Request('https://example.com' + foreign, { headers: { ...headers, Cookie: cookie } }) })).status, 403)
    } else assert.equal(bytes.toString(), game + '-fixture')
  }
})
