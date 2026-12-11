/**
 * Tests du cœur financier (node --test, aucune dépendance).
 * Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculerSoldes, calculerARepartir, simulerAnnulationSure, reconstruireHistorique,
  arcsDecouverts, arretsRemplissageSigne,
} from '../src/lib/calculs.js'
import { parseMontant, formatEuros, formatEurosSigne, formatNombre } from '../src/lib/formatters.js'

// --- Petit monde de test --------------------------------------------------
function monde() {
  const envelopes = [
    { id: 'P', type: 'total', title: 'Patrimoine' },
    { id: 'A', type: 'normal', title: 'Courses' },
    { id: 'B', type: 'normal', title: 'Sorties' },
  ]
  const mouvements = []
  let t = 0
  const add = (envelope_id, type, amount) => {
    const m = {
      id: `m${++t}`, envelope_id, type, amount, is_undone: false,
      created_at: new Date(Date.UTC(2026, 0, 1) + t * 1000).toISOString(),
    }
    mouvements.push(m)
    return m
  }
  return { envelopes, mouvements, add }
}

/** Invariant clé : Patrimoine = « à répartir » + Σ enveloppes racines visibles. */
function verifierInvariant(envelopes, mouvements) {
  const s = calculerSoldes(envelopes, mouvements)
  const ar = calculerARepartir(envelopes, mouvements)
  const somme = envelopes
    .filter(e => e.type === 'normal' && !e.parent_id && !e.archived_at)
    .reduce((acc, e) => acc + s.get(e.id), 0)
  assert.ok(Math.abs(somme + ar - s.get('P')) < 1e-9,
    `invariant cassé : ${somme} + ${ar} ≠ ${s.get('P')}`)
}

test('soldes de base', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 50); add('A', 'spend', 20)
  const s = calculerSoldes(envelopes, mouvements)
  assert.equal(s.get('P'), 80)
  assert.equal(s.get('A'), 30)
  assert.equal(calculerARepartir(envelopes, mouvements), 50)
  verifierInvariant(envelopes, mouvements)
})

test('une enveloppe peut passer en négatif puis être renflouée', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 50); add('A', 'spend', 60)
  assert.equal(calculerSoldes(envelopes, mouvements).get('A'), -10)
  verifierInvariant(envelopes, mouvements)
  add('A', 'allocate', 10)
  assert.equal(calculerSoldes(envelopes, mouvements).get('A'), 0)
  verifierInvariant(envelopes, mouvements)
})

test('pas de résidu flottant ni de -0', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 1); add('A', 'allocate', 0.3); add('A', 'spend', 0.1); add('A', 'spend', 0.2)
  const a = calculerSoldes(envelopes, mouvements).get('A')
  assert.ok(Object.is(a, 0), `attendu 0 exact, reçu ${a}`)
})

test('les mouvements annulés sont ignorés', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 40)
  add('A', 'spend', 15).is_undone = true
  assert.equal(calculerSoldes(envelopes, mouvements).get('A'), 40)
})

test('parent = somme des sous-enveloppes, y compris négatives', () => {
  const { envelopes, mouvements, add } = monde()
  envelopes.push({ id: 'A1', type: 'normal', parent_id: 'A' }, { id: 'A2', type: 'normal', parent_id: 'A' })
  add('P', 'income', 100); add('A1', 'allocate', 20); add('A2', 'allocate', 30); add('A1', 'spend', 25)
  const s = calculerSoldes(envelopes, mouvements)
  assert.equal(s.get('A1'), -5)
  assert.equal(s.get('A'), 25)
  verifierInvariant(envelopes, mouvements)
})

test('archiver une enveloppe ne fait pas réapparaître ses dépenses', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 50); add('A', 'spend', 50)
  envelopes.find(e => e.id === 'A').archived_at = '2026-02-01'
  assert.equal(calculerSoldes(envelopes, mouvements).get('P'), 50)
  verifierInvariant(envelopes, mouvements)
})

test('sous-enveloppe archivée : le parent ne la compte plus comme enfant', () => {
  const { envelopes, mouvements, add } = monde()
  envelopes.push({ id: 'A1', type: 'normal', parent_id: 'A', archived_at: 'x' })
  add('P', 'income', 100); add('A1', 'allocate', 20); add('A1', 'unallocate', 20)
  add('A', 'allocate', 5)
  assert.equal(calculerSoldes(envelopes, mouvements).get('A'), 5)
  verifierInvariant(envelopes, mouvements)
})

test('annulation : refusée si « à répartir » deviendrait négatif', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 100)
  const r = simulerAnnulationSure('P', envelopes, mouvements)
  assert.equal(r.ok, false)
})

test('annulation : autorisée même si une enveloppe passe en négatif', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 50); add('A', 'spend', 50)
  // annuler l'allocation → A à -50, « à répartir » à 100 : permis
  mouvements.pop(); add('A', 'spend', 50)
  assert.equal(simulerAnnulationSure('A', envelopes, mouvements).ok, true)
})

test('historique : une enveloppe négative n’est pas écrasée à 0', () => {
  const { envelopes, mouvements, add } = monde()
  add('P', 'income', 100); add('A', 'allocate', 10); add('A', 'spend', 30)
  const pts = reconstruireHistorique('A', envelopes, mouvements)
  assert.equal(pts.at(-1).solde, -20)
})

test('parseMontant : point et virgule = décimale', () => {
  assert.equal(parseMontant('12,5'), 12.5)
  assert.equal(parseMontant('12.5'), 12.5)
  assert.equal(parseMontant('1.234,56'), 1234.56)
  assert.ok(Number.isNaN(parseMontant('abc')))
})

test('formatEuros : format belge, espace insécable', () => {
  assert.equal(formatEuros(1234.5), '1\u00A0234,50\u00A0€')
  assert.equal(formatEuros(-10), '-10,00\u00A0€')
  assert.equal(formatEuros(0), '0,00\u00A0€')
  assert.equal(formatEuros(1234567.891), '1\u00A0234\u00A0567,89\u00A0€')
  assert.equal(formatEuros(999.995), '1\u00A0000,00\u00A0€') // report d'arrondi
  assert.equal(formatEuros(-0.001), '0,00\u00A0€')          // pas de « -0,00 »
  assert.equal(formatEuros('abc'), '0,00\u00A0€')
})

test('formatEurosSigne : + devant les positifs et zéro', () => {
  assert.equal(formatEurosSigne(12), '+12,00\u00A0€')
  assert.equal(formatEurosSigne(0), '+0,00\u00A0€')
  assert.equal(formatEurosSigne(-1500), '-1\u00A0500,00\u00A0€')
})

test('formatNombre : décimales au choix', () => {
  assert.equal(formatNombre(2064.5), '2\u00A0064,50')
  assert.equal(formatNombre(2064.5, 0), '2\u00A0065')
  assert.equal(formatNombre(12, 0), '12')
  assert.equal(formatNombre(1000000, 0), '1\u00A0000\u00A0000')
})

test('parseMontant relit ce que formatNombre écrit', () => {
  assert.equal(parseMontant(formatNombre(1234567.89)), 1234567.89)
})

// --- Anneau des découverts (camembert) -------------------------------------
test('anneau : part de midi, longueur proportionnelle (50 € sur 900 € = 20°)', () => {
  assert.deepEqual(arcsDecouverts([{ nom: 'Sorties', valeur: -50 }], 900), [
    { nom: 'Sorties', solde: -50, debut: 0, fin: 20 },
  ])
})

test('anneau : les arcs se suivent dans le sens des aiguilles', () => {
  const arcs = arcsDecouverts([{ nom: 'A', valeur: -90 }, { nom: 'B', valeur: -45 }], 360)
  assert.deepEqual(arcs.map(a => [a.debut, a.fin]), [[0, 90], [90, 135]])
})

test('anneau : rien à dessiner sans découvert ou sans parts', () => {
  assert.deepEqual(arcsDecouverts([], 900), [])
  assert.deepEqual(arcsDecouverts([{ nom: 'X', valeur: 20 }], 900), [])
  assert.deepEqual(arcsDecouverts([{ nom: 'X', valeur: -20 }], 0), [])
})

test('anneau : jamais plus d\'un tour complet', () => {
  const arcs = arcsDecouverts([{ nom: 'A', valeur: -60 }, { nom: 'B', valeur: -60 }, { nom: 'C', valeur: -5 }], 100)
  assert.equal(arcs.length, 2)
  assert.equal(arcs[1].fin, 360)
})

// --- Remplissage vert/rouge selon le signe (graphique d'une enveloppe) ------
test('remplissage : tout positif → vert, transparence d\'origine', () => {
  const a = arretsRemplissageSigne([0, 10, 40])
  assert.ok(a.every(x => x.signe === 'positif'))
  assert.deepEqual(a.map(x => x.opacite), [0.18, 0.18, 0, 0])
})

test('remplissage : tout négatif → rouge', () => {
  assert.ok(arretsRemplissageSigne([0, -5, -20]).every(x => x.signe === 'negatif'))
})

test('remplissage : passe sous zéro → vert puis rouge, pile à zéro', () => {
  // max 10, min -30 : zéro au quart de la hauteur
  const a = arretsRemplissageSigne([10, 0, -30])
  const iZero = a.findIndex(x => x.signe === 'negatif')
  assert.equal(a[iZero].offset, 0.25)
  assert.equal(a[iZero - 1].offset, 0.25)
  assert.equal(a[iZero - 1].signe, 'positif')
  assert.ok(a.slice(0, iZero).every(x => x.signe === 'positif'))
  assert.ok(a.slice(iZero).every(x => x.signe === 'negatif'))
  for (let i = 1; i < a.length; i++) assert.ok(a[i].offset >= a[i - 1].offset)
})
