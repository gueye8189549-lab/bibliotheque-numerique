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

-- ==========================================================================
-- PARTIE 2 — DONNÉES DE DÉPART (seed)
-- ==========================================================================

-- ==========================================================================
-- LE RENDEZ-VOUS DU SAVOIR — Données de départ (seed)
-- --------------------------------------------------------------------------
-- Généré à partir de data/books.js : taxonomie complète + 15 ressources.
-- À exécuter APRÈS supabase/schema.sql (ou utiliser supabase/setup.sql,
-- qui contient le schéma ET ces données).
--
-- Ré-exécutable : les lignes de départ (même id) sont mises à jour.
-- Les ressources que vous ajoutez vous-même ne sont pas touchées.
-- ==========================================================================

begin;

-- Catégories ----------------------------------------------------------------
insert into public.categories (id, label, tagline, description, icon, accent, position) values
  ('primaire', 'Primaire', 'CI · CE1 · CE2 · CM1 · CM2', 'Les apprentissages fondamentaux : lire, écrire, compter et découvrir le monde, pas à pas.', 'pencil', 'sky', 1),
  ('college', 'Collège', 'De la Sixième à la Troisième', 'Consolider les bases et découvrir de nouvelles matières, de la Sixième à la Troisième.', 'layers', 'blue', 2),
  ('secondaire', 'Secondaire', 'Seconde · Première · Terminale', 'Approfondir les connaissances et préparer le baccalauréat avec des ressources adaptées.', 'graduation', 'navy', 3)
on conflict (id) do update set
  label = excluded.label,
  tagline = excluded.tagline,
  description = excluded.description,
  icon = excluded.icon,
  accent = excluded.accent,
  position = excluded.position;

-- Matières ------------------------------------------------------------------
insert into public.subjects (id, label, icon, description, position) values
  ('mathematiques', 'Mathématiques', 'sigma', 'Nombres, calcul, algèbre, analyse et probabilités.', 1),
  ('physique-chimie', 'Physique-Chimie', 'atom', 'Lois de la matière, de l''énergie et de l''Univers.', 2),
  ('svt', 'SVT', 'leaf', 'Sciences de la vie et de la Terre : le vivant et notre planète.', 3),
  ('francais', 'Français', 'pen', 'Lecture, expression écrite, langue et littérature.', 4),
  ('anglais', 'Anglais', 'globe', 'Compréhension, expression et culture anglophones.', 5),
  ('histoire-geographie', 'Histoire-Géographie', 'compass', 'Comprendre le temps, l''espace et les sociétés humaines.', 6),
  ('eveil-scientifique', 'Éveil scientifique', 'flask', 'Découvrir le vivant, la matière et le monde qui nous entoure.', 7),
  ('informatique', 'Informatique', 'code', 'Programmation, architecture des ordinateurs et réseaux.', 8),
  ('spiritualite', 'Spiritualité & Langues', 'sparkles', 'Textes spirituels, poésie et langues.', 9)
on conflict (id) do update set
  label = excluded.label,
  icon = excluded.icon,
  description = excluded.description,
  position = excluded.position;

-- Types de ressources -------------------------------------------------------
insert into public.resource_types (id, label, tagline, description, icon, position) values
  ('cours', 'Cours', 'Leçons et cours complets', 'Des cours structurés et progressifs pour comprendre chaque notion.', 'book-open', 1),
  ('exercices', 'Exercices', 'S''entraîner et appliquer', 'Des séries d''exercices variés pour mettre en pratique ses connaissances.', 'pencil', 2),
  ('corriges', 'Corrigés', 'Vérifier et comprendre', 'Des corrigés détaillés et des annales pour progresser avec méthode.', 'check-circle', 3),
  ('devoirs', 'Devoirs', 'S''exercer en conditions réelles', 'Des devoirs surveillés et devoirs maison pour s''entraîner.', 'clipboard', 4),
  ('compositions', 'Compositions', 'Préparer les évaluations', 'Des compositions et épreuves types pour préparer les examens.', 'file-text', 5),
  ('documents', 'Documents pédagogiques', 'Pour aller plus loin', 'Supports complémentaires, fiches et documents pour approfondir.', 'folder', 6)
on conflict (id) do update set
  label = excluded.label,
  tagline = excluded.tagline,
  description = excluded.description,
  icon = excluded.icon,
  position = excluded.position;

-- Groupes de matières -------------------------------------------------------
insert into public.subject_groups (id, label, position) values
  ('primaire', 'Primaire', 1),
  ('college', 'Collège', 2),
  ('seconde', 'Seconde', 3),
  ('premiere-terminale', 'Première et Terminale', 4)
on conflict (id) do update set
  label = excluded.label,
  position = excluded.position;

-- Matières de chaque groupe (dans l'ordre d'affichage) ----------------------
insert into public.subject_group_items (group_id, subject_id, position) values
  ('primaire', 'mathematiques', 1),
  ('primaire', 'francais', 2),
  ('primaire', 'eveil-scientifique', 3),
  ('primaire', 'histoire-geographie', 4),
  ('college', 'mathematiques', 1),
  ('college', 'physique-chimie', 2),
  ('college', 'svt', 3),
  ('college', 'francais', 4),
  ('college', 'anglais', 5),
  ('college', 'histoire-geographie', 6),
  ('seconde', 'mathematiques', 1),
  ('seconde', 'physique-chimie', 2),
  ('seconde', 'svt', 3),
  ('seconde', 'francais', 4),
  ('seconde', 'anglais', 5),
  ('seconde', 'histoire-geographie', 6),
  ('premiere-terminale', 'mathematiques', 1),
  ('premiere-terminale', 'physique-chimie', 2),
  ('premiere-terminale', 'svt', 3),
  ('premiere-terminale', 'francais', 4),
  ('premiere-terminale', 'anglais', 5),
  ('premiere-terminale', 'histoire-geographie', 6),
  ('premiere-terminale', 'informatique', 7),
  ('premiere-terminale', 'spiritualite', 8)
on conflict (group_id, subject_id) do update set
  position = excluded.position;

-- Niveaux -------------------------------------------------------------------
insert into public.levels (id, label, category_id, group_id, tagline, position, exclude_subjects) values
  ('ci', 'CI', 'primaire', 'primaire', 'Cours d''initiation', 1, '{}'::text[]),
  ('ce1', 'CE1', 'primaire', 'primaire', 'Cours élémentaire 1re année', 2, '{}'::text[]),
  ('ce2', 'CE2', 'primaire', 'primaire', 'Cours élémentaire 2e année', 3, '{}'::text[]),
  ('cm1', 'CM1', 'primaire', 'primaire', 'Cours moyen 1re année', 4, '{}'::text[]),
  ('cm2', 'CM2', 'primaire', 'primaire', 'Cours moyen 2e année', 5, '{}'::text[]),
  ('sixieme', 'Sixième', 'college', 'college', 'Cycle d''observation', 6, array['physique-chimie']),
  ('cinquieme', 'Cinquième', 'college', 'college', 'Cycle d''observation', 7, array['physique-chimie']),
  ('quatrieme', 'Quatrième', 'college', 'college', 'Cycle central', 8, '{}'::text[]),
  ('troisieme', 'Troisième', 'college', 'college', 'Préparation au brevet', 9, '{}'::text[]),
  ('seconde', 'Seconde', 'secondaire', 'seconde', 'Tronc commun', 10, '{}'::text[]),
  ('premiere', 'Première', 'secondaire', 'premiere-terminale', 'Cycle terminal', 11, '{}'::text[]),
  ('terminale', 'Terminale', 'secondaire', 'premiere-terminale', 'Préparation au baccalauréat', 12, '{}'::text[])
on conflict (id) do update set
  label = excluded.label,
  category_id = excluded.category_id,
  group_id = excluded.group_id,
  tagline = excluded.tagline,
  position = excluded.position,
  exclude_subjects = excluded.exclude_subjects;

-- Ressources (15) -----------------------------------------------------------
insert into public.resources (id, title, subtitle, author, source, year, pages, language, audience, category_id, level_id, subject_id, type_id, file, size, tags, description, cover_palette, cover_motif, cover_lines, cover_title_size, cover_note, cover_rtl, preview, featured, published, position) values
  ('apprenez-a-programmer-en-c', 'Apprenez à programmer en C !', 'Le guide complet pour débuter en langage C', 'Mathieu Nebra', 'OpenClassrooms', 2013, 409, 'Français', 'Tous publics', 'secondaire', 'terminale', 'informatique', 'cours', 'books/apprenez-a-programmer-en-c.pdf', '9,7 Mo', array['Langage C', 'Programmation', 'Débutant'], 'Un cours complet et pédagogique pour découvrir le langage C et poser des bases solides en programmation. Variables, conditions, boucles, fonctions, tableaux, pointeurs et fichiers : chaque notion est expliquée pas à pas, avec des exemples concrets pour progresser à son rythme.', 'azure', 'code', array['Apprenez à', 'programmer', 'en C !'], 43, 'LE GUIDE COMPLET POUR DÉBUTER', false, 'assets/img/previews/apprenez-a-programmer-en-c.jpg', true, true, 1),
  ('physique-terminale-s', 'Physique Terminale S', '218 exercices corrigés', 'Mohamed Caambane', 'Manuel scolaire', null, 250, 'Français', 'Lycée', 'secondaire', 'terminale', 'physique-chimie', 'exercices', 'books/physique-terminale-s.pdf', '7,8 Mo', array['Terminale S', 'Exercices corrigés', 'Baccalauréat'], 'Un manuel progressif et illustré pour réviser tout le programme de physique en Terminale S : rappels de cours, conseils de méthode et 218 exercices corrigés couvrant la mécanique, l''électromagnétisme, l''électricité et la mécanique relativiste.', 'midnight', 'orbit', array['Physique', 'Terminale S'], 50, '218 EXERCICES CORRIGÉS', false, 'assets/img/previews/physique-terminale-s.jpg', true, true, 2),
  ('algebre-3-lineaire', 'Algèbre 3 — Algèbre linéaire', 'Cours de première année universitaire (MI, S2)', 'Abdelkader Zekhnini', 'Université Mohammed Premier — Oujda', 2026, 135, 'Français', 'Licence', 'secondaire', 'terminale', 'mathematiques', 'cours', 'books/algebre-3-lineaire.pdf', '1,3 Mo', array['Algèbre linéaire', 'Matrices', 'Espaces vectoriels'], 'Cours complet d''algèbre linéaire pour la première année universitaire (MI, S2) : matrices, déterminants, systèmes d''équations linéaires, espaces vectoriels et applications linéaires. Chaque chapitre se termine par des exercices variés pour s''entraîner.', 'royal', 'matrix', array['Algèbre 3', 'Algèbre', 'linéaire'], 44, 'MATRICES & ESPACES VECTORIELS', false, 'assets/img/previews/algebre-3-lineaire.jpg', false, true, 3),
  ('la-science-divine-et-la-spiritualite', 'La Science divine et la spiritualité', 'Tome 1 — Ilmoul Rabaniyyah wal Rouhaniyyah', 'Brahima Ouattara', 'Édition numérique', null, 425, 'Français', 'Tous publics', 'secondaire', 'premiere', 'spiritualite', 'documents', 'books/la-science-divine-et-la-spiritualite.pdf', '14,3 Mo', array['Spiritualité', 'Réflexion', 'Tome 1'], 'Un ouvrage de réflexion spirituelle consacré à la science divine et à la spiritualité (Ilmoul Rabaniyyah wal Rouhaniyyah). L''auteur y explore les enseignements mystiques, le cheminement intérieur et le sens profond de la foi.', 'indigo', 'mandala', array['La Science', 'divine & la', 'spiritualité'], 41, 'TOME 1 · ILMOUL RABANIYYAH', false, 'assets/img/previews/la-science-divine-et-la-spiritualite.jpg', false, true, 4),
  ('programmation-orientee-objet-java', 'Programmation orientée objet en Java', 'De la plateforme Java aux classes et objets', 'Mohammed Gabli', 'Université Mohammed Premier — Oujda', 2018, 116, 'Français', 'Licence', 'secondaire', 'terminale', 'informatique', 'cours', 'books/programmation-orientee-objet-java.pdf', '1,2 Mo', array['Java', 'POO', 'Classes & objets'], 'Conçu pour les étudiants de licence en informatique, ce support retrace les fondements de la programmation orientée objet avec Java. De la plateforme Java aux classes et objets, il accompagne la découverte des principes essentiels : encapsulation, héritage, polymorphisme, classes abstraites et interfaces.', 'cobalt', 'objects', array['Programmation', 'orientée objet', 'en Java'], 40, 'COURS UNIVERSITAIRE · SMI S5', false, 'assets/img/previews/programmation-orientee-objet-java.jpg', false, true, 5),
  ('analyse-combinatoire-probabilites', 'Analyse combinatoire & probabilités', 'Calcul des probabilités — Chapitre 1', 'M. L. Diagne', 'Université Iba Der Thiam de Thiès', 2026, 258, 'Français', 'Licence', 'secondaire', 'terminale', 'mathematiques', 'cours', 'books/analyse-combinatoire-probabilites.pdf', '1,9 Mo', array['Probabilités', 'Dénombrement', 'Combinatoire'], 'Un support de cours vivant et illustré pour maîtriser l''analyse combinatoire : principes fondamentaux du dénombrement, factorielles, permutations, arrangements et combinaisons, avec application au calcul des probabilités. Idéal pour réviser les bases avant d''aborder les probabilités.', 'denim', 'dice', array['Analyse', 'combinatoire', '& probabilités'], 41, 'DÉNOMBREMENT & PROBABILITÉS', false, 'assets/img/previews/analyse-combinatoire-probabilites.jpg', false, true, 6),
  ('programmation-web-1', 'Programmation Web 1', 'Internet, HTML, CSS et JavaScript', 'Youssef Douzi', 'Université Mohammed Premier — Oujda', 2026, 521, 'Français', 'Licence', 'secondaire', 'premiere', 'informatique', 'cours', 'books/programmation-web-1.pdf', '6,4 Mo', array['HTML', 'CSS', 'JavaScript', 'Web'], 'Un cours complet de programmation web pour partir de zéro : fonctionnement d''Internet et du Web, architecture client-serveur, puis création de pages avec HTML, CSS et JavaScript. Les notions sont présentées progressivement, avec de nombreux exemples et supports de cours.', 'ocean', 'browser', array['Programmation', 'Web 1'], 43, 'HTML · CSS · JAVASCRIPT', false, 'assets/img/previews/programmation-web-1.jpg', true, true, 7),
  ('mecanique-du-point-materiel', 'Mécanique du point matériel', 'Cours de mécanique — Filière MIP, S1', 'A. Errahmani', 'Université Mohammed Premier — Oujda', 2024, 51, 'Français', 'Licence', 'secondaire', 'terminale', 'physique-chimie', 'cours', 'books/mecanique-du-point-materiel.pdf', '1,2 Mo', array['Mécanique', 'Cinématique', 'Vecteurs'], 'Cours de mécanique du point matériel pour la filière MIP (S1) : outils mathématiques (vecteurs, produits scalaire et vectoriel), systèmes de coordonnées, cinématique du point, mouvements et changements de référentiel. Un support rigoureux et progressif pour bien démarrer la physique universitaire.', 'steel', 'trajectories', array['Mécanique', 'du point', 'matériel'], 43, 'CINÉMATIQUE & DYNAMIQUE', false, 'assets/img/previews/mecanique-du-point-materiel.jpg', false, true, 8),
  ('architecture-des-ordinateurs', 'Architecture des ordinateurs', 'Du codage binaire aux circuits et processeurs', 'Jeremy Fix', 'Support de cours universitaire', 2017, 127, 'Français', 'Licence', 'secondaire', 'terminale', 'informatique', 'cours', 'books/architecture-des-ordinateurs.pdf', '2,4 Mo', array['Architecture', 'Binaire', 'Circuits logiques'], 'Ce support d''architecture des ordinateurs remonte la chaîne du calcul, du codage binaire aux circuits logiques, puis aux processeurs et à la mémoire. Une approche rigoureuse et illustrée, issue d''un cours universitaire, pour comprendre ce qui se joue vraiment derrière l''exécution d''un programme.', 'ice', 'chip', array['Architecture', 'des', 'ordinateurs'], 42, 'DU BIT AU PROCESSEUR', false, 'assets/img/previews/architecture-des-ordinateurs.jpg', false, true, 9),
  ('examens-nationaux-maths-2bac-sm', 'Examens nationaux corrigés — Maths 2BAC SM', '2008 – 2025', 'Mohamed Souhail', 'MTM Group — Casablanca', 2026, 732, 'Français', 'Lycée', 'secondaire', 'terminale', 'mathematiques', 'corriges', 'books/examens-nationaux-maths-2bac-sm.pdf', '3,1 Mo', array['Baccalauréat', 'Annales', 'Corrigés', 'Sciences Maths'], 'Plus de quinze années d''épreuves nationales de mathématiques (Bac Sciences Mathématiques, sessions normale et rattrapage) accompagnées de corrigés détaillés. Un outil de révision complet pour préparer l''échéance avec méthode.', 'navy', 'exam', array['Examens', 'nationaux', 'corrigés'], 43, 'MATHS · 2BAC SM · 2008–2025', false, 'assets/img/previews/examens-nationaux-maths-2bac-sm.jpg', true, true, 10),
  ('algebre-cours-maths-1', 'Algèbre — Cours de Mathématiques 1', 'Logique, ensembles, applications et structures algébriques', 'Mustapha Mechab', 'Cours LMD Sciences et Techniques', null, 60, 'Français', 'Licence', 'secondaire', 'terminale', 'mathematiques', 'cours', 'books/algebre-cours-maths-1.pdf', '0,4 Mo', array['Algèbre', 'Logique', 'Structures'], 'Un cours d''algèbre de première année LMD (Maths 1) qui couvre les éléments de logique, la théorie des ensembles et applications, puis les structures algébriques (groupes, anneaux). Rédigé dans un souci de clarté pour les étudiants en sciences et techniques.', 'sky', 'venn', array['Algèbre'], 66, 'COURS DE MATHÉMATIQUES · MATHS 1', false, 'assets/img/previews/algebre-cours-maths-1.jpg', false, true, 11),
  ('analyse-2', 'Analyse 2', 'Primitives et calcul intégral — Filière MI, S2', 'Zouheir Amara', 'Cours universitaire', null, 80, 'Français', 'Licence', 'secondaire', 'terminale', 'mathematiques', 'cours', 'books/analyse-2.pdf', '0,4 Mo', array['Analyse', 'Intégrales', 'Primitives'], 'Cours d''analyse de semestre 2 (filière MI) consacré au calcul intégral : primitives, intégrale de Riemann, méthodes d''intégration et applications. Un support structuré avec définitions, propriétés et exemples pour maîtriser pas à pas le calcul des intégrales.', 'cerulean', 'integral', array['Analyse 2'], 60, 'PRIMITIVES & CALCUL INTÉGRAL', false, 'assets/img/previews/analyse-2.jpg', false, true, 12),
  ('reseaux-tcp-ip', 'Les Réseaux sur TCP/IP', 'Cours de réseaux informatiques — SMI S5', 'Ibtissam Arrassen', 'Cours universitaire', 2019, 258, 'Français', 'Licence', 'secondaire', 'terminale', 'informatique', 'cours', 'books/reseaux-tcp-ip.pdf', '3,9 Mo', array['Réseaux', 'TCP/IP', 'Adressage IP', 'Routage'], 'Ce support de cours présente les fondamentaux des réseaux informatiques et la suite des protocoles TCP/IP : modèles en couches (OSI et TCP/IP), topologies, adressage IP, ARP, DNS, routage et sous-réseaux, puis transport avec UDP et TCP. Une référence claire pour les étudiants en informatique.', 'slateblue', 'network', array['Les Réseaux', 'sur TCP/IP'], 46, 'TCP/IP · OSI · ROUTAGE', false, 'assets/img/previews/reseaux-tcp-ip.jpg', false, true, 13),
  ('pointeurs-en-c', 'Les pointeurs en C', 'Chapitre 4 — Mémoire et adresses', 'Support de cours', 'Cours de programmation en C', null, 27, 'Français', 'Licence', 'secondaire', 'terminale', 'informatique', 'documents', 'books/pointeurs-en-c.pdf', '0,1 Mo', array['Langage C', 'Pointeurs', 'Mémoire'], 'Un chapitre ciblé et efficace pour comprendre les pointeurs en langage C : déclaration, opérateurs & et *, accès aux variables pointées et manipulation de la mémoire, accompagné d''exemples de code commentés. Parfait pour réviser rapidement l''un des concepts clés du C.', 'night', 'pointer', array['Les pointeurs', 'en C'], 48, 'MÉMOIRE & ADRESSES', false, 'assets/img/previews/pointeurs-en-c.jpg', false, true, 14),
  ('fakihatou-toulab', 'Fakihatou Toulab', 'فاكهة الطلاب — Poème spirituel en arabe', 'El Hadj Malick Sy', 'Texte classique', null, 40, 'Arabe', 'Tous publics', 'secondaire', 'premiere', 'spiritualite', 'documents', 'books/fakihatou-toulab.pdf', '14,6 Mo', array['Arabe', 'Poésie', 'Spiritualité'], 'Un poème spirituel en langue arabe composé par El Hadj Malick Sy (1855–1922), grande figure de l''islam soufi en Afrique de l''Ouest. Un texte calligraphié à découvrir, lire et méditer.', 'powder', 'arabesque', array['فاكهة', 'الطلاب'], 62, 'POÈME SPIRITUEL EN ARABE', true, 'assets/img/previews/fakihatou-toulab.jpg', false, true, 15)
on conflict (id) do update set
  title = excluded.title,
  subtitle = excluded.subtitle,
  author = excluded.author,
  source = excluded.source,
  year = excluded.year,
  pages = excluded.pages,
  language = excluded.language,
  audience = excluded.audience,
  category_id = excluded.category_id,
  level_id = excluded.level_id,
  subject_id = excluded.subject_id,
  type_id = excluded.type_id,
  file = excluded.file,
  size = excluded.size,
  tags = excluded.tags,
  description = excluded.description,
  cover_palette = excluded.cover_palette,
  cover_motif = excluded.cover_motif,
  cover_lines = excluded.cover_lines,
  cover_title_size = excluded.cover_title_size,
  cover_note = excluded.cover_note,
  cover_rtl = excluded.cover_rtl,
  preview = excluded.preview,
  featured = excluded.featured,
  published = excluded.published,
  position = excluded.position,
  updated_at = now();

commit;

-- Vérification : comptez respectivement 3, 9, 6, 4, 24, 12 et 15 lignes. ----
select 'categories' as table_name, count(*) as lignes from public.categories
union all select 'subjects', count(*) from public.subjects
union all select 'resource_types', count(*) from public.resource_types
union all select 'subject_groups', count(*) from public.subject_groups
union all select 'subject_group_items', count(*) from public.subject_group_items
union all select 'levels', count(*) from public.levels
union all select 'resources', count(*) from public.resources;
