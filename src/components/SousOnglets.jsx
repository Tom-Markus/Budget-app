/**
 * src/components/SousOnglets.jsx
 * ----------------------------------------------------------------------------
 * Barre de sous-onglets d'une catégorie (ex. Money : Enveloppes · Graphes &
 * Dettes · Investment). Rendue par Layout UNIQUEMENT si la catégorie a plus
 * d'une page (voir aDesSousOnglets dans lib/navigation.js).
 *
 * Un seul composant, deux habillages selon la largeur :
 *   Mobile (<md) : sélecteur compact en haut de page — rail arrondi, pastille
 *                  claire qui glisse sous l'onglet actif. Onglets de largeur
 *                  égale tant qu'ils tiennent ; sinon le rail défile
 *                  horizontalement (prêt pour Health : Sport, Sommeil…).
 *   PC (md+)     : bandeau secondaire pleine largeur sous le header, onglets
 *                  soulignés d'un trait or qui glisse.
 *
 * Accessibilité (motif ARIA « tabs », activation manuelle) :
 *   - role="tablist" / role="tab", aria-selected, aria-controls ;
 *   - un seul onglet dans l'ordre de tabulation (tabIndex roulant) ;
 *   - ← → déplacent le focus, Début / Fin vont aux extrémités,
 *     Entrée ou Espace ouvrent l'onglet ;
 *   - zones tactiles ≥ 44 px ; focus visible dessiné à l'intérieur (le rail
 *     défilant couperait un contour extérieur).
 * ----------------------------------------------------------------------------
 */
import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'

import { ID_PANNEAU_SOUS_ONGLET } from '../lib/navigation'

const TRANSITION_INDICATEUR = { duration: 0.35, ease: [0.32, 0.72, 0, 1] }

export default function SousOnglets({ groupe, pageActive }) {
  const navigate = useNavigate()
  const railRef = useRef(null)
  const onglets = groupe.pages

  // Rail qui déborde (petit écran, beaucoup d'onglets) : amène l'onglet actif
  // au centre du rail, sans faire défiler la page elle-même.
  useEffect(() => {
    const rail = railRef.current
    const actif = rail?.querySelector('[aria-selected="true"]')
    if (!rail || !actif || rail.scrollWidth <= rail.clientWidth) return
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    rail.scrollTo({
      left: actif.offsetLeft - (rail.clientWidth - actif.offsetWidth) / 2,
      behavior: reduit ? 'auto' : 'smooth',
    })
  }, [pageActive?.id])

  function handleKeyDown(e) {
    const tabs = Array.from(railRef.current?.querySelectorAll('[role="tab"]') ?? [])
    const i = tabs.indexOf(document.activeElement)
    if (i === -1) return
    const n = tabs.length
    let cible
    switch (e.key) {
      case 'ArrowRight': cible = tabs[(i + 1) % n]; break
      case 'ArrowLeft': cible = tabs[(i - 1 + n) % n]; break
      case 'Home': cible = tabs[0]; break
      case 'End': cible = tabs[n - 1]; break
      case ' ':
        // Un lien ne réagit pas à Espace (la page défilerait) : on l'active.
        e.preventDefault()
        navigate(onglets[i].path)
        return
      default:
        return
    }
    e.preventDefault()
    cible.focus()
  }

  return (
    <div className="md:bg-velin-clair/70 md:border-b md:border-encre/[0.08]">
      <div className="container-page pt-4 md:pt-0">
        <div
          ref={railRef}
          role="tablist"
          aria-label={`Sections de ${groupe.label}`}
          onKeyDown={handleKeyDown}
          className="
            relative flex overflow-x-auto scrollbar-none
            rounded-full bg-encre/[0.05] ring-1 ring-inset ring-encre/[0.04]
            md:rounded-none md:bg-transparent md:ring-0 md:gap-1 md:justify-center
          "
        >
          {onglets.map((page) => {
            const actif = page.id === pageActive?.id
            return (
              <Link
                key={page.id}
                to={page.path}
                role="tab"
                id={`onglet-${page.id}`}
                aria-selected={actif}
                aria-controls={ID_PANNEAU_SOUS_ONGLET}
                tabIndex={actif ? 0 : -1}
                className={`
                  relative flex-1 shrink-0 md:flex-none
                  inline-flex items-center justify-center whitespace-nowrap
                  min-h-[44px] md:min-h-[48px] px-3 md:px-4
                  text-[13px] md:text-[0.9375rem] font-medium
                  transition-colors duration-300 ease-noble
                  focus-visible:outline-offset-[-2px] focus-visible:rounded-full md:focus-visible:rounded-md
                  ${actif ? 'text-encre' : 'text-encre-secondaire hover:text-encre'}
                `}
              >
                {actif && (
                  <>
                    {/* Mobile : pastille claire */}
                    <motion.span
                      layoutId="sous-onglet-pastille"
                      transition={TRANSITION_INDICATEUR}
                      className="md:hidden absolute inset-1 rounded-full bg-velin-clair shadow-sm ring-1 ring-encre/[0.06]"
                      aria-hidden="true"
                    />
                    {/* PC : trait or sous l'onglet */}
                    <motion.span
                      layoutId="sous-onglet-trait"
                      transition={TRANSITION_INDICATEUR}
                      className="hidden md:block absolute left-4 right-4 bottom-0 h-0.5 rounded-full bg-or"
                      aria-hidden="true"
                    />
                  </>
                )}
                <span className="relative">{page.label}</span>
              </Link>
            )
          })}
        </div>
      </div>
    </div>
  )
}
