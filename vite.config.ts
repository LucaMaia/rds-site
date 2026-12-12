import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Aplicativo instalável (PWA): gera o /sw.js no build, sem dependências extras.
 * A versão muda a cada publicação, e é assim que o celular descobre que existe atualização.
 */
function serviceWorker(): Plugin {
  return {
    name: 'rds-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entryFiles = Object.values(bundle)
        .filter((file) => (file.type === 'chunk' && file.isEntry) || (file.type === 'asset' && file.fileName.endsWith('.css')))
        .map((file) => '/' + file.fileName)
      const precache = ['/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', ...entryFiles]
      const version = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 12) || Date.now().toString(36)
      const source = readFileSync(new URL('./pwa/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
})
