/**
 * src/lib/repartitionNews.js
 * ----------------------------------------------------------------------------
 * Chaque colonne reçoit du serveur une liste déjà classée par importance.
 * Un même article peut figurer dans deux colonnes (ex. MIT Tech Review est à
 * la fois une source « Tech » et « IA ») : on le garde dans une seule, puis on
 * coupe chaque colonne à sa taille d'affichage.
 * ----------------------------------------------------------------------------
 */

export const LIMITES_AFFICHAGE = { ai: 5 }
export const LIMITE_PAR_DEFAUT = 3

// Ordre de priorité : un article partagé reste dans la colonne la plus
// spécialisée (l'IA est un sous-ensemble de la tech, etc.).
export const PRIORITE_COLONNES = ['ai', 'science', 'business', 'world', 'technology']

/**
 * @param {Record<string, Array<{url: string}>>} parColonne  listes classées
 * @returns {Record<string, Array>} mêmes colonnes, sans doublon, tronquées
 */
export function repartirArticles(parColonne, limites = LIMITES_AFFICHAGE) {
  const pris = new Set()
  const resultat = {}
  const colonnes = [
    ...PRIORITE_COLONNES.filter(c => c in parColonne),
    ...Object.keys(parColonne).filter(c => !PRIORITE_COLONNES.includes(c)),
  ]
  for (const col of colonnes) {
    const limite = limites[col] ?? LIMITE_PAR_DEFAUT
    const garde = []
    for (const a of parColonne[col] ?? []) {
      if (garde.length >= limite) break
      if (!a?.url || pris.has(a.url)) continue
      pris.add(a.url)
      garde.push(a)
    }
    resultat[col] = garde
  }
  return resultat
}
