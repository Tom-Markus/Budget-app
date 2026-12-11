import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CATALOGUE_STATS, GROUPES_STATS, STATS_PAR_DEFAUT, CLE_CHOIX_STATS,
  normaliserChoix, lireChoixStats, ecrireChoixStats, calculerStatsCabinet,
} from '../src/lib/statsCabinet.js'
import { calculerSoldes, calculerARepartir } from '../src/lib/calculs.js'

// --- Données de test -----------------------------------------------------------
const env = [
  { id: 't1', parent_id: null, type: 'total', title: 'Patrimoine', archived_at: null },
  { id: 'n1', parent_id: null, type: 'normal', title: 'Courses', goal_amount: 200, archived_at: null },
  { id: 'n2', parent_id: null, type: 'normal', title: 'Sorties', goal_amount: null, archived_at: null },
  { id: 'n3', parent_id: null, type: 'normal', title: 'Vacances', goal_amount: 100, archived_at: null },
  { id: 'n9', parent_id: null, type: 'normal', title: 'Ancienne', archived_at: '2026-06-01T00:00:00Z' },
  { id: 'c1', parent_id: null, type: 'creance', title: 'Max', archived_at: null },
  { id: 'c2', parent_id: null, type: 'creance', title: 'Léa', archived_at: null },
  { id: 's1', parent_id: null, type: 'savings', title: 'Livret', archived_at: null },
]
// Heures en milieu de journée : pas d'ambiguïté de fuseau sur le jour/mois
const mv = [
  { id: 'm1', envelope_id: 't1', amount: 2000, type: 'income', is_undone: false, created_at: '2026-09-15T10:00:00Z' },
  { id: 'm2', envelope_id: 'n1', amount: 300, type: 'allocate', is_undone: false, created_at: '2026-09-16T10:00:00Z' },
  { id: 'm3', envelope_id: 'n2', amount: 200, type: 'allocate', is_undone: false, created_at: '2026-09-16T11:00:00Z' },
  { id: 'm4', envelope_id: 'n3', amount: 50, type: 'allocate', is_undone: false, created_at: '2026-09-16T12:00:00Z' },
  { id: 'm5', envelope_id: 'n1', amount: 40, type: 'spend', note: 'Delhaize', is_undone: false, created_at: '2026-11-10T10:00:00Z' },
  { id: 'm6', envelope_id: 'n2', amount: 90, type: 'spend', note: '  ', is_undone: false, created_at: '2026-12-05T10:00:00Z' },
  { id: 'm7', envelope_id: 'n1', amount: 25, type: 'spend', note: 'Colruyt', is_undone: false, created_at: '2026-12-06T10:00:00Z' },
  { id: 'm8', envelope_id: 'n1', amount: 999, type: 'spend', note: 'Annulé', is_undone: true, created_at: '2026-12-07T10:00:00Z' },
  { id: 'm9', envelope_id: 't1', amount: 500, type: 'income', is_undone: false, created_at: '2026-12-01T10:00:00Z' },
  { id: 'm10', envelope_id: 'c1', amount: 80, type: 'creance_add', is_undone: false, created_at: '2026-10-01T10:00:00Z' },
  { id: 'm11', envelope_id: 'c2', amount: 30, type: 'creance_add', is_undone: false, created_at: '2026-10-02T10:00:00Z' },
  { id: 'm12', envelope_id: 'c2', amount: 30, type: 'creance_repaid', is_undone: false, created_at: '2026-10-03T10:00:00Z' },
  { id: 'm13', envelope_id: 's1', amount: 400, type: 'savings_add', is_undone: false, created_at: '2026-10-04T10:00:00Z' },
]
const soldes = calculerSoldes(env, mv.filter((m) => !m.is_undone))
const soldeDe = (id) => soldes.get(id) ?? 0
const maintenant = new Date(2026, 11, 11, 12) // 11 décembre 2026, midi (local)

const stats = () => calculerStatsCabinet({
  envelopes: env, mouvements: mv, soldeDe,
  aRepartir: calculerARepartir(env, mv.filter((m) => !m.is_undone)), maintenant,
})

// --- Catalogue -----------------------------------------------------------------
test('catalogue : ids uniques, groupes connus, défaut = les 8 stats d’origine dans l’ordre', () => {
  const ids = CATALOGUE_STATS.map((s) => s.id)
  assert.equal(new Set(ids).size, ids.length)
  const groupes = new Set(GROUPES_STATS.map((g) => g.id))
  for (const s of CATALOGUE_STATS) {
    assert.ok(groupes.has(s.groupe), s.id)
    assert.ok(s.label && s.description, s.id)
  }
  assert.deepEqual(STATS_PAR_DEFAUT, [
    'patrimoine', 'tauxEpargne', 'totalRevenu', 'totalDepense',
    'nbMoisActifs', 'nbEnveloppes', 'nbMouvements', 'premierMouvement',
  ])
})

test('chaque stat du catalogue est calculée', () => {
  const s = stats()
  for (const { id } of CATALOGUE_STATS) assert.ok(id in s, id)
})

// --- Choix mémorisé ------------------------------------------------------------
test('normaliserChoix : ids inconnus et doublons retirés, ordre du catalogue', () => {
  assert.deepEqual(normaliserChoix(['joursSuivi', 'inconnu', 'patrimoine', 'patrimoine']), ['patrimoine', 'joursSuivi'])
  assert.deepEqual(normaliserChoix([]), [])
  assert.deepEqual(normaliserChoix(null), STATS_PAR_DEFAUT)
  assert.deepEqual(normaliserChoix('patrimoine'), STATS_PAR_DEFAUT)
})

function faux() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }
}

test('lire / écrire le choix (et repli si stockage absent ou abîmé)', () => {
  const st = faux()
  assert.deepEqual(lireChoixStats(st), STATS_PAR_DEFAUT)
  ecrireChoixStats(['epargne', 'patrimoine'], st)
  assert.equal(st.m.get(CLE_CHOIX_STATS), '["patrimoine","epargne"]')
  assert.deepEqual(lireChoixStats(st), ['patrimoine', 'epargne'])
  ecrireChoixStats([], st)
  assert.deepEqual(lireChoixStats(st), [], 'tout décoché reste tout décoché')
  st.setItem(CLE_CHOIX_STATS, '{pas du json')
  assert.deepEqual(lireChoixStats(st), STATS_PAR_DEFAUT)
  const casse = { getItem() { throw new Error('bloqué') }, setItem() { throw new Error('bloqué') } }
  assert.deepEqual(lireChoixStats(casse), STATS_PAR_DEFAUT)
  assert.doesNotThrow(() => ecrireChoixStats(['patrimoine'], casse))
  assert.deepEqual(lireChoixStats(undefined), STATS_PAR_DEFAUT)
})

// --- Calculs ---------------------------------------------------------------------
test('totaux, taux d’épargne et patrimoine (mouvements annulés ignorés)', () => {
  const s = stats()
  assert.equal(s.totalRevenu, 2500)
  assert.equal(s.totalDepense, 155)
  assert.equal(s.tauxEpargne, 94) // (2500 - 155) / 2500 = 93,8 %
  assert.equal(s.patrimoine, 2500 - 155)
  assert.equal(s.aRepartir, 2500 - 550)
  assert.equal(s.nbMouvements, 12)
})

test('mois en cours et mois précédent', () => {
  const s = stats()
  assert.equal(s.revenusMois, 500)
  assert.equal(s.depensesMois.montant, 115)
  assert.equal(s.depensesMois.precedent, 40)
  assert.equal(s.depensesMois.nomPrecedent, 'novembre')
})

test('mois précédent de janvier = décembre de l’année d’avant', () => {
  const s = calculerStatsCabinet({ envelopes: env, mouvements: mv, soldeDe, maintenant: new Date(2027, 0, 5, 12) })
  assert.equal(s.depensesMois.montant, 0)
  assert.equal(s.depensesMois.precedent, 115)
  assert.equal(s.depensesMois.nomPrecedent, 'décembre')
})

test('dépense moyenne sur les mois couverts (septembre → décembre = 4 mois)', () => {
  assert.equal(stats().depenseMoyenne, 38.75)
})

test('plus grosse dépense et enveloppe la plus utilisée', () => {
  const s = stats()
  assert.equal(s.plusGrosseDepense.montant, 90)
  assert.equal(s.plusGrosseDepense.libelle, 'Sorties', 'note vide → nom de l’enveloppe')
  assert.deepEqual(s.enveloppeTop, { titre: 'Sorties', montant: 90 })
})

test('épargne, créances ouvertes, objectifs', () => {
  const s = stats()
  assert.deepEqual(s.epargne, { total: 400, nb: 1 })
  assert.deepEqual(s.creances, { total: 80, nb: 1 }, 'Léa a remboursé')
  // Courses : 300 - 40 - 25 = 235 ≥ 200 ✓ ; Vacances : 50 < 100
  assert.deepEqual(s.objectifs, { atteints: 1, total: 2 })
})

test('activité : enveloppes actives, mois, dates, jours de suivi', () => {
  const s = stats()
  assert.equal(s.nbEnveloppes, 6, 'ni Patrimoine ni archivée')
  assert.equal(s.nbMoisActifs, 4)
  assert.equal(s.premierMouvement.toISOString(), '2026-09-15T10:00:00.000Z')
  assert.equal(s.dernierMouvement.toISOString(), '2026-12-06T10:00:00.000Z', 'mouvement annulé ignoré')
  // 15 sept → 11 déc : 87 jours d'écart, + le premier jour
  assert.equal(s.joursSuivi, 88)
})

test('cabinet vide : aucune erreur, valeurs neutres', () => {
  const s = calculerStatsCabinet({ envelopes: [], mouvements: [], soldeDe: () => 0, maintenant })
  assert.equal(s.patrimoine, null)
  assert.equal(s.tauxEpargne, null)
  assert.equal(s.aRepartir, null)
  assert.equal(s.depenseMoyenne, null)
  assert.equal(s.plusGrosseDepense, null)
  assert.equal(s.enveloppeTop, null)
  assert.equal(s.premierMouvement, null)
  assert.equal(s.joursSuivi, null)
  assert.deepEqual(s.objectifs, { atteints: 0, total: 0 })
  assert.equal(s.nbMouvements, 0)
})
