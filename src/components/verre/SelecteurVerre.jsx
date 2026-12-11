/**
 * src/components/verre/SelecteurVerre.jsx
 * ----------------------------------------------------------------------------
 * Sélecteur à options (« contrôle segmenté ») en verre liquide : une capsule
 * .verre-liquide, une pastille qui glisse sous l'option choisie.
 * Exemple : Routine > Programme du jour (Semaine type · Vacances, puis Papa · Maman).
 *
 *   <SelecteurVerre
 *     label="Programme affiché"
 *     options={[
 *       { id: 'semaine', label: 'Semaine type', Icone: CalendarDays },
 *       { id: 'vacances', label: 'Vacances', Icone: Palmtree },
 *     ]}
 *     valeur={vue}
 *     onChange={setVue}
 *   />
 *
 * Pour une NAVIGATION entre pages, utiliser plutôt le motif de
 * SousOnglets.jsx (liens, role="tab"). Ici ce sont des boutons à bascule
 * (aria-pressed) dans un groupe nommé : l'option choisie est annoncée
 * « enfoncée » par les lecteurs d'écran.
 *
 * Zones tactiles de 44 px, focus visible dessiné à l'intérieur de la
 * capsule. Téléphone : version compacte (marges réduites, texte 13 px,
 * icônes masquées) pour tenir à deux sélecteurs sur une ligne ; si la
 * capsule reçoit de la place (ex. className="max-md:flex-auto"), les
 * options s'élargissent pour la remplir.
 *
 * Options facultatives :
 *   - option.labelLong : nom complet lu par les lecteurs d'écran (et infobulle)
 *     quand le libellé affiché est abrégé (« 7J » → « 7 jours ») ;
 *   - iconesToujours : garder les icônes sur téléphone aussi (sélecteur seul
 *     sur sa ligne, ex. Clair · Sombre dans Réglages).
 *
 * Le guide complet (règles anti-bug) : docs/verre-liquide.md.
 * ----------------------------------------------------------------------------
 */
import { useId } from 'react'
import PastilleVerre from './PastilleVerre'

export default function SelecteurVerre({ label, options, valeur, onChange, className = '', iconesToujours = false }) {
  // Un layoutId par instance : deux sélecteurs sur la même page ne se
  // volent pas leur pastille.
  const layoutId = `pastille-${useId()}`

  return (
    <div
      role="group"
      aria-label={label}
      className={`verre-liquide inline-flex gap-1 p-[3px] rounded-full ${className}`}
    >
      {options.map(({ id, label: texte, labelLong, Icone }) => {
        const actif = id === valeur
        return (
          <button
            key={id}
            type="button"
            aria-pressed={actif}
            aria-label={labelLong}
            title={labelLong}
            onClick={() => onChange(id)}
            className={`
              relative inline-flex flex-auto md:flex-none items-center justify-center gap-1.5 whitespace-nowrap
              min-h-[44px] min-w-[44px] px-2 md:px-4 rounded-full text-[13px] md:text-sm font-medium
              transition-colors duration-300 ease-noble
              focus-visible:outline-offset-[-2px]
              ${actif ? 'text-encre' : 'text-encre-secondaire hover:text-encre'}
            `}
          >
            {actif && <PastilleVerre layoutId={layoutId} />}
            <span className="relative inline-flex items-center gap-1.5">
              {Icone && <Icone size={15} aria-hidden="true" className={iconesToujours ? 'block' : 'hidden md:block'} />}
              {texte}
            </span>
          </button>
        )
      })}
    </div>
  )
}
