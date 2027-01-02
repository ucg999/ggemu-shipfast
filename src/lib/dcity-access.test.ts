import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkDcityAccount, isDcityRequest } from './dcity-access.server.ts'

test('Dcity requires the website session for launch, hosting, joining and cashout', async () => {
  for (const path of ['/zh-CN/games/coin-dcity/play', '/arcade-dcity/duo.html', '/api/dcity', '/api/dcity/room/create', '/api/dcity/room/join', '/api/dcity/signal', '/api/dcity/cashout','/api/ylwq/index.html','/api/ylwq/data/fish.zip','/api/ylwq/offline']) {
    assert.ok(isDcityRequest(path))
    const req = new Request('https://ucg999.com' + path + '?local=1&guest=1&seat=2&memberId=11')
    const guest = await checkDcityAccount(req, async () => null)
    assert.equal(guest?.status, 401)
    assert.match(guest?.headers.get('cache-control') || '', /no-store/)
    assert.equal(await checkDcityAccount(req, async () => ({ id: 'ordinary-user' })), null)
    assert.equal((await checkDcityAccount(req, async () => { throw Error('offline') }))?.status, 503)
  }
})
test('Dcity rules do not affect other games or login', () => {
  for (const path of ['/api/mu/signal', '/api/member', '/api/dcity2', '/zh-CN/games/other/play', '/arcade-mjelctrb/index.html']) assert.equal(isDcityRequest(path), false)
})
