import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('ObjAffineSet handles multiple padded records with either output stride', () => {
  const source = readFileSync(new URL('../../public/gba-web-player/core/irq.js', import.meta.url), 'utf8')
  for (const stride of [2, 8]) {
    const memory = new DataView(new ArrayBuffer(512))
    // Identity followed by a 90-degree matrix with independent scale factors.
    for (const [offset, x, y, angle] of [[0, 256, 256, 0], [8, 512, 768, 0x4000]]) {
      memory.setInt16(offset, x, true)
      memory.setInt16(offset + 2, y, true)
      memory.setUint16(offset + 4, angle, true)
      memory.setUint16(offset + 6, 0x7fff, true)
    }
    const mmu = {
      bios: { real: false },
      load16: (offset: number) => memory.getInt16(offset, true),
      loadU16: (offset: number) => memory.getUint16(offset, true),
      store16: (offset: number, value: number) => memory.setInt16(offset, value, true),
    }
    runInNewContext(source + '\nconst irq = new GameBoyAdvanceInterruptHandler(); irq.core={mmu}; irq.cpu={gprs:[0,128,2,stride]}; irq.swi(0x0f);', { mmu, stride })
    assert.deepEqual(Array.from({ length: 8 }, (_, i) => memory.getInt16(128 + i * stride, true)), [256, 0, 0, 256, 0, -512, 768, 0])
  }
})
