/**
 * MetaballFond.jsx
 * ----------------------------------------------------------------------------
 * Fond « or liquide » interactif.
 *
 * Rendu :
 *   - WebGL (src/lib/metaballGl.js) : metaballs calculées dans un shader,
 *     relief bombé, lustre, reflet qui balaie l'écran, liseré de Fresnel.
 *     Jusqu'à 60 i/s, résolution réduite (fond flou par nature) et abaissée
 *     automatiquement si l'appareil peine.
 *   - Secours SVG (ancien rendu : flou + seuil « goo » + éclairage SVG) si
 *     WebGL est indisponible ou si le contexte est perdu en cours de route.
 *
 * Physique (src/lib/metaballPhysique.js) : dérive lente, bulles qui se
 * cherchent et fusionnent, attraction du pointeur (souris sur ordinateur,
 * doigt sur téléphone, qui s'éteint en douceur), parallaxe « gelée » au
 * défilement, étirement dans le sens du mouvement, respiration.
 *
 * Esthétique :
 *   - 4 tons d'or assignés par taille (grandes = profondes, petites = claires) ;
 *   - clair : mix-blend multiply → encre dorée imprimée sur le vélin ;
 *     sombre : mix-blend screen → l'or luit sur la nuit ;
 *   - vignette douce au centre (mask) pour la lisibilité du contenu ;
 *   - prefers-reduced-motion : une image fixe, aucune animation.
 *
 * Scène isolée (.metaball-scene) : NE PAS RETIRER — voir docs/verre-liquide.md,
 * règle 2 (sinon flash orange du verre liquide).
 * Fix Safari (rendu SVG) : `filter` sur div interne, `position:fixed` sur div externe.
 * ----------------------------------------------------------------------------
 */
import { useEffect, useRef, useState } from 'react';
import {
  BULLES, TONS, creerBulles, avancerBulles, secouerBulles, positionReflet,
} from '../lib/metaballPhysique.js';
import { creerRenduGl } from '../lib/metaballGl.js';

// Détection tactile — false sur ordinateur, true sur téléphone/tablette
const isTouchDevice = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
const isMouseDevice = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

// Sur téléphone : 6 bulles (écran étroit) ; ordinateur : 13
const BULLES_ACTIVES = isTouchDevice ? BULLES.slice(0, 6) : BULLES;

const HAUTEUR_REFLET = 300;   // hauteur du point lumineux (px) — taille du reflet
const BLUR_SIGMA     = isTouchDevice ? 12 : 18; // secours SVG

// WebGL : résolution de rendu (px du canvas par px CSS), abaissée si besoin
const ECHELLE_DEPART = isTouchDevice ? 0.6 : 0.75;
const ECHELLE_MIN    = 0.35;
const INTERVALLE_MIN = 10;    // ms : plafonne ~60-90 i/s sur écrans rapides
const BUDGET_SVG     = 30;    // ms : le secours SVG reste à ~30 i/s (coûteux)

// Pointeur : montée ~0,3 s, extinction ~1 s ; le doigt attire un peu moins
const FORCE_TACTILE  = 0.7;

// Vignette : bulles atténuées au centre (zone de contenu), pleines en périphérie
const VIGNETTE_MASK =
  'radial-gradient(ellipse 140% 110% at 50% 38%, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.85) 45%, #000 78%)';

// Halos d'ambiance statiques — profondeur atmosphérique
const AMBIENT_BG = `
  radial-gradient(900px 600px at 12% 8%, rgba(212,177,106,0.10), transparent 70%),
  radial-gradient(1000px 700px at 88% 92%, rgba(142,111,47,0.10), transparent 70%)
`;

/** Taille des bulles selon l'écran : plus petites sur téléphone (on les voit vivre). */
const echelleTaille = (largeur, hauteur) =>
  Math.max(0.72, Math.min(1, Math.min(largeur, hauteur) / 620));

const estSombre = () => document.documentElement.getAttribute('data-theme') === 'dark';

/** Rendu SVG de secours : une div dégradée par bulle, fusionnées par le filtre. */
function creerRenduSvg(conteneur, lireLumiere) {
  const els = BULLES_ACTIVES.map((b) => {
    const ton = TONS[b.tone];
    const el = document.createElement('div');
    el.style.cssText = `
      position: absolute; top: 0; left: 0; border-radius: 50%;
      background: radial-gradient(circle at 38% 30%,
        ${ton.hi} 0%, ${ton.base} 42%, ${ton.edge} 58%, transparent 72%);
      will-change: transform;
    `;
    conteneur.appendChild(el);
    return el;
  });
  return {
    svg: true,
    redimensionner() {},
    dessiner(bulles, { refletX, refletY }) {
      bulles.forEach((s, i) => {
        const el = els[i];
        if (!el) return;
        if (el.style.width !== `${s.size}px`) {
          el.style.width = `${s.size}px`;
          el.style.height = `${s.size}px`;
        }
        el.style.transform =
          `translate(${s.x - s.size * 0.5}px, ${s.y + s.oy - s.size * 0.5}px) scale(${s.souffle})`;
      });
      const lumiere = lireLumiere();
      if (lumiere && !isTouchDevice) {
        lumiere.setAttribute('x', refletX.toFixed(1));
        lumiere.setAttribute('y', refletY.toFixed(1));
      }
    },
    estPerdu: () => false,
    detruire() { els.forEach((el) => el.remove()); },
  };
}

export default function MetaballFond() {
  const innerRef = useRef(null);
  const lightRef = useRef(null);  // fePointLight du secours SVG
  const [modeSvg, setModeSvg] = useState(false);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;

    let largeur = window.innerWidth;
    let hauteur = window.innerHeight;
    const facteur = echelleTaille(largeur, hauteur);
    const bulles = creerBulles(
      BULLES_ACTIVES.map((b) => ({ ...b, size: b.size * facteur })),
      largeur, hauteur,
    );
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let sombre = estSombre();
    let echelle = ECHELLE_DEPART;

    // --- Choix du rendu : WebGL, sinon SVG ---
    let canvas = null;
    let rendu = null;
    const passerEnSvg = () => {
      rendu?.detruire();
      canvas?.remove();
      canvas = null;
      rendu = creerRenduSvg(inner, () => lightRef.current);
      setModeSvg(true);
    };
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; display:block;';
    inner.appendChild(canvas);
    rendu = creerRenduGl(canvas);
    if (!rendu) passerEnSvg();
    rendu.redimensionner(largeur, hauteur, echelle);

    const scene = { refletX: 0, refletY: 0, refletZ: HAUTEUR_REFLET, sombre, temps: 0 };
    const dessiner = () => rendu.dessiner(bulles, scene);

    const onContexte = (e) => { e.preventDefault(); passerEnSvg(); dessiner(); };
    canvas?.addEventListener('webglcontextlost', onContexte);

    // Changement de thème : utile au liseré (et à l'image fixe en mouvement réduit)
    const observateur = new MutationObserver(() => {
      sombre = estSombre();
      scene.sombre = sombre;
      if (reduit) dessiner();
    });
    observateur.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const onResize = () => {
      largeur = window.innerWidth;
      hauteur = window.innerHeight;
      rendu.redimensionner(largeur, hauteur, echelle);
      if (reduit) dessiner();
    };
    window.addEventListener('resize', onResize, { passive: true });

    // --- Mouvement réduit : une image fixe, reflet aligné sur le haut-gauche ---
    if (reduit) {
      scene.refletX = largeur * 0.38;
      scene.refletY = hauteur * 0.30;
      dessiner();
      return () => {
        observateur.disconnect();
        window.removeEventListener('resize', onResize);
        canvas?.removeEventListener('webglcontextlost', onContexte);
        rendu.detruire();
        canvas?.remove();
      };
    }

    // --- Pointeur (souris ou doigt) ---
    const pointeur = { x: -1000, y: -1000, force: 0, actif: false, poids: 1 };
    const onPointerMove = (e) => {
      pointeur.x = e.clientX; pointeur.y = e.clientY;
      pointeur.actif = true; pointeur.poids = 1;
    };
    const onMouseOut = (e) => { if (!e.relatedTarget) pointeur.actif = false; };
    const onTouch = (e) => {
      const t = e.touches[0];
      if (!t) return;
      pointeur.x = t.clientX; pointeur.y = t.clientY;
      pointeur.actif = true; pointeur.poids = FORCE_TACTILE;
    };
    const onTouchEnd = (e) => { if (e.touches.length === 0) pointeur.actif = false; };
    const onBlur = () => { pointeur.actif = false; };
    if (isMouseDevice) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      document.addEventListener('mouseout', onMouseOut, { passive: true });
    }
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('blur', onBlur);

    // --- Défilement : cumulé puis appliqué une fois par image ---
    let dernierScroll = window.scrollY;
    let scrollCumule = 0;
    const onScroll = () => {
      scrollCumule += window.scrollY - dernierScroll;
      dernierScroll = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    // --- Boucle ---
    const pointeurPhysique = { x: 0, y: 0, force: 0 };
    let t = 0;
    let dernier = 0;
    let rafId;
    // Qualité adaptative : moyenne des intervalles sur ~90 images
    let sommeIntervalles = 0;
    let nbIntervalles = 0;

    function tick(ts) {
      rafId = requestAnimationFrame(tick);
      const budget = rendu.svg ? BUDGET_SVG : INTERVALLE_MIN;
      if (dernier && ts - dernier < budget) return;
      const ecart = dernier ? ts - dernier : 16;
      const dt = Math.min(ecart, 50);
      dernier = ts;
      t += dt;
      const dtN = dt / 16;

      // Qualité : si l'on tourne sous ~40 i/s, on réduit la résolution
      if (!rendu.svg && ecart < 100) {
        sommeIntervalles += ecart;
        nbIntervalles += 1;
        if (nbIntervalles >= 90) {
          if (sommeIntervalles / nbIntervalles > 25 && echelle > ECHELLE_MIN) {
            echelle = Math.max(ECHELLE_MIN, echelle - 0.15);
            rendu.redimensionner(largeur, hauteur, echelle);
          }
          sommeIntervalles = 0;
          nbIntervalles = 0;
        }
      }

      // Pointeur : force lissée (apparition douce, extinction lente)
      const cible = pointeur.actif ? pointeur.poids : 0;
      const vitesse = pointeur.actif ? 0.12 : 0.045;
      pointeur.force += (cible - pointeur.force) * (1 - Math.pow(1 - vitesse, dtN));
      pointeurPhysique.x = pointeur.x;
      pointeurPhysique.y = pointeur.y;
      pointeurPhysique.force = pointeur.force;

      if (scrollCumule !== 0) {
        secouerBulles(bulles, scrollCumule);
        scrollCumule = 0;
      }

      avancerBulles(bulles, { dt, t, largeur, hauteur, pointeur: pointeurPhysique });

      const reflet = positionReflet(t, largeur, hauteur);
      scene.refletX = reflet.x;
      scene.refletY = reflet.y;
      scene.temps = t;
      dessiner();
    }
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      observateur.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseout', onMouseOut);
      window.removeEventListener('touchstart', onTouch);
      window.removeEventListener('touchmove', onTouch);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('scroll', onScroll);
      canvas?.removeEventListener('webglcontextlost', onContexte);
      rendu.detruire();
      canvas?.remove();
    };
  }, []);

  return (
    <>
      {/*
        Blend adaptatif au thème :
        - clair  : multiply → l'or s'imprègne du vélin et de son grain (encre dorée)
        - sombre : screen   → l'or devient lumière sur la nuit
      */}
      <style>{`
        .metaball-scene { background-color: var(--velin); background-image: var(--grain-overlay); }
        .metaball-fond { mix-blend-mode: multiply; }
        [data-theme="dark"] .metaball-fond { mix-blend-mode: screen; }
        .metaball-fond-inner { opacity: 0.42; }
        [data-theme="dark"] .metaball-fond-inner { opacity: 0.50; }
      `}</style>

      {modeSvg && (
        <svg
          aria-hidden="true"
          style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
        >
          <defs>
            <filter
              id="metaball-fond"
              colorInterpolationFilters="sRGB"
              x="-10%" y="-10%" width="120%" height="120%"
            >
              {/* 1. Goo — fusion des bulles */}
              <feGaussianBlur in="SourceGraphic" stdDeviation={BLUR_SIGMA} result="blur" />
              <feColorMatrix
                in="blur"
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -8"
                result="goo"
              />
              {/* 2-4. Éclairage 3D — ordinateur uniquement (trop coûteux sur mobile) */}
              {!isTouchDevice && (<>
                <feDiffuseLighting
                  in="blur" surfaceScale="6" diffuseConstant="1.18"
                  lightingColor="#FFF4DC" result="diffuse"
                >
                  <feDistantLight azimuth="225" elevation="55" />
                </feDiffuseLighting>
                <feComposite
                  in="diffuse" in2="goo"
                  operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="lit"
                />
                <feSpecularLighting
                  in="blur" surfaceScale="6" specularConstant="0.85"
                  specularExponent="55" lightingColor="#FFF7DD" result="glint"
                >
                  <fePointLight ref={lightRef} x="-9999" y="-9999" z={HAUTEUR_REFLET} />
                </feSpecularLighting>
                <feComposite in="glint" in2="goo" operator="in" result="glintClip" />
                <feComposite
                  in="glintClip" in2="lit"
                  operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="metal"
                />
                <feColorMatrix in="metal" type="saturate" values="1.55" />
              </>)}
              {isTouchDevice && <feColorMatrix in="goo" type="saturate" values="1.55" />}
            </filter>
          </defs>
        </svg>
      )}

      {/*
        Scène isolée : le vélin (+ grain, comme <body>) est repeint ici et le
        blend multiply/screen se calcule DANS ce groupe. Sans ça, Chrome
        donne parfois au verre liquide (backdrop-filter) l'or brut, non
        fusionné — dès qu'une opacité s'anime ailleurs (fondu de page,
        rechargement) — d'où un flash orange sur la capsule des sous-onglets.
      */}
      <div
        aria-hidden="true"
        className="metaball-scene"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          isolation: 'isolate',
        }}
      >
        <div
          aria-hidden="true"
          className="metaball-fond"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
            WebkitMaskImage: VIGNETTE_MASK,
            maskImage: VIGNETTE_MASK,
          }}
        >
          {/* Halos d'ambiance — nappes statiques très douces */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', inset: 0, background: AMBIENT_BG }}
          />
          <div
            ref={innerRef}
            className="metaball-fond-inner"
            style={{
              position: 'absolute',
              inset: 0,
              filter: modeSvg ? 'url(#metaball-fond)' : undefined,
            }}
          />
        </div>
      </div>
    </>
  );
}
