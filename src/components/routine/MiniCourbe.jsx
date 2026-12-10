/**
 * src/components/routine/MiniCourbe.jsx
 * ----------------------------------------------------------------------------
 * Petite courbe (sparkline) de la semaine, dessinée en SVG pur (pas de
 * recharts : elle s'affiche sur la page sans rien télécharger de plus).
 * Sert de bouton « graphique » sur la tuile du compteur (Habitudes) :
 * on voit l'allure de la semaine avant même d'ouvrir la pop-up.
 *
 * points : taux de chaque jour (0 → 1) ou null (jour à venir / sans donnée).
 * ----------------------------------------------------------------------------
 */
export default function MiniCourbe({ points, largeur = 64, hauteur = 26 }) {
  const marge = 3
  const pasX = (largeur - marge * 2) / Math.max(1, points.length - 1)
  const y = (t) => marge + (1 - t) * (hauteur - marge * 2)

  // Segments continus (une coupure à chaque jour sans donnée)
  const segments = []
  let courant = []
  points.forEach((t, i) => {
    if (t === null || t === undefined) {
      if (courant.length) segments.push(courant)
      courant = []
    } else {
      courant.push([marge + i * pasX, y(t)])
    }
  })
  if (courant.length) segments.push(courant)

  const dernierIndex = points.findLastIndex((t) => t !== null && t !== undefined)
  const dernier = dernierIndex >= 0 ? [marge + dernierIndex * pasX, y(points[dernierIndex])] : null
  const ligne = (seg) => seg.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
  const aire = (seg) => `${ligne(seg)} L${seg.at(-1)[0].toFixed(1)},${hauteur - marge} L${seg[0][0].toFixed(1)},${hauteur - marge} Z`

  return (
    <svg width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true" className="overflow-visible">
      <line x1={marge} x2={largeur - marge} y1={hauteur - marge} y2={hauteur - marge} stroke="var(--border-moyen)" strokeWidth={1} />
      {segments.filter((s) => s.length > 1).map((seg) => (
        <g key={seg[0][0]}>
          <path d={aire(seg)} fill="var(--or)" opacity={0.14} />
          <path d={ligne(seg)} fill="none" stroke="var(--or)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      {dernier && <circle cx={dernier[0]} cy={dernier[1]} r={2.75} fill="var(--or)" stroke="var(--velin-clair)" strokeWidth={1.5} />}
    </svg>
  )
}
