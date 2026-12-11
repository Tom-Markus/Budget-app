/**
 * src/components/ErreurPage.jsx
 * ----------------------------------------------------------------------------
 * Filet de sécurité autour de la page affichée (Layout.jsx).
 *
 * Sans lui, une erreur dans une page (fichier introuvable après une mise à
 * jour, connexion coupée pendant le téléchargement, bug d'affichage…) fait
 * tomber TOUTE l'app : écran blanc, plus de barre de navigation.
 * Avec lui, seule la zone de contenu affiche un message, la navigation reste
 * utilisable.
 *
 * Remise à zéro : Layout recrée ce composant à chaque changement d'URL
 * (key={location.pathname} sur son parent). Changer d'onglet suffit donc à
 * retenter l'affichage.
 *
 * Si un rechargement automatique est déjà lancé (lib/rechargementApresMaj.js),
 * on affiche le repli de chargement plutôt qu'un message d'erreur fugace.
 * ----------------------------------------------------------------------------
 */
import { Component } from 'react'
import { estEnTrainDeRecharger } from '../lib/rechargementApresMaj'

/** Erreur de téléchargement d'un fichier de page (réseau, mise à jour…). */
function estErreurDeChargement(erreur) {
  const message = String(erreur?.message ?? erreur ?? '')
  return /dynamically imported module|Importing a module script failed|module script|Unable to preload|Failed to fetch|lazy/i
    .test(message)
}

export default class ErreurPage extends Component {
  state = { erreur: null }

  static getDerivedStateFromError(erreur) {
    return { erreur }
  }

  componentDidCatch(erreur, info) {
    if (estEnTrainDeRecharger()) return
    console.error('Page impossible à afficher :', erreur, info?.componentStack)
  }

  render() {
    const { erreur } = this.state
    if (!erreur) return this.props.children
    if (estEnTrainDeRecharger()) return this.props.repli ?? null

    const chargement = estErreurDeChargement(erreur)

    return (
      <div role="alert" className="surface-velin p-6 md:p-8 max-w-xl mx-auto text-center">
        <h2 className="t-titre-enveloppe">
          {chargement ? 'Cette page n’a pas pu se charger' : 'Cette page a rencontré un problème'}
        </h2>
        <p className="t-body-secondaire mt-3">
          {chargement
            ? 'L’app vient peut-être d’être mise à jour, ou la connexion a coupé. Recharger récupère la dernière version.'
            : 'Tes données ne sont pas touchées. Recharger l’app règle généralement le souci.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="
            mt-6 inline-flex items-center justify-center min-h-[44px] px-5 rounded-md
            bg-bordeaux text-velin-clair font-medium hover:bg-bordeaux-clair
            transition-colors duration-300 ease-noble
          "
        >
          Recharger l’app
        </button>
      </div>
    )
  }
}
