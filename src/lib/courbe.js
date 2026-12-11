/**
 * src/lib/courbe.js
 * ----------------------------------------------------------------------------
 * Calculs purs des courbes d'évolution (solde d'une enveloppe, Patrimoine,
 * portefeuille). Utilisés par <CourbeEvolution>, testés dans
 * tests/courbe.test.js.
 *
 *   - axeVertical       : bornes et graduations « rondes » de l'axe vertical,
 *                         avec de l'air en haut et en bas, zéro toujours inclus
 *   - graduationsTemps  : dates régulièrement espacées pour l'axe horizontal
 *   - sensTroncons      : la courbe monte, descend ou reste plate entre 2 points
 *   - sansPlat          : un tronçon plat garde le sens qui le précède
 *   - arretsFondu       : couleurs du trait selon ce sens, avec fondus
 * ----------------------------------------------------------------------------
 */

const MARGE = 0.06 // part de l'amplitude laissée en plus au-dessus et en dessous

/** Pas « rond » (1, 2 ou 5 × 10ⁿ) juste au-dessus de `brut`. */
function pasRond(brut) {
  const puissance = 10 ** Math.floor(Math.log10(brut))
  for (const m of [1, 2, 5, 10]) {
    if (m * puissance >= brut - 1e-12) return m * puissance
  }
  return 10 * puissance
}

/** Supprime les résidus de flottants (0.30000000000000004 → 0.3) et le -0. */
function propre(x) {
  const r = Number(x.toPrecision(12))
  return r === 0 ? 0 : r
}

/**
 * Bornes et graduations de l'axe vertical.
 *  - Zéro est toujours dans l'axe : on voit si on est au-dessus ou en dessous.
 *  - Un peu d'air au-dessus du maximum et sous le minimum (si négatif) : la
 *    courbe ne touche jamais le bord. Un axe tout positif commence à 0 pile.
 *  - Graduations rondes (…, 1, 2, 5, 10, 20, 50…), dont 0.
 *
 * @param valeurs  nombres affichés par la courbe
 * @returns { domaine: [min, max], graduations: number[], decimales: number }
 */
export function axeVertical(valeurs) {
  const finies = (valeurs || []).map(Number).filter(Number.isFinite)
  const min = Math.min(0, ...finies)
  const max = Math.max(0, ...finies)
  const amplitude = max - min
  if (amplitude === 0) {
    // Courbe plate à zéro (pas encore d'historique) : axe 0 → 10 par défaut.
    return { domaine: [0, 10], graduations: [0, 5, 10], decimales: 0 }
  }
  const basCible = min < 0 ? min - amplitude * MARGE : 0
  const hautCible = max > 0 ? max + amplitude * MARGE : 0
  const pas = pasRond((hautCible - basCible) / 4)
  const bas = propre(Math.floor(basCible / pas) * pas)
  const haut = propre(Math.ceil(hautCible / pas) * pas)
  const graduations = []
  for (let v = bas; v <= haut + pas / 2; v += pas) graduations.push(propre(v))
  const decimales = Math.max(0, -Math.floor(Math.log10(pas) + 1e-9))
  return { domaine: [bas, haut], graduations, decimales }
}

/**
 * `nb` dates régulièrement espacées entre le début et la fin (incluses),
 * en millisecondes. Sur un vrai axe du temps, 12 jours prennent 4 fois plus
 * de place que 3 jours.
 */
export function graduationsTemps(debut, fin, nb = 4) {
  if (!(fin > debut)) return [debut]
  const out = []
  for (let i = 0; i < nb; i++) out.push(Math.round(debut + ((fin - debut) * i) / (nb - 1)))
  return out
}

/**
 * Sens de chaque tronçon entre deux points consécutifs.
 * @returns array de 'hausse' | 'baisse' | 'stable' (longueur n - 1)
 */
export function sensTroncons(valeurs) {
  const out = []
  for (let i = 1; i < valeurs.length; i++) {
    const d = valeurs[i] - valeurs[i - 1]
    out.push(d > 1e-9 ? 'hausse' : d < -1e-9 ? 'baisse' : 'stable')
  }
  return out
}

/**
 * Arrêts du dégradé HORIZONTAL du trait : la couleur suit le sens de la
 * courbe (monte, descend, plat) et passe de l'une à l'autre en fondu, centré
 * sur le point où le sens change (un sommet, un creux…).
 *
 * Les tronçons voisins de même sens sont fusionnés ; les tronçons de largeur
 * nulle (deux mouvements au même instant) sont ignorés. Le fondu ne mange
 * jamais plus de 45 % d'un tronçon : chaque couleur reste visible.
 *
 * @param xs      positions horizontales des points (px, croissantes)
 * @param sens    sens des tronçons (sensTroncons), longueur xs.length - 1
 * @param fondu   largeur maximale d'un fondu (px)
 * @returns array of { offset: 0→1, sens }  ([] si rien à dessiner)
 */
export function arretsFondu(xs, sens, fondu) {
  const debut = xs[0]
  const fin = xs[xs.length - 1]
  if (!(fin > debut)) return []
  const blocs = []
  for (let i = 0; i < sens.length; i++) {
    const x0 = xs[i]
    const x1 = xs[i + 1]
    if (!(x1 > x0)) continue
    const dernier = blocs[blocs.length - 1]
    if (dernier && dernier.sens === sens[i]) dernier.x1 = x1
    else blocs.push({ x0, x1, sens: sens[i] })
  }
  if (blocs.length === 0) return []
  const part = (x) => (x - debut) / (fin - debut)
  const arrets = [{ offset: 0, sens: blocs[0].sens }]
  for (let k = 1; k < blocs.length; k++) {
    const avant = blocs[k - 1]
    const apres = blocs[k]
    const demi = Math.min(fondu / 2, 0.45 * (avant.x1 - avant.x0), 0.45 * (apres.x1 - apres.x0))
    arrets.push({ offset: part(apres.x0 - demi), sens: avant.sens })
    arrets.push({ offset: part(apres.x0 + demi), sens: apres.sens })
  }
  arrets.push({ offset: 1, sens: blocs[blocs.length - 1].sens })
  return arrets
}

/**
 * Remplace les tronçons plats par le sens qui les précède (ou, au tout début,
 * par le premier sens qui suit) : le trait n'a que deux couleurs, celle de la
 * hausse et celle de la baisse. Une courbe entièrement plate compte comme
 * une hausse.
 */
export function sansPlat(sens) {
  const premier = sens.find((s) => s !== 'stable') ?? 'hausse'
  let courant = premier
  return sens.map((s) => {
    if (s !== 'stable') courant = s
    return courant
  })
}
