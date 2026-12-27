import { defineConfig } from 'vite'
import { execFileSync } from 'node:child_process'
let revision = 'dev'
try {
  revision = execFileSync('git', ['rev-parse', '--short=8', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
} catch {}
export default defineConfig({
  define: { __BUILD__: JSON.stringify(revision) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1050 },
})
