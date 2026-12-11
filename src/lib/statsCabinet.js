/**
 * statsCabinet.js
 * ----------------------------------------------------------------------------
 * Tuile « Stats du cabinet » (Réglages) : catalogue des widgets possibles,
 * calcul de leurs valeurs, et mémoire du choix de l'utilisateur.
 *
 * Le choix (quels widgets sont affichés) est gardé dans le localStorage de
 * l'appareil : rien n'est écrit dans Supabase.
 * L'ordre d'affichage suit toujours celui du catalogue.
 * ----------------------------------------------------------------------------
 */

/** Groupes du catalogue, dans l'ordre d'affichage de la fenêtre de choix. */
export const GROUPES_STATS = [
  { id: 'ensemble', label: 'Vue d’ensemble' },
  { id: 'flux', label: 'Entrées et sorties' },
  { id: 'activite', label: 'Activité' },
]

/**
 * Catalogue complet. `defaut` = affiché tant que l'utilisateur n'a rien choisi
 * (ce sont les 8 stats d'origine, dans le même ordre).
 */
export const CATALOGUE_STATS = [
  { id: 'patrimoine',        groupe: 'ensemble', label: 'Patrimoine net',           description: 'Le solde de ton Patrimoine', defaut: true },
  { id: 'tauxEpargne',       groupe: 'ensemble', label: 'Taux d’épargne',           description: 'Part de tes revenus que tu n’as pas dépensée', defaut: true },
  { id: 'aRepartir',         groupe: 'ensemble', label: 'À répartir',               description: 'Argent pas encore placé dans une enveloppe' },
  { id: 'epargne',           groupe: 'ensemble', label: 'Épargne',                  description: 'Total de tes comptes épargne' },
  { id: 'creances',          groupe: 'ensemble', label: 'On te doit',               description: 'Total des créances pas encore remboursées' },
  { id: 'objectifs',         groupe: 'ensemble', label: 'Objectifs atteints',       description: 'Enveloppes qui ont atteint leur objectif' },
  { id: 'totalRevenu',       groupe: 'flux',     label: 'Total rentré',             description: 'Tous tes revenus depuis le début', defaut: true },
  { id: 'totalDepense',      groupe: 'flux',     label: 'Total dépensé',            description: 'Toutes tes dépenses depuis le début', defaut: true },
  { id: 'revenusMois',       groupe: 'flux',     label: 'Rentré ce mois-ci',        description: 'Revenus du mois en cours' },
  { id: 'depensesMois',      groupe: 'flux',     label: 'Dépensé ce mois-ci',       description: 'Dépenses du mois en cours, et celles du mois passé' },
  { id: 'depenseMoyenne',    groupe: 'flux',     label: 'Dépense moyenne / mois',   description: 'Depuis ton premier mouvement' },
  { id: 'plusGrosseDepense', groupe: 'flux',     label: 'Plus grosse dépense',      description: 'Ta dépense la plus élevée' },
  { id: 'enveloppeTop',      groupe: 'flux',     label: 'Enveloppe la plus utilisée', description: 'Celle où tu as le plus dépensé' },
  { id: 'nbMoisActifs',      groupe: 'activite', label: 'Mois d’activité',          description: 'Mois où tu as noté au moins un mouvement', defaut: true },
  { id: 'nbEnveloppes',      groupe: 'activite', label: 'Enveloppes',               description: 'Enveloppes actives (hors Patrimoine)', defaut: true },
  { id: 'nbMouvements',      groupe: 'activite', label: 'Mouvements',               description: 'Mouvements enregistrés (hors annulés)', defaut: true },
  { id: 'premierMouvement',  groupe: 'activite', label: 'Premier mouvement',        description: 'Le début de ton cabinet', defaut: true },
  { id: 'dernierMouvement',  groupe: 'activite', label: 'Dernier mouvement',        description: 'Ta dernière saisie' },
  { id: 'joursSuivi',        groupe: 'activite', label: 'Jours de suivi',           description: 'Depuis ton premier mouvement' },
]

const IDS = new Set(CATALOGUE_STATS.map((s) => s.id))
export const STATS_PAR_DEFAUT = CATALOGUE_STATS.filter((s) => s.defaut).map((s) => s.id)

/** Garde les ids connus, sans doublon, dans l'ordre du catalogue. */
export function normaliserChoix(ids) {
  if (!Array.isArray(ids)) return [...STATS_PAR_DEFAUT]
  const voulus = new Set(ids.filter((id) => IDS.has(id)))
  return CATALOGUE_STATS.filter((s) => voulus.has(s.id)).map((s) => s.id)
}

export const CLE_CHOIX_STATS = 'tc:stats-cabinet'

/** Lit le choix mémorisé (défaut si absent ou illisible). */
export function lireChoixStats(stockage = globalThis.localStorage) {
  try {
    const brut = stockage?.getItem(CLE_CHOIX_STATS)
    if (brut == null) return [...STATS_PAR_DEFAUT]
    return normaliserChoix(JSON.parse(brut))
  } catch {
    return [...STATS_PAR_DEFAUT]
  }
}

export function ecrireChoixStats(ids, stockage = globalThis.localStorage) {
  try { stockage?.setItem(CLE_CHOIX_STATS, JSON.stringify(normaliserChoix(ids))) } catch { /* stockage indisponible */ }
}

// --- Calculs ----------------------------------------------------------------

const montant = (m) => Number(m.amount ?? 0)
const arrondi = (v) => Math.round(v * 100) / 100
/** Clé « AAAA-MM » en heure locale. */
const cleMois = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

/**
 * Calcule toutes les stats du catalogue.
 * @param {object} p
 * @param {Array}  p.envelopes
 * @param {Array}  p.mouvements
 * @param {(id: string) => number} p.soldeDe  solde affiché d'une enveloppe
 * @param {number} [p.aRepartir]
 * @param {Date}   [p.maintenant]
 */
export function calculerStatsCabinet({ envelopes, mouvements, soldeDe, aRepartir = null, maintenant = new Date() }) {
  const actifs = mouvements.filter((m) => !m.is_undone)
  const envActives = envelopes.filter((e) => !e.archived_at)
  const envParId = new Map(envelopes.map((e) => [e.id, e]))
  const patrimoine = envelopes.find((e) => e.type === 'total')

  // Dates
  let premier = null
  let dernier = null
  for (const m of actifs) {
    const d = new Date(m.created_at)
    if (!premier || d < premier) premier = d
    if (!dernier || d > dernier) dernier = d
  }

  const revenus = actifs.filter((m) => m.type === 'income')
  const depenses = actifs.filter((m) => m.type === 'spend')
  const totalRevenu = arrondi(revenus.reduce((s, m) => s + montant(m), 0))
  const totalDepense = arrondi(depenses.reduce((s, m) => s + montant(m), 0))

  const tauxEpargne = totalRevenu > 0
    ? Math.max(0, Math.round(((totalRevenu - totalDepense) / totalRevenu) * 100))
    : null

  // Mois en cours et mois précédent (heure locale)
  const moisCourant = cleMois(maintenant)
  const moisPrecedentDate = new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1)
  const moisPrecedent = cleMois(moisPrecedentDate)
  const somme = (liste, mois) => arrondi(liste
    .filter((m) => cleMois(new Date(m.created_at)) === mois)
    .reduce((s, m) => s + montant(m), 0))

  // Dépense moyenne : sur les mois calendaires couverts (premier → maintenant)
  const nbMoisCouverts = premier
    ? (maintenant.getFullYear() - premier.getFullYear()) * 12 + (maintenant.getMonth() - premier.getMonth()) + 1
    : 0
  const depenseMoyenne = nbMoisCouverts > 0 ? arrondi(totalDepense / nbMoisCouverts) : null

  // Plus grosse dépense
  const grosse = depenses.reduce((max, m) => (!max || montant(m) > montant(max) ? m : max), null)

  // Enveloppe où l'on a le plus dépensé
  const parEnveloppe = new Map()
  for (const m of depenses) parEnveloppe.set(m.envelope_id, (parEnveloppe.get(m.envelope_id) ?? 0) + montant(m))
  let top = null
  for (const [id, total] of parEnveloppe) {
    if (!top || total > top.montant) top = { id, montant: total }
  }

  // Épargne, créances, objectifs (enveloppes actives)
  const epargnes = envActives.filter((e) => e.type === 'savings')
  const creances = envActives.filter((e) => e.type === 'creance')
  const avecObjectif = envActives.filter((e) => e.type === 'normal' && Number(e.goal_amount) > 0)
  const creancesOuvertes = creances.filter((e) => soldeDe(e.id) > 0)

  const jour = 86_400_000
  const minuitLocal = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

  return {
    patrimoine: patrimoine ? soldeDe(patrimoine.id) : null,
    tauxEpargne,
    aRepartir,
    epargne: { total: arrondi(epargnes.reduce((s, e) => s + soldeDe(e.id), 0)), nb: epargnes.length },
    creances: { total: arrondi(creancesOuvertes.reduce((s, e) => s + soldeDe(e.id), 0)), nb: creancesOuvertes.length },
    objectifs: {
      atteints: avecObjectif.filter((e) => soldeDe(e.id) >= Number(e.goal_amount)).length,
      total: avecObjectif.length,
    },
    totalRevenu,
    totalDepense,
    revenusMois: somme(revenus, moisCourant),
    depensesMois: {
      montant: somme(depenses, moisCourant),
      precedent: somme(depenses, moisPrecedent),
      nomPrecedent: moisPrecedentDate.toLocaleDateString('fr-BE', { month: 'long' }),
    },
    depenseMoyenne,
    plusGrosseDepense: grosse
      ? {
          montant: montant(grosse),
          libelle: grosse.note?.trim() || envParId.get(grosse.envelope_id)?.title || null,
          date: new Date(grosse.created_at),
        }
      : null,
    enveloppeTop: top
      ? { titre: envParId.get(top.id)?.title ?? 'Enveloppe supprimée', montant: arrondi(top.montant) }
      : null,
    nbMoisActifs: new Set(actifs.map((m) => m.created_at.slice(0, 7))).size,
    nbEnveloppes: envActives.filter((e) => e.type !== 'total').length,
    nbMouvements: actifs.length,
    premierMouvement: premier,
    dernierMouvement: dernier,
    joursSuivi: premier ? Math.round((minuitLocal(maintenant) - minuitLocal(premier)) / jour) + 1 : null,
  }
}
