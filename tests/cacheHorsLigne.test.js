/** Tests de la copie locale utilisée par le mode lecture seule hors connexion. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

// localStorage minimal pour Node
const store = new Map()
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: k => { store.delete(k) },
  key: i => [...store.keys()][i] ?? null,
  get length() { return store.size },
}
const { sauverCache, lireCache, viderCaches } = await import('../src/lib/cacheHorsLigne.js')

const envs = [{ id: 'P', type: 'total' }, { id: 'A', type: 'normal' }]
const mvs = [{ id: 'm1', envelope_id: 'P', type: 'income', amount: 10 }]

beforeEach(() => store.clear())

test('aller-retour : ce qui est sauvé est relu à l’identique', () => {
  sauverCache('u1', envs, mvs)
  const c = lireCache('u1')
  assert.deepEqual(c.envelopes, envs)
  assert.deepEqual(c.mouvements, mvs)
  assert.ok(!Number.isNaN(Date.parse(c.savedAt)))
})

test('jamais les données d’un autre utilisateur', () => {
  sauverCache('u1', envs, mvs)
  assert.equal(lireCache('u2'), null)
})

test('copie corrompue ou incohérente → ignorée', () => {
  localStorage.setItem('budget-cache-v1:u1', '{pas du json')
  assert.equal(lireCache('u1'), null)
  sauverCache('u1', [{ id: 'A', type: 'normal' }], mvs) // pas de Patrimoine
  assert.equal(lireCache('u1'), null)
})

test('stockage plein : pas de plantage et pas de copie périmée', () => {
  sauverCache('u1', envs, mvs)
  const setItem = localStorage.setItem
  localStorage.setItem = () => { throw new Error('QuotaExceededError') }
  assert.doesNotThrow(() => sauverCache('u1', envs, [...mvs, ...mvs]))
  localStorage.setItem = setItem
  assert.equal(lireCache('u1'), null)
})

test('déconnexion : toutes les copies sont effacées, le reste est gardé', () => {
  sauverCache('u1', envs, mvs)
  sauverCache('u2', envs, mvs)
  localStorage.setItem('theme', 'sombre')
  viderCaches()
  assert.equal(lireCache('u1'), null)
  assert.equal(lireCache('u2'), null)
  assert.equal(localStorage.getItem('theme'), 'sombre')
})
