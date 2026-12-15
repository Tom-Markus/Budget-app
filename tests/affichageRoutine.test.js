/**
 * Tests de la mémoire d'affichage du Programme du jour (Papa / Maman,
 * Semaine type / Vacances). Lancer : npm test
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CLE_MAJ, CLE_MODE, CLE_VUE, ecrireAffichageLocal, lireAffichageLocal,
  normaliserAffichage, resoudreAffichage,
} from '../src/lib/affichageRoutine.js'

/** Faux localStorage (Map), ou un stockage qui refuse tout. */
function stockage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    brut: m,
  }
}
const stockageCasse = {
  getItem: () => { throw new Error('bloqué') },
  setItem: () => { throw new Error('bloqué') },
}

test('lecture locale : rien de choisi → Papa, Semaine type, existe = false', () => {
  assert.deepEqual(lireAffichageLocal(stockage()), { mode: 'papa', vue: 'semaine', maj: 0, existe: false })
  assert.deepEqual(lireAffichageLocal(stockageCasse), { mode: 'papa', vue: 'semaine', maj: 0, existe: false })
  assert.deepEqual(lireAffichageLocal(undefined), { mode: 'papa', vue: 'semaine', maj: 0, existe: false })
})

test('lecture locale : un choix fait avant la synchro est repris (horodaté 0)', () => {
  assert.deepEqual(
    lireAffichageLocal(stockage({ [CLE_MODE]: 'maman' })),
    { mode: 'maman', vue: 'semaine', maj: 0, existe: true },
  )
  assert.deepEqual(
    lireAffichageLocal(stockage({ [CLE_VUE]: '1' })),
    { mode: 'papa', vue: 'vacances', maj: 0, existe: true },
  )
})

test('lecture locale : valeurs abîmées → valeurs par défaut', () => {
  const a = lireAffichageLocal(stockage({ [CLE_MODE]: 'tonton', [CLE_VUE]: 'x', [CLE_MAJ]: 'abc' }))
  assert.deepEqual(a, { mode: 'papa', vue: 'semaine', maj: 0, existe: true })
})

test('écriture puis relecture locale : aller-retour exact', () => {
  const s = stockage()
  ecrireAffichageLocal({ mode: 'maman', vue: 'vacances', maj: 1700 }, s)
  assert.equal(s.brut.get(CLE_MODE), 'maman')
  assert.equal(s.brut.get(CLE_VUE), '1')
  assert.deepEqual(lireAffichageLocal(s), { mode: 'maman', vue: 'vacances', maj: 1700, existe: true })
  // Stockage indisponible : aucune exception
  assert.doesNotThrow(() => ecrireAffichageLocal({ mode: 'maman', vue: 'semaine', maj: 1 }, stockageCasse))
})

test('normalisation des données distantes', () => {
  assert.equal(normaliserAffichage(null), null)
  assert.equal(normaliserAffichage('maman'), null)
  assert.equal(normaliserAffichage([]), null)
  assert.deepEqual(normaliserAffichage({ mode: 'maman', vue: 'vacances', maj: 5 }), { mode: 'maman', vue: 'vacances', maj: 5 })
  assert.deepEqual(normaliserAffichage({ mode: 'oncle', vue: 1, maj: -3 }), { mode: 'papa', vue: 'semaine', maj: 0 })
  assert.deepEqual(normaliserAffichage({ maj: '42' }), { mode: 'papa', vue: 'semaine', maj: 42 })
})

const local = (mode, vue, maj, existe = true) => ({ mode, vue, maj, existe })

test('fusion : la copie la plus récente gagne', () => {
  // Choix plus récent sur un autre appareil → appliqué ici
  const r1 = resoudreAffichage(local('papa', 'semaine', 100), { mode: 'maman', vue: 'semaine', maj: 200 })
  assert.deepEqual(r1, { affichage: { mode: 'maman', vue: 'semaine', maj: 200 }, appliquer: true, envoyer: false })
  // Choix plus récent ici → envoyé à Supabase
  const r2 = resoudreAffichage(local('maman', 'semaine', 300), { mode: 'papa', vue: 'semaine', maj: 200 })
  assert.deepEqual(r2, { affichage: local('maman', 'semaine', 300), appliquer: false, envoyer: true })
})

test('fusion : égalité → rien ne bouge', () => {
  const r = resoudreAffichage(local('maman', 'semaine', 200), { mode: 'maman', vue: 'semaine', maj: 200 })
  assert.equal(r.appliquer, false)
  assert.equal(r.envoyer, false)
  // Deux anciens choix (horodatés 0) différents : chacun garde le sien, pas de ping-pong
  const r0 = resoudreAffichage(local('papa', 'semaine', 0), { mode: 'maman', vue: 'semaine', maj: 0 })
  assert.equal(r0.appliquer, false)
  assert.equal(r0.envoyer, false)
})

test('fusion : appareil sans choix → prend toujours la copie distante', () => {
  const r = resoudreAffichage(local('papa', 'semaine', 0, false), { mode: 'maman', vue: 'semaine', maj: 0 })
  assert.equal(r.appliquer, true)
  assert.equal(r.affichage.mode, 'maman')
})

test('fusion : rien dans Supabase', () => {
  // Choix déjà fait ici (même ancien) → envoyé, pour les autres appareils
  assert.equal(resoudreAffichage(local('maman', 'semaine', 0), null).envoyer, true)
  assert.equal(resoudreAffichage(local('maman', 'semaine', 50), undefined).envoyer, true)
  // Rien de choisi nulle part → rien à faire
  const r = resoudreAffichage(local('papa', 'semaine', 0, false), null)
  assert.equal(r.appliquer, false)
  assert.equal(r.envoyer, false)
  // Donnée distante illisible : traitée comme absente
  assert.equal(resoudreAffichage(local('maman', 'semaine', 10), 'n’importe quoi').envoyer, true)
})
