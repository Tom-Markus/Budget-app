/**
 * src/components/routine/DetailBloc.jsx
 * ----------------------------------------------------------------------------
 * Fiche d'un bloc de l'agenda (ouverte au toucher, comme un événement de
 * Google Agenda) : horaire, note, Modifier / Supprimer.
 *
 * Mobile : feuille qui monte du bas. PC : fenêtre centrée.
 * Échap ou clic sur le fond : ferme. Le focus revient au bloc d'origine.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Pencil, Trash2, X } from 'lucide-react'
import { couleurBloc, heureDepuisMinutes } from '../../lib/routine'

const EASE = [0.32, 0.72, 0, 1]
const h = (minutes) => heureDepuisMinutes(minutes).replace(':', 'h')

/**
 * @param {object}   props
 * @param {object?}  props.cible       { bloc, debut, fin } ou null (fermé)
 * @param {string}   props.jourLabel   « Jeudi 10 décembre », « Vacances »…
 */
export default function DetailBloc({ cible, jourLabel, onModifier, onSupprimer, onFermer }) {
  return createPortal(
    <AnimatePresence>
      {cible && (
        <Contenu
          key={cible.bloc.id}
          cible={cible}
          jourLabel={jourLabel}
          onModifier={onModifier}
          onSupprimer={onSupprimer}
          onFermer={onFermer}
        />
      )}
    </AnimatePresence>,
    document.body
  )
}

function Contenu({ cible, jourLabel, onModifier, onSupprimer, onFermer }) {
  const { bloc, debut, fin } = cible
  const fermerRef = useRef(onFermer)
  const fermerBoutonRef = useRef(null)
  useEffect(() => { fermerRef.current = onFermer })

  useEffect(() => {
    const origine = document.activeElement
    fermerBoutonRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') fermerRef.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (origine instanceof HTMLElement && origine.isConnected) origine.focus()
    }
  }, [])

  const couleur = couleurBloc(bloc.couleur)

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex items-end md:items-center justify-center md:p-8"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-bloc-titre"
    >
      <div
        className="absolute inset-0"
        style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
        onClick={onFermer}
        aria-hidden="true"
      />

      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
        className="relative w-full md:max-w-md max-h-[88dvh] flex flex-col surface-velin rounded-t-xl rounded-b-none md:rounded-xl shadow-lg"
      >
        {/* En-tête : liseré de couleur + titre + horaire */}
        <div className="flex items-start gap-3 px-5 pt-5 md:px-6 md:pt-6">
          <span className="mt-1.5 w-1 self-stretch rounded-full shrink-0" style={{ background: couleur }} aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="t-label">{jourLabel}</p>
            <h2 id="detail-bloc-titre" className="t-h3 mt-1 break-words">
              {bloc.emoji && <span className="mr-1.5" aria-hidden="true">{bloc.emoji}</span>}
              {bloc.titre}
            </h2>
            <p className="t-body-secondaire mt-0.5 tabular-nums">
              {h(debut)} → {fin >= 24 * 60 ? 'minuit' : h(fin)}
              {!bloc.fin && <span className="text-encre-tertiaire"> · jusqu’au bloc suivant</span>}
            </p>
          </div>
          <button
            ref={fermerBoutonRef}
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="grid place-items-center w-11 h-11 -mr-2 -mt-1 shrink-0 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Note (s'il y en a une) */}
        {bloc.note ? (
          <div className="overflow-y-auto overscroll-contain px-5 md:px-6 py-4">
            <p className="t-meta italic whitespace-pre-line">{bloc.note}</p>
          </div>
        ) : (
          <div className="h-4" aria-hidden="true" />
        )}

        <div
          className="flex items-center gap-2 px-5 md:px-6 pt-3 border-t border-encre/[0.08]"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={onSupprimer}
            className="inline-flex items-center gap-1.5 h-11 px-3 rounded-md text-sm text-encre-tertiaire hover:text-rouge hover:bg-rouge/10"
          >
            <Trash2 size={15} aria-hidden="true" />
            Supprimer
          </button>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onModifier}
            className="inline-flex items-center gap-1.5 h-11 px-5 rounded-md bg-bordeaux text-velin-clair text-sm font-medium hover:bg-bordeaux-clair"
          >
            <Pencil size={15} aria-hidden="true" />
            Modifier
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}
