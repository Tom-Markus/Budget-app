import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErreurConfiguration from './components/ErreurConfiguration.jsx'
import { supabaseConfigError } from './lib/supabase'
import { installerRechargementApresMaj } from './lib/rechargementApresMaj'

// Après une mise à jour de l'app, les anciens fichiers des pages n'existent
// plus : on recharge pour récupérer la nouvelle version (voir le fichier).
installerRechargementApresMaj()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {supabaseConfigError
      ? <ErreurConfiguration message={supabaseConfigError} />
      : <App />}
  </StrictMode>,
)
