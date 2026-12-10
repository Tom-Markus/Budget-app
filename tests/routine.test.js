/**
 * Tests de la logique Routine (node --test, aucune dépendance).
 * Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ajouterJours, joursDeLaSemaine, typeJourDe, serieEnCours,
  minutesDepuisHeure, etatBlocs, normaliserBlocs, estTableManquante, dateLocaleISO,
} from '../src/lib/routine.js'

test('dates : ajout de jours, changement de mois, d’année et années bissextiles', () => {
  assert.equal(ajouterJours('2026-12-31', 1), '2027-01-01')
  assert.equal(ajouterJours('2028-03-01', -1), '2028-02-29')
  assert.equal(ajouterJours('2026-03-01', -1), '2026-02-28')
  // Passage à l'heure d'été (29 mars 2026) et d'hiver (25 octobre 2026)
  assert.equal(ajouterJours('2026-03-28', 2), '2026-03-30')
  assert.equal(ajouterJours('2026-10-24', 2), '2026-10-26')
})

test('dateLocaleISO : heure locale, pas UTC', () => {
  assert.equal(dateLocaleISO(new Date(2026, 0, 5, 0, 30)), '2026-01-05')
  assert.equal(dateLocaleISO(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
})

test('semaine : du lundi au dimanche', () => {
  // Jeudi 10 décembre 2026
  assert.deepEqual(joursDeLaSemaine('2026-12-10'), [
    '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
    '2026-12-11', '2026-12-12', '2026-12-13',
  ])
  // Un dimanche appartient à la semaine qui a commencé le lundi précédent
  assert.equal(joursDeLaSemaine('2026-12-13')[0], '2026-12-07')
  assert.equal(joursDeLaSemaine('2026-12-07')[0], '2026-12-07')
})

test('type de journée', () => {
  assert.equal(typeJourDe('2026-12-10'), 'jeudi')
  assert.equal(typeJourDe('2026-12-13'), 'dimanche')
  assert.equal(typeJourDe('2026-12-14'), 'lundi')
})

test('série : aujourd’hui coché, pas coché, trou', () => {
  const j = new Set(['2026-12-08', '2026-12-09', '2026-12-10'])
  assert.equal(serieEnCours(j, '2026-12-10'), 3)
  // Aujourd'hui pas encore coché : la série d'hier tient toujours
  assert.equal(serieEnCours(j, '2026-12-11'), 3)
  // Deux jours sans : série cassée
  assert.equal(serieEnCours(j, '2026-12-12'), 0)
  assert.equal(serieEnCours(new Set(), '2026-12-10'), 0)
  assert.equal(serieEnCours(new Set(['2026-12-31', '2027-01-01']), '2027-01-01'), 2)
})

test('heures : lecture et rejets', () => {
  assert.equal(minutesDepuisHeure('06:45'), 405)
  assert.equal(minutesDepuisHeure('0:30'), 30)
  assert.equal(minutesDepuisHeure('24:00'), null)
  assert.equal(minutesDepuisHeure('12:60'), null)
  assert.equal(minutesDepuisHeure(''), null)
  assert.equal(minutesDepuisHeure(undefined), null)
})

test('bloc en cours / à venir, y compris après minuit', () => {
  const blocs = [
    { id: 'matin', heure: '06:45' },
    { id: 'ecole', heure: '08:30' },
    { id: 'soiree' }, // sans heure : ignoré
    { id: 'evening', heure: '22:00' },
    { id: 'dodo', heure: '00:30' }, // après minuit
  ]
  assert.deepEqual(etatBlocs(blocs, 14 * 60), { enCoursId: 'ecole', aVenirId: 'evening' })
  assert.deepEqual(etatBlocs(blocs, 23 * 60), { enCoursId: 'evening', aVenirId: 'dodo' })
  // 00:10 : toujours dans la soirée de la veille, le dodo arrive
  assert.deepEqual(etatBlocs(blocs, 10), { enCoursId: 'evening', aVenirId: 'dodo' })
  // 03:00 : nuit, prochain bloc = le matin
  assert.deepEqual(etatBlocs(blocs, 3 * 60), { enCoursId: null, aVenirId: 'matin' })
  // Pile à l'heure : le bloc commence
  assert.deepEqual(etatBlocs(blocs, 6 * 60 + 45), { enCoursId: 'matin', aVenirId: 'ecole' })
  assert.deepEqual(etatBlocs([{ id: 'x' }], 600), { enCoursId: null, aVenirId: null })
  assert.deepEqual(etatBlocs([], 600), { enCoursId: null, aVenirId: null })
})

test('normaliserBlocs : nettoie les données douteuses', () => {
  assert.deepEqual(normaliserBlocs(null), [])
  assert.deepEqual(normaliserBlocs('pas un tableau'), [])
  const r = normaliserBlocs([
    null,
    { titre: '   ' }, // titre vide → écarté
    {
      id: 'b1', titre: '  Morning  ', emoji: '🌅', heure: '25:00', couleur: 'fluo',
      items: [{ id: 'i1', label: 'Douche', duree: '10 min' }, { label: '' }, 'x'],
    },
  ])
  assert.equal(r.length, 1)
  assert.equal(r[0].titre, 'Morning')
  assert.equal(r[0].heure, '') // heure invalide retirée
  assert.equal(r[0].couleur, 'or') // couleur inconnue → or
  assert.deepEqual(r[0].items, [{ id: 'i1', label: 'Douche', duree: '10 min' }])
  assert.equal(normaliserBlocs([{ titre: 'x'.repeat(500) }])[0].titre.length, 60)
})

test('table manquante détectée', () => {
  assert.equal(estTableManquante({ code: '42P01' }), true)
  assert.equal(estTableManquante({ code: 'PGRST205', message: 'Could not find the table' }), true)
  assert.equal(estTableManquante({ code: '23505', message: 'duplicate key' }), false)
  assert.equal(estTableManquante(null), false)
})
