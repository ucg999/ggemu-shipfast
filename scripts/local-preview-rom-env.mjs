import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

// The local-preview Worker shim intentionally has no bindings. Load only this
// server-side signing secret; never expose .dev.vars through a client define.
export function loadLocalPreviewRomSecret(mode, environment = process.env, file = new URL('../.dev.vars', import.meta.url)) {
  if (mode !== 'local-preview' || environment.ROM_ACCESS_SECRET) return
  let source
  try { source = readFileSync(file, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return; throw error }
  const secret = parseEnv(source).ROM_ACCESS_SECRET
  if (secret) environment.ROM_ACCESS_SECRET = secret
}
