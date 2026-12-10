/**
 * Tests de la logique Routine (node --test, aucune dépendance).
 * Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ajouterJours, joursAutour, joursDeLaSemaine, typeJourDe, serieEnCours,
  minutesDepuisHeure, heureDepuisMinutes, plagesBlocs, disposerPlages, blocEnCours, HEURES_JOURNEE,
  normaliserBlocs, estTableManquante, dateLocaleISO, blocsDuMode, avecBlocsDuMode, LIMITES, nomsDepuisListe,
  tauxHabitudesParJour, moyenneTaux, moisDe, ajouterMois, joursDuMois, grilleDuMois, avecPremier, resumePeriode, ecartMois,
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

test('joursAutour : hier, aujourd’hui, demain (même à cheval sur deux semaines ou deux ans)', () => {
  assert.deepEqual(joursAutour('2026-12-10'), ['2026-12-09', '2026-12-10', '2026-12-11'])
  // Lundi : hier est le dimanche de la semaine précédente
  assert.deepEqual(joursAutour('2026-12-07'), ['2026-12-06', '2026-12-07', '2026-12-08'])
  assert.deepEqual(joursAutour('2027-01-01'), ['2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(joursAutour('2026-03-29', 0, 2), ['2026-03-29', '2026-03-30', '2026-03-31'])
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

test('heureDepuisMinutes : format et bornes', () => {
  assert.equal(heureDepuisMinutes(405), '06:45')
  assert.equal(heureDepuisMinutes(0), '00:00')
  assert.equal(heureDepuisMinutes(24 * 60), '23:59') // jamais « 24:00 »
  assert.equal(heureDepuisMinutes(-5), '00:00')
})

test('plages : fin saisie, bloc suivant, 1 h par défaut, passage de minuit', () => {
  const plages = plagesBlocs([
    { id: 'soir', heure: '18:00' }, // dans le désordre : trié
    { id: 'matin', heure: '06:45', fin: '07:30' },
    { id: 'sans-heure' }, // ignoré
    { id: 'ecole', heure: '08:00' }, // → jusqu'au bloc suivant (18:00)
    { id: 'dodo', heure: '23:00', fin: '07:00' }, // passe minuit → coupé à 24:00
  ])
  assert.deepEqual(plages.map((p) => [p.bloc.id, p.debut, p.fin]), [
    ['matin', 405, 450],
    ['ecole', 480, 1080],
    ['soir', 1080, 1380],
    ['dodo', 1380, 1440],
  ])
  // Dernier bloc sans fin : 1 h, sans dépasser minuit
  assert.deepEqual(plagesBlocs([{ id: 'x', heure: '23:30' }]).map((p) => p.fin), [1440])
  // Deux blocs à la même heure : le premier ne « finit » pas à 0 min
  const memes = plagesBlocs([{ id: 'a', heure: '10:00' }, { id: 'b', heure: '10:00' }])
  assert.deepEqual(memes.map((p) => p.fin), [660, 660])
  assert.deepEqual(plagesBlocs([]), [])
})

test('disposition : les blocs qui se chevauchent passent côte à côte', () => {
  const r = disposerPlages([
    { id: 'a', debut: 480, fin: 600 },
    { id: 'b', debut: 540, fin: 660 }, // chevauche a
    { id: 'c', debut: 600, fin: 630 }, // a fini : reprend la colonne 0
    { id: 'd', debut: 700, fin: 760 }, // seul
  ])
  assert.deepEqual(r.map((p) => [p.id, p.colonne, p.colonnes]), [
    ['a', 0, 2], ['b', 1, 2], ['c', 0, 2], ['d', 0, 1],
  ])
  // Bloc qui commence pile à la fin du précédent : pas de chevauchement
  assert.deepEqual(
    disposerPlages([{ id: 'x', debut: 0, fin: 60 }, { id: 'y', debut: 60, fin: 90 }]).map((p) => p.colonnes),
    [1, 1]
  )
  assert.deepEqual(disposerPlages([]), [])
})

test('bloc en cours et heures affichées', () => {
  const plages = plagesBlocs([
    { id: 'matin', heure: '06:45', fin: '07:30' },
    { id: 'ecole', heure: '08:00', fin: '16:00' },
  ])
  assert.equal(blocEnCours(plages, 7 * 60), 'matin')
  assert.equal(blocEnCours(plages, 7 * 60 + 30), null) // la fin est exclue
  assert.equal(blocEnCours(plages, 8 * 60), 'ecole')
  assert.equal(blocEnCours(plages, 20 * 60), null)
  assert.deepEqual(HEURES_JOURNEE, { debut: 0, fin: 24 })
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
  assert.equal(r[0].fin, '')
  assert.equal(r[0].couleur, 'or') // couleur inconnue → or
  assert.deepEqual(r[0].items, [{ id: 'i1', label: 'Douche', duree: '10 min' }])
  assert.equal(normaliserBlocs([{ titre: 'x'.repeat(500) }])[0].titre.length, 60)
  assert.equal(normaliserBlocs([{ titre: 'a', heure: '08:00', fin: '09:15' }])[0].fin, '09:15')
})

test('modes Papa / Maman : lecture, remplacement, blocs anciens = Papa', () => {
  const ancien = { id: 'a', titre: 'École' } // créé avant les modes
  const papa = { id: 'p', titre: 'Sport', mode: 'papa' }
  const maman = { id: 'm', titre: 'Piano', mode: 'maman' }
  const jour = [ancien, papa, maman]
  assert.deepEqual(blocsDuMode(jour, 'papa').map((b) => b.id), ['a', 'p'])
  assert.deepEqual(blocsDuMode(jour, 'maman').map((b) => b.id), ['m'])
  assert.deepEqual(blocsDuMode(undefined, 'papa'), [])
  // Remplacer Maman ne touche pas Papa (ni l'ancien bloc)
  const r = avecBlocsDuMode(jour, 'maman', [{ id: 'm2', titre: 'Lecture' }])
  assert.deepEqual(r.map((b) => b.id), ['a', 'p', 'm2'])
  assert.equal(r[2].mode, 'maman')
  // Remplacer Papa : l'ancien bloc sans mode est remplacé aussi, chaque bloc est marqué
  const r2 = avecBlocsDuMode(jour, 'papa', [{ id: 'p2', titre: 'Devoirs', mode: 'maman' }])
  assert.deepEqual(r2.map((b) => [b.id, b.mode]), [['m', 'maman'], ['p2', 'papa']])
  assert.deepEqual(avecBlocsDuMode(jour, 'maman', []).map((b) => b.id), ['a', 'p'])
})

test('normaliserBlocs : garde le mode valide, et les blocs des deux modes', () => {
  const r = normaliserBlocs([
    { titre: 'a', mode: 'maman' }, { titre: 'b', mode: 'papa' }, { titre: 'c', mode: 'tonton' }, { titre: 'd' },
  ])
  assert.deepEqual(r.map((b) => b.mode), ['maman', 'papa', undefined, undefined])
  assert.equal('mode' in r[3], false)
  const plein = Array.from({ length: LIMITES.blocs * 2 }, (_, i) => ({ titre: `b${i}`, mode: i % 2 ? 'maman' : 'papa' }))
  assert.equal(normaliserBlocs(plein).length, LIMITES.blocs * 2)
})

test('nomsDepuisListe : liste collée → habitudes', () => {
  const texte = '- 🚿 Douche froide \n\n• Lire\r\n1. Sport\n[ ] Méditation\n☐ Fruits\n  lire  \nDOUCHE froide\n🚿 Douche froide'
  assert.deepEqual(nomsDepuisListe(texte), ['🚿 Douche froide', 'Lire', 'Sport', 'Méditation', 'Fruits', 'DOUCHE froide'])
  assert.deepEqual(nomsDepuisListe('Lire\nSport', ['lire']), ['Sport'])
  assert.deepEqual(nomsDepuisListe(''), [])
  assert.deepEqual(nomsDepuisListe(null), [])
  assert.equal(nomsDepuisListe('x'.repeat(200))[0].length, LIMITES.nomHabitude)
  // Un emoji en début de nom n'est pas pris pour une puce
  assert.deepEqual(nomsDepuisListe('✍️ Écriture\n10 000 pas'), ['✍️ Écriture', '10 000 pas'])
})

test('table manquante détectée', () => {
  assert.equal(estTableManquante({ code: '42P01' }), true)
  assert.equal(estTableManquante({ code: 'PGRST205', message: 'Could not find the table' }), true)
  assert.equal(estTableManquante({ code: '23505', message: 'duplicate key' }), false)
  assert.equal(estTableManquante(null), false)
})

test('taux par jour : part des habitudes tenues, jours à venir sans barre', () => {
  const semaine = joursDeLaSemaine('2026-12-10') // lundi 7 → dimanche 13
  const habitudes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const coches = new Map([
    ['a', new Set(['2026-12-07', '2026-12-08', '2026-12-10'])],
    ['b', new Set(['2026-12-07', '2026-12-10'])],
    ['c', new Set(['2026-12-07'])],
  ])
  const r = tauxHabitudesParJour(habitudes, coches, semaine, '2026-12-10')
  assert.equal(r.length, 7)
  assert.deepEqual(r.map((x) => x.taux), [0.75, 0.25, 0, 0.5, null, null, null])
  assert.deepEqual(r[0], { jour: '2026-12-07', faits: 3, total: 4, taux: 0.75, aVenir: false })
  assert.equal(r[4].aVenir, true)
  assert.equal(r[3].aVenir, false) // aujourd'hui compte, même incomplet
})

test('taux par jour : une habitude ne compte qu’à partir de sa création (sauf si cochée avant)', () => {
  const habitudes = [
    { id: 'ancienne', created_at: '2026-01-01T12:00:00' },
    { id: 'nouvelle', created_at: '2026-12-09T12:00:00' }, // heure locale (pas de Z)
  ]
  const coches = new Map([
    ['ancienne', new Set(['2026-12-08', '2026-12-09'])],
    ['nouvelle', new Set(['2026-12-07'])], // rattrapage avant sa création : compte
  ])
  const r = tauxHabitudesParJour(habitudes, coches, ['2026-12-07', '2026-12-08', '2026-12-09'], '2026-12-10')
  assert.deepEqual(r.map((x) => [x.faits, x.total]), [[1, 2], [1, 1], [1, 2]])
  assert.deepEqual(r.map((x) => x.taux), [0.5, 1, 0.5])
})

test('taux par jour : aucune habitude → pas de taux (pas de division par zéro)', () => {
  const r = tauxHabitudesParJour([], new Map(), ['2026-12-07'], '2026-12-10')
  assert.deepEqual(r, [{ jour: '2026-12-07', faits: 0, total: 0, taux: null, aVenir: false }])
  // Date de création illisible : l'habitude compte toujours
  const r2 = tauxHabitudesParJour([{ id: 'x', created_at: 'n’importe quoi' }], new Map(), ['2026-12-07'], '2026-12-10')
  assert.equal(r2[0].total, 1)
})

test('taux par jour : avant l’historique chargé, pas de taux (et pas un faux 0 %)', () => {
  const r = tauxHabitudesParJour([{ id: 'a' }], new Map(), ['2026-11-29', '2026-11-30', '2026-12-01'], '2026-12-10', '2026-11-30')
  assert.deepEqual(r.map((x) => x.taux), [null, 0, 0])
  assert.equal(r[0].aVenir, false)
})

test('moyenneTaux : moyenne des jours renseignés, null sinon', () => {
  assert.equal(moyenneTaux([{ taux: 1 }, { taux: 0.5 }, { taux: null }, { taux: 0 }]), 0.5)
  assert.equal(moyenneTaux([{ taux: null }]), null)
  assert.equal(moyenneTaux([]), null)
})

test('mois : décalage, jours, années bissextiles', () => {
  assert.equal(moisDe('2026-12-10'), '2026-12')
  assert.equal(ajouterMois('2026-12', 1), '2027-01')
  assert.equal(ajouterMois('2026-01', -1), '2025-12')
  assert.equal(ajouterMois('2026-05', -17), '2024-12')
  assert.equal(joursDuMois('2026-02').length, 28)
  assert.equal(joursDuMois('2028-02').length, 29)
  assert.equal(joursDuMois('2026-12').length, 31)
  assert.equal(joursDuMois('2026-04').at(-1), '2026-04-30')
})

test('grilleDuMois : semaines complètes du lundi au dimanche', () => {
  const g = grilleDuMois('2026-12') // 1er décembre 2026 = mardi
  assert.equal(g.length, 5)
  assert.equal(g[0][0], '2026-11-30')
  assert.equal(g[0][1], '2026-12-01')
  assert.equal(g.at(-1).at(-1), '2027-01-03')
  assert.ok(g.every((s) => s.length === 7))
  assert.equal(grilleDuMois('2026-02').length, 5) // 1er février 2026 = dimanche
  assert.equal(grilleDuMois('2021-02').length, 4) // 1er février 2021 = lundi, 28 jours
  assert.equal(grilleDuMois('2026-08').length, 6) // 1er août 2026 = samedi, 31 jours
})

test('avecPremier : « 1er » pour le premier du mois seulement', () => {
  assert.equal(avecPremier('dimanche 1 novembre'), 'dimanche 1er novembre')
  assert.equal(avecPremier('1 au 7 décembre'), '1er au 7 décembre')
  assert.equal(avecPremier('26 octobre au 1 novembre'), '26 octobre au 1er novembre')
  assert.equal(avecPremier('11 novembre'), '11 novembre')
  assert.equal(avecPremier('lundi 21 décembre'), 'lundi 21 décembre')
  assert.equal(avecPremier('31 janvier'), '31 janvier')
})

test('resumePeriode : moyenne, meilleur jour (le plus récent si égalité), jours parfaits', () => {
  const r = resumePeriode([
    { jour: '2026-12-07', taux: 1 },
    { jour: '2026-12-08', taux: 0.5 },
    { jour: '2026-12-09', taux: 1 },
    { jour: '2026-12-10', taux: null },
  ])
  assert.equal(r.moyenne, 2.5 / 3)
  assert.equal(r.meilleur.jour, '2026-12-09')
  assert.equal(r.joursParfaits, 2)
  assert.equal(r.joursSuivis, 3)
  assert.deepEqual(resumePeriode([{ jour: 'x', taux: null }]), { moyenne: null, meilleur: null, joursParfaits: 0, joursSuivis: 0 })
})

test('ecartMois : différence en mois, à travers les années', () => {
  assert.equal(ecartMois('2026-10', '2026-12'), 2)
  assert.equal(ecartMois('2025-11', '2026-02'), 3)
  assert.equal(ecartMois('2026-12', '2026-12'), 0)
})
