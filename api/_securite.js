// Garde-fous communs aux fonctions /api (le préfixe « _ » empêche Vercel
// d'exposer ce fichier comme une route).
//
// 1. Seules les lectures (GET / HEAD) sont acceptées.
// 2. Tout paramètre d'URL non prévu est refusé : sinon « ?x=1 », « ?x=2 »…
//    contourneraient le cache Vercel et chaque appel atteindrait la source
//    (épuisement des quotas Alpha Vantage / CoinGecko / Yahoo, coût Vercel).
//
// @returns true si la requête est refusée (la réponse est alors déjà envoyée)
export function refuserRequete(req, res, parametresAutorises = []) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    res.status(405).json({ error: 'Méthode non autorisée' })
    return true
  }
  const inconnus = Object.keys(req.query || {}).filter(k => !parametresAutorises.includes(k))
  if (inconnus.length > 0) {
    res.status(400).json({ error: 'Paramètre non autorisé' })
    return true
  }
  return false
}

/** Garde uniquement les liens web classiques (bloque javascript:, data:…). */
export function urlSure(brut) {
  try {
    const u = new URL(String(brut).trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}
