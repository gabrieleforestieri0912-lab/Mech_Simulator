import ReactDOM from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/saira-stencil-one/latin-400.css'
import './index.css'
import { App } from './App'

const container = document.getElementById('root')

if (!container) {
  throw new Error('Mech Simulator: contenitore #root non trovato.')
}

/*
 * StrictMode is intentionally not used here: React 18 double-invokes effects in
 * development, which would re-create the Rapier world and duplicate the event
 * log bootstrap. The renderer is still fully typed and production built.
 */
ReactDOM.createRoot(container).render(<App />)
