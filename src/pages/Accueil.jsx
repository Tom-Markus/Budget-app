/**
 * src/pages/Accueil.jsx
 * ----------------------------------------------------------------------------
 * Page d'accueil : salutation + une carte par catégorie (Money, Routine,
 * Health, News and markets), générées depuis src/lib/navigation.js.
 *
 * Chaque carte :
 *   - est entièrement cliquable (lien « étiré » sur le titre) et ouvre le
 *     dernier sous-onglet consulté de la catégorie ;
 *   - liste ses sous-pages en raccourcis directs (si plus d'une) ;
 *   - peut afficher un APERÇU réel (emplacement prévu : APERCUS ci-dessous).
 *     Seul Money en a un pour l'instant, alimenté par les vraies données ;
 *     les autres catégories n'affichent rien plutôt que des données inventées.
 *
 * Les enveloppes ont déménagé dans Money > Enveloppes (pages/Enveloppes.jsx).
 * ----------------------------------------------------------------------------
 */
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowUpRight } from 'lucide-react'
import { useApp } from '../hooks/useApp'
import { formatEuros } from '../lib/formatters'
import { GROUPES_ACCUEIL, cheminDuGroupe } from '../lib/navigation'

const EASE_NOBLE = [0.32, 0.72, 0, 1]

const grilleVariants = {
  cache: {},
  visible: { transition: { staggerChildren: 0.06 } },
}
const carteVariants = {
  cache: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_NOBLE } },
}

// ----------------------------------------------------------------------------
// Aperçus : id du groupe → composant. Ajouter ici les futurs aperçus
// (habitudes du jour, séance du jour…) quand les données existeront.
// ----------------------------------------------------------------------------
const APERCUS = {
  money: ApercuMoney,
}

/** Patrimoine total + montant à répartir — données réelles de l'AppContext. */
function ApercuMoney() {
  const { loading, error, patrimoine, soldeDe, aRepartir } = useApp()
  if (error || (!loading && !patrimoine)) return null

  const lignes = [
    { label: 'Patrimoine', valeur: loading ? null : soldeDe(patrimoine.id) },
    { label: 'À répartir', valeur: loading ? null : aRepartir },
  ]

  return (
    <dl className="grid grid-cols-2 gap-4 mt-5 pt-4 border-t border-encre/[0.08]">
      {lignes.map(({ label, valeur }) => (
        <div key={label} className="min-w-0">
          <dt className="t-label">{label}</dt>
          <dd className="mt-1">
            {valeur === null ? (
              <span className="block h-5 w-24 rounded-md bg-encre/[0.07] animate-pulse" aria-label="Chargement" />
            ) : (
              <span className={`t-chiffre-sm ${valeur < 0 ? 'signal-negatif' : 'text-encre'}`}>
                {formatEuros(valeur)}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function CarteCategorie({ groupe }) {
  const Icon = groupe.icon
  const Apercu = APERCUS[groupe.id]
  const toutBientot = groupe.pages.every((p) => p.bientot)
  const titreId = `carte-${groupe.id}-titre`

  return (
    <motion.li variants={carteVariants} className="flex">
      <article
        aria-labelledby={titreId}
        className="
          surface-velin liserer-signature group relative flex flex-col w-full p-5 md:p-6
          transition-[box-shadow,transform] duration-300 ease-noble
          hover:shadow-md hover:-translate-y-0.5
        "
      >
        <div className="flex items-start gap-4">
          <span className="grid place-items-center w-11 h-11 shrink-0 rounded-full bg-or/10 text-or ring-1 ring-or/25">
            <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 id={titreId} className="t-h3">
                {/* Lien « étiré » : son ::after couvre toute la carte → carte
                    entière cliquable, anneau de focus dessiné autour de la carte. */}
                <Link
                  to={cheminDuGroupe(groupe)}
                  className="
                    focus-visible:outline-none
                    after:content-[''] after:absolute after:inset-0 after:rounded-lg
                    focus-visible:after:ring-2 focus-visible:after:ring-or focus-visible:after:ring-offset-2
                    focus-visible:after:ring-offset-velin-clair
                  "
                >
                  {groupe.label}
                </Link>
              </h2>
              {toutBientot && (
                <span className="t-label text-[0.6875rem] rounded-full px-2 py-0.5 bg-encre/[0.06]">
                  Bientôt
                </span>
              )}
            </div>
            {groupe.description && (
              <p className="t-body-secondaire mt-1">{groupe.description}</p>
            )}
          </div>

          <ArrowUpRight
            size={18}
            strokeWidth={1.5}
            aria-hidden="true"
            className="shrink-0 mt-1 text-encre-tertiaire transition-[color,transform] duration-300 ease-noble group-hover:text-or group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          />
        </div>

        {Apercu && <Apercu />}

        {groupe.pages.length > 1 && (
          <ul
            className="relative z-10 mt-auto pt-5 flex flex-wrap gap-x-2 gap-y-3"
            aria-label={`Raccourcis ${groupe.label}`}
          >
            {groupe.pages.map((page) => (
              <li key={page.id}>
                {/* Pastille de 32 px, zone tactile étendue à 44 px par le ::before */}
                <Link
                  to={page.path}
                  className="
                    relative inline-flex items-center h-8 px-3 rounded-full
                    border border-encre/[0.12] text-[13px] font-medium text-encre-secondaire
                    transition-colors duration-300 ease-noble
                    hover:border-or/50 hover:text-encre hover:bg-or/[0.06]
                    before:content-[''] before:absolute before:-inset-y-1.5 before:inset-x-0
                  "
                >
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </article>
    </motion.li>
  )
}

export default function Accueil() {
  return (
    <div className="max-w-5xl mx-auto">
      <header className="mb-8 md:mb-10">
        <p className="t-label">Tom&rsquo;s Cabinet</p>
        <h1 className="t-h1 mt-2">Bonjour, Tom</h1>
        <p className="t-body-secondaire mt-3">Que veux-tu consulter aujourd&rsquo;hui&nbsp;?</p>
      </header>

      <motion.ul
        className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6"
        variants={grilleVariants}
        initial="cache"
        animate="visible"
      >
        {GROUPES_ACCUEIL.map((groupe) => (
          <CarteCategorie key={groupe.id} groupe={groupe} />
        ))}
      </motion.ul>
    </div>
  )
}
