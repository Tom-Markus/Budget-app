/**
 * src/lib/calculs.js — version Bloc F-bis
 * ----------------------------------------------------------------------------
 * Soldes côté client + helpers d'historique.
 *
 * Nouveautés Bloc F-bis :
 *   - descendantsIds      : tous les ids descendants d'une enveloppe (récursif)
 *   - mouvementsDeLArbre  : mouvements d'une enveloppe + ses descendants
 *   - dernierMouvement / reconstruireHistorique utilisent désormais l'arbre
 *     complet → la flèche et le graphique d'une enveloppe PARENTE reflètent
 *     l'activité de ses sous-enveloppes.
 *   - preparerCourbe      : étend l'axe à la fenêtre de période + agrège
 *     par jour si demandé.
 * ----------------------------------------------------------------------------
 */
import { formatEuros } from './formatters.js'

/** Arrondit au centime et élimine le « -0 » (résidus de flottants). */
function auCentime(x) {
  const r = Math.round(x * 100) / 100
  return r === 0 ? 0 : r
}

function indexer(envelopes, mouvements) {
  const envParId = new Map()
  const enfantsDe = new Map()
  for (const env of envelopes) {
    envParId.set(env.id, env)
    // Une enveloppe archivée ne compte plus comme « enfant » de sa parente
    // (ses mouvements restent pris en compte dans le Patrimoine).
    if (env.parent_id && !env.archived_at) {
      if (!enfantsDe.has(env.parent_id)) enfantsDe.set(env.parent_id, [])
      enfantsDe.get(env.parent_id).push(env.id)
    }
  }
  const mouvPar = new Map()
  for (const m of mouvements) {
    if (m.is_undone) continue
    if (!mouvPar.has(m.envelope_id)) mouvPar.set(m.envelope_id, [])
    mouvPar.get(m.envelope_id).push(m)
  }
  return { envParId, enfantsDe, mouvPar }
}

/** @param {boolean} clipper true = solde min 0 (affichage), false = brut */
export function calculerSoldes(envelopes, mouvements, clipper = true) {
  const { envParId, enfantsDe, mouvPar } = indexer(envelopes, mouvements)
  const soldes = new Map()

  let totalSpendsNormales = 0
  for (const env of envelopes) {
    if (env.type !== 'normal') continue
    const mvs = mouvPar.get(env.id) || []
    for (const m of mvs) {
      if (m.type === 'spend') totalSpendsNormales += Number(m.amount)
    }
  }

  function pour(envId) {
    if (soldes.has(envId)) return soldes.get(envId)
    const env = envParId.get(envId)
    if (!env) return 0

    let s = 0
    const enfants = enfantsDe.get(envId) || []

    if (env.type === 'total') {
      const mvs = mouvPar.get(envId) || []
      for (const m of mvs) {
        if (m.type === 'income') s += Number(m.amount)
      }
      s -= totalSpendsNormales
    } else if (env.type === 'creance') {
      const mvs = mouvPar.get(envId) || []
      for (const m of mvs) {
        if (m.type === 'creance_add')         s += Number(m.amount)
        else if (m.type === 'creance_repaid') s -= Number(m.amount)
      }
    } else if (env.type === 'savings') {
      // Compte épargne : totalement indépendant (n'affecte ni le Patrimoine
      // ni « à répartir »). Solde = versements - retraits.
      const mvs = mouvPar.get(envId) || []
      for (const m of mvs) {
        if (m.type === 'savings_add')           s += Number(m.amount)
        else if (m.type === 'savings_withdraw') s -= Number(m.amount)
      }
    } else if (env.type === 'normal') {
      if (enfants.length > 0) {
        for (const id of enfants) s += pour(id)
      } else {
        const mvs = mouvPar.get(envId) || []
        for (const m of mvs) {
          if (m.type === 'allocate')         s += Number(m.amount)
          else if (m.type === 'spend')       s -= Number(m.amount)
          else if (m.type === 'unallocate')  s -= Number(m.amount)
        }
      }
    }

    // Les enveloppes normales peuvent être en négatif (découvert temporaire,
    // renfloué plus tard par une allocation). Le Patrimoine, lui, ne peut pas
    // l'être (bloqué à la dépense) : on ne le clippe pas pour ne jamais
    // masquer une incohérence. Créances et épargne restent clippées à 0.
    s = auCentime(s)
    if (clipper && s < 0 && env.type !== 'normal' && env.type !== 'total') s = 0
    soldes.set(envId, s)
    return s
  }

  for (const env of envelopes) pour(env.id)
  return soldes
}

/** @param {boolean} clipper true = min 0 (affichage), false = brut */
export function calculerARepartir(envelopes, mouvements, clipper = true) {
  const patrimoine = envelopes.find(e => e.type === 'total')
  if (!patrimoine) return 0
  let r = 0
  for (const m of mouvements) {
    if (m.is_undone) continue
    if (m.type === 'income' && m.envelope_id === patrimoine.id) r += Number(m.amount)
    else if (m.type === 'allocate')   r -= Number(m.amount)
    else if (m.type === 'unallocate') r += Number(m.amount)
  }
  r = auCentime(r)
  return clipper ? Math.max(0, r) : r
}

/**
 * Simule l'annulation du dernier mouvement annulable et vérifie qu'aucun
 * compteur ne passerait sous 0.
 * @returns { ok: true } | { ok: false, raison: string }
 */
export function simulerAnnulationSure(envId, envelopes, mouvements) {
  const env = envelopes.find(e => e.id === envId)
  if (!env) return { ok: false, raison: 'Enveloppe introuvable.' }

  const types =
    env.type === 'total'   ? ['income'] :
    env.type === 'creance' ? ['creance_add', 'creance_repaid'] :
    env.type === 'savings' ? ['savings_add', 'savings_withdraw'] :
                              ['allocate', 'spend', 'unallocate']

  const candidats = mouvements
    .filter(m => m.envelope_id === envId && !m.is_undone && types.includes(m.type))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  const dernier = candidats[0]
  if (!dernier) return { ok: false, raison: 'Rien à annuler.' }

  const idsAAnnuler = new Set([dernier.id])
  if (dernier.type === 'creance_repaid' && dernier.linked_movement_id) {
    idsAAnnuler.add(dernier.linked_movement_id)
  }
  if (dernier.type === 'income') {
    for (const m of mouvements) {
      if (m.linked_movement_id === dernier.id && !m.is_undone) idsAAnnuler.add(m.id)
    }
  }

  const mvHypo = mouvements.map(m =>
    idsAAnnuler.has(m.id) ? { ...m, is_undone: true } : m
  )
  const soldesBruts = calculerSoldes(envelopes, mvHypo, false)
  const arBrut = calculerARepartir(envelopes, mvHypo, false)

  if (arBrut < 0) {
    return { ok: false, raison: `Annulation impossible : « à répartir » tomberait à ${formatEuros(arBrut)}.` }
  }
  for (const e of envelopes) {
    if (e.type === 'normal') continue // découvert autorisé sur les enveloppes (pas sur le Patrimoine)
    const s = soldesBruts.get(e.id) ?? 0
    if (s < 0) {
      return { ok: false, raison: `Annulation impossible : « ${e.title} » tomberait à ${formatEuros(s)}.` }
    }
  }
  return { ok: true }
}

/**
 * Tous les ids descendants d'une enveloppe (récursif, tous niveaux).
 * Garde anti-cycle : si des données corrompues créent une boucle de
 * parent_id, on s'arrête au lieu de boucler à l'infini.
 */
export function descendantsIds(envId, envelopes, _vus = new Set()) {
  const out = []
  for (const child of envelopes.filter(e => e.parent_id === envId)) {
    if (_vus.has(child.id)) continue
    _vus.add(child.id)
    out.push(child.id)
    out.push(...descendantsIds(child.id, envelopes, _vus))
  }
  return out
}

/**
 * Mouvements non-annulés pertinents pour une enveloppe :
 *   - 'total'   : income sur Patrimoine + spend de toutes les normales
 *   - 'normal'  : ses mouvements + ceux de tous ses descendants
 *   - 'creance' : ses propres mouvements
 */
export function mouvementsDeLArbre(envId, envelopes, mouvements) {
  const env = envelopes.find(e => e.id === envId)
  if (!env) return []
  if (env.type === 'total') {
    const idsNormales = new Set(envelopes.filter(e => e.type === 'normal').map(e => e.id))
    return mouvements.filter(m =>
      !m.is_undone && (
        (m.envelope_id === envId && m.type === 'income') ||
        (m.type === 'spend' && idsNormales.has(m.envelope_id))
      )
    )
  }
  const ids = new Set([envId, ...descendantsIds(envId, envelopes)])
  return mouvements.filter(m => !m.is_undone && ids.has(m.envelope_id))
}

/** Dernier mouvement (le plus récent) de l'arbre d'une enveloppe. */
export function dernierMouvement(envId, envelopes, mouvements) {
  const mvs = mouvementsDeLArbre(envId, envelopes, mouvements)
  if (mvs.length === 0) return null
  return [...mvs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
}

/**
 * Évolution du solde au fil du temps (cumul des mouvements de l'arbre).
 * @returns Array<{ date: Date, solde: number }>
 */
export function reconstruireHistorique(envId, envelopes, mouvements) {
  const env = envelopes.find(e => e.id === envId)
  const peutEtreNegatif = env?.type === 'normal' || env?.type === 'total'
  const pertinents = [...mouvementsDeLArbre(envId, envelopes, mouvements)]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const points = []
  let solde = 0
  for (const m of pertinents) {
    if (['income', 'allocate', 'creance_add', 'savings_add'].includes(m.type)) solde += Number(m.amount)
    else solde -= Number(m.amount)
    if (solde < 0 && !peutEtreNegatif) solde = 0
    points.push({ date: new Date(m.created_at), solde })
  }
  return points
}

/**
 * Prépare les points d'une courbe pour l'affichage :
 *   - étend l'axe à toute la fenêtre [maintenant - jours ; maintenant]
 *     (un point de départ porté + un point final), pour que la courbe ne
 *     commence/finisse pas au premier/dernier mouvement
 *   - agrège par jour si demandé (un point/jour = dernier solde du jour)
 *
 * @param points          Array<{ date: Date|string, valeur: number }>
 * @param jours           taille de la fenêtre en jours, ou null pour "tout"
 * @param agregerParJour  true pour 3M / TOUT, false pour 7J / 30J
 * @returns Array<{ date: ISOstring, valeur: number }>
 */
export function preparerCourbe(points, jours, agregerParJour) {
  const norm = (points || [])
    .map(p => ({ t: new Date(p.date).getTime(), valeur: Number(p.valeur ?? p.solde ?? 0) }))
    .filter(p => Number.isFinite(p.t))
    .sort((a, b) => a.t - b.t)

  const now = Date.now()
  const cutoff = jours ? now - jours * 86400000 : null

  // Valeur du solde juste avant le début de la fenêtre
  let valeurAvant = 0
  let dansFenetre = norm
  if (cutoff !== null) {
    for (const p of norm) {
      if (p.t < cutoff) valeurAvant = p.valeur
    }
    dansFenetre = norm.filter(p => p.t >= cutoff)
  }

  // Série = point de départ + points dans la fenêtre + point final
  let serie = dansFenetre.map(p => ({ t: p.t, valeur: p.valeur }))

  const tDebut = cutoff !== null
    ? cutoff
    : (norm.length > 0 ? norm[0].t - 1000 : now - 1000)
  const valeurDebut = cutoff !== null ? valeurAvant : 0
  serie.unshift({ t: tDebut, valeur: valeurDebut })

  const derniereValeur = serie[serie.length - 1].valeur
  serie.push({ t: now, valeur: derniereValeur })

  // Agrégation par jour : on garde le dernier point de chaque jour.
  // Clé en date LOCALE (pas UTC) : un mouvement à 00h30 heure belge
  // appartient bien au jour courant, pas à la veille.
  if (agregerParJour) {
    const cleJourLocal = (t) => {
      const d = new Date(t)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    const parJour = new Map()
    for (const pt of serie) {
      parJour.set(cleJourLocal(pt.t), pt)
    }
    serie = Array.from(parJour.values()).sort((a, b) => a.t - b.t)
  }

  return serie.map(pt => ({ date: new Date(pt.t).toISOString(), valeur: pt.valeur }))
}
/**
 * Arcs de l'anneau rouge posé autour du camembert : un arc par enveloppe en
 * négatif. Le camembert ne peut pas dessiner une part négative ; sans cet
 * anneau, une enveloppe à découvert disparaîtrait sans laisser de trace.
 *
 * Angles en degrés, mesurés depuis MIDI dans le sens des aiguilles d'une
 * montre. Longueur proportionnelle, à la même échelle que les parts :
 * 50 € de découvert sur 900 € de parts = 50/900 × 360° = 20°.
 * Les arcs se suivent ; leur somme ne dépasse jamais un tour complet
 * (impossible tant que le Patrimoine reste ≥ 0, mais on ne déborde pas).
 *
 * @param decouverts  array of { nom, valeur } avec valeur < 0
 * @param totalParts  somme des parts positives du camembert
 * @returns array of { nom, solde, debut, fin }  ([] s'il n'y a rien à dessiner)
 */
export function arcsDecouverts(decouverts, totalParts) {
  if (!(totalParts > 0)) return []
  const arcs = []
  let angle = 0
  for (const d of decouverts) {
    if (!(d.valeur < 0) || angle >= 360) continue
    const fin = Math.min(360, angle + (-d.valeur / totalParts) * 360)
    arcs.push({ nom: d.nom, solde: d.valeur, debut: angle, fin })
    angle = fin
  }
  return arcs
}

/**
 * Arrêts du dégradé de REMPLISSAGE d'une courbe d'évolution : vert au-dessus
 * de zéro, rouge en dessous. La transparence reste celle d'origine (18 %
 * en haut → 0 % en bas).
 *
 * Le dégradé est calé sur la boîte qui entoure le remplissage. Recharts
 * remplit entre la courbe et zéro : la boîte va donc de max(valeurs, 0) à
 * min(valeurs, 0), et zéro tombe à la hauteur relative max / (max − min).
 * (La courbe « monotone » ne dépasse jamais ses points : la boîte est exacte.)
 *
 * @param valeurs  montants affichés par la courbe
 * @returns array of { offset: 0→1, signe: 'positif'|'negatif', opacite }
 */
export function arretsRemplissageSigne(valeurs) {
  const finies = (valeurs || []).map(Number).filter(Number.isFinite)
  const max = Math.max(0, ...finies)
  const min = Math.min(0, ...finies)
  // Hauteur de zéro dans la boîte (null : un seul signe présent)
  const zero = max > 0 && min < 0 ? max / (max - min) : null
  const signeUnique = max > 0 || min === 0 ? 'positif' : 'negatif'
  const signe = (o) => (zero === null ? signeUnique : o < zero ? 'positif' : 'negatif')
  // Transparence d'origine : 18 % jusqu'à 5 %, puis jusqu'à 0 % à 95 %
  const opacite = (o) => Math.round(0.18 * Math.min(1, Math.max(0, (0.95 - o) / 0.9)) * 1e4) / 1e4

  const arrets = [0, 0.05, 0.95, 1].map((o) => ({ offset: o, signe: signe(o), opacite: opacite(o) }))
  if (zero !== null) {
    arrets.push({ offset: zero, signe: 'positif', opacite: opacite(zero) })
    arrets.push({ offset: zero, signe: 'negatif', opacite: opacite(zero) })
  }
  // Tri stable par position : à zéro, le positif reste avant le négatif.
  return arrets
    .map((a, i) => ({ a, i }))
    .sort((x, y) => x.a.offset - y.a.offset || (x.a.signe === y.a.signe ? x.i - y.i : x.a.signe === 'positif' ? -1 : 1))
    .map(({ a }) => a)
}
