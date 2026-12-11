/**
 * src/components/verre/FiltreCourbeVerre.jsx
 * ----------------------------------------------------------------------------
 * Filtre SVG qui transforme le trait d'une courbe en tube de verre :
 *   - ombre portée douce sous le tube ;
 *   - corps translucide (la grille du graphique reste visible au travers) ;
 *   - arête fine sur les deux bords ;
 *   - reflet doré au fond du tube (épaisseur du verre) ;
 *   - reflet de lumière sur le dessus (éclairage spéculaire venant du haut).
 * Seule la FORME du trait compte (son canal alpha) : sa couleur est ignorée,
 * les teintes viennent des jetons --courbe-verre-* (clair et sombre).
 *
 * Utilisation (Recharts) : à placer dans <defs>, puis appliquer le filtre
 * au trait de la courbe en CSS (classe .courbe-verre, globals.css) :
 *   <defs><FiltreCourbeVerre id="patrimoine-verre" /></defs>
 *   <Area strokeWidth={8} … />   — un trait épais, c'est lui qui devient le tube
 *
 * filterUnits="userSpaceOnUse" : la zone du filtre est tout le graphique.
 * En « objectBoundingBox » (par défaut), une courbe parfaitement plate
 * (patrimoine constant) a une boîte de hauteur 0 et disparaîtrait.
 * ----------------------------------------------------------------------------
 */
export default function FiltreCourbeVerre({ id }) {
  return (
    <filter
      id={id}
      filterUnits="userSpaceOnUse"
      x="-5%" y="-10%" width="110%" height="125%"
      colorInterpolationFilters="sRGB"
    >
      {/* Ombre portée : la forme floutée, décalée vers le bas */}
      <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="flou" />
      <feOffset in="flou" dy="4" result="flouDecale" />
      <feFlood style={{ floodColor: 'var(--courbe-verre-ombre)' }} result="teinteOmbre" />
      <feComposite in="teinteOmbre" in2="flouDecale" operator="in" result="ombre" />

      {/* Corps : teinte translucide dans la forme du trait */}
      <feFlood style={{ floodColor: 'var(--courbe-verre-corps)' }} result="teinteCorps" />
      <feComposite in="teinteCorps" in2="SourceAlpha" operator="in" result="corps" />

      {/* Arête : la forme moins son intérieur (rétréci de 1 px) */}
      <feMorphology in="SourceAlpha" operator="erode" radius="1" result="interieur" />
      <feComposite in="SourceAlpha" in2="interieur" operator="out" result="contour" />
      <feFlood style={{ floodColor: 'var(--courbe-verre-arete)' }} result="teinteArete" />
      <feComposite in="teinteArete" in2="contour" operator="in" result="arete" />

      {/* Fond du tube : fine bande colorée le long du bord bas intérieur
          (épaisseur du verre, reflet doré comme l'arête des pastilles) */}
      <feOffset in="interieur" dy="-2" result="interieurRemonte" />
      <feComposite in="interieur" in2="interieurRemonte" operator="out" result="bandeBas" />
      <feGaussianBlur in="bandeBas" stdDeviation="0.6" result="bandeBasDouce" />
      <feFlood style={{ floodColor: 'var(--courbe-verre-fond)' }} result="teinteFond" />
      <feComposite in="teinteFond" in2="bandeBasDouce" operator="in" result="fondTube" />

      {/* Reflet : le tube vu comme un relief arrondi, éclairé d'en haut */}
      <feGaussianBlur in="SourceAlpha" stdDeviation="2" result="relief" />
      <feSpecularLighting
        in="relief"
        surfaceScale="4"
        specularConstant="1"
        specularExponent="40"
        style={{ lightingColor: 'var(--courbe-verre-reflet)' }}
        result="lumiere"
      >
        <feDistantLight azimuth="270" elevation="40" />
      </feSpecularLighting>
      <feComposite in="lumiere" in2="interieur" operator="in" result="reflet" />

      <feMerge>
        <feMergeNode in="ombre" />
        <feMergeNode in="corps" />
        <feMergeNode in="fondTube" />
        <feMergeNode in="arete" />
        <feMergeNode in="reflet" />
      </feMerge>
    </filter>
  )
}
