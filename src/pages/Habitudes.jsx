/**
 * src/pages/Habitudes.jsx — Routine > Habitudes
 * ----------------------------------------------------------------------------
 * Suivi d'habitudes en TUILES : une tuile par habitude pour le jour choisi
 * (aujourd'hui par défaut). On touche une tuile : elle se remplit d'or.
 * Compact même avec 20 à 30 habitudes (3 tuiles par ligne sur téléphone,
 * 4 à 5 sur PC). Chaque utilisateur crée sa propre liste (vide au départ).
 *
 *   - Flèches ‹ › : jours précédents (rattrapage d'un oubli) ; pas de
 *     jour à venir. « Aujourd'hui » pour revenir.
 *   - Sur chaque tuile : série de jours consécutifs (🔥) et 7 points pour
 *     la semaine (lundi → dimanche) du jour choisi.
 *   - Un emoji au début du nom (« 🚿 Douche froide ») s'affiche en grand.
 *   - Mini-courbe de la semaine à côté du compteur : la toucher ouvre le
 *     graphique (GraphiqueHabitudes) : courbe sur une semaine ou un mois,
 *     moyenne, progrès, calendrier pour choisir la période.
 *   - Mode « Modifier » : renommer, réordonner, supprimer ; ajout en bas.
 *   - Coller une liste (une habitude par ligne) dans le champ d'ajout :
 *     tout est ajouté d'un coup, sans doublons (voir nomsDepuisListe).
 *
 * Données : Supabase (migration 011), synchronisées entre appareils.
 * Une coche s'affiche tout de suite et est annulée si l'envoi échoue.
 * ----------------------------------------------------------------------------
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { useAujourdhui } from '../hooks/useAujourdhui'
import PopupConfirmation from '../components/PopupConfirmation'
import MiniCourbe from '../components/routine/MiniCourbe'
import {
  ChargementRoutine, ErreurRoutine, MigrationManquante,
} from '../components/routine/EtatRoutine'
import {
  LIMITES, ajouterJours, avecPremier, dateDepuisISO, dateLocaleISO, estTableManquante, joursDeLaSemaine, nomsDepuisListe,
  separerEmoji, serieEnCours, tauxHabitudesParJour,
} from '../lib/routine'
import * as api from '../lib/routineApi'

// Le graphique des habitudes (recharts) n'est téléchargé qu'à la première ouverture.
const GraphiqueHabitudes = lazy(() => import('../components/routine/GraphiqueHabitudes'))

const JOURS_HISTORIQUE = 400 // ~13 mois de coches chargées (séries + semaines passées)

const fmtJourLongBrut = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourLong = { format: (date) => avecPremier(fmtJourLongBrut.format(date)) } // « 1er novembre »
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const AUCUNE = new Set()

export default function Habitudes() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const aujourdhui = useAujourdhui()

  const [etat, setEtat] = useState('chargement') // chargement | pret | migration | erreur
  const [erreur, setErreur] = useState('')
  const [habitudes, setHabitudes] = useState([])
  const [coches, setCoches] = useState(() => new Map()) // id → Set<jour>
  const [jourChoisi, setJourChoisi] = useState(aujourdhui) // jour dont on coche les tuiles
  const [edition, setEdition] = useState(false)
  const [nouveauNom, setNouveauNom] = useState('')
  const [aSupprimer, setASupprimer] = useState(null)
  const [occupe, setOccupe] = useState(false)
  const [graphiqueOuvert, setGraphiqueOuvert] = useState(false)
  // Reste monté après la 1re ouverture pour garder l'animation de fermeture
  const [graphiqueCharge, setGraphiqueCharge] = useState(false)
  if (graphiqueOuvert && !graphiqueCharge) setGraphiqueCharge(true)
  const fermerGraphique = useCallback(() => setGraphiqueOuvert(false), [])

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

  // Minuit passé app ouverte : si on regardait aujourd'hui, on suit.
  const [aujourdhuiPrecedent, setAujourdhuiPrecedent] = useState(aujourdhui)
  if (aujourdhuiPrecedent !== aujourdhui) {
    setAujourdhuiPrecedent(aujourdhui)
    if (jourChoisi === aujourdhuiPrecedent) setJourChoisi(aujourdhui)
  }

  const semaine = useMemo(() => joursDeLaSemaine(jourChoisi), [jourChoisi])
  const estAujourdhui = jourChoisi === aujourdhui
  const jourMin = ajouterJours(aujourdhui, -JOURS_HISTORIQUE + 1)
  // Taux de chaque jour de la semaine affichée (mini-courbe de la tuile)
  const tauxSemaine = useMemo(
    () => tauxHabitudesParJour(habitudes, coches, semaine, aujourdhui, jourMin).map((d) => d.taux),
    [habitudes, coches, semaine, aujourdhui, jourMin],
  )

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

  /** Liste collée : toutes les habitudes nouvelles en une requête. */
  async function ajouterPlusieurs(texte) {
    if (occupe) return
    const noms = nomsDepuisListe(texte, habitudes.map((h) => h.nom))
    const lignes = nomsDepuisListe(texte).length
    const dejaLa = lignes - noms.length
    if (noms.length === 0) {
      showToast({ type: 'info', message: 'Ces habitudes sont déjà dans ta liste.', duration: 3000 })
      return
    }
    setOccupe(true)
    try {
      const creees = await api.creerHabitudes(user.id, noms, habitudes.length)
      setHabitudes((h) => [...h, ...creees])
      setNouveauNom('')
      setEdition(false)
      showToast({
        type: 'succes',
        message: `${creees.length} habitude${creees.length > 1 ? 's' : ''} ajoutée${creees.length > 1 ? 's' : ''}`
          + (dejaLa > 0 ? ` (${dejaLa} déjà présente${dejaLa > 1 ? 's' : ''})` : ''),
        duration: 3000,
      })
    } catch (err) {
      showToast({ type: 'erreur', message: err.message, duration: 3500 })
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
  const titreJour = estAujourdhui
    ? 'Aujourd’hui'
    : jourChoisi === ajouterJours(aujourdhui, -1)
      ? 'Hier'
      : majuscule(fmtJourLong.format(dateDepuisISO(jourChoisi)))

  return (
    <Cadre
      action={!vide && (
        // Un seul bouton (le focus clavier reste dessus en basculant) :
        // verre liquide pour « Modifier », plein pour « Terminé », l'action
        // à faire en mode édition.
        <button
          type="button"
          onClick={() => setEdition((v) => !v)}
          aria-pressed={edition}
          className={`inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-sm font-medium transition-[color,transform] duration-300 ease-noble focus-visible:outline-offset-[-2px]
            ${edition
              ? 'bg-nuit text-velin-clair'
              : 'verre-liquide verre-bouton text-encre-secondaire hover:text-encre'}`}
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
            valeur={nouveauNom} onChange={setNouveauNom} onSubmit={ajouter} onColler={ajouterPlusieurs} occupe={occupe}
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
          <FormulaireAjout valeur={nouveauNom} onChange={setNouveauNom} onSubmit={ajouter} onColler={ajouterPlusieurs} occupe={occupe} />
        </>
      ) : (
        <section aria-labelledby="titre-jour" className="space-y-3">
          {/* ── Jour : titre, avancement, navigation ── */}
          <div className="surface-velin p-3 md:p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <h2 id="titre-jour" className="t-label" aria-live="polite">{titreJour}</h2>
                  <p className="t-chiffre-md mt-1">
                    {faitsJour}<span className="text-encre-tertiaire"> / {habitudes.length}</span>
                    <span className="sr-only"> habitudes tenues</span>
                  </p>
                </div>
                {/* Mini-courbe de la semaine = bouton du graphique */}
                <button
                  type="button"
                  onClick={() => setGraphiqueOuvert(true)}
                  aria-haspopup="dialog"
                  aria-label="Voir le graphique des habitudes (semaine ou mois)"
                  title="Voir le graphique"
                  className="shrink-0 inline-flex items-center h-11 px-2.5 rounded-full border border-solid border-encre/[0.08] hover:border-or/50 hover:bg-encre/[0.03] transition-colors duration-300 ease-noble focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2"
                >
                  <MiniCourbe points={tauxSemaine} />
                </button>
              </div>
              <div className="flex items-center gap-1">
                {!estAujourdhui && (
                  <button
                    type="button"
                    onClick={() => setJourChoisi(aujourdhui)}
                    className="h-11 px-3 rounded-full text-sm text-encre-secondaire hover:text-encre hover:bg-encre/[0.05]"
                  >
                    Aujourd&rsquo;hui
                  </button>
                )}
                <BoutonIcone
                  label="Jour précédent"
                  onClick={() => setJourChoisi(ajouterJours(jourChoisi, -1))}
                  disabled={jourChoisi <= jourMin}
                >
                  <ChevronLeft size={18} />
                </BoutonIcone>
                <BoutonIcone
                  label="Jour suivant"
                  onClick={() => setJourChoisi(ajouterJours(jourChoisi, 1))}
                  disabled={estAujourdhui}
                >
                  <ChevronRight size={18} />
                </BoutonIcone>
              </div>
            </div>
            <Barre valeur={habitudes.length ? faitsJour / habitudes.length : 0} className="mt-3" />
          </div>

          {/* ── Tuiles ── */}
          <ul className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 md:gap-3" aria-label={`Habitudes — ${titreJour}`}>
            {habitudes.map((h) => (
              <Tuile
                key={h.id}
                habitude={h}
                jour={jourChoisi}
                semaine={semaine}
                aujourdhui={aujourdhui}
                joursCoches={coches.get(h.id) ?? AUCUNE}
                onBasculer={() => basculer(h, jourChoisi)}
              />
            ))}
          </ul>
        </section>
      )}

      {graphiqueCharge && (
        <Suspense fallback={null}>
          <GraphiqueHabitudes
            isOpen={graphiqueOuvert && !edition && !vide}
            onClose={fermerGraphique}
            habitudes={habitudes}
            coches={coches}
            jourDepart={jourChoisi}
            aujourdhui={aujourdhui}
            jourMin={jourMin}
          />
        </Suspense>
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

function BoutonIcone({ label, children, className = 'text-encre-secondaire hover:text-encre', ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`grid place-items-center w-11 h-11 shrink-0 rounded-full hover:bg-encre/[0.05] disabled:opacity-30 disabled:cursor-not-allowed ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

/**
 * Champ d'ajout. Coller un texte de plusieurs lignes ajoute toutes les
 * habitudes d'un coup (onColler) au lieu de tout mettre sur une ligne.
 */
function FormulaireAjout({ valeur, onChange, onSubmit, onColler, occupe, className = '' }) {
  function surCollage(e) {
    const texte = e.clipboardData?.getData('text') ?? ''
    if (nomsDepuisListe(texte).length < 2) return // une seule habitude : collage normal
    e.preventDefault()
    onColler(texte)
  }

  return (
    <form onSubmit={onSubmit} className={className}>
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="nouvelle-habitude">Nouvelle habitude</label>
        <input
          id="nouvelle-habitude"
          type="text"
          value={valeur}
          onPaste={surCollage}
          aria-describedby="astuce-coller"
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
      </div>
      <p id="astuce-coller" className="t-meta mt-2">
        Astuce : colle une liste (une habitude par ligne) pour tout ajouter d&rsquo;un coup.
        Un emoji au début du nom s&rsquo;affiche en grand sur la tuile.
      </p>
    </form>
  )
}

/**
 * Une tuile : emoji, nom, série 🔥 et les 7 points de la semaine.
 * Toucher la tuile coche / décoche l'habitude pour le jour choisi ;
 * cochée, elle se remplit d'or depuis le bas.
 */
function Tuile({ habitude, jour, semaine, aujourdhui, joursCoches, onBasculer }) {
  const coche = joursCoches.has(jour)
  const serie = serieEnCours(joursCoches, aujourdhui)
  const { emoji, texte } = separerEmoji(habitude.nom)

  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={coche}
        aria-label={`${habitude.nom} — ${fmtJourLong.format(dateDepuisISO(jour))}${serie > 0 ? `, série de ${serie} jour${serie > 1 ? 's' : ''}` : ''}`}
        onClick={onBasculer}
        className={`group relative w-full h-full min-h-[7.5rem] md:min-h-[8.5rem] flex flex-col items-start text-left
          p-2.5 md:p-3 rounded-lg overflow-hidden border border-solid
          transition-[border-color,box-shadow] duration-300 ease-noble
          ${coche
            ? 'bg-velin-clair border-or/60 shadow-sm'
            : 'bg-velin-clair border-encre/[0.08] shadow-sm hover:border-or/40'}`}
      >
        {/* Remplissage or (monte depuis le bas) */}
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 origin-bottom"
          style={{ background: 'color-mix(in srgb, var(--or) var(--habitude-fond-fait), transparent)' }}
          initial={false}
          animate={{ scaleY: coche ? 1 : 0 }}
          transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
        />

        {/* Coche en haut à droite */}
        <span
          aria-hidden="true"
          className={`absolute top-2 right-2 grid place-items-center w-6 h-6 rounded-full border-2 border-solid transition-colors duration-200 ease-noble
            ${coche ? 'bg-or border-or text-velin-clair' : 'border-encre/[0.18] text-transparent group-hover:border-or/60'}`}
        >
          <motion.span
            initial={false}
            animate={{ scale: coche ? 1 : 0.4, opacity: coche ? 1 : 0 }}
            transition={{ type: 'spring', bounce: 0.45, duration: 0.35 }}
          >
            <Check size={14} strokeWidth={3} />
          </motion.span>
        </span>

        <span className="relative flex flex-col flex-1 w-full min-w-0" aria-hidden="true">
          <span className="text-xl md:text-2xl leading-none h-6 md:h-7">{emoji}</span>
          <span className="mt-1.5 pr-1 text-[13px] md:text-sm font-medium leading-snug text-encre line-clamp-2 break-words">
            {texte}
          </span>
          <span className="mt-auto pt-2 flex items-center justify-between gap-1 w-full">
            <span className="inline-flex items-center gap-0.5 text-[11px] tabular-nums text-encre-secondaire">
              {serie > 0 ? <><Flame size={11} className="text-or shrink-0" />{serie}</> : '—'}
            </span>
            {/* Semaine du jour choisi : lundi → dimanche */}
            <span className="flex items-center gap-[3px]">
              {semaine.map((j) => (
                <span
                  key={j}
                  className={`w-[5px] h-[5px] rounded-full
                    ${joursCoches.has(j) ? 'bg-or' : j > aujourdhui ? 'bg-encre/[0.06]' : 'bg-encre/[0.16]'}
                    ${j === jour ? 'ring-1 ring-encre/40 ring-offset-1 ring-offset-velin-clair' : ''}`}
                />
              ))}
            </span>
          </span>
        </span>
      </button>
    </li>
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
