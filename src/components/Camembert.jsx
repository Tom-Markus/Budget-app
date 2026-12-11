/**
 * Camembert.jsx
 * ----------------------------------------------------------------------------
 * Camembert de la répartition actuelle des fonds entre les enveloppes
 * principales. Affiché en haut de la page Graphes & Dettes.
 *
 * Caractéristiques :
 *   - Très lisible, légende claire
 *   - Couleurs : palette noble qui évite les collisions trading
 *   - Tooltip au hover/tap (Recharts)
 *   - Anneau rouge fin À L'EXTÉRIEUR du donut pour les enveloppes en
 *     négatif : une part négative ne se dessine pas, mais le découvert ne
 *     doit pas disparaître pour autant. Part de midi, tourne vers la droite,
 *     même échelle que les parts. Le total au centre reste la somme des
 *     parts (choix du propriétaire).
 *
 * Props :
 *   donnees — array of { nom: string, valeur: number }
 *   decouverts — optional array of { nom: string, valeur: number < 0 }
 *   couleurs — optional array of colors (hex ou var(--…))
 *
 * Lib : Recharts
 * ----------------------------------------------------------------------------
 */
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import OdometerCounter from './OdometerCounter';
import { formatEuros } from '../lib/formatters';
import { arcsDecouverts } from '../lib/calculs';

// Palette noble — 8 teintes distinctes sur le cercle chromatique. Évite vert
// vif/rouge pour ne pas créer de confusion avec les codes trading. Valeurs dans
// tokens.css (--camembert-1…8), éclaircies en thème sombre pour rester lisibles.
const PALETTE_DEFAUT = Array.from({ length: 8 }, (_, i) => `var(--camembert-${i + 1})`);

/** Bulle d'info commune aux parts (via Recharts) et à l'anneau des découverts. */
function BulleCamembert({ nom, children }) {
  return (
    <div
      className="px-3 py-2 rounded-md whitespace-nowrap"
      style={{
        background: 'var(--velin-clair)',
        boxShadow: 'var(--shadow-md)',
        border: '1px solid var(--border-doux)',
      }}
    >
      <div className="font-serif italic text-sm text-encre">{nom}</div>
      {children}
    </div>
  );
}

function CustomTooltipCamembert({ active, payload }) {
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  return (
    <BulleCamembert nom={d.nom}>
      <div className="font-sans font-medium text-encre tabular-nums mt-0.5">
        {formatEuros(d.valeur)}
      </div>
      <div className="t-meta tabular-nums mt-0.5">
        {(d.pourcentage * 100).toFixed(1)}%
      </div>
    </BulleCamembert>
  );
}

// --- Anneau des découverts -------------------------------------------------
// Dessiné à la main (SVG) : Recharts ne permet ni bouts arrondis ni longueur
// exacte. Le carré de 270 px est centré sur le donut (même centre que le Pie).
const TAILLE_ANNEAU = 270;
const CENTRE = TAILLE_ANNEAU / 2;
const RAYON_ANNEAU = 109;   // donut : 100 px → 7-8 px d'air entre les deux
const EPAISSEUR = 2.5;      // fin et discret
const ZONE_TOUCHER = 16;    // bande invisible, plus large, pour viser au doigt
const ECART_JOINTURE = 1;   // px retirés de chaque côté entre deux arcs voisins

const enRadians = (deg) => (deg * Math.PI) / 180;

/** Point du cercle à `deg` degrés depuis midi, sens des aiguilles d'une montre. */
function point(deg, rayon = RAYON_ANNEAU) {
  const a = enRadians(deg);
  return { x: CENTRE + rayon * Math.sin(a), y: CENTRE - rayon * Math.cos(a) };
}

/** Tracé SVG d'un arc (un tour complet est coupé en deux demi-arcs). */
function trace(debut, fin) {
  if (fin - debut >= 359.999) return `${trace(debut, debut + 180)} ${trace(debut + 180, debut + 359.99)}`;
  const p1 = point(debut);
  const p2 = point(fin);
  const grandArc = fin - debut > 180 ? 1 : 0;
  return `M ${p1.x} ${p1.y} A ${RAYON_ANNEAU} ${RAYON_ANNEAU} 0 ${grandArc} 1 ${p2.x} ${p2.y}`;
}

function AnneauDecouverts({ arcs }) {
  const reduit = useReducedMotion();
  const [actif, setActif] = useState(null);
  const refSvg = useRef(null);

  // Au doigt : un appui ailleurs referme la bulle.
  useEffect(() => {
    if (actif === null) return;
    const fermer = (e) => {
      if (!refSvg.current?.contains(e.target)) setActif(null);
    };
    document.addEventListener('pointerdown', fermer);
    return () => document.removeEventListener('pointerdown', fermer);
  }, [actif]);

  // Un bout arrondi dépasse de la moitié de l'épaisseur : on le compense
  // pour que la longueur VUE soit exactement la longueur proportionnelle.
  const degParPx = 180 / (Math.PI * RAYON_ANNEAU);
  const retraitBout = (EPAISSEUR / 2) * degParPx;
  const retraitJointure = ECART_JOINTURE * degParPx;

  const arcActif = actif !== null ? arcs[actif] : null;
  let bulle = null;
  if (arcActif) {
    // Bulle posée juste à l'intérieur de l'anneau, orientée vers le centre :
    // elle ne déborde jamais de la carte, même sur téléphone.
    const milieu = (arcActif.debut + arcActif.fin) / 2;
    const { x, y } = point(milieu, RAYON_ANNEAU - 12);
    const sin = Math.sin(enRadians(milieu));
    const cos = Math.cos(enRadians(milieu));
    const tx = sin > 0.3 ? '-100%' : sin < -0.3 ? '0%' : '-50%';
    const ty = cos > 0.3 ? '0%' : cos < -0.3 ? '-100%' : '-50%';
    bulle = (
      <div
        className="absolute pointer-events-none"
        style={{ left: x, top: y, transform: `translate(${tx}, ${ty})`, zIndex: 10 }}
      >
        <BulleCamembert nom={arcActif.nom}>
          <div className="font-sans font-medium tabular-nums mt-0.5" style={{ color: 'var(--rouge)' }}>
            {formatEuros(arcActif.solde)}
          </div>
          <div className="t-meta mt-0.5">En négatif</div>
        </BulleCamembert>
      </div>
    );
  }

  return (
    // Décoratif pour les lecteurs d'écran : la légende donne les mêmes
    // montants en texte.
    <div
      className="absolute left-1/2 top-1/2 pointer-events-none"
      style={{ width: TAILLE_ANNEAU, height: TAILLE_ANNEAU, transform: 'translate(-50%, -50%)' }}
    >
      <svg
        ref={refSvg}
        width={TAILLE_ANNEAU}
        height={TAILLE_ANNEAU}
        viewBox={`0 0 ${TAILLE_ANNEAU} ${TAILLE_ANNEAU}`}
        overflow="visible"
        aria-hidden="true"
      >
        {arcs.map((arc, i) => {
          const debut = arc.debut + retraitBout + (i > 0 ? retraitJointure : 0);
          const fin = arc.fin - retraitBout - (i < arcs.length - 1 ? retraitJointure : 0);
          const estPoint = fin <= debut; // découvert minuscule : un simple point
          const milieu = (arc.debut + arc.fin) / 2;
          const p = point(milieu);
          const ouvrir = () => setActif(i);
          const fermer = () => setActif((a) => (a === i ? null : a));
          return (
            <g key={`${arc.nom}-${i}`}>
              {estPoint ? (
                <motion.circle
                  cx={p.x}
                  cy={p.y}
                  r={EPAISSEUR / 2}
                  fill="var(--rouge)"
                  initial={reduit ? false : { opacity: 0 }}
                  animate={{ opacity: 0.85 }}
                  transition={{ delay: 0.35, duration: 0.3 }}
                />
              ) : (
                // Se dessine de midi vers la droite, à la suite des parts.
                <motion.path
                  d={trace(debut, fin)}
                  fill="none"
                  stroke="var(--rouge)"
                  strokeWidth={EPAISSEUR}
                  strokeLinecap="round"
                  initial={reduit ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: actif === i ? 1 : 0.85 }}
                  transition={{
                    pathLength: { delay: 0.35 + i * 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] },
                    opacity: { duration: 0.2 },
                  }}
                />
              )}
              <path
                d={trace(arc.debut, Math.max(arc.fin, arc.debut + 4))}
                fill="none"
                stroke="transparent"
                strokeWidth={ZONE_TOUCHER}
                style={{ pointerEvents: 'stroke' }}
                onPointerEnter={(e) => e.pointerType === 'mouse' && ouvrir()}
                onPointerLeave={(e) => e.pointerType === 'mouse' && fermer()}
                onClick={() => setActif((a) => (a === i ? null : i))}
              />
            </g>
          );
        })}
      </svg>
      {bulle}
    </div>
  );
}

function CustomLegend({ payload }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 justify-center mt-3 px-2">
      {payload.map((entry, i) => (
        <li key={i} className="flex items-center gap-2">
          {/* Découvert : pastille creuse, comme l'anneau qu'elle légende. */}
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={entry.anneau
              ? { border: `2px solid ${entry.color}` }
              : { background: entry.color }}
            aria-hidden="true"
          />
          <span className="text-xs text-encre-secondaire">
            {entry.value}
            {entry.anneau && (
              <span className="tabular-nums" style={{ color: 'var(--rouge)' }}>
                {' '}{formatEuros(entry.solde)}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Camembert({ donnees = [], decouverts = [], couleurs = PALETTE_DEFAUT }) {
  const total = donnees.reduce((acc, d) => acc + d.valeur, 0);
  const donneesAvecPourcentage = donnees.map((d) => ({
    ...d,
    pourcentage: total > 0 ? d.valeur / total : 0,
  }));
  const arcs = arcsDecouverts(decouverts, total);

  return (
    <div className="w-full">
      <div className="relative" style={{ height: 270 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={donneesAvecPourcentage}
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={100}
              paddingAngle={1.5}
              dataKey="valeur"
              nameKey="nom"
              stroke="var(--velin-clair)"
              strokeWidth={2}
              animationDuration={700}
            >
              {donneesAvecPourcentage.map((entry, i) => (
                <Cell
                  key={`cell-${i}`}
                  fill={couleurs[i % couleurs.length]}
                />
              ))}
            </Pie>
            {/* zIndex : la bulle passe au-dessus du total centré (sinon le
                « 900,00 € » du centre recouvrait son texte). */}
            <Tooltip content={<CustomTooltipCamembert />} wrapperStyle={{ zIndex: 10 }} />
          </PieChart>
        </ResponsiveContainer>

        {/* Total centré dans le donut via position absolute */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-1">
          <p className="t-label-noble">Total</p>
          {/* Le trou du donut fait 110 px : au-delà de 9 999,99 €, taille
              réduite pour que le total ne déborde pas sur l'anneau. */}
          <OdometerCounter value={total} color="neutre" size={Math.abs(total) >= 10_000 ? 'sm' : 'md'} />
        </div>

        {arcs.length > 0 && <AnneauDecouverts arcs={arcs} />}
      </div>

      {/* Légende externe */}
      <CustomLegend
        payload={[
          ...donneesAvecPourcentage.map((d, i) => ({
            value: d.nom,
            color: couleurs[i % couleurs.length],
          })),
          // Les découverts aussi dans la légende : l'anneau est fin, la
          // légende garantit qu'on lit le montant sans viser l'arc au doigt.
          ...arcs.map((a) => ({
            value: a.nom,
            color: 'var(--rouge)',
            anneau: true,
            solde: a.solde,
          })),
        ]}
      />
    </div>
  );
}
