/**
 * src/hooks/useAujourdhui.js
 * ----------------------------------------------------------------------------
 * Date du jour « AAAA-MM-JJ » (heure locale), mise à jour toute seule :
 * passage de minuit app ouverte, ou retour sur l'app le lendemain.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useState } from 'react'
import { dateLocaleISO } from '../lib/routine'

export function useAujourdhui() {
  const [jour, setJour] = useState(() => dateLocaleISO())
  useEffect(() => {
    const maj = () => setJour(dateLocaleISO())
    const t = setInterval(maj, 30_000)
    document.addEventListener('visibilitychange', maj)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', maj)
    }
  }, [])
  return jour
}
