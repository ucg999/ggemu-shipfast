import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// The local-preview Worker shim intentionally has no bindings. Load only this
// server-side signing secret; never expose .dev.vars through a client define.
export function loadLocalPreviewRomSecret(mode, environment = process.env, file = new URL('../.dev.vars', import.meta.url)) {
  if (mode !== 'local-preview') return
  let source
  try { source = readFileSync(file, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  const values = parseEnv(source)
  for (const name of ['ROM_ACCESS_SECRET', 'XYDN_ROM_KEY']) {
    if (!environment[name] && values[name]) environment[name] = values[name]
  }
}
