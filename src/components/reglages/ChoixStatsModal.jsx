/**
 * ChoixStatsModal.jsx
 * ----------------------------------------------------------------------------
 * Fenêtre « Choisis tes stats » : liste complète du catalogue (groupée), une
 * case à cocher par stat, avec sa valeur actuelle en aperçu. Chaque coche
 * s'applique tout de suite à la tuile (visible derrière le voile).
 * ----------------------------------------------------------------------------
 */
import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { useFenetreModale } from '../../hooks/useFenetreModale'
import { CATALOGUE_STATS, GROUPES_STATS, STATS_PAR_DEFAUT } from '../../lib/statsCabinet'

const EASE = [0.32, 0.72, 0, 1]

const boutonTexte = `
  inline-flex items-center justify-center min-h-[44px] px-4 rounded-md
  font-sans text-sm font-medium
  focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2
`

/**
 * @param {object}   p
 * @param {boolean}  p.ouvert
 * @param {Function} p.onFermer
 * @param {string[]} p.choix     ids affichés
 * @param {Function} p.onChange  (ids) => void
 * @param {Record<string, { Icone: any, valeur: string }>} p.rendus  aperçu par id
 */
export default function ChoixStatsModal({ ouvert, onFermer, choix, onChange, rendus }) {
  const fenetreRef = useRef(null)
  const fermerRef = useRef(null)
  useFenetreModale({ ouvert, onFermer, fenetreRef, focusInitialRef: fermerRef })

  const coches = new Set(choix)
  const tout = choix.length === CATALOGUE_STATS.length
  const estDefaut = choix.length === STATS_PAR_DEFAUT.length && STATS_PAR_DEFAUT.every((id) => coches.has(id))

  const basculer = (id) => {
    onChange(coches.has(id) ? choix.filter((x) => x !== id) : [...choix, id])
  }

  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          {/* Fond */}
          <div
            className="absolute inset-0"
            style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
            onClick={onFermer}
            aria-hidden="true"
          />

          {/* Fenêtre */}
          <motion.div
            ref={fenetreRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="choix-stats-titre"
            aria-describedby="choix-stats-aide"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="relative w-full max-w-lg max-h-[92dvh] flex flex-col surface-velin rounded-xl overflow-hidden"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            {/* En-tête */}
            <div className="flex items-start justify-between gap-2 px-5 pt-5 md:px-7 md:pt-7">
              <div className="min-w-0">
                <p className="t-label">Stats du cabinet</p>
                <h2 id="choix-stats-titre" className="font-serif italic font-medium text-2xl md:text-3xl text-encre mt-1">
                  Choisis tes stats
                </h2>
                <p id="choix-stats-aide" className="t-body-secondaire mt-2">
                  Coche ce que tu veux voir sur la tuile. Ton choix est gardé sur cet appareil.
                </p>
              </div>
              <button
                ref={fermerRef}
                type="button"
                onClick={onFermer}
                aria-label="Fermer"
                className="
                  grid place-items-center w-11 h-11 -mr-2 -mt-1 rounded-full shrink-0
                  text-encre-secondaire hover:text-encre hover:bg-velin-fonce
                  focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2
                "
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* Liste */}
            <div className="min-h-0 overflow-y-auto px-3 md:px-5 pt-3 pb-2" style={{ overscrollBehavior: 'contain' }}>
              {GROUPES_STATS.map((groupe) => (
                <fieldset key={groupe.id} className="mt-3 first:mt-0">
                  <legend className="t-label px-2 mb-1">{groupe.label}</legend>
                  {CATALOGUE_STATS.filter((s) => s.groupe === groupe.id).map((stat) => {
                    const rendu = rendus[stat.id]
                    const Icone = rendu?.Icone
                    const coche = coches.has(stat.id)
                    return (
                      <label
                        key={stat.id}
                        className="flex items-center gap-3 min-h-[52px] px-2 py-2 rounded-lg cursor-pointer hover:bg-velin-fonce"
                      >
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={coche}
                          onChange={() => basculer(stat.id)}
                        />
                        <span
                          aria-hidden="true"
                          className="
                            grid place-items-center w-5 h-5 shrink-0 rounded-[6px] border border-solid
                            peer-focus-visible:outline-2 peer-focus-visible:outline-or peer-focus-visible:outline-offset-2
                          "
                          style={coche
                            ? { background: 'var(--or)', borderColor: 'var(--or)', color: 'var(--velin-clair)' }
                            : { borderColor: 'var(--encre-tertiaire)' }}
                        >
                          {coche && <Check size={14} strokeWidth={2.5} />}
                        </span>
                        {Icone && <Icone size={16} strokeWidth={1.75} className="text-or/70 shrink-0" aria-hidden="true" />}
                        <span className="min-w-0 flex-1">
                          <span className="block font-sans text-sm font-medium text-encre">{stat.label}</span>
                          <span className="block font-sans text-[12px] leading-snug text-encre-tertiaire">{stat.description}</span>
                        </span>
                        {rendu && (
                          <span className="shrink-0 max-w-[38%] truncate font-sans text-[12px] tabular-nums text-encre-secondaire">
                            {rendu.valeur}
                          </span>
                        )}
                      </label>
                    )
                  })}
                </fieldset>
              ))}
            </div>

            {/* Pied */}
            <div
              className="flex flex-wrap items-center gap-2 px-5 py-4 md:px-7 border-t border-solid"
              style={{ borderColor: 'var(--border-fin)' }}
            >
              <button
                type="button"
                onClick={() => onChange(tout ? [] : CATALOGUE_STATS.map((s) => s.id))}
                className={`${boutonTexte} -ml-2 text-encre-secondaire hover:text-encre hover:bg-velin-fonce`}
              >
                {tout ? 'Tout décocher' : 'Tout cocher'}
              </button>
              <button
                type="button"
                onClick={() => onChange([...STATS_PAR_DEFAUT])}
                disabled={estDefaut}
                className={`${boutonTexte} text-encre-secondaire hover:text-encre hover:bg-velin-fonce disabled:opacity-40 disabled:pointer-events-none`}
              >
                Par défaut
              </button>
              <span className="ml-auto font-sans text-[12px] text-encre-tertiaire tabular-nums" aria-live="polite">
                {choix.length} / {CATALOGUE_STATS.length}
              </span>
              <button
                type="button"
                onClick={onFermer}
                className={`${boutonTexte} bg-bordeaux text-velin-clair hover:bg-bordeaux-clair`}
              >
                Terminé
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
