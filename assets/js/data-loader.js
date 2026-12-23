/* ==========================================================================
   LE RENDEZ-VOUS DU SAVOIR — Chargeur de données (Supabase → repli local)
   --------------------------------------------------------------------------
   Fonctionnement :
     1. Si data/supabase.js contient une URL et une clé publique, le chargeur
        interroge l'API REST auto-générée de Supabase (PostgREST) :
          /rest/v1/categories, /subjects, /resource_types, /subject_groups,
          /subject_group_items, /levels, /resources
        Clés acceptées : clé publique « publishable » (sb_publishable_…) ou
        ancienne clé « anon » (JWT eyJ…). Les clés secrètes (sb_secret_… /
        service_role) sont refusées : elles ne doivent jamais être dans un site.
     2. Les données reçues remplacent les variables globales attendues par
        l'application (window.CATEGORIES, window.SUBJECTS, …) puis
        assets/js/app.js est chargé.
     3. En cas de configuration absente, de base vide ou d'erreur réseau,
        le site bascule automatiquement sur les données locales de
        data/books.js : il continue de fonctionner, même hors ligne.

   Pour vérifier la source utilisée : window.RVS_DATA_SOURCE vaut
   "supabase" ou "local" (attribut data-source sur <html>).
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = window.RVS_SUPABASE || {};
  var TIMEOUT_MS = 9000;
  var APP_SRC = "assets/js/app.js";
  var ADMIN_SRC = "assets/js/admin.js";

  var QUERIES = {
    categories: "categories?select=id,label,tagline,description,icon,accent,position&order=position.asc,id.asc",
    subjects: "subjects?select=id,label,icon,description,position&order=position.asc,id.asc",
    resourceTypes: "resource_types?select=id,label,tagline,description,icon,position&order=position.asc,id.asc",
    groups: "subject_groups?select=id,label,position&order=position.asc,id.asc",
    groupItems: "subject_group_items?select=group_id,subject_id,position&order=group_id.asc,position.asc",
    levels: "levels?select=id,label,category_id,group_id,tagline,position,exclude_subjects&order=position.asc,id.asc",
    resources: "resources?select=*&published=eq.true&order=position.asc.nullslast,title.asc"
  };

  /* Nettoie l'URL : retire les espaces, les « / » finaux et un éventuel
     « /rest/v1 » collé par erreur (l'API Data est ajoutée automatiquement). */
  function cleanUrl(value) {
    return String(value == null ? "" : value).trim()
      .replace(/\/+$/, "")
      .replace(/\/rest\/v1$/i, "")
      .replace(/\/+$/, "");
  }

  function cleanKey() {
    return String(CONFIG.anonKey == null ? "" : CONFIG.anonKey).trim();
  }

  function hasConfig() {
    return /^https?:\/\//i.test(cleanUrl(CONFIG.url)) && cleanKey() !== "";
  }

  /* Les clés historiques « anon » sont des JWT (eyJ…) : elles s'envoient à la
     fois dans « apikey » et dans « Authorization: Bearer ». Les nouvelles clés
     publiques (sb_publishable_…) ne sont pas des JWT : la documentation
     Supabase impose de les envoyer uniquement dans « apikey » (les passer en
     Bearer fait échouer la vérification JWT). */
  function isLegacyJwt(key) {
    return /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(key);
  }

  /* Détecte une clé secrète (sb_secret_… ou ancien JWT service_role) afin de
     la refuser sans jamais l'envoyer sur le réseau. */
  function isSecretKey(key) {
    if (/^sb_secret_/i.test(key)) return true;
    if (!/^eyJ/.test(key)) return false;
    try {
      var part = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (part.length % 4) part += "=";
      var payload = JSON.parse(window.atob(part));
      return !!(payload && payload.role === "service_role");
    } catch (e) {
      return false;
    }
  }

  function rest(query) {
    var key = cleanKey();
    var url = cleanUrl(CONFIG.url) + "/rest/v1/" + query;
    var headers = {
      "apikey": key,
      "Accept": "application/json"
    };
    if (isLegacyJwt(key)) headers["Authorization"] = "Bearer " + key;

    var controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var timer = null;
    if (controller) {
      timer = window.setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    }
    return window.fetch(url, {
      method: "GET",
      headers: headers,
      cache: "no-store",
      signal: controller ? controller.signal : undefined
    }).then(function (response) {
      if (timer) window.clearTimeout(timer);
      if (!response.ok) {
        return response.text().then(function (text) {
          var detail = String(text || "").replace(/\s+/g, " ").slice(0, 180);
          throw new Error("Supabase « " + query.split("?")[0] + " » : HTTP " + response.status + (detail ? " — " + detail : ""));
        });
      }
      return response.json();
    }, function (error) {
      if (timer) window.clearTimeout(timer);
      throw error;
    }).then(function (rows) {
      if (!Array.isArray(rows)) throw new Error("Réponse Supabase inattendue pour « " + query.split("?")[0] + " ».");
      return rows;
    });
  }

  /* Transforme les lignes SQL (snake_case, clés étrangères) en objets attendus
     par l'application (mêmes formes que data/books.js). */
  function buildData(rows) {
    var categories = {};
    var subjects = {};
    var groups = {};
    var types = {};
    var levels = [];

    rows.categories.forEach(function (row) {
      categories[row.id] = {
        label: row.label || row.id,
        tagline: row.tagline || "",
        description: row.description || "",
        icon: row.icon || "folder",
        accent: row.accent || "blue"
      };
    });

    rows.subjects.forEach(function (row) {
      subjects[row.id] = {
        label: row.label || row.id,
        icon: row.icon || "folder",
        description: row.description || ""
      };
    });

    rows.resourceTypes.forEach(function (row) {
      types[row.id] = {
        label: row.label || row.id,
        tagline: row.tagline || "",
        description: row.description || "",
        icon: row.icon || "folder"
      };
    });

    rows.groups.forEach(function (row) {
      groups[row.id] = [];
    });
    rows.groupItems.forEach(function (row) {
      if (!groups[row.group_id]) groups[row.group_id] = [];
      if (groups[row.group_id].indexOf(row.subject_id) === -1) groups[row.group_id].push(row.subject_id);
    });

    rows.levels.forEach(function (row) {
      levels.push({
        id: row.id,
        label: row.label || row.id,
        category: row.category_id,
        group: row.group_id,
        tagline: row.tagline || "",
        order: Number(row.position) || 0,
        excludeSubjects: Array.isArray(row.exclude_subjects) ? row.exclude_subjects.slice() : []
      });
    });

    var skipped = 0;
    var books = [];
    rows.resources.forEach(function (row) {
      var known = categories[row.category_id] && subjects[row.subject_id] && types[row.type_id] &&
        levels.some(function (level) { return level.id === row.level_id; });
      if (!known) { skipped += 1; return; }

      var cover = {
        palette: row.cover_palette || "royal",
        motif: row.cover_motif || "code",
        lines: Array.isArray(row.cover_lines) && row.cover_lines.length ? row.cover_lines.slice() : [row.title || row.id],
        titleSize: row.cover_title_size == null ? undefined : Number(row.cover_title_size),
        note: row.cover_note || ""
      };
      if (row.cover_rtl) cover.rtl = true;

      books.push({
        id: row.id,
        title: row.title || row.id,
        subtitle: row.subtitle || "",
        author: row.author || "",
        source: row.source || "",
        year: row.year == null ? null : Number(row.year),
        pages: Number(row.pages) || 0,
        language: row.language || "Français",
        audience: row.audience || "",
        category: row.category_id,
        level: row.level_id,
        subject: row.subject_id,
        type: row.type_id,
        file: row.file,
        size: row.size || "",
        tags: Array.isArray(row.tags) ? row.tags.slice() : [],
        description: row.description || "",
        cover: cover,
        preview: row.preview || "",
        featured: !!row.featured
      });
    });

    return { categories: categories, subjects: subjects, groups: groups, types: types, levels: levels, books: books, skipped: skipped };
  }

  /* Vérifie que la base contient une taxonomie exploitable (catégories,
     matières, types, niveaux et groupes de matières non vides et cohérents). */
  function validate(data) {
    if (!Object.keys(data.categories).length) return "table categories vide";
    if (!Object.keys(data.subjects).length) return "table subjects vide";
    if (!Object.keys(data.types).length) return "table resource_types vide";
    if (!data.levels.length) return "table levels vide";
    if (!Object.keys(data.groups).length) return "table subject_groups vide";
    var broken = null;
    data.levels.some(function (level) {
      if (!data.categories[level.category]) { broken = "le niveau « " + level.id + " » référence une catégorie inconnue"; return true; }
      if (!data.groups[level.group] || !data.groups[level.group].length) { broken = "le niveau « " + level.id + " » référence un groupe de matières vide"; return true; }
      return false;
    });
    return broken;
  }

  function applyRemote(data) {
    window.CATEGORIES = data.categories;
    window.SUBJECTS = data.subjects;
    window.SUBJECT_GROUPS = data.groups;
    window.RESOURCE_TYPES = data.types;
    window.LEVELS = data.levels;
    window.BOOKS = data.books;

    /* Langues : la liste locale + celles présentes dans les ressources distantes. */
    var languages = Array.isArray(window.LANGUAGES) ? window.LANGUAGES.slice() : [];
    data.books.forEach(function (book) {
      if (book.language && languages.indexOf(book.language) === -1) languages.push(book.language);
    });
    window.LANGUAGES = languages;
  }

  function markSource(source) {
    window.RVS_DATA_SOURCE = source;
    try { document.documentElement.setAttribute("data-source", source); } catch (e) {}
  }

  function log(level, message, detail) {
    try {
      if (window.console && typeof window.console[level] === "function") {
        if (detail === undefined) window.console[level](message);
        else window.console[level](message, detail);
      }
    } catch (e) {}
  }

  function loadApp() {
    var bar = document.getElementById("bootBar");
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    var script = document.createElement("script");
    script.src = APP_SRC;
    script.async = false;
    /* Le module d'administration (#admin) se charge juste après l'application. */
    script.onload = function () {
      var adminScript = document.createElement("script");
      adminScript.src = ADMIN_SRC;
      adminScript.async = false;
      document.body.appendChild(adminScript);
    };
    document.body.appendChild(script);
  }

  function useLocal(reason, detail) {
    markSource("local");
    if (reason === "config") {
      log("info", "[RVS] Mode local : renseignez data/supabase.js (url + anonKey) pour lire les données depuis Supabase.");
    } else {
      log("warn", "[RVS] Supabase indisponible (" + reason + ") — utilisation des données locales de data/books.js.", detail);
    }
    loadApp();
  }

  function start() {
    if (!hasConfig()) { useLocal("config"); return; }
    if (isSecretKey(cleanKey())) {
      useLocal("clé secrète refusée : n'utilisez jamais la clé service_role / sb_secret_ dans le site — remplacez-la par la clé publique anon / sb_publishable_");
      return;
    }
    if (typeof window.fetch !== "function") { useLocal("fetch non pris en charge par ce navigateur"); return; }

    Promise.all([
      rest(QUERIES.categories),
      rest(QUERIES.subjects),
      rest(QUERIES.resourceTypes),
      rest(QUERIES.groups),
      rest(QUERIES.groupItems),
      rest(QUERIES.levels),
      rest(QUERIES.resources)
    ]).then(function (results) {
      var data = buildData({
        categories: results[0],
        subjects: results[1],
        resourceTypes: results[2],
        groups: results[3],
        groupItems: results[4],
        levels: results[5],
        resources: results[6]
      });
      var problem = validate(data);
      if (problem) { useLocal("base Supabase vide ou incomplète : " + problem + " — exécutez supabase/setup.sql"); return; }
      if (data.skipped) log("warn", "[RVS] " + data.skipped + " ressource(s) Supabase ignorée(s) : catégorie, niveau, matière ou type introuvable.");
      applyRemote(data);
      markSource("supabase");
      log("info", "[RVS] Données chargées depuis Supabase : " + data.levels.length + " niveau(x), " + Object.keys(data.subjects).length + " matière(s), " + data.books.length + " ressource(s).");
      loadApp();
    }).catch(function (error) {
      var message = error && error.name === "AbortError" ? "délai dépassé" : (error && error.message ? error.message : String(error));
      useLocal("erreur de connexion", message);
    });
  }

  start();
})();
