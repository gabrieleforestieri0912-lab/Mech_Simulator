import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

/**
 * electron-vite configuration.
 * - Main / preload live in /electron.
 * - The renderer (React + R3F) lives in /src so the requested paths
 *   (src/types, src/data, src/store, src/components) are the real project paths.
 */
export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve('electron/main.ts') }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve('electron/preload.ts') }
      }
    }
  },
  renderer: {
    root: resolve('src'),
    base: './',
    define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
    resolve: {
      alias: {
        '@': resolve('src')
      }
    },
    plugins: [
      react(),
      // In sviluppo Vite inietta uno script in linea e parla con il server via ws: la politica vale solo nella build.
      {
        name: 'csp-solo-nella-build',
        apply: 'serve',
        transformIndexHtml: (html: string) => html.replace(/\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*>/, '')
      }
    ],
    // I modelli 3D sono risorse: con `?inline` entrano nel pacchetto come dati.
    assetsInclude: ['**/*.glb'],
    build: {
      // Senza, il bundle del renderer resta leggibile e molto più pesante.
      minify: 'esbuild',
      rollupOptions: {
        input: { index: resolve('src/index.html') }
      }
    }
  }
})
