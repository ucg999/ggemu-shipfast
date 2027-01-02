import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const assets = new URL('../../public/arcade-online/captcomm/assets/', import.meta.url)

test('inactive companions release their own ports and leave all four human choices playable', () => {
  const source = readFileSync(new URL('companion.js', assets), 'utf8')
  const api = runInNewContext(source + '\nwindow.ARCADE_COMPANION', {
    window: { UcgCompanionGate: { allow: () => false } },
  })
  for (let human = 1; human <= 4; human++) {
    const bus = { dips8: [0, 0], in1: 65535, in2: 255, in3: 255, system8: 255, read8: () => 0, read16: () => 0 }
    const machine = { bus, companionState: api.makeState() }
    machine.companionState.humanSlot = human
    api.applySlot(machine, human, 17, true) // right, attack, start
    const expected = { ...bus }
    for (let slot = 1; slot <= 4; slot++) {
      if (slot !== human) api.applySlot(machine, slot, 34, true)
    }
    api.tick(machine)
    assert.deepEqual(bus, expected, 'human port ' + human)
  }
})

test('touch gestures are blocked on the screen but taps can activate the character dialog', () => {
  const source = readFileSync(new URL('app.js', assets), 'utf8')
  const gestures = source.slice(source.indexOf('function lockPageGestures()'), source.indexOf('function bindFunctions()'))
  const listeners = new Map<string, (event: unknown) => void>()
  const zone = { addEventListener: listeners.set.bind(listeners) }
  const button = { closest: (selector: string) => selector === 'button' }
  runInNewContext(gestures + '\nlockPageGestures()', {
    document: { addEventListener() {}, querySelectorAll: () => [zone] },
    characterPanel: { contains: (target: unknown) => target === button },
  })
  function blocked(type: string, target: unknown) {
    let prevented = false
    listeners.get(type)!({ target, preventDefault() { prevented = true } })
    return prevented
  }
  for (const type of ['touchstart', 'touchend']) {
    assert.equal(blocked(type, button), false)
    assert.equal(blocked(type, zone), true)
  }
  assert.equal(blocked('dblclick', button), true)
})
