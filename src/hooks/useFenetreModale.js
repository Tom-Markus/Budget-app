/**
 * useFenetreModale.js
 * ----------------------------------------------------------------------------
 * Comportement commun des fenêtres modales (calendrier BCE/Fed, choix des
 * stats…), tant que `ouvert` est vrai :
 *   - focus placé sur `focusInitialRef` (ex. bouton Fermer) ;
 *   - Échap ferme ; Tab / Maj+Tab restent enfermés dans `fenetreRef` ;
 *   - la page derrière ne défile plus ;
 *   - à la fermeture, le focus revient à l'élément qui avait ouvert la fenêtre.
 * ----------------------------------------------------------------------------
 */
import { useEffect } from 'react'

const FOCUSABLES = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function useFenetreModale({ ouvert, onFermer, fenetreRef, focusInitialRef }) {
  useEffect(() => {
    if (!ouvert) return undefined
    const declencheur = document.activeElement
    const debordement = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    focusInitialRef?.current?.focus()

    function surTouche(e) {
      if (e.key === 'Escape') { e.preventDefault(); onFermer(); return }
      if (e.key !== 'Tab' || !fenetreRef.current) return
      const focusables = [...fenetreRef.current.querySelectorAll(FOCUSABLES)]
      if (focusables.length === 0) return
      const premier = focusables[0]
      const dernier = focusables[focusables.length - 1]
      const dedans = fenetreRef.current.contains(document.activeElement)
      if (e.shiftKey && (document.activeElement === premier || !dedans)) { e.preventDefault(); dernier.focus() }
      else if (!e.shiftKey && (document.activeElement === dernier || !dedans)) { e.preventDefault(); premier.focus() }
    }
    window.addEventListener('keydown', surTouche)
    return () => {
      window.removeEventListener('keydown', surTouche)
      document.body.style.overflow = debordement
      if (declencheur instanceof HTMLElement) declencheur.focus()
    }
  }, [ouvert, onFermer, fenetreRef, focusInitialRef])
}
