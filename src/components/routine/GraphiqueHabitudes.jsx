/**
 * src/components/routine/GraphiqueHabitudes.jsx — pop-up « graphique de la semaine »
 * ----------------------------------------------------------------------------
 * S'ouvre depuis le petit bouton graphique de la tuile du compteur
 * (Routine > Habitudes). Une colonne par jour, du lundi au dimanche :
 * part des habitudes tenues ce jour-là (0 → 100 %).
 *
 *   - Semaine affichée au départ : celle du jour choisi sur la page.
 *     Flèches ‹ › pour voir les semaines précédentes (pas au-delà de
 *     l'historique chargé, pas de semaine à venir).
 *   - Jours à venir : pas de colonne. Aujourd'hui compte même s'il n'est
 *     pas fini.
 *   - Le pourcentage est écrit au-dessus de chaque colonne : l'or sur le
 *     vélin clair est sous 3:1 de contraste, la valeur ne doit donc pas
 *     dépendre de la seule hauteur de la colonne. Toucher une colonne
 *     donne le détail (4 / 6 habitudes). Un tableau caché sert aux
 *     lecteurs d'écran.
 *   - Calcul : tauxHabitudesParJour (src/lib/routine.js, testé).
 *
 * Chargé à la demande (lazy) par Habitudes.jsx : recharts n'est téléchargé
 * qu'à la première ouverture.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { ajouterJours, dateDepuisISO, joursDeLaSemaine, tauxHabitudesParJour } from '../../lib/routine'

const fmtJourCourt = new Intl.DateTimeFormat('fr-BE', { weekday: 'short' })
const fmtJourLong = new Intl.DateTimeFormat('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtJourMois = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long' })
const fmtJourMoisAn = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pourcent = (taux) => `${Math.round(taux * 100)}\u202F%`
const lundiDe = (iso) => joursDeLaSemaine(iso)[0]

/** « 7 au 13 décembre », « 30 novembre au 6 décembre », année si ce n'est pas l'année en cours. */
function titreSemaine(lundi, aujourdhui) {
  const dimanche = ajouterJours(lundi, 6)
  const [anL, moisL] = lundi.split('-')
  const [anD, moisD] = dimanche.split('-')
  const anCourant = aujourdhui.slice(0, 4)
  const fin = (anD === anCourant ? fmtJourMois : fmtJourMoisAn).format(dateDepuisISO(dimanche))
  const debut = anL !== anD
    ? fmtJourMoisAn.format(dateDepuisISO(lundi))
    : moisL === moisD
      ? String(Number(lundi.slice(8)))
      : fmtJourMois.format(dateDepuisISO(lundi))
  return `${debut} au ${fin}`
}

export default function GraphiqueHabitudes({
  isOpen, onClose, habitudes, coches, jourDepart, aujourdhui, jourMin,
}) {
  const reduireAnimations = useReducedMotion()
  const boutonFermer = useRef(null)
  const [lundi, setLundi] = useState(() => lundiDe(jourDepart))

  // À chaque ouverture : on repart de la semaine du jour choisi sur la page.
  const [ouvertPrecedent, setOuvertPrecedent] = useState(isOpen)
  if (ouvertPrecedent !== isOpen) {
    setOuvertPrecedent(isOpen)
    if (isOpen) setLundi(lundiDe(jourDepart))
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

  const jours = useMemo(() => joursDeLaSemaine(lundi), [lundi])
  const donnees = useMemo(
    () => tauxHabitudesParJour(habitudes, coches, jours, aujourdhui).map((d) => ({
      ...d,
      pct: d.taux === null ? null : Math.round(d.taux * 100),
    })),
    [habitudes, coches, jours, aujourdhui],
  )

  const faitsSemaine = donnees.reduce((s, d) => s + d.faits, 0)
  const totalSemaine = donnees.reduce((s, d) => s + d.total, 0)
  const tauxSemaine = totalSemaine ? faitsSemaine / totalSemaine : null

  const lundiCourant = lundiDe(aujourdhui)
  const lundiMin = lundiDe(jourMin)
  const titre = lundi === lundiCourant
    ? 'Cette semaine'
    : lundi === ajouterJours(lundiCourant, -7) ? 'La semaine dernière' : 'Semaine'

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="graphique-habitudes-titre"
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
            className="relative w-full max-w-lg surface-velin rounded-xl p-5 md:p-7 flex flex-col"
            style={{ boxShadow: 'var(--shadow-lg)' }}
          >
            {/* ── En-tête : titre + fermer ── */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="t-label">{titre}</p>
                <h2 id="graphique-habitudes-titre" className="t-h3 mt-1" aria-live="polite">
                  {majuscule(titreSemaine(lundi, aujourdhui))}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                ref={boutonFermer}
                className="grid place-items-center w-11 h-11 -mr-2 -mt-2 shrink-0 rounded-full text-encre-tertiaire hover:text-encre hover:bg-encre/[0.05] focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2"
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* ── Résumé de la semaine + navigation ── */}
            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <p className="t-chiffre-lg">{tauxSemaine === null ? '—' : pourcent(tauxSemaine)}</p>
                <p className="t-meta mt-1">
                  {totalSemaine
                    ? `${faitsSemaine} coche${faitsSemaine > 1 ? 's' : ''} sur ${totalSemaine} possible${totalSemaine > 1 ? 's' : ''}`
                    : 'Aucune donnée cette semaine'}
                </p>
              </div>
              <div className="flex items-center gap-1 -mr-2">
                <BoutonSemaine
                  label="Semaine précédente"
                  onClick={() => setLundi(ajouterJours(lundi, -7))}
                  disabled={lundi <= lundiMin}
                >
                  <ChevronLeft size={18} />
                </BoutonSemaine>
                <BoutonSemaine
                  label="Semaine suivante"
                  onClick={() => setLundi(ajouterJours(lundi, 7))}
                  disabled={lundi >= lundiCourant}
                >
                  <ChevronRight size={18} />
                </BoutonSemaine>
              </div>
            </div>

            {/* ── Graphique ── */}
            <div className="mt-5 h-56 md:h-64 -mx-1" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={donnees} margin={{ top: 22, right: 4, bottom: 0, left: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                  <YAxis hide domain={[0, 100]} ticks={[0, 50, 100]} />
                  <XAxis
                    dataKey="jour"
                    axisLine={{ stroke: 'var(--chart-axis)' }}
                    tickLine={false}
                    interval={0}
                    height={40}
                    tick={<TickJour aujourdhui={aujourdhui} />}
                  />
                  <Tooltip
                    content={<InfoBulle />}
                    cursor={{ fill: 'var(--fond-subtil)', radius: 6 }}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="pct"
                    fill="var(--or)"
                    maxBarSize={24}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={!reduireAnimations}
                    animationDuration={500}
                  >
                    <LabelList dataKey="pct" content={EtiquetteValeur} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* ── Version texte (lecteurs d'écran) ── */}
            <table className="sr-only">
              <caption>Part des habitudes tenues chaque jour</caption>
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
              Part des habitudes tenues chaque jour. Une habitude ajoutée en cours de
              semaine ne compte qu&rsquo;à partir du jour où tu l&rsquo;as créée.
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
  if (d.taux === null) return 'aucune habitude'
  return `${d.faits} sur ${d.total} (${pourcent(d.taux)})`
}

function BoutonSemaine({ label, children, ...props }) {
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

/** Axe des jours : « lun. » puis le numéro du jour ; aujourd'hui en gras, jours à venir estompés. */
function TickJour({ x, y, payload, aujourdhui }) {
  const jour = payload?.value
  if (!jour) return null
  const estAujourdhui = jour === aujourdhui
  const couleur = jour > aujourdhui ? 'var(--encre-tertiaire)' : estAujourdhui ? 'var(--encre)' : 'var(--encre-secondaire)'
  const court = fmtJourCourt.format(dateDepuisISO(jour)).replace('.', '')
  return (
    <text x={x} y={y + 14} textAnchor="middle" fill={couleur} fontSize={11} fontFamily="var(--font-sans)">
      <tspan x={x} fontWeight={estAujourdhui ? 600 : 400}>{court}</tspan>
      <tspan x={x} dy={14} fontSize={10} fontWeight={estAujourdhui ? 600 : 400} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {Number(jour.slice(8))}
      </tspan>
    </text>
  )
}

/** Pourcentage au-dessus de la colonne (rien pour un jour à venir). */
function EtiquetteValeur({ x, y, width, value }) {
  if (value === null || value === undefined) return null
  return (
    <text
      x={x + width / 2}
      y={y - 6}
      textAnchor="middle"
      fill="var(--encre-secondaire)"
      fontSize={11}
      fontFamily="var(--font-sans)"
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {`${value}\u202F%`}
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
            ? 'Aucune habitude'
            : `${d.faits} / ${d.total} habitude${d.total > 1 ? 's' : ''} · ${pourcent(d.taux)}`}
      </div>
    </div>
  )
}
