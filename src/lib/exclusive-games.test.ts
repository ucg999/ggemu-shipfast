import test from 'node:test'
import assert from 'node:assert/strict'
import { exclusiveQueries, isExclusiveGame, isExclusivePath, yakyukenGame, yakyukenPath } from './exclusive-games.ts'
import { hourlyApiResponse } from './hourly-api-cache.server.ts'

test('local PS1 disc stays exclusive without adding an upstream query', () => {
  assert.ok(isExclusiveGame(yakyukenGame))
  assert.ok(isExclusiveGame(yakyukenGame.name))
  assert.ok(isExclusivePath(yakyukenPath + 'EBOOT.PBP'))
  assert.ok(isExclusivePath('/zh-CN/games/' + yakyukenGame.url_slug))
  assert.ok(!exclusiveQueries.some(query => query.includes('yakyuken')))
})

test('VIP games match localized names, canonical IDs, and direct play URLs', () => {
  for (const [id, slug, alias] of [
    ['6aa523cd44df121bb82414d1', 'wiggie-waggie-arcade-1994', '美女弹珠打砖块'],
    ['6a8fd99f407b36a9717cbf69', 'wow-new-fantasia-arcade-2002', '美女天蠶變'],
    ['6a8fd92d407b36a9717cbf4c', 'excelsior-arcade-1995', '美女打砖'],
  ]) {
    assert.ok(isExclusiveGame({ name: 'localized', _id: id }))
    assert.ok(isExclusiveGame({ url_slug: slug.toUpperCase() }))
    assert.ok(isExclusiveGame({ original_name: alias }))
    assert.ok(isExclusivePath('/zh-CN/games/' + id))
    assert.ok(isExclusivePath('/en/games/' + slug + '/play/'))
  }
  assert.ok(isExclusivePath('/zh-CN/platform/coin'))
  assert.ok(isExclusivePath('/zh-CN/games/%77iggie-waggie-arcade-1994/play'))
  assert.equal(isExclusivePath('/zh-CN/platform/mahjong'), false)
  assert.equal(isExclusiveGame('shu-zi-le-yuan-html5-2008'), false)
})

test('download permissions are checked again for the same session after revocation', async () => {
  const request = new Request('https://test.local/api/member?action=ggemu-download&game=excelsior-arcade-1995')
  await hourlyApiResponse(request, async () => Response.json({ url: 'granted' }))
  const revoked = await hourlyApiResponse(request, async () => Response.json({ error: 'vip_required' }, { status: 403 }))
  assert.equal(revoked.status, 403)
})
