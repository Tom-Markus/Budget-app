/**
 * src/App.jsx
 * ----------------------------------------------------------------------------
 * Hiérarchie complète :
 *
 *   BrowserRouter
 *   └─ AuthProvider          (session Supabase)
 *      └─ ToastProvider      (notifications globales)
 *         └─ AuthGate         (connexion ou app)
 *            └─ AppProvider   (envelopes + mouvements + soldes)
 *               └─ Routes
 *                  └─ Layout (Navbar + sous-onglets + Outlet)
 *                     ├─ /                             → Money, dernier sous-onglet ouvert
 *                     ├─ /money/enveloppes             → Enveloppes
 *                     ├─ /money/graphes-dettes         → GraphesEtDettes
 *                     ├─ /money/investment             → Investments
 *                     ├─ /routine/programme-du-jour    → ProgrammeDuJour (bientôt)
 *                     ├─ /routine/habitudes            → Habitudes (bientôt)
 *                     ├─ /health/sport                 → Sport
 *                     ├─ /news                         → News
 *                     ├─ /reglages                     → Reglages
 *                     ├─ /money, /routine, /health     → dernier sous-onglet ouvert
 *                     └─ anciennes URL (/sport…)       → nouvelles URL
 *
 * Les routes sont générées depuis src/lib/navigation.js (source unique).
 * ----------------------------------------------------------------------------
 */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { lazy } from 'react'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { AppProvider } from './contexts/AppContext'
import { ThemeProvider } from './contexts/ThemeContext'
import AuthGate from './components/AuthGate'
import Layout from './components/Layout'
import Enveloppes from './pages/Enveloppes'
import { ANCIENNES_URLS, GROUPES, GROUPE_DEPART, PAGES, cheminDuGroupe } from './lib/navigation'

// Code-splitting : seules les pages visitées sont téléchargées. Les
// Enveloppes (page d'arrivée par défaut) restent dans le bundle principal
// pour s'afficher sans attente.
const GraphesEtDettes = lazy(() => import('./pages/GraphesEtDettes'))
const News = lazy(() => import('./pages/News'))
const Investments = lazy(() => import('./pages/Investments'))
const Sport = lazy(() => import('./pages/Sport'))
const Reglages = lazy(() => import('./pages/Reglages'))
const ProgrammeDuJour = lazy(() => import('./pages/ProgrammeDuJour'))
const Habitudes = lazy(() => import('./pages/Habitudes'))

/** id de page (navigation.js) → composant affiché. */
const COMPOSANTS_PAGES = {
  enveloppes: Enveloppes,
  'graphes-dettes': GraphesEtDettes,
  investment: Investments,
  'programme-du-jour': ProgrammeDuJour,
  habitudes: Habitudes,
  sport: Sport,
  news: News,
  reglages: Reglages,
}

if (import.meta.env.DEV) {
  for (const p of PAGES) {
    if (!COMPOSANTS_PAGES[p.id]) {
      console.error(`[navigation] Aucun composant pour la page « ${p.id} » : ajoute-le dans COMPOSANTS_PAGES (App.jsx).`)
    }
  }
}

/** /, /money, /routine… : renvoie vers le dernier sous-onglet ouvert du groupe. */
function RedirectionGroupe({ groupe }) {
  return <Navigate to={cheminDuGroupe(groupe)} replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <AuthGate>
            <AppProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/" element={<RedirectionGroupe groupe={GROUPE_DEPART} />} />
                  {PAGES.map((page) => {
                    const Composant = COMPOSANTS_PAGES[page.id]
                    if (!Composant) return null
                    return <Route key={page.id} path={page.path} element={<Composant />} />
                  })}
                  {GROUPES.filter((g) => g.base).map((groupe) => (
                    <Route
                      key={`groupe-${groupe.id}`}
                      path={groupe.base}
                      element={<RedirectionGroupe groupe={groupe} />}
                    />
                  ))}
                  {Object.entries(ANCIENNES_URLS).map(([ancienne, nouvelle]) => (
                    <Route key={ancienne} path={ancienne} element={<Navigate to={nouvelle} replace />} />
                  ))}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </AppProvider>
          </AuthGate>
        </ToastProvider>
      </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  )
}
