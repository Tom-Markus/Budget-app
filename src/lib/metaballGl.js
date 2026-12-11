/**
 * metaballGl.js
 * ----------------------------------------------------------------------------
 * Rendu WebGL du fond « or liquide » : les bulles sont calculées pixel par
 * pixel dans un fragment shader (vraies metaballs), au lieu d'un filtre SVG
 * flou + seuil. Avantages : bords nets et lissés, relief en vraie précision
 * flottante (plus de « marches » dans les dégradés), reflet propre, et 60 i/s
 * pour un coût GPU minime.
 *
 * Champ : noyau de Wyvill f = (1 − d²/R²)³ (support fini → seules les bulles
 * proches fusionnent). Le contour est l'isoligne f = SEUIL.
 * Relief : dôme h = √(f − SEUIL) (bord bombé comme une goutte), normale tirée
 * du gradient analytique du champ.
 * Éclairage (repère y vers le bas, z vers l'œil) :
 *   - diffuse haut-gauche (comme l'ancien feDistantLight 225° / 55°) ;
 *   - lustre large + reflet net d'un point lumineux qui balaie l'écran ;
 *   - liseré de Fresnel : plus sombre en clair (encre), lumineux en sombre.
 * Sortie en alpha prémultiplié ; le canvas garde le mix-blend du conteneur.
 *
 * `creerRenduGl` renvoie null si WebGL est indisponible (le composant bascule
 * alors sur le rendu SVG de secours).
 * ----------------------------------------------------------------------------
 */
import { TONS } from './metaballPhysique.js';

export const MAX_BULLES = 16;
const SEUIL = 0.2;
// Rayon visible d'une bulle seule = RAYON_VISIBLE × taille
const RAYON_VISIBLE = 0.35;
// Rapport rayon visible / rayon du noyau : (1 − d²/R²)³ = SEUIL
const CONTOUR = Math.sqrt(1 - Math.cbrt(SEUIL));
// Plafond de pixels rendus (écrans très grands)
const PIXELS_MAX = 1_400_000;

const vec3 = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => (v / 255).toFixed(4);
  return `vec3(${c((n >> 16) & 255)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
};

// Fonctions de ton générées depuis TONS (une seule source pour les couleurs)
const fonctionTon = (nom, cle) => `
vec3 ${nom}(float t) {
  if (t < 0.5) return ${vec3(TONS[0][cle])};
  if (t < 1.5) return ${vec3(TONS[1][cle])};
  if (t < 2.5) return ${vec3(TONS[2][cle])};
  return ${vec3(TONS[3][cle])};
}`;

const SOMMETS = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENTS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define MAX_BULLES ${MAX_BULLES}

uniform vec2  u_resolution; // taille du canvas (px du canvas)
uniform float u_echelle;    // px du canvas par px CSS
uniform vec4  u_b[MAX_BULLES]; // x, y (px CSS), rayon du noyau, ton
uniform vec4  u_d[MAX_BULLES]; // direction (unitaire), étirement, -
uniform int   u_n;
uniform vec3  u_reflet;     // point lumineux (px CSS, hauteur)
uniform float u_sombre;     // 0 = clair, 1 = sombre
uniform float u_temps;      // ms (ondulation de surface)

const float SEUIL = ${SEUIL.toFixed(3)};
const float PENTE = 15.0;      // bombé du dôme
const float HALO = 0.10;       // voile doré autour des bulles
// Couleurs réglées par mesure sur l'or du site (--or #B8954A : teinte 41°)
const float SAT_CLAIR = 1.9;   // clair : or franc plutôt que beige pâle
const float SAT_SOMBRE = 1.6;
const float ONDULATION = 0.07;

${fonctionTon('tonCorps', 'base')}
${fonctionTon('tonReflet', 'hi')}

void main() {
  // Position en px CSS, y vers le bas (comme la physique)
  vec2 p = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y) / u_echelle;

  float champ = 0.0;
  vec2 grad = vec2(0.0);
  vec3 corps = vec3(0.0);
  vec3 reflet = vec3(0.0);

  for (int i = 0; i < MAX_BULLES; i++) {
    if (i >= u_n) break;
    vec4 b = u_b[i];
    vec4 d = u_d[i];
    vec2 q = p - b.xy;
    // Repère de la bulle : a le long du mouvement, c en travers.
    // Étirée de s le long, amincie de 1/√s en travers (aire conservée).
    float a = dot(q, d.xy);
    float c = q.x * d.y - q.y * d.x;
    float s = 1.0 + d.z;
    float inv = 1.0 / (b.z * b.z);
    float r2 = (a * a / (s * s) + c * c * s) * inv;
    if (r2 < 1.0) {
      float u = 1.0 - r2;
      float f = u * u * u;
      champ += f;
      vec2 dr2 = 2.0 * inv * (a / (s * s) * d.xy + c * s * vec2(d.y, -d.x));
      grad -= 3.0 * u * u * dr2;
      corps += f * tonCorps(b.w);
      reflet += f * tonReflet(b.w);
    }
  }

  if (champ < 0.001) { gl_FragColor = vec4(0.0); return; }

  vec3 cCorps = corps / champ;
  vec3 cReflet = reflet / champ;

  // Bord lissé sur ~1 px du canvas (largeur tirée du gradient)
  float largeur = max(length(grad) / u_echelle * 1.1, 1e-4);
  float coeur = smoothstep(SEUIL - largeur, SEUIL + largeur, champ);
  float halo = smoothstep(0.0, SEUIL, champ);
  halo = halo * halo * HALO;

  // Dôme : h = √(champ − SEUIL) → normale depuis le gradient
  float k = PENTE * 0.5 / sqrt(max(champ - SEUIL, 0.0) + 0.004);
  vec3 n = normalize(vec3(-grad * k, 1.0));
  // Ondulation lente de la surface (métal en fusion), surtout sur le plat
  vec2 onde = vec2(
    sin(p.y * 0.012 + p.x * 0.004 + u_temps * 0.00055),
    cos(p.x * 0.010 - p.y * 0.005 - u_temps * 0.00047)
  );
  n = normalize(n + vec3(onde * ONDULATION * n.z, 0.0));

  const vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(-0.55, -0.62, 0.78));
  float diffuse = max(dot(n, L), 0.0);
  float lustre = pow(max(dot(n, normalize(L + V)), 0.0), 26.0);
  vec3 Lp = normalize(vec3(u_reflet.xy - p, u_reflet.z));
  float eclat = pow(max(dot(n, normalize(Lp + V)), 0.0), 110.0);
  float fresnel = pow(1.0 - n.z, 2.2);

  // 1. Corps ombré (corps → reflet selon la lumière), liseré, saturation
  vec3 col = mix(cCorps * 0.74, cReflet * 1.07, smoothstep(0.45, 1.0, diffuse));
  vec3 lisere = mix(cCorps * 0.66, cReflet * vec3(1.22, 1.08, 0.8), u_sombre);
  col = mix(col, lisere, fresnel * 0.5);
  // Sombre : en « screen » sur la nuit, le bleu du fond ternit l'or. On retire
  // du bleu pour viser un or ancien (≈ 36°) : plus jaune, il vire à l'olive ;
  // plus rouge, au cuivre.
  col = mix(col, col * vec3(1.07, 0.96, 0.64), u_sombre);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = max(mix(vec3(lum), col, mix(SAT_CLAIR, SAT_SOMBRE, u_sombre)), 0.0);

  // 2. Reflets ajoutés APRÈS la saturation : crème en clair, or chaud en sombre
  vec3 teinteReflet = mix(vec3(1.0, 0.965, 0.87), vec3(1.0, 0.82, 0.46), u_sombre);
  col += teinteReflet * (lustre * 0.28 + eclat * 0.8) * mix(1.0, 1.4, u_sombre);

  // 3. Dépassements : en clair on écrête (le reflet « perce » l'encre jusqu'au
  // blanc) ; en sombre on compresse en gardant la teinte (sinon R et G
  // saturent ensemble → jaune pur → vert olive sur la nuit)
  float pic = max(col.r, max(col.g, col.b));
  col = mix(min(col, vec3(1.0)), col / max(pic, 1.0), u_sombre);

  // « Over » en alpha prémultiplié : cœur éclairé sur halo uni
  vec3 sortie = col * coeur + cCorps * halo * (1.0 - coeur);
  float alpha = coeur + halo * (1.0 - coeur);
  gl_FragColor = vec4(sortie, alpha);
}
`;

function compiler(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    if (import.meta.env?.DEV) console.warn('[MetaballFond] shader :', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Crée le rendu WebGL dans `canvas`. Renvoie null si WebGL est indisponible.
 * API : redimensionner(largeur, hauteur, echelle), dessiner(bulles, scene),
 *       echelle(), estPerdu(), detruire().
 */
export function creerRenduGl(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }
  if (!gl) return null;

  const vs = compiler(gl, gl.VERTEX_SHADER, SOMMETS);
  const fs = compiler(gl, gl.FRAGMENT_SHADER, FRAGMENTS);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    if (import.meta.env?.DEV) console.warn('[MetaballFond] programme :', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);

  // Un seul triangle qui couvre tout l'écran
  const tampon = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tampon);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = {
    resolution: gl.getUniformLocation(prog, 'u_resolution'),
    echelle: gl.getUniformLocation(prog, 'u_echelle'),
    b: gl.getUniformLocation(prog, 'u_b'),
    d: gl.getUniformLocation(prog, 'u_d'),
    n: gl.getUniformLocation(prog, 'u_n'),
    reflet: gl.getUniformLocation(prog, 'u_reflet'),
    sombre: gl.getUniformLocation(prog, 'u_sombre'),
    temps: gl.getUniformLocation(prog, 'u_temps'),
  };
  const donneesB = new Float32Array(MAX_BULLES * 4);
  const donneesD = new Float32Array(MAX_BULLES * 4);
  let echelleReelle = 1;

  gl.disable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);

  return {
    redimensionner(largeur, hauteur, echelle) {
      echelleReelle = Math.min(echelle, Math.sqrt(PIXELS_MAX / Math.max(1, largeur * hauteur)));
      const l = Math.max(1, Math.round(largeur * echelleReelle));
      const h = Math.max(1, Math.round(hauteur * echelleReelle));
      if (canvas.width !== l) canvas.width = l;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, l, h);
      gl.uniform2f(u.resolution, l, h);
      // Échelle effective (l'arrondi peut la modifier très légèrement)
      gl.uniform1f(u.echelle, l / Math.max(1, largeur));
    },
    dessiner(bulles, { refletX, refletY, refletZ, sombre, temps = 0 }) {
      const n = Math.min(bulles.length, MAX_BULLES);
      for (let i = 0; i < n; i++) {
        const s = bulles[i];
        const o = i * 4;
        donneesB[o] = s.x;
        donneesB[o + 1] = s.y;
        donneesB[o + 2] = (s.size * RAYON_VISIBLE * s.souffle) / CONTOUR;
        donneesB[o + 3] = s.tone;
        donneesD[o] = s.dirX;
        donneesD[o + 1] = s.dirY;
        donneesD[o + 2] = s.etire;
        donneesD[o + 3] = 0;
      }
      gl.uniform4fv(u.b, donneesB);
      gl.uniform4fv(u.d, donneesD);
      gl.uniform1i(u.n, n);
      gl.uniform3f(u.reflet, refletX, refletY, refletZ);
      gl.uniform1f(u.sombre, sombre ? 1 : 0);
      gl.uniform1f(u.temps, temps % 1e7);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    echelle: () => echelleReelle,
    estPerdu: () => gl.isContextLost(),
    detruire() {
      gl.deleteBuffer(tampon);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      // Libère le contexte tout de suite (le navigateur en limite le nombre)
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
