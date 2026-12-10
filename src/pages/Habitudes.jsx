/**
 * src/pages/Habitudes.jsx — Routine > Habitudes
 * ----------------------------------------------------------------------------
 * Suivi d'habitudes : chaque utilisateur crée sa propre liste (vide au départ).
 *
 *   - Semaine en cours (lundi → dimanche) : on choisit le jour à remplir
 *     (aujourd'hui par défaut ; les jours passés restent modifiables pour
 *     rattraper un oubli, les jours futurs non) ; flèches ‹ › pour revoir
 *     les semaines précédentes.
 *   - Chaque habitude : case à cocher, série de jours consécutifs, 7 points
 *     de la semaine et score « x/7 ».
 *   - Mode « Modifier » : renommer, réordonner, supprimer ; ajout en bas.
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
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)

export default function Habitudes() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const aujourdhui = useAujourdhui()

  const [etat, setEtat] = useState('chargement') // chargement | pret | migration | erreur
  const [erreur, setErreur] = useState('')
  const [habitudes, setHabitudes] = useState([])
  const [coches, setCoches] = useState(() => new Map()) // id → Set<jour>
  const [jourChoisi, setJourChoisi] = useState(aujourdhui)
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

  // Minuit passé app ouverte : si on regardait « aujourd'hui », on suit.
  const [aujourdhuiPrecedent, setAujourdhuiPrecedent] = useState(aujourdhui)
  if (aujourdhuiPrecedent !== aujourdhui) {
    setAujourdhuiPrecedent(aujourdhui)
    if (jourChoisi === aujourdhuiPrecedent) setJourChoisi(aujourdhui)
  }

  const semaine = useMemo(() => joursDeLaSemaine(jourChoisi), [jourChoisi])
  const semaineCourante = semaine.includes(aujourdhui)

  const estCoche = (id, jour) => coches.get(id)?.has(jour) ?? false

  // ---------------------------------------------------------------- Actions
  async function basculer(habitude) {
    if (jourChoisi > aujourdhui) return
    const jour = jourChoisi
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
  const faitsJour = habitudes.filter((h) => estCoche(h.id, jourChoisi)).length
  const titreJour = jourChoisi === aujourdhui
    ? "Aujourd'hui"
    : majuscule(fmtJourLong.format(dateDepuisISO(jourChoisi)))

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
      ) : (
        <>
          {/* ── Semaine ── */}
          <section className="surface-velin p-4 md:p-5" aria-label="Choix du jour">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="t-label">{titreJour}</p>
                <p className="t-chiffre-md mt-1">
                  {faitsJour}<span className="text-encre-tertiaire"> / {habitudes.length}</span>
                </p>
              </div>
              <div className="flex items-center gap-1">
                <BoutonIcone
                  label="Semaine précédente"
                  onClick={() => setJourChoisi(ajouterJours(semaine[0], -7))}
                  disabled={semaine[0] <= ajouterJours(aujourdhui, -JOURS_HISTORIQUE + 7)}
                >
                  <ChevronLeft size={18} />
                </BoutonIcone>
                <BoutonIcone
                  label="Semaine suivante"
                  onClick={() => {
                    const suivant = ajouterJours(semaine[0], 7)
                    setJourChoisi(suivant > aujourdhui ? aujourdhui : suivant)
                  }}
                  disabled={semaineCourante}
                >
                  <ChevronRight size={18} />
                </BoutonIcone>
              </div>
            </div>

            <Barre valeur={habitudes.length ? faitsJour / habitudes.length : 0} className="mt-3" />

            <div className="grid grid-cols-7 gap-1 mt-4">
              {semaine.map((jour) => {
                const futur = jour > aujourdhui
                const choisi = jour === jourChoisi
                const n = habitudes.filter((h) => estCoche(h.id, jour)).length
                const d = dateDepuisISO(jour)
                return (
                  <button
                    key={jour}
                    type="button"
                    disabled={futur}
                    onClick={() => setJourChoisi(jour)}
                    aria-pressed={choisi}
                    aria-label={`${majuscule(fmtJourLong.format(d))} : ${n} sur ${habitudes.length}`}
                    className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] rounded-lg transition-colors duration-300 ease-noble
                      disabled:opacity-35 disabled:cursor-not-allowed
                      ${choisi ? 'bg-nuit text-velin-clair ring-1 ring-inset ring-or/40' : 'hover:bg-encre/[0.05]'}`}
                  >
                    <span className={`text-[10px] uppercase tracking-wider font-medium ${choisi ? 'opacity-80' : 'text-encre-tertiaire'}`}>
                      {fmtJourCourt.format(d).replace('.', '')}
                    </span>
                    <span className="t-chiffre-sm">{d.getDate()}</span>
                    {/* Remplissage de la journée */}
                    <span className={`h-1 w-6 rounded-full overflow-hidden ${choisi ? 'bg-velin-clair/25' : 'bg-encre/[0.08]'}`} aria-hidden="true">
                      <span
                        className="block h-full rounded-full bg-or"
                        style={{ width: `${habitudes.length ? (n / habitudes.length) * 100 : 0}%` }}
                      />
                    </span>
                    {jour === aujourdhui && !choisi && (
                      <span className="absolute top-1 right-1.5 w-1 h-1 rounded-full bg-or" aria-hidden="true" />
                    )}
                  </button>
                )
              })}
            </div>
          </section>

          {/* ── Liste ── */}
          <ul className="space-y-2.5" aria-label={`Habitudes — ${titreJour}`}>
            {habitudes.map((h, i) => (
              <LigneHabitude
                key={h.id}
                habitude={h}
                index={i}
                total={habitudes.length}
                coche={estCoche(h.id, jourChoisi)}
                semaine={semaine}
                aujourdhui={aujourdhui}
                serie={serieEnCours(coches.get(h.id) ?? new Set(), aujourdhui)}
                joursCoches={coches.get(h.id)}
                edition={edition}
                onBasculer={() => basculer(h)}
                onRenommer={(nom) => renommer(h, nom)}
                onDeplacer={(sens) => deplacer(i, sens)}
                onSupprimer={() => setASupprimer(h)}
              />
            ))}
          </ul>

          {edition && (
            <FormulaireAjout valeur={nouveauNom} onChange={setNouveauNom} onSubmit={ajouter} occupe={occupe} />
          )}
        </>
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
    <div className="max-w-2xl mx-auto space-y-5">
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

function LigneHabitude({
  habitude, index, total, coche, semaine, aujourdhui, serie, joursCoches, edition,
  onBasculer, onRenommer, onDeplacer, onSupprimer,
}) {
  const [nom, setNom] = useState(habitude.nom)
  const [nomPrecedent, setNomPrecedent] = useState(habitude.nom)
  if (nomPrecedent !== habitude.nom) { setNomPrecedent(habitude.nom); setNom(habitude.nom) }

  const tenus = semaine.filter((j) => joursCoches?.has(j)).length
  const joursEcoules = semaine.filter((j) => j <= aujourdhui).length

  if (edition) {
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

  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={coche}
        onClick={onBasculer}
        className={`surface-velin w-full flex items-center gap-3 p-3 pr-4 text-left transition-[box-shadow,border-color] duration-300 ease-noble hover:shadow-md
          ${coche ? 'border-or/40' : ''}`}
      >
        {/* Case */}
        <span
          className={`relative grid place-items-center shrink-0 w-11 h-11 rounded-full border-2 transition-colors duration-300 ease-noble
            ${coche ? 'bg-or border-or text-velin-clair' : 'border-encre/[0.18] text-transparent'}`}
          aria-hidden="true"
        >
          <motion.span
            initial={false}
            animate={{ scale: coche ? 1 : 0.4, opacity: coche ? 1 : 0 }}
            transition={{ type: 'spring', bounce: 0.45, duration: 0.4 }}
          >
            <Check size={20} strokeWidth={2.5} />
          </motion.span>
        </span>

        {/* Nom + série */}
        <span className="flex-1 min-w-0">
          <span className="block font-medium text-encre truncate">{habitude.nom}</span>
          <span className="mt-0.5 flex items-center gap-1 t-meta">
            {serie > 0 ? (
              <>
                <Flame size={13} className="text-or" aria-hidden="true" />
                <span>{serie} {serie > 1 ? 'jours d’affilée' : 'jour'}</span>
              </>
            ) : (
              <span>Pas de série en cours</span>
            )}
          </span>
        </span>

        {/* Semaine : 7 points + score */}
        <span className="shrink-0 flex flex-col items-end gap-1.5">
          <span className="flex gap-1" aria-hidden="true">
            {semaine.map((j) => (
              <span
                key={j}
                className={`w-1.5 h-1.5 rounded-full ${
                  joursCoches?.has(j) ? 'bg-or' : j > aujourdhui ? 'bg-encre/[0.06]' : 'bg-encre/[0.15]'
                }`}
              />
            ))}
          </span>
          <span className="t-meta tabular-nums">
            {tenus}/{joursEcoules}
            <span className="sr-only"> jours tenus cette semaine</span>
          </span>
        </span>
      </button>
    </li>
  )
}
