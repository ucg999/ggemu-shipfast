import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

test('legacy CPU states recover only unambiguous ARM or Thumb modes', () => {
  const context = vm.createContext({ ARMCoreArm: class {}, ARMCoreThumb: class {} })
  vm.runInContext(readFileSync(new URL('../../public/gba-web-player/core/core.js', import.meta.url), 'utf8') + '\nthis.CPU=ARMCore;', context)
  const cpu = new context.CPU()
  cpu.irq = { clear() {} }
  cpu.resetCPU(0)
  for (const [pc, savedMode, before, expected] of [
    [0x1c, undefined, 1, 0],
    [0x08001002, undefined, 0, 1],
    [0x08001004, undefined, 1, 1],
    [0x08001004, undefined, 0, 0],
    [0x1c, 1, 0, 1],
    [0x08001002, 0, 1, 0],
  ]) {
    const state = cpu.freeze()
    state.gprs[15] = pc
    if (savedMode === undefined) delete state.execMode
    else state.execMode = savedMode
    cpu.switchExecMode(before)
    cpu.defrost(state)
    assert.equal(cpu.execMode, expected)
    assert.equal(cpu.instructionWidth, expected ? 2 : 4)
    assert.equal(cpu.loadInstruction, expected ? cpu.loadInstructionThumb : cpu.loadInstructionArm)
    assert.equal(cpu.gprs[15], pc)
  }
})
