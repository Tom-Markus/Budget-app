/**
 * src/components/Layout.jsx
 * ----------------------------------------------------------------------------
 * Layout principal (affiché uniquement quand l'utilisateur est connecté).
 * Navbar du design system + zone <Outlet/> où React Router injecte la page.
 *
 * Le composant Navbar attend `currentPage` (string) + `onNavigate` (callback).
 * On fait ici le pont avec React Router :
 *   - location.pathname  → currentPage
 *   - navigate(url)      → onNavigate
 * ----------------------------------------------------------------------------
 */
import { Suspense } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import Navbar from './Navbar'
import MetaballFond from './MetaballFond'
import CurseurDore from './CurseurDore'

const PAGE_TO_URL = {
  accueil: '/',
  graphes: '/graphes-dettes',
  news: '/news',
  investments: '/investments',
  sport: '/sport',
  reglages: '/reglages',
}
const URL_TO_PAGE = Object.fromEntries(
  Object.entries(PAGE_TO_URL).map(([k, v]) => [v, k])
)

export default function Layout() {
  const navigate = useNavigate()
  const location = useLocation()

  // Indicateur "hors ligne" basé sur l'API navigator.onLine
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const currentPage = URL_TO_PAGE[location.pathname] ?? 'accueil'

  const handleNavigate = (pageId) => {
    const url = PAGE_TO_URL[pageId]
    if (url) navigate(url)
  }

  const [today, setToday] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setToday(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  return (
    <>
      <MetaballFond />
      <CurseurDore />
      {/* z-index: 1 pour passer devant le fond metaball (z-index: 0) */}
      <div style={{ position: 'relative', zIndex: 1 }}>
        <Navbar
          currentPage={currentPage}
          onNavigate={handleNavigate}
          isOnline={isOnline}
          currentDate={today}
        />
        {/*
          pb-[calc(60px+env(safe-area-inset-bottom,0px))] : sur mobile, la bottom nav
          fixe de 60px masquerait le bas du contenu sans ce padding compensatoire.
          md:py-10 annule le padding-bottom mobile sur desktop (pas de bottom nav).
        */}
        <main className="container-page pt-6 pb-[calc(60px+env(safe-area-inset-bottom,0px))] md:py-10">
          <Suspense fallback={<ChargementPage />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </>
  )
}
/** Repli discret pendant le téléchargement d'une page (code-splitting). */
function ChargementPage() {
  return (
    <div className="flex justify-center py-24" role="status" aria-label="Chargement de la page">
      <span className="w-6 h-6 rounded-full border-2 border-or/30 border-t-or animate-spin" />
    </div>
  )
}
