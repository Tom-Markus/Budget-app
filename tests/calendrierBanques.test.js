/**
 * Tests du calendrier BCE / Fed (src/lib/calendrierBanques.js).
 * Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DECISIONS, anneeAAjouter, anneeParDefaut, anneesConnues, banquesDuJour, dateLocale, joursAvant,
  prochaineDecision, restantesDansLAnnee,
} from '../src/lib/calendrierBanques.js'

const LE = (annee, mois, jour, heure = 10) => new Date(annee, mois - 1, jour, heure)

test('données : dates triées, sans doublon, au format AAAA-MM-JJ', () => {
  for (const [banque, dates] of Object.entries(DECISIONS)) {
    for (const d of dates) assert.match(d, /^\d{4}-\d{2}-\d{2}$/, `${banque} ${d}`)
    assert.deepEqual([...dates].sort(), dates, `${banque} : dates non triées`)
    assert.equal(new Set(dates).size, dates.length, `${banque} : doublon`)
  }
})

// Garde-fou contre les fautes de frappe lors de la mise à jour annuelle.
test('données : la BCE décide un jeudi, la Fed un mercredi', () => {
  for (const d of DECISIONS.bce) assert.equal(dateLocale(d).getDay(), 4, `BCE ${d} n’est pas un jeudi`)
  for (const d of DECISIONS.fed) assert.equal(dateLocale(d).getDay(), 3, `Fed ${d} n’est pas un mercredi`)
})

test('dateLocale : minuit heure locale (pas UTC)', () => {
  const d = dateLocale('2027-02-04')
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2027, 1, 4, 0])
})

test('prochaineDecision : le jour même compte encore', () => {
  assert.equal(prochaineDecision(DECISIONS.bce, LE(2026, 12, 17, 18)), '2026-12-17')
})

test('prochaineDecision : passe à l’année suivante', () => {
  assert.equal(prochaineDecision(DECISIONS.bce, LE(2026, 12, 18)), '2027-02-04')
  assert.equal(prochaineDecision(DECISIONS.fed, LE(2026, 12, 11)), '2027-01-27')
})

test('prochaineDecision : null quand tout est passé', () => {
  assert.equal(prochaineDecision(['2026-01-01'], LE(2026, 6, 1)), null)
})

test('joursAvant : 0 le jour même, 6 une semaine avant', () => {
  assert.equal(joursAvant('2026-12-17', LE(2026, 12, 17, 23)), 0)
  assert.equal(joursAvant('2026-12-17', LE(2026, 12, 11, 8)), 6)
})

test('joursAvant : insensible au changement d’heure', () => {
  // Passage à l'heure d'été en Belgique le 28 mars 2027.
  assert.equal(joursAvant('2027-04-01', LE(2027, 3, 25)), 7)
})

test('restantesDansLAnnee : ne mélange pas les années', () => {
  assert.equal(restantesDansLAnnee(DECISIONS.bce, '2026-12-17', LE(2026, 12, 11)), 1)
  assert.equal(restantesDansLAnnee(DECISIONS.bce, '2027-02-04', LE(2026, 12, 18)), 8)
  assert.equal(restantesDansLAnnee(DECISIONS.fed, '2027-01-27', LE(2026, 12, 11)), 7)
})

test('anneeAAjouter : année après la dernière connue, jamais dans le passé', () => {
  assert.equal(anneeAAjouter(DECISIONS.fed, LE(2027, 11, 20)), 2028)
  assert.equal(anneeAAjouter(['2027-11-17'], LE(2030, 3, 1)), 2030)
})

test('anneesConnues : 2026 et 2027', () => {
  assert.deepEqual(anneesConnues(), [2026, 2027])
})

test('banquesDuJour : BCE, Fed ou aucune', () => {
  assert.deepEqual(banquesDuJour('2027-02-04'), ['bce'])
  assert.deepEqual(banquesDuJour('2027-01-27'), ['fed'])
  assert.deepEqual(banquesDuJour('2027-01-28'), [])
})

test('anneeParDefaut : l’année qui a le plus de décisions à venir', () => {
  assert.equal(anneeParDefaut(LE(2026, 12, 11)), 2027)
  assert.equal(anneeParDefaut(LE(2026, 3, 1)), 2027) // 2026 : 10 à venir, 2027 : 15
  assert.equal(anneeParDefaut(LE(2028, 1, 1)), 2027) // tout est passé : la dernière connue
})
