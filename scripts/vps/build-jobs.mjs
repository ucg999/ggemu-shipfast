import {readFileSync} from 'node:fs'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
await build({entryPoints:['scripts/vps/jobs.ts'],outfile:'dist/server/jobs.mjs',bundle:true,platform:'node',format:'esm',target:'node24',define:{'import.meta.env.DEV':'false',buildVersion:JSON.stringify(JSON.parse(readFileSync('package.json','utf8')).version)},packages:'external',alias:{'cloudflare:workers':fileURLToPath(new URL('./environment.ts',import.meta.url))}})
console.log('VPS maintenance jobs built')
