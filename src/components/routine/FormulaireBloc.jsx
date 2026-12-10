/**
 * src/components/routine/FormulaireBloc.jsx
 * ----------------------------------------------------------------------------
 * Création / modification d'un bloc du programme (ex. « 🌅 Morning —
 * 06:45 → 07:30 ») et de ses éléments (« Douche froide — 10 min »).
 * Nouveau bloc : on peut l'ajouter à plusieurs jours d'un coup.
 *
 * Mobile : feuille qui monte du bas, défilable. PC : fenêtre centrée.
 * Échap ou clic sur le fond : ferme sans enregistrer. Le focus revient
 * ensuite sur le bouton qui a ouvert le formulaire.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react'
import { COULEURS_BLOC, LIMITES, nouvelId } from '../../lib/routine'

const EASE = [0.32, 0.72, 0, 1]

// border-solid : le reset global « input { border: none } » met le style de
// bordure à none, que la classe `border` (épaisseur seule) ne rétablit pas.
// Pas de w-full ici : chaque champ fixe sa largeur (sinon conflit avec w-20).
const champ = `
  h-11 px-3 rounded-md bg-velin-clair border border-solid border-encre/[0.12]
  text-encre placeholder:text-encre-tertiaire focus:border-or/50
`

function blocVide(initial) {
  return {
    id: nouvelId(), emoji: '', titre: '', heure: initial?.heure ?? '', fin: initial?.fin ?? '',
    couleur: 'or', note: '', items: [],
  }
}

/**
 * @param {object}   props
 * @param {boolean}  props.ouvert
 * @param {object?}  props.bloc        bloc à modifier, ou null pour en créer un
 * @param {object?}  props.initial     nouveau bloc : { heure, fin } pré-remplis
 * @param {string}   props.typeLabel   « Lundi »… (affiché dans le titre)
 * @param {Array?}   props.joursChoix  nouveau bloc : jours proposés [{ id, court, label }]
 * @param {string[]} props.joursInitiaux jours cochés au départ
 * @param {Function} props.onFermer
 * @param {Function} props.onEnregistrer (blocPropre, jours: string[]) => void
 */
export default function FormulaireBloc({
  ouvert, bloc, initial = null, typeLabel, joursChoix = null, joursInitiaux = [], onFermer, onEnregistrer,
}) {
  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <Contenu
          key={bloc?.id ?? 'nouveau'}
          bloc={bloc}
          initial={initial}
          typeLabel={typeLabel}
          joursChoix={bloc ? null : joursChoix}
          joursInitiaux={joursInitiaux}
          onFermer={onFermer}
          onEnregistrer={onEnregistrer}
        />
      )}
    </AnimatePresence>,
    document.body
  )
}

function Contenu({ bloc, initial, typeLabel, joursChoix, joursInitiaux, onFermer, onEnregistrer }) {
  const [f, setF] = useState(() => (bloc ? { fin: '', ...structuredClone(bloc) } : blocVide(initial)))
  const [jours, setJours] = useState(() => new Set(joursInitiaux))
  const [tente, setTente] = useState(false)
  const titreRef = useRef(null)
  const dernierItemRef = useRef(null)
  const [focusDernier, setFocusDernier] = useState(false)

  // onFermer peut changer à chaque rendu du parent : on garde la dernière
  // version dans une ref pour n'installer l'écoute d'Échap qu'une fois.
  const fermerRef = useRef(onFermer)
  useEffect(() => { fermerRef.current = onFermer })

  // Focus : titre à l'ouverture ; retour sur l'élément d'origine à la fermeture
  useEffect(() => {
    const origine = document.activeElement
    titreRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') fermerRef.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (origine instanceof HTMLElement) origine.focus()
    }
  }, [])

  useEffect(() => {
    if (!focusDernier) return
    dernierItemRef.current?.focus()
    setFocusDernier(false) // eslint-disable-line react-hooks/set-state-in-effect -- remise à zéro d'un drapeau ponctuel
  }, [focusDernier])

  const maj = (champs) => setF((x) => ({ ...x, ...champs }))
  const majItem = (id, champs) => setF((x) => ({
    ...x, items: x.items.map((it) => (it.id === id ? { ...it, ...champs } : it)),
  }))
  const deplacerItem = (i, sens) => setF((x) => {
    const items = [...x.items]
    const j = i + sens
    if (j < 0 || j >= items.length) return x
    ;[items[i], items[j]] = [items[j], items[i]]
    return { ...x, items }
  })
  const ajouterItem = () => {
    if (f.items.length >= LIMITES.itemsParBloc) return
    setF((x) => ({ ...x, items: [...x.items, { id: nouvelId(), label: '', duree: '' }] }))
    setFocusDernier(true)
  }

  function enregistrer(e) {
    e.preventDefault()
    setTente(true)
    if (!f.titre.trim()) { titreRef.current?.focus(); return }
    if (!f.heure || f.fin === f.heure || (joursChoix && jours.size === 0)) return
    const ordre = joursChoix?.map((j) => j.id) ?? []
    onEnregistrer({
      ...f,
      titre: f.titre.trim(),
      emoji: f.emoji.trim(),
      note: f.note.trim(),
      items: f.items
        .map((it) => ({ ...it, label: it.label.trim(), duree: it.duree.trim() }))
        .filter((it) => it.label),
    }, ordre.filter((id) => jours.has(id)))
  }

  const titreInvalide = tente && !f.titre.trim()
  const heureInvalide = tente && !f.heure
  const finInvalide = !!f.fin && f.fin === f.heure
  const joursInvalides = tente && !!joursChoix && jours.size === 0
  const basculerJour = (id) => setJours((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex items-end md:items-center justify-center md:p-8"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, ease: EASE }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="formulaire-bloc-titre"
    >
      <div
        className="absolute inset-0"
        style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
        onClick={onFermer}
        aria-hidden="true"
      />

      <motion.form
        onSubmit={enregistrer}
        noValidate
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.35, ease: EASE }}
        className="
          relative w-full md:max-w-lg max-h-[92dvh] flex flex-col
          surface-velin rounded-t-xl rounded-b-none md:rounded-xl shadow-lg
        "
      >
        {/* En-tête */}
        <div className="flex items-start justify-between gap-4 px-5 pt-5 md:px-6 md:pt-6">
          <div>
            <p className="t-label">{typeLabel}</p>
            <h2 id="formulaire-bloc-titre" className="t-h3 mt-1">
              {bloc ? 'Modifier le bloc' : 'Nouveau bloc'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="grid place-items-center w-11 h-11 -mr-2 -mt-1 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {/* Corps défilable */}
        <div className="overflow-y-auto overscroll-contain px-5 md:px-6 py-4 space-y-4">
          <div className="grid grid-cols-[4.5rem_1fr] gap-3">
            <label className="block">
              <span className="t-label">Emoji</span>
              <input
                value={f.emoji}
                onChange={(e) => maj({ emoji: e.target.value })}
                maxLength={LIMITES.emoji}
                placeholder="🌅"
                className={`${champ} w-full mt-1.5 text-center text-lg`}
              />
            </label>
            <label className="block">
              <span className="t-label">Titre *</span>
              <input
                ref={titreRef}
                value={f.titre}
                onChange={(e) => maj({ titre: e.target.value })}
                maxLength={LIMITES.titre}
                placeholder="Morning, École, Soirée…"
                aria-invalid={titreInvalide}
                aria-describedby={titreInvalide ? 'titre-erreur' : undefined}
                className={`${champ} w-full mt-1.5 ${titreInvalide ? 'border-rouge' : ''}`}
              />
              {titreInvalide && (
                <span id="titre-erreur" className="block mt-1 text-[13px]" style={{ color: 'var(--rouge)' }}>
                  Donne un titre au bloc.
                </span>
              )}
            </label>
          </div>

          {joursChoix && (
            <fieldset aria-describedby={joursInvalides ? 'jours-erreur' : undefined}>
              <legend className="t-label">Jours</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {joursChoix.map((j) => (
                  <label key={j.id} className="cursor-pointer">
                    <input
                      type="checkbox"
                      checked={jours.has(j.id)}
                      onChange={() => basculerJour(j.id)}
                      className="peer sr-only"
                    />
                    <span className="sr-only">{j.label}</span>
                    <span
                      aria-hidden="true"
                      className="inline-grid place-items-center min-w-[44px] h-11 px-2.5 rounded-full text-sm font-medium border border-solid
                        border-encre/[0.12] text-encre-secondaire transition-colors duration-200
                        peer-checked:bg-nuit peer-checked:border-nuit peer-checked:text-velin-clair
                        peer-focus-visible:ring-2 peer-focus-visible:ring-or"
                    >
                      {j.court}
                    </span>
                  </label>
                ))}
              </div>
              {joursInvalides && (
                <span id="jours-erreur" className="block mt-1 text-[13px]" style={{ color: 'var(--rouge)' }}>
                  Choisis au moins un jour.
                </span>
              )}
            </fieldset>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="t-label">Début *</span>
              <input
                type="time"
                value={f.heure}
                onChange={(e) => maj({ heure: e.target.value })}
                aria-invalid={heureInvalide}
                aria-describedby={heureInvalide ? 'heure-erreur' : undefined}
                className={`${champ} w-full mt-1.5 tabular-nums ${heureInvalide ? 'border-rouge' : ''}`}
              />
              {heureInvalide && (
                <span id="heure-erreur" className="block mt-1 text-[13px]" style={{ color: 'var(--rouge)' }}>
                  Choisis une heure de début.
                </span>
              )}
            </label>
            <label className="block">
              <span className="t-label">Fin</span>
              <input
                type="time"
                value={f.fin}
                onChange={(e) => maj({ fin: e.target.value })}
                aria-invalid={finInvalide}
                aria-describedby="fin-aide"
                className={`${champ} w-full mt-1.5 tabular-nums ${finInvalide ? 'border-rouge' : ''}`}
              />
              <span
                id="fin-aide"
                className="block mt-1 text-[13px] text-encre-tertiaire"
                style={finInvalide ? { color: 'var(--rouge)' } : undefined}
              >
                {finInvalide ? 'La fin doit être différente du début.' : 'Vide : jusqu’au bloc suivant.'}
              </span>
            </label>
          </div>

          <div>
            <fieldset>
              <legend className="t-label">Couleur</legend>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {COULEURS_BLOC.map((c) => (
                  <label key={c.id} className="relative grid place-items-center w-9 h-11 cursor-pointer">
                    <input
                      type="radio"
                      name="couleur-bloc"
                      value={c.id}
                      checked={f.couleur === c.id}
                      onChange={() => maj({ couleur: c.id })}
                      className="peer sr-only"
                    />
                    <span className="sr-only">{c.label}</span>
                    <span
                      className="w-6 h-6 rounded-full ring-offset-2 ring-offset-velin-clair peer-checked:ring-2 peer-checked:ring-encre/60 peer-focus-visible:ring-2 peer-focus-visible:ring-or"
                      style={{ background: c.css }}
                      aria-hidden="true"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <label className="block">
            <span className="t-label">Note</span>
            <textarea
              value={f.note}
              onChange={(e) => maj({ note: e.target.value })}
              maxLength={LIMITES.note}
              rows={2}
              placeholder="Ex. Journal de bord en voiture"
              className={`${champ} w-full h-auto py-2.5 mt-1.5 resize-none`}
            />
          </label>

          {/* Éléments */}
          <fieldset>
            <legend className="t-label">Éléments</legend>
            {f.items.length === 0 && (
              <p className="t-meta mt-1.5">Aucun élément. Un bloc peut aussi rester un simple repère horaire.</p>
            )}
            <ul className="mt-2 space-y-2">
              {f.items.map((it, i) => (
                <li key={it.id} className="flex items-center gap-1.5">
                  <input
                    ref={i === f.items.length - 1 ? dernierItemRef : undefined}
                    value={it.label}
                    onChange={(e) => majItem(it.id, { label: e.target.value })}
                    maxLength={LIMITES.label}
                    placeholder="Ex. Douche froide"
                    aria-label={`Élément ${i + 1}`}
                    className={`${champ} flex-1 min-w-0`}
                  />
                  <input
                    value={it.duree}
                    onChange={(e) => majItem(it.id, { duree: e.target.value })}
                    maxLength={LIMITES.duree}
                    placeholder="10 min"
                    aria-label={`Durée de l'élément ${i + 1}`}
                    className={`${champ} w-20 shrink-0 text-center`}
                  />
                  <span className="hidden sm:flex">
                    <BoutonIcone label="Monter" onClick={() => deplacerItem(i, -1)} disabled={i === 0}>
                      <ArrowUp size={15} />
                    </BoutonIcone>
                    <BoutonIcone label="Descendre" onClick={() => deplacerItem(i, 1)} disabled={i === f.items.length - 1}>
                      <ArrowDown size={15} />
                    </BoutonIcone>
                  </span>
                  <BoutonIcone
                    label={`Retirer l'élément ${i + 1}`}
                    onClick={() => setF((x) => ({ ...x, items: x.items.filter((y) => y.id !== it.id) }))}
                  >
                    <Trash2 size={15} />
                  </BoutonIcone>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={ajouterItem}
              disabled={f.items.length >= LIMITES.itemsParBloc}
              className="mt-3 inline-flex items-center gap-1.5 h-11 px-4 rounded-full border border-dashed border-encre/[0.2] text-sm text-encre-secondaire hover:text-encre hover:border-or/50 disabled:opacity-40"
            >
              <Plus size={15} aria-hidden="true" />
              Ajouter un élément
            </button>
          </fieldset>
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
            className="h-11 px-5 rounded-md bg-bordeaux text-velin-clair font-medium hover:bg-bordeaux-clair"
          >
            Enregistrer
          </button>
        </div>
      </motion.form>
    </motion.div>
  )
}

function BoutonIcone({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid place-items-center w-11 h-11 shrink-0 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05] disabled:opacity-30"
      {...props}
    >
      {children}
    </button>
  )
}
