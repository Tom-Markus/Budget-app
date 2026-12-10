/**
 * src/components/routine/EtatRoutine.jsx
 * ----------------------------------------------------------------------------
 * États communs aux pages Routine : chargement, migration manquante, erreur.
 * ----------------------------------------------------------------------------
 */
import { Database, RotateCw } from 'lucide-react'

export function ChargementRoutine() {
  return (
    <div className="space-y-3 animate-pulse" role="status" aria-label="Chargement">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="surface-velin h-16" />
      ))}
    </div>
  )
}

/** Les tables de la migration 011 n'existent pas encore dans Supabase. */
export function MigrationManquante() {
  return (
    <section className="surface-velin liserer-signature p-6 md:p-8 max-w-xl mx-auto text-center">
      <span className="mx-auto grid place-items-center w-14 h-14 rounded-full bg-or/10 text-or ring-1 ring-or/25">
        <Database size={24} strokeWidth={1.5} aria-hidden="true" />
      </span>
      <h2 className="t-h3 mt-5">Base de données à mettre à jour</h2>
      <p className="t-body-secondaire mt-2">
        Routine a besoin de nouvelles tables. Ouvre Supabase → <strong>SQL Editor</strong>,
        colle le contenu du fichier <code className="px-1 rounded bg-encre/[0.06]">migrations/011_routine.sql</code>,
        puis clique sur <strong>Run</strong>. Recharge ensuite cette page.
      </p>
    </section>
  )
}

export function ErreurRoutine({ message, onReessayer }) {
  return (
    <section className="surface-velin p-6 max-w-xl mx-auto text-center" role="alert">
      <p className="t-body" style={{ color: 'var(--rouge)' }}>{message}</p>
      <button
        type="button"
        onClick={onReessayer}
        className="mt-4 inline-flex items-center gap-2 h-11 px-4 rounded-md border border-solid border-encre/[0.12] text-encre-secondaire hover:text-encre hover:border-or/50"
      >
        <RotateCw size={16} strokeWidth={1.75} aria-hidden="true" />
        Réessayer
      </button>
    </section>
  )
}
