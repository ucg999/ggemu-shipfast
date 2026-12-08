import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createContext, runInContext } from 'node:vm'

test('the bundled Mesen core runs Sangokushi II and Fengshenbang and accepts the start button', async () => {
  const assets = new URL('../../public/fc-1058/wasm/', import.meta.url)
  const sandbox = createContext({
    console,
    require: createRequire(import.meta.url),
    __dirname: fileURLToPath(assets),
    process: {
      versions: process.versions,
      argv: [],
      hrtime: process.hrtime,
      on: () => {},
      exit: (code: number) => { throw new Error(`Mesen exited: ${code}`) },
    },
    setTimeout, clearTimeout, performance, TextDecoder, TextEncoder,
    module: { exports: {} }, exports: {},
  })
  runInContext(readFileSync(new URL('mesen_libretro.js', assets), 'utf8'), sandbox)
  let frames = 0
  let pixels = 0
  const video = {
    format: 0, height: 0, pitch: 0,
    setPixelFormat(format: number) { this.format = format },
    setInputSize(_width: number, height: number, pitch: number) { this.height = height; this.pitch = pitch },
    setInputData(data: ArrayLike<number>) { pixels = new Set(Array.from(data)).size },
    render() { frames++ },
  }
  const core = await sandbox.module.exports({
    wasmBinary: readFileSync(new URL('mesen_libretro.wasm', assets)),
    video,
    audio: { configure() {}, pushSampleBatch() {} },
    print() {}, printErr() {},
  })
  try {
    for (const [id, mapper] of [['sangokushi-ii-haou-no-tairiku', 19], ['fengshenbang', 246]] as const) {
    frames = 0
    pixels = 0
    const rom = readFileSync(new URL(`../../public/fc-player/assets/${id}.nes`, import.meta.url))
    assert.equal((rom[6] >> 4) | (rom[7] & 0xf0), mapper)
    core.loadArrayBuffer(rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.byteLength), `${id}.nes`)
    core.setPaused(false)
    for (let i = 0; i < 180; i++) core.iterate()
    core.input_user_state[0][3] = true
    for (let i = 0; i < 5; i++) core.iterate()
    core.input_user_state[0][3] = false
    for (let i = 0; i < 60; i++) core.iterate()
    assert.ok(frames > 100)
    assert.ok(pixels > 1)
    core.unloadGame()
    }
  } finally {
    core.unloadGame()
  }
})
