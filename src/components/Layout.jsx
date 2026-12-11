/**
 * src/components/Layout.jsx
 * ----------------------------------------------------------------------------
 * Layout principal (affiché uniquement quand l'utilisateur est connecté) :
 *
 *   lien d'évitement « Aller au contenu » (clavier / lecteur d'écran)
 *   Navbar            (barre du haut ; barre du bas sur mobile)
 *   SousOnglets       (seulement si la catégorie a plus d'une page)
 *   <main>            zone où React Router injecte la page (<Outlet/>),
 *                     protégée par <ErreurPage> (pas d'écran blanc si elle plante)
 *
 * À chaque changement de page :
 *   - mémorise le sous-onglet ouvert pour sa catégorie (lib/navigation.js) ;
 *   - remonte en haut de la page (sinon on arrive au milieu du nouvel onglet) ;
 *   - met à jour le titre de l'onglet du navigateur.
 *
 * MotionConfig reducedMotion="user" : si l'utilisateur a demandé « réduire
 * les animations » (réglage du système), Framer Motion coupe les
 * déplacements (glissements d'indicateurs, entrées en translation).
 * ----------------------------------------------------------------------------
 */
import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { MotionConfig, motion } from 'framer-motion'
import Navbar from './Navbar'
import SousOnglets from './SousOnglets'
import MetaballFond from './MetaballFond'
import CurseurDore from './CurseurDore'
import ErreurPage from './ErreurPage'
import {
  ID_PANNEAU_SOUS_ONGLET,
  aDesSousOnglets,
  memoriserSousOnglet,
  trouverPage,
} from '../lib/navigation'

export default function Layout() {
  const location = useLocation()
  const trouve = trouverPage(location.pathname)
  const groupe = trouve?.groupe ?? null
  const page = trouve?.page ?? null
  const avecSousOnglets = aDesSousOnglets(groupe) && !!page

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

  const [today, setToday] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setToday(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  const groupeId = groupe?.id
  const pageId = page?.id
  const pageLabel = page?.label

  // Mémorise le dernier sous-onglet ouvert de la catégorie
  useEffect(() => {
    if (groupeId && pageId) memoriserSousOnglet(groupeId, pageId)
  }, [groupeId, pageId])

  // Nouvelle page → on repart du haut
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  // Titre de l'onglet du navigateur (annoncé aussi par les lecteurs d'écran)
  useEffect(() => {
    document.title = pageLabel
      ? `${pageLabel} · Tom’s Cabinet`
      : 'Tom’s Cabinet'
  }, [pageLabel])

  return (
    <MotionConfig reducedMotion="user">
      <MetaballFond />
      <CurseurDore />
      {/* z-index: 1 pour passer devant le fond metaball (z-index: 0) */}
      <div style={{ position: 'relative', zIndex: 1 }}>
        <a
          href="#contenu"
          className="
            sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[1001]
            focus:px-4 focus:py-2.5 focus:rounded-md focus:bg-velin-clair focus:text-encre focus:shadow-lg
          "
        >
          Aller au contenu
        </a>

        <Navbar
          groupeActif={groupe}
          pageActive={page}
          isOnline={isOnline}
          currentDate={today}
        />

        {/* Clé = catégorie : la barre est recréée à chaque changement de
            catégorie. Sa pastille est mesurée dans la barre elle-même
            (IndicateurGlissant) : elle apparaît en place sans glisser depuis
            l'ancienne barre. */}
        {avecSousOnglets && (
          <SousOnglets key={groupe.id} groupe={groupe} pageActive={page} />
        )}

        {/*
          Bas de page mobile : 60 px de barre du bas + 24 px d'air + zone
          de sécurité iOS. md:py-10 rétablit le padding normal sur PC
          (pas de barre du bas).
        */}
        <main
          id="contenu"
          tabIndex={-1}
          className={`
            container-page outline-none
            ${avecSousOnglets ? 'pt-5' : 'pt-6'}
            pb-[calc(84px+env(safe-area-inset-bottom,0px))] md:py-10
          `}
        >
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            {...(avecSousOnglets
              ? { id: ID_PANNEAU_SOUS_ONGLET, role: 'tabpanel', 'aria-labelledby': `onglet-${page.id}` }
              : {})}
          >
            {/* Filet de sécurité : une page qui plante (ou ne se télécharge
                pas) n'emporte plus toute l'app avec elle. Remis à zéro à
                chaque changement d'URL (key du motion.div). */}
            <ErreurPage repli={<ChargementPage />}>
              <Suspense fallback={<ChargementPage />}>
                <Outlet />
              </Suspense>
            </ErreurPage>
          </motion.div>
        </main>
      </div>
    </MotionConfig>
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
