import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BULLES, TONS, creerBulles, avancerBulles, secouerBulles, positionReflet,
} from '../src/lib/metaballPhysique.js';
import { MAX_BULLES } from '../src/lib/metaballGl.js';

const L = 1280, H = 800;

function simuler(bulles, ms, { pas = 16, pointeur = null, t0 = 0 } = {}) {
  let t = t0;
  for (let ecoule = 0; ecoule < ms; ecoule += pas) {
    t += pas;
    avancerBulles(bulles, { dt: pas, t, largeur: L, hauteur: H, pointeur });
  }
  return t;
}

test('définitions : tons valides, assez de place dans le shader', () => {
  assert.ok(BULLES.length <= MAX_BULLES);
  for (const b of BULLES) assert.ok(TONS[b.tone], `ton ${b.tone} inconnu`);
  for (const ton of TONS) {
    assert.match(ton.hi, /^#[0-9A-F]{6}$/i);
    assert.match(ton.base, /^#[0-9A-F]{6}$/i);
  }
});

test('creerBulles place les bulles à leur position relative, au repos', () => {
  const bulles = creerBulles(BULLES, L, H);
  assert.equal(bulles.length, BULLES.length);
  assert.equal(bulles[0].x, BULLES[0].x0 * L);
  assert.equal(bulles[0].y, BULLES[0].y0 * H);
  for (const s of bulles) {
    assert.equal(s.oy, 0);
    assert.equal(s.etire, 0);
    assert.equal(Math.hypot(s.dirX, s.dirY), 1);
  }
});

test('2 minutes de simulation : valeurs finies, bulles restées près de l’écran', () => {
  const bulles = creerBulles(BULLES, L, H);
  simuler(bulles, 120_000);
  for (const s of bulles) {
    for (const cle of ['x', 'y', 'vx', 'vy', 'oy', 'voy', 'etire', 'dirX', 'dirY', 'souffle']) {
      assert.ok(Number.isFinite(s[cle]), `${cle} non fini`);
    }
    assert.ok(s.x > -s.size && s.x < L + s.size, `x hors champ : ${s.x}`);
    assert.ok(s.y > -s.size && s.y < H + s.size, `y hors champ : ${s.y}`);
    assert.ok(Math.abs(Math.hypot(s.dirX, s.dirY) - 1) < 1e-6, 'direction non unitaire');
    assert.ok(s.etire >= 0 && s.etire <= 0.28 + 1e-9, `étirement ${s.etire}`);
    assert.ok(s.souffle >= 0.95 - 1e-9 && s.souffle <= 1.05 + 1e-9);
  }
});

test('un grand dt (onglet revenu au premier plan) reste stable', () => {
  const bulles = creerBulles(BULLES, L, H);
  secouerBulles(bulles, 120);
  simuler(bulles, 5000, { pas: 50 });
  for (const s of bulles) {
    assert.ok(Number.isFinite(s.oy) && Math.abs(s.oy) <= 70, `oy ${s.oy}`);
  }
});

test('le défilement décale les bulles puis elles reviennent (ressort)', () => {
  const bulles = creerBulles(BULLES, L, H);
  secouerBulles(bulles, 100); // défilement vers le bas → bulles poussées vers le haut
  assert.ok(bulles.every((s) => s.voy < 0));
  simuler(bulles, 200);
  assert.ok(bulles.every((s) => s.oy < 0), 'décalage vers le haut');
  simuler(bulles, 6000, { t0: 200 });
  for (const s of bulles) assert.ok(Math.abs(s.oy) < 0.5, `pas revenu : ${s.oy}`);
});

test('défilement : impulsion plafonnée, petites bulles plus secouées', () => {
  const a = creerBulles(BULLES, L, H);
  const b = creerBulles(BULLES, L, H);
  secouerBulles(a, 5000);
  secouerBulles(b, 120);
  a.forEach((s, i) => assert.equal(s.voy, b[i].voy));
  const petite = a.reduce((m, s) => (s.size < m.size ? s : m));
  const grande = a.reduce((m, s) => (s.size > m.size ? s : m));
  assert.ok(Math.abs(petite.voy) > Math.abs(grande.voy));
});

test('le pointeur attire la bulle voisine ; force 0 = aucun effet', () => {
  const defs = [{ ...BULLES[0], x0: 0.5, y0: 0.5, vx0: 0, vy0: 0, freqX: 0, freqY: 0, phX: 0, phY: Math.PI / 2 }];
  const avec = creerBulles(defs, L, H);
  const sans = creerBulles(defs, L, H);
  const cible = { x: L / 2 + 150, y: H / 2, force: 1 };
  simuler(avec, 1000, { pointeur: cible });
  simuler(sans, 1000, { pointeur: { ...cible, force: 0 } });
  assert.ok(avec[0].x > L / 2 + 20, `pas attirée : ${avec[0].x}`);
  assert.ok(Math.abs(sans[0].x - L / 2) < 1, `bougée sans pointeur : ${sans[0].x}`);
});

test('une bulle rapide s’étire dans le sens de son mouvement', () => {
  const defs = [{ ...BULLES[0], x0: 0.5, y0: 0.5, vx0: 0, vy0: 0, freqX: 0, freqY: 0, phX: 0, phY: Math.PI / 2 }];
  const bulles = creerBulles(defs, L, H);
  bulles[0].vx = 0;
  bulles[0].voy = 4; // secousse vers le bas
  avancerBulles(bulles, { dt: 16, t: 16, largeur: L, hauteur: H });
  avancerBulles(bulles, { dt: 16, t: 32, largeur: L, hauteur: H });
  assert.ok(bulles[0].etire > 0.01);
  assert.ok(bulles[0].dirY > 0, 'direction vers le bas');
});

test('positionReflet reste dans l’écran', () => {
  for (let t = 0; t < 200_000; t += 997) {
    const { x, y } = positionReflet(t, L, H);
    assert.ok(x >= 0 && x <= L && y >= 0 && y <= H);
  }
});
