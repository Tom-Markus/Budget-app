/** Tests des calculs des courbes d'évolution (src/lib/courbe.js). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { axeVertical, graduationsTemps } from '../src/lib/courbe.js'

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
