/**
 * src/lib/formatters.js
 * ----------------------------------------------------------------------------
 * Format belge de TOUS les montants en euros de l'app :
 *   1 234,56 €  (espace milliers, virgule décimale, espace avant €)
 * Toujours passer par formatEuros / formatEurosSigne / formatNombre plutôt
 * que toLocaleString : un seul format partout.
 *
 * Tolère aussi virgule ET point en entrée utilisateur (parseMontant).
 *
 * Dates : 12 mai / 12 mai 2025 selon l'année (formatDateHistorique).
 * ----------------------------------------------------------------------------
 */

// \u00A0 = espace insécable : jamais de retour à la ligne au milieu d'un montant.
const ESPACE = '\u00A0'

/**
 * formatNombre(1234.5)     → "1 234,50"
 * formatNombre(1234.5, 0)  → "1 235"
 * Séparateur des milliers = espace insécable (\u00A0) : bien visible avec la
 * police des chiffres (Outfit dessine l'espace fine \u202F presque à zéro,
 * « 2064,50 » au lieu de « 2 064,50 »), et un montant n'est jamais coupé
 * en fin de ligne.
 */
export function formatNombre(value, decimales = 2) {
  const n = Number(value)
  if (!Number.isFinite(n)) return formatNombre(0, decimales)
  const facteur = 10 ** decimales
  const unites = Math.round(Math.abs(n) * facteur)
  // Pas de « -0,00 » : un montant arrondi à zéro n'a pas de signe.
  const negatif = n < 0 && unites > 0
  const entier = String(Math.floor(unites / facteur)).replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE)
  const decimal = decimales > 0 ? ',' + String(unites % facteur).padStart(decimales, '0') : ''
  return `${negatif ? '-' : ''}${entier}${decimal}`
}

/**
 * formatEuros(1234.56)  → "1 234,56 €"
 * formatEuros(0)        → "0,00 €"
 */
export function formatEuros(value) {
  return `${formatNombre(value)}${ESPACE}€`
}

/**
 * formatEurosSigne(12)   → "+12,00 €"
 * formatEurosSigne(-12)  → "-12,00 €"
 * Pour les libellés sous les flèches directionnelles.
 */
export function formatEurosSigne(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return formatEuros(0)
  if (n >= 0) return `+${formatEuros(n)}`
  return formatEuros(n)
}

/**
 * Parse un montant tapé par l'utilisateur. Accepte virgule ET point.
 *   parseMontant("1.234,56") → 1234.56
 *   parseMontant("12.5")     → 12.5
 *   parseMontant("12,5")     → 12.5
 *   parseMontant("abc")      → NaN
 */
export function parseMontant(raw) {
  if (raw === null || raw === undefined) return NaN
  // On retire les espaces (y compris fines/insécables) et on normalise.
  const cleaned = String(raw)
    .replace(/\s/g, '')
    .replace(/\u00A0|\u202F/g, '')
  // Si la chaîne contient à la fois , et . on suppose . = milliers, , = décimale.
  // Sinon on remplace , par . pour parseFloat.
  let normalized
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.')
  } else {
    normalized = cleaned.replace(',', '.')
  }
  const n = parseFloat(normalized)
  return Number.isFinite(n) ? n : NaN
}

/**
 * Date courte : "12 mai" si année courante, sinon "12 mai 2025"
 */
export function formatDateHistorique(date, refDate = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  const memeAnnee = d.getFullYear() === refDate.getFullYear()
  return new Intl.DateTimeFormat('fr-BE', {
    day: 'numeric',
    month: 'long',
    ...(memeAnnee ? {} : { year: 'numeric' }),
  }).format(d)
}