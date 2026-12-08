-- ============================================================================
-- Tom's Cabinet — Migration 009 — Archivage des enveloppes supprimées
-- ============================================================================
-- À appliquer manuellement dans Supabase (SQL Editor), comme les précédentes.
--
-- Problème corrigé : supprimer une enveloppe effaçait (ON DELETE CASCADE)
-- tous ses mouvements, y compris ses DÉPENSES. Le Patrimoine étant calculé
-- comme « revenus − dépenses », l'argent dépensé « réapparaissait ».
--
-- Désormais, une enveloppe normale qui a un historique n'est plus effacée :
-- elle est archivée (archived_at renseigné). Elle disparaît de l'interface,
-- mais ses mouvements restent comptés dans le Patrimoine.
-- ============================================================================

alter table public.envelopes
  add column if not exists archived_at timestamptz;

-- Seules les enveloppes normales peuvent être archivées.
alter table public.envelopes
  drop constraint if exists archived_only_on_normal;
alter table public.envelopes
  add constraint archived_only_on_normal check (
    archived_at is null or type = 'normal'
  );
