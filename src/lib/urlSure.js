/**
 * Renvoie le lien s'il est un lien web classique (http/https), sinon '#'.
 * Protège les liens venant de l'extérieur (flux RSS, favoris enregistrés) :
 * un lien « javascript: » exécuterait du code dans l'app au clic.
 */
export function urlSure(brut) {
  try {
    const u = new URL(String(brut).trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#'
  } catch {
    return '#'
  }
}
