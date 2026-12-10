/**
 * src/lib/routine.js
 * ----------------------------------------------------------------------------
 * Logique pure de Routine (aucun appel réseau, testée dans tests/routine.test.js) :
 *   - dates locales « AAAA-MM-JJ » (jamais toISOString, qui passe en UTC et
 *     ferait changer de jour entre minuit et 1 h en Belgique) ;
 *   - types de journée (lundi … dimanche, vacances) ;
 *   - série de jours consécutifs d'une habitude ;
 *   - bloc du programme « en cours » / « à venir » selon l'heure ;
 *   - nettoyage des données venues de la base (jamais de confiance aveugle).
 * ----------------------------------------------------------------------------
 */

// ----------------------------------------------------------------------------
// Dates
// ----------------------------------------------------------------------------

const p2 = (n) => String(n).padStart(2, '0')

/** Date JS → « AAAA-MM-JJ » en heure locale. */
export function dateLocaleISO(date = new Date()) {
  return `${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`
}

/** « AAAA-MM-JJ » → Date à midi local (midi : à l'abri des changements d'heure). */
export function dateDepuisISO(iso) {
  const [a, m, j] = iso.split('-').map(Number)
  return new Date(a, m - 1, j, 12)
}

/** Ajoute n jours (n peut être négatif) à une date « AAAA-MM-JJ ». */
export function ajouterJours(iso, n) {
  const d = dateDepuisISO(iso)
  d.setDate(d.getDate() + n)
  return dateLocaleISO(d)
}

/** Les 7 dates (lundi → dimanche) de la semaine qui contient `iso`. */
export function joursDeLaSemaine(iso) {
  const decalage = (dateDepuisISO(iso).getDay() + 6) % 7 // lundi = 0
  const lundi = ajouterJours(iso, -decalage)
  return Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i))
}

// ----------------------------------------------------------------------------
// Types de journée
// ----------------------------------------------------------------------------

export const TYPES_JOUR = [
  { id: 'lundi', label: 'Lundi', court: 'Lun' },
  { id: 'mardi', label: 'Mardi', court: 'Mar' },
  { id: 'mercredi', label: 'Mercredi', court: 'Mer' },
  { id: 'jeudi', label: 'Jeudi', court: 'Jeu' },
  { id: 'vendredi', label: 'Vendredi', court: 'Ven' },
  { id: 'samedi', label: 'Samedi', court: 'Sam' },
  { id: 'dimanche', label: 'Dimanche', court: 'Dim' },
  { id: 'vacances', label: 'Vacances', court: 'Vacances' },
]

const ORDRE_GETDAY = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** Type de journée (« lundi »…) d'une date « AAAA-MM-JJ ». */
export function typeJourDe(iso) {
  return ORDRE_GETDAY[dateDepuisISO(iso).getDay()]
}

// ----------------------------------------------------------------------------
// Habitudes : série en cours
// ----------------------------------------------------------------------------

/**
 * Nombre de jours consécutifs cochés jusqu'à aujourd'hui.
 * Si aujourd'hui n'est pas (encore) coché, la série compte jusqu'à hier :
 * elle n'est pas « cassée » tant que la journée n'est pas finie.
 *
 * @param {Set<string>} jours  dates « AAAA-MM-JJ » cochées
 * @param {string} aujourdhui  « AAAA-MM-JJ »
 */
export function serieEnCours(jours, aujourdhui) {
  let curseur = jours.has(aujourdhui) ? aujourdhui : ajouterJours(aujourdhui, -1)
  let n = 0
  while (jours.has(curseur) && n < 3660) {
    n++
    curseur = ajouterJours(curseur, -1)
  }
  return n
}

// ----------------------------------------------------------------------------
// Programme : heures et bloc en cours
// ----------------------------------------------------------------------------

/** « HH:MM » → minutes depuis minuit, ou null si invalide / vide. */
export function minutesDepuisHeure(heure) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(heure ?? '')
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

/**
 * Repère, dans une liste ORDONNÉE de blocs, celui en cours et le suivant.
 * Seuls les blocs avec une heure comptent. Une heure plus petite que la
 * précédente est lue comme « après minuit » (dodo à 00:30 après 23:45).
 *
 * @param {Array<{id: string, heure?: string}>} blocs
 * @param {number} maintenant minutes depuis minuit (ex. 14 h 05 → 845)
 * @returns {{ enCoursId: string|null, aVenirId: string|null }}
 */
export function etatBlocs(blocs, maintenant) {
  const dates = []
  let precedent = -1
  for (const b of blocs) {
    let m = minutesDepuisHeure(b.heure)
    if (m === null) continue
    while (m < precedent) m += 24 * 60
    precedent = m
    dates.push({ id: b.id, m })
  }
  if (dates.length === 0) return { enCoursId: null, aVenirId: null }

  // Avant le premier bloc du jour, « maintenant » peut être la fin de nuit
  // d'un programme qui déborde après minuit : on teste aussi maintenant + 24 h.
  const candidats = [maintenant, maintenant + 24 * 60]
  for (const t of candidats) {
    let enCours = null
    let aVenir = null
    for (const d of dates) {
      if (d.m <= t) enCours = d
      else { aVenir = d; break }
    }
    if (enCours && (t === maintenant || aVenir)) {
      return { enCoursId: enCours.id, aVenirId: aVenir?.id ?? null }
    }
  }
  return { enCoursId: null, aVenirId: dates[0].id }
}

// ----------------------------------------------------------------------------
// Blocs : couleurs, identifiants, nettoyage
// ----------------------------------------------------------------------------

/** Couleurs proposées pour un bloc — uniquement des jetons du design system. */
export const COULEURS_BLOC = [
  { id: 'or', label: 'Or', css: 'var(--or)' },
  { id: 'nuit', label: 'Bleu', css: 'var(--nuit-clair)' },
  { id: 'vert', label: 'Vert', css: 'var(--vert)' },
  { id: 'bordeaux', label: 'Bordeaux', css: 'var(--bordeaux-clair)' },
  { id: 'violet', label: 'Violet', css: 'var(--violet)' },
  { id: 'graphite', label: 'Gris', css: 'var(--graphite)' },
]

export function couleurBloc(id) {
  return (COULEURS_BLOC.find((c) => c.id === id) ?? COULEURS_BLOC[0]).css
}

export const LIMITES = {
  titre: 60,
  emoji: 8,
  note: 200,
  label: 80,
  duree: 20,
  nomHabitude: 80,
  blocs: 40,
  itemsParBloc: 30,
}

export function nouvelId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const texte = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/**
 * Nettoie une liste de blocs lue en base : types vérifiés, longueurs bornées,
 * éléments malformés écartés. Ne lève jamais d'erreur.
 */
export function normaliserBlocs(brut) {
  if (!Array.isArray(brut)) return []
  const blocs = []
  for (const b of brut.slice(0, LIMITES.blocs)) {
    if (!b || typeof b !== 'object') continue
    const titre = texte(b.titre, LIMITES.titre)
    if (!titre) continue
    const items = Array.isArray(b.items) ? b.items : []
    blocs.push({
      id: typeof b.id === 'string' && b.id ? b.id : nouvelId(),
      titre,
      emoji: texte(b.emoji, LIMITES.emoji),
      heure: minutesDepuisHeure(b.heure) === null ? '' : b.heure,
      note: texte(b.note, LIMITES.note),
      couleur: COULEURS_BLOC.some((c) => c.id === b.couleur) ? b.couleur : 'or',
      items: items
        .slice(0, LIMITES.itemsParBloc)
        .filter((it) => it && typeof it === 'object' && texte(it.label, LIMITES.label))
        .map((it) => ({
          id: typeof it.id === 'string' && it.id ? it.id : nouvelId(),
          label: texte(it.label, LIMITES.label),
          duree: texte(it.duree, LIMITES.duree),
        })),
    })
  }
  return blocs
}

/** Erreur Supabase « la table n'existe pas » (migration 011 pas encore appliquée). */
export function estTableManquante(error) {
  if (!error) return false
  return error.code === '42P01' || error.code === 'PGRST205'
    || /does not exist|could not find the table/i.test(error.message ?? '')
}
