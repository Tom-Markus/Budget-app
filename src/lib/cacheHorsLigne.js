/**
 * src/lib/cacheHorsLigne.js
 * ----------------------------------------------------------------------------
 * Copie locale (localStorage) des dernières données du budget, pour pouvoir
 * les CONSULTER sans connexion (mode lecture seule).
 *
 * Règles de sûreté :
 *   - une copie par utilisateur (clé contenant son id) : jamais les données
 *     d'un autre compte ;
 *   - la copie n'est écrite qu'avec des données venant du serveur ;
 *   - toute erreur (quota plein, JSON corrompu, navigation privée) est
 *     silencieuse : au pire, pas de copie, jamais de plantage ;
 *   - la copie est effacée à la déconnexion.
 * ----------------------------------------------------------------------------
 */

const PREFIXE = 'budget-cache-v1:'

export function sauverCache(uid, envelopes, mouvements) {
  if (!uid) return
  try {
    localStorage.setItem(PREFIXE + uid, JSON.stringify({
      savedAt: new Date().toISOString(),
      envelopes,
      mouvements,
    }))
  } catch {
    // Quota dépassé ou stockage indisponible : on retire l'ancienne copie
    // plutôt que de laisser traîner une version de plus en plus ancienne.
    try { localStorage.removeItem(PREFIXE + uid) } catch { /* ignore */ }
  }
}

/** @returns {{ savedAt: string, envelopes: any[], mouvements: any[] } | null} */
export function lireCache(uid) {
  if (!uid) return null
  try {
    const brut = localStorage.getItem(PREFIXE + uid)
    if (!brut) return null
    const data = JSON.parse(brut)
    if (!data || !Array.isArray(data.envelopes) || !Array.isArray(data.mouvements)) return null
    if (!data.envelopes.some(e => e?.type === 'total')) return null // copie incohérente
    return data
  } catch {
    return null
  }
}

/** Efface toutes les copies locales (à la déconnexion). */
export function viderCaches() {
  try {
    const cles = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith(PREFIXE)) cles.push(k)
    }
    cles.forEach(k => localStorage.removeItem(k))
  } catch { /* ignore */ }
}
