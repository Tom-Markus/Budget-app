/** Tests des calculs des courbes d'évolution (src/lib/courbe.js). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { axeVertical, graduationsTemps, sensTroncons, sansPlat, arretsFondu } from '../src/lib/courbe.js'

test('axe : enveloppe passée en négatif (cas de la capture « Train »)', () => {
  const { domaine, graduations } = axeVertical([0, 1.5, 4.25, 1, -1.25, -4.95, -7.95])
  assert.deepEqual(domaine, [-10, 5])
  assert.deepEqual(graduations, [-10, -5, 0, 5])
  // la courbe ne touche ni le haut ni le bas
  assert.ok(domaine[0] < -7.95 && domaine[1] > 4.25)
})

test('axe : zéro toujours présent dans les graduations', () => {
  for (const vals of [[3, 47], [-120, -3], [-2, 900], [0.2, 0.7], [12345, 18000]]) {
    assert.ok(axeVertical(vals).graduations.includes(0), JSON.stringify(vals))
  }
})

test('axe : tout positif → commence à 0 pile, avec de l\'air au-dessus', () => {
  const { domaine } = axeVertical([0, 400, 850])
  assert.equal(domaine[0], 0)
  assert.ok(domaine[1] > 850)
})

test('axe : tout négatif → s\'arrête à 0 en haut', () => {
  const { domaine } = axeVertical([-3, -40])
  assert.equal(domaine[1], 0)
  assert.ok(domaine[0] < -40)
})

test('axe : petits montants → graduations décimales', () => {
  const { graduations, decimales } = axeVertical([0, 0.45])
  assert.deepEqual(graduations, [0, 0.2, 0.4, 0.6])
  assert.equal(decimales, 1)
})

test('axe : courbe plate à zéro (pas d\'historique)', () => {
  assert.deepEqual(axeVertical([0, 0]).domaine, [0, 10])
  assert.deepEqual(axeVertical([]).domaine, [0, 10])
})

test('temps : dates régulièrement espacées, bornes incluses', () => {
  assert.deepEqual(graduationsTemps(0, 300, 4), [0, 100, 200, 300])
  assert.deepEqual(graduationsTemps(50, 50), [50])
})

test('sens : monte, descend, plat', () => {
  assert.deepEqual(sensTroncons([0, 4, 1, 1, 3]), ['hausse', 'baisse', 'stable', 'hausse'])
  assert.deepEqual(sensTroncons([5]), [])
})

test('fondu : centré sur le sommet, couleurs visibles de chaque côté', () => {
  // monte de 0 à 100 px, descend de 100 à 200 px, fondu de 20 px
  const a = arretsFondu([0, 100, 200], ['hausse', 'baisse'], 20)
  assert.deepEqual(a, [
    { offset: 0, sens: 'hausse' },
    { offset: 0.45, sens: 'hausse' },
    { offset: 0.55, sens: 'baisse' },
    { offset: 1, sens: 'baisse' },
  ])
})

test('fondu : tronçons de même sens fusionnés, largeur nulle ignorée', () => {
  // deux baisses au même instant (x = 50) puis encore une baisse
  const a = arretsFondu([0, 50, 50, 100], ['baisse', 'baisse', 'baisse'], 20)
  assert.deepEqual(a, [{ offset: 0, sens: 'baisse' }, { offset: 1, sens: 'baisse' }])
})

test('fondu : jamais plus de 45 % d\'un tronçon court', () => {
  const a = arretsFondu([0, 10, 200], ['hausse', 'baisse'], 40)
  // demi-fondu limité à 4,5 px (45 % de 10 px) au lieu de 20 px
  assert.equal(a[1].offset, 5.5 / 200)
  assert.equal(a[2].offset, 14.5 / 200)
  // offsets toujours croissants
  for (let i = 1; i < a.length; i++) assert.ok(a[i].offset >= a[i - 1].offset)
})

test('fondu : rien à dessiner sans largeur', () => {
  assert.deepEqual(arretsFondu([5], [], 20), [])
  assert.deepEqual(arretsFondu([5, 5], ['hausse'], 20), [])
})

test('plat : garde le sens précédent, ou le suivant au début', () => {
  assert.deepEqual(sansPlat(['hausse', 'stable', 'baisse', 'stable']), ['hausse', 'hausse', 'baisse', 'baisse'])
  assert.deepEqual(sansPlat(['stable', 'stable', 'baisse']), ['baisse', 'baisse', 'baisse'])
  assert.deepEqual(sansPlat(['stable']), ['hausse'])
  assert.deepEqual(sansPlat([]), [])
})
