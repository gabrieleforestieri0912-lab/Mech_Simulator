// Anteprima del solo renderer nel browser (senza Electron).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: resolve('src'),
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  resolve: { alias: { '@': resolve('src') } },
  plugins: [react()],
  assetsInclude: ['**/*.glb'],
  server: { port: 5199, strictPort: true }
})
