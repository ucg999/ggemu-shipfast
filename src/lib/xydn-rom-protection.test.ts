import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { protectedRom } from './protected-rom.ts'
import { nativeGameLoadingPlugin } from '../../scripts/native-game-loading.mjs'

const env = { ROM_ACCESS_SECRET: 'x'.repeat(64) }, now = 1000000
const request = (path: string, method = 'GET', extra = {}) => new Request('https://example.com' + path, {
  method, headers: { Origin: 'https://example.com', 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', 'X-ROM-Game': 'xydn', ...extra },
})
test('XYDN only delivers with its own fresh session ticket and never caches ROM responses', async () => {
  let reads = 0
  const load = () => { reads++; return new Uint8Array([1, 2, 3]) }
  const grant = await protectedRom(request('/api/arcade-rom?game=xydn', 'POST'), env, load, now, 'xydn')
  const { url } = await grant.json(), cookie = grant.headers.get('set-cookie')!.split(';')[0]
  for (const headers of [{}, { Cookie: 'ucg_rom_session=other' }, { Cookie: cookie, 'Sec-Fetch-Mode': 'navigate' }, { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await protectedRom(request(url, 'GET', headers), env, load, now, 'xydn')).status, 403)
  }
  assert.equal((await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now + 120001, 'xydn')).status, 403)
  assert.equal((await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now, 'cjddzsp')).status, 403)
  assert.equal((await protectedRom(request('/arcade-xydn/xydn.zip'), env, load, now, 'xydn')).status, 404)
  assert.equal(reads, 0)
  const rom = await protectedRom(request(url, 'GET', { Cookie: cookie }), env, load, now, 'xydn')
  assert.equal(rom.status, 200)
  assert.equal(rom.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual([...new Uint8Array(await rom.arrayBuffer())], [1, 2, 3])
})
test('XYDN ROM stays out of public files and browser persistent caches', () => {
  assert.equal(readdirSync('public/arcade-xydn').some(name => /\.(zip|base64)$/i.test(name)), false)
  assert.match(readFileSync('src/routes/api.arcade-rom.ts', 'utf8'), /private\/xydn\.encrypted\.base64\?raw/)
  assert.doesNotMatch(readFileSync('public/arcade-xydn/core-loader.js', 'utf8'), /xydn\.zip|arcade-rom/)
})
test('development source and filesystem URLs cannot expose the private XYDN ROM', async () => {
  let middleware: Function
  nativeGameLoadingPlugin().configureServer({ config: { publicDir: 'public' }, middlewares: { use(fn: Function) { middleware = fn } } })
  for (const url of ['/src/lib/private/xydn.base64?raw', '/src/lib/private/xydn.encrypted.base64?raw', '/@fs/E:/game/ggemu-shipfast/src/lib/private/xydn.base64?raw', '/src/lib/private%2Fxydn.base64', '/arcade-xydn/xydn.zip']) {
    let passed = false, ended = false
    const res = { statusCode: 200, setHeader() {}, end() { ended = true } }
    await middleware!({ method: 'GET', url }, res, () => { passed = true })
    assert.equal(res.statusCode, 404); assert.equal(ended, true); assert.equal(passed, false)
  }
})
