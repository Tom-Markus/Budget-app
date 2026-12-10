/**
 * src/pages/Habitudes.jsx — Routine > Habitudes
 * ----------------------------------------------------------------------------
 * Suivi d'habitudes en tableau, comme dans Notion : une ligne par habitude,
 * une colonne par jour de la semaine (lundi → dimanche), une case à cocher
 * dans chaque cellule. Chaque utilisateur crée sa propre liste (vide au départ).
 *
 *   - Flèches ‹ › : semaines précédentes (les jours passés restent
 *     modifiables pour rattraper un oubli ; les jours à venir non).
 *   - Par habitude : série de jours consécutifs (🔥) et score de la semaine.
 *   - Par jour : nombre d'habitudes tenues (en-tête de colonne).
 *   - Mode « Modifier » : renommer, réordonner, supprimer ; ajout en bas.
 *
 * Mobile : chaque habitude tient sur deux lignes (nom + score, puis les 7
 * cases alignées sous les jours) pour garder des cases de 44 px sans
 * défilement horizontal. PC : nom | 7 jours | score sur une seule ligne.
 *
 * Données : Supabase (migration 011), synchronisées entre appareils.
 * Une coche s'affiche tout de suite et est annulée si l'envoi échoue.
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { useAujourdhui } from '../hooks/useAujourdhui'
import PopupConfirmation from '../components/PopupConfirmation'
import {
  ChargementRoutine, ErreurRoutine, MigrationManquante,
} from '../components/routine/EtatRoutine'
import {
  LIMITES, ajouterJours, dateDepuisISO, dateLocaleISO, estTableManquante, joursDeLaSemaine, serieEnCours,
} from '../lib/routine'
import * as api from '../lib/routineApi'

const JOURS_HISTORIQUE = 400 // ~13 mois de coches chargées (séries + semaines passées)

const fmtJourCourt = new Intl.DateTimeFormat('fr-BE', { weekday: 'short' })
const fmtJourLong = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourMois = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const AUCUNE = new Set()

// Grille commune à l'en-tête et aux lignes : mobile = 7 colonnes (nom et
// score au-dessus des cases), PC = nom | 7 jours | score.
const GRILLE = 'grid grid-cols-7 md:grid-cols-[minmax(0,1fr)_repeat(7,3.25rem)_5.5rem] items-center'

export default function Habitudes() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const aujourdhui = useAujourdhui()

  const [etat, setEtat] = useState('chargement') // chargement | pret | migration | erreur
  const [erreur, setErreur] = useState('')
  const [habitudes, setHabitudes] = useState([])
  const [coches, setCoches] = useState(() => new Map()) // id → Set<jour>
  const [jourRepere, setJourRepere] = useState(aujourdhui) // un jour de la semaine affichée
  const [edition, setEdition] = useState(false)
  const [nouveauNom, setNouveauNom] = useState('')
  const [aSupprimer, setASupprimer] = useState(null)
  const [occupe, setOccupe] = useState(false)

  const charger = useCallback(async () => {
    if (!user) return
    try {
      const [liste, mapCoches] = await Promise.all([
        api.chargerHabitudes(user.id),
        api.chargerCochesHabitudes(user.id, ajouterJours(dateLocaleISO(), -JOURS_HISTORIQUE)),
      ])
      setHabitudes(liste)
      setCoches(mapCoches)
      setEtat('pret')
    } catch (e) {
      if (estTableManquante(e.cause)) { setEtat('migration'); return }
      setErreur(e.message)
      setEtat('erreur')
    }
  }, [user])

  // Fetch au montage : les setState ont lieu après l'await (asynchrones) —
  // faux positif de set-state-in-effect (même cas que Investments.jsx).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { charger() }, [charger])

  function reessayer() {
    setEtat('chargement')
    charger()
  }

  // Minuit passé app ouverte : si on regardait la semaine en cours, on suit.
  const [aujourdhuiPrecedent, setAujourdhuiPrecedent] = useState(aujourdhui)
  if (aujourdhuiPrecedent !== aujourdhui) {
    setAujourdhuiPrecedent(aujourdhui)
    if (joursDeLaSemaine(jourRepere).includes(aujourdhuiPrecedent)) setJourRepere(aujourdhui)
  }

  const semaine = useMemo(() => joursDeLaSemaine(jourRepere), [jourRepere])
  const semaineCourante = semaine.includes(aujourdhui)
  const joursEcoules = semaine.filter((j) => j <= aujourdhui).length

  const estCoche = (id, jour) => coches.get(id)?.has(jour) ?? false

  // ---------------------------------------------------------------- Actions
  async function basculer(habitude, jour) {
    if (jour > aujourdhui) return
    const avant = estCoche(habitude.id, jour)
    const appliquer = (coche) => setCoches((prev) => {
      const next = new Map(prev)
      const jours = new Set(next.get(habitude.id) ?? [])
      if (coche) jours.add(jour); else jours.delete(jour)
      next.set(habitude.id, jours)
      return next
    })
    appliquer(!avant)
    try {
      await api.cocherHabitude(user.id, habitude.id, jour, !avant)
    } catch (e) {
      appliquer(avant)
      showToast({ type: 'erreur', message: e.message, duration: 3000 })
    }
  }

  async function ajouter(e) {
    e.preventDefault()
    const nom = nouveauNom.trim()
    if (!nom || occupe) return
    setOccupe(true)
    try {
      const creee = await api.creerHabitude(user.id, nom, habitudes.length)
      setHabitudes((h) => [...h, creee])
      setNouveauNom('')
      // Première habitude créée depuis l'écran vide : on reste en mode
      // construction pour enchaîner les ajouts.
      if (habitudes.length === 0) setEdition(true)
    } catch (err) {
      showToast({ type: 'erreur', message: err.message, duration: 3000 })
    } finally {
      setOccupe(false)
    }
  }

  async function renommer(habitude, nom) {
    const propre = nom.trim().slice(0, LIMITES.nomHabitude)
    if (!propre || propre === habitude.nom) return
    setHabitudes((h) => h.map((x) => (x.id === habitude.id ? { ...x, nom: propre } : x)))
    try {
      await api.renommerHabitude(habitude.id, propre)
    } catch (err) {
      setHabitudes((h) => h.map((x) => (x.id === habitude.id ? habitude : x)))
      showToast({ type: 'erreur', message: err.message, duration: 3000 })
    }
  }

  async function deplacer(index, sens) {
    const cible = index + sens
    if (cible < 0 || cible >= habitudes.length) return
    const avant = habitudes
    const next = [...habitudes]
    ;[next[index], next[cible]] = [next[cible], next[index]]
    setHabitudes(next)
    try {
      await api.reordonnerHabitudes(next.map((h) => h.id))
    } catch (err) {
      setHabitudes(avant)
      showToast({ type: 'erreur', message: err.message, duration: 3000 })
    }
  }

  async function supprimer() {
    const habitude = aSupprimer
    setASupprimer(null)
    if (!habitude) return
    try {
      await api.supprimerHabitude(habitude.id)
      setHabitudes((h) => h.filter((x) => x.id !== habitude.id))
      if (habitudes.length === 1) setEdition(false)
    } catch (err) {
      showToast({ type: 'erreur', message: err.message, duration: 3000 })
    }
  }

  // ---------------------------------------------------------------- Rendu
  if (etat === 'chargement') return <Cadre><ChargementRoutine /></Cadre>
  if (etat === 'migration') return <MigrationManquante />
  if (etat === 'erreur') return <ErreurRoutine message={erreur} onReessayer={reessayer} />

  const vide = habitudes.length === 0
  const totalSemaine = habitudes.reduce(
    (n, h) => n + semaine.filter((j) => estCoche(h.id, j)).length, 0
  )
  const possibleSemaine = habitudes.length * joursEcoules
  const titreSemaine = semaineCourante
    ? 'Cette semaine'
    : `Semaine du ${fmtJourMois.format(dateDepuisISO(semaine[0]))} au ${fmtJourMois.format(dateDepuisISO(semaine[6]))}`

  return (
    <Cadre
      action={!vide && (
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
      {vide ? (
        <section className="surface-velin liserer-signature p-6 md:p-8 text-center">
          <h2 className="t-h3">Aucune habitude pour l&rsquo;instant</h2>
          <p className="t-body-secondaire mt-2 max-w-md mx-auto">
            Ajoute les habitudes que tu veux tenir chaque jour. Commence petit :
            3 à 5 habitudes tenues valent mieux que 20 abandonnées.
          </p>
          <FormulaireAjout
            valeur={nouveauNom} onChange={setNouveauNom} onSubmit={ajouter} occupe={occupe}
            className="mt-6 max-w-md mx-auto"
          />
        </section>
      ) : edition ? (
        <>
          <ul className="space-y-2.5" aria-label="Modifier les habitudes">
            {habitudes.map((h, i) => (
              <LigneEdition
                key={h.id}
                habitude={h}
                index={i}
                total={habitudes.length}
                onRenommer={(nom) => renommer(h, nom)}
                onDeplacer={(sens) => deplacer(i, sens)}
                onSupprimer={() => setASupprimer(h)}
              />
            ))}
          </ul>
          <FormulaireAjout valeur={nouveauNom} onChange={setNouveauNom} onSubmit={ajouter} occupe={occupe} />
        </>
      ) : (
        <section className="surface-velin p-3 md:p-5" aria-labelledby="titre-semaine">
          {/* ── Semaine : titre, score, navigation ── */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id="titre-semaine" className="t-label">{titreSemaine}</h2>
              <p className="t-chiffre-md mt-1">
                {totalSemaine}<span className="text-encre-tertiaire"> / {possibleSemaine}</span>
                <span className="sr-only"> coches sur les jours écoulés</span>
              </p>
            </div>
            <div className="flex items-center gap-1">
              {!semaineCourante && (
                <button
                  type="button"
                  onClick={() => setJourRepere(aujourdhui)}
                  className="h-11 px-3 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
                >
                  Aujourd&rsquo;hui
                </button>
              )}
              <BoutonIcone
                label="Semaine précédente"
                onClick={() => setJourRepere(ajouterJours(semaine[0], -7))}
                disabled={semaine[0] <= ajouterJours(aujourdhui, -JOURS_HISTORIQUE + 7)}
              >
                <ChevronLeft size={18} />
              </BoutonIcone>
              <BoutonIcone
                label="Semaine suivante"
                onClick={() => setJourRepere(ajouterJours(semaine[0], 7))}
                disabled={semaineCourante}
              >
                <ChevronRight size={18} />
              </BoutonIcone>
            </div>
          </div>
          <Barre valeur={possibleSemaine ? totalSemaine / possibleSemaine : 0} className="mt-3" />

          {/* ── Tableau ── */}
          <div role="table" aria-labelledby="titre-semaine" className="mt-4">
            <div role="rowgroup">
              <div role="row" className={`${GRILLE} pb-2 border-b border-encre/[0.08]`}>
                <span role="columnheader" className="hidden md:block t-label pl-1">Habitude</span>
                {semaine.map((jour) => {
                  const d = dateDepuisISO(jour)
                  const n = habitudes.filter((h) => estCoche(h.id, jour)).length
                  const estAujourdhui = jour === aujourdhui
                  return (
                    <div
                      key={jour}
                      role="columnheader"
                      aria-label={majuscule(fmtJourLong.format(d))}
                      className={`flex flex-col items-center gap-0.5 py-1 rounded-md ${estAujourdhui ? 'bg-or/[0.10]' : ''} ${jour > aujourdhui ? 'opacity-45' : ''}`}
                    >
                      <span className={`text-[10px] uppercase tracking-wider font-medium ${estAujourdhui ? 'text-encre' : 'text-encre-tertiaire'}`} aria-hidden="true">
                        {fmtJourCourt.format(d).replace('.', '')}
                      </span>
                      <span className={`t-chiffre-sm leading-none ${estAujourdhui ? 'font-semibold' : ''}`} aria-hidden="true">
                        {d.getDate()}
                      </span>
                      <span className="text-[10px] tabular-nums text-encre-tertiaire" aria-hidden="true">
                        {jour <= aujourdhui ? `${n}/${habitudes.length}` : '·'}
                      </span>
                    </div>
                  )
                })}
                <span role="columnheader" className="hidden md:block t-label text-right pr-1">Semaine</span>
              </div>
            </div>

            <div role="rowgroup">
              {habitudes.map((h) => (
                <LigneHabitude
                  key={h.id}
                  habitude={h}
                  semaine={semaine}
                  aujourdhui={aujourdhui}
                  joursEcoules={joursEcoules}
                  joursCoches={coches.get(h.id) ?? AUCUNE}
                  onBasculer={(jour) => basculer(h, jour)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      <PopupConfirmation
        isOpen={!!aSupprimer}
        onClose={() => setASupprimer(null)}
        title={aSupprimer ? `Supprimer « ${aSupprimer.nom} » ?` : ''}
        message="Son historique de coches sera effacé lui aussi."
        tone="destructive"
        actions={[
          { label: 'Annuler', variant: 'ghost', onClick: () => setASupprimer(null) },
          { label: 'Supprimer', variant: 'destructive', onClick: supprimer },
        ]}
      />
    </Cadre>
  )
}

function Cadre({ children, action = null }) {
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="t-label">Routine</p>
          <h1 className="t-h1 mt-1">Habitudes</h1>
        </div>
        {action}
      </header>
      {children}
    </div>
  )
}

function Barre({ valeur, className = '' }) {
  return (
    <div className={`h-1.5 rounded-full bg-encre/[0.07] overflow-hidden ${className}`} aria-hidden="true">
      <motion.div
        className="h-full rounded-full bg-or"
        initial={false}
        animate={{ width: `${Math.round(valeur * 100)}%` }}
        transition={{ duration: 0.5, ease: [0.32, 0.72, 0, 1] }}
      />
    </div>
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

function FormulaireAjout({ valeur, onChange, onSubmit, occupe, className = '' }) {
  return (
    <form onSubmit={onSubmit} className={`flex gap-2 ${className}`}>
      <label className="sr-only" htmlFor="nouvelle-habitude">Nouvelle habitude</label>
      <input
        id="nouvelle-habitude"
        type="text"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        maxLength={LIMITES.nomHabitude}
        placeholder="Nouvelle habitude"
        className="flex-1 min-w-0 h-11 px-4 rounded-full bg-velin-clair border border-solid border-encre/[0.12] text-encre placeholder:text-encre-tertiaire focus:border-or/50"
      />
      <button
        type="submit"
        disabled={!valeur.trim() || occupe}
        className="inline-flex items-center gap-1.5 h-11 px-4 rounded-full bg-bordeaux text-velin-clair text-sm font-medium hover:bg-bordeaux-clair disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <Plus size={16} aria-hidden="true" />
        Ajouter
      </button>
    </form>
  )
}

/** Une ligne du tableau : nom (+ série), 7 cases, score de la semaine. */
function LigneHabitude({ habitude, semaine, aujourdhui, joursEcoules, joursCoches, onBasculer }) {
  const serie = serieEnCours(joursCoches, aujourdhui)
  const tenus = semaine.filter((j) => joursCoches.has(j)).length

  return (
    <div role="row" className={`${GRILLE} gap-y-1.5 py-2.5 md:py-1.5 border-b border-encre/[0.06] last:border-b-0`}>
      {/* Nom + série (mobile : 5 colonnes sur la 1re ligne) */}
      <div role="rowheader" className="col-span-5 md:col-span-1 min-w-0 pl-1 md:pr-3">
        <span className="block font-medium text-encre truncate" title={habitude.nom}>{habitude.nom}</span>
        <span className="flex items-center gap-1 t-meta">
          {serie > 0 ? (
            <>
              <Flame size={12} className="text-or shrink-0" aria-hidden="true" />
              <span>{serie} {serie > 1 ? 'jours d’affilée' : 'jour'}</span>
            </>
          ) : (
            <span>Pas de série</span>
          )}
        </span>
      </div>

      {/* Score (mobile : à droite du nom ; PC : dernière colonne) */}
      <div role="cell" className="col-span-2 md:col-span-1 md:order-last text-right pr-1">
        <span className="t-chiffre-sm tabular-nums">{tenus}</span>
        <span className="t-meta tabular-nums">/{joursEcoules}</span>
        <span className="sr-only"> jours tenus cette semaine</span>
      </div>

      {/* 7 cases */}
      {semaine.map((jour) => {
        const coche = joursCoches.has(jour)
        const futur = jour > aujourdhui
        return (
          <div
            key={jour}
            role="cell"
            className={`flex justify-center rounded-md ${jour === aujourdhui ? 'md:bg-or/[0.06]' : ''}`}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={coche}
              aria-label={`${habitude.nom} — ${fmtJourLong.format(dateDepuisISO(jour))}`}
              disabled={futur}
              onClick={() => onBasculer(jour)}
              className="group grid place-items-center w-11 h-11 rounded-md disabled:cursor-not-allowed"
            >
              <span
                className={`grid place-items-center w-7 h-7 rounded-md border-2 border-solid transition-colors duration-200 ease-noble
                  ${coche
                    ? 'bg-or border-or text-velin-clair'
                    : futur
                      ? 'border-encre/[0.06] text-transparent'
                      : 'border-encre/[0.2] text-transparent group-hover:border-or/60'}`}
                aria-hidden="true"
              >
                <motion.span
                  initial={false}
                  animate={{ scale: coche ? 1 : 0.4, opacity: coche ? 1 : 0 }}
                  transition={{ type: 'spring', bounce: 0.45, duration: 0.35 }}
                >
                  <Check size={16} strokeWidth={3} />
                </motion.span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}

function LigneEdition({ habitude, index, total, onRenommer, onDeplacer, onSupprimer }) {
  const [nom, setNom] = useState(habitude.nom)
  const [nomPrecedent, setNomPrecedent] = useState(habitude.nom)
  if (nomPrecedent !== habitude.nom) { setNomPrecedent(habitude.nom); setNom(habitude.nom) }

  return (
    <li className="surface-velin flex items-center gap-1.5 p-2 pl-3">
      <label className="sr-only" htmlFor={`nom-${habitude.id}`}>Nom de l&rsquo;habitude</label>
      <input
        id={`nom-${habitude.id}`}
        value={nom}
        maxLength={LIMITES.nomHabitude}
        onChange={(e) => setNom(e.target.value)}
        onBlur={() => (nom.trim() ? onRenommer(nom) : setNom(habitude.nom))}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="flex-1 min-w-0 h-11 px-3 rounded-md border border-solid border-transparent hover:border-encre/[0.12] focus:border-or/50 text-encre"
      />
      <BoutonIcone label={`Monter ${habitude.nom}`} onClick={() => onDeplacer(-1)} disabled={index === 0}>
        <ArrowUp size={16} />
      </BoutonIcone>
      <BoutonIcone label={`Descendre ${habitude.nom}`} onClick={() => onDeplacer(1)} disabled={index === total - 1}>
        <ArrowDown size={16} />
      </BoutonIcone>
      <button
        type="button"
        onClick={onSupprimer}
        aria-label={`Supprimer ${habitude.nom}`}
        title="Supprimer"
        className="grid place-items-center w-11 h-11 rounded-full text-encre-tertiaire hover:text-rouge hover:bg-rouge/10"
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </li>
  )
}
