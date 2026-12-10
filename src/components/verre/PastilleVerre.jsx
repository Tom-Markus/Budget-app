/**
 * src/components/verre/PastilleVerre.jsx
 * ----------------------------------------------------------------------------
 * Pastille de verre « dense » qui marque l'option active dans une capsule
 * .verre-liquide (sous-onglets, SelecteurVerre…) et glisse d'une option à
 * l'autre en ressort (Framer Motion, layoutId).
 *
 * À rendre UNIQUEMENT dans l'option active, à l'intérieur d'un parent
 * `relative` : elle le recouvre (absolute inset-0). Le texte de l'option doit
 * être dans un élément `relative` placé APRÈS, pour passer devant.
 *
 * layoutId : UNIQUE par barre (sinon la pastille saute d'une barre à
 * l'autre). SelecteurVerre le génère avec useId ; voir docs/verre-liquide.md.
 * ----------------------------------------------------------------------------
 */
import { motion } from 'framer-motion'

// Ressort léger : la pastille « coule » d'une option à l'autre comme une goutte.
const TRANSITION_PASTILLE = { type: 'spring', bounce: 0.22, duration: 0.5 }

export default function PastilleVerre({ layoutId }) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={TRANSITION_PASTILLE}
      className="verre-liquide-pastille absolute inset-0 rounded-full"
      aria-hidden="true"
    />
  )
}
