import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'

test('the FC website boot wrapper runs Dragon Ball and the original Mapper 0 cartridges with Zapper input', () => {
  let frames = 0
  let ready = 0
  const toasts: string[] = []
  const sandbox = createContext({
    console,
    navigator: { userAgent: '', maxTouchPoints: 0 },
    document: {
      hidden: false,
      createElement: () => ({
        getContext: () => ({
          getImageData: () => ({ data: new Uint8ClampedArray(256 * 240 * 4) }),
          putImageData: () => { frames++ },
        }),
      }),
    },
  })
  sandbox.window = sandbox
  for (const file of ['jsnes.min.js', 'core.js']) {
    runInContext(readFileSync(new URL(`../../public/fc-player/assets/${file}`, import.meta.url), 'utf8'), sandbox)
  }
  for (const gameId of ['dragon-ball-shenlong-no-nazo', 'donkey-kong', 'lode-runner', 'tennis', 'pinball', 'duck-hunt']) {
    const rom = readFileSync(new URL(`../../public/fc-player/assets/${gameId}.nes`, import.meta.url))
    sandbox.GGEMU_CORE.boot(rom, {
      gameId,
      toast: (text: string) => toasts.push(text),
      onReady: () => { ready++ },
    })
    for (let i = 0; i < 180; i++) sandbox.GGEMU_CORE.tick()
    assert.equal(sandbox.GGEMU_CORE.isZapperGame(), gameId === 'duck-hunt')
    assert.equal(sandbox.GGEMU_CORE.setZapper(128, 120, true), gameId === 'duck-hunt')
    assert.equal(sandbox.GGEMU_CORE.setZapper(128, 120, false), gameId === 'duck-hunt')
    sandbox.GGEMU_CORE.setButton('start', true)
    sandbox.GGEMU_CORE.tick()
    sandbox.GGEMU_CORE.setButton('start', false)
  }
  assert.equal(ready, 6)
  assert.equal(frames, 1086)
  assert.deepEqual(toasts, [])
})
