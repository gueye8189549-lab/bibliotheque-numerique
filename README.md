# LE RENDEZ-VOUS DU SAVOIR — Bibliothèque scolaire numérique

> *« La réussite n'est rien d'autre que la volonté. »*

**Le Rendez-vous du Savoir** est une bibliothèque scolaire numérique en français, pensée pour les élèves du **Primaire**, du **Collège** et du **Secondaire**. Chaque ressource se trouve en quelques gestes : **Catégorie → Niveau → Matière → Ressources**.

Le site fonctionne entièrement dans le navigateur, sans serveur applicatif. L'accès à la bibliothèque est **gratuit mais réservé aux visiteurs disposant d'un compte** : la consultation du catalogue, la lecture en ligne, le téléchargement des PDF et « Mes lectures » nécessitent un **compte visiteur** (adresse e-mail, prénom facultatif, mot de passe), avec **confirmation d'e-mail**, **mot de passe oublié** et réinitialisation par e-mail. Sans compte, toute page protégée renvoie vers `#compte/inscription` avec le message « Créez votre compte pour accéder à la bibliothèque. » ; seuls les écrans de compte (`#compte…`), la page **Accès & mentions** (`#acces`) et l'espace d'administration (`#admin`) restent consultables sans compte. Après connexion (ou confirmation de l'e-mail), le visiteur retrouve automatiquement la page demandée. Toutes les fonctionnalités de lecture (lecteur PDF, favoris, historique, thème) sont conservées localement sur l'appareil du visiteur. Un espace d'administration protégé (`#admin`), adossé à Supabase Auth, permet à l'équipe de la bibliothèque d'ajouter, modifier et publier les ressources et d'héberger les PDF dans Supabase Storage.

---

## ✨ Ce que le site sait faire

- **Accueil éditorial** : logo et nom officiel, slogan, présentation courte, 3 grandes cartes **Primaire / Collège / Secondaire**, vue d'ensemble des 12 niveaux, 6 types de ressources, ressources « à la une », recherche rapide et chiffres clés.
- **Parcours guidé** : catégorie → niveau → matière → ressources, avec un fil d'Ariane et des liens vers les matières voisines.
- **Exception pédagogique gérée** : la Physique-Chimie n'apparaît ni en Sixième ni en Cinquième ; elle est introduite en Quatrième (une note l'explique sur la page du niveau).
- **Pages matière** : les ressources sont regroupées par type (Cours, Exercices, Corrigés, Devoirs, Compositions, Documents pédagogiques) avec compteurs ; un message clair s'affiche lorsqu'un type ou une matière n'a pas encore de ressource.
- **Catalogue complet** : recherche instantanée (insensible aux accents et à la casse), filtres par catégorie, niveau, matière, type de ressource et langue, tri (mise en avant, titre, auteur, nombre de pages), affichage grille ou liste, pagination « Afficher plus de ressources ». Sur mobile et tablette, les filtres s'ouvrent dans un tiroir latéral.
- **Fiche détaillée** de chaque ressource : catégorie, niveau, matière, type, résumé, métadonnées, aperçu réel de la première page, actions (lire, télécharger, enregistrer, partager) et suggestions « À découvrir également ».
- **Lecteur PDF intégré** : lecture en ligne dans une interface plein écran (plein écran, nouvel onglet et téléchargement), sans quitter le site. Sur les navigateurs Android, qui n'affichent pas les PDF dans une page, le lecteur propose d'ouvrir la ressource dans un nouvel onglet ou de la télécharger.
- **Mes lectures** : favoris et historique de lecture conservés dans le navigateur (`localStorage`), statistiques personnelles, reprise d'une lecture en un clic.
- **Compte visiteur obligatoire (`#compte`)** : l'accès à la bibliothèque (accueil, catalogue, fiches, lecture, téléchargement, mes lectures, à propos) exige un compte gratuit et actif. Inscription par e-mail avec confirmation, connexion, déconnexion, prénom modifiable, changement de mot de passe et **mot de passe oublié** avec lien de réinitialisation sécurisé. Sans compte, toute page protégée redirige vers l'inscription avec un message dédié et revient à la page demandée après connexion. Seules les pages `#compte`, `#acces` et `#admin` restent publiques. La session visiteur est distincte de celle de l'administration. Voir « Comptes visiteurs ».
- **Confort** : thème clair / sombre mémorisé, interface responsive (Android, iPhone, tablettes, ordinateurs), navigation au clavier, lien profond vers une ressource (`?livre=<id>`).
- **Base Supabase (option)** : le catalogue et la taxonomie peuvent être lus depuis une base Supabase (clé publique publishable/anon + RLS), avec repli local automatique si la base est vide ou injoignable. Voir « Base de données Supabase ».
- **Espace d'administration protégé (`#admin`)** : connexion par e-mail et mot de passe via **Supabase Auth**, réservée aux comptes autorisés (RLS d'écriture), pour créer, modifier, mettre en avant, dépublier (brouillon) ou supprimer des ressources et téléverser PDF et aperçus dans **Supabase Storage**. Voir « Espace d'administration ».
- **Hébergement en ligne** : le dossier est prêt pour **GitHub Pages** (site statique sans build, workflow fourni) ou tout autre hébergeur statique. Voir « Publier le site sur GitHub Pages ».
- **Hors ligne / local** : polices et icônes chargées localement, aucune dépendance externe (hors Supabase si activé), aucun traceur.

---

## 🚀 Lancer le site

Trois façons, de la plus simple à la plus « développeur » :

### 1. Double-cliquer sur `index.html`

Le site s'ouvre directement dans votre navigateur par défaut et toutes les fonctionnalités (y compris la lecture des PDF) fonctionnent. C'est la méthode la plus rapide.

> Certains navigateurs restreignent ponctuellement le stockage local ou l'affichage des PDF en `file://`. En cas de souci, passez à la méthode 2 ou 3.

### 2. Double-cliquer sur `demarrer.bat` (Windows)

Le script démarre un petit serveur local avec Python puis ouvre `http://localhost:8000/index.html` dans votre navigateur. Laissez la fenêtre noire ouverte pendant la consultation ; fermez-la pour arrêter le serveur.

### 3. En ligne de commande

```powershell
cd "C:\Users\ELECTRONIK SERVICES\Desktop\bibliotheque-numerique"
python -m http.server 8000
```

Puis ouvrez <http://localhost:8000/index.html>.

> **Prérequis** : Python 3 uniquement pour les méthodes 2 et 3. Aucun `npm install`, aucune compilation.

---

## 🗄️ Base de données Supabase

Le site peut lire tout son contenu — catégories, niveaux, matières, types de ressources et ressources — depuis une base **Supabase** (PostgreSQL en ligne). Sans configuration, ou si la base est vide / momentanément injoignable, il continue de fonctionner avec les données locales de `data/books.js`.

### Ce qui se passe au chargement

1. `data/books.js` charge le catalogue local (secours hors ligne).
2. `data/supabase.js` fournit l'URL et la clé publique du projet, si elles sont renseignées.
3. `assets/js/account.js` capture les éventuels paramètres d'un lien e-mail (confirmation ou réinitialisation du mot de passe), prépare l'espace « Mon compte » (`#compte`) et applique la **garde d'accès** : sans session visiteur, une page protégée demandée est immédiatement redirigée vers `#compte/inscription`, avant même le démarrage du routeur, pour qu'aucun contenu protégé n'apparaisse.
4. `assets/js/data-loader.js` interroge l'API REST auto-générée de Supabase (tables `categories`, `subjects`, `resource_types`, `subject_groups`, `subject_group_items`, `levels`, `resources`), remplace les données locales par celles de la base, puis lance l'application (`assets/js/app.js`), qui applique la même garde à chaque navigation et action protégée.
5. En cas de problème (base non initialisée, erreur réseau, délai dépassé), le site utilise automatiquement le catalogue local et l'explique dans la console du navigateur (avertissement `[RVS]`).

Pour vérifier la source active : dans la console du navigateur (F12), tapez `RVS_DATA_SOURCE` → `"supabase"` ou `"local"`.

### Étape 1 — Créer le projet Supabase

1. Connectez-vous sur <https://supabase.com/dashboard> avec votre compte GitHub, puis cliquez sur **New project**.
2. Choisissez l'organisation liée à votre compte, un nom de projet (par exemple `rvs-bibliotheque`), un mot de passe de base de données solide (à conserver) et la région la plus proche de vos visiteurs.
3. Attendez environ une minute que le projet soit prêt.

### Étape 2 — Créer les tables, la sécurité et les données de départ

1. Dans le tableau de bord du projet, ouvrez **SQL Editor** (menu de gauche) puis **New query**.
2. Ouvrez le fichier **`supabase/setup.sql`** de ce dossier, copiez tout son contenu et collez-le dans l'éditeur.
3. Cliquez sur **Run** (ou `Ctrl + Entrée`).
4. Le dernier résultat doit afficher exactement :

| table_name | lignes |
| --- | --- |
| categories | 3 |
| subjects | 9 |
| resource_types | 6 |
| subject_groups | 4 |
| subject_group_items | 24 |
| levels | 12 |
| resources | 15 |

> `setup.sql` = `schema.sql` (structure, index, trigger et sécurité RLS en lecture seule) + `seed.sql` (données de départ générées depuis `data/books.js`). Les trois fichiers sont ré-exécutables sans risque : `seed.sql` met à jour les lignes de départ sans toucher aux ressources que vous avez ajoutées vous-même.
>
> ⚠️ Si vous avez déjà installé l'espace d'administration (`supabase/admin.sql`), **relancez `supabase/admin.sql` après toute ré-exécution de `setup.sql` ou `schema.sql`** : ces derniers réinitialisent les politiques RLS et les droits d'écriture sur les tables. `admin.sql` est sans risque et peut être relancé à tout moment.

### Étape 3 — Relier le site au projet

1. Dans Supabase, projet ouvert, cliquez sur **Connect** (bouton en haut de la page) : la fenêtre affiche l'**URL du projet** (`https://…supabase.co`) et la clé publique, prêtes à copier. Vous pouvez aussi ouvrir **Project Settings** (roue dentée) → **API Keys** :
   - onglet **Publishable and secret API keys** → copiez la **Publishable key** (`sb_publishable_…`, recommandée) ;
   - ou onglet **Legacy anon, service_role API keys** → copiez la clé **anon** (long JWT commençant par `eyJ…`), également acceptée.
2. Ouvrez **`data/supabase.js`** et renseignez les deux champs :

```js
window.RVS_SUPABASE = window.RVS_SUPABASE || {
  url: "https://votre-projet.supabase.co",
  anonKey: "sb_publishable_votre_cle_publique"
};
```

   (Avec l'ancienne clé anon : `anonKey: "eyJhbGciOi…"`.)
3. Rechargez le site (cela fonctionne aussi en ouvrant `index.html` directement, en `file://`). Dans la console, le message `[RVS] Données chargées depuis Supabase : 12 niveau(x), 9 matière(s), 15 ressource(s).` confirme la connexion.

> ⚠️ **N'utilisez jamais une clé secrète dans le site** (`service_role`, `secret`, `sb_secret_…`) : elle donne tous les droits et contourne la RLS. La clé **publishable** (ou l'ancienne **anon**) est prévue pour être publique ; avec les politiques RLS installées par `schema.sql` + `admin.sql`, les visiteurs ne peuvent que **lire** les contenus publiés, et seuls les administrateurs connectés (Supabase Auth) peuvent écrire. Le site refuse d'ailleurs automatiquement toute clé secrète (`sb_secret_…` ou JWT `service_role`) : il bascule en mode local sans l'envoyer sur le réseau. Le fichier `data/supabase.js` ne doit jamais contenir d'autre clé que la clé publique.

### Étape 4 — Héberger les PDF et les aperçus dans Supabase Storage

Le script `supabase/admin.sql` (étape 5) crée automatiquement le bucket public **`books`** (limite 50 Mo par fichier, types PDF, JPG, PNG et WebP) et ses règles d'accès. L'hébergement des fichiers se fait ensuite en un clic depuis l'espace d'administration :

1. Lancez le site en local via `demarrer.bat` (ou en ligne sur GitHub Pages) — **pas en `file://`**, la migration lit les fichiers locaux par requête HTTP.
2. Ouvrez `#admin`, connectez-vous, puis cliquez sur **Héberger les fichiers**.
3. Chaque PDF local `books/<id>.pdf` est envoyé vers `books/<id>.pdf` dans Supabase Storage, chaque aperçu `assets/img/previews/<id>.jpg` vers `books/previews/<id>.jpg`, puis son adresse en base est remplacée par l'URL publique `https://<projet>.supabase.co/storage/v1/object/public/books/…`. Le journal affiche la progression ; en cas d'échec partiel, un bouton **Réessayer les fichiers restants** ne renvoie que les fichiers manquants. Les fichiers d'origine ne sont pas supprimés.

> **Sans l'espace d'administration**, vous pouvez aussi créer le bucket `books` (public) à la main dans **Storage → New bucket**, y déposer les fichiers et coller leur URL publique dans la colonne `file` (et `preview`) de chaque ressource, via le Table Editor ou le SQL Editor. La colonne `file` accepte un chemin relatif (`books/mon-cours.pdf`) ou une URL complète.

### Les tables

| Table | Rôle | Colonnes principales |
| --- | --- | --- |
| `categories` | Les 3 catégories | `id`, `label`, `tagline`, `description`, `icon`, `accent`, `position` |
| `subjects` | Les matières | `id`, `label`, `icon`, `description`, `position` |
| `resource_types` | Les 6 types de ressources | `id`, `label`, `tagline`, `description`, `icon`, `position` |
| `subject_groups` | Groupes de matières | `id`, `label`, `position` |
| `subject_group_items` | Matières de chaque groupe, dans l'ordre | `group_id`, `subject_id`, `position` |
| `levels` | Les 12 niveaux | `id`, `label`, `category_id`, `group_id`, `tagline`, `position`, `exclude_subjects` |
| `resources` | Les ressources (PDF) | `id`, `title`, `subtitle`, `author`, `source`, `year`, `pages`, `language`, `audience`, `category_id`, `level_id`, `subject_id`, `type_id`, `file`, `size`, `tags`, `description`, `cover_palette`, `cover_motif`, `cover_lines`, `cover_title_size`, `cover_note`, `cover_rtl`, `preview`, `featured`, `published`, `position` |

Correspondance avec le vocabulaire de `data/books.js` : `category_id` → `category`, `level_id` → `level`, `subject_id` → `subject`, `type_id` → `type`, `position` → ordre d'affichage (`order` pour les niveaux), `exclude_subjects` → `excludeSubjects` ; les colonnes `cover_*` forment l'objet `cover` (`palette`, `motif`, `lines`, `titleSize`, `note`, `rtl`).

### Étape 5 — Activer l'espace d'administration

1. Ouvrez **SQL Editor → New query**, collez tout le contenu de **`supabase/admin.sql`** et cliquez sur **Run**. Ce script crée la table `public.admins`, la fonction `public.rvs_is_admin()`, les politiques RLS d'écriture réservées aux administrateurs, les droits nécessaires et le bucket Storage `books` (public) avec ses règles.
2. Dans **Authentication → Users → Add user → Create new user**, saisissez l'e-mail et le mot de passe de l'administrateur et cochez **Auto Confirm User** (sinon la connexion sera refusée tant que l'adresse n'est pas confirmée).
3. Autorisez ce compte en SQL : `insert into public.admins (email) values ('vous@exemple.com') on conflict (email) do nothing;`
4. Ouvrez `index.html#admin` (lien **Administration** dans le pied de page) et connectez-vous. Détails et sécurité : voir « Espace d'administration » ci-dessous.

### Gérer le contenu dans Supabase

Le moyen recommandé est l'**espace d'administration `#admin`** (voir la section suivante), qui écrit dans les mêmes tables avec des contrôles de saisie, la gestion des brouillons et le téléversement des fichiers. Les modifications restent bien sûr possibles directement dans le tableau de bord Supabase (Table Editor ou SQL Editor) et sont visibles sur le site dès le rechargement de la page :

- **Ajouter une ressource** : Table Editor → table `resources` → **Insert row**, ou en SQL :

```sql
insert into public.resources
  (id, title, author, pages, category_id, level_id, subject_id, type_id, file)
values
  ('mon-cours', 'Mon cours', 'Nom de l''auteur', 120, 'college', 'quatrieme', 'mathematiques', 'cours', 'books/mon-cours.pdf');
```

Les autres colonnes ont des valeurs par défaut (couverture bleue `royal` / `code`, langue `Français`, publiée, non mise en avant) ; `id` est un identifiant court en minuscules, chiffres et tirets.

- **Masquer une ressource sans la supprimer** : passer `published` à `false`.
- **Mettre une ressource à la une** : `featured = true`.
- **Changer une ressource de niveau, matière ou type** : modifier `level_id`, `subject_id` ou `type_id`.
- **Matières d'un niveau** : ajouter ou retirer une ligne dans `subject_group_items` pour le groupe concerné (`primaire`, `college`, `seconde`, `premiere-terminale`) ; utiliser `levels.exclude_subjects` pour une exception propre à un niveau (ex. `{physique-chimie}` en Sixième et Cinquième).
- **Changer l'ordre d'affichage** : colonne `position` (les valeurs vides passent à la fin).

> En mode Supabase, `data/books.js` ne sert plus que de secours hors ligne. Il n'est utile de le modifier que si vous voulez que ce secours reflète aussi vos changements (facultatif).

---

## 🔐 Espace d'administration (`#admin`)

L'espace d'administration est une page du site (lien **Administration** dans le pied de page, ou adresse `index.html#admin`). Il permet de gérer toute la bibliothèque sans ouvrir le tableau de bord Supabase, depuis un ordinateur ou un téléphone.

### Se connecter

- **Prérequis** : avoir exécuté `supabase/admin.sql`, créé le compte administrateur dans **Authentication → Users → Add user** (case **Auto Confirm User** cochée) et ajouté son adresse dans la table `public.admins` (voir « Étape 5 »).
- Saisissez l'e-mail et le mot de passe du compte sur `#admin`. Le site obtient un jeton auprès de **Supabase Auth** (`/auth/v1/token`) puis vérifie l'autorisation auprès de la fonction `public.rvs_is_admin()`. En cas de succès, le jeton est conservé dans le `localStorage` du navigateur (`rvs:admin-session`) et renouvelé automatiquement ; il est effacé à la déconnexion ou s'il expire.
- Des écrans dédiés expliquent quoi faire si `admin.sql` n'a pas encore été exécuté (« Espace d'administration à activer »), si le compte n'est pas autorisé (« Compte non autorisé », avec la commande SQL à copier) ou si le site tourne en mode local / hors ligne.

> 🔒 **Sécurité** : aucun mot de passe, aucune clé secrète et aucun jeton n'est écrit dans les fichiers du site. Le navigateur ne reçoit que le jeton de session de l'administrateur connecté. Côté base, toutes les écritures (insert, update, delete) et tous les téléversements Storage sont refusés par la RLS à quiconque n'est pas un utilisateur Supabase connecté dont l'e-mail figure dans `public.admins`. Ne publiez jamais `data/supabase.js` avec une clé `sb_secret_…` / `service_role`.

### Ce que l'on peut faire

- **Tableau de bord** : compteurs (ressources, publiées, brouillons, à la une), recherche instantanée (titre, identifiant, matière, niveau, auteur), liste complète y compris les brouillons, badges « Publiée », « Brouillon », « À la une », « PDF local / PDF dans Storage », « Aperçu local / Aperçu hébergé ».
- **Créer une ressource** : formulaire complet (titre, identifiant généré automatiquement depuis le titre ou saisi à la main, auteur, source, sous-titre, public, année, pages, langue, taille, mots-clés, description, classement catégorie → niveau → matière → type, couverture : palette, motif, note, taille du titre, lignes, texte de droite à gauche, publication, mise à la une, position). Les matières proposées suivent le niveau (la Physique-Chimie reste exclue en Sixième et en Cinquième).
- **Fichiers** : indiquez une adresse/chemin existant (`books/…` ou URL complète) ou téléversez un **PDF** (50 Mo max) ; il est envoyé dans le bucket `books` sous le nom `<identifiant>.pdf` et son URL publique est enregistrée. Même principe pour l'**aperçu** (JPG, PNG ou WebP), envoyé dans `books/previews/<identifiant>.<ext>`. Téléverser un nouveau fichier remplace l'ancien (même nom de destination).
- **Modifier / supprimer** : l'identifiant n'est pas modifiable en édition (il sert au lien `?livre=…` et au nom du fichier PDF). La suppression demande confirmation ; elle retire la ligne en base mais **ne supprime pas** les fichiers déjà hébergés dans Storage.
- **Héberger les fichiers dans Supabase Storage** : la carte affichée tant qu'il reste des fichiers locaux ouvre un journal détaillé de migration (PDF puis aperçus), avec reprise des seuls fichiers en échec. À lancer depuis un site servi en `http://` ou `https://` (pas `file://`), par exemple avec `demarrer.bat` ou depuis GitHub Pages.

### Fichiers et SQL concernés

| Fichier | Rôle |
| --- | --- |
| `supabase/admin.sql` | Table `public.admins(email)`, fonction `public.rvs_is_admin()`, politiques RLS d'écriture pour les administrateurs connectés, droits `insert/update/delete` sur les 7 tables, bucket public `books` (50 Mo, PDF/JPG/PNG/WebP) et politiques Storage. Script ré-exécutable ; à relancer après `setup.sql` ou `schema.sql`. |
| `assets/js/admin.js` | Toute la logique de l'espace d'administration (session, vues, formulaires, CRUD, téléversements, migration). Chargé par `data-loader.js` après `app.js`. |
| `assets/css/styles.css` | Section « Espace d'administration » (thèmes clair/sombre, responsive). |
| `index.html` | Section `#page-admin` et lien **Administration** dans le pied de page. |

---

## 👤 Comptes visiteurs (`#compte`)

Le compte visiteur est **obligatoire** pour utiliser la bibliothèque : accueil, catalogue, fiches, lecture en ligne, téléchargement, « Mes lectures » et « À propos » exigent une session visiteur active. Seuls les écrans de compte (`#compte…`), la page **Accès & mentions** (`#acces`) et l'espace d'administration (`#admin`) sont accessibles sans compte. La session visiteur est **distincte** de la session d'administration (`rvs:admin-session`) et ne donne **aucun droit d'écriture** sur les tables ni sur Storage : l'espace `#admin` reste réservé aux e-mails listés dans `public.admins`.

### Garde d'accès

- **Routes protégées** : `#accueil`, `#catalogue`, `#categorie/…`, `#niveau/…`, `#matiere/…`, `#mes-lectures` et `#a-propos` (ainsi que la racine sans hash et les hash inconnus, ramenés à l'accueil).
- **Sans compte** : toute route protégée redirige vers `#compte/inscription` (sans entrée d'historique) et affiche le message « Créez votre compte pour accéder à la bibliothèque. ». Le formulaire d'inscription apparaît directement, avec un lien vers la connexion pour les visiteurs déjà inscrits.
- **Retour à la page demandée** : la destination est mémorisée (`rvs:account-next`), débarrassée de tout paramètre d'authentification, puis rétablie automatiquement après connexion, après clic sur le lien de confirmation d'e-mail ou après réinitialisation du mot de passe. Les liens profonds `?livre=<id>` sont conservés : après connexion, le catalogue s'ouvre avec la fiche du livre demandée.
- **Contrôle à l'exécution** : la garde s'applique aussi aux actions protégées (ouverture d'une fiche, du lecteur, ajout aux favoris), aux liens du menu et du pied de page, ainsi qu'à la navigation entre onglets. À la déconnexion, à l'expiration de la session ou si le renouvellement est refusé, la page en cours est refermée et l'écran d'inscription reprend la main avec la destination mémorisée.
- **Garde synchrone** : `account.js` applique la redirection avant le chargement du routeur (`data-loader.js`), de sorte qu'aucune page protégée n'est visible sans session, même si le chargement est ralenti ou bloqué.
- **Mode hors ligne** : si Supabase n'est pas configuré ou est injoignable, les comptes sont indisponibles et l'accès à la bibliothèque est suspendu (écran « Comptes indisponibles pour le moment ») ; la page `#acces` reste consultable.

### Adresses

| Vue | Adresse |
| --- | --- |
| Mon compte (connexion, inscription ou profil selon la session) | `index.html#compte` |
| Connexion | `index.html#compte/connexion` |
| Créer un compte | `index.html#compte/inscription` |
| Mot de passe oublié | `index.html#compte/mot-de-passe-oublie` |
| Nouveau mot de passe (depuis un lien reçu par e-mail) | `index.html#compte/nouveau-mot-de-passe` |
| Accès & mentions (publique) | `index.html#acces` |
| Administration (connexion publique, écriture réservée à l'équipe) | `index.html#admin` |

Une sous-route inconnue (ou `#compte/inscription` / `#compte/connexion` quand on est déjà connecté) est ramenée vers `#compte`. L'accès se fait par le bouton **Mon compte** de l'en-tête, le menu mobile ou le pied de page. Le lien **Mot de passe oublié ?** de la connexion administrateur renvoie vers le même formulaire. La page `#acces` (lien **Accès & mentions** dans le pied de page) présente les conditions d'accès, la protection des données et les mentions légales sans exiger de compte.

### Ce que l'on peut faire

- **Créer un compte** : adresse e-mail, prénom facultatif (2 à 40 caractères) et mot de passe (8 caractères minimum, avec confirmation et bouton œil). La confirmation d'e-mail est conservée : le compte devient actif après le clic sur le lien reçu. En attendant, un message invite à ouvrir ce lien, avec un bouton pour renvoyer l'e-mail de confirmation ; la page demandée avant l'inscription reste mémorisée.
- **Confirmer son adresse** : le lien du message connecte automatiquement le visiteur et le ramène à la page demandée (ou affiche son profil s'il n'y avait pas de destination), avec un message de confirmation.
- **Se connecter / se déconnecter** : la session est mémorisée dans le navigateur, rafraîchie avant expiration et synchronisée entre les onglets ouverts (connexion ou déconnexion répercutée immédiatement : un onglet sur une page protégée est ramené à l'inscription si un autre onglet se déconnecte).
- **Gérer son profil** : prénom modifiable ou effaçable, statistiques de lecture, changement de mot de passe (mot de passe actuel + nouveau + confirmation), déconnexion.
- **Mot de passe oublié** : saisie de l'adresse e-mail, envoi d'un lien de réinitialisation, puis choix d'un nouveau mot de passe sur `#compte/nouveau-mot-de-passe`. Le lien est à usage unique et expire au bout d'un délai défini par Supabase ; un lien expiré propose d'en redemander un. Une fois le mot de passe enregistré, le visiteur retrouve la page qu'il demandait avant la réinitialisation.
- **Messages clairs** : erreurs de champs sous chaque champ (focus automatique), messages de succès en bandeau et notifications, pannes réseau signalées sans perdre la saisie, mode hors ligne si Supabase n'est pas configuré (« Comptes indisponibles pour le moment ») : l'accès à la bibliothèque est alors suspendu, car la session ne peut pas être vérifiée.

### Configuration Supabase nécessaire

1. **Authentication → Providers → Email** : activez le fournisseur **Email** et vérifiez que **Confirm email** est activé (dans un projet neuf, Supabase n'accepte pas la première connexion avant confirmation si cette option est active ; sinon, décochez-la pour un test). Le site gère les deux cas ; avec la confirmation activée, l'inscription affiche « Vérifiez votre boîte mail » tant que le lien n'a pas été ouvert.
2. **Authentication → URL Configuration** : renseignez **Site URL** avec l'adresse publiée (`https://gueye8189549-lab.github.io/bibliotheque-numerique/`) et ajoutez dans **Redirect URLs** les adresses autorisées, par exemple `https://gueye8189549-lab.github.io/bibliotheque-numerique/**` et, pour les essais locaux, `http://localhost:8000/**` (ou `http://127.0.0.1:8000/**`). Sans cela, les liens de confirmation et de réinitialisation renvoyés par e-mail peuvent pointer vers une mauvaise adresse ; le module restaure ensuite la page demandée (`rvs:account-next`).
3. **E-mails** : l'envoi utilise le service d'e-mails intégré de Supabase (quota horaire limité) ou votre **SMTP personnalisé** (Authentication → SMTP Settings). Les modèles d'e-mails se personnalisent dans **Authentication → Email Templates** (templates *Confirm signup* et *Reset password*).
4. **Comptes** : les inscriptions créées depuis le site apparaissent dans **Authentication → Users**. Les supprimer ou les modifier se fait dans le tableau de bord Supabase. Aucune table supplémentaire n'est nécessaire, et aucun compte visiteur n'a accès à l'administration.

> 🔒 **Sécurité** : le site n'utilise que l'**URL du projet** et la **clé publique** de `data/supabase.js` (`sb_publishable_…` ou ancienne clé anon). Les appels anonymes (inscription, connexion, mot de passe oublié, renvoi de confirmation, vérification) n'envoient que l'en-tête `apikey` ; les appels authentifiés (profil, mot de passe, déconnexion) envoient `Authorization: Bearer <access_token>` et jamais la clé publique. Une clé secrète (`sb_secret_…` / `service_role`) est refusée et le module passe en mode hors ligne sans l'envoyer sur le réseau. Les jetons de session sont stockés uniquement dans le `localStorage` du visiteur (`rvs:user-session`) ; le paramètre PKCE éventuel (`rvs:account-pkce`) est effacé après usage. Les paramètres présents dans l'URL (jetons, `code`, `token_hash`, erreurs) sont capturés au chargement puis **retirés de la barre d'adresse** (`history.replaceState`). La destination mémorisée (`rvs:account-next`) est validée : elle n'accepte qu'une route interne protégée (jamais `#admin`, `#compte`, `#acces` ni une adresse externe), retire les paramètres d'authentification et est supprimée dès qu'elle est consommée.

### Flux des liens reçus par e-mail

- **Lien usuel (flux implicite)** : Supabase redirige vers l'adresse configurée avec les jetons dans le fragment (`#access_token=…&refresh_token=…&type=recovery` ou `type=signup`). Le module les adopte, vérifie l'utilisateur (`GET /auth/v1/user`) puis nettoie l'URL vers la page demandée (`rvs:account-next`), `#compte` ou `#compte/nouveau-mot-de-passe`.
- **`?token_hash=…&type=…`** : vérifié auprès de `POST /auth/v1/verify` avant d'ouvrir la session ; pour `type=signup`, le visiteur est ensuite ramené à la page demandée avec le message « Votre adresse e-mail est confirmée. Vous êtes connecté(e). » ; pour `type=recovery`, la vue « Nouveau mot de passe » s'ouvre.
- **`?code=…` (PKCE)** : échangé via `POST /auth/v1/token?grant_type=pkce` avec le vérificateur conservé dans `rvs:account-pkce` du navigateur qui a fait la demande ; sans ce vérificateur, un message explique que le lien doit être ouvert dans le même navigateur.
- **Lien expiré ou en erreur** : écrans dédiés « Réinitialisation du mot de passe » (lien expiré) ou « Lien invalide ou expiré », avec liens pour demander un nouveau lien ou revenir à la connexion.

### Fichiers concernés

| Fichier | Rôle |
| --- | --- |
| `assets/js/account.js` | Module complet des comptes visiteurs obligatoires : configuration, client REST Supabase Auth, session et rafraîchissement, synchronisation inter-onglets, capture des liens e-mail, **garde d'accès** (redirection vers l'inscription, destination mémorisée), vues et formulaires, validation et messages. Chargé dans `index.html` après `data/supabase.js` et avant `data-loader.js`. |
| `assets/css/styles.css` | Styles `.account-*`, message de verrouillage (`#accountGateNotice`), page `#page-acces`, bouton **Mon compte** de l'en-tête, badge du menu mobile, thème sombre, responsive et `prefers-reduced-motion`. |
| `index.html` | Sections `#page-compte` (`data-page="compte"`) et `#page-acces` (`data-page="acces"`), bouton `#accountNavBtn`, lien du menu mobile, liens du pied de page, icônes SVG (`user`, `mail`, `lock`, `eye`, `eye-off`) et chargement d'`account.js`. |
| `assets/js/app.js` | Route `compte` et route `acces` dans `ROUTES`, garde d'accès (`PUBLIC_ROUTES`, `gateRoute`, `accessTargetFromLocation`, `onAuthChange` sur `rvs:auth`), titres d'onglet, état actif de la navigation et API `RVSApp`. |
| `assets/js/admin.js` | Lien **Mot de passe oublié ?** dans la connexion administrateur. |

### API, événements et stockage

- `window.RVSAccount` : `isAuthenticated()`, `hasSession()`, `requireAccess(raw)`, `rememberTarget(raw)`, `consumeTarget()`, `readTarget()`, `refreshSession()`, `signOut()`, `getSession()`.
- `window.RVSApp` : `version`, `routes`, `isAuthenticated()`, `openAfterAuth(target)` (rouvre la page demandée après connexion si la session est active et si la cible est une route protégée valide).
- Événement `rvs:auth` (émis sur `document`) : `detail.authenticated` indique l'état de la session après chaque connexion, déconnexion, expiration ou synchronisation entre onglets ; le routeur s'en sert pour refermer une page protégée devenue inaccessible.
- Clés de stockage locales : `rvs:user-session` (session visiteur : jetons, expiration, profil), `rvs:account-next` (destination protégée à rouvrir après connexion, supprimée après usage), `rvs:account-pkce` (vérificateur PKCE temporaire), `lumen:favorites`, `lumen:history`, `lumen:theme` (inchangées). La session administrateur reste dans `rvs:admin-session`.

### Vérifications rapides

Après une modification du module de compte, contrôlez dans une fenêtre de navigation privée :

1. `index.html` sans session → redirection vers `#compte/inscription`, formulaire d'inscription et message « Créez votre compte pour accéder à la bibliothèque. ».
2. `index.html#acces` et `index.html#admin` → accessibles sans compte, sans message de verrouillage ; un lien protégé depuis `#acces` déclenche bien la garde.
3. Création de compte → e-mail de confirmation → clic sur le lien → arrivée sur la page demandée (par exemple `index.html#catalogue` ou une fiche `?livre=…`), avec le message de confirmation.
4. Déconnexion dans un onglet alors qu'un autre onglet affiche une page protégée → l'autre onglet revient à l'inscription en mémorisant sa page.
5. Session expirée ou supprimée → renouvellement silencieux si possible, sinon retour à l'inscription avec la page demandée mémorisée.
6. Mise en page : `#compte/inscription` (verrouillée), `#page-acces` et le message de verrouillage restent lisibles sans débordement en 360 px, 390 px et 1440 px, en thème clair comme en thème sombre.

---

## 🌐 Publier le site sur GitHub Pages

> ✅ **Site en ligne :** <https://gueye8189549-lab.github.io/bibliotheque-numerique/> — dépôt public : <https://github.com/gueye8189549-lab/bibliotheque-numerique>. Le workflow GitHub Actions est déjà activé (source **GitHub Actions**) : chaque modification envoyée sur `main` est redéployée automatiquement en une à deux minutes.

Le site est entièrement statique (aucun build) : il peut être publié tel quel sur **GitHub Pages**, gratuitement pour un dépôt public. Deux fichiers préparent ce déploiement :

- **`.nojekyll`** : demande à GitHub Pages de servir les fichiers tels quels (sans transformation Jekyll). Il est surtout utile si vous déployez depuis une branche ; avec le workflow fourni (déploiement par artefact), il est facultatif mais inoffensif ;
- **`.github/workflows/pages.yml`** : workflow GitHub Actions qui publie la racine du dépôt à chaque envoi sur `main` / `master` (ou manuellement).

### Publier sans outil en ligne de commande (interface web GitHub)

1. Créez un compte sur <https://github.com> si besoin, puis un dépôt **public** (par exemple `bibliotheque-numerique`) via **New repository**.
2. Déposez le contenu du dossier du site dans le dépôt :
   - **Add file → Upload files** : glissez-déposez `index.html`, les dossiers `assets/`, `data/`, `books/`, `public/` (et `supabase/`, `README.md` si vous le souhaitez), puis **Commit changes**. Chaque fichier doit faire moins de 25 Mo pour le dépôt par glisser-déposer (les PDF actuels sont plus petits) ; `books/` peut être omis une fois tous les PDF hébergés dans Supabase Storage.
   - Les dossiers commençant par un point (`.github`, `.nojekyll`) sont parfois ignorés par le glisser-déposer. Créez-les directement sur GitHub : **Add file → Create new file**, nommez le fichier `.github/workflows/pages.yml` (la barre oblique crée les dossiers) et collez le contenu du fichier du même nom présent dans ce projet. (Facultatif avec le déploiement par Actions, `.nojekyll` peut être créé de la même façon.)
3. Dans le dépôt : **Settings → Pages → Build and deployment → Source** : choisissez **GitHub Actions**.
4. Ouvrez l'onglet **Actions** : le workflow « Déployer le site sur GitHub Pages » se lance à chaque envoi sur `main` (ou via **Run workflow**). Une fois vert, l'adresse du site est `https://<votre-compte>.github.io/<nom-du-depot>/` (également affichée dans **Settings → Pages**).
5. Pour mettre à jour le site : modifiez ou remplacez les fichiers dans le dépôt (interface web ou `git`), le déploiement se relance automatiquement en une à deux minutes.

> **À savoir** : les chemins du site sont relatifs, il fonctionne donc aussi dans un sous-dossier (`/<nom-du-depot>/`). Le lien profond `?livre=<id>`, les routes `#…` et l'espace `#admin` fonctionnent de la même façon. Le compte administrateur reste géré par Supabase : ne mettez jamais de mot de passe ni de clé secrète dans le dépôt. Un dépôt privé peut aussi être publié avec GitHub Pages si votre compte le permet (offre payante).

### Avec Git en ligne de commande (facultatif)

```powershell
cd "C:\Users\ELECTRONIK SERVICES\desktop\bibliotheque-numerique"
git init
git add .
git commit -m "Site Le Rendez-vous du Savoir"
git branch -M main
git remote add origin https://github.com/<votre-compte>/<nom-du-depot>.git
git push -u origin main
```

Puis, comme ci-dessus, choisissez **GitHub Actions** comme source dans **Settings → Pages**.

---

## 🧭 Le parcours et la taxonomie

### Les 3 catégories et leurs niveaux

| Catégorie | Niveaux | Matières |
| --- | --- | --- |
| **Primaire** | CI · CE1 · CE2 · CM1 · CM2 | Mathématiques, Français, Éveil scientifique, Histoire-Géographie |
| **Collège** | Sixième · Cinquième | Mathématiques, SVT, Français, Anglais, Histoire-Géographie *(pas de Physique-Chimie)* |
| **Collège** | Quatrième · Troisième | Mathématiques, Physique-Chimie, SVT, Français, Anglais, Histoire-Géographie |
| **Secondaire** | Seconde | Mathématiques, Physique-Chimie, SVT, Français, Anglais, Histoire-Géographie |
| **Secondaire** | Première · Terminale | Les 6 matières ci-dessus + **Informatique** + **Spiritualité & Langues** (matières déjà présentes dans le projet) |

Chaque niveau pointe vers un **groupe de matières** (liste ordonnée et sans doublon) et peut en exclure certaines : c'est ainsi que la Physique-Chimie est retirée de la Sixième et de la Cinquième sans dupliquer les listes.

### Les 6 types de ressources

| Type | Libellé affiché | Rôle |
| --- | --- | --- |
| `cours` | Cours | Leçons et cours complets |
| `exercices` | Exercices | Séries d'exercices pour s'entraîner |
| `corriges` | Corrigés | Corrigés détaillés et annales |
| `devoirs` | Devoirs | Devoirs surveillés et devoirs maison |
| `compositions` | Compositions | Compositions et épreuves types |
| `documents` | Documents pédagogiques | Supports complémentaires, fiches, documents |

### Les adresses (routes)

Le site est une page unique à routage par ancre (`#…`), ce qui permet de partager ou de mettre en favori n'importe quel niveau du parcours. **Toutes les vues de la bibliothèque exigent un compte visiteur**, sauf les écrans de compte, la page **Accès & mentions** et l'espace d'administration :

| Vue | Adresse | Accès sans compte |
| --- | --- | --- |
| Accueil | `index.html#accueil` | redirigé vers `#compte/inscription` |
| Catalogue | `index.html#catalogue` | redirigé vers `#compte/inscription` |
| Mes lectures | `index.html#mes-lectures` | redirigé vers `#compte/inscription` |
| À propos | `index.html#a-propos` | redirigé vers `#compte/inscription` |
| Catégorie | `index.html#categorie/primaire` · `#categorie/college` · `#categorie/secondaire` | redirigé vers `#compte/inscription` |
| Niveau | `index.html#niveau/college/sixieme` | redirigé vers `#compte/inscription` |
| Matière | `index.html#matiere/secondaire/terminale/mathematiques` | redirigé vers `#compte/inscription` |
| Fiche d'une ressource | `index.html?livre=<id>#catalogue` (ou simplement `?livre=<id>`) | redirigé vers `#compte/inscription` ; fiche rouverte après connexion |
| Mon compte (visiteur, obligatoire pour la bibliothèque) | `index.html#compte` · `#compte/connexion` · `#compte/inscription` · `#compte/mot-de-passe-oublie` · `#compte/nouveau-mot-de-passe` | public |
| Accès & mentions | `index.html#acces` | public |
| Administration | `index.html#admin` | public pour la connexion (écriture réservée à l'équipe) |

Les adresses invalides sont automatiquement ramenées vers la page la plus proche (par exemple une matière hors programme renvoie vers la page du niveau). Pour partager un lien profond vers une ressource à partir d'un fichier local, utilisez `index.html?livre=<id>` : un visiteur sans compte est d'abord invité à s'inscrire, puis la fiche demandée s'ouvre après connexion ou confirmation de son e-mail. L'espace `#admin` n'est pas référencé dans le menu principal : on y accède par le lien **Administration** du pied de page ou par l'adresse directe. Le compte visiteur est accessible par le bouton **Mon compte** de l'en-tête, le menu mobile et le pied de page ; la page **Accès & mentions** (`#acces`) est liée dans le pied de page et reste consultable librement.

---

## 📚 La collection

15 ressources sont actuellement disponibles, toutes rattachées au **Secondaire** : 12 en **Terminale** et 3 en **Première**. 5 sont mises en avant sur l'accueil.

| Niveau | Matière | Type | Ressource | Auteur |
| --- | --- | --- | --- | --- |
| Terminale | Mathématiques | Cours | *Algèbre 3 — Algèbre linéaire* | Abdelkader Zekhnini |
| Terminale | Mathématiques | Cours | *Algèbre — Cours de Mathématiques 1* | Mustapha Mechab |
| Terminale | Mathématiques | Cours | *Analyse 2* | Zouheir Amara |
| Terminale | Mathématiques | Cours | *Analyse combinatoire & probabilités* | M. L. Diagne |
| Terminale | Mathématiques | Corrigés | *Examens nationaux corrigés — Maths 2BAC SM* | Mohamed Souhail |
| Terminale | Physique-Chimie | Cours | *Mécanique du point matériel* | A. Errahmani |
| Terminale | Physique-Chimie | Exercices | *Physique Terminale S* | Mohamed Caambane |
| Terminale | Informatique | Cours | *Apprenez à programmer en C !* | Mathieu Nebra |
| Terminale | Informatique | Cours | *Programmation orientée objet en Java* | Mohammed Gabli |
| Terminale | Informatique | Cours | *Architecture des ordinateurs* | Jeremy Fix |
| Terminale | Informatique | Cours | *Les Réseaux sur TCP/IP* | Ibtissam Arrassen |
| Terminale | Informatique | Documents pédagogiques | *Les pointeurs en C* | Support de cours |
| Première | Informatique | Cours | *Programmation Web 1* | Youssef Douzi |
| Première | Spiritualité & Langues | Documents pédagogiques | *La Science divine et la spiritualité* | Brahima Ouattara |
| Première | Spiritualité & Langues | Documents pédagogiques | *Fakihatou Toulab* (arabe) | El Hadj Malick Sy |

Les niveaux du Primaire, du Collège, la Seconde et les autres matières de Première/Terminale sont déjà en place dans le parcours : ils affichent « Ressources en préparation » et se remplissent dès qu'une ressource leur est rattachée.

Chaque ressource possède une couverture SVG originale, générée par le site à partir d'une palette bleue et d'un motif définis dans le catalogue.

---

## 🗂 Structure du projet

```text
bibliotheque-numerique/
├── index.html                  # Page unique (accueil, catégorie, niveau, matière, catalogue, mes lectures, à propos, #compte, #acces, #admin)
├── demarrer.bat                # Lancement du serveur local sous Windows
├── .nojekyll                   # Pour GitHub Pages : servir les fichiers tels quels
├── .github/
│   └── workflows/
│       └── pages.yml           # Workflow GitHub Actions : déploiement sur GitHub Pages
├── README.md
├── data/
│   ├── books.js                # Données locales : site, taxonomie et 15 ressources (secours hors ligne)
│   └── supabase.js             # Connexion Supabase : URL du projet + clé publique (publishable / anon)
├── supabase/
│   ├── schema.sql              # Tables, index, trigger et sécurité RLS (lecture seule)
│   ├── seed.sql                # Données de départ (taxonomie + 15 ressources)
│   ├── setup.sql               # Tout-en-un : schema.sql + seed.sql (à coller dans le SQL Editor)
│   └── admin.sql               # Espace d'administration : admins, rvs_is_admin(), RLS d'écriture, bucket books
├── books/                      # Les 15 fichiers PDF (tant qu'ils ne sont pas hébergés dans Supabase Storage)
├── public/
│   └── images/
│       ├── logo-rvs.svg        # Logo de secours (utilisé si logo-rvs.png est absent)
│       └── logo-rvs.png        # Logo officiel animé (emblème circulaire, 512 × 512 px)
└── assets/
    ├── css/
    │   ├── fonts.css           # Déclarations @font-face locales
    │   └── styles.css          # Thème complet (clair/sombre, responsive, tiroir de filtres, comptes, accès, administration)
    ├── fonts/                  # Polices Newsreader & Karla (fichiers WOFF2 locaux)
    ├── img/
    │   ├── favicon.svg         # Favicon de secours aux couleurs du site
    │   └── previews/           # Aperçus JPG de la première page de chaque ressource
    └── js/
        ├── account.js          # Comptes visiteurs obligatoires (#compte) : Supabase Auth, session, liens e-mail, garde d'accès (chargé avant data-loader.js)
        ├── data-loader.js      # Lit Supabase (si configuré) puis lance app.js et admin.js — repli local automatique
        ├── app.js              # Toute la logique publique (routage, garde d'accès, couvertures, catalogue, lecteur, favoris…)
        └── admin.js            # Espace d'administration (#admin) : connexion, CRUD, téléversements, migration Storage
```

Aucune étape de build : les fichiers sont servis tels quels.

---

## 🖼 Le logo

Le logo officiel est déposé dans **`public/images/logo-rvs.png`** : l'emblème circulaire « Le Rendez-vous du Savoir » (512 × 512 px, coins transparents). Il est utilisé automatiquement :

- dans l'en-tête et le pied de page (badge circulaire) ;
- sur l'accueil, à côté du nom et du slogan ;
- comme favicon de l'onglet du navigateur.

Le logo est **animé** en CSS : léger flottement, anneau lumineux en orbite et halo qui respire. L'animation s'arrête automatiquement si le visiteur a activé « réduire les animations » dans son système. Pour changer de logo, remplacez simplement `public/images/logo-rvs.png` (fichier carré, fond transparent de préférence, environ 512 × 512 px).

Tant que `logo-rvs.png` n'est pas présent, le site affiche automatiquement le logo de secours **`public/images/logo-rvs.svg`** (même emblème bleu : étoile, livre ouvert et rayons) : aucune erreur visible, le site reste complet. Une requête 404 sur `logo-rvs.png` dans la console du navigateur est donc normale avant l'ajout du fichier.

---

## ➕ Ajouter ou modifier une ressource

**En mode Supabase** (site relié à la base) : le plus simple est l'**espace d'administration `#admin`** (voir « Espace d'administration ») — formulaire complet, téléversement du PDF et de l'aperçu dans Supabase Storage, brouillons, suppression guidée. Vous pouvez aussi intervenir directement dans la table `public.resources` (voir « Gérer le contenu dans Supabase » ci-dessus).

**En mode local** (sans Supabase, ou pour tenir à jour le secours hors ligne), tout vit dans **`data/books.js`** :

1. Déposez le fichier PDF dans le dossier `books/` (nommez-le avec des minuscules et des tirets, par exemple `mon-nouveau-cours.pdf`).
2. (Optionnel mais recommandé) Ajoutez un aperçu de la première page dans `assets/img/previews/mon-nouveau-cours.jpg`.
3. Ouvrez `data/books.js` et ajoutez un bloc à la fin de `window.BOOKS` :

```js
{
  id: "mon-nouveau-cours",             // identifiant unique (utilisé dans l'URL ?livre=…)
  title: "Mon nouveau cours",
  subtitle: "Un sous-titre facultatif",
  author: "Nom de l'auteur",
  source: "Éditeur ou établissement",  // facultatif
  year: 2025,                          // facultatif
  pages: 120,
  language: "Français",                // doit exister dans window.LANGUAGES
  audience: "Élève",                   // information d'origine conservée (facultatif)
  category: "college",                 // primaire | college | secondaire
  level: "quatrieme",                  // id d'un niveau de window.LEVELS
  subject: "mathematiques",            // id d'une matière de window.SUBJECTS
  type: "cours",                       // cours | exercices | corriges | devoirs | compositions | documents
  file: "books/mon-nouveau-cours.pdf",
  size: "2,4 Mo",
  tags: ["Théorème de Pythagore", "Géométrie"],
  description: "Quelques phrases de présentation affichées sur la fiche.",
  cover: {
    palette: "royal",                  // voir PALETTES dans assets/js/app.js
    motif: "matrix",                   // voir MOTIFS dans assets/js/app.js
    lines: ["Mon nouveau", "cours"],   // 1 à 3 lignes courtes pour la couverture
    titleSize: 48,                     // taille du titre sur la couverture
    note: "COURS · QUATRIÈME"          // petite accroche au-dessus du titre
  },
  preview: "assets/img/previews/mon-nouveau-cours.jpg",
  featured: false                      // true : met la ressource en avant sur l'accueil
}
```

4. Rechargez la page : la ressource apparaît dans son niveau, sa matière, son type, le catalogue, les compteurs et la recherche.

**Règles à respecter** : `subject` doit faire partie des matières du niveau (le groupe du niveau, moins `excludeSubjects`) ; `category` doit correspondre à celle du niveau. En cas d'erreur, la ressource n'est pas affichée dans le parcours — vérifiez ces trois champs.

**Palettes bleues disponibles** (dans `assets/js/app.js`) :
`azure`, `royal`, `midnight`, `indigo`, `cobalt`, `denim`, `ocean`, `steel`, `ice`, `navy`, `sky`, `cerulean`, `slateblue`, `night`, `powder`.

**Motifs de couverture disponibles** :
`code`, `objects`, `chip`, `browser`, `network`, `pointer`, `venn`, `integral`, `matrix`, `dice`, `exam`, `trajectories`, `orbit`, `mandala`, `arabesque`.

Pour une couverture en arabe, ajoutez `rtl: true` dans `cover` (comme pour *Fakihatou Toulab*).

---

## 🧩 Modifier la taxonomie (catégories, niveaux, matières, types)

**En mode Supabase**, ces réglages se font dans les tables correspondantes (`categories`, `subjects`, `resource_types`, `subject_groups`, `subject_group_items`, `levels`) — voir « Base de données Supabase ».

**En mode local**, tout est regroupé en tête de **`data/books.js`**, avec des listes sans doublon réutilisées par les niveaux :

- **`window.SITE`** : nom, nom en majuscules, slogan, sigle.
- **`window.SUBJECTS`** : dictionnaire des matières (`id` → `label`, `icon`, `description`).
- **`window.SUBJECT_GROUPS`** : listes ordonnées de matières par groupe (`primaire`, `college`, `seconde`, `premiere-terminale`).
- **`window.LEVELS`** : les 12 niveaux, chacun avec `id`, `label`, `category`, `group`, `tagline`, `order` et éventuellement `excludeSubjects`.
- **`window.CATEGORIES`** : les 3 catégories (libellé, accroche, description, icône, accent de couleur).
- **`window.RESOURCE_TYPES`** : les 6 types de ressources (libellé, accroche, description, icône).

Quelques modifications courantes :

| Besoin | Modification dans `data/books.js` |
| --- | --- |
| Ajouter une matière à un niveau | Ajouter son `id` dans le groupe correspondant de `SUBJECT_GROUPS` (ex. `seconde`), après avoir créé la matière dans `SUBJECTS` si besoin. |
| Rendre la Physique-Chimie obligatoire en Sixième | Retirer `excludeSubjects: ["physique-chimie"]` du niveau `sixieme`. |
| Ajouter une matière à la Sixième uniquement | Créer un groupe dédié (ex. `sixieme`) et le référencer dans `LEVELS`. |
| Ajouter un niveau | Ajouter une entrée dans `LEVELS` avec sa `category`, son `group` et son `order`. |
| Ajouter un type de ressource | Ajouter une entrée dans `RESOURCE_TYPES` (avec une icône existante du sprite SVG de `index.html`). |
| Changer l'ordre des catégories / niveaux / matières | Réordonner `CATEGORIES`, `LEVELS` (`order`) ou les listes de `SUBJECT_GROUPS`. |

Les compteurs, filtres du catalogue, cartes de l'accueil et pages de niveau se mettent à jour automatiquement au rechargement.

---

## 🎨 Personnaliser l'apparence

- **Charte graphique** : bleu principal `#168FE5`, bleu foncé `#2455A4`, blanc `#FFFFFF`, noir `#111111`, gris clair `#F4F6F8`.
- **Couleurs, rayons, ombres, typographie** : variables CSS `:root` (et `[data-theme="dark"]` pour le thème sombre bleu nuit) en tête de `assets/css/styles.css`.
- **Nom du site, slogan et textes de marque** : `window.SITE` dans `data/books.js` pour l'identité, et `index.html` pour les textes des sections (accueil, à propos, pied de page).
- **Polices** : Newsreader (titres, sur-titres en italique, catégories et accroches) et Karla (interface et texte), fichiers WOFF2 locaux dans `assets/fonts/` déclarés dans `assets/css/fonts.css`. Les couvertures SVG générées dans `assets/js/app.js` utilisent les mêmes familles.

---

## 🔐 Données, vie privée et droits

- **Vie privée** : l'accès à la bibliothèque exige un compte visiteur gratuit et une session active ; sans session, aucune page protégée n'est affichée (redirection vers l'inscription). Les favoris, l'historique de lecture et le thème sont stockés uniquement dans le navigateur de chaque visiteur, sous les clés conservées depuis la première version du site (`lumen:favorites`, `lumen:history`, `lumen:theme`), afin que les données des visiteurs existants ne soient pas perdues. Effacer les données du site remet ces éléments à zéro. Lorsque Supabase est configuré, le site y lit le catalogue avec la clé publique publishable/anon (RLS en lecture seule pour les visiteurs). Les visiteurs qui créent un compte envoient leur adresse e-mail, leur prénom éventuel et leur mot de passe à Supabase Auth (le mot de passe n'est jamais écrit dans les fichiers du site) ; leur jeton de session est conservé dans le `localStorage` de leur navigateur (`rvs:user-session`) et supprimé à la déconnexion ou à l'expiration. La destination mémorisée (`rvs:account-next`) ne contient qu'une route interne protégée, sans paramètre d'authentification, et est supprimée après usage. De même, l'administrateur qui se connecte volontairement sur `#admin` utilise Supabase Auth et sa session `rvs:admin-session`. Aucun mot de passe, aucune clé secrète et aucun jeton n'est écrit dans les fichiers du site ; les comptes visiteurs ne donnent aucun droit d'écriture sur les contenus.
- **Droits des documents** : les PDF proviennent de la bibliothèque personnelle de l'utilisateur et restent la propriété de leurs auteurs et éditeurs respectifs. Avant toute publication en ligne, vérifiez que vous disposez du droit de diffuser chaque document ; pour un usage privé ou pédagogique, indiquez clairement les sources et les auteurs.
- **Partage** : le bouton « Partager » copie un lien profond de la forme `…/?livre=<id>#catalogue` qui ouvre directement la fiche de la ressource.

---

## 🩺 Dépannage

| Symptôme | Piste |
| --- | --- |
| Le PDF ne s'affiche pas dans le lecteur | Vérifiez que le navigateur autorise l'affichage des PDF (Brave : *Paramètres → Contenus supplémentaires → PDF*), ou utilisez les boutons « Nouvel onglet » / « Télécharger » du lecteur. Sur Android, le lecteur propose directement « Ouvrir la ressource » ou « Télécharger le PDF ». |
| Une requête `logo-rvs.png` en 404 dans la console | Normal tant que le logo officiel n'est pas déposé : le logo de secours `public/images/logo-rvs.svg` s'affiche. Voir « Le logo ». |
| Le site affiche les données locales alors que Supabase est renseigné | Ouvrez la console (F12) : l'avertissement `[RVS] Supabase indisponible (…)` donne la cause. Vérifiez l'URL et la clé publique dans `data/supabase.js`, que `supabase/setup.sql` a bien été exécuté (tables non vides), et que le projet Supabase n'est pas en pause (les projets gratuits se mettent en pause après une longue période d'inactivité : réactivez-le depuis le tableau de bord). S'il indique « clé secrète refusée », c'est qu'une clé `sb_secret_…` / `service_role` a été collée : remplacez-la par la clé **publishable** (ou **anon**). |
| Erreur HTTP 401 ou 404 sur l'API Supabase | Clé publique incorrecte ou URL erronée (les deux se copient via le bouton **Connect** ou dans **Project Settings → API Keys**), ou tables absentes : relancez `supabase/setup.sql` dans le SQL Editor. |
| Mes modifications dans Supabase n'apparaissent pas | Rechargez la page ; vérifiez que la ressource a `published = true` et que `id` / `category_id` / `level_id` / `subject_id` / `type_id` sont corrects. Le site relit la base à chaque chargement. |
| `#admin` affiche « Administration indisponible » | Le site fonctionne avec les données locales (Supabase non configuré ou injoignable). Vérifiez `data/supabase.js` et la console (F12), puis rechargez. |
| `#admin` affiche « Espace d'administration à activer » (fonction `rvs_is_admin` introuvable) | Le fichier `supabase/admin.sql` n'a pas encore été exécuté (ou la page n'a pas été rechargée après exécution) : collez-le dans le SQL Editor de Supabase, cliquez sur **Run**, puis sur **Réessayer**. |
| `#admin` affiche « Compte non autorisé » | Le compte existe et le mot de passe est bon, mais l'e-mail n'est pas dans `public.admins`. Copiez la commande SQL affichée à l'écran, exécutez-la dans le SQL Editor, puis cliquez sur **Réessayer**. |
| Connexion admin refusée (e-mail ou mot de passe incorrect, e-mail non confirmé) | Vérifiez l'adresse et le mot de passe. Le compte doit être créé dans **Authentication → Users** avec **Auto Confirm User** (ou confirmé ensuite) ; vous pouvez aussi définir un nouveau mot de passe depuis le tableau de bord. |
| Erreur 403 / « row-level security policy » lors d'un enregistrement ou d'un téléversement | L'e-mail du compte connecté n'est pas dans `public.admins`, ou `supabase/admin.sql` n'a pas été exécuté / a été écrasé par une ré-exécution de `setup.sql` / `schema.sql` : relancez `supabase/admin.sql`. |
| La migration Storage échoue avec « lecture impossible — ouvrez le site via http:// » | La migration lit les fichiers locaux par requête HTTP et ne fonctionne pas en `file://`. Ouvrez le site via `demarrer.bat` (`http://localhost:8000`) ou depuis GitHub Pages, puis relancez **Héberger les fichiers**. |
| Un PDF ou un aperçu hébergé dans Storage renvoie 404 / accès refusé | Vérifiez que le bucket `books` existe et est **public** (Storage → `books`), et que l'URL enregistrée dans la ressource commence par `https://<projet>.supabase.co/storage/v1/object/public/books/…`. Le script `admin.sql` crée ce bucket automatiquement. |
| Toute page de la bibliothèque renvoie vers « Créez votre compte pour accéder à la bibliothèque » | Aucune session visiteur active (ou session expirée / renouvellement refusé / déconnexion dans un autre onglet) : créez un compte ou connectez-vous. La page demandée est conservée dans `rvs:account-next` et rétablie après connexion. Vérifiez aussi que le navigateur autorise le stockage local (navigation privée). |
| `#compte` (ou la garde d'accès) affiche « Comptes indisponibles pour le moment » | Le module de compte n'a pas trouvé d'URL et de clé publique valides dans `data/supabase.js` (fichier absent, champs vides, clé secrète refusée) ou le site est hors ligne. Renseignez l'URL du projet et la clé **publishable** (ou **anon**), puis rechargez : les écrans de compte redeviennent disponibles. Tant que ce n'est pas fait, l'accès à la bibliothèque est suspendu (le message l'indique) ; la page `#acces` reste consultable. |
| Les liens de confirmation ou de réinitialisation reçus par e-mail pointent vers `localhost` ou une mauvaise adresse | Dans Supabase : **Authentication → URL Configuration** → **Site URL** = adresse publiée (`https://gueye8189549-lab.github.io/bibliotheque-numerique/`) et ajoutez l'adresse (ou `…/**`) dans **Redirect URLs**. Voir « Comptes visiteurs ». |
| Après connexion, la fiche `?livre=…` ne s'ouvre pas ou l'adresse revient sur `#compte` | La destination n'est rétablie que si elle correspond à une route protégée interne (`rvs:account-next`) : une adresse externe, `#admin`, `#acces` ou `#compte` est volontairement ignorée et la connexion mène au profil. Pour un lien profond, utilisez la forme `?livre=<id>` ou `?livre=<id>#catalogue` telle que fournie par le bouton « Partager ». |
| Aucun e-mail de confirmation ou de réinitialisation n'arrive | Vérifiez les courriers indésirables, puis le quota d'e-mails du service intégré Supabase (**Authentication → Rate Limits** / **SMTP Settings**). L'écran d'inscription permet de **renvoyer l'e-mail de confirmation** ; pour un usage suivi, configurez un **SMTP personnalisé**. |
| Le lien de réinitialisation affiche « Lien invalide ou expiré » ou « Réinitialisation du mot de passe » (expiré) | Un lien e-mail ne sert qu'une fois et expire (durée réglable dans **Authentication → Providers → Email** / **Sessions**). Utilisez « Demander un nouveau lien » depuis `#compte/mot-de-passe-oublie`. Pour un lien `?code=…` (PKCE), ouvrez-le dans le même navigateur que celui où la demande a été faite. |
| Connexion visiteur refusée alors que le mot de passe est correct | Le compte n'est probablement pas confirmé : ouvrez l'e-mail de confirmation (ou renvoyez-le depuis l'écran d'inscription / la connexion), ou vérifiez **Authentication → Users** dans Supabase. Un compte créé dans le tableau de bord n'a pas de mot de passe utilisable par le visiteur tant que celui-ci ne l'a pas défini via « Mot de passe oublié ? ». |
| Le déploiement GitHub Pages ne se lance pas | **Settings → Pages → Build and deployment → Source** doit être réglé sur **GitHub Actions**, le fichier `.github/workflows/pages.yml` doit exister sur la branche `main` (ou `master`), et l'onglet **Actions** montre le journal du workflow. |
| Le port 8000 est déjà utilisé | Lancez `python -m http.server 8080` puis ouvrez `http://localhost:8080/index.html`. |
| Les favoris ne sont pas conservés | Vérifiez que le navigateur n'est pas en navigation privée et autorise le stockage local. |
| Les polices ne ressemblent pas à Newsreader / Karla | Assurez-vous que le dossier `assets/fonts/` est bien présent à côté de `index.html`. |
| Une ressource n'apparaît pas dans son niveau | Vérifiez que `subject` fait partie des matières du niveau et que `category` correspond à celle du niveau. |

---

*Le Rendez-vous du Savoir — La réussite n'est rien d'autre que la volonté.* 📖
