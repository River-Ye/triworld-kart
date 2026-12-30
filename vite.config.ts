import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { clientBuild } from './scripts/client-build.mjs'
export default defineConfig({
  define: {
    __BUILD__: JSON.stringify(clientBuild(process.cwd())),
    __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1050 },
})
