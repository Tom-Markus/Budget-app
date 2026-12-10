/**
 * src/components/routine/GraphiqueHabitudes.jsx — pop-up « graphique des habitudes »
 * ----------------------------------------------------------------------------
 * S'ouvre depuis le petit bouton graphique de la tuile du compteur
 * (Routine > Habitudes). Courbe de la part des habitudes tenues chaque jour
 * (0 → 100 %), sur une semaine ou sur un mois.
 *
 *   - Sélecteur en verre liquide « Semaine · Mois » (SelecteurVerre).
 *   - Flèches ‹ › : période précédente / suivante. Toucher la période
 *     (« 7 au 13 décembre ⌄ ») ouvre un calendrier (CalendrierPeriode) pour
 *     choisir directement un mois, ou une semaine.
 *   - Trait horizontal fin : moyenne de la période (moyenne des jours,
 *     la même que le grand chiffre), étiquetée à droite.
 *   - Jours à venir et jours hors de l'historique chargé : pas de point
 *     (la courbe s'arrête). Aujourd'hui compte même s'il n'est pas fini.
 *   - Valeurs lisibles sans la couleur : axe 0 / 50 / 100 %, détail au
 *     toucher (crosshair + bulle), tableau caché pour les lecteurs d'écran
 *     (l'or sur le vélin clair est sous 3:1 de contraste).
 *   - Calculs : tauxHabitudesParJour, moyenneTaux… (src/lib/routine.js, testés).
 *
 * Chargé à la demande (lazy) par Habitudes.jsx : recharts n'est téléchargé
 * qu'à la première ouverture.
 * ----------------------------------------------------------------------------
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import SelecteurVerre from '../verre/SelecteurVerre'
import CalendrierPeriode from './CalendrierPeriode'
import {
  ajouterJours, ajouterMois, avecPremier, dateDepuisISO, joursDeLaSemaine, joursDuMois, moisDe, moyenneTaux,
  tauxHabitudesParJour,
} from '../../lib/routine'

const MODES = [
  { id: 'semaine', label: 'Semaine', Icone: CalendarRange },
  { id: 'mois', label: 'Mois', Icone: CalendarDays },
]

const fmtJourCourt = new Intl.DateTimeFormat('fr-BE', { weekday: 'short' })
/** Formateur de date en français avec « 1er » pour le premier du mois. */
const formateur = (options) => {
  const f = new Intl.DateTimeFormat('fr-BE', options)
  return { format: (date) => avecPremier(f.format(date)) }
}
const fmtJourLong = formateur({ weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourMois = formateur({ day: 'numeric', month: 'long' })
const fmtJourMoisAn = formateur({ day: 'numeric', month: 'long', year: 'numeric' })
const fmtMoisAn = new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pourcent = (taux) => `${Math.round(taux * 100)}\u202F%`
const lundiDe = (iso) => joursDeLaSemaine(iso)[0]
const numeroJour = (iso) => Number(iso.slice(8))

/** « 7 au 13 décembre », « 30 novembre au 6 décembre » ; l'année si ce n'est pas l'année en cours. */
function titreSemaine(lundi, aujourdhui) {
  const dimanche = ajouterJours(lundi, 6)
  const anCourant = aujourdhui.slice(0, 4)
  const fin = (dimanche.slice(0, 4) === anCourant ? fmtJourMois : fmtJourMoisAn).format(dateDepuisISO(dimanche))
  const debut = lundi.slice(0, 4) !== dimanche.slice(0, 4)
    ? fmtJourMoisAn.format(dateDepuisISO(lundi))
    : lundi.slice(5, 7) === dimanche.slice(5, 7)
      ? String(numeroJour(lundi))
      : fmtJourMois.format(dateDepuisISO(lundi))
  return avecPremier(`${debut} au ${fin}`)
}

/** Sous-titre relatif : « Cette semaine », « Le mois dernier »… */
function periodeRelative(mode, periode, aujourdhui) {
  if (mode === 'semaine') {
    const courant = lundiDe(aujourdhui)
    if (periode === courant) return 'Cette semaine'
    if (periode === ajouterJours(courant, -7)) return 'La semaine dernière'
    return 'Semaine'
  }
  const courant = moisDe(aujourdhui)
  if (periode === courant) return 'Ce mois-ci'
  if (periode === ajouterMois(courant, -1)) return 'Le mois dernier'
  return 'Mois'
}

export default function GraphiqueHabitudes({
  isOpen, onClose, habitudes, coches, jourDepart, aujourdhui, jourMin,
}) {
  const reduireAnimations = useReducedMotion()
  const boutonFermer = useRef(null)
  const boutonPeriode = useRef(null)
  const idTitre = useId()
  const idPeriode = useId()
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

  // À l'ouverture, focus sur « Fermer » ; Échap ferme ; à la fermeture, le
  // focus revient au bouton qui a ouvert (mémorisé avant de déplacer le focus).
  useEffect(() => {
    if (!isOpen) return undefined
    const avant = document.activeElement
    boutonFermer.current?.focus()
    const surTouche = (e) => { if (e.key === 'Escape') onClose?.() }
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

  const moyenne = moyenneTaux(donnees)
  const joursSuivis = donnees.filter((d) => d.taux !== null)
  const meilleur = joursSuivis.reduce((m, d) => (m === null || d.taux > m.taux ? d : m), null)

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

  const titrePeriode = mode === 'semaine'
    ? majuscule(titreSemaine(lundi, aujourdhui))
    : majuscule(fmtMoisAn.format(dateDepuisISO(`${mois}-01`)))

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
          aria-labelledby={`${idTitre} ${idPeriode}`}
        >
          <div
            className="absolute inset-0"
            style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
            onClick={onClose}
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
            className="relative w-full max-w-xl max-h-full overflow-y-auto surface-velin rounded-xl p-4 md:p-7 flex flex-col"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            {/* ── En-tête : sélecteur Semaine · Mois + fermer ── */}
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

            {/* ── Période : titre cliquable (calendrier) + flèches ── */}
            <div className="relative mt-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p id={idTitre} className="t-label">
                  Habitudes · {periodeRelative(mode, periode, aujourdhui)}
                </p>
                <button
                  type="button"
                  ref={boutonPeriode}
                  onClick={() => setCalendrierOuvert((v) => !v)}
                  aria-expanded={calendrierOuvert}
                  aria-controls={calendrierOuvert ? idCalendrier : undefined}
                  aria-haspopup="dialog"
                  className="group inline-flex items-center gap-1.5 min-h-[44px] -ml-2 px-2 rounded-lg text-left hover:bg-encre/[0.05] focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-[-2px]"
                >
                  <span id={idPeriode} className="font-serif text-xl md:text-2xl text-encre leading-tight">{titrePeriode}</span>
                  <span className="sr-only">, choisir dans le calendrier</span>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className={`shrink-0 text-encre-tertiaire group-hover:text-encre transition-transform duration-300 ease-noble ${calendrierOuvert ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
              <div className="flex items-center -mr-1.5 shrink-0">
                <BoutonFleche
                  label={mode === 'semaine' ? 'Semaine précédente' : 'Mois précédent'}
                  onClick={() => decaler(-1)}
                  disabled={precedentDesactive}
                >
                  <ChevronLeft size={18} />
                </BoutonFleche>
                <BoutonFleche
                  label={mode === 'semaine' ? 'Semaine suivante' : 'Mois suivant'}
                  onClick={() => decaler(1)}
                  disabled={suivantDesactive}
                >
                  <ChevronRight size={18} />
                </BoutonFleche>
              </div>

              <AnimatePresence>
                {calendrierOuvert && (
                  <div className="absolute left-0 top-full mt-1 z-20">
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

            {/* ── Résumé : moyenne + meilleur jour ── */}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
              <div>
                <p className="t-chiffre-lg">{moyenne === null ? '—' : pourcent(moyenne)}</p>
                <p className="t-meta mt-1">
                  {moyenne === null
                    ? 'Aucune donnée sur cette période'
                    : `de moyenne par jour, sur ${joursSuivis.length} jour${joursSuivis.length > 1 ? 's' : ''}`}
                </p>
              </div>
              {meilleur && joursSuivis.length > 1 && (
                <p className="text-sm text-encre-secondaire sm:text-right">
                  <span className="t-meta sm:block sm:mb-0.5">Meilleur jour<span className="sm:hidden"> :</span></span>{' '}
                  <span className="font-medium text-encre">{majuscule(fmtJourLong.format(dateDepuisISO(meilleur.jour)))}</span>
                  <span className="tabular-nums"> · {pourcent(meilleur.taux)}</span>
                </p>
              )}
            </div>

            {/* ── Courbe ── */}
            <Courbe
              donnees={donnees}
              mode={mode}
              moyenne={moyenne}
              aujourdhui={aujourdhui}
              animer={!reduireAnimations}
            />

            {/* ── Version texte (lecteurs d'écran) ── */}
            <table className="sr-only">
              <caption>Part des habitudes tenues chaque jour — {titrePeriode}</caption>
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

            <p className="t-meta mt-3">
              Le trait fin indique la moyenne de la période. Une habitude ajoutée en
              cours de route ne compte qu&rsquo;à partir du jour où tu l&rsquo;as créée.
            </p>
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
      className="grid place-items-center w-11 h-11 rounded-full text-encre-secondaire hover:text-encre hover:bg-encre/[0.05] disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2"
      {...props}
    >
      {children}
    </button>
  )
}

// ----------------------------------------------------------------------------
// La courbe
// ----------------------------------------------------------------------------

/**
 * Courbe dorée (2 px) sur un lavis or léger, axe 0 / 50 / 100 %, trait fin
 * de moyenne. Semaine : un point par jour. Mois : seul le dernier jour
 * renseigné a un point (31 points seraient du bruit) ; le crosshair donne
 * le détail de chaque jour.
 */
function Courbe({ donnees, mode, moyenne, aujourdhui, animer }) {
  const idDegrade = `degrade-habitudes-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  const dernierIndex = donnees.findLastIndex((d) => d.pct !== null)
  const ticks = mode === 'semaine'
    ? donnees.map((d) => d.jour)
    : donnees.filter((d) => [1, 8, 15, 22, 29].includes(numeroJour(d.jour))).map((d) => d.jour)

  return (
    <div className="mt-4 h-56 md:h-64 -mx-1" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={donnees} margin={{ top: 12, right: 44, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={idDegrade} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--or)" style={{ stopOpacity: 'var(--habitude-courbe-lavis)' }} />
              <stop offset="100%" stopColor="var(--or)" stopOpacity={0.03} />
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
            height={mode === 'semaine' ? 40 : 26}
            padding={{ left: 8, right: 8 }}
            tick={<TickJour mode={mode} aujourdhui={aujourdhui} />}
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
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#${idDegrade})`}
            connectNulls={false}
            dot={<Point mode={mode} dernierIndex={dernierIndex} />}
            activeDot={{ r: 5, fill: 'var(--or)', stroke: 'var(--velin-clair)', strokeWidth: 2 }}
            isAnimationActive={animer}
            animationDuration={600}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Point d'un jour : tous en semaine, seulement le dernier en mois. Anneau couleur du fond. */
function Point({ cx, cy, index, payload, mode, dernierIndex }) {
  if (cx == null || cy == null || payload?.pct == null) return null
  if (mode === 'mois' && index !== dernierIndex) return null
  return <circle cx={cx} cy={cy} r={4} fill="var(--or)" stroke="var(--velin-clair)" strokeWidth={2} />
}

/** Étiquette du trait de moyenne, dans la marge de droite. */
function EtiquetteMoyenne({ viewBox, moyenne }) {
  if (!viewBox) return null
  const x = viewBox.x + viewBox.width + 6
  const y = viewBox.y
  return (
    <text x={x} y={y} fill="var(--encre-secondaire)" fontSize={10} fontFamily="var(--font-sans)">
      <tspan x={x} dy={-3}>moy.</tspan>
      <tspan x={x} dy={12} fontWeight={600} fill="var(--encre)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {pourcent(moyenne)}
      </tspan>
    </text>
  )
}

/** Axe des jours. Semaine : « lun » + numéro. Mois : numéro. Aujourd'hui en gras, à venir estompé. */
function TickJour({ x, y, payload, mode, aujourdhui }) {
  const jour = payload?.value
  if (!jour) return null
  const estAujourdhui = jour === aujourdhui
  const couleur = jour > aujourdhui ? 'var(--encre-tertiaire)' : estAujourdhui ? 'var(--encre)' : 'var(--encre-secondaire)'
  const poids = estAujourdhui ? 600 : 400
  if (mode === 'mois') {
    return (
      <text x={x} y={y + 14} textAnchor="middle" fill={couleur} fontSize={11} fontWeight={poids} fontFamily="var(--font-sans)" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {numeroJour(jour)}
      </text>
    )
  }
  return (
    <text x={x} y={y + 14} textAnchor="middle" fill={couleur} fontSize={11} fontFamily="var(--font-sans)">
      <tspan x={x} fontWeight={poids}>{fmtJourCourt.format(dateDepuisISO(jour)).replace('.', '')}</tspan>
      <tspan x={x} dy={14} fontSize={10} fontWeight={poids} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {numeroJour(jour)}
      </tspan>
    </text>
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
