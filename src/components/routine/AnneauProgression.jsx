/**
 * src/components/routine/AnneauProgression.jsx
 * ----------------------------------------------------------------------------
 * Anneau doré qui se remplit selon un taux (0 → 1), le pourcentage au
 * centre. Graphique des habitudes : la moyenne de la période d'un coup d'œil.
 * Il se remplit depuis zéro à l'apparition, puis glisse d'une valeur à
 * l'autre (sauf « Réduire les animations », via MotionConfig).
 * ----------------------------------------------------------------------------
 */
import { motion } from 'framer-motion'

export default function AnneauProgression({ valeur, taille = 104, epaisseur = 10, legende = 'moyenne' }) {
  const r = (taille - epaisseur) / 2
  const vide = valeur === null || valeur === undefined
  const v = vide ? 0 : Math.max(0, Math.min(1, valeur))

  return (
    <div className="relative shrink-0" style={{ width: taille, height: taille }}>
      <svg width={taille} height={taille} viewBox={`0 0 ${taille} ${taille}`} className="-rotate-90" aria-hidden="true">
        <circle cx={taille / 2} cy={taille / 2} r={r} fill="none" stroke="var(--fond-leger)" strokeWidth={epaisseur} />
        {!vide && v > 0 && (
          <motion.circle
            cx={taille / 2}
            cy={taille / 2}
            r={r}
            fill="none"
            stroke="var(--or)"
            strokeWidth={epaisseur}
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: v }}
            transition={{ duration: 0.8, ease: [0.32, 0.72, 0, 1] }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-sans font-semibold text-[1.65rem] leading-none tracking-tight text-encre">
          {vide ? '—' : <>{Math.round(v * 100)}<span className="text-base font-medium text-encre-secondaire">&#x202F;%</span></>}
        </span>
        <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.08em] text-encre-tertiaire">{legende}</span>
      </div>
    </div>
  )
}
