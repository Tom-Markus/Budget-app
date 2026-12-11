/**
 * src/components/verre/PastilleVerre.jsx
 * ----------------------------------------------------------------------------
 * Pastille de verre « dense » qui marque l'option active dans une capsule
 * .verre-liquide (sous-onglets, SelecteurVerre, jours de Sport, onglets de
 * News) et glisse d'une option à l'autre en ressort.
 *
 * Une seule pastille par barre, rendue DANS la barre (son parent direct),
 * en premier enfant ; l'option active porte data-pastille="actif" et chaque
 * option est un enfant direct de la barre :
 *
 *   <div className="verre-liquide relative …">
 *     <PastilleVerre actif={valeur} />
 *     {options.map((o) => (
 *       <button data-pastille={o.id === valeur ? 'actif' : 'option'} className="relative …">
 *         …
 *       </button>
 *     ))}
 *   </div>
 *
 * Le texte des options doit être `relative` (il passe devant la pastille).
 * La pastille se mesure DANS sa barre (IndicateurGlissant) : le défilement de
 * la page ou un contenu qui bouge autour ne peuvent plus la faire partir
 * ailleurs. Voir docs/verre-liquide.md, règle 5.
 * ----------------------------------------------------------------------------
 */
import IndicateurGlissant from '../IndicateurGlissant'

export default function PastilleVerre({ actif }) {
  return <IndicateurGlissant actif={actif} className="verre-liquide-pastille rounded-full" />
}
