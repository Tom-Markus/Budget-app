/**
 * Tests de la règle anti-boucle du rechargement après mise à jour
 * (src/lib/rechargementApresMaj.js).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { doitRecharger } from '../src/lib/rechargementApresMaj.js'

const MAINTENANT = 1_800_000_000_000

test('aucun rechargement auto récent → on recharge', () => {
  assert.equal(doitRecharger(null, MAINTENANT), true)
})

test('valeur stockée illisible → on recharge', () => {
  assert.equal(doitRecharger(Number('abc'), MAINTENANT), true)
})

test('rechargement auto il y a 3 s → pas de deuxième (anti-boucle)', () => {
  assert.equal(doitRecharger(MAINTENANT - 3_000, MAINTENANT), false)
})

test('rechargement auto il y a 10 s pile → toujours bloqué', () => {
  assert.equal(doitRecharger(MAINTENANT - 10_000, MAINTENANT), false)
})

test('rechargement auto il y a plus de 10 s → on peut recharger', () => {
  assert.equal(doitRecharger(MAINTENANT - 10_001, MAINTENANT), true)
})

test('horloge de l’appareil reculée → on recharge', () => {
  assert.equal(doitRecharger(MAINTENANT + 60_000, MAINTENANT), true)
})
