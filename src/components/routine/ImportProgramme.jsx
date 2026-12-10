/**
 * src/components/routine/ImportProgramme.jsx
 * ----------------------------------------------------------------------------
 * « Importer » : coller tout un programme en texte (format : lib/programmeTexte).
 * Aperçu en direct de ce qui sera remplacé (jour · mode, nombre de blocs) et
 * des lignes ignorées. Rien n'est enregistré ici : `onImporter` reçoit les
 * programmes lus, la page demande confirmation si elle écrase un jour rempli.
 *
 * « Partir de mon programme » remplit la zone avec le programme actuel en
 * texte : on le modifie, on le recolle ailleurs, on le garde de côté.
 *
 * Mobile : feuille qui monte du bas. PC : fenêtre centrée. Échap ou clic sur
 * le fond : ferme. Le focus revient ensuite sur le bouton d'origine.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, X } from 'lucide-react'
import { lireProgrammeTexte, texteDepuisProgramme } from '../../lib/programmeTexte'

const EASE = [0.32, 0.72, 0, 1]
const AVERTISSEMENTS_VISIBLES = 6

const EXEMPLE = `## Lundi · Papa
07:15-08:00 🌅 Morning #or
- Douche froide (10 min)
- Déjeuner (10 min)
08:30-16:20 🏫 École #bleu

## Samedi
09:00-10:45 🌅 Morning longue #or

## Vacances
10:00-11:00 🌅 Morning longue #or`

/**
 * @param {object}   props
 * @param {boolean}  props.ouvert
 * @param {object}   props.programme   programme actuel (type → blocs, tous modes)
 * @param {string}   props.texte       texte collé (gardé par la page : il survit
 *                                     à la fenêtre de confirmation)
 * @param {Function} props.onTexte     (texte) => void
 * @param {Function} props.onFermer
 * @param {Function} props.onImporter  (programmes: [{ type, mode, label, blocs }]) => void
 */
export default function ImportProgramme({ ouvert, programme, texte, onTexte, onFermer, onImporter }) {
  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <Contenu programme={programme} texte={texte} onTexte={onTexte} onFermer={onFermer} onImporter={onImporter} />
      )}
    </AnimatePresence>,
    document.body
  )
}

function Contenu({ programme, texte, onTexte, onFermer, onImporter }) {
  const zoneRef = useRef(null)
  const lu = useMemo(() => lireProgrammeTexte(texte), [texte])
  const actuel = useMemo(() => texteDepuisProgramme(programme), [programme])
  const nbBlocs = lu.programmes.reduce((n, p) => n + p.blocs.length, 0)

  const fermerRef = useRef(onFermer)
  useEffect(() => { fermerRef.current = onFermer })

  useEffect(() => {
    const origine = document.activeElement
    zoneRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') fermerRef.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (origine instanceof HTMLElement) origine.focus()
    }
  }, [])

  function importer(e) {
    e.preventDefault()
    if (lu.programmes.length > 0) onImporter(lu.programmes)
  }

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex items-end md:items-center justify-center md:p-8"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-programme-titre"
    >
      <div
        className="absolute inset-0"
        style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
        onClick={onFermer}
        aria-hidden="true"
      />

      <motion.form
        onSubmit={importer}
        noValidate
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
        className="
          relative w-full md:max-w-2xl max-h-[92dvh] flex flex-col
          surface-velin rounded-t-xl rounded-b-none md:rounded-xl shadow-lg
        "
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 px-5 pt-5 md:px-6 md:pt-6">
          <div>
            <p className="t-label">Programme du jour</p>
            <h2 id="import-programme-titre" className="t-h3 mt-1">Importer un programme</h2>
          </div>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="grid place-items-center w-11 h-11 -mr-2 -mt-1 shrink-0 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Corps défilable */}
        <div className="overflow-y-auto overscroll-contain px-5 md:px-6 py-4 space-y-4">
          <div id="import-aide" className="t-meta space-y-1.5">
            <p>
              Un titre par jour, puis un bloc par ligne. Les lignes qui commencent
              par « - » sous un bloc forment sa note.
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              <li>« Lundi · Papa » ou « Lundi · Maman » : la semaine de ce parent.</li>
              <li>« Samedi » sans parent : le même jour dans les deux semaines.</li>
              <li>« Vacances » : le programme des vacances.</li>
              <li>Couleurs : #or #bleu #vert #bordeaux #violet #gris.</li>
            </ul>
            <p>Seuls les jours écrits sont remplacés ; les autres ne bougent pas.</p>
          </div>

          <details className="group">
            {/* inline-flex retire le triangle natif : la flèche le remplace */}
            <summary className="inline-flex items-center gap-1 min-h-[44px] cursor-pointer t-label text-encre-secondaire hover:text-encre">
              Voir un exemple
              <ChevronDown size={14} aria-hidden="true" className="transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <pre className="mt-1 p-3 rounded-md bg-encre/[0.04] text-[13px] leading-relaxed text-encre-secondaire whitespace-pre-wrap">{EXEMPLE}</pre>
          </details>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="import-texte" className="t-label">Texte du programme</label>
              {actuel && (
                <button
                  type="button"
                  onClick={() => { onTexte(actuel); zoneRef.current?.focus() }}
                  className="h-11 px-3 -mr-3 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
                >
                  Partir de mon programme
                </button>
              )}
            </div>
            <textarea
              id="import-texte"
              ref={zoneRef}
              value={texte}
              onChange={(e) => onTexte(e.target.value)}
              aria-describedby="import-aide import-apercu"
              rows={10}
              spellCheck={false}
              placeholder={'## Lundi · Papa\n07:15-08:00 🌅 Morning #or\n- Douche froide (10 min)'}
              className="
                block w-full mt-1.5 px-3 py-2.5 rounded-md resize-y
                bg-velin-clair border border-solid border-encre/[0.12] focus:border-or/50
                text-sm leading-relaxed text-encre placeholder:text-encre-tertiaire tabular-nums
              "
            />
          </div>

          {/* Aperçu */}
          <div id="import-apercu" aria-live="polite" className="space-y-2">
            {texte.trim() && lu.programmes.length === 0 && (
              <p className="t-meta" style={{ color: 'var(--rouge)' }}>
                Aucun jour reconnu. Commence par un titre comme « Lundi · Papa », puis une ligne « 07:15-08:00 Morning ».
              </p>
            )}
            {lu.programmes.length > 0 && (
              <>
                <p className="t-label">
                  {lu.programmes.length} jour{lu.programmes.length > 1 ? 's' : ''} · {nbBlocs} bloc{nbBlocs > 1 ? 's' : ''}
                </p>
                <ul className="flex flex-wrap gap-1.5" aria-label="Jours qui seront remplacés">
                  {lu.programmes.map((p) => (
                    <li
                      key={`${p.type}:${p.mode}`}
                      className="px-2.5 py-1 rounded-full text-[13px] bg-encre/[0.05] text-encre-secondaire tabular-nums"
                    >
                      {p.label} <span className="text-encre-tertiaire">· {p.blocs.length}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {lu.avertissements.length > 0 && (
              <div className="rounded-md p-3 bg-encre/[0.04]">
                <p className="t-label">À vérifier</p>
                <ul className="mt-1 space-y-0.5 t-meta">
                  {lu.avertissements.slice(0, AVERTISSEMENTS_VISIBLES).map((a, i) => (
                    <li key={i}>
                      <span className="tabular-nums">Ligne {a.ligne}</span> : {a.message}
                    </li>
                  ))}
                  {lu.avertissements.length > AVERTISSEMENTS_VISIBLES && (
                    <li>Et {lu.avertissements.length - AVERTISSEMENTS_VISIBLES} autre(s).</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Pied */}
        <div
          className="flex justify-end gap-2 px-5 md:px-6 pt-3 border-t border-encre/[0.08]"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={onFermer}
            className="h-11 px-4 rounded-md text-encre-secondaire hover:text-encre hover:bg-velin-fonce"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={lu.programmes.length === 0}
            className="h-11 px-5 rounded-md bg-bordeaux text-velin-clair font-medium hover:bg-bordeaux-clair disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Importer
          </button>
        </div>
      </motion.form>
    </motion.div>
  )
}
