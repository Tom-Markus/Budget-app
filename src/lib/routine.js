/**
 * src/lib/routine.js
 * ----------------------------------------------------------------------------
 * Logique pure de Routine (aucun appel réseau, testée dans tests/routine.test.js) :
 *   - dates locales « AAAA-MM-JJ » (jamais toISOString, qui passe en UTC et
 *     ferait changer de jour entre minuit et 1 h en Belgique) ;
 *   - types de journée (lundi … dimanche, vacances) ;
 *   - série de jours consécutifs d'une habitude, taux de réussite par jour ;
 *   - agenda du programme : plages horaires, blocs qui se chevauchent,
 *     bloc en cours ;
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

/**
 * « 1 novembre » → « 1er novembre » : Intl écrit le premier du mois sans
 * « er ». Ne touche ni 11, ni 21, ni 31.
 */
export function avecPremier(texte) {
  return texte.replace(/(^|\s)1(?=\s)/, '$11er')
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

/**
 * Les dates autour de `iso` : `avant` jours avant, le jour, `apres` jours après.
 * Programme du jour sur téléphone : joursAutour(jour) = hier, aujourd'hui, demain.
 */
export function joursAutour(iso, avant = 1, apres = 1) {
  return Array.from({ length: avant + 1 + apres }, (_, i) => ajouterJours(iso, i - avant))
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

// ----------------------------------------------------------------------------
// Semaine type : mode Papa / Maman (garde partagée)
// ----------------------------------------------------------------------------
// Deux semaines types, une par maison. Pas de colonne en base pour ça : la
// ligne « lundi » de routine_programme garde les blocs des DEUX modes, chaque
// bloc porte son mode (bloc.mode). Un bloc sans mode (créé avant l'ajout des
// modes) appartient à Papa. Le programme Vacances n'a pas de mode.

export const MODES_SEMAINE = [
  { id: 'papa', label: 'Papa' },
  { id: 'maman', label: 'Maman' },
]
export const MODE_PAR_DEFAUT = 'papa'

const modeDe = (bloc) => (bloc.mode === 'maman' ? 'maman' : MODE_PAR_DEFAUT)

/** Blocs d'un mode (« papa » / « maman ») dans la liste complète d'un jour. */
export function blocsDuMode(blocs, mode) {
  return (blocs ?? []).filter((b) => modeDe(b) === mode)
}

/**
 * Liste complète d'un jour où les blocs de `mode` sont remplacés par
 * `nouveaux` (marqués de ce mode). Les blocs de l'autre mode ne bougent pas.
 */
export function avecBlocsDuMode(blocs, mode, nouveaux) {
  return [
    ...(blocs ?? []).filter((b) => modeDe(b) !== mode),
    ...nouveaux.map((b) => ({ ...b, mode })),
  ]
}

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

/** Jour local (« AAAA-MM-JJ ») de création d'une habitude, ou null si inconnu. */
function jourDeCreation(habitude) {
  if (!habitude.created_at) return null
  const d = new Date(habitude.created_at)
  return Number.isNaN(d.getTime()) ? null : dateLocaleISO(d)
}

/**
 * Part des habitudes tenues chaque jour (graphique de la semaine).
 * Une habitude compte un jour donné si elle existait déjà ce jour-là (créée
 * ce jour ou avant) ou si elle a été cochée ce jour-là (rattrapage) : une
 * habitude ajoutée mercredi ne fait pas baisser le lundi.
 * Jour à venir, ou sans aucune habitude : taux null (pas de barre).
 *
 * @param {Array<{id: string, created_at?: string}>} habitudes
 * @param {Map<string, Set<string>>} coches  id → dates cochées
 * @param {string[]} jours  dates « AAAA-MM-JJ »
 * @param {string} aujourdhui
 * @param {string|null} [premierJour]  premier jour dont les coches sont chargées
 * @returns {Array<{jour: string, faits: number, total: number, taux: number|null, aVenir: boolean}>}
 */
export function tauxHabitudesParJour(habitudes, coches, jours, aujourdhui, premierJour = null) {
  const creation = habitudes.map((h) => ({ id: h.id, depuis: jourDeCreation(h) }))
  return jours.map((jour) => {
    if (jour > aujourdhui) return { jour, faits: 0, total: 0, taux: null, aVenir: true }
    // Avant l'historique chargé : coches inconnues, pas un 0 %.
    if (premierJour && jour < premierJour) return { jour, faits: 0, total: 0, taux: null, aVenir: false }
    let faits = 0
    let total = 0
    for (const { id, depuis } of creation) {
      const fait = coches.get(id)?.has(jour) ?? false
      if (fait) faits++
      if (fait || !depuis || depuis <= jour) total++
    }
    return { jour, faits, total, taux: total ? faits / total : null, aVenir: false }
  })
}

/**
 * Moyenne des taux journaliers (les jours sans taux sont ignorés), ou null.
 * C'est la moyenne « par jour » : celle que trace le graphique.
 */
export function moyenneTaux(donnees) {
  const taux = donnees.map((d) => d.taux).filter((t) => t !== null && t !== undefined)
  return taux.length ? taux.reduce((s, t) => s + t, 0) / taux.length : null
}

/**
 * Résumé d'une période pour le graphique : moyenne par jour, meilleur jour
 * (le plus récent en cas d'égalité), nombre de jours à 100 % et de jours suivis.
 */
export function resumePeriode(donnees) {
  const suivis = donnees.filter((d) => d.taux !== null && d.taux !== undefined)
  let meilleur = null
  for (const d of suivis) if (meilleur === null || d.taux >= meilleur.taux) meilleur = d
  return {
    moyenne: moyenneTaux(suivis),
    meilleur,
    joursParfaits: suivis.filter((d) => d.taux >= 1).length,
    joursSuivis: suivis.length,
  }
}

/** Nombre de mois entre deux mois « AAAA-MM » (b − a). */
export function ecartMois(a, b) {
  const [aa, am] = a.split('-').map(Number)
  const [ba, bm] = b.split('-').map(Number)
  return (ba * 12 + bm) - (aa * 12 + am)
}

// ----------------------------------------------------------------------------
// Mois (graphique des habitudes, calendrier)
// ----------------------------------------------------------------------------

/** « AAAA-MM-JJ » → « AAAA-MM ». */
export const moisDe = (iso) => iso.slice(0, 7)

/** Ajoute n mois (n peut être négatif) à un mois « AAAA-MM ». */
export function ajouterMois(mois, n) {
  const [a, m] = mois.split('-').map(Number)
  const total = a * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${p2((total % 12) + 1)}`
}

/** Toutes les dates « AAAA-MM-JJ » d'un mois « AAAA-MM ». */
export function joursDuMois(mois) {
  const [a, m] = mois.split('-').map(Number)
  const nb = new Date(a, m, 0).getDate()
  return Array.from({ length: nb }, (_, i) => `${mois}-${p2(i + 1)}`)
}

/**
 * Grille de calendrier d'un mois : les semaines (lundi → dimanche) qui le
 * couvrent, jours des mois voisins compris (4 à 6 semaines).
 */
export function grilleDuMois(mois) {
  const jours = joursDuMois(mois)
  const semaines = []
  let lundi = joursDeLaSemaine(jours[0])[0]
  const dernier = jours[jours.length - 1]
  while (lundi <= dernier) {
    semaines.push(joursDeLaSemaine(lundi))
    lundi = ajouterJours(lundi, 7)
  }
  return semaines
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

export const MINUTES_JOUR = 24 * 60
const DUREE_PAR_DEFAUT = 60

/** Minutes depuis minuit → « HH:MM ». */
export function heureDepuisMinutes(minutes) {
  const m = Math.max(0, Math.min(MINUTES_JOUR - 1, Math.round(minutes)))
  return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`
}

/**
 * Plage horaire de chaque bloc d'une journée, triée par heure de début.
 * Fin : l'heure de fin saisie ; sinon le début du bloc suivant ; sinon 1 h.
 * Une fin « avant » le début (23:00 → 07:00) passe minuit : coupée à minuit.
 * Les blocs sans heure de début sont ignorés.
 *
 * @param {Array<{id: string, heure?: string, fin?: string}>} blocs
 * @returns {Array<{bloc: object, debut: number, fin: number}>} en minutes
 */
export function plagesBlocs(blocs) {
  const dates = blocs
    .map((bloc) => ({ bloc, debut: minutesDepuisHeure(bloc.heure) }))
    .filter((x) => x.debut !== null)
    .sort((a, b) => a.debut - b.debut)
  return dates.map((x, i) => {
    let fin = minutesDepuisHeure(x.bloc.fin)
    if (fin === null) {
      const suivant = dates.slice(i + 1).find((y) => y.debut > x.debut)
      fin = suivant ? suivant.debut : x.debut + DUREE_PAR_DEFAUT
    } else if (fin <= x.debut) {
      fin = MINUTES_JOUR
    }
    return { bloc: x.bloc, debut: x.debut, fin: Math.min(fin, MINUTES_JOUR) }
  })
}

/**
 * Place côte à côte les blocs qui se chevauchent (comme un agenda) :
 * chaque plage reçoit sa colonne et le nombre de colonnes de son groupe.
 *
 * @param {Array<{debut: number, fin: number}>} plages  triées par début
 * @returns {Array<{debut, fin, colonne: number, colonnes: number}>}
 */
export function disposerPlages(plages) {
  const resultat = []
  let groupe = []
  let finGroupe = -1
  const fermer = () => {
    const colonnes = Math.max(...groupe.map((g) => g.colonne)) + 1
    for (const g of groupe) resultat.push({ ...g, colonnes })
    groupe = []
    finGroupe = -1
  }
  for (const p of plages) {
    if (groupe.length && p.debut >= finGroupe) fermer()
    const prises = new Set(groupe.filter((g) => g.fin > p.debut).map((g) => g.colonne))
    let colonne = 0
    while (prises.has(colonne)) colonne++
    groupe.push({ ...p, colonne })
    finGroupe = Math.max(finGroupe, p.fin)
  }
  if (groupe.length) fermer()
  return resultat
}

/** Id du bloc en cours à `maintenant` (minutes), ou null. */
export function blocEnCours(plages, maintenant) {
  let id = null
  for (const p of plages) if (p.debut <= maintenant && maintenant < p.fin) id = p.bloc.id
  return id
}

/** Heures affichées par l'agenda : la journée entière, de 0 h à 24 h. */
export const HEURES_JOURNEE = Object.freeze({ debut: 0, fin: 24 })

// ----------------------------------------------------------------------------
// Blocs : couleurs, identifiants, nettoyage
// ----------------------------------------------------------------------------

/** Couleurs proposées pour un bloc — uniquement des jetons du design system. */
// Les id restent ceux déjà enregistrés en base (« nuit », « graphite »…) ;
// seules les teintes (jetons --bloc-* de tokens.css) ont changé.
export const COULEURS_BLOC = [
  { id: 'or', label: 'Or', css: 'var(--bloc-or)' },
  { id: 'nuit', label: 'Bleu', css: 'var(--bloc-bleu)' },
  { id: 'vert', label: 'Vert', css: 'var(--bloc-vert)' },
  { id: 'bordeaux', label: 'Bordeaux', css: 'var(--bloc-bordeaux)' },
  { id: 'violet', label: 'Violet', css: 'var(--bloc-violet)' },
  { id: 'graphite', label: 'Gris', css: 'var(--bloc-gris)' },
]

export function couleurBloc(id) {
  return (COULEURS_BLOC.find((c) => c.id === id) ?? COULEURS_BLOC[0]).css
}

export const LIMITES = {
  titre: 60,
  emoji: 8,
  note: 400,
  label: 80,
  duree: 20,
  nomHabitude: 80,
  blocs: 40, // par jour ET par mode (Papa, Maman)
  itemsParBloc: 30,
}

/**
 * Liste collée (une habitude par ligne) → noms propres à créer.
 * Retire puces et cases (« - », « • », « 1. », « [ ] », « ☐ »…), les lignes
 * vides et les doublons (y compris ceux déjà présents dans `existants`,
 * sans tenir compte des majuscules).
 */
export function nomsDepuisListe(texte, existants = []) {
  const vus = new Set(existants.map((n) => n.trim().toLowerCase()))
  const noms = []
  for (const brut of String(texte ?? '').split(/\r?\n/)) {
    const nom = brut
      .replace(/^\s*(?:[-*•–—·▪●○◦]|\d+[.)]|\[[ xX]?\]|[☐☑✅✔])\s*/u, '')
      .trim()
      .slice(0, LIMITES.nomHabitude)
      .trim()
    const cle = nom.toLowerCase()
    if (!nom || vus.has(cle)) continue
    vus.add(cle)
    noms.push(nom)
  }
  return noms
}

// « 🚿 Douche froide » → { emoji: '🚿', texte: 'Douche froide' }
// (drapeaux = deux « indicateurs régionaux », ex. 🇳🇱)
const EMOJI_DEBUT = /^(\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u

/** Sépare l'emoji de tête d'un texte (habitude, bloc collé…). */
export function separerEmoji(texte) {
  const m = texte.match(EMOJI_DEBUT)
  return m && m[0].length < texte.length
    ? { emoji: m[1], texte: texte.slice(m[0].length) }
    : { emoji: '', texte }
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
  // Une ligne de semaine type contient les blocs des deux modes
  for (const b of brut.slice(0, LIMITES.blocs * MODES_SEMAINE.length)) {
    if (!b || typeof b !== 'object') continue
    const titre = texte(b.titre, LIMITES.titre)
    if (!titre) continue
    const items = Array.isArray(b.items) ? b.items : []
    blocs.push({
      id: typeof b.id === 'string' && b.id ? b.id : nouvelId(),
      titre,
      emoji: texte(b.emoji, LIMITES.emoji),
      heure: minutesDepuisHeure(b.heure) === null ? '' : b.heure,
      fin: minutesDepuisHeure(b.fin) === null ? '' : b.fin,
      note: texte(b.note, LIMITES.note),
      couleur: COULEURS_BLOC.some((c) => c.id === b.couleur) ? b.couleur : 'or',
      ...(MODES_SEMAINE.some((m) => m.id === b.mode) ? { mode: b.mode } : {}),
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
