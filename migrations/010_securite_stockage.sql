-- ============================================================================
-- Tom's Cabinet — Migration 010 — Sécurité du stockage des images (Sport)
-- ============================================================================
-- À appliquer manuellement dans Supabase (SQL Editor), comme les précédentes.
--
-- 1. LISTE des fichiers : l'ancienne règle « exercise_images_select »
--    autorisait N'IMPORTE QUI (même sans compte, avec la clé publique) à
--    lister le contenu du bucket → noms de dossiers = identifiants des
--    comptes, et toutes les photos. Désormais chacun ne liste QUE son dossier.
--    Les images restent affichables : un bucket « public » sert ses fichiers
--    via leur URL publique sans passer par cette règle.
--
-- 2. FORMATS et TAILLE imposés par le serveur (et plus seulement par l'app) :
--    photos uniquement (pas de SVG/HTML, qui peuvent contenir du code),
--    10 Mo maximum.
-- ============================================================================

drop policy if exists "exercise_images_select" on storage.objects;

create policy "exercise_images_select"
on storage.objects for select to authenticated
using (
  bucket_id = 'exercise-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

-- La règle UPDATE n'avait pas de WITH CHECK explicite : on la reprécise pour
-- qu'un fichier ne puisse jamais être déplacé dans le dossier d'un autre.
drop policy if exists "exercise_images_update" on storage.objects;

create policy "exercise_images_update"
on storage.objects for update to authenticated
using (
  bucket_id = 'exercise-images'
  and split_part(name, '/', 1) = auth.uid()::text
)
with check (
  bucket_id = 'exercise-images'
  and split_part(name, '/', 1) = auth.uid()::text
);

update storage.buckets
set file_size_limit = 10485760,  -- 10 Mo
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'
    ]
where id = 'exercise-images';
