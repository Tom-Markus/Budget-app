/**
 * src/lib/rechargementApresMaj.js
 * ----------------------------------------------------------------------------
 * Recharge l'app quand une page ne peut plus être téléchargée après une mise
 * à jour.
 *
 * Le problème (écran blanc en changeant de sous-onglet) :
 *   1. l'app est ouverte (onglet du navigateur ou PWA en arrière-plan) ;
 *   2. un push sur `main` redéploie l'app sur Vercel : les fichiers des pages
 *      changent de nom (GraphesEtDettes-AbC123.js → GraphesEtDettes-XyZ789.js)
 *      et les anciens n'existent plus ;
 *   3. on ouvre un sous-onglet pas encore visité : l'app demande l'ANCIEN
 *      fichier, Vercel répond par index.html (règle de vercel.json), le
 *      navigateur refuse ce HTML comme script → la page ne se charge pas.
 *
 * Vite signale cet échec par l'événement `vite:preloadError`. On recharge
 * alors l'app une fois : on récupère la nouvelle version, et la page
 * demandée s'ouvre normalement (l'URL est déjà celle du sous-onglet).
 *
 * Anti-boucle : pas de deuxième rechargement automatique dans les
 * DELAI_ANTI_BOUCLE ms (hors ligne, serveur en panne…). L'erreur remonte
 * alors jusqu'à <ErreurPage>, qui propose de réessayer.
 * ----------------------------------------------------------------------------
 */

const CLE = 'tc:rechargement-apres-maj'
const DELAI_ANTI_BOUCLE = 10_000

let rechargementEnCours = false

/** true entre la décision de recharger et le rechargement effectif. */
export function estEnTrainDeRecharger() {
  return rechargementEnCours
}

/**
 * Décide s'il faut recharger. Exportée pour les tests.
 * @param {number|null} dernierRechargement  horodatage du dernier rechargement auto
 * @param {number} maintenant
 */
export function doitRecharger(dernierRechargement, maintenant) {
  if (dernierRechargement == null || !Number.isFinite(dernierRechargement)) return true
  const ecart = maintenant - dernierRechargement
  // ecart < 0 : horloge de l'appareil reculée → on n'en tient pas compte.
  return ecart < 0 || ecart > DELAI_ANTI_BOUCLE
}

/** Installe l'écouteur. À appeler une seule fois, au démarrage (main.jsx). */
export function installerRechargementApresMaj() {
  if (typeof window === 'undefined') return

  window.addEventListener('vite:preloadError', (event) => {
    if (rechargementEnCours) {
      event.preventDefault()
      return
    }

    const maintenant = Date.now()
    try {
      const brut = sessionStorage.getItem(CLE)
      const dernier = brut == null ? null : Number(brut)
      if (!doitRecharger(dernier, maintenant)) return // l'erreur va jusqu'à <ErreurPage>
      sessionStorage.setItem(CLE, String(maintenant))
    } catch {
      // Stockage indisponible : impossible de garantir l'anti-boucle,
      // on laisse <ErreurPage> proposer un rechargement manuel.
      return
    }

    rechargementEnCours = true
    // Empêche Vite de relancer l'erreur : la page va être rechargée.
    event.preventDefault()
    window.location.reload()
  })
}
