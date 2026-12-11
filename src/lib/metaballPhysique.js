/**
 * metaballPhysique.js
 * ----------------------------------------------------------------------------
 * Physique des bulles du fond « or liquide » (MetaballFond), sans DOM : le
 * même état sert au rendu WebGL et au rendu SVG de secours, et se teste seul.
 *
 * Unités : pixels CSS ; `dt` en millisecondes ; les vitesses sont en px par
 * « image de référence » (16 ms), d'où dtN = dt / 16.
 *
 * Mouvements :
 *   - dérive autonome (force sinusoïdale lente, propre à chaque bulle) ;
 *   - attraction entre voisines (les 3 plus proches) → elles se cherchent,
 *     fusionnent puis se séparent ;
 *   - attraction du pointeur (souris ou doigt), qui s'éteint en douceur ;
 *   - ressort de parallaxe : le défilement de la page « secoue » les bulles,
 *     les petites (au premier plan) plus que les grandes ;
 *   - étirement dans le sens du mouvement (goutte qui file), lissé ;
 *   - respiration lente (taille ±5 %).
 * ----------------------------------------------------------------------------
 */

// Gamme tonale — hi = reflet, base = corps, edge = halo (rendu SVG de secours)
export const TONS = [
  { hi: '#EDD9A3', base: '#D9B873', edge: 'rgba(217,184,115,0.32)' }, // 0 champagne
  { hi: '#D4B16A', base: '#B8954A', edge: 'rgba(184,149,74,0.32)'  }, // 1 or
  { hi: '#C2A055', base: '#9A7A38', edge: 'rgba(154,122,56,0.30)'  }, // 2 or profond
  { hi: '#A98A42', base: '#8E6F2F', edge: 'rgba(142,111,47,0.28)'  }, // 3 bronze
];

// ton : grandes bulles = tons profonds (arrière-plan), petites = champagne (lumière)
// brF/brP : fréquence + phase de respiration (période ~20-35 s)
export const BULLES = [
  { size: 380, tone: 2, x0: 0.28, y0: 0.38, freqX: 0.000898, freqY: 0.000628, phX: 0.0, phY: 0.6,  vx0:  0.4, vy0: -0.2, brF: 0.00022, brP: 0.0 },
  { size: 340, tone: 1, x0: 0.72, y0: 0.26, freqX: 0.000698, freqY: 0.000524, phX: 1.4, phY: 2.2,  vx0: -0.3, vy0:  0.5, brF: 0.00027, brP: 1.1 },
  { size: 420, tone: 3, x0: 0.52, y0: 0.74, freqX: 0.000524, freqY: 0.000419, phX: 2.7, phY: 1.1,  vx0:  0.2, vy0: -0.4, brF: 0.00018, brP: 2.3 },
  { size: 310, tone: 0, x0: 0.16, y0: 0.58, freqX: 0.000785, freqY: 0.000628, phX: 4.0, phY: 4.3,  vx0:  0.5, vy0:  0.3, brF: 0.00031, brP: 3.4 },
  { size: 360, tone: 2, x0: 0.84, y0: 0.64, freqX: 0.000449, freqY: 0.000698, phX: 5.2, phY: 3.6,  vx0: -0.4, vy0: -0.3, brF: 0.00024, brP: 4.6 },
  { size: 330, tone: 1, x0: 0.45, y0: 0.15, freqX: 0.000628, freqY: 0.000898, phX: 3.1, phY: 5.5,  vx0:  0.3, vy0:  0.6, brF: 0.00029, brP: 5.7 },
  { size: 370, tone: 2, x0: 0.60, y0: 0.48, freqX: 0.000571, freqY: 0.000449, phX: 0.8, phY: 3.0,  vx0: -0.2, vy0:  0.4, brF: 0.00021, brP: 0.9 },
  { size: 320, tone: 0, x0: 0.35, y0: 0.82, freqX: 0.000726, freqY: 0.000571, phX: 2.0, phY: 1.8,  vx0:  0.4, vy0: -0.5, brF: 0.00030, brP: 2.0 },
  { size: 350, tone: 1, x0: 0.80, y0: 0.14, freqX: 0.000419, freqY: 0.000785, phX: 4.8, phY: 0.3,  vx0: -0.5, vy0:  0.2, brF: 0.00025, brP: 3.1 },
  { size: 300, tone: 0, x0: 0.08, y0: 0.20, freqX: 0.000612, freqY: 0.000502, phX: 1.9, phY: 0.9,  vx0:  0.3, vy0:  0.4, brF: 0.00032, brP: 4.2 },
  { size: 345, tone: 1, x0: 0.90, y0: 0.42, freqX: 0.000480, freqY: 0.000660, phX: 3.6, phY: 2.7,  vx0: -0.2, vy0: -0.4, brF: 0.00026, brP: 5.3 },
  { size: 315, tone: 0, x0: 0.22, y0: 0.92, freqX: 0.000550, freqY: 0.000380, phX: 5.8, phY: 4.1,  vx0:  0.5, vy0: -0.3, brF: 0.00028, brP: 0.4 },
  { size: 390, tone: 3, x0: 0.68, y0: 0.88, freqX: 0.000730, freqY: 0.000590, phX: 2.4, phY: 6.1,  vx0: -0.3, vy0:  0.3, brF: 0.00019, brP: 1.6 },
];

const DERIVE           = 0.05;   // amplitude de la force sinusoïdale
const AMORTI           = 0.992;  // viscosité globale
const VITESSE_MAX      = 1.25;   // vitesse plafond (px par image de référence)
const POINTEUR_RAYON   = 260;    // rayon d'attraction du pointeur (px)
const POINTEUR_FORCE   = 0.62;
const VOISINES_RAYON   = 380;    // rayon d'attraction entre bulles (px)
const VOISINES_FORCE   = 0.012;
const REBOND_BORDS     = 0.07;
const SOUFFLE_AMP      = 0.05;   // respiration : taille ±5 %

// Ressort de parallaxe (défilement) : période ≈ 0,75 s, léger rebond
const RESSORT_K        = 0.02;
const RESSORT_C        = 0.12;
const SECOUSSE         = 0.035;  // impulsion par pixel défilé
const SECOUSSE_PAS_MAX = 120;    // un défilement est compté au plus 120 px
const DECALAGE_MAX     = 70;     // décalage de parallaxe plafonné (px)

// Étirement : 1 + min(vitesse × ETIREMENT, ETIREMENT_MAX) le long du mouvement
const ETIREMENT        = 0.09;
const ETIREMENT_MAX    = 0.28;

const TAILLE_REF       = 340;    // taille « moyenne » pour la profondeur

/** Crée l'état des bulles pour un écran donné. */
export function creerBulles(defs, largeur, hauteur) {
  return defs.map((b) => ({
    ...b,
    x: b.x0 * largeur,
    y: b.y0 * hauteur,
    vx: b.vx0,
    vy: b.vy0,
    oy: 0,          // décalage de parallaxe (px)
    voy: 0,         // vitesse du décalage
    etire: 0,       // étirement lissé (0 = rond)
    dirX: 1,        // direction lissée du mouvement (unitaire)
    dirY: 0,
    souffle: 1,
  }));
}

/**
 * Pointeur : { x, y, force } en px CSS ; force ∈ [0, 1] (0 = absent).
 * Avance la simulation de `dt` ms. Modifie `bulles` en place.
 */
export function avancerBulles(bulles, { dt, t, largeur, hauteur, pointeur = null }) {
  const n = bulles.length;
  const dtN = dt / 16;
  const amorti = Math.pow(AMORTI, dtN);
  const forcePointeur = pointeur ? pointeur.force : 0;

  for (let i = 0; i < n; i++) {
    const s = bulles[i];

    // --- Pointeur ---
    let pfx = 0, pfy = 0, freinage = 0, deriveEchelle = 1;
    if (forcePointeur > 0.001) {
      const dx = pointeur.x - s.x;
      const dy = pointeur.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1 && dist < POINTEUR_RAYON) {
        const ratio = 1 - dist / POINTEUR_RAYON;
        const force = ratio * ratio * POINTEUR_FORCE * forcePointeur;
        pfx = (dx / dist) * force;
        pfy = (dy / dist) * force;
        freinage = ratio * 0.35 * forcePointeur;
        // La dérive s'atténue près du pointeur (évite le tremblement)
        deriveEchelle = 1 - forcePointeur * ratio;
      }
    }

    const fx = Math.sin(t * s.freqX + s.phX) * DERIVE * deriveEchelle;
    const fy = Math.cos(t * s.freqY + s.phY) * DERIVE * deriveEchelle;

    // --- Attraction des 3 voisines les plus proches (balayage O(n)) ---
    let i1 = -1, i2 = -1, i3 = -1;
    let d1 = Infinity, d2 = Infinity, d3 = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const d = Math.hypot(bulles[j].x - s.x, bulles[j].y - s.y);
      if (d < d1) { d3 = d2; i3 = i2; d2 = d1; i2 = i1; d1 = d; i1 = j; }
      else if (d < d2) { d3 = d2; i3 = i2; d2 = d; i2 = j; }
      else if (d < d3) { d3 = d; i3 = j; }
    }
    let vfx = 0, vfy = 0;
    for (let k = 0; k < 3; k++) {
      // Sans tableau intermédiaire : zéro allocation par image
      const j = k === 0 ? i1 : k === 1 ? i2 : i3;
      const d = k === 0 ? d1 : k === 1 ? d2 : d3;
      if (j < 0 || d <= 1 || d >= VOISINES_RAYON) continue;
      const ratio = 1 - d / VOISINES_RAYON;
      const force = ratio * ratio * VOISINES_FORCE;
      vfx += ((bulles[j].x - s.x) / d) * force;
      vfy += ((bulles[j].y - s.y) / d) * force;
    }

    // --- Intégration ---
    s.vx = s.vx * amorti * (1 - freinage) + (fx + pfx + vfx) * dtN;
    s.vy = s.vy * amorti * (1 - freinage) + (fy + pfy + vfy) * dtN;
    const v = Math.hypot(s.vx, s.vy);
    if (v > VITESSE_MAX) { s.vx = (s.vx / v) * VITESSE_MAX; s.vy = (s.vy / v) * VITESSE_MAX; }
    s.x += s.vx * dtN;
    s.y += s.vy * dtN;

    // --- Rebond souple sur les bords ---
    const mg = s.size * 0.22;
    if (s.x < mg && s.vx < 0) s.vx += REBOND_BORDS * (1 - s.x / mg) * dtN;
    if (s.x > largeur - mg && s.vx > 0) s.vx -= REBOND_BORDS * (1 - (largeur - s.x) / mg) * dtN;
    if (s.y < mg && s.vy < 0) s.vy += REBOND_BORDS * (1 - s.y / mg) * dtN;
    if (s.y > hauteur - mg && s.vy > 0) s.vy -= REBOND_BORDS * (1 - (hauteur - s.y) / mg) * dtN;

    // --- Ressort de parallaxe (sous-pas pour rester stable si dt est grand) ---
    const pas = Math.max(1, Math.ceil(dtN));
    const h = dtN / pas;
    for (let p = 0; p < pas; p++) {
      s.voy += (-RESSORT_K * s.oy - RESSORT_C * s.voy) * h;
      s.oy += s.voy * h;
    }
    if (s.oy > DECALAGE_MAX) { s.oy = DECALAGE_MAX; s.voy = Math.min(s.voy, 0); }
    if (s.oy < -DECALAGE_MAX) { s.oy = -DECALAGE_MAX; s.voy = Math.max(s.voy, 0); }

    // --- Étirement dans le sens du mouvement apparent ---
    const ax = s.vx;
    const ay = s.vy + s.voy;
    const va = Math.hypot(ax, ay);
    const lissage = 1 - Math.pow(0.9, dtN);
    const cible = Math.min(va * ETIREMENT, ETIREMENT_MAX);
    s.etire += (cible - s.etire) * lissage;
    if (va > 0.02) {
      const nx = s.dirX + (ax / va - s.dirX) * lissage;
      const ny = s.dirY + (ay / va - s.dirY) * lissage;
      const nn = Math.hypot(nx, ny);
      if (nn > 1e-4) { s.dirX = nx / nn; s.dirY = ny / nn; }
    }

    s.souffle = 1 + Math.sin(t * s.brF + s.brP) * SOUFFLE_AMP;
  }
}

/**
 * Défilement de la page : `delta` px (positif = vers le bas). Les bulles
 * suivent un peu le contenu puis reviennent (ressort) ; les petites, plus
 * « proches », bougent davantage.
 */
export function secouerBulles(bulles, delta) {
  const d = Math.max(-SECOUSSE_PAS_MAX, Math.min(SECOUSSE_PAS_MAX, delta));
  for (const s of bulles) {
    const profondeur = TAILLE_REF / s.size;
    s.voy -= d * SECOUSSE * profondeur;
  }
}

/** Point lumineux du reflet : balayage lent autonome (Lissajous, ~1 min). */
export function positionReflet(t, largeur, hauteur) {
  return {
    x: largeur * (0.50 + 0.34 * Math.sin(t * 0.00011)),
    y: hauteur * (0.32 + 0.20 * Math.cos(t * 0.000085)),
  };
}
