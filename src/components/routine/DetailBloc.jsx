/**
 * src/components/routine/DetailBloc.jsx
 * ----------------------------------------------------------------------------
 * Fiche d'un bloc de l'agenda (ouverte au toucher, comme un événement de
 * Google Agenda) : horaire, note, éléments à cocher, Modifier / Supprimer.
 *
 * Mobile : feuille qui monte du bas. PC : fenêtre centrée.
 * Échap ou clic sur le fond : ferme. Le focus revient au bloc d'origine.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import { couleurBloc, heureDepuisMinutes } from '../../lib/routine'

const EASE = [0.32, 0.72, 0, 1]
const h = (minutes) => heureDepuisMinutes(minutes).replace(':', 'h')

/**
 * @param {object}   props
 * @param {object?}  props.cible       { bloc, debut, fin } ou null (fermé)
 * @param {string}   props.jourLabel   « Jeudi 10 décembre », « Vacances »…
 * @param {boolean}  props.cochable    les éléments se cochent pour ce jour
 * @param {string}   props.aideCoches  phrase affichée quand ce n'est pas cochable
 * @param {Set}      props.coches      id des éléments cochés ce jour-là
 */
export default function DetailBloc({
  cible, jourLabel, cochable, aideCoches, coches, onBasculer, onModifier, onSupprimer, onFermer,
}) {
  return createPortal(
    <AnimatePresence>
      {cible && (
        <Contenu
          key={cible.bloc.id}
          cible={cible}
          jourLabel={jourLabel}
          cochable={cochable}
          aideCoches={aideCoches}
          coches={coches}
          onBasculer={onBasculer}
          onModifier={onModifier}
          onSupprimer={onSupprimer}
          onFermer={onFermer}
        />
      )}
    </AnimatePresence>,
    document.body
  )
}

function Contenu({
  cible, jourLabel, cochable, aideCoches, coches, onBasculer, onModifier, onSupprimer, onFermer,
}) {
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
  const faits = bloc.items.filter((it) => coches.has(it.id)).length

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

        <div className="overflow-y-auto overscroll-contain px-5 md:px-6 py-4 space-y-3">
          {bloc.note && <p className="t-meta italic">{bloc.note}</p>}

          {bloc.items.length === 0 ? (
            <p className="t-meta">Aucun élément dans ce bloc.</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <p className="t-label">Éléments</p>
                {cochable && (
                  <p className="t-meta tabular-nums">{faits} / {bloc.items.length}</p>
                )}
              </div>
              <ul className={cochable ? '-mx-2' : 'space-y-1.5'}>
                {bloc.items.map((it) => {
                  const fait = coches.has(it.id)
                  if (!cochable) {
                    return (
                      <li key={it.id} className="flex items-baseline justify-between gap-3 t-body-secondaire">
                        <span className="flex items-baseline gap-2 min-w-0">
                          <span className="w-1 h-1 rounded-full bg-encre-tertiaire shrink-0 translate-y-[-3px]" aria-hidden="true" />
                          <span className="min-w-0">{it.label}</span>
                        </span>
                        {it.duree && <span className="t-meta shrink-0 tabular-nums">{it.duree}</span>}
                      </li>
                    )
                  }
                  return (
                    <li key={it.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={fait}
                        onClick={() => onBasculer(it.id)}
                        className="w-full flex items-center gap-3 min-h-[44px] px-2 rounded-md text-left hover:bg-encre/[0.04]"
                      >
                        <span
                          className={`grid place-items-center shrink-0 w-[22px] h-[22px] rounded-full border-2 border-solid transition-colors duration-300 ease-noble
                            ${fait ? 'bg-or border-or text-velin-clair' : 'border-encre/[0.2] text-transparent'}`}
                          aria-hidden="true"
                        >
                          <Check size={13} strokeWidth={3} />
                        </span>
                        <span className={`flex-1 min-w-0 transition-colors duration-300 ${fait ? 'line-through text-encre-tertiaire' : 'text-encre'}`}>
                          {it.label}
                        </span>
                        {it.duree && <span className="t-meta shrink-0 tabular-nums">{it.duree}</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {!cochable && aideCoches && <p className="t-meta">{aideCoches}</p>}
            </>
          )}
        </div>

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
