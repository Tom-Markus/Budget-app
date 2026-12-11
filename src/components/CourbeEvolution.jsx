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
 *   - TRAIT selon le SENS : vert quand la courbe monte, rouge quand elle
 *     descend, neutre quand elle reste plate, avec un fondu entre les deux,
 *     centré sur le sommet ou le creux.
 *   - REMPLISSAGE selon le SIGNE : `couleurPositive` au-dessus de zéro,
 *     `couleurNegative` en dessous, limite pile sur zéro. Plus marqué loin
 *     de zéro, presque transparent contre la ligne du zéro.
 *   - Ligne du zéro bien visible dès que la courbe passe en négatif.
 *   - De l'air en haut et en bas : la courbe ne touche jamais le bord.
 *
 * La courbe reste lissée (choix du propriétaire).
 *
 * Props :
 *   donnees          — array of { date: ISO string | Date, valeur: number }
 *   tooltip          — élément Recharts <Tooltip content> (lit payload.date/valeur)
 *   couleurPositive  — remplissage au-dessus de zéro, défaut var(--vert)
 *   couleurNegative  — remplissage en dessous de zéro, défaut var(--rouge)
 *   couleurHausse    — trait qui monte, défaut var(--vert)
 *   couleurBaisse    — trait qui descend, défaut var(--rouge)
 *   couleurStable    — trait plat, défaut var(--encre-tertiaire)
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
  useXAxisScale,
  useYAxisScale,
} from 'recharts';
import { axeVertical, graduationsTemps, sensTroncons, arretsFondu } from '../lib/courbe';
import { formatNombre } from '../lib/formatters';

const OPACITE_LOIN = 0.2;    // remplissage loin de zéro (près des extrêmes)
const OPACITE_PRES = 0.03;   // remplissage contre la ligne du zéro

const EPAISSEUR_TRAIT = 2.5;
const LARGEUR_FONDU = 28;    // px pour passer du vert au rouge (et inversement)

// Un fondu direct vert → rouge passe par un brun terne (mélange en sRGB).
// Mélangé en OKLCH (comme l'œil perçoit les couleurs), il passe par un ambre
// lumineux. Navigateur trop ancien pour color-mix : fondu direct.
const MELANGE_OKLCH =
  typeof CSS !== 'undefined' && CSS.supports?.('color', 'color-mix(in oklch, red 50%, blue)');
const ETAPES_FONDU = [0.25, 0.5, 0.75];

/** Arrêts du trait, avec étapes intermédiaires mélangées dans chaque fondu. */
function arretsAvecMelange(arrets, couleurs) {
  const out = [];
  arrets.forEach((a, i) => {
    const couleur = couleurs[a.sens];
    const prec = arrets[i - 1];
    if (MELANGE_OKLCH && prec && prec.sens !== a.sens && a.offset > prec.offset) {
      for (const e of ETAPES_FONDU) {
        out.push({
          offset: prec.offset + (a.offset - prec.offset) * e,
          couleur: `color-mix(in oklch, ${couleurs[prec.sens]} ${Math.round((1 - e) * 100)}%, ${couleur})`,
        });
      }
    }
    out.push({ offset: a.offset, couleur });
  });
  return out;
}

const formatDateDefaut = (d) =>
  new Intl.DateTimeFormat('fr-BE', { day: '2-digit', month: '2-digit' }).format(d);

/**
 * Dégradés du trait et du remplissage, en PIXELS (userSpaceOnUse) grâce aux
 * échelles du graphique :
 *   - trait : horizontal, une couleur par sens, fondus aux changements ;
 *   - remplissage : vertical, limite exacte sur la ligne du zéro.
 */
function DegradesCourbe({ idTrait, idFond, points, sens, min, max, couleurs }) {
  const echelleX = useXAxisScale();
  const echelleY = useYAxisScale();
  if (!echelleX || !echelleY) return null;

  const xs = points.map((p) => echelleX(p.t));
  const arrets = arretsAvecMelange(arretsFondu(xs, sens, LARGEUR_FONDU), couleurs);

  const yHaut = echelleY(Math.max(max, 0));
  const yBas = Math.max(echelleY(Math.min(min, 0)), yHaut + 1);
  const z = Math.min(1, Math.max(0, (echelleY(0) - yHaut) / (yBas - yHaut)));

  return (
    <defs>
      <linearGradient
        id={idTrait}
        gradientUnits="userSpaceOnUse"
        x1={xs[0]}
        x2={xs[xs.length - 1]}
        y1="0"
        y2="0"
      >
        {/* En style (et non en attribut) : color-mix y est toujours compris. */}
        {arrets.map((a, i) => (
          <stop key={i} offset={a.offset} style={{ stopColor: a.couleur }} />
        ))}
      </linearGradient>
      <linearGradient id={idFond} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={yHaut} y2={yBas}>
        <stop offset={0} stopColor={couleurs.positive} stopOpacity={max > 0 ? OPACITE_LOIN : OPACITE_PRES} />
        <stop offset={z} stopColor={couleurs.positive} stopOpacity={OPACITE_PRES} />
        <stop offset={z} stopColor={couleurs.negative} stopOpacity={OPACITE_PRES} />
        <stop offset={1} stopColor={couleurs.negative} stopOpacity={min < 0 ? OPACITE_LOIN : OPACITE_PRES} />
      </linearGradient>
    </defs>
  );
}

export default function CourbeEvolution({
  donnees = [],
  tooltip,
  couleurPositive = 'var(--vert)',
  couleurNegative = 'var(--rouge)',
  couleurHausse = 'var(--vert)',
  couleurBaisse = 'var(--rouge)',
  couleurStable = 'var(--encre-tertiaire)',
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

  const { points, sens } = useMemo(() => {
    const tries = donnees
      .map((p) => ({ ...p, t: new Date(p.date).getTime(), valeur: Number(p.valeur) }))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.valeur))
      .sort((a, b) => a.t - b.t);
    const sensT = sensTroncons(tries.map((p) => p.valeur));
    // Chaque point retient le sens du tronçon qui y arrive (couleur du point
    // au survol, la même que le trait à cet endroit).
    return {
      points: tries.map((p, i) => ({ ...p, sens: i > 0 ? sensT[i - 1] : 'stable' })),
      sens: sensT,
    };
  }, [donnees]);

  const couleurs = {
    hausse: couleurHausse,
    baisse: couleurBaisse,
    stable: couleurStable,
    positive: couleurPositive,
    negative: couleurNegative,
  };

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
  // Un dégradé horizontal sur une courbe sans largeur ne s'afficherait pas.
  const traitDegrade = fin > debut;

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
        <DegradesCourbe
          idTrait={idTrait}
          idFond={idFond}
          points={points}
          sens={sens}
          min={min}
          max={max}
          couleurs={couleurs}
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
          stroke={traitDegrade ? `url(#${idTrait})` : couleurStable}
          strokeWidth={EPAISSEUR_TRAIT}
          fill={`url(#${idFond})`}
          dot={false}
          // Point au survol : même couleur que le trait à cet endroit.
          activeDot={({ cx, cy, payload }) => (
            <circle
              cx={cx}
              cy={cy}
              r={5}
              fill={couleurs[payload?.sens] ?? couleurStable}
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
