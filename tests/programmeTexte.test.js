/**
 * Tests : programme du jour ⇄ texte (import par collage).
 * Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lireProgrammeTexte, texteDepuisProgramme } from '../src/lib/programmeTexte.js'
import { LIMITES, avecBlocsDuMode, normaliserBlocs, separerEmoji } from '../src/lib/routine.js'

const sansId = (blocs) => blocs.map(({ id, ...b }) => { assert.ok(id); return b })

test('lireProgrammeTexte : jours, modes, blocs, notes, couleurs', () => {
  const { programmes, avertissements } = lireProgrammeTexte(`
## Lundi · Papa
> Commentaire ignoré
07:15-08:00 🌅 Morning #or
- Douche froide (10 min)
• Méditation (10 min)
08:30 → 16:20 🏫 École #Bleu
Message copine sur le trajet retour
23:45-24:00 😴 Dodo #gris

[Samedi]
09h00 - 10h45 🍽️ Déjeuner long #VERT

🟠 Jour Vacances :
10h Morning longue
`)
  assert.deepEqual(avertissements, [])
  assert.deepEqual(programmes.map((p) => p.label), ['Lundi · Papa', 'Samedi · Papa', 'Samedi · Maman', 'Vacances'])
  assert.deepEqual(programmes.map((p) => p.mode), ['papa', 'papa', 'maman', null])
  assert.deepEqual(sansId(programmes[0].blocs), [
    { titre: 'Morning', emoji: '🌅', heure: '07:15', fin: '08:00', couleur: 'or', note: 'Douche froide (10 min)\nMéditation (10 min)', items: [] },
    { titre: 'École', emoji: '🏫', heure: '08:30', fin: '16:20', couleur: 'nuit', note: 'Message copine sur le trajet retour', items: [] },
    { titre: 'Dodo', emoji: '😴', heure: '23:45', fin: '00:00', couleur: 'graphite', note: '', items: [] },
  ])
  // Samedi sans mode : le même programme chez Papa et chez Maman, mais pas les mêmes id
  assert.deepEqual(sansId(programmes[1].blocs), sansId(programmes[2].blocs))
  assert.notEqual(programmes[1].blocs[0].id, programmes[2].blocs[0].id)
  assert.equal(programmes[1].blocs[0].couleur, 'vert')
  assert.deepEqual(sansId(programmes[3].blocs), [
    { titre: 'Morning longue', emoji: '', heure: '10:00', fin: '', couleur: 'or', note: '', items: [] },
  ])
})

test('lireProgrammeTexte : écritures acceptées pour le jour', () => {
  for (const entete of ['Mardi (Maman)', '# mardi maman', 'MARDI – chez maman :', '🔵 Mardi · Maman', '[Mardi / Maman]']) {
    const { programmes } = lireProgrammeTexte(`${entete}\n08:00 Bloc`)
    assert.deepEqual(programmes.map((p) => p.label), ['Mardi · Maman'], entete)
  }
})

test('lireProgrammeTexte : blocs triés, dernière version gardée, ordre Papa → Maman → Vacances', () => {
  const { programmes, avertissements } = lireProgrammeTexte(`
Vacances
10:00 B
Mercredi · Maman
14:00 Tard
08:00 Tôt
Mercredi · Maman
09:00 Remplacé
Mercredi
07:00 Les deux
`)
  // « Mercredi » (les deux) arrive après « Mercredi · Maman » : il l'emporte
  assert.deepEqual(programmes.map((p) => p.label), ['Mercredi · Papa', 'Mercredi · Maman', 'Vacances'])
  assert.deepEqual(programmes[1].blocs.map((b) => b.titre), ['Les deux'])
  assert.equal(avertissements.filter((a) => /deux fois/.test(a.message)).length, 2)

  const tri = lireProgrammeTexte('Jeudi\n14:00 Tard\n08:00 Tôt').programmes[0]
  assert.deepEqual(tri.blocs.map((b) => b.titre), ['Tôt', 'Tard'])
})

test('lireProgrammeTexte : ce qui est ignoré est signalé', () => {
  const { programmes, avertissements } = lireProgrammeTexte([
    '08:00 Sans jour', // 1 : pas de jour au-dessus
    'Lundi', //            2
    'Note orpheline', //   3 : pas de bloc au-dessus
    '25:00 Impossible', // 4
    '24:00 Début à minuit', // 5 : 24:00 n'est qu'une fin
    '08:00 #bleu', //      6 : pas de titre
    '09:00 Bloc #rose', // 7 : couleur inconnue → or
    'Vacances · Papa', //  8 : Vacances n'a pas de mode
    'Dimanche', //         9 : aucun bloc
  ].join('\n'))
  assert.deepEqual(avertissements.map((a) => a.ligne), [1, 3, 4, 5, 6, 7, 8, 8, 9])
  assert.deepEqual(programmes.map((p) => p.label), ['Lundi · Papa', 'Lundi · Maman'])
  assert.deepEqual(programmes[0].blocs.map((b) => [b.titre, b.couleur]), [['Bloc', 'or']])
})

test('lireProgrammeTexte : limites (titre, note, nombre de blocs)', () => {
  const long = lireProgrammeTexte(`Lundi · Papa\n08:00 ${'T'.repeat(100)}\n- ${'n'.repeat(LIMITES.note + 50)}`)
  const b = long.programmes[0].blocs[0]
  assert.equal(b.titre.length, LIMITES.titre)
  assert.equal(b.note.length, LIMITES.note)
  assert.equal(long.avertissements.length, 2)

  const trop = Array.from({ length: LIMITES.blocs + 5 }, (_, i) => `${String(i % 24).padStart(2, '0')}:00 B${i}`)
  const r = lireProgrammeTexte(`Lundi · Papa\n${trop.join('\n')}`)
  assert.equal(r.programmes[0].blocs.length, LIMITES.blocs)

  assert.deepEqual(lireProgrammeTexte(''), { programmes: [], avertissements: [] })
  assert.deepEqual(lireProgrammeTexte(null), { programmes: [], avertissements: [] })
})

test('lireProgrammeTexte : une ligne à puce reste une note, même si elle ressemble à un bloc', () => {
  const { programmes } = lireProgrammeTexte('Lundi · Papa\n14:00 Projets\n- 2h30 de focus\n- Vacances')
  assert.equal(programmes.length, 1)
  assert.equal(programmes[0].blocs[0].note, '2h30 de focus\nVacances')
})

test('texteDepuisProgramme ⇄ lireProgrammeTexte : aller-retour sans perte', () => {
  const papa = [
    { id: 'a', titre: 'Morning', emoji: '🌅', heure: '07:15', fin: '08:00', couleur: 'or', note: 'Douche\n- puce gardée' },
    { id: 'b', titre: 'École', emoji: '', heure: '08:30', fin: '', couleur: 'nuit', note: '' },
    { id: 'z', titre: 'Sans heure', emoji: '', heure: '', fin: '', couleur: 'or', note: '' },
  ]
  const maman = [{ id: 'c', titre: 'Morning', emoji: '🌅', heure: '06:45', fin: '07:20', couleur: 'or', note: '' }]
  const samedi = [{ id: 'd', titre: 'Dehors', emoji: '🌳', heure: '10:45', fin: '12:30', couleur: 'vert', note: 'Promenade' }]
  const programme = {
    lundi: normaliserBlocs([...avecBlocsDuMode([], 'papa', papa), ...avecBlocsDuMode([], 'maman', maman)]),
    samedi: normaliserBlocs([
      ...avecBlocsDuMode([], 'papa', samedi),
      ...avecBlocsDuMode([], 'maman', samedi.map((b) => ({ ...b, id: 'e' }))),
    ]),
    vacances: normaliserBlocs([{ id: 'v', titre: 'Dodo', emoji: '😴', heure: '00:30', fin: '10:00', couleur: 'graphite', note: '' }]),
  }
  const texte = texteDepuisProgramme(programme)
  // Samedi identique chez les deux : écrit une seule fois, sans mode
  assert.match(texte, /^## Samedi$/m)
  assert.doesNotMatch(texte, /Samedi · /)
  assert.doesNotMatch(texte, /Sans heure/)

  const { programmes, avertissements } = lireProgrammeTexte(texte)
  assert.deepEqual(avertissements, [])
  const garder = (blocs) => blocs.filter((b) => b.heure).map(({ titre, emoji, heure, fin, couleur, note }) => ({ titre, emoji, heure, fin, couleur, note }))
  const relu = Object.fromEntries(programmes.map((p) => [p.label, garder(p.blocs)]))
  assert.deepEqual(relu, {
    'Lundi · Papa': garder(papa),
    'Lundi · Maman': garder(maman),
    'Samedi · Papa': garder(samedi),
    'Samedi · Maman': garder(samedi),
    Vacances: garder(programme.vacances),
  })
  assert.equal(texteDepuisProgramme({}), '')
})

test('separerEmoji', () => {
  assert.deepEqual(separerEmoji('🍽️ Souper'), { emoji: '🍽️', texte: 'Souper' })
  assert.deepEqual(separerEmoji('🇳🇱 Néerlandais'), { emoji: '🇳🇱', texte: 'Néerlandais' })
  assert.deepEqual(separerEmoji('Souper'), { emoji: '', texte: 'Souper' })
  assert.deepEqual(separerEmoji('🌅'), { emoji: '', texte: '🌅' })
})
