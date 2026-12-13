import { preparePgAssets } from './scripts/pg-assets.mjs'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { libraryUpdatesPlugin } from './scripts/library-updates.mjs'
preparePgAssets(fileURLToPath(new URL('./public', import.meta.url)))
export default defineConfig({
 resolve:{tsconfigPaths:true},
 define:{'import.meta.env.VITE_SITE_ORIGIN':JSON.stringify(process.env.VPS_SITE_ORIGIN||'https://test.ucg999.com')},
 plugins:[{name:'vps-cloudflare-environment',enforce:'pre',resolveId(id){if(id==='cloudflare:workers')return this.environment?.name==='ssr'?fileURLToPath(new URL('./scripts/vps/environment.ts',import.meta.url)):'\0vps-client-env'},load(id){if(id==='\0vps-client-env')return 'export const env = {}'}},libraryUpdatesPlugin(),tanstackStart(),tailwindcss(),react()],
})
