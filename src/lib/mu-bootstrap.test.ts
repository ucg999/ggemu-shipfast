import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { injectMuBootstrap } from './mu-bootstrap.ts'

for (const scope of ['guest', 'local-preview', 'account-scope']) {
  for (const src of ['profile.js', 'profile.js?v=bank1', 'profile.js?v=next&cache=2']) {
    test(`MU initializes ${scope} before ${src}`, () => {
      const tag = `<script src="${src}"></script>`
      const result = injectMuBootstrap(`<html>${tag}</html>`, `<script>window.muAccount=${JSON.stringify(scope)}</script>`)
      assert.ok(result.indexOf('window.muAccount') < result.indexOf(src))
      assert.ok(result.includes(tag))
      const context = { window: {} as { muAccount?: string } }
      vm.runInNewContext(result.match(/<script>(.*?)<\/script>/)![1], context)
      assert.equal(context.window.muAccount, scope)
    })
  }
}
test('missing profile fails explicitly instead of returning a black game page', () => {
  assert.throws(() => injectMuBootstrap('<html></html>', '<script></script>'), /profile script missing/)
})
