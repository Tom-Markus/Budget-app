/**
 * src/components/news/CalendrierBanquesModal.jsx
 * ----------------------------------------------------------------------------
 * Pop-up « calendrier de l'année » du widget BCE / Fed (page News and markets) :
 * les 12 mois, avec les jours de décision de taux marqués (BCE en bleu,
 * Fed en bordeaux, les deux le même jour : moitié-moitié).
 *
 *   - Année ouverte : celle qui a le plus de décisions à venir
 *     (anneeParDefaut) ; flèches pour passer aux autres années connues.
 *   - Fermeture : croix, Échap, clic sur le fond.
 *   - Clavier : le focus va dans la fenêtre à l'ouverture, Tab y reste
 *     enfermé, et revient sur le bouton calendrier à la fermeture.
 *   - Lecteurs d'écran : la grille est décorative (aria-hidden) ; chaque mois
 *     a sa liste de décisions en texte (sr-only).
 *
 * Données et règles de dates : lib/calendrierBanques.js.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import {
  DECISIONS, anneeParDefaut, anneesConnues, banquesDuJour, dateLocale,
} from '../../lib/calendrierBanques'
import { dateLocaleISO, grilleDuMois } from '../../lib/routine'

const TEINTES_BANQUES = {
  bce: 'var(--banque-bce)',
  fed: 'var(--banque-fed)',
}
const NOMS = { bce: 'BCE', fed: 'Fed' }
const NOMS_LONGS = { bce: 'Banque centrale européenne', fed: 'Réserve fédérale' }
const JOURS_SEMAINE = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1)
const nomDuMois = (annee, mois) =>
  majuscule(new Date(annee, mois, 1).toLocaleDateString('fr-BE', { month: 'long' }))
const dateLongue = (iso) =>
  dateLocale(iso).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' })

/** Fond d'une case : teinte de la banque, ou moitié-moitié si les deux. */
function fondCase(banques) {
  if (banques.length === 1) return `color-mix(in srgb, ${TEINTES_BANQUES[banques[0]]} 20%, transparent)`
  const [a, b] = banques.map((x) => `color-mix(in srgb, ${TEINTES_BANQUES[x]} 24%, transparent)`)
  return `linear-gradient(135deg, ${a} 50%, ${b} 50%)`
}

function Mois({ annee, mois, aujourdhui }) {
  const cle = `${annee}-${String(mois + 1).padStart(2, '0')}`
  const semaines = useMemo(() => grilleDuMois(cle), [cle])
  const decisions = semaines.flat()
    .filter((iso) => iso.startsWith(cle))
    .flatMap((iso) => banquesDuJour(iso).map((banque) => ({ iso, banque })))
  const idTitre = `calendrier-mois-${cle}`

  return (
    <section aria-labelledby={idTitre} className="min-w-0">
      <h3 id={idTitre} className="font-serif text-[15px] md:text-base text-encre mb-1.5">
        {nomDuMois(annee, mois)}
      </h3>

      {/* Grille visuelle (décorative : le texte est dans la liste ci-dessous) */}
      <div aria-hidden="true" className="grid grid-cols-7 gap-y-0.5 text-center tabular-nums">
        {JOURS_SEMAINE.map((j, i) => (
          <span key={i} className="text-[10px] md:text-[11px] font-medium text-encre-tertiaire pb-0.5">{j}</span>
        ))}
        {semaines.flat().map((iso) => {
          if (!iso.startsWith(cle)) return <span key={iso} />
          const banques = banquesDuJour(iso)
          const estAujourdhui = iso === aujourdhui
          const passe = iso < aujourdhui
          const teinte = banques.length === 1 ? TEINTES_BANQUES[banques[0]] : 'var(--encre)'
          return (
            <span key={iso} className="grid place-items-center">
              <span
                title={banques.length ? `${banques.map((b) => NOMS[b]).join(' + ')} · ${dateLongue(iso)}` : undefined}
                className={`
                  grid place-items-center w-[22px] h-[22px] md:w-7 md:h-7 rounded-full
                  text-[10.5px] md:text-xs
                  ${banques.length ? 'font-semibold' : 'text-encre-secondaire'}
                  ${passe && banques.length ? 'opacity-55' : ''}
                `}
                style={{
                  ...(banques.length ? {
                    background: fondCase(banques),
                    color: teinte,
                    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${teinte} 45%, transparent)`,
                  } : {}),
                  ...(estAujourdhui ? { outline: '1.5px solid var(--or)', outlineOffset: '1px' } : {}),
                }}
              >
                {Number(iso.slice(8))}
              </span>
            </span>
          )
        })}
      </div>

      {/* Version texte pour les lecteurs d'écran */}
      <ul className="sr-only">
        {decisions.length === 0
          ? <li>Aucune décision de taux</li>
          : decisions.map(({ iso, banque }) => (
            <li key={`${iso}-${banque}`}>{dateLongue(iso)} : décision de la {NOMS_LONGS[banque]}</li>
          ))}
      </ul>
    </section>
  )
}

export default function CalendrierBanquesModal({ ouvert, onFermer }) {
  const annees = anneesConnues()
  const [annee, setAnnee] = useState(() => anneeParDefaut())
  const fenetreRef = useRef(null)
  const fermerRef = useRef(null)
  const aujourdhui = dateLocaleISO(new Date())

  // Réouverture : on repart sur l'année par défaut (ajusté pendant le rendu,
  // pas dans un effet : pas de rendu intermédiaire sur l'ancienne année).
  const [ouvertAvant, setOuvertAvant] = useState(ouvert)
  if (ouvert !== ouvertAvant) {
    setOuvertAvant(ouvert)
    if (ouvert) setAnnee(anneeParDefaut())
  }

  const index = annees.indexOf(annee)
  const nbBce = DECISIONS.bce.filter((d) => d.startsWith(String(annee))).length
  const nbFed = DECISIONS.fed.filter((d) => d.startsWith(String(annee))).length

  // Échap, focus enfermé, page figée derrière, focus rendu à la fermeture.
  useEffect(() => {
    if (!ouvert) return undefined
    const declencheur = document.activeElement
    const debordement = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    fermerRef.current?.focus()

    function surTouche(e) {
      if (e.key === 'Escape') { e.preventDefault(); onFermer(); return }
      if (e.key !== 'Tab' || !fenetreRef.current) return
      const focusables = [...fenetreRef.current.querySelectorAll('button:not([disabled])')]
      if (focusables.length === 0) return
      const premier = focusables[0]
      const dernier = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus() }
      else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus() }
    }
    window.addEventListener('keydown', surTouche)
    return () => {
      window.removeEventListener('keydown', surTouche)
      document.body.style.overflow = debordement
      if (declencheur instanceof HTMLElement) declencheur.focus()
    }
  }, [ouvert, onFermer])

  const boutonIcone = `
    grid place-items-center w-11 h-11 rounded-full shrink-0
    text-encre-secondaire hover:text-encre hover:bg-velin-fonce
    disabled:opacity-30 disabled:pointer-events-none
    transition-colors duration-200
  `

  return createPortal(
    <AnimatePresence>
      {ouvert && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 md:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
        >
          {/* Fond */}
          <div
            className="absolute inset-0"
            style={{ background: 'var(--overlay-bg)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
            onClick={onFermer}
            aria-hidden="true"
          />

          {/* Fenêtre */}
          <motion.div
            ref={fenetreRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendrier-banques-titre"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
            className="relative w-full max-w-5xl max-h-[92dvh] overflow-y-auto surface-velin rounded-xl p-4 md:p-7"
            style={{ boxShadow: 'var(--shadow-lg)', overscrollBehavior: 'contain' }}
          >
            {/* En-tête */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="t-label">Décisions de taux</p>
                <div className="flex items-center gap-1 mt-1 -ml-2.5">
                  {annees.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAnnee(annees[index - 1])}
                      disabled={index <= 0}
                      aria-label="Année précédente"
                      className={boutonIcone}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </button>
                  )}
                  <h2
                    id="calendrier-banques-titre"
                    className="font-serif italic font-medium text-2xl md:text-3xl text-encre tabular-nums"
                    aria-live="polite"
                  >
                    Calendrier {annee}
                  </h2>
                  {annees.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setAnnee(annees[index + 1])}
                      disabled={index >= annees.length - 1}
                      aria-label="Année suivante"
                      className={boutonIcone}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <button
                ref={fermerRef}
                type="button"
                onClick={onFermer}
                aria-label="Fermer le calendrier"
                className={`${boutonIcone} -mr-2 -mt-1`}
              >
                <X size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* Légende */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-[13px] text-encre-secondaire">
              {['bce', 'fed'].map((banque) => (
                <span key={banque} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full"
                    style={{
                      background: fondCase([banque]),
                      boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${TEINTES_BANQUES[banque]} 45%, transparent)`,
                    }}
                  />
                  {NOMS_LONGS[banque]} · {banque === 'bce' ? nbBce : nbFed} décision{(banque === 'bce' ? nbBce : nbFed) > 1 ? 's' : ''}
                </span>
              ))}
            </div>

            {/* Les 12 mois */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 md:gap-x-7 gap-y-5 mt-5">
              {Array.from({ length: 12 }, (_, mois) => (
                <Mois key={`${annee}-${mois}`} annee={annee} mois={mois} aujourdhui={aujourdhui} />
              ))}
            </div>

            <p className="text-[11px] text-encre-tertiaire mt-5">
              Jour de l’annonce des taux : BCE à 14 h 15 (heure belge), Fed à 14 h heure de New York
              (20 h en Belgique la plupart du temps). Calendrier indicatif, que les banques centrales
              peuvent modifier.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
