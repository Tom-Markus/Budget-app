/**
 * src/pages/ProgrammeDuJour.jsx — Routine > Programme du jour
 * ----------------------------------------------------------------------------
 * Une « journée type » par jour de la semaine + une pour les vacances.
 * Chaque utilisateur construit la sienne (vide au départ) :
 *   bloc  = repère de la journée (🌅 Morning — 06:45), avec note et couleur ;
 *   élément = ce qu'on y fait (Douche froide — 10 min).
 *
 *   - Ouvre sur le programme d'aujourd'hui (ou Vacances si le mode vacances
 *     est activé) ; les autres jours restent consultables.
 *   - Aujourd'hui : éléments à cocher, progression, bloc « En cours » et
 *     « À venir » selon l'heure.
 *   - Mode « Modifier » : ajouter / modifier / réordonner / supprimer des
 *     blocs, ou copier le programme d'un autre jour.
 *
 * Données : Supabase (migration 011). Les modifications partent ~0,7 s après
 * la dernière action (une seule requête pour plusieurs changements rapides),
 * et tout ce qui est en attente part quand on quitte la page.
 * Le mode vacances est un réglage de l'appareil (localStorage).
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDown, ArrowUp, Check, Copy, Palmtree, Pencil, Plus, Trash2,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { useAujourdhui } from '../hooks/useAujourdhui'
import PopupConfirmation from '../components/PopupConfirmation'
import FormulaireBloc from '../components/routine/FormulaireBloc'
import {
  ChargementRoutine, ErreurRoutine, MigrationManquante,
} from '../components/routine/EtatRoutine'
import {
  LIMITES, TYPES_JOUR, couleurBloc, dateDepuisISO, estTableManquante, etatBlocs,
  nouvelId, typeJourDe,
} from '../lib/routine'
import * as api from '../lib/routineApi'

const CLE_VACANCES = 'tc:routine:vacances'
const DELAI_SAUVEGARDE = 700

const fmtDate = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const labelType = (id) => TYPES_JOUR.find((t) => t.id === id)?.label ?? id

function lireVacances() {
  try { return localStorage.getItem(CLE_VACANCES) === '1' } catch { return false }
}

function minutesMaintenant() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

/** Copie profonde avec de nouveaux id (les coches d'un jour ne se mélangent pas). */
function copierBlocs(blocs) {
  return blocs.map((b) => ({
    ...b,
    id: nouvelId(),
    items: b.items.map((it) => ({ ...it, id: nouvelId() })),
  }))
}

export default function ProgrammeDuJour() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const aujourdhui = useAujourdhui()

  const [etat, setEtat] = useState('chargement')
  const [erreur, setErreur] = useState('')
  const [programme, setProgramme] = useState({}) // typeJour → blocs[]
  const [coches, setCoches] = useState(() => new Set())
  const [vacances, setVacances] = useState(lireVacances)
  const typeAujourdhui = vacances ? 'vacances' : typeJourDe(aujourdhui)
  const [typeChoisi, setTypeChoisi] = useState(typeAujourdhui)
  const [edition, setEdition] = useState(false)
  const [formulaire, setFormulaire] = useState(null) // { bloc: objet | null }
  const [aSupprimer, setASupprimer] = useState(null)
  const [copie, setCopie] = useState({ source: '', confirmer: false })
  const [maintenant, setMaintenant] = useState(minutesMaintenant)

  // Le jour change (minuit, mode vacances) : on suit si on regardait « aujourd'hui ».
  const [typePrecedent, setTypePrecedent] = useState(typeAujourdhui)
  if (typePrecedent !== typeAujourdhui) {
    setTypePrecedent(typeAujourdhui)
    if (typeChoisi === typePrecedent) setTypeChoisi(typeAujourdhui)
  }

  useEffect(() => {
    const t = setInterval(() => setMaintenant(minutesMaintenant()), 30_000)
    return () => clearInterval(t)
  }, [])

  // ------------------------------------------------------------ Chargement
  const charger = useCallback(async () => {
    if (!user) return
    try {
      setProgramme(await api.chargerProgramme(user.id))
      setEtat('pret')
    } catch (e) {
      if (estTableManquante(e.cause)) { setEtat('migration'); return }
      setErreur(e.message)
      setEtat('erreur')
    }
  }, [user])

  // Fetch au montage : setState après l'await — faux positif (cf. Investments.jsx)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  // Coches du jour (rechargées au passage de minuit)
  useEffect(() => {
    if (!user) return
    let actif = true
    api.chargerCochesProgramme(user.id, aujourdhui)
      .then((ids) => { if (actif) setCoches(ids) })
      .catch((e) => {
        if (actif && !estTableManquante(e.cause)) {
          showToast({ type: 'erreur', message: e.message, duration: 3000 })
        }
      })
    return () => { actif = false }
  }, [user, aujourdhui, showToast])

  // ------------------------------------------------------------ Sauvegardes groupées
  const userRef = useRef(user)
  const toastRef = useRef(showToast)
  useEffect(() => { userRef.current = user; toastRef.current = showToast })

  const attente = useRef({ programme: {}, coches: {} })
  const minuteur = useRef(null)

  const vider = useCallback(async () => {
    clearTimeout(minuteur.current)
    const { programme: prog, coches: ch } = attente.current
    attente.current = { programme: {}, coches: {} }
    const uid = userRef.current?.id
    if (!uid) return
    const envois = [
      ...Object.entries(prog).map(([type, blocs]) => api.enregistrerProgramme(uid, type, blocs)),
      ...Object.entries(ch).map(([jour, ids]) => api.enregistrerCochesProgramme(uid, jour, ids)),
    ]
    const resultats = await Promise.allSettled(envois)
    const echec = resultats.find((r) => r.status === 'rejected')
    if (echec) toastRef.current({ type: 'erreur', message: echec.reason.message, duration: 3500 })
  }, [])

  const planifier = useCallback(() => {
    clearTimeout(minuteur.current)
    minuteur.current = setTimeout(vider, DELAI_SAUVEGARDE)
  }, [vider])

  // On quitte la page ou l'app passe en arrière-plan : tout part tout de suite.
  useEffect(() => {
    const surMasquage = () => { if (document.visibilityState === 'hidden') vider() }
    document.addEventListener('visibilitychange', surMasquage)
    return () => {
      document.removeEventListener('visibilitychange', surMasquage)
      vider()
    }
  }, [vider])

  function changerBlocs(type, transformer) {
    setProgramme((prev) => {
      const blocs = transformer(prev[type] ?? [])
      attente.current.programme[type] = blocs
      return { ...prev, [type]: blocs }
    })
    planifier()
  }

  function basculerItem(id) {
    setCoches((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      attente.current.coches[aujourdhui] = next
      return next
    })
    planifier()
  }

  function changerVacances() {
    const v = !vacances
    setVacances(v)
    try { localStorage.setItem(CLE_VACANCES, v ? '1' : '0') } catch { /* stockage indisponible */ }
  }

  // ------------------------------------------------------------ Dérivés
  const blocs = useMemo(() => programme[typeChoisi] ?? [], [programme, typeChoisi])
  const estAujourdhui = typeChoisi === typeAujourdhui
  const { enCoursId, aVenirId } = useMemo(
    () => (estAujourdhui ? etatBlocs(blocs, maintenant) : { enCoursId: null, aVenirId: null }),
    [estAujourdhui, blocs, maintenant]
  )
  const tousItems = blocs.flatMap((b) => b.items)
  const faits = tousItems.filter((it) => coches.has(it.id)).length
  const sourcesCopie = TYPES_JOUR.filter((t) => t.id !== typeChoisi && (programme[t.id]?.length ?? 0) > 0)

  // ------------------------------------------------------------ Rendu
  if (etat === 'chargement') return <Cadre><ChargementRoutine /></Cadre>
  if (etat === 'migration') return <MigrationManquante />
  if (etat === 'erreur') {
    return <ErreurRoutine message={erreur} onReessayer={() => { setEtat('chargement'); charger() }} />
  }

  function lancerCopie() {
    if (!copie.source) return
    if (blocs.length > 0) { setCopie((c) => ({ ...c, confirmer: true })); return }
    executerCopie()
  }
  function executerCopie() {
    const source = programme[copie.source] ?? []
    changerBlocs(typeChoisi, () => copierBlocs(source))
    setCopie({ source: '', confirmer: false })
    showToast({ type: 'succes', message: `Programme de ${labelType(copie.source)} copié` })
  }

  return (
    <Cadre
      sousTitre={majuscule(fmtDate.format(dateDepuisISO(aujourdhui)))}
      action={(
        <button
          type="button"
          onClick={() => setEdition((v) => !v)}
          aria-pressed={edition}
          className={`inline-flex items-center gap-2 h-11 px-4 rounded-full text-sm font-medium border border-solid transition-colors duration-300 ease-noble
            ${edition
              ? 'bg-nuit text-velin-clair border-nuit'
              : 'border-encre/[0.12] text-encre-secondaire hover:text-encre hover:border-or/50'}`}
        >
          {edition ? <Check size={16} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
          {edition ? 'Terminé' : 'Modifier'}
        </button>
      )}
    >
      {/* ── Choix du jour ── */}
      <section className="space-y-3" aria-label="Choix de la journée type">
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-1 px-1 py-1">
          {TYPES_JOUR.map((t) => {
            const choisi = t.id === typeChoisi
            const duJour = t.id === typeAujourdhui
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeChoisi(t.id)}
                aria-pressed={choisi}
                aria-label={`${t.label}${duJour ? " (aujourd'hui)" : ''}`}
                className={`relative shrink-0 inline-flex items-center gap-1.5 h-11 px-4 rounded-full text-sm font-medium border border-solid transition-colors duration-300 ease-noble
                  ${choisi
                    ? 'bg-nuit text-velin-clair border-nuit'
                    : 'border-encre/[0.12] text-encre-secondaire hover:text-encre hover:border-or/50'}`}
              >
                {t.id === 'vacances' && <Palmtree size={14} aria-hidden="true" />}
                {t.court}
                {duJour && (
                  <span className={`w-1.5 h-1.5 rounded-full ${choisi ? 'bg-or-clair' : 'bg-or'}`} aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={vacances}
          onClick={changerVacances}
          className="inline-flex items-center gap-3 min-h-[44px] text-sm text-encre-secondaire hover:text-encre"
        >
          <span
            className={`relative w-10 h-6 rounded-full transition-colors duration-300 ease-noble ${vacances ? 'bg-or' : 'bg-encre/[0.15]'}`}
            aria-hidden="true"
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-velin-clair shadow-sm transition-transform duration-300 ease-noble ${vacances ? 'translate-x-4' : ''}`}
            />
          </span>
          Je suis en vacances
        </button>
      </section>

      {/* ── Progression du jour ── */}
      {estAujourdhui && tousItems.length > 0 && !edition && (
        <section className="surface-velin p-4 md:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="t-label">Aujourd&rsquo;hui</p>
            <p className="t-chiffre-sm">
              {faits}<span className="text-encre-tertiaire"> / {tousItems.length}</span>
            </p>
          </div>
          <div className="h-1.5 mt-3 rounded-full bg-encre/[0.07] overflow-hidden" aria-hidden="true">
            <motion.div
              className="h-full rounded-full bg-or"
              initial={false}
              animate={{ width: `${Math.round((faits / tousItems.length) * 100)}%` }}
              transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
            />
          </div>
        </section>
      )}

      {/* ── Copie depuis un autre jour (mode Modifier) ── */}
      {edition && sourcesCopie.length > 0 && (
        <section className="surface-velin p-4 flex flex-wrap items-center gap-2">
          <label htmlFor="copie-source" className="t-body-secondaire mr-1">Copier le programme de</label>
          <select
            id="copie-source"
            value={copie.source}
            onChange={(e) => setCopie({ source: e.target.value, confirmer: false })}
            className="h-11 px-3 rounded-md bg-velin-clair border border-encre/[0.12] text-encre"
          >
            <option value="">choisir un jour…</option>
            {sourcesCopie.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <button
            type="button"
            onClick={lancerCopie}
            disabled={!copie.source}
            className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full border border-solid border-encre/[0.12] text-sm text-encre-secondaire hover:text-encre hover:border-or/50 disabled:opacity-40"
          >
            <Copy size={15} aria-hidden="true" />
            Copier ici
          </button>
        </section>
      )}

      {/* ── Blocs ── */}
      {blocs.length === 0 ? (
        <section className="surface-velin liserer-signature p-6 md:p-8 text-center">
          <h2 className="t-h3">Rien de prévu pour {labelType(typeChoisi).toLowerCase() === 'vacances' ? 'les vacances' : `le ${labelType(typeChoisi).toLowerCase()}`}</h2>
          <p className="t-body-secondaire mt-2 max-w-md mx-auto">
            Découpe ta journée en blocs (Morning, École, Soirée…) et ajoute ce que tu y fais.
            {sourcesCopie.length > 0 && !edition && ' Tu peux aussi copier un autre jour via « Modifier ».'}
          </p>
          <button
            type="button"
            onClick={() => { setEdition(true); setFormulaire({ bloc: null }) }}
            className="mt-6 inline-flex items-center gap-1.5 h-11 px-5 rounded-full bg-bordeaux text-velin-clair text-sm font-medium hover:bg-bordeaux-clair"
          >
            <Plus size={16} aria-hidden="true" />
            Ajouter un bloc
          </button>
        </section>
      ) : (
        <ol className="relative space-y-3" aria-label={`Programme — ${labelType(typeChoisi)}`}>
          {blocs.map((b, i) => (
            <Bloc
              key={b.id}
              bloc={b}
              dernier={i === blocs.length - 1}
              enCours={b.id === enCoursId}
              aVenir={b.id === aVenirId}
              cochable={estAujourdhui && !edition}
              coches={coches}
              onBasculer={basculerItem}
              edition={edition}
              onModifier={() => setFormulaire({ bloc: b })}
              onMonter={i > 0 ? () => changerBlocs(typeChoisi, (l) => {
                const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n
              }) : null}
              onDescendre={i < blocs.length - 1 ? () => changerBlocs(typeChoisi, (l) => {
                const n = [...l]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n
              }) : null}
              onSupprimer={() => setASupprimer(b)}
            />
          ))}
        </ol>
      )}

      {edition && blocs.length > 0 && (
        <button
          type="button"
          onClick={() => setFormulaire({ bloc: null })}
          disabled={blocs.length >= LIMITES.blocs}
          className="w-full inline-flex items-center justify-center gap-1.5 h-12 rounded-lg border border-dashed border-encre/[0.2] text-sm text-encre-secondaire hover:text-encre hover:border-or/50 disabled:opacity-40"
        >
          <Plus size={16} aria-hidden="true" />
          Ajouter un bloc
        </button>
      )}

      <FormulaireBloc
        ouvert={!!formulaire}
        bloc={formulaire?.bloc ?? null}
        typeLabel={labelType(typeChoisi)}
        onFermer={() => setFormulaire(null)}
        onEnregistrer={(bloc) => {
          changerBlocs(typeChoisi, (l) => (
            l.some((x) => x.id === bloc.id) ? l.map((x) => (x.id === bloc.id ? bloc : x)) : [...l, bloc]
          ))
          setFormulaire(null)
        }}
      />

      <PopupConfirmation
        isOpen={!!aSupprimer}
        onClose={() => setASupprimer(null)}
        title={aSupprimer ? `Supprimer « ${aSupprimer.titre} » ?` : ''}
        message={aSupprimer?.items.length
          ? `Le bloc et ses ${aSupprimer.items.length} élément${aSupprimer.items.length > 1 ? 's' : ''} seront retirés du ${labelType(typeChoisi).toLowerCase()}.`
          : 'Le bloc sera retiré de cette journée type.'}
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setASupprimer(null) },
          {
            label: 'Supprimer', variant: 'destructive',
            onClick: () => {
              const id = aSupprimer?.id
              setASupprimer(null)
              if (id) changerBlocs(typeChoisi, (l) => l.filter((x) => x.id !== id))
            },
          },
        ]}
      />

      <PopupConfirmation
        isOpen={copie.confirmer}
        onClose={() => setCopie((c) => ({ ...c, confirmer: false }))}
        title={`Remplacer le programme du ${labelType(typeChoisi).toLowerCase()} ?`}
        message={`Ses ${blocs.length} bloc${blocs.length > 1 ? 's' : ''} actuel${blocs.length > 1 ? 's' : ''} seront remplacés par ceux de ${labelType(copie.source).toLowerCase()}.`}
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setCopie((c) => ({ ...c, confirmer: false })) },
          { label: 'Remplacer', variant: 'destructive', onClick: executerCopie },
        ]}
      />
    </Cadre>
  )
}

function Cadre({ children, action = null, sousTitre = '' }) {
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="t-label">Routine</p>
          <h1 className="t-h1 mt-1">Programme du jour</h1>
          {sousTitre && <p className="t-body-secondaire mt-1">{sousTitre}</p>}
        </div>
        {action}
      </header>
      {children}
    </div>
  )
}

function Bloc({
  bloc, dernier, enCours, aVenir, cochable, coches, onBasculer,
  edition, onModifier, onMonter, onDescendre, onSupprimer,
}) {
  const couleur = couleurBloc(bloc.couleur)
  const faits = bloc.items.filter((it) => coches.has(it.id)).length

  return (
    <li className="relative pl-7">
      {/* Fil de la journée */}
      {!dernier && (
        <span className="absolute left-[9px] top-7 -bottom-3 w-px bg-encre/[0.12]" aria-hidden="true" />
      )}
      <span
        className={`absolute left-[3px] top-5 w-[13px] h-[13px] rounded-full ring-4 ring-velin ${enCours ? 'animate-pulse-or' : ''}`}
        style={{ background: couleur }}
        aria-hidden="true"
      />

      <article
        className={`surface-velin p-4 md:p-5 transition-shadow duration-300 ease-noble ${enCours ? 'shadow-md' : ''}`}
        style={enCours ? { borderColor: `color-mix(in srgb, ${couleur} 55%, transparent)` } : undefined}
        aria-current={enCours ? 'time' : undefined}
      >
        <header className="flex items-start justify-between gap-3">
          <h2 className="t-titre-mini-enveloppe min-w-0">
            {bloc.emoji && <span className="mr-1.5" aria-hidden="true">{bloc.emoji}</span>}
            {bloc.titre}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {enCours && (
              <span className="t-label text-[0.6875rem] rounded-full px-2 py-0.5 bg-or text-velin-clair">En cours</span>
            )}
            {aVenir && (
              <span className="t-label text-[0.6875rem] rounded-full px-2 py-0.5 ring-1 ring-inset ring-or/50">À venir</span>
            )}
            {bloc.heure && <span className="t-chiffre-sm text-encre-secondaire">{bloc.heure.replace(':', 'h')}</span>}
          </div>
        </header>

        {bloc.note && <p className="t-meta italic mt-1">{bloc.note}</p>}

        {bloc.items.length > 0 && (
          <ul className={`${cochable ? 'mt-2 -mx-2' : 'mt-3 space-y-1.5'}`}>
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
                      className={`grid place-items-center shrink-0 w-[22px] h-[22px] rounded-full border-2 transition-colors duration-300 ease-noble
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
        )}

        {cochable && bloc.items.length > 1 && faits === bloc.items.length && (
          <p className="t-meta mt-2 flex items-center gap-1">
            <Check size={13} strokeWidth={2.5} className="text-or" aria-hidden="true" />
            Bloc terminé
          </p>
        )}

        {edition && (
          <div className="flex items-center gap-1 mt-3 pt-3 border-t border-encre/[0.08]">
            <button
              type="button"
              onClick={onModifier}
              className="inline-flex items-center gap-1.5 h-11 px-3 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
            >
              <Pencil size={15} aria-hidden="true" />
              Modifier
            </button>
            <span className="flex-1" />
            <BoutonIcone label={`Monter ${bloc.titre}`} onClick={onMonter ?? undefined} disabled={!onMonter}>
              <ArrowUp size={16} />
            </BoutonIcone>
            <BoutonIcone label={`Descendre ${bloc.titre}`} onClick={onDescendre ?? undefined} disabled={!onDescendre}>
              <ArrowDown size={16} />
            </BoutonIcone>
            <button
              type="button"
              onClick={onSupprimer}
              aria-label={`Supprimer ${bloc.titre}`}
              title="Supprimer"
              className="grid place-items-center w-11 h-11 rounded-full text-encre-tertiaire hover:text-rouge hover:bg-rouge/10"
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </article>
    </li>
  )
}

function BoutonIcone({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid place-items-center w-11 h-11 rounded-full text-encre-secondaire hover:text-encre hover:bg-encre/[0.05] disabled:opacity-30 disabled:cursor-not-allowed"
      {...props}
    >
      {children}
    </button>
  )
}
