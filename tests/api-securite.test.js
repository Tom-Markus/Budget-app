/** Garde-fous des fonctions /api (aucun appel réseau). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refuserRequete, urlSure } from '../api/_securite.js'

function fauxRes() {
  return {
    statut: 200, entetes: {}, corps: null,
    setHeader(k, v) { this.entetes[k] = v },
    status(c) { this.statut = c; return this },
    json(b) { this.corps = b; return this },
  }
}

test('GET avec paramètres prévus : accepté', () => {
  const res = fauxRes()
  assert.equal(refuserRequete({ method: 'GET', query: { symbol: 'NVDA', tf: '7j' } }, res, ['symbol', 'tf']), false)
})

test('paramètre inconnu (contournement du cache) : refusé', () => {
  const res = fauxRes()
  assert.equal(refuserRequete({ method: 'GET', query: { t: '123' } }, res, []), true)
  assert.equal(res.statut, 400)
})

test('méthode autre que GET : refusée', () => {
  const res = fauxRes()
  assert.equal(refuserRequete({ method: 'POST', query: {} }, res, []), true)
  assert.equal(res.statut, 405)
})

test('urlSure : seuls les liens http(s) passent', () => {
  assert.equal(urlSure('https://bbc.co.uk/a'), 'https://bbc.co.uk/a')
  assert.equal(urlSure('javascript:alert(1)'), null)
  assert.equal(urlSure(' JavaScript:alert(1)'), null)
  assert.equal(urlSure('data:text/html,<script>'), null)
  assert.equal(urlSure('pas une url'), null)
})
