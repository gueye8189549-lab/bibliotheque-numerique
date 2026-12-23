/* ==========================================================================
   LE RENDEZ-VOUS DU SAVOIR — Connexion Supabase
   --------------------------------------------------------------------------
   Renseignez l'URL de votre projet et sa clé publique, à copier dans le
   tableau de bord Supabase (projet ouvert) :

     • Bouton « Connect » (en haut de la page) : il affiche l'URL du projet
       et la clé publique, prêtes à copier.
     • Ou : Project Settings (roue dentée) → API Keys.
         - Onglet « Publishable and secret API keys » → Publishable key
           (commence par sb_publishable_…).
         - Onglet « Legacy anon, service_role API keys » → clé « anon »
           (long JWT commençant par eyJ…), également acceptée.

   Exemple (clé publique moderne, recommandée) :
     url: "https://abcdefghijklm.supabase.co",
     anonKey: "sb_publishable_xxxxxxxxxxxxxxxxxxxx"

   Exemple (ancienne clé anon) :
     url: "https://abcdefghijklm.supabase.co",
     anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

   Ces deux valeurs sont destinées au navigateur : la sécurité repose sur les
   politiques RLS définies dans supabase/schema.sql (lecture seule).
   N'inscrivez JAMAIS ici une clé secrète (« secret », « service_role »,
   sb_secret_…) : elle donne tous les droits. Le site la refuse de lui-même.

   L'URL peut être copiée telle quelle depuis « Connect » : un éventuel
   suffixe « /rest/v1 » est retiré automatiquement.

   Tant que les deux champs restent vides, le site fonctionne en mode local
   avec les données de data/books.js (aucune connexion à Internet).
   ========================================================================== */
window.RVS_SUPABASE = window.RVS_SUPABASE || {
  url: "https://onfntymjxcdgscaeadvu.supabase.co",
  anonKey: "sb_publishable_JdFcuuXXiqk7kyhzjEhiPg_ryx6WsJH"
};
