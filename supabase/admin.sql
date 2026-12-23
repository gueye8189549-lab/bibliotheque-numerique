-- ==========================================================================
-- LE RENDEZ-VOUS DU SAVOIR — Administration + stockage des fichiers
-- --------------------------------------------------------------------------
-- À exécuter dans : Supabase Dashboard → SQL Editor → New query → Run,
-- APRÈS avoir exécuté supabase/setup.sql (ou schema.sql + seed.sql).
-- Ce fichier est ré-exécutable sans risque (idempotent).
--
-- Contenu :
--   1. Table public.admins : liste blanche des administrateurs (e-mails)
--   2. Fonction public.rvs_is_admin() : vrai si l'utilisateur connecté est
--      bien un administrateur
--   3. Sécurité (RLS) : écriture autorisée aux seuls administrateurs sur
--      les 7 tables du catalogue (le public reste en lecture seule)
--   4. Bucket public « books » dans Supabase Storage + politiques :
--      lecture publique, ajout / remplacement / suppression réservés aux
--      administrateurs
--
-- Après avoir exécuté ce fichier :
--   a) Créez votre compte dans Authentication → Users → Add user
--      (e-mail + mot de passe, cochez « Auto Confirm User »).
--   b) Autorisez ce compte en exécutant, avec votre e-mail :
--        insert into public.admins (email) values ('vous@exemple.com')
--          on conflict (email) do nothing;
--   c) Ouvrez le site → #admin et connectez-vous.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. Administrateurs (liste blanche par adresse e-mail)
-- --------------------------------------------------------------------------
create table if not exists public.admins (
  email      text primary key check (length(trim(email)) > 3 and position('@' in email) > 1),
  created_at timestamptz not null default now()
);

-- Aucun accès direct via l'API REST : la table n'est lue que par la fonction
-- ci-dessous (security definer). Ajoutez / retirez les administrateurs depuis
-- le SQL Editor du tableau de bord.
alter table public.admins enable row level security;
revoke all on table public.admins from anon, authenticated;

-- --------------------------------------------------------------------------
-- 2. Fonction : l'utilisateur connecté est-il administrateur ?
-- --------------------------------------------------------------------------
create or replace function public.rvs_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(auth.jwt() ->> 'role', '') = 'authenticated'
    and exists (
      select 1
      from public.admins a
      where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;

revoke all on function public.rvs_is_admin() from public;
grant execute on function public.rvs_is_admin() to authenticated;

-- --------------------------------------------------------------------------
-- 3. Écriture réservée aux administrateurs sur les tables du catalogue
--    (les politiques « Lecture publique » de schema.sql restent actives)
-- --------------------------------------------------------------------------
drop policy if exists "Administration - categories" on public.categories;
create policy "Administration - categories" on public.categories
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

drop policy if exists "Administration - subjects" on public.subjects;
create policy "Administration - subjects" on public.subjects
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

drop policy if exists "Administration - resource_types" on public.resource_types;
create policy "Administration - resource_types" on public.resource_types
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

drop policy if exists "Administration - subject_groups" on public.subject_groups;
create policy "Administration - subject_groups" on public.subject_groups
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

drop policy if exists "Administration - subject_group_items" on public.subject_group_items;
create policy "Administration - subject_group_items" on public.subject_group_items
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

drop policy if exists "Administration - levels" on public.levels;
create policy "Administration - levels" on public.levels
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

-- Pour les administrateurs, cette politique s'ajoute à « Lecture publique
-- des ressources publiees » : ils voient donc aussi les brouillons
-- (published = false) dans l'espace d'administration.
drop policy if exists "Administration - resources" on public.resources;
create policy "Administration - resources" on public.resources
  for all to authenticated
  using (public.rvs_is_admin())
  with check (public.rvs_is_admin());

-- Privilèges nécessaires pour que les politiques ci-dessus s'appliquent.
grant insert, update, delete on table
  public.categories,
  public.subjects,
  public.resource_types,
  public.subject_groups,
  public.subject_group_items,
  public.levels,
  public.resources
to authenticated;

-- --------------------------------------------------------------------------
-- 4. Supabase Storage : bucket public « books » (PDF + aperçus)
--    Lecture publique ; ajout / remplacement / suppression par les admins.
-- --------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'books',
  'books',
  true,
  52428800, -- 50 Mo par fichier (limite du forfait gratuit Supabase)
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "RVS Storage - lecture publique" on storage.objects;
create policy "RVS Storage - lecture publique" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'books');

drop policy if exists "RVS Storage - ajout administrateur" on storage.objects;
create policy "RVS Storage - ajout administrateur" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'books' and public.rvs_is_admin());

drop policy if exists "RVS Storage - modification administrateur" on storage.objects;
create policy "RVS Storage - modification administrateur" on storage.objects
  for update to authenticated
  using (bucket_id = 'books' and public.rvs_is_admin())
  with check (bucket_id = 'books' and public.rvs_is_admin());

drop policy if exists "RVS Storage - suppression administrateur" on storage.objects;
create policy "RVS Storage - suppression administrateur" on storage.objects
  for delete to authenticated
  using (bucket_id = 'books' and public.rvs_is_admin());

-- --------------------------------------------------------------------------
-- Recharge le cache du schéma de l'API REST (PostgREST).
-- --------------------------------------------------------------------------
notify pgrst, 'reload schema';
