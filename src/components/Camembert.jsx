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
 *   - Anneau rouge À L'EXTÉRIEUR du donut pour les enveloppes en négatif :
 *     une part négative ne se dessine pas, mais le découvert ne doit pas
 *     disparaître pour autant. Même échelle que les parts. Le total au centre
 *     reste la somme des parts (choix du propriétaire).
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
import { useReducedMotion } from 'framer-motion';
import OdometerCounter from './OdometerCounter';
import { formatEuros } from '../lib/formatters';
import { donneesAnneauDecouverts } from '../lib/calculs';

// Palette noble — 8 teintes distinctes sur le cercle chromatique. Évite vert
// vif/rouge pour ne pas créer de confusion avec les codes trading. Valeurs dans
// tokens.css (--camembert-1…8), éclaircies en thème sombre pour rester lisibles.
const PALETTE_DEFAUT = Array.from({ length: 8 }, (_, i) => `var(--camembert-${i + 1})`);

function CustomTooltipCamembert({ active, payload }) {
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  // Arc invisible qui complète l'anneau : aucune info à montrer.
  if (d.vide) return null;
  const estDecouvert = d.solde < 0;
  return (
    <div
      className="px-3 py-2 rounded-md"
      style={{
        background: 'var(--velin-clair)',
        boxShadow: 'var(--shadow-md)',
        border: '1px solid var(--border-doux)',
      }}
    >
      <div className="font-serif italic text-sm text-encre">{d.nom}</div>
      {estDecouvert ? (
        <>
          <div className="font-sans font-medium tabular-nums mt-0.5" style={{ color: 'var(--rouge)' }}>
            {formatEuros(d.solde)}
          </div>
          <div className="t-meta mt-0.5">En négatif</div>
        </>
      ) : (
        <>
          <div className="font-sans font-medium text-encre tabular-nums mt-0.5">
            {formatEuros(d.valeur)}
          </div>
          <div className="t-meta tabular-nums mt-0.5">
            {(d.pourcentage * 100).toFixed(1)}%
          </div>
        </>
      )}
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
  const reduireAnimations = useReducedMotion();
  const total = donnees.reduce((acc, d) => acc + d.valeur, 0);
  const donneesAvecPourcentage = donnees.map((d) => ({
    ...d,
    pourcentage: total > 0 ? d.valeur / total : 0,
  }));
  const anneau = donneesAnneauDecouverts(decouverts, total);
  const arcsDecouverts = anneau.filter((a) => !a.vide);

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
            {anneau.length > 0 && (
              // Anneau des découverts, posé à l'extérieur du donut (même
              // angle de départ et même sens que les parts).
              <Pie
                data={anneau}
                cx="50%"
                cy="50%"
                innerRadius={106}
                outerRadius={116}
                dataKey="valeur"
                nameKey="nom"
                strokeWidth={0}
                isAnimationActive={!reduireAnimations}
                animationDuration={700}
              >
                {anneau.map((entry, i) => (
                  <Cell
                    key={`decouvert-${i}`}
                    fill={entry.vide ? 'transparent' : 'var(--rouge)'}
                    // Sépare deux découverts voisins, comme les parts.
                    stroke={entry.vide ? 'none' : 'var(--velin-clair)'}
                    strokeWidth={entry.vide ? 0 : 2}
                  />
                ))}
              </Pie>
            )}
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
          ...arcsDecouverts.map((a) => ({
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
