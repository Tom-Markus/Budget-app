/**
 * src/components/PageBientot.jsx
 * ----------------------------------------------------------------------------
 * Page d'attente propre pour une section pas encore développée.
 * Aucune fausse donnée : un titre, une phrase d'intention, un badge.
 *
 * Props :
 *   categorie   — nom du groupe (ex. "Routine"), affiché en sur-titre
 *   titre       — nom de la page (ex. "Habitudes")
 *   description — ce que la page permettra de faire
 *   icon        — icône Lucide
 * ----------------------------------------------------------------------------
 */
import { Hourglass } from 'lucide-react'

export default function PageBientot({ categorie, titre, description, icon: Icon }) {
  return (
    <section className="surface-velin liserer-signature max-w-xl mx-auto px-6 py-10 md:px-10 md:py-14 text-center">
      {Icon && (
        <span className="mx-auto grid place-items-center w-14 h-14 rounded-full bg-or/10 text-or ring-1 ring-or/25">
          <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
      <p className="t-label mt-6">{categorie}</p>
      <h1 className="t-h2 mt-2">{titre}</h1>
      {description && (
        <p className="t-body-secondaire mt-3 max-w-sm mx-auto">{description}</p>
      )}
      <p className="mt-8 inline-flex items-center gap-2 rounded-full px-4 py-1.5 bg-encre/[0.05] t-label-noble">
        <Hourglass size={14} strokeWidth={1.75} className="text-or" aria-hidden="true" />
        Bientôt disponible
      </p>
    </section>
  )
}
