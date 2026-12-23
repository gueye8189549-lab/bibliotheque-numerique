-- ==========================================================================
-- LE RENDEZ-VOUS DU SAVOIR — Schéma de la base Supabase (PostgreSQL)
-- --------------------------------------------------------------------------
-- À exécuter dans : Supabase Dashboard → SQL Editor → New query → Run.
-- Ce fichier est ré-exécutable sans risque (idempotent).
--
-- Contenu :
--   1. Tables de la taxonomie  : categories, subjects, resource_types,
--                                subject_groups, subject_group_items, levels
--   2. Table des ressources    : resources
--   3. Index et trigger updated_at
--   4. Sécurité (RLS)          : lecture publique uniquement, écriture
--                                réservée au tableau de bord / SQL Editor
--
-- Les données de départ se trouvent dans supabase/seed.sql
-- (ou tout-en-un : supabase/setup.sql).
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. Taxonomie
-- --------------------------------------------------------------------------

-- Les 3 grandes catégories : Primaire, Collège, Secondaire.
create table if not exists public.categories (
  id          text primary key,
  label       text not null,
  tagline     text not null default '',
  description text not null default '',
  icon        text not null default 'folder',
  accent      text not null default 'blue',
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Les matières (Mathématiques, Français, Informatique…).
create table if not exists public.subjects (
  id          text primary key,
  label       text not null,
  icon        text not null default 'folder',
  description text not null default '',
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Les 6 types de ressources : cours, exercices, corrigés, devoirs,
-- compositions, documents pédagogiques.
create table if not exists public.resource_types (
  id          text primary key,
  label       text not null,
  tagline     text not null default '',
  description text not null default '',
  icon        text not null default 'folder',
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Groupes de matières réutilisés par les niveaux (primaire, college,
-- seconde, premiere-terminale) : évite de dupliquer les listes.
create table if not exists public.subject_groups (
  id       text primary key,
  label    text not null default '',
  position integer not null default 0
);

-- Matières d'un groupe, dans l'ordre d'affichage (clé primaire = pas de doublon).
create table if not exists public.subject_group_items (
  group_id   text not null references public.subject_groups(id) on update cascade on delete cascade,
  subject_id text not null references public.subjects(id) on update cascade on delete cascade,
  position   integer not null default 0,
  primary key (group_id, subject_id)
);

-- Les 12 niveaux scolaires. `group_id` désigne le groupe de matières ;
-- `exclude_subjects` retire des matières pour ce niveau
-- (ex. Physique-Chimie absent de la Sixième et de la Cinquième).
create table if not exists public.levels (
  id               text primary key,
  label            text not null,
  category_id      text not null references public.categories(id) on update cascade on delete restrict,
  group_id         text not null references public.subject_groups(id) on update cascade on delete restrict,
  tagline          text not null default '',
  position         integer not null default 0,
  exclude_subjects text[] not null default '{}',
  created_at       timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- 2. Ressources (les PDF et leurs métadonnées)
-- --------------------------------------------------------------------------
create table if not exists public.resources (
  id               text primary key check (id ~ '^[a-z0-9][a-z0-9_-]*$'),
  title            text not null,
  subtitle         text not null default '',
  author           text not null default '',
  source           text not null default '',
  year             integer,
  pages            integer not null default 0 check (pages >= 0),
  language         text not null default 'Français',
  audience         text not null default '',
  category_id      text not null references public.categories(id) on update cascade on delete restrict,
  level_id         text not null references public.levels(id) on update cascade on delete restrict,
  subject_id       text not null references public.subjects(id) on update cascade on delete restrict,
  type_id          text not null references public.resource_types(id) on update cascade on delete restrict,
  -- Chemin relatif (ex. "books/mon-cours.pdf") ou URL complète
  -- (ex. URL publique d'un fichier dans Supabase Storage).
  file             text not null check (length(trim(file)) > 0),
  size             text not null default '',
  tags             text[] not null default '{}',
  description      text not null default '',
  -- Couverture SVG générée par le site.
  cover_palette    text not null default 'royal',
  cover_motif      text not null default 'code',
  cover_lines      text[] not null default '{}',
  cover_title_size integer,
  cover_note       text not null default '',
  cover_rtl        boolean not null default false,
  -- Aperçu de la première page (facultatif).
  preview          text not null default '',
  featured         boolean not null default false,
  -- false = ressource masquée sur le site (brouillon).
  published        boolean not null default true,
  -- Ordre d'affichage (facultatif : les valeurs vides passent à la fin).
  position         integer,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists levels_category_idx on public.levels (category_id);
create index if not exists subject_group_items_group_idx on public.subject_group_items (group_id);
create index if not exists resources_level_subject_idx on public.resources (level_id, subject_id);
create index if not exists resources_category_idx on public.resources (category_id);
create index if not exists resources_featured_idx on public.resources (featured) where featured;

-- --------------------------------------------------------------------------
-- 3. Trigger : mise à jour automatique de updated_at
-- --------------------------------------------------------------------------
create or replace function public.rvs_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists resources_touch_updated_at on public.resources;
create trigger resources_touch_updated_at
  before update on public.resources
  for each row execute function public.rvs_touch_updated_at();

-- --------------------------------------------------------------------------
-- 4. Sécurité : Row Level Security (lecture publique seule)
-- --------------------------------------------------------------------------
alter table public.categories          enable row level security;
alter table public.subjects            enable row level security;
alter table public.resource_types      enable row level security;
alter table public.subject_groups      enable row level security;
alter table public.subject_group_items enable row level security;
alter table public.levels              enable row level security;
alter table public.resources           enable row level security;

drop policy if exists "Lecture publique" on public.categories;
create policy "Lecture publique" on public.categories
  for select to anon, authenticated using (true);

drop policy if exists "Lecture publique" on public.subjects;
create policy "Lecture publique" on public.subjects
  for select to anon, authenticated using (true);

drop policy if exists "Lecture publique" on public.resource_types;
create policy "Lecture publique" on public.resource_types
  for select to anon, authenticated using (true);

drop policy if exists "Lecture publique" on public.subject_groups;
create policy "Lecture publique" on public.subject_groups
  for select to anon, authenticated using (true);

drop policy if exists "Lecture publique" on public.subject_group_items;
create policy "Lecture publique" on public.subject_group_items
  for select to anon, authenticated using (true);

drop policy if exists "Lecture publique" on public.levels;
create policy "Lecture publique" on public.levels
  for select to anon, authenticated using (true);

-- Seules les ressources publiées sont visibles depuis le site.
drop policy if exists "Lecture publique des ressources publiees" on public.resources;
create policy "Lecture publique des ressources publiees" on public.resources
  for select to anon, authenticated using (published);

-- Aucune politique d'écriture pour anon / authenticated : le site est en
-- lecture seule. Les ajouts et modifications se font depuis le tableau de
-- bord Supabase (Table Editor ou SQL Editor), ou avec la clé service_role
-- côté serveur — jamais dans le navigateur.

-- Privilèges explicites : lecture seule pour les rôles publics de l'API.
revoke all on table
  public.categories,
  public.subjects,
  public.resource_types,
  public.subject_groups,
  public.subject_group_items,
  public.levels,
  public.resources
from anon, authenticated;

grant select on table
  public.categories,
  public.subjects,
  public.resource_types,
  public.subject_groups,
  public.subject_group_items,
  public.levels,
  public.resources
to anon, authenticated;

-- Recharge le cache du schéma de l'API REST (PostgREST).
notify pgrst, 'reload schema';
