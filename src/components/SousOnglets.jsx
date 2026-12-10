/**
 * src/components/SousOnglets.jsx
 * ----------------------------------------------------------------------------
 * Barre de sous-onglets d'une catégorie (ex. Money : Enveloppes · Graphes &
 * Dettes · Investment). Rendue par Layout UNIQUEMENT si la catégorie a plus
 * d'une page (voir aDesSousOnglets dans lib/navigation.js).
 *
 * Style « verre liquide » (classes .verre-liquide / .verre-liquide-pastille,
 * jetons --verre-* dans tokens.css) : capsule translucide qui floute et ravive
 * ce qui passe derrière, pastille de verre plus dense qui glisse en ressort
 * sous l'onglet actif.
 *
 *   - Capsule collante (sticky) : elle reste en haut de l'écran pendant le
 *     défilement et le contenu passe flouté dessous.
 *   - Mobile : pleine largeur, onglets de largeur égale tant qu'ils tiennent ;
 *     sinon la capsule défile horizontalement (prêt pour Health : Sport,
 *     Sommeil…).
 *   - PC : capsule centrée, ajustée à son contenu.
 *   - « Réduire la transparence » (réglage système) ou navigateur sans flou :
 *     verre opaque (voir globals.css).
 *   - Guide complet du verre liquide + règles anti-bug : docs/verre-liquide.md.
 *     Pour un sélecteur hors navigation : components/verre/SelecteurVerre.jsx.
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

import { ID_PANNEAU_SOUS_ONGLET } from '../lib/navigation'
import PastilleVerre from './verre/PastilleVerre'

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
    <div
      className="sticky z-10 pointer-events-none"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
    >
      <div className="container-page pt-4 md:pt-6 flex justify-center">
        <div
          ref={railRef}
          role="tablist"
          aria-label={`Sections de ${groupe.label}`}
          onKeyDown={handleKeyDown}
          className="
            verre-liquide pointer-events-auto
            relative flex gap-1 w-full md:w-auto max-w-full p-[3px]
            rounded-full overflow-x-auto scrollbar-none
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
                  min-h-[44px] px-3.5 md:px-6 rounded-full
                  text-[13px] md:text-[0.9375rem] font-medium
                  transition-colors duration-300 ease-noble
                  focus-visible:outline-offset-[-2px] focus-visible:rounded-full
                  ${actif ? 'text-encre' : 'text-encre-secondaire hover:text-encre'}
                `}
              >
                {/* layoutId propre à la catégorie : en passant de Money à
                    Routine, la pastille ne glisse pas depuis l'onglet actif
                    de l'ancienne barre (Framer Motion relie tous les
                    éléments qui partagent un layoutId, même démontés). */}
                {actif && <PastilleVerre layoutId={`sous-onglet-pastille-${groupe.id}`} />}
                <span className="relative">{page.label}</span>
              </Link>
            )
          })}
        </div>
      </div>
    </div>
  )
}
