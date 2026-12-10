/**
 * src/components/routine/GraphiqueHabitudes.jsx — pop-up « graphique des habitudes »
 * ----------------------------------------------------------------------------
 * S'ouvre depuis la mini-courbe de la tuile du compteur (Routine > Habitudes).
 * Tout se lit d'un coup d'œil, avec le moins de texte possible :
 *
 *   - Sélecteur en verre liquide « Semaine · Mois » (SelecteurVerre).
 *   - Période au centre, entre les flèches ‹ › : « Cette semaine », « Le mois
 *     dernier »… Toucher la période ouvre un calendrier (CalendrierPeriode).
 *   - Anneau doré : moyenne de la période (moyenne des jours).
 *     Pastilles : progrès par rapport à la période précédente (flèche verte
 *     ou rouge), meilleur jour (trophée), jours à 100 % (étincelles).
 *   - Courbe dorée de la part des habitudes tenues chaque jour, trait fin
 *     de la moyenne (« moy. » à droite), halo sur aujourd'hui.
 *     Semaine : un mini-anneau sous chaque jour. Mois : numéros des jours.
 *   - Jours à venir et jours hors de l'historique chargé : pas de point.
 *   - Valeurs lisibles sans la couleur : axe 0 / 50 / 100 %, bulle au
 *     toucher, tableau caché pour les lecteurs d'écran (l'or sur le vélin
 *     clair est sous 3:1 de contraste).
 *   - Calculs : tauxHabitudesParJour, resumePeriode… (src/lib/routine.js, testés).
 *
 * Chargé à la demande (lazy) par Habitudes.jsx : recharts n'est téléchargé
 * qu'à la première ouverture.
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Minus, Sparkles, TrendingDown, TrendingUp,
  Trophy, X,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import SelecteurVerre from '../verre/SelecteurVerre'
import AnneauProgression from './AnneauProgression'
import CalendrierPeriode from './CalendrierPeriode'
import {
  ajouterJours, ajouterMois, avecPremier, dateDepuisISO, ecartMois, joursDeLaSemaine, joursDuMois, moisDe,
  moyenneTaux, resumePeriode, tauxHabitudesParJour,
} from '../../lib/routine'

const MODES = [
  { id: 'semaine', label: 'Semaine', Icone: CalendarRange },
  { id: 'mois', label: 'Mois', Icone: CalendarDays },
]

/** Formateur de date en français avec « 1er » pour le premier du mois. */
const formateur = (options) => {
  const f = new Intl.DateTimeFormat('fr-BE', options)
  return { format: (date) => avecPremier(f.format(date)) }
}
const fmtJourCourt = new Intl.DateTimeFormat('fr-BE', { weekday: 'short' })
const fmtJourLong = formateur({ weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourAbrege = formateur({ weekday: 'short', day: 'numeric' })
const fmtJourMoisCourt = formateur({ day: 'numeric', month: 'short' })
const fmtMoisAn = new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pourcent = (taux) => `${Math.round(taux * 100)}\u202F%`
const lundiDe = (iso) => joursDeLaSemaine(iso)[0]
const numeroJour = (iso) => Number(iso.slice(8))
const SEMAINE_MS = 7 * 24 * 3600 * 1000

/** « 7 – 13 déc. », « 30 nov. – 6 déc. » ; l'année si ce n'est pas l'année en cours. */
function plageSemaine(lundi, aujourdhui) {
  const dimanche = ajouterJours(lundi, 6)
  const debut = lundi.slice(5, 7) === dimanche.slice(5, 7)
    ? avecPremier(`${numeroJour(lundi)} `).trim()
    : fmtJourMoisCourt.format(dateDepuisISO(lundi))
  const an = dimanche.slice(0, 4) === aujourdhui.slice(0, 4) ? '' : ` ${dimanche.slice(0, 4)}`
  return `${debut}\u2009–\u2009${fmtJourMoisCourt.format(dateDepuisISO(dimanche))}${an}`
}

/** Libellé principal (relatif quand c'est possible) et secondaire de la période. */
function libellesPeriode(mode, periode, aujourdhui) {
  if (mode === 'semaine') {
    const ecart = Math.round((dateDepuisISO(lundiDe(aujourdhui)) - dateDepuisISO(periode)) / SEMAINE_MS)
    const dates = plageSemaine(periode, aujourdhui)
    if (ecart === 0) return { principal: 'Cette semaine', secondaire: dates }
    if (ecart === 1) return { principal: 'La semaine dernière', secondaire: dates }
    return { principal: dates, secondaire: `Il y a ${ecart} semaines` }
  }
  const ecart = ecartMois(periode, moisDe(aujourdhui))
  const nom = majuscule(fmtMoisAn.format(dateDepuisISO(`${periode}-01`)))
  if (ecart === 0) return { principal: 'Ce mois-ci', secondaire: nom }
  if (ecart === 1) return { principal: 'Le mois dernier', secondaire: nom }
  return { principal: nom, secondaire: `Il y a ${ecart} mois` }
}

const SELECTEUR_FOCUSABLES = 'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'

export default function GraphiqueHabitudes({
  isOpen, onClose, habitudes, coches, jourDepart, aujourdhui, jourMin,
}) {
  const reduireAnimations = useReducedMotion()
  const carte = useRef(null)
  const boutonFermer = useRef(null)
  const boutonPeriode = useRef(null)
  const idTitre = useId()
  const idCalendrier = useId()

  // Le mode (semaine / mois) est gardé d'une ouverture à l'autre ; la
  // période repart du jour choisi sur la page à chaque ouverture.
  const [mode, setMode] = useState('semaine')
  const [lundi, setLundi] = useState(() => lundiDe(jourDepart))
  const [mois, setMois] = useState(() => moisDe(jourDepart))
  const [calendrierOuvert, setCalendrierOuvert] = useState(false)

  const [ouvertPrecedent, setOuvertPrecedent] = useState(isOpen)
  if (ouvertPrecedent !== isOpen) {
    setOuvertPrecedent(isOpen)
    if (isOpen) {
      setLundi(lundiDe(jourDepart))
      setMois(moisDe(jourDepart))
      setCalendrierOuvert(false)
    }
  }

  // À l'ouverture : focus sur « Fermer ». Échap ferme. Tab reste dans la
  // pop-up. À la fermeture, le focus revient au bouton qui l'a ouverte.
  useEffect(() => {
    if (!isOpen) return undefined
    const avant = document.activeElement
    boutonFermer.current?.focus()
    const surTouche = (e) => {
      if (e.key === 'Escape') { onClose?.(); return }
      if (e.key !== 'Tab' || !carte.current) return
      const elements = [...carte.current.querySelectorAll(SELECTEUR_FOCUSABLES)]
      if (!elements.length) return
      const premier = elements[0]
      const dernier = elements[elements.length - 1]
      if (e.shiftKey && (document.activeElement === premier || !carte.current.contains(document.activeElement))) {
        e.preventDefault(); dernier.focus()
      } else if (!e.shiftKey && (document.activeElement === dernier || !carte.current.contains(document.activeElement))) {
        e.preventDefault(); premier.focus()
      }
    }
    window.addEventListener('keydown', surTouche)
    return () => {
      window.removeEventListener('keydown', surTouche)
      if (avant instanceof HTMLElement) avant.focus()
    }
  }, [isOpen, onClose])

  // ── Bornes : historique chargé (jourMin) → aujourd'hui ──
  const lundiCourant = lundiDe(aujourdhui)
  const lundiMin = lundiDe(jourMin)
  const moisCourant = moisDe(aujourdhui)
  const moisMin = moisDe(jourMin)

  const periode = mode === 'semaine' ? lundi : mois
  const jours = useMemo(
    () => (mode === 'semaine' ? joursDeLaSemaine(lundi) : joursDuMois(mois)),
    [mode, lundi, mois],
  )
  const donnees = useMemo(
    () => tauxHabitudesParJour(habitudes, coches, jours, aujourdhui, jourMin).map((d) => ({
      ...d,
      pct: d.taux === null ? null : Math.round(d.taux * 1000) / 10,
    })),
    [habitudes, coches, jours, aujourdhui, jourMin],
  )
  const resume = useMemo(() => resumePeriode(donnees), [donnees])

  // Période précédente, pour la pastille de progrès
  const moyennePrecedente = useMemo(() => {
    const joursAvant = mode === 'semaine'
      ? joursDeLaSemaine(ajouterJours(lundi, -7))
      : joursDuMois(ajouterMois(mois, -1))
    return moyenneTaux(tauxHabitudesParJour(habitudes, coches, joursAvant, aujourdhui, jourMin))
  }, [mode, lundi, mois, habitudes, coches, aujourdhui, jourMin])
  const ecart = resume.moyenne !== null && moyennePrecedente !== null
    ? Math.round(resume.moyenne * 100) - Math.round(moyennePrecedente * 100)
    : null

  const precedentDesactive = mode === 'semaine' ? lundi <= lundiMin : mois <= moisMin
  const suivantDesactive = mode === 'semaine' ? lundi >= lundiCourant : mois >= moisCourant

  function decaler(sens) {
    setCalendrierOuvert(false)
    if (mode === 'semaine') setLundi(ajouterJours(lundi, 7 * sens))
    else setMois(ajouterMois(mois, sens))
  }

  /** Changer de mode en restant à la même époque. */
  function changerMode(nouveau) {
    if (nouveau === mode) return
    setCalendrierOuvert(false)
    if (nouveau === 'mois') {
      // Le mois du jeudi : celui qui contient le plus de jours de la semaine.
      const m = moisDe(ajouterJours(lundi, 3))
      setMois(m > moisCourant ? moisCourant : m < moisMin ? moisMin : m)
    } else {
      // La dernière semaine déjà commencée du mois.
      const fin = joursDuMois(mois).at(-1)
      setLundi(lundiDe(fin < aujourdhui ? fin : aujourdhui))
    }
    setMode(nouveau)
  }

  function choisirDansCalendrier(valeur) {
    if (mode === 'semaine') setLundi(valeur)
    else setMois(valeur)
    setCalendrierOuvert(false)
    boutonPeriode.current?.focus()
  }

  const fermerCalendrier = useCallback(() => setCalendrierOuvert(false), [])
  const { principal, secondaire } = libellesPeriode(mode, periode, aujourdhui)
  const nomPeriode = mode === 'semaine' ? 'semaine' : 'mois'

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          role="dialog"
          aria-modal="true"
          aria-labelledby={idTitre}
        >
          <div
            className="absolute inset-0"
            style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            ref={carte}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
            className="relative w-full max-w-xl max-h-full overflow-y-auto surface-velin rounded-xl p-4 md:p-6 flex flex-col"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            <h2 id={idTitre} className="sr-only">Graphique des habitudes — {principal}, {secondaire}</h2>

            {/* ── Sélecteur Semaine · Mois + fermer ── */}
            <div className="flex items-center justify-between gap-3">
              <SelecteurVerre label="Période du graphique" options={MODES} valeur={mode} onChange={changerMode} />
              <button
                type="button"
                ref={boutonFermer}
                onClick={onClose}
                aria-label="Fermer"
                className="grid place-items-center w-11 h-11 -mr-1.5 shrink-0 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05] focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2"
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* ── Période : ‹ titre (calendrier) › ── */}
            <div className="relative mt-3 flex items-center justify-between gap-1">
              <BoutonFleche label={`${majuscule(nomPeriode)} précédent${mode === 'semaine' ? 'e' : ''}`} onClick={() => decaler(-1)} disabled={precedentDesactive}>
                <ChevronLeft size={20} />
              </BoutonFleche>
              <button
                type="button"
                ref={boutonPeriode}
                onClick={() => setCalendrierOuvert((v) => !v)}
                aria-expanded={calendrierOuvert}
                aria-controls={calendrierOuvert ? idCalendrier : undefined}
                aria-haspopup="dialog"
                aria-label={`${principal}, ${secondaire}. Choisir ${mode === 'semaine' ? 'une semaine' : 'un mois'} dans le calendrier`}
                className="group flex flex-col items-center min-w-0 min-h-[52px] px-3 py-1 rounded-xl hover:bg-encre/[0.05] focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-[-2px]"
              >
                <span className="inline-flex items-center gap-1.5 max-w-full">
                  <motion.span
                    key={principal}
                    initial={reduireAnimations ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
                    className="font-serif text-xl md:text-2xl text-encre leading-tight truncate"
                  >
                    {principal}
                  </motion.span>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`shrink-0 text-encre-tertiaire group-hover:text-encre transition-transform duration-300 ease-noble ${calendrierOuvert ? 'rotate-180' : ''}`}
                  />
                </span>
                <span className="t-meta tabular-nums">{secondaire}</span>
              </button>
              <BoutonFleche label={`${majuscule(nomPeriode)} suivant${mode === 'semaine' ? 'e' : ''}`} onClick={() => decaler(1)} disabled={suivantDesactive}>
                <ChevronRight size={20} />
              </BoutonFleche>

              <AnimatePresence>
                {calendrierOuvert && (
                  <div className="absolute left-1/2 top-full mt-1 z-20 -translate-x-1/2">
                    <CalendrierPeriode
                      key={mode}
                      id={idCalendrier}
                      mode={mode}
                      valeur={periode}
                      onChoisir={choisirDansCalendrier}
                      onFermer={fermerCalendrier}
                      boutonOuvrir={boutonPeriode}
                      habitudes={habitudes}
                      coches={coches}
                      aujourdhui={aujourdhui}
                      jourMin={jourMin}
                    />
                  </div>
                )}
              </AnimatePresence>
            </div>

            {/* ── Anneau de la moyenne + pastilles ── */}
            <div className="mt-4 flex items-center gap-4 md:gap-6 px-1">
              <AnneauProgression valeur={resume.moyenne} />
              {resume.moyenne === null ? (
                <p className="t-body-secondaire text-sm">Pas encore de coche sur cette période.</p>
              ) : (
                <ul className="flex flex-col items-start gap-1.5 min-w-0 md:flex-row md:flex-wrap md:items-center md:gap-2">
                  {ecart !== null && (
                    <Pastille
                      Icone={ecart > 0 ? TrendingUp : ecart < 0 ? TrendingDown : Minus}
                      couleur={ecart > 0 ? 'var(--vert)' : ecart < 0 ? 'var(--rouge)' : 'var(--encre-tertiaire)'}
                      fond={ecart > 0 ? 'var(--vert)' : ecart < 0 ? 'var(--rouge)' : 'var(--encre)'}
                      label={ecart === 0
                        ? `Stable par rapport ${mode === 'semaine' ? 'à la semaine' : 'au mois'} précédent${mode === 'semaine' ? 'e' : ''}`
                        : `${Math.abs(ecart)} points ${ecart > 0 ? 'de plus' : 'de moins'} qu${mode === 'semaine' ? '’à la semaine précédente' : '’au mois précédent'}`}
                    >
                      <span className="font-semibold tabular-nums">{ecart > 0 ? '+' : ecart < 0 ? '−' : '±'}{Math.abs(ecart)}{'\u00A0'}pts</span>
                      <span className="text-encre-tertiaire">vs {mode === 'semaine' ? 'sem.' : 'mois'} préc.</span>
                    </Pastille>
                  )}
                  {resume.meilleur && resume.joursSuivis > 1 && (
                    <Pastille
                      Icone={Trophy}
                      couleur="var(--or)"
                      fond="var(--or)"
                      label={`Meilleur jour : ${fmtJourLong.format(dateDepuisISO(resume.meilleur.jour))}, ${pourcent(resume.meilleur.taux)}`}
                    >
                      <span className="font-semibold">{fmtJourAbrege.format(dateDepuisISO(resume.meilleur.jour)).replace('.', '')}</span>
                      <span className="text-encre-secondaire tabular-nums">{pourcent(resume.meilleur.taux)}</span>
                    </Pastille>
                  )}
                  {resume.joursParfaits > 0 && (
                    <Pastille
                      Icone={Sparkles}
                      couleur="var(--or)"
                      fond="var(--or)"
                      label={`${resume.joursParfaits} jour${resume.joursParfaits > 1 ? 's' : ''} à 100 %`}
                    >
                      <span className="font-semibold tabular-nums">{resume.joursParfaits}</span>
                      <span className="text-encre-secondaire">jour{resume.joursParfaits > 1 ? 's' : ''} à 100{'\u00A0'}%</span>
                    </Pastille>
                  )}
                </ul>
              )}
            </div>

            {/* ── Courbe ── */}
            <Courbe
              donnees={donnees}
              mode={mode}
              moyenne={resume.moyenne}
              aujourdhui={aujourdhui}
              animer={!reduireAnimations}
            />

            {/* ── Version texte (lecteurs d'écran) ── */}
            <table className="sr-only">
              <caption>Part des habitudes tenues chaque jour — {principal}, {secondaire}</caption>
              <thead>
                <tr><th scope="col">Jour</th><th scope="col">Habitudes tenues</th></tr>
              </thead>
              <tbody>
                {donnees.map((d) => (
                  <tr key={d.jour}>
                    <th scope="row">{fmtJourLong.format(dateDepuisISO(d.jour))}</th>
                    <td>{texteJour(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function texteJour(d) {
  if (d.aVenir) return 'à venir'
  if (d.taux === null) return 'pas de donnée'
  return `${d.faits} sur ${d.total} (${pourcent(d.taux)})`
}

function BoutonFleche({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid place-items-center w-11 h-11 shrink-0 rounded-full text-encre-secondaire hover:text-encre hover:bg-encre/[0.05] disabled:opacity-25 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2"
      {...props}
    >
      {children}
    </button>
  )
}

/** Pastille : icône colorée + texte (toujours aux couleurs du texte). */
function Pastille({ Icone, couleur, fond, label, children }) {
  return (
    <li
      className="inline-flex items-center gap-1.5 h-8 pl-2 pr-3 rounded-full text-[13px] text-encre whitespace-nowrap"
      style={{ background: `color-mix(in srgb, ${fond} 10%, transparent)` }}
      title={label}
    >
      <Icone size={15} strokeWidth={2} style={{ color: couleur }} aria-hidden="true" className="shrink-0" />
      <span className="sr-only">{label}</span>
      <span className="inline-flex items-baseline gap-1.5" aria-hidden="true">{children}</span>
    </li>
  )
}

// ----------------------------------------------------------------------------
// La courbe
// ----------------------------------------------------------------------------

/**
 * Courbe dorée (2 px) sur un lavis or léger, axe 0 / 50 / 100 %, trait fin
 * de moyenne. Semaine : un point par jour et un mini-anneau sous chaque jour.
 * Mois : seul le dernier jour renseigné a un point (31 points seraient du
 * bruit) ; la ligne verticale qui suit le doigt donne le détail.
 */
function Courbe({ donnees, mode, moyenne, aujourdhui, animer }) {
  const idDegrade = `degrade-habitudes-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  const dernierIndex = donnees.findLastIndex((d) => d.pct !== null)
  const tauxParJour = useMemo(() => new Map(donnees.map((d) => [d.jour, d.taux])), [donnees])
  const ticks = mode === 'semaine'
    ? donnees.map((d) => d.jour)
    : donnees.filter((d) => [1, 8, 15, 22, 29].includes(numeroJour(d.jour))).map((d) => d.jour)

  return (
    <div className="mt-3 h-60 md:h-64 -mx-1" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={donnees} margin={{ top: 14, right: 44, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={idDegrade} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--or)" style={{ stopOpacity: 'var(--habitude-courbe-lavis)' }} />
              <stop offset="100%" stopColor="var(--or)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 50, 100]}
            tickFormatter={(v) => `${v}\u202F%`}
            width={40}
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--encre-tertiaire)', fontSize: 10, fontFamily: 'var(--font-sans)' }}
          />
          <XAxis
            dataKey="jour"
            ticks={ticks}
            interval={0}
            axisLine={{ stroke: 'var(--chart-axis)' }}
            tickLine={false}
            height={mode === 'semaine' ? 54 : 26}
            padding={{ left: 10, right: 10 }}
            tick={<TickJour mode={mode} aujourdhui={aujourdhui} tauxParJour={tauxParJour} />}
          />
          {moyenne !== null && (
            <ReferenceLine
              y={Math.round(moyenne * 1000) / 10}
              stroke="var(--encre-tertiaire)"
              strokeOpacity={0.75}
              strokeWidth={1}
              label={<EtiquetteMoyenne moyenne={moyenne} />}
            />
          )}
          <Tooltip
            content={<InfoBulle />}
            cursor={{ stroke: 'var(--chart-axis)', strokeWidth: 1 }}
            isAnimationActive={false}
          />
          <Area
            key={mode}
            type="monotone"
            dataKey="pct"
            stroke="var(--or)"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#${idDegrade})`}
            connectNulls={false}
            dot={<Point mode={mode} dernierIndex={dernierIndex} aujourdhui={aujourdhui} />}
            activeDot={{ r: 5.5, fill: 'var(--or)', stroke: 'var(--velin-clair)', strokeWidth: 2 }}
            isAnimationActive={animer}
            animationDuration={700}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Point d'un jour (tous en semaine, le dernier en mois) ; halo doré sur aujourd'hui. */
function Point({ cx, cy, index, payload, mode, dernierIndex, aujourdhui }) {
  if (cx == null || cy == null || payload?.pct == null) return null
  if (mode === 'mois' && index !== dernierIndex) return null
  const estAujourdhui = payload.jour === aujourdhui
  return (
    <g>
      {estAujourdhui && <circle cx={cx} cy={cy} r={10} fill="var(--or)" opacity={0.18} />}
      <circle cx={cx} cy={cy} r={estAujourdhui ? 5 : 4} fill="var(--or)" stroke="var(--velin-clair)" strokeWidth={2} />
    </g>
  )
}

/** Étiquette du trait de moyenne, dans la marge de droite. */
function EtiquetteMoyenne({ viewBox, moyenne }) {
  if (!viewBox) return null
  const x = viewBox.x + viewBox.width + 6
  const y = viewBox.y
  return (
    <text x={x} y={y} fill="var(--encre-tertiaire)" fontSize={10} fontFamily="var(--font-sans)">
      <tspan x={x} dy={-3}>moy.</tspan>
      <tspan x={x} dy={12} fontWeight={600} fill="var(--encre-secondaire)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {pourcent(moyenne)}
      </tspan>
    </text>
  )
}

/**
 * Axe des jours.
 * Semaine : « lun » puis un mini-anneau rempli selon la journée (plein avec
 * un point au centre à 100 %, vide pour un jour à venir).
 * Mois : le numéro du jour. Aujourd'hui en gras.
 */
function TickJour({ x, y, payload, mode, aujourdhui, tauxParJour }) {
  const jour = payload?.value
  if (!jour) return null
  const estAujourdhui = jour === aujourdhui
  const aVenir = jour > aujourdhui
  const couleur = aVenir ? 'var(--encre-tertiaire)' : estAujourdhui ? 'var(--encre)' : 'var(--encre-secondaire)'
  const poids = estAujourdhui ? 600 : 400
  if (mode === 'mois') {
    return (
      <text x={x} y={y + 14} textAnchor="middle" fill={couleur} fontSize={11} fontWeight={poids} fontFamily="var(--font-sans)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {numeroJour(jour)}
      </text>
    )
  }
  const t = tauxParJour.get(jour) ?? null
  const r = 7.5
  const cy = y + 33
  const circonference = 2 * Math.PI * r
  return (
    <g>
      <text x={x} y={y + 13} textAnchor="middle" fill={couleur} fontSize={11} fontWeight={poids} fontFamily="var(--font-sans)">
        {fmtJourCourt.format(dateDepuisISO(jour)).replace('.', '')}
      </text>
      <circle cx={x} cy={cy} r={r} fill="none" stroke="var(--fond-leger)" strokeWidth={3} opacity={aVenir ? 0.6 : 1} />
      {t !== null && t > 0 && (
        <circle
          cx={x}
          cy={cy}
          r={r}
          fill="none"
          stroke="var(--or)"
          strokeWidth={3}
          strokeLinecap={t >= 1 ? 'butt' : 'round'}
          strokeDasharray={`${circonference * Math.min(1, t)} ${circonference}`}
          transform={`rotate(-90 ${x} ${cy})`}
        />
      )}
      {t !== null && t >= 1 && <circle cx={x} cy={cy} r={2.5} fill="var(--or)" />}
    </g>
  )
}

function InfoBulle({ active, payload }) {
  if (!active || !payload?.[0]) return null
  const d = payload[0].payload
  return (
    <div
      className="px-3 py-2 rounded-md text-xs"
      style={{ background: 'var(--velin-clair)', boxShadow: 'var(--shadow-md)', border: '1px solid var(--border-doux)' }}
    >
      <div className="t-label-noble">{majuscule(fmtJourLong.format(dateDepuisISO(d.jour)))}</div>
      <div className="font-sans font-medium text-encre tabular-nums mt-0.5">
        {d.aVenir
          ? 'À venir'
          : d.taux === null
            ? 'Pas de donnée'
            : `${d.faits} / ${d.total} habitude${d.total > 1 ? 's' : ''} · ${pourcent(d.taux)}`}
      </div>
    </div>
  )
}
