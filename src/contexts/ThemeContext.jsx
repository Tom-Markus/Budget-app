/**
 * src/contexts/ThemeContext.jsx
 * ----------------------------------------------------------------------------
 * Gestion du thème clair / sombre.
 * Applique data-theme="light"|"dark" sur <html> et persiste en localStorage.
 *
 * Bascule instantanée : beaucoup d'éléments (tous les boutons sur ordinateur,
 * les classes transition-all / transition-colors…) animent leur couleur. Au
 * changement de thème, ils suivaient avec 0,2-0,3 s de retard sur le reste
 * de la page (ex. « Se déconnecter » dans les Réglages). On coupe donc les
 * transitions CSS le temps d'une image (classe .theme-bascule, globals.css).
 * Les animations Framer Motion (pastille qui glisse…) ne sont pas touchées.
 * ----------------------------------------------------------------------------
 */
import { useState, useLayoutEffect, useRef } from 'react'
import { ThemeContext } from '../hooks/useTheme'

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('theme') ?? 'light' } catch { return 'light' }
  })
  const premierRendu = useRef(true)

  // Layout effect : le nouveau thème est posé avant que le navigateur peigne,
  // dans la même image que les composants qui lisent `theme`.
  useLayoutEffect(() => {
    const html = document.documentElement
    if (premierRendu.current) {
      premierRendu.current = false
      html.setAttribute('data-theme', theme)
    } else {
      html.classList.add('theme-bascule')
      html.setAttribute('data-theme', theme)
      // Force le recalcul des styles maintenant, transitions coupées : les
      // nouvelles couleurs s'appliquent d'un coup. Retirer la classe ensuite
      // ne relance rien (les valeurs ne changent plus).
      void document.body.offsetHeight
      let id2
      const id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => html.classList.remove('theme-bascule'))
      })
      try { localStorage.setItem('theme', theme) } catch { /* stockage indisponible */ }
      return () => {
        cancelAnimationFrame(id1)
        cancelAnimationFrame(id2)
        html.classList.remove('theme-bascule')
      }
    }
    try { localStorage.setItem('theme', theme) } catch { /* stockage indisponible */ }
    return undefined
  }, [theme])

  const toggleTheme = () => setTheme(t => t === 'light' ? 'dark' : 'light')

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
