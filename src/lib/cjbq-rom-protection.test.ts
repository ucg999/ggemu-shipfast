import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { protectedRom } from './protected-rom.ts'
import { nativeGameLoadingPlugin } from '../../scripts/native-game-loading.mjs'

const env = { ROM_ACCESS_SECRET: 'x'.repeat(64) }, now = 1000000
const request = (path: string, method = 'GET', extra = {}) => new Request('https://example.com' + path, {
  method, headers: { Origin: 'https://example.com', 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', 'X-ROM-Game': 'cjbq', ...extra },
})
test('CJBQ only delivers with its own fresh session ticket and never caches ROM responses', async () => {
  let reads = 0
  const load = () => { reads++; return new Uint8Array([1, 2, 3]) }
  const grant = await protectedRom(request('/api/arcade-rom?game=cjbq', 'POST'), env, load, now, 'cjbq')
  const { url } = await grant.json(), cookie = grant.headers.get('set-cookie')!.split(';')[0]
  for (const headers of [{}, { Cookie: 'ucg_rom_session=other' }, { Cookie: cookie, 'Sec-Fetch-Mode': 'navigate' }, { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await protectedRom(request(url, 'GET', headers), env, load, now, 'cjbq')).status, 403)
  }
  assert.equal((await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now + 120001, 'cjbq')).status, 403)
  assert.equal((await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now, 'cjddzsp')).status, 403)
  assert.equal((await protectedRom(request('/arcade-cjbq/cjbq.zip'), env, load, now, 'cjbq')).status, 404)
  assert.equal(reads, 0)
  const rom = await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now, 'cjbq')
  assert.equal(rom.status, 200)
  assert.equal(rom.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual([...new Uint8Array(await rom.arrayBuffer())], [1, 2, 3])
})
test('CJBQ ROM stays out of public files and browser persistent caches', () => {
  assert.equal(readdirSync('public/arcade-cjbq').some(name => /\.(zip|base64)$/i.test(name)), false)
  assert.match(readFileSync('src/routes/api.arcade-rom.ts', 'utf8'), /private\/cjbq\.encrypted\.base64\?raw/)
  assert.doesNotMatch(readFileSync('public/arcade-cjbq/core-loader.js', 'utf8'), /cjbq\.zip|arcade-rom/)
})
test('development source and filesystem URLs cannot expose the private CJBQ ROM', async () => {
  let middleware: Function
  nativeGameLoadingPlugin().configureServer({ config: { publicDir: 'public' }, middlewares: { use(fn: Function) { middleware = fn } } })
  for (const url of ['/src/lib/private/cjbq.base64?raw', '/src/lib/private/cjbq.encrypted.base64?raw', '/@fs/E:/game/ggemu-shipfast/src/lib/private/cjbq.base64?raw', '/src/lib/private%2Fcjbq.base64', '/arcade-cjbq/cjbq.zip']) {
    let passed = false, ended = false
    const res = { statusCode: 200, setHeader() {}, end() { ended = true } }
    await middleware!({ method: 'GET', url }, res, () => { passed = true })
    assert.equal(res.statusCode, 404); assert.equal(ended, true); assert.equal(passed, false)
  }
})
