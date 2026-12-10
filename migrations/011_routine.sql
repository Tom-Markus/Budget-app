-- ============================================================================
-- Tom's Cabinet — Migration 011 — Routine : habitudes + programme du jour
-- ============================================================================
-- À appliquer manuellement dans Supabase (SQL Editor), comme les précédentes.
-- Idempotent : safe à rejouer.
--
-- Chaque utilisateur part de zéro et ajoute ses propres éléments.
--
-- 1. routine_habitudes          : la liste des habitudes (une ligne chacune).
-- 2. routine_habitudes_coches   : une ligne = « habitude X tenue le jour J ».
--                                 Décocher = supprimer la ligne.
-- 3. routine_programme          : le programme d'un TYPE de journée (lundi…
--                                 dimanche, vacances) — liste de blocs en
--                                 jsonb : [{ id, titre, emoji, heure, note,
--                                 couleur, items: [{ id, label, duree }] }].
-- 4. routine_programme_coches   : éléments du programme cochés un jour donné
--                                 (jsonb : tableau d'id d'items).
--
-- Sécurité : RLS « chacun ne voit et ne modifie que ses lignes », plus une
-- vérification qu'une coche ne pointe jamais vers l'habitude d'un autre.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Habitudes
-- ----------------------------------------------------------------------------
create table if not exists public.routine_habitudes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nom         text not null check (length(trim(nom)) between 1 and 80),
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists routine_habitudes_user_idx
  on public.routine_habitudes(user_id, position);

alter table public.routine_habitudes enable row level security;

drop policy if exists "routine_habitudes_select_own" on public.routine_habitudes;
drop policy if exists "routine_habitudes_insert_own" on public.routine_habitudes;
drop policy if exists "routine_habitudes_update_own" on public.routine_habitudes;
drop policy if exists "routine_habitudes_delete_own" on public.routine_habitudes;

create policy "routine_habitudes_select_own" on public.routine_habitudes
  for select using (auth.uid() = user_id);
create policy "routine_habitudes_insert_own" on public.routine_habitudes
  for insert with check (auth.uid() = user_id);
create policy "routine_habitudes_update_own" on public.routine_habitudes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "routine_habitudes_delete_own" on public.routine_habitudes
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 2. Coches des habitudes (supprimées avec l'habitude)
-- ----------------------------------------------------------------------------
create table if not exists public.routine_habitudes_coches (
  habitude_id uuid not null references public.routine_habitudes(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  jour        date not null,
  created_at  timestamptz not null default now(),
  primary key (habitude_id, jour)
);

create index if not exists routine_habitudes_coches_user_idx
  on public.routine_habitudes_coches(user_id, jour);

alter table public.routine_habitudes_coches enable row level security;

drop policy if exists "routine_habitudes_coches_select_own" on public.routine_habitudes_coches;
drop policy if exists "routine_habitudes_coches_insert_own" on public.routine_habitudes_coches;
drop policy if exists "routine_habitudes_coches_delete_own" on public.routine_habitudes_coches;

create policy "routine_habitudes_coches_select_own" on public.routine_habitudes_coches
  for select using (auth.uid() = user_id);
-- L'habitude cochée doit appartenir au même utilisateur
create policy "routine_habitudes_coches_insert_own" on public.routine_habitudes_coches
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.routine_habitudes h
      where h.id = habitude_id and h.user_id = auth.uid()
    )
  );
create policy "routine_habitudes_coches_delete_own" on public.routine_habitudes_coches
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. Programme par type de journée
-- ----------------------------------------------------------------------------
create table if not exists public.routine_programme (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type_jour   text not null check (type_jour in
                ('lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'vacances')),
  blocs       jsonb not null default '[]'
                check (jsonb_typeof(blocs) = 'array' and octet_length(blocs::text) <= 100000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, type_jour)
);

drop trigger if exists routine_programme_set_updated_at on public.routine_programme;
create trigger routine_programme_set_updated_at
  before update on public.routine_programme
  for each row
  execute function public.set_updated_at();

alter table public.routine_programme enable row level security;

drop policy if exists "routine_programme_select_own" on public.routine_programme;
drop policy if exists "routine_programme_insert_own" on public.routine_programme;
drop policy if exists "routine_programme_update_own" on public.routine_programme;
drop policy if exists "routine_programme_delete_own" on public.routine_programme;

create policy "routine_programme_select_own" on public.routine_programme
  for select using (auth.uid() = user_id);
create policy "routine_programme_insert_own" on public.routine_programme
  for insert with check (auth.uid() = user_id);
create policy "routine_programme_update_own" on public.routine_programme
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "routine_programme_delete_own" on public.routine_programme
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 4. Éléments du programme cochés, par date
-- ----------------------------------------------------------------------------
create table if not exists public.routine_programme_coches (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  jour        date not null,
  items       jsonb not null default '[]'
                check (jsonb_typeof(items) = 'array' and octet_length(items::text) <= 20000),
  updated_at  timestamptz not null default now(),
  primary key (user_id, jour)
);

drop trigger if exists routine_programme_coches_set_updated_at on public.routine_programme_coches;
create trigger routine_programme_coches_set_updated_at
  before update on public.routine_programme_coches
  for each row
  execute function public.set_updated_at();

alter table public.routine_programme_coches enable row level security;

drop policy if exists "routine_programme_coches_select_own" on public.routine_programme_coches;
drop policy if exists "routine_programme_coches_insert_own" on public.routine_programme_coches;
drop policy if exists "routine_programme_coches_update_own" on public.routine_programme_coches;
drop policy if exists "routine_programme_coches_delete_own" on public.routine_programme_coches;

create policy "routine_programme_coches_select_own" on public.routine_programme_coches
  for select using (auth.uid() = user_id);
create policy "routine_programme_coches_insert_own" on public.routine_programme_coches
  for insert with check (auth.uid() = user_id);
create policy "routine_programme_coches_update_own" on public.routine_programme_coches
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "routine_programme_coches_delete_own" on public.routine_programme_coches
  for delete using (auth.uid() = user_id);
