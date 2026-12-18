// Anteprima del solo renderer nel browser (senza Electron).
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: resolve('src'),
  resolve: { alias: { '@': resolve('src') } },
  plugins: [react()],
  assetsInclude: ['**/*.glb'],
  server: { port: 5199, strictPort: true }
})
