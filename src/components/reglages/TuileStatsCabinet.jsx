/**
 * TuileStatsCabinet.jsx
 * ----------------------------------------------------------------------------
 * Tuile « Stats du cabinet » des Réglages. Le bouton en haut à droite ouvre
 * une fenêtre où l'on coche les stats à afficher (catalogue et calculs :
 * src/lib/statsCabinet.js ; choix mémorisé sur l'appareil).
 * Grille de 2 colonnes : si le nombre de stats est impair, la dernière prend
 * toute la largeur (aucun trou).
 * ----------------------------------------------------------------------------
 */
import { useCallback, useMemo, useState } from 'react'
import {
  Wallet, PiggyBank, Coins, Landmark, HandCoins, Target, ArrowDownCircle, ArrowUpCircle,
  CalendarPlus, CalendarMinus, Receipt, Gauge, Trophy, Activity, Layers, TrendingUp, Calendar,
  CalendarClock, Hourglass, SlidersHorizontal,
} from 'lucide-react'
import { useApp } from '../../hooks/useApp'
import { useAujourdhui } from '../../hooks/useAujourdhui'
import { formatEuros, formatNombre } from '../../lib/formatters'
import {
  calculerStatsCabinet, lireChoixStats, ecrireChoixStats, normaliserChoix,
} from '../../lib/statsCabinet'
import ChoixStatsModal from './ChoixStatsModal'

const dateLongue = (d) => d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })
const dateCourte = (d) => d.toLocaleDateString('fr-BE', { day: 'numeric', month: 'short', year: 'numeric' })
const pluriel = (n, un, plusieurs) => (n <= 1 ? un : plusieurs)

/** Niveau du taux d'épargne → couleur (jetons --jauge-*) et texte. */
function niveauEpargne(taux) {
  if (taux === null) return { couleur: 'var(--encre-tertiaire)', texte: 'Taux d’épargne' }
  if (taux >= 20) return { couleur: 'var(--jauge-bon)', texte: 'Bonne épargne ✓' }
  if (taux >= 10) return { couleur: 'var(--jauge-moyen)', texte: 'Épargne modérée' }
  if (taux > 0) return { couleur: 'var(--jauge-faible)', texte: 'Épargne faible' }
  return { couleur: 'var(--jauge-faible)', texte: 'Déficit !' }
}

/**
 * Rendu de chaque stat : icône, valeur, taille du chiffre, libellé, ligne
 * secondaire éventuelle. `apercu` = version texte courte (fenêtre de choix).
 */
const RENDU = {
  patrimoine: (s) => ({ Icone: Wallet, valeur: s.patrimoine !== null ? formatEuros(s.patrimoine) : '—', taille: 'moyen', label: 'Patrimoine net' }),
  tauxEpargne: (s) => {
    const n = niveauEpargne(s.tauxEpargne)
    return {
      Icone: PiggyBank,
      valeur: s.tauxEpargne !== null ? `${s.tauxEpargne} %` : '—',
      taille: 'moyen',
      label: n.texte,
      couleurLabel: n.couleur,
      barre: s.tauxEpargne !== null ? { pct: Math.min(s.tauxEpargne, 100), couleur: n.couleur } : null,
    }
  },
  aRepartir: (s) => ({ Icone: Coins, valeur: s.aRepartir !== null ? formatEuros(s.aRepartir) : '—', taille: 'moyen', label: 'À répartir' }),
  epargne: (s) => ({
    Icone: Landmark, valeur: formatEuros(s.epargne.total), taille: 'moyen', label: 'Épargne',
    sous: s.epargne.nb === 0 ? 'Aucun compte épargne' : `${s.epargne.nb} ${pluriel(s.epargne.nb, 'compte', 'comptes')}`,
  }),
  creances: (s) => ({
    Icone: HandCoins, valeur: formatEuros(s.creances.total), taille: 'moyen', label: 'On te doit',
    sous: s.creances.nb === 0 ? 'Aucune créance ouverte' : `${s.creances.nb} ${pluriel(s.creances.nb, 'créance ouverte', 'créances ouvertes')}`,
  }),
  objectifs: (s) => ({
    Icone: Target,
    valeur: s.objectifs.total > 0 ? `${s.objectifs.atteints} / ${s.objectifs.total}` : '—',
    taille: 'grand',
    label: s.objectifs.total > 0 ? pluriel(s.objectifs.atteints, 'Objectif atteint', 'Objectifs atteints') : 'Aucun objectif défini',
  }),
  totalRevenu: (s) => ({ Icone: ArrowDownCircle, couleurIcone: 'var(--jauge-bon)', valeur: formatEuros(s.totalRevenu), taille: 'moyen', label: 'Total rentré' }),
  totalDepense: (s) => ({ Icone: ArrowUpCircle, couleurIcone: 'var(--rouge)', valeur: formatEuros(s.totalDepense), taille: 'moyen', label: 'Total dépensé' }),
  revenusMois: (s) => ({ Icone: CalendarPlus, couleurIcone: 'var(--jauge-bon)', valeur: formatEuros(s.revenusMois), taille: 'moyen', label: 'Rentré ce mois-ci' }),
  depensesMois: (s) => {
    // Montant du mois passé plutôt qu'un % : en début de mois, comparer un
    // mois entamé à un mois complet donnerait « −100 % », trompeur.
    const { montant, precedent, nomPrecedent } = s.depensesMois
    const sous = precedent > 0 ? `${formatEuros(precedent)} en ${nomPrecedent}` : `Rien dépensé en ${nomPrecedent}`
    return { Icone: CalendarMinus, couleurIcone: 'var(--rouge)', valeur: formatEuros(montant), taille: 'moyen', label: 'Dépensé ce mois-ci', sous }
  },
  depenseMoyenne: (s) => ({ Icone: Gauge, valeur: s.depenseMoyenne !== null ? formatEuros(s.depenseMoyenne) : '—', taille: 'moyen', label: 'Dépense moyenne / mois' }),
  plusGrosseDepense: (s) => ({
    Icone: Receipt,
    valeur: s.plusGrosseDepense ? formatEuros(s.plusGrosseDepense.montant) : '—',
    taille: 'moyen',
    label: 'Plus grosse dépense',
    sous: s.plusGrosseDepense
      ? [s.plusGrosseDepense.libelle, dateCourte(s.plusGrosseDepense.date)].filter(Boolean).join(' · ')
      : null,
  }),
  enveloppeTop: (s) => ({
    Icone: Trophy,
    valeur: s.enveloppeTop ? s.enveloppeTop.titre : '—',
    taille: 'texte',
    label: 'Enveloppe la plus utilisée',
    sous: s.enveloppeTop ? `${formatEuros(s.enveloppeTop.montant)} dépensés` : null,
  }),
  nbMoisActifs: (s) => ({ Icone: Activity, valeur: formatNombre(s.nbMoisActifs, 0), taille: 'grand', label: 'Mois d’activité' }),
  nbEnveloppes: (s) => ({ Icone: Layers, valeur: formatNombre(s.nbEnveloppes, 0), taille: 'grand', label: pluriel(s.nbEnveloppes, 'Enveloppe', 'Enveloppes') }),
  nbMouvements: (s) => ({ Icone: TrendingUp, valeur: formatNombre(s.nbMouvements, 0), taille: 'grand', label: pluriel(s.nbMouvements, 'Mouvement', 'Mouvements') }),
  premierMouvement: (s) => ({ Icone: Calendar, valeur: s.premierMouvement ? dateLongue(s.premierMouvement) : '—', taille: 'texte', label: 'Premier mouvement' }),
  dernierMouvement: (s) => ({ Icone: CalendarClock, valeur: s.dernierMouvement ? dateLongue(s.dernierMouvement) : '—', taille: 'texte', label: 'Dernier mouvement' }),
  joursSuivi: (s) => ({ Icone: Hourglass, valeur: s.joursSuivi !== null ? formatNombre(s.joursSuivi, 0) : '—', taille: 'grand', label: s.joursSuivi === 1 ? 'Jour de suivi' : 'Jours de suivi' }),
}

const TAILLES = {
  grand: 'text-[2rem] leading-none tabular-nums',
  moyen: 'leading-tight tabular-nums whitespace-nowrap',
  texte: 'text-[1rem] leading-snug break-words',
}

/**
 * Montants : 1,4rem au plus, réduits juste assez pour tenir sur une ligne
 * dans la carte (≈ 0,46 em par caractère mesuré dans la police des montants ;
 * marge prise à 0,48). Unité cqi = % de la largeur de la carte.
 */
const tailleMontant = (texte) =>
  `min(1.4rem, ${(100 / (0.48 * Math.max(texte.length, 1))).toFixed(2)}cqi)`

function Widget({ rendu, large }) {
  const { Icone, couleurIcone, valeur, taille, label, couleurLabel, sous, barre } = rendu
  return (
    <div
      className={`flex flex-col gap-2 p-4 rounded-lg border border-solid min-w-0 ${large ? 'col-span-2' : ''}`}
      style={{ background: 'var(--fond-micro)', borderColor: 'var(--border-fin)', containerType: 'inline-size' }}
    >
      <Icone
        size={15} strokeWidth={1.75} aria-hidden="true"
        className={couleurIcone ? '' : 'text-or/70'}
        style={couleurIcone ? { color: couleurIcone } : undefined}
      />
      <span
        className={`font-serif font-semibold ${TAILLES[taille]}`}
        style={{ color: 'var(--encre)', ...(taille === 'moyen' ? { fontSize: tailleMontant(valeur) } : {}) }}
      >
        {valeur}
      </span>
      {barre && (
        <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border-fin)' }}>
          <div
            className="h-full rounded-full transition-[width] duration-700"
            style={{ width: `${barre.pct}%`, background: barre.couleur }}
          />
        </div>
      )}
      <span className="font-sans text-[12px]" style={{ color: couleurLabel ?? 'var(--encre-tertiaire)' }}>
        {label}
      </span>
      {sous && (
        <span className="font-sans text-[12px] leading-snug -mt-1 break-words" style={{ color: 'var(--encre-tertiaire)' }}>
          {sous}
        </span>
      )}
    </div>
  )
}

export default function TuileStatsCabinet() {
  const { envelopes, mouvements, soldeDe, aRepartir } = useApp()
  const aujourdhui = useAujourdhui() // recalcule « ce mois-ci » après minuit
  const [choix, setChoix] = useState(() => lireChoixStats())
  const [fenetreOuverte, setFenetreOuverte] = useState(false)

  const stats = useMemo(
    () => calculerStatsCabinet({ envelopes, mouvements, soldeDe, aRepartir, maintenant: new Date(`${aujourdhui}T12:00:00`) }),
    [envelopes, mouvements, soldeDe, aRepartir, aujourdhui],
  )
  const rendus = useMemo(
    () => Object.fromEntries(Object.entries(RENDU).map(([id, f]) => [id, f(stats)])),
    [stats],
  )

  const changerChoix = useCallback((ids) => {
    const propre = normaliserChoix(ids)
    setChoix(propre)
    ecrireChoixStats(propre)
  }, [])
  const fermer = useCallback(() => setFenetreOuverte(false), [])

  return (
    <section className="surface-velin p-6 md:p-8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="t-label">Historique</p>
          <h2 className="t-h2 mt-2">Stats du cabinet</h2>
        </div>
        <button
          type="button"
          onClick={() => setFenetreOuverte(true)}
          aria-haspopup="dialog"
          aria-label="Choisir les stats affichées"
          title="Choisir les stats affichées"
          className="
            grid place-items-center w-11 h-11 -mt-1.5 -mr-2.5 rounded-full shrink-0
            text-encre-secondaire hover:text-encre hover:bg-velin-fonce
            focus-visible:outline-2 focus-visible:outline-or focus-visible:outline-offset-2
          "
        >
          <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {choix.length === 0 ? (
        <p className="t-body-secondaire mt-5">
          Aucune stat affichée. Choisis-en avec le bouton en haut à droite.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3">
          {choix.map((id, i) => (
            <Widget
              key={id}
              rendu={rendus[id]}
              large={choix.length % 2 === 1 && i === choix.length - 1}
            />
          ))}
        </div>
      )}

      <ChoixStatsModal
        ouvert={fenetreOuverte}
        onFermer={fermer}
        choix={choix}
        onChange={changerChoix}
        rendus={rendus}
      />
    </section>
  )
}
