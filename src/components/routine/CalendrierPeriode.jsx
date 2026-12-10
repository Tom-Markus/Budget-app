/**
 * src/components/routine/CalendrierPeriode.jsx — calendrier du graphique des habitudes
 * ----------------------------------------------------------------------------
 * Petit calendrier qui s'ouvre sous la période du graphique
 * (GraphiqueHabitudes) pour aller directement à une autre période :
 *
 *   - mode « mois »    : les 12 mois d'une année (‹ 2026 ›), avec la moyenne
 *                        de chaque mois en mini-barre dorée sous son nom ;
 *   - mode « semaine » : le calendrier d'un mois (‹ décembre 2026 ›) ; on
 *                        touche une ligne pour choisir sa semaine. Un point
 *                        doré sous chaque jour, d'autant plus soutenu que la
 *                        journée a été réussie.
 *
 * Seules les périodes de l'historique chargé (jourMin → aujourd'hui) sont
 * choisissables. Échap ou un toucher en dehors ferment le calendrier (sans
 * fermer la pop-up) ; le focus revient alors au bouton de la période.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  ajouterJours, ajouterMois, avecPremier, dateDepuisISO, grilleDuMois, joursDeLaSemaine, joursDuMois, moisDe, moyenneTaux,
  tauxHabitudesParJour,
} from '../../lib/routine'

const fmtMoisCourt = new Intl.DateTimeFormat('fr-BE', { month: 'short' })
const fmtMoisLong = new Intl.DateTimeFormat('fr-BE', { month: 'long' })
const fmtMoisAn = new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric' })
const fmtJourMoisBrut = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long' })
const fmtJourMois = { format: (date) => avecPremier(fmtJourMoisBrut.format(date)) }
const INITIALES_JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const NOMS_JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pourcent = (taux) => `${Math.round(taux * 100)}\u202F%`

// Même langage que les tuiles cochées : fond or léger + liseré or.
const FOND_CHOISI = { background: 'color-mix(in srgb, var(--or) var(--habitude-fond-fait), transparent)' }

export default function CalendrierPeriode({
  id, mode, valeur, onChoisir, onFermer, boutonOuvrir, habitudes, coches, aujourdhui, jourMin,
}) {
  const racine = useRef(null)
  const moisCourant = moisDe(aujourdhui)
  const moisMin = moisDe(jourMin)

  // Mode semaine : mois affiché = celui du jeudi de la semaine choisie (la
  // semaine « appartient » au mois qui en a le plus de jours), borné.
  const [moisAffiche, setMoisAffiche] = useState(() => {
    if (mode === 'mois') return valeur
    const m = moisDe(ajouterJours(valeur, 3))
    return m > moisCourant ? moisCourant : m < moisMin ? moisMin : m
  })
  const [anAffiche, setAnAffiche] = useState(() => Number(valeur.slice(0, 4)))

  // Échap (capturé avant celui de la pop-up) et toucher en dehors : fermer.
  useEffect(() => {
    const fermer = () => { onFermer(); boutonOuvrir.current?.focus() }
    const surTouche = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      fermer()
    }
    const surPointeur = (e) => {
      if (racine.current?.contains(e.target) || boutonOuvrir.current?.contains(e.target)) return
      onFermer()
    }
    window.addEventListener('keydown', surTouche, true)
    document.addEventListener('pointerdown', surPointeur)
    return () => {
      window.removeEventListener('keydown', surTouche, true)
      document.removeEventListener('pointerdown', surPointeur)
    }
  }, [onFermer, boutonOuvrir])

  // À l'ouverture, focus sur la période choisie (ou la première disponible).
  useEffect(() => {
    const cible = racine.current?.querySelector('[aria-current="true"]:not(:disabled)')
      ?? racine.current?.querySelector('[data-periode]:not(:disabled)')
    cible?.focus()
  }, [])

  return (
    <motion.div
      ref={racine}
      id={id}
      role="dialog"
      aria-label={mode === 'mois' ? 'Choisir un mois' : 'Choisir une semaine'}
      initial={{ opacity: 0, y: -6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.98 }}
      transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
      className="w-[min(21rem,calc(100vw-3rem))] rounded-xl p-3 bg-velin-clair border border-solid border-encre/[0.1] origin-top"
      style={{ boxShadow: 'var(--shadow-lg)' }}
    >
      {mode === 'mois' ? (
        <GrilleMois
          an={anAffiche}
          setAn={setAnAffiche}
          valeur={valeur}
          onChoisir={onChoisir}
          moisCourant={moisCourant}
          moisMin={moisMin}
          habitudes={habitudes}
          coches={coches}
          aujourdhui={aujourdhui}
          jourMin={jourMin}
        />
      ) : (
        <GrilleSemaines
          mois={moisAffiche}
          setMois={setMoisAffiche}
          valeur={valeur}
          onChoisir={onChoisir}
          moisCourant={moisCourant}
          moisMin={moisMin}
          habitudes={habitudes}
          coches={coches}
          aujourdhui={aujourdhui}
          jourMin={jourMin}
        />
      )}
    </motion.div>
  )
}

function EnteteNavigation({ titre, onPrecedent, onSuivant, precedentDesactive, suivantDesactive, labelPrecedent, labelSuivant }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-1">
      <BoutonFleche label={labelPrecedent} onClick={onPrecedent} disabled={precedentDesactive}>
        <ChevronLeft size={17} />
      </BoutonFleche>
      <p className="font-serif text-lg text-encre" aria-live="polite">{titre}</p>
      <BoutonFleche label={labelSuivant} onClick={onSuivant} disabled={suivantDesactive}>
        <ChevronRight size={17} />
      </BoutonFleche>
    </div>
  )
}

function BoutonFleche({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid place-items-center w-11 h-11 rounded-full text-encre-secondaire hover:text-encre hover:bg-encre/[0.05] disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-[-2px]"
      {...props}
    >
      {children}
    </button>
  )
}

/** Mode mois : 12 mois de l'année, moyenne de chacun en dessous. */
function GrilleMois({ an, setAn, valeur, onChoisir, moisCourant, moisMin, habitudes, coches, aujourdhui, jourMin }) {
  const mois = useMemo(() => Array.from({ length: 12 }, (_, i) => `${an}-${String(i + 1).padStart(2, '0')}`), [an])
  const moyennes = useMemo(
    () => mois.map((m) => (m > moisCourant || m < moisMin
      ? null
      : moyenneTaux(tauxHabitudesParJour(habitudes, coches, joursDuMois(m), aujourdhui, jourMin)))),
    [mois, moisCourant, moisMin, habitudes, coches, aujourdhui, jourMin],
  )

  return (
    <>
      <EnteteNavigation
        titre={String(an)}
        onPrecedent={() => setAn(an - 1)}
        onSuivant={() => setAn(an + 1)}
        precedentDesactive={`${an}-01` <= moisMin}
        suivantDesactive={`${an}-12` >= moisCourant}
        labelPrecedent="Année précédente"
        labelSuivant="Année suivante"
      />
      <div className="grid grid-cols-3 gap-1.5">
        {mois.map((m, i) => {
          const choisi = m === valeur
          const horsPlage = m > moisCourant || m < moisMin
          const nom = fmtMoisCourt.format(dateDepuisISO(`${m}-01`)).replace('.', '')
          const moy = moyennes[i]
          return (
            <button
              key={m}
              type="button"
              data-periode
              disabled={horsPlage}
              aria-current={choisi ? 'true' : undefined}
              aria-label={`${majuscule(fmtMoisLong.format(dateDepuisISO(`${m}-01`)))} ${an}${moy === null ? '' : `, ${pourcent(moy)} en moyenne`}`}
              onClick={() => onChoisir(m)}
              title={moy === null ? undefined : `${pourcent(moy)} en moyenne`}
              style={choisi ? FOND_CHOISI : undefined}
              className={`flex flex-col items-center justify-center min-h-[52px] rounded-lg border border-solid transition-colors duration-200 ease-noble
                focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-[-2px]
                disabled:opacity-35 disabled:cursor-not-allowed
                ${choisi ? 'border-or/60 text-encre' : 'border-transparent text-encre-secondaire enabled:hover:bg-encre/[0.05] enabled:hover:text-encre'}`}
            >
              <span className={`text-sm capitalize ${m === moisCourant ? 'font-semibold text-encre' : 'font-medium'}`}>{nom}</span>
              {/* Moyenne du mois en mini-barre (le chiffre est dans le nom accessible et l'info-bulle) */}
              <span
                className="mt-1.5 w-9 h-1 rounded-full overflow-hidden"
                style={{ background: moy === null ? 'transparent' : 'var(--fond-leger)' }}
                aria-hidden="true"
              >
                {moy !== null && (
                  <span className="block h-full rounded-full bg-or" style={{ width: `${Math.max(6, Math.round(moy * 100))}%` }} />
                )}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Mode semaine : calendrier d'un mois, une ligne = une semaine à choisir. */
function GrilleSemaines({ mois, setMois, valeur, onChoisir, moisCourant, moisMin, habitudes, coches, aujourdhui, jourMin }) {
  const semaines = useMemo(() => grilleDuMois(mois), [mois])
  const taux = useMemo(() => {
    const jours = semaines.flat()
    const r = tauxHabitudesParJour(habitudes, coches, jours, aujourdhui, jourMin)
    return new Map(r.map((d) => [d.jour, d.taux]))
  }, [semaines, habitudes, coches, aujourdhui, jourMin])

  const lundiMin = joursDeLaSemaine(jourMin)[0]
  const lundiMax = joursDeLaSemaine(aujourdhui)[0]

  return (
    <>
      <EnteteNavigation
        titre={majuscule(fmtMoisAn.format(dateDepuisISO(`${mois}-01`)))}
        onPrecedent={() => setMois(ajouterMois(mois, -1))}
        onSuivant={() => setMois(ajouterMois(mois, 1))}
        precedentDesactive={mois <= moisMin}
        suivantDesactive={mois >= moisCourant}
        labelPrecedent="Mois précédent"
        labelSuivant="Mois suivant"
      />
      <div className="grid grid-cols-7 px-1 pb-1" aria-hidden="true">
        {INITIALES_JOURS.map((l, i) => (
          <span key={NOMS_JOURS[i]} className="text-center text-[11px] font-medium text-encre-tertiaire">{l}</span>
        ))}
      </div>
      <div className="flex flex-col gap-0.5">
        {semaines.map((jours) => {
          const lundi = jours[0]
          const choisi = lundi === valeur
          const horsPlage = lundi > lundiMax || lundi < lundiMin
          const moy = moyenneTaux(jours.map((j) => ({ taux: taux.get(j) ?? null })))
          return (
            <button
              key={lundi}
              type="button"
              data-periode
              disabled={horsPlage}
              aria-current={choisi ? 'true' : undefined}
              aria-label={`Semaine du ${fmtJourMois.format(dateDepuisISO(lundi))} au ${fmtJourMois.format(dateDepuisISO(jours[6]))}${moy === null ? '' : `, ${pourcent(moy)} en moyenne`}`}
              onClick={() => onChoisir(lundi)}
              style={choisi ? FOND_CHOISI : undefined}
              className={`grid grid-cols-7 items-center min-h-[44px] px-1 rounded-lg border border-solid transition-colors duration-200 ease-noble
                focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-[-2px]
                disabled:opacity-35 disabled:cursor-not-allowed
                ${choisi ? 'border-or/60' : 'border-transparent enabled:hover:bg-encre/[0.05]'}`}
            >
              {jours.map((j) => {
                const t = taux.get(j) ?? null
                const autreMois = moisDe(j) !== mois
                const estAujourdhui = j === aujourdhui
                return (
                  <span key={j} className="flex flex-col items-center gap-[3px]" aria-hidden="true">
                    <span
                      className={`grid place-items-center w-6 h-6 rounded-full text-[13px] tabular-nums
                        ${estAujourdhui ? 'ring-1 ring-or font-semibold text-encre' : ''}
                        ${autreMois ? 'text-encre-tertiaire' : estAujourdhui ? '' : 'text-encre'}`}
                    >
                      {Number(j.slice(8))}
                    </span>
                    <span
                      className="w-1 h-1 rounded-full"
                      style={{
                        background: t === null
                          ? 'transparent'
                          : t === 0
                            ? 'var(--border-moyen)'
                            : `color-mix(in srgb, var(--or) ${Math.round(30 + t * 70)}%, transparent)`,
                      }}
                    />
                  </span>
                )
              })}
            </button>
          )
        })}
      </div>
    </>
  )
}
