import ReactDOM from 'react-dom/client'
import '@fontsource/rajdhani/400.css'
import '@fontsource/rajdhani/500.css'
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import '@fontsource/share-tech-mono/400.css'
import './index.css'
import { App } from './App'

const container = document.getElementById('root')

if (!container) {
  throw new Error('AEGIS FOUNDRY: #root container non trovato.')
}

/*
 * StrictMode is intentionally not used here: React 18 double-invokes effects in
 * development, which would re-create the Rapier world and duplicate the event
 * log bootstrap. The renderer is still fully typed and production built.
 */
ReactDOM.createRoot(container).render(<App />)
