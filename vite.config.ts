import { preparePgAssets } from './scripts/pg-assets.mjs'
import { defineConfig, type Plugin } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'
import viteReact from '@vitejs/plugin-react'
import { libraryUpdatesPlugin } from './scripts/library-updates.mjs'
import { nativeGameLoadingPlugin } from './scripts/native-game-loading.mjs'
import { loadLocalPreviewRomSecret } from './scripts/local-preview-rom-env.mjs'
import { aiVoicePreviewPlugin } from './scripts/ai-voice-preview.mjs'
import { yakyukenPreviewPlugin } from './scripts/yakyuken-preview.mjs'

function cloudflareWorkersClientShim(localPreview = false): Plugin {
  const moduleId = '\0cloudflare-workers-client-shim'

  return {
    name: 'cloudflare-workers-client-shim',
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (
        id === 'cloudflare:workers' &&
        (localPreview || this.environment?.name !== 'ssr')
      ) {
        return moduleId
      }
    },
    load(id: string) {
      if (id === moduleId) {
        if (localPreview && this.environment?.name === 'ssr') {
          return "export { env } from '/scripts/local-preview-member-env.mjs'"
        }
        return 'export const env = {}'
      }
    },
  }
}

preparePgAssets('public')
const config = defineConfig(({ mode }) => {
  loadLocalPreviewRomSecret(mode)
  return {
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/private/dcity/**'] }, watch: { ignored: ['**/tmp/**', '**/public/poke-arena/game/**', '**/public/gba-player/assets/game.gba', '**/public/arcade-online/dino/assets/voice/**'] } },
  resolve: { tsconfigPaths: true },
  optimizeDeps: {
    exclude: ['@tanstack/router-core', 'seroval', 'seroval-plugins'],
  },
  plugins: [
    mode === 'local-preview' && yakyukenPreviewPlugin(),
    aiVoicePreviewPlugin(),
    nativeGameLoadingPlugin(),
    libraryUpdatesPlugin(),
    cloudflareWorkersClientShim(mode === 'local-preview'),
    ...(['test', 'local-preview'].includes(mode) ? [] : [cloudflare({ viteEnvironment: { name: 'ssr' } })]),
    tanstackStart(),
    tailwindcss(),
    viteReact(),
  ],
  }
})

export default config
