import {readFileSync,cpSync} from 'node:fs'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
await build({entryPoints:['scripts/vps/jobs.ts'],outfile:'dist/server/jobs.mjs',bundle:true,platform:'node',format:'esm',target:'node24',define:{'import.meta.env.DEV':'false',buildVersion:JSON.stringify(JSON.parse(readFileSync('package.json','utf8')).version)},packages:'external',alias:{'cloudflare:workers':fileURLToPath(new URL('./environment.ts',import.meta.url))}})
console.log('VPS maintenance jobs built')
if(process.env.VPS_SITE_ORIGIN==='https://ucg999.com' || process.env.MU_PACK_KEY_PATH || (await import('node:fs')).existsSync('/var/lib/ggemu-production/mu-pack.key')){
  const {default:dcity}=await import('./dcity-pack.cjs')
  for(const game of ['dcity','ylwq']){
    dcity('restore',game)
    cpSync('private/'+game,'dist/server/'+game,{recursive:true,preserveTimestamps:true})
  }
}
