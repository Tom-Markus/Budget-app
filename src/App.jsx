/**
 * src/App.jsx — version Bloc D
 * ----------------------------------------------------------------------------
 * Hiérarchie complète :
 *
 *   BrowserRouter
 *   └─ AuthProvider          (session Supabase)
 *      └─ ToastProvider      (notifications globales)
 *         └─ AuthGate         (connexion ou app)
 *            └─ AppProvider   (NOUVEAU : envelopes + mouvements + soldes)
 *               └─ Routes
 *                  └─ Layout (Navbar + Outlet)
 *                     ├─ /                  → Accueil
 *                     ├─ /graphes-dettes    → GraphesEtDettes
 *                     └─ /reglages          → Reglages
 * ----------------------------------------------------------------------------
 */
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { AppProvider } from './contexts/AppContext'
import { ThemeProvider } from './contexts/ThemeContext'
import AuthGate from './components/AuthGate'
import Layout from './components/Layout'
import Enveloppes from './pages/Enveloppes'
import { lazy } from 'react'

// Code-splitting : seules les pages visitées sont téléchargées (l'Accueil,
// page d'arrivée, reste dans le bundle principal).
const GraphesEtDettes = lazy(() => import('./pages/GraphesEtDettes'))
const News = lazy(() => import('./pages/News'))
const Investments = lazy(() => import('./pages/Investments'))
const Sport = lazy(() => import('./pages/Sport'))
const Reglages = lazy(() => import('./pages/Reglages'))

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
                  <Route path="/" element={<Enveloppes />} />
                  <Route path="/graphes-dettes" element={<GraphesEtDettes />} />
                  <Route path="/news" element={<News />} />
                  <Route path="/investments" element={<Investments />} />
                  <Route path="/sport" element={<Sport />} />
                  <Route path="/reglages" element={<Reglages />} />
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