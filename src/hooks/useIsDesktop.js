import { useEffect, useState } from 'react'

// Même seuil que le préfixe md: de Tailwind (768 px)
const REQUETE = '(min-width: 768px)'

/** true sur PC / tablette large (≥ 768 px), suit le redimensionnement. */
export function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia(REQUETE).matches
  )
  useEffect(() => {
    const mq = window.matchMedia(REQUETE)
    const handler = (e) => setIsDesktop(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])
  return isDesktop
}
