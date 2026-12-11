/**
 * CourbeEvolution.jsx
 * ----------------------------------------------------------------------------
 * Courbe d'évolution d'un montant dans le temps, partagée par :
 *   - le graphique d'une enveloppe, d'une dette ou d'un compte épargne
 *     (Graphique.jsx) ;
 *   - la courbe « Patrimoine au fil du temps » (GraphesEtDettes.jsx) ;
 *   - le graphique du portefeuille (Investments.jsx).
 *
 * Ce qu'elle garantit partout :
 *   - VRAI AXE DU TEMPS : chaque point est placé à sa date. Avant, chaque
 *     mouvement était à égale distance du suivant, quel que soit l'écart.
 *   - Couleur selon le SIGNE du montant : au-dessus de zéro `couleurPositive`,
 *     en dessous `couleurNegative`. Le changement se fait pile sur zéro.
 *   - Remplissage qui suit la courbe : plus marqué loin de zéro, presque
 *     transparent contre la ligne du zéro (plus de « boîte » pâle).
 *   - Ligne du zéro bien visible dès que la courbe passe en négatif.
 *   - De l'air en haut et en bas : la courbe ne touche jamais le bord.
 *
 * La courbe reste lissée (choix du propriétaire).
 *
 * Props :
 *   donnees          — array of { date: ISO string | Date, valeur: number }
 *   tooltip          — élément Recharts <Tooltip content> (lit payload.date/valeur)
 *   couleurPositive  — défaut var(--vert)
 *   couleurNegative  — défaut var(--rouge)
 *   formatDate       — (Date) => string, pour l'axe horizontal (défaut jj/mm)
 *   formatValeur     — (nombre, décimales) => string, pour l'axe vertical
 *   largeurAxeY      — largeur réservée aux montants (px)
 *   animer           — false pour couper l'animation d'entrée
 *   pointActif       — props SVG du point affiché au survol (fusionnées)
 * ----------------------------------------------------------------------------
 */
import { useId, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  useYAxisScale,
} from 'recharts';
import { axeVertical, graduationsTemps } from '../lib/courbe';
import { formatNombre } from '../lib/formatters';

const OPACITE_LOIN = 0.2;    // remplissage loin de zéro (près des extrêmes)
const OPACITE_PRES = 0.03;   // remplissage contre la ligne du zéro

const EPAISSEUR_TRAIT = 2.5;
// Le trait est centré sur sa valeur : posé pile sur zéro, sa moitié basse
// passerait sous la limite. On descend la limite d'une demi-épaisseur (+ le
// lissage des bords) : un solde à 0 reste entièrement de la couleur positive.
const DECALAGE_ZERO_PX = EPAISSEUR_TRAIT / 2 + 0.5;

const formatDateDefaut = (d) =>
  new Intl.DateTimeFormat('fr-BE', { day: '2-digit', month: '2-digit' }).format(d);

/**
 * Dégradés du trait et du remplissage, en PIXELS (userSpaceOnUse) grâce à
 * l'échelle verticale du graphique : la limite vert/rouge tombe exactement
 * sur la ligne du zéro, quelle que soit la forme de la courbe.
 */
function DegradesSigne({ idTrait, idFond, min, max, couleurPositive, couleurNegative }) {
  const echelle = useYAxisScale();
  if (!echelle) return null;
  const yZero = echelle(0) + DECALAGE_ZERO_PX;
  // Remplissage : le plus marqué aux extrêmes de la courbe, presque
  // transparent contre le zéro.
  const yHaut = echelle(Math.max(max, 0));
  const yBas = Math.max(echelle(Math.min(min, 0)), yHaut + 1);
  const part = (y) => Math.min(1, Math.max(0, (y - yHaut) / (yBas - yHaut)));
  const z = part(yZero);
  return (
    <defs>
      <linearGradient id={idTrait} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yHaut} y2={yBas}>
        <stop offset={z} stopColor={couleurPositive} />
        <stop offset={z} stopColor={couleurNegative} />
      </linearGradient>
      <linearGradient id={idFond} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yHaut} y2={yBas}>
        <stop offset={0} stopColor={couleurPositive} stopOpacity={max > 0 ? OPACITE_LOIN : OPACITE_PRES} />
        <stop offset={z} stopColor={couleurPositive} stopOpacity={OPACITE_PRES} />
        <stop offset={z} stopColor={couleurNegative} stopOpacity={OPACITE_PRES} />
        <stop offset={1} stopColor={couleurNegative} stopOpacity={min < 0 ? OPACITE_LOIN : OPACITE_PRES} />
      </linearGradient>
    </defs>
  );
}

export default function CourbeEvolution({
  donnees = [],
  tooltip,
  couleurPositive = 'var(--vert)',
  couleurNegative = 'var(--rouge)',
  formatDate = formatDateDefaut,
  formatValeur = formatNombre,
  largeurAxeY = 44,
  animer = true,
  pointActif,
}) {
  // useId peut contenir « : » ou « « » », refusés dans url(#…).
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const idTrait = `courbe-trait-${id}`;
  const idFond = `courbe-fond-${id}`;

  const points = useMemo(
    () =>
      donnees
        .map((p) => ({ ...p, t: new Date(p.date).getTime(), valeur: Number(p.valeur) }))
        .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.valeur))
        .sort((a, b) => a.t - b.t),
    [donnees],
  );

  const valeurs = points.map((p) => p.valeur);
  const { domaine, graduations, decimales } = axeVertical(valeurs);
  const debut = points[0]?.t ?? 0;
  const fin = points[points.length - 1]?.t ?? 0;

  // Graduations du temps : jamais deux fois la même date écrite.
  const datesAxe = [];
  const libellesVus = new Set();
  for (const t of graduationsTemps(debut, fin, 4)) {
    const libelle = formatDate(new Date(t));
    if (!libellesVus.has(libelle)) {
      libellesVus.add(libelle);
      datesAxe.push(t);
    }
  }

  const max = valeurs.length ? Math.max(...valeurs) : 0;
  const min = valeurs.length ? Math.min(...valeurs) : 0;
  const passeEnNegatif = domaine[0] < 0;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
        <DegradesSigne
          idTrait={idTrait}
          idFond={idFond}
          min={min}
          max={max}
          couleurPositive={couleurPositive}
          couleurNegative={couleurNegative}
        />

        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="2 4" />

        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={[debut, fin]}
          ticks={datesAxe}
          interval={0}
          tickFormatter={(t) => formatDate(new Date(t))}
          tick={{ fontSize: 11, fill: 'var(--encre-tertiaire)' }}
          axisLine={{ stroke: 'var(--chart-axis)' }}
          tickLine={false}
          padding={{ left: 4, right: 12 }}
        />
        <YAxis
          type="number"
          domain={domaine}
          ticks={graduations}
          interval={0}
          allowDataOverflow
          tickFormatter={(v) => formatValeur(v, decimales)}
          tick={{ fontSize: 11, fill: 'var(--encre-tertiaire)' }}
          axisLine={{ stroke: 'var(--chart-axis)' }}
          tickLine={false}
          width={largeurAxeY}
        />

        {/* Ligne du zéro : la frontière entre « j'ai de l'argent » et
            « je suis à découvert ». Inutile quand elle se confond avec l'axe. */}
        {passeEnNegatif && (
          <ReferenceLine y={0} stroke="var(--encre-tertiaire)" strokeOpacity={0.55} strokeWidth={1} />
        )}

        {tooltip && <Tooltip content={tooltip} />}

        <Area
          type="monotone"
          dataKey="valeur"
          baseValue={0}
          stroke={`url(#${idTrait})`}
          strokeWidth={EPAISSEUR_TRAIT}
          fill={`url(#${idFond})`}
          dot={false}
          // Point au survol : rouge sur la partie négative, sinon couleur positive.
          activeDot={({ cx, cy, payload }) => (
            <circle
              cx={cx}
              cy={cy}
              r={5}
              fill={payload?.valeur < 0 ? couleurNegative : couleurPositive}
              stroke="var(--velin-clair)"
              strokeWidth={2}
              {...pointActif}
            />
          )}
          isAnimationActive={animer}
          animationDuration={700}
          animationEasing="ease-in-out"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
