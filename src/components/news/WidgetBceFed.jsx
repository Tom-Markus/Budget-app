import { Landmark } from 'lucide-react'
import {
  DECISIONS, anneeAAjouter, dateLocale, joursAvant, prochaineDecision, restantesDansLAnnee,
} from '../../lib/calendrierBanques'

// Dates des décisions + règles de calcul : lib/calendrierBanques.js
// (à compléter chaque année, voir l'en-tête du fichier).

const BCE_INFO = { nom: 'Banque Centrale Européenne', type: 'bce' }
const FED_INFO = { nom: 'Réserve Fédérale',           type: 'fed' }

// Composant défini au niveau module (pas dans le rendu du parent : un
// composant recréé à chaque render perd état et animations).
// Couleurs via --nuit-clair (remappée en thème sombre) pour rester lisibles.
function Row({ sigle, info, dates }) {
  const dateStr = prochaineDecision(dates)
  const teinte = info.type === 'bce' ? 'var(--nuit-clair)' : 'var(--bordeaux-clair)'
  const jours = dateStr ? joursAvant(dateStr) : null
  const restant = dateStr ? restantesDansLAnnee(dates, dateStr) : 0
  const date = dateStr
    ? dateLocale(dateStr).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'long' })
    : null
  return (
    <div className="py-2.5 border-b border-encre/6 last:border-b-0">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <span
            className="font-sans font-semibold uppercase"
            style={{
              background:   `color-mix(in srgb, ${teinte} 12%, transparent)`,
              color:        teinte,
              border:       `1px solid color-mix(in srgb, ${teinte} 20%, transparent)`,
              borderRadius: 'var(--radius-sm, 6px)',
              fontSize:     '12px',
              letterSpacing:'0.06em',
              padding:      '2px 6px',
            }}
          >
            {sigle}
          </span>
          <span className="font-sans text-[12px] text-encre-tertiaire/60 hidden sm:inline">
            {info.nom}
          </span>
        </div>
        {dateStr && (
          <span className="font-serif font-semibold text-[23px] text-encre tabular-nums leading-none">
            {jours === 0 ? 'Aujourd’hui' : `J-${jours}`}
          </span>
        )}
      </div>
      {dateStr ? (
        <div className="flex items-center justify-between">
          <span className="font-sans text-[14px] text-encre-secondaire tabular-nums capitalize">{date}</span>
          <span className="font-sans text-[11px] text-encre-tertiaire/40">
            {restant} réunion{restant > 1 ? 's' : ''} restante{restant > 1 ? 's' : ''} en {dateStr.slice(0, 4)}
          </span>
        </div>
      ) : (
        <p className="font-sans text-[13px] text-encre-tertiaire">
          Dates {anneeAAjouter(dates)} à ajouter (lib/calendrierBanques.js)
        </p>
      )}
    </div>
  )
}

export function WidgetBceFed() {
  return (
    <div className="surface-velin liserer-signature p-5 h-full flex flex-col justify-center">
      <div className="flex items-center gap-2 mb-3">
        <Landmark size={12} strokeWidth={1.75} className="text-or/60 shrink-0" aria-hidden="true" />
        <span className="text-[11px] font-sans font-semibold uppercase tracking-[0.15em] text-encre-tertiaire/80">
          Décisions de politique monétaire
        </span>
      </div>
      <Row sigle="BCE" info={BCE_INFO} dates={DECISIONS.bce} />
      <Row sigle="FED" info={FED_INFO} dates={DECISIONS.fed} />
      <p className="text-[10px] font-sans text-encre-tertiaire/35 mt-2.5">
        Calendrier indicatif · jour de l’annonce des taux
      </p>
    </div>
  )
}
