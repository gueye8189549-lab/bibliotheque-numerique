/* ==========================================================================
   LE RENDEZ-VOUS DU SAVOIR — Espace d'administration
   --------------------------------------------------------------------------
   Fonctionne uniquement quand le site lit ses données depuis Supabase
   (data/supabase.js renseigné + supabase/setup.sql et supabase/admin.sql
   exécutés dans le tableau de bord).

   Sécurité :
     • Connexion par e-mail + mot de passe via Supabase Auth
       (POST /auth/v1/token?grant_type=password) ;
     • la session (jetons d'accès et de rafraîchissement) reste dans le
       stockage local de ce navigateur (clé « rvs:admin-session ») ;
     • toutes les requêtes portent le jeton de l'utilisateur connecté ; la
       base (RLS) n'autorise les écritures que si son e-mail figure dans la
       table public.admins (fonction public.rvs_is_admin()) ;
     • aucune clé secrète n'est utilisée ni stockée dans le site.

   Fonctionnalités :
     • liste de toutes les ressources (y compris les brouillons) ;
     • création / modification / suppression d'une ressource ;
     • téléversement du PDF et de l'aperçu dans le bucket public « books » ;
     • hébergement en un clic des fichiers locaux (books/… et aperçus) vers
       Supabase Storage, avec mise à jour automatique des URL en base.

   L'interface est rendue dans #adminApp (section #page-admin de index.html).
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = window.RVS_SUPABASE || {};
  var SESSION_KEY = "rvs:admin-session";
  var FLASH_KEY = "rvs:admin-flash";
  var BUCKET = "books";
  var MAX_UPLOAD = 50 * 1024 * 1024; /* 50 Mo (limite du bucket) */

  var PALETTE_OPTIONS = [
    ["royal", "Royal"], ["azure", "Azure"], ["navy", "Navy"], ["midnight", "Midnight"],
    ["indigo", "Indigo"], ["cobalt", "Cobalt"], ["denim", "Denim"], ["ocean", "Ocean"],
    ["steel", "Steel"], ["sky", "Sky"], ["cerulean", "Cerulean"], ["slateblue", "Slateblue"],
    ["ice", "Ice"], ["night", "Night"], ["powder", "Powder"]
  ];
  var MOTIF_OPTIONS = [
    ["code", "Code"], ["objects", "Objets"], ["chip", "Puce"], ["browser", "Navigateur"],
    ["network", "Réseau"], ["pointer", "Pointeur"], ["venn", "Diagramme de Venn"],
    ["integral", "Intégrale"], ["matrix", "Matrice"], ["dice", "Dés"], ["exam", "Examen"],
    ["trajectories", "Trajectoires"], ["orbit", "Orbite"], ["mandala", "Mandala"],
    ["arabesque", "Arabesque"]
  ];

  var root = null;
  var bound = false;

  var state = {
    entered: false,
    view: "loading",
    session: null,
    isAdmin: false,
    resources: [],
    refreshing: null,
    loginError: "",
    loginEmail: "",
    errorMessage: "",
    search: "",
    editing: null,
    formValues: null,
    migration: null
  };

  /* ------------------------------------------------------------------------
     Utilitaires
     ------------------------------------------------------------------------ */
  function $(selector, scope) { return (scope || document).querySelector(selector); }
  function $$(selector, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(selector)); }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function norm(value) {
    var s = String(value == null ? "" : value).toLowerCase();
    if (s.normalize) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return s.replace(/\s+/g, " ").trim();
  }

  function icon(name, extraClass) {
    return '<svg class="icon' + (extraClass ? " " + extraClass : "") + '" aria-hidden="true"><use href="#icon-' + name + '"></use></svg>';
  }

  function scrollTop() {
    try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (e) { window.scrollTo(0, 0); }
  }

  function toast(message, iconName) {
    var region = document.getElementById("toastRegion");
    if (!region) return;
    var node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = '<span class="toast-icon">' + icon(iconName || "check") + '</span><span>' + esc(message) + '</span>';
    while (region.children.length >= 3) region.removeChild(region.firstChild);
    region.appendChild(node);
    window.setTimeout(function () {
      node.classList.add("is-leaving");
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 320);
    }, 3200);
  }

  /* ------------------------------------------------------------------------
     Configuration & session Supabase
     ------------------------------------------------------------------------ */
  function baseUrl() {
    return String(CONFIG.url == null ? "" : CONFIG.url).trim()
      .replace(/\/+$/, "")
      .replace(/\/rest\/v1$/i, "")
      .replace(/\/+$/, "");
  }

  function apiKey() {
    return String(CONFIG.anonKey == null ? "" : CONFIG.anonKey).trim();
  }

  function configured() {
    return /^https?:\/\//i.test(baseUrl()) && apiKey() !== "";
  }

  function readSession() {
    try {
      var raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.access_token) return null;
      return data;
    } catch (e) { return null; }
  }

  function saveSession(session) {
    try { window.localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
  }

  function clearSession() {
    try { window.localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function clearFlash() {
    try { window.sessionStorage.removeItem(FLASH_KEY); } catch (e) {}
  }

  function showFlash() {
    try {
      var raw = window.sessionStorage.getItem(FLASH_KEY);
      if (!raw) return;
      window.sessionStorage.removeItem(FLASH_KEY);
      var flash = JSON.parse(raw);
      if (flash && flash.message) toast(flash.message, flash.icon || "check");
    } catch (e) {}
  }

  function flashAndReload(message, iconName) {
    try {
      window.sessionStorage.setItem(FLASH_KEY, JSON.stringify({ message: message, icon: iconName || "check" }));
    } catch (e) {}
    window.location.reload();
  }

  function authError(message) {
    var err = new Error(message);
    err.name = "AuthError";
    return err;
  }

  function extractError(data) {
    if (!data) return "";
    if (typeof data === "string") return data.replace(/\s+/g, " ").slice(0, 240);
    return String(data.message || data.msg || data.error_description || data.error || data.details || data.hint || "").replace(/\s+/g, " ").slice(0, 240);
  }

  function frenchAuthError(status, data) {
    var code = (data && (data.error_code || data.error)) || "";
    var raw = extractError(data);
    if (code === "invalid_credentials" || /invalid login credentials/i.test(raw)) {
      return "E-mail ou mot de passe incorrect.";
    }
    if (code === "email_not_confirmed" || /email not confirmed/i.test(raw)) {
      return "Adresse e-mail non confirmée. Dans Supabase : Authentication → Users → confirmez ce compte (ou créez-le en cochant « Auto Confirm User »).";
    }
    if (status === 429 || code === "over_request_rate_limit") {
      return "Trop de tentatives. Patientez quelques minutes avant de réessayer.";
    }
    if (/invalid api key/i.test(raw) || code === "invalid_api_key") {
      return "Clé publique Supabase invalide : vérifiez data/supabase.js.";
    }
    return raw || ("Erreur d'authentification (HTTP " + status + ").");
  }

  function networkMessage(err) {
    var raw = err && err.message ? err.message : String(err || "");
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
      return "Impossible de joindre Supabase. Vérifiez votre connexion Internet puis réessayez.";
    }
    return raw || "Une erreur inattendue s'est produite.";
  }

  function readResponse(response) {
    return response.text().then(function (text) {
      var data = null;
      if (text) {
        try { data = JSON.parse(text); } catch (e) { data = text; }
      }
      if (!response.ok) {
        var err = new Error(extractError(data) || ("Erreur HTTP " + response.status));
        err.status = response.status;
        err.code = data && data.code;
        err.data = data;
        throw err;
      }
      return data;
    });
  }

  function authToken(grant, body) {
    return window.fetch(baseUrl() + "/auth/v1/token?grant_type=" + encodeURIComponent(grant), {
      method: "POST",
      headers: {
        "apikey": apiKey(),
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = text; }
        }
        if (!response.ok) {
          throw authError(frenchAuthError(response.status, data));
        }
        if (!data || !data.access_token) throw authError("Réponse d'authentification inattendue.");
        return data;
      });
    });
  }

  function storeAuth(data, fallbackEmail) {
    var expiresAt = data.expires_at ? Number(data.expires_at) * 1000 : Date.now() + (Number(data.expires_in) || 3600) * 1000;
    state.session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || (state.session ? state.session.refresh_token : ""),
      expires_at: expiresAt,
      email: (data.user && data.user.email) || (state.session && state.session.email) || fallbackEmail || "",
      user_id: (data.user && data.user.id) || (state.session && state.session.user_id) || ""
    };
    saveSession(state.session);
    return state.session;
  }

  function forceRefresh() {
    var current = state.session;
    if (!current || !current.refresh_token) {
      return Promise.reject(authError("Votre session a expiré. Reconnectez-vous."));
    }
    return authToken("refresh_token", { refresh_token: current.refresh_token }).then(function (data) {
      return storeAuth(data, current.email);
    }, function (err) {
      if (err && err.name === "AuthError") {
        clearSession();
        state.session = null;
        throw authError("Votre session a expiré. Reconnectez-vous.");
      }
      throw err;
    });
  }

  function ensureToken() {
    var session = state.session;
    if (!session) return Promise.reject(authError("Vous n'êtes pas connecté."));
    if (session.expires_at && Date.now() < session.expires_at - 30000) return Promise.resolve(session);
    if (state.refreshing) return state.refreshing;
    state.refreshing = forceRefresh().then(function () {
      state.refreshing = null;
      return state.session;
    }, function (err) {
      state.refreshing = null;
      throw err;
    });
    return state.refreshing;
  }

  /* Requête à l'API REST Supabase (PostgREST) avec le jeton administrateur. */
  function restRequest(path, options) {
    options = options || {};
    function run(isRetry) {
      return ensureToken().then(function (session) {
        var headers = {
          "apikey": apiKey(),
          "Accept": "application/json",
          "Authorization": "Bearer " + session.access_token
        };
        var init = { method: options.method || "GET", headers: headers, cache: "no-store" };
        if (options.body !== undefined) {
          headers["Content-Type"] = "application/json";
          init.body = JSON.stringify(options.body);
        }
        if (options.prefer) headers["Prefer"] = options.prefer;
        return window.fetch(baseUrl() + "/rest/v1/" + path, init).then(function (response) {
          if (response.status === 401 && !isRetry) {
            state.refreshing = null;
            return forceRefresh().then(function () { return run(true); });
          }
          return readResponse(response);
        });
      });
    }
    return run(false);
  }

  /* Appel de la fonction SQL public.rvs_is_admin(). */
  function checkIsAdmin() {
    return restRequest("rpc/rvs_is_admin", { method: "POST", body: {} });
  }

  function loadResources() {
    return restRequest("resources?select=*&order=position.asc.nullslast,title.asc").then(function (rows) {
      state.resources = Array.isArray(rows) ? rows : [];
    });
  }

  /* ------------------------------------------------------------------------
     Stockage : envoi d'un fichier dans le bucket public « books »
     ------------------------------------------------------------------------ */
  function encodePath(path) {
    return String(path || "").split("/").map(encodeURIComponent).join("/");
  }

  function publicUrlOf(path) {
    return baseUrl() + "/storage/v1/object/public/" + BUCKET + "/" + encodePath(path);
  }

  function extOf(path) {
    var clean = String(path || "").split("?")[0].split("#")[0];
    var base = clean.split("/").pop() || "";
    var idx = base.lastIndexOf(".");
    return idx === -1 ? "" : base.slice(idx + 1).toLowerCase();
  }

  function imageTypeOf(ext) {
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    return "image/jpeg";
  }

  function imageExtOf(ext) {
    if (ext === "png" || ext === "webp") return ext;
    return "jpg";
  }

  function uploadToStorage(path, blob, contentType) {
    function attempt(isRetry) {
      return ensureToken().then(function (session) {
        var name = String(path).split("/").pop() || "fichier";
        var type = contentType || blob.type || "application/octet-stream";
        var form = new FormData();
        form.append("cacheControl", "3600");
        try {
          form.append("", new File([blob], name, { type: type }));
        } catch (e) {
          form.append("", blob, name);
        }
        return window.fetch(baseUrl() + "/storage/v1/object/" + BUCKET + "/" + encodePath(path), {
          method: "POST",
          headers: {
            "apikey": apiKey(),
            "Authorization": "Bearer " + session.access_token,
            "x-upsert": "true"
          },
          body: form
        }).then(function (response) {
          if (response.status === 401 && !isRetry) {
            return forceRefresh().then(function () { return attempt(true); });
          }
          return readResponse(response);
        });
      });
    }
    return attempt(false);
  }

  /* ------------------------------------------------------------------------
     Taxonomie (données du site chargées par data-loader.js)
     ------------------------------------------------------------------------ */
  function categories() { return window.CATEGORIES || {}; }
  function subjects() { return window.SUBJECTS || {}; }
  function types() { return window.RESOURCE_TYPES || {}; }
  function levels() {
    return (Array.isArray(window.LEVELS) ? window.LEVELS.slice() : []).sort(function (a, b) {
      return (Number(a.order) || 0) - (Number(b.order) || 0);
    });
  }
  function getLevel(id) {
    var found = null;
    levels().some(function (lvl) { if (lvl.id === id) { found = lvl; return true; } return false; });
    return found;
  }
  function levelsForCategory(catId) {
    return levels().filter(function (lvl) { return lvl.category === catId; });
  }
  function resolveSubjects(level) {
    if (!level) return [];
    var groups = window.SUBJECT_GROUPS || {};
    var group = Array.isArray(groups[level.group]) ? groups[level.group] : [];
    var excluded = Array.isArray(level.excludeSubjects) ? level.excludeSubjects : [];
    var seen = {};
    var all = subjects();
    return group.filter(function (id) {
      if (seen[id] || excluded.indexOf(id) !== -1 || !all[id]) return false;
      seen[id] = true;
      return true;
    });
  }
  function labelOf(map, id) { return (map && map[id] && map[id].label) || id || ""; }

  function languagesList() {
    var list = Array.isArray(window.LANGUAGES) ? window.LANGUAGES.slice() : [];
    if (!list.length) list = ["Français"];
    if (state.formValues && state.formValues.language && list.indexOf(state.formValues.language) === -1) {
      list.push(state.formValues.language);
    }
    return list;
  }

  /* ------------------------------------------------------------------------
     Session : reprise, vérification, déconnexion
     ------------------------------------------------------------------------ */
  function resumeSession() {
    state.view = "loading";
    render();
    ensureToken().then(function () {
      return checkIsAdmin();
    }).then(function (isAdmin) {
      if (isAdmin !== true) {
        state.isAdmin = false;
        state.view = "not-admin";
        render();
        return;
      }
      state.isAdmin = true;
      return loadResources().then(function () {
        state.view = "dashboard";
        render();
      });
    }).catch(function (err) {
      if (err && err.name === "AuthError") {
        clearSession();
        state.session = null;
        state.isAdmin = false;
        state.loginError = err.message;
        state.view = "login";
        render();
        return;
      }
      if (err && err.status === 404) {
        state.isAdmin = false;
        state.view = "setup";
        render();
        return;
      }
      state.errorMessage = networkMessage(err);
      state.view = "error";
      render();
    });
  }

  function logout() {
    var session = state.session;
    clearSession();
    clearFlash();
    state.session = null;
    state.isAdmin = false;
    state.resources = [];
    state.editing = null;
    state.formValues = null;
    state.migration = null;
    state.loginError = "";
    state.search = "";
    state.view = "login";
    render();
    if (session && session.access_token) {
      try {
        window.fetch(baseUrl() + "/auth/v1/logout", {
          method: "POST",
          headers: { "apikey": apiKey(), "Authorization": "Bearer " + session.access_token }
        }).catch(function () {});
      } catch (e) {}
    }
  }

  function handleLogin(form) {
    var email = String((form.elements.email && form.elements.email.value) || "").trim();
    var password = String((form.elements.password && form.elements.password.value) || "");
    var errorBox = $("#adminLoginError", root);
    function fail(message) {
      state.loginError = message;
      state.loginEmail = email;
      if (errorBox) {
        errorBox.textContent = message;
        errorBox.hidden = false;
      }
      var btn = $('button[type="submit"]', form);
      if (btn) { btn.disabled = false; btn.innerHTML = icon("shield") + " Se connecter"; }
    }
    if (!email || !password) {
      fail("Saisissez votre adresse e-mail et votre mot de passe.");
      return;
    }
    state.loginError = "";
    state.loginEmail = email;
    if (errorBox) errorBox.hidden = true;
    var submit = $('button[type="submit"]', form);
    if (submit) { submit.disabled = true; submit.textContent = "Connexion…"; }
    authToken("password", { email: email, password: password }).then(function (data) {
      storeAuth(data, email);
      return resumeSession();
    }).catch(function (err) {
      fail(err && err.name === "AuthError" ? err.message : networkMessage(err));
    });
  }

  /* ------------------------------------------------------------------------
     Vues
     ------------------------------------------------------------------------ */
  function adminSqlFor(email) {
    return "insert into public.admins (email) values ('" + String(email || "vous@exemple.com").replace(/'/g, "''") + "') on conflict (email) do nothing;";
  }

  function setupStepsHTML() {
    return '<ol class="admin-steps">' +
      '<li>Dans Supabase : <strong>SQL Editor → New query</strong>, collez le contenu de <code>supabase/admin.sql</code> puis cliquez sur <strong>Run</strong>.</li>' +
      '<li>Dans <strong>Authentication → Users → Add user</strong>, créez votre compte administrateur (e-mail + mot de passe) en cochant <strong>Auto Confirm User</strong>.</li>' +
      '<li>Autorisez ce compte dans le SQL Editor : <code>insert into public.admins (email) values (\'vous@exemple.com\');</code></li>' +
    '</ol>';
  }

  function viewLoading() {
    return '<div class="admin-card admin-center">' +
      '<span class="admin-spinner" aria-hidden="true"></span>' +
      '<p class="admin-lead">Vérification de votre session…</p>' +
    '</div>';
  }

  function viewOffline() {
    return '<div class="admin-card admin-narrow">' +
      '<span class="admin-login-icon">' + icon("info") + '</span>' +
      '<h2>Administration indisponible</h2>' +
      '<p class="admin-lead">Le site utilise actuellement les données locales : la connexion à Supabase n\'est pas active. L\'espace d\'administration en a besoin pour se connecter et enregistrer les ressources.</p>' +
      '<p class="admin-lead">Vérifiez l\'URL et la clé publique dans <code>data/supabase.js</code>, puis rechargez la page. Si c\'est votre première utilisation, suivez les étapes ci-dessous.</p>' +
      '<details class="admin-details"><summary>Voir les étapes d\'installation</summary>' + setupStepsHTML() + '</details>' +
      '<div class="admin-actions-row">' +
        '<button class="btn btn-primary" type="button" data-admin-action="reload">' + icon("arrow-up") + ' Recharger la page</button>' +
        '<a class="btn btn-outline" href="#accueil">Retour à l\'accueil</a>' +
      '</div>' +
    '</div>';
  }

  function viewLogin() {
    return '<div class="admin-card admin-narrow admin-login">' +
      '<span class="admin-login-icon">' + icon("shield") + '</span>' +
      '<h2>Connexion administrateur</h2>' +
      '<p class="admin-lead">Cet espace sert à ajouter, modifier et publier les ressources de la bibliothèque, et à héberger leurs fichiers dans Supabase Storage. Connectez-vous avec le compte administrateur créé dans Supabase.</p>' +
      '<div class="admin-error" id="adminLoginError" role="alert"' + (state.loginError ? '' : ' hidden') + '>' + esc(state.loginError || "") + '</div>' +
      '<form id="adminLoginForm" class="admin-stack" novalidate>' +
        '<div class="admin-field">' +
          '<label for="adminEmail">Adresse e-mail</label>' +
          '<input id="adminEmail" name="email" type="email" autocomplete="username" required placeholder="vous@exemple.com" value="' + esc(state.loginEmail || "") + '">' +
        '</div>' +
        '<div class="admin-field">' +
          '<label for="adminPassword">Mot de passe</label>' +
          '<input id="adminPassword" name="password" type="password" autocomplete="current-password" required placeholder="Votre mot de passe">' +
        '</div>' +
        '<button class="btn btn-primary btn-lg btn-block" type="submit">' + icon("shield") + ' Se connecter</button>' +
      '</form>' +
      '<p class="admin-forgot"><a class="text-link" href="#compte/mot-de-passe-oublie">' + icon("lock") + ' Mot de passe oublié ?</a></p>' +
      '<p class="admin-note">' + icon("info") + '<span>Le compte se crée dans le tableau de bord Supabase : <strong>Authentication → Users → Add user</strong> (cochez « Auto Confirm User »), puis ajoutez son e-mail dans la table <code>public.admins</code> (voir <code>supabase/admin.sql</code>).</span></p>' +
      '<a class="text-link admin-back-link" href="#accueil">' + icon("arrow-left") + ' Retour au site</a>' +
    '</div>';
  }

  function viewSetup() {
    var email = state.session ? state.session.email : "";
    return '<div class="admin-card admin-narrow">' +
      '<span class="admin-login-icon">' + icon("info") + '</span>' +
      '<h2>Espace d\'administration à activer</h2>' +
      '<p class="admin-lead">Vous êtes bien connecté(e)' + (email ? ' en tant que <strong>' + esc(email) + '</strong>' : '') + ', mais la base Supabase ne contient pas encore les règles d\'administration (fonction <code>rvs_is_admin</code> introuvable).</p>' +
      '<p class="admin-lead">Ouvrez le <strong>SQL Editor</strong> de votre projet Supabase, collez tout le contenu du fichier <code>supabase/admin.sql</code>, cliquez sur <strong>Run</strong>, puis cliquez sur « Réessayer ».</p>' +
      '<details class="admin-details" open><summary>Étapes complètes</summary>' + setupStepsHTML() + '</details>' +
      '<div class="admin-actions-row">' +
        '<button class="btn btn-primary" type="button" data-admin-action="retry">' + icon("check") + ' Réessayer</button>' +
        '<button class="btn btn-outline" type="button" data-admin-action="reload">' + icon("arrow-up") + ' Recharger la page</button>' +
        '<button class="btn btn-outline" type="button" data-admin-action="logout">' + icon("x") + ' Se déconnecter</button>' +
      '</div>' +
    '</div>';
  }

  function viewNotAdmin() {
    var email = state.session ? state.session.email : "";
    var sql = adminSqlFor(email);
    return '<div class="admin-card admin-narrow">' +
      '<span class="admin-login-icon">' + icon("shield") + '</span>' +
      '<h2>Compte non autorisé</h2>' +
      '<p class="admin-lead">Vous êtes connecté(e) avec <strong>' + esc(email) + '</strong>, mais cette adresse ne figure pas encore dans la liste des administrateurs de la bibliothèque.</p>' +
      '<p class="admin-lead">Pour l\'autoriser, copiez la commande ci-dessous, collez-la dans le <strong>SQL Editor</strong> de Supabase et cliquez sur <strong>Run</strong>, puis cliquez sur « Réessayer ».</p>' +
      '<pre class="admin-code" id="adminSqlSnippet">' + esc(sql) + '</pre>' +
      '<div class="admin-actions-row">' +
        '<button class="btn btn-primary" type="button" data-admin-action="copy-sql">' + icon("clipboard") + ' Copier la commande SQL</button>' +
        '<button class="btn btn-outline" type="button" data-admin-action="retry">' + icon("check") + ' Réessayer</button>' +
        '<button class="btn btn-outline" type="button" data-admin-action="logout">' + icon("x") + ' Se déconnecter</button>' +
      '</div>' +
      '<p class="admin-note">' + icon("info") + '<span>Si le compte n\'existe pas encore : <strong>Authentication → Users → Add user</strong> (cochez « Auto Confirm User »), puis revenez ici vous connecter.</span></p>' +
    '</div>';
  }

  function viewError() {
    return '<div class="admin-card admin-narrow">' +
      '<span class="admin-login-icon">' + icon("info") + '</span>' +
      '<h2>Connexion impossible</h2>' +
      '<p class="admin-lead">' + esc(state.errorMessage || "Une erreur est survenue.") + '</p>' +
      '<div class="admin-actions-row">' +
        '<button class="btn btn-primary" type="button" data-admin-action="retry">' + icon("check") + ' Réessayer</button>' +
        '<button class="btn btn-outline" type="button" data-admin-action="reload">' + icon("arrow-up") + ' Recharger la page</button>' +
        (state.session ? '<button class="btn btn-outline" type="button" data-admin-action="logout">' + icon("x") + ' Se déconnecter</button>' : '') +
      '</div>' +
    '</div>';
  }

  /* --- Tableau de bord ---------------------------------------------------- */
  function localFileCount() {
    var count = 0;
    state.resources.forEach(function (row) {
      if (row.file && !/^https?:\/\//i.test(row.file)) count += 1;
      if (row.preview && !/^https?:\/\//i.test(row.preview)) count += 1;
    });
    return count;
  }

  function filteredResources() {
    var query = norm(state.search);
    var list = state.resources.slice();
    if (!query) return list;
    var cats = categories();
    var subs = subjects();
    var typs = types();
    return list.filter(function (row) {
      var lvl = getLevel(row.level_id);
      return norm([
        row.title, row.id, row.author, row.subtitle, row.description,
        labelOf(cats, row.category_id), lvl ? lvl.label : row.level_id,
        labelOf(subs, row.subject_id), labelOf(typs, row.type_id)
      ].join(" ")).indexOf(query) !== -1;
    });
  }

  function resourceListHTML() {
    var list = filteredResources();
    if (!list.length) {
      return '<div class="admin-empty">' +
        '<strong>' + (state.resources.length ? 'Aucune ressource ne correspond à la recherche.' : 'Aucune ressource enregistrée pour le moment.') + '</strong>' +
        '<span>Utilisez « Nouvelle ressource » pour ajouter votre premier document.</span>' +
      '</div>';
    }
    return list.map(function (row) {
      var lvl = getLevel(row.level_id);
      var isLocalFile = row.file && !/^https?:\/\//i.test(row.file);
      var isLocalPreview = row.preview && !/^https?:\/\//i.test(row.preview);
      return '<article class="admin-resource">' +
        '<div class="admin-resource-main">' +
          '<div class="admin-resource-title">' +
            '<strong>' + esc(row.title || row.id) + '</strong>' +
            '<code>' + esc(row.id) + '</code>' +
          '</div>' +
          '<p class="admin-resource-meta">' +
            esc(labelOf(categories(), row.category_id)) + ' · ' + esc(lvl ? lvl.label : row.level_id) + ' · ' +
            esc(labelOf(subjects(), row.subject_id)) + ' · ' + esc(labelOf(types(), row.type_id)) +
            (row.pages ? ' · ' + esc(row.pages) + ' p.' : '') +
            (row.author ? ' · ' + esc(row.author) : '') +
          '</p>' +
          '<div class="admin-badges">' +
            (row.published
              ? '<span class="admin-badge admin-badge--ok">' + icon("check") + ' Publiée</span>'
              : '<span class="admin-badge admin-badge--draft">' + icon("clock") + ' Brouillon</span>') +
            (row.featured ? '<span class="admin-badge admin-badge--star">' + icon("star") + ' À la une</span>' : '') +
            (isLocalFile ? '<span class="admin-badge admin-badge--warn">' + icon("file-text") + ' PDF local</span>'
              : '<span class="admin-badge">' + icon("layers") + ' PDF dans Storage</span>') +
            (row.preview
              ? (isLocalPreview ? '<span class="admin-badge admin-badge--warn">Aperçu local</span>' : '<span class="admin-badge">Aperçu hébergé</span>')
              : '<span class="admin-badge admin-badge--muted">Sans aperçu</span>') +
          '</div>' +
        '</div>' +
        '<div class="admin-resource-actions">' +
          (row.published ? '<a class="btn btn-outline btn-sm" href="?livre=' + encodeURIComponent(row.id) + '#catalogue" title="Ouvrir la fiche publique">' + icon("external") + ' Voir</a>' : '') +
          '<button class="btn btn-outline btn-sm" type="button" data-admin-action="edit" data-id="' + esc(row.id) + '">' + icon("pencil") + ' Modifier</button>' +
          '<button class="btn btn-outline btn-sm admin-btn-danger" type="button" data-admin-action="delete" data-id="' + esc(row.id) + '">' + icon("trash") + ' Supprimer</button>' +
        '</div>' +
      '</article>';
    }).join("");
  }

  function renderResourceList() {
    var listEl = document.getElementById("adminResourceList");
    if (listEl) listEl.innerHTML = resourceListHTML();
    var countEl = document.getElementById("adminListCount");
    if (countEl) {
      var shown = filteredResources().length;
      countEl.textContent = state.search
        ? shown + ' sur ' + state.resources.length + ' ressource' + (state.resources.length > 1 ? 's' : '')
        : state.resources.length + ' ressource' + (state.resources.length > 1 ? 's' : '');
    }
  }

  function viewDashboard() {
    var total = state.resources.length;
    var published = state.resources.filter(function (r) { return !!r.published; }).length;
    var drafts = total - published;
    var featured = state.resources.filter(function (r) { return !!r.featured; }).length;
    var localCount = localFileCount();
    var email = state.session ? state.session.email : "";
    return '<div class="admin-topbar">' +
        '<div class="admin-who">' +
          '<span class="admin-avatar">' + icon("shield") + '</span>' +
          '<div><strong>Espace d\'administration</strong><span>Connecté(e) en tant que <b>' + esc(email) + '</b></span></div>' +
        '</div>' +
        '<div class="admin-topbar-actions">' +
          '<a class="btn btn-outline btn-sm" href="#accueil">' + icon("arrow-left") + ' Voir le site</a>' +
          '<button class="btn btn-outline btn-sm" type="button" data-admin-action="logout">' + icon("x") + ' Se déconnecter</button>' +
        '</div>' +
      '</div>' +
      '<div class="admin-stats">' +
        '<div class="admin-stat"><span class="admin-stat-icon">' + icon("book-open") + '</span><div><strong>' + total + '</strong><span>ressource' + (total > 1 ? 's' : '') + '</span></div></div>' +
        '<div class="admin-stat"><span class="admin-stat-icon">' + icon("check-circle") + '</span><div><strong>' + published + '</strong><span>publiée' + (published > 1 ? 's' : '') + '</span></div></div>' +
        '<div class="admin-stat"><span class="admin-stat-icon">' + icon("clock") + '</span><div><strong>' + drafts + '</strong><span>brouillon' + (drafts > 1 ? 's' : '') + '</span></div></div>' +
        '<div class="admin-stat"><span class="admin-stat-icon">' + icon("star") + '</span><div><strong>' + featured + '</strong><span>à la une</span></div></div>' +
      '</div>' +
      (localCount > 0
        ? '<div class="admin-migrate-card">' +
            '<div><strong>' + icon("layers") + ' Héberger les fichiers dans Supabase Storage</strong>' +
            '<p>' + localCount + ' fichier' + (localCount > 1 ? 's' : '') + ' (PDF ou aperçu) ' + (localCount > 1 ? 'sont encore enregistrés' : 'est encore enregistré') + ' en local dans le dossier du site. Copiez-les dans le bucket public <code>books</code> pour que le site n\'ait plus besoin des fichiers locaux.</p></div>' +
            '<button class="btn btn-primary" type="button" data-admin-action="migrate-open">' + icon("arrow-up") + ' Héberger les fichiers</button>' +
          '</div>'
        : (total > 0 ? '<p class="admin-all-hosted">' + icon("check-circle") + ' Tous les fichiers sont hébergés dans Supabase Storage.</p>' : '')) +
      '<div class="admin-card">' +
        '<div class="admin-toolbar">' +
          '<button class="btn btn-primary" type="button" data-admin-action="new">' + icon("pencil") + ' Nouvelle ressource</button>' +
          '<div class="admin-search">' +
            icon("search") +
            '<label class="sr-only" for="adminSearch">Rechercher une ressource</label>' +
            '<input id="adminSearch" type="search" placeholder="Rechercher par titre, matière, niveau, identifiant…" value="' + esc(state.search) + '" autocomplete="off">' +
          '</div>' +
          '<span class="admin-list-count" id="adminListCount"></span>' +
          '<button class="btn btn-outline btn-sm" type="button" data-admin-action="refresh" title="Recharger la liste depuis Supabase">' + icon("arrow-up") + ' Rafraîchir</button>' +
        '</div>' +
        '<div class="admin-resource-list" id="adminResourceList">' + resourceListHTML() + '</div>' +
      '</div>';
  }

  function updateAdminListCount() {
    var countEl = document.getElementById("adminListCount");
    if (!countEl) return;
    var shown = filteredResources().length;
    countEl.textContent = state.search
      ? shown + ' sur ' + state.resources.length + ' ressource' + (state.resources.length > 1 ? 's' : '')
      : state.resources.length + ' ressource' + (state.resources.length > 1 ? 's' : '');
  }

  /* --- Migration des fichiers locaux vers Supabase Storage -------------- */
  function buildMigrationPlan() {
    var items = [];
    state.resources.forEach(function (row) {
      if (row.file && !/^https?:\/\//i.test(row.file)) {
        var fileExt = extOf(row.file) || "pdf";
        items.push({
          id: row.id, kind: "file", title: row.title,
          src: row.file, target: row.id + "." + fileExt,
          contentType: fileExt === "pdf" ? "application/pdf" : imageTypeOf(fileExt),
          status: "pending", message: ""
        });
      }
      if (row.preview && !/^https?:\/\//i.test(row.preview)) {
        var ext = imageExtOf(extOf(row.preview));
        items.push({
          id: row.id, kind: "preview", title: row.title + " (aperçu)",
          src: row.preview, target: "previews/" + row.id + "." + ext,
          contentType: imageTypeOf(ext),
          status: "pending", message: ""
        });
      }
    });
    return items;
  }

  function migrationCounts(items) {
    var counts = { pending: 0, running: 0, done: 0, error: 0, total: items.length };
    items.forEach(function (item) { counts[item.status] = (counts[item.status] || 0) + 1; });
    return counts;
  }

  function migrationLogHTML() {
    var items = state.migration ? state.migration.items : [];
    return items.map(function (item) {
      var badge = "";
      if (item.status === "pending") badge = '<span class="admin-log-state">En attente</span>';
      else if (item.status === "running") badge = '<span class="admin-log-state is-running"><span class="admin-spinner admin-spinner--sm" aria-hidden="true"></span> Envoi…</span>';
      else if (item.status === "done") badge = '<span class="admin-log-state is-done">' + icon("check") + ' Hébergé</span>';
      else badge = '<span class="admin-log-state is-error">' + icon("x") + ' Échec</span>';
      return '<li class="admin-log-item admin-log-item--' + esc(item.status) + '">' +
        '<span class="admin-log-icon">' + icon(item.kind === "preview" ? "file-text" : "book-open") + '</span>' +
        '<span class="admin-log-text"><strong>' + esc(item.title) + '</strong><code>' + esc(item.src) + ' → ' + BUCKET + '/' + esc(item.target) + '</code>' +
          (item.status === "error" && item.message ? '<em>' + esc(item.message) + '</em>' : '') +
        '</span>' + badge +
      '</li>';
    }).join("");
  }

  function updateMigrationLog() {
    var logEl = document.getElementById("adminMigrationLog");
    if (logEl) logEl.innerHTML = migrationLogHTML();
    var summaryEl = document.getElementById("adminMigrationSummary");
    if (summaryEl && state.migration) {
      var c = migrationCounts(state.migration.items);
      summaryEl.textContent = c.done + ' / ' + c.total + ' fichier' + (c.total > 1 ? 's' : '') + ' hébergé' + (c.done > 1 ? 's' : '') +
        (c.error ? ' · ' + c.error + ' erreur' + (c.error > 1 ? 's' : '') : '');
    }
  }

  function viewMigrate() {
    var items = state.migration ? state.migration.items : [];
    var running = !!(state.migration && state.migration.running);
    var finished = !!(state.migration && state.migration.finished);
    var counts = migrationCounts(items);
    var failed = finished && counts.error > 0;
    return '<div class="admin-card admin-narrow admin-migrate-view">' +
      '<button class="text-link admin-back-btn" type="button" data-admin-action="migrate-back"' + (running ? ' disabled' : '') + '>' + icon("arrow-left") + ' Retour à la liste</button>' +
      '<h2>Héberger les fichiers dans Supabase Storage</h2>' +
      '<p class="admin-lead">Chaque PDF et aperçu encore local va être copié dans le bucket public <code>books</code>, puis son adresse en base sera remplacée par l\'URL publique Supabase. Les fichiers originaux du dossier du site ne sont pas supprimés.</p>' +
      '<div class="admin-migrate-summary">' +
        '<span id="adminMigrationSummary">' + counts.done + ' / ' + counts.total + ' fichier' + (counts.total > 1 ? 's' : '') + ' hébergé' + (counts.done > 1 ? 's' : '') + (counts.error ? ' · ' + counts.error + ' erreur' + (counts.error > 1 ? 's' : '') : '') + '</span>' +
        (!running && !finished ? '<button class="btn btn-primary" type="button" data-admin-action="migrate-start">' + icon("arrow-up") + ' Lancer l\'hébergement (' + counts.total + ' fichier' + (counts.total > 1 ? 's' : '') + ')</button>' : '') +
      '</div>' +
      (failed ? '<div class="admin-error" role="alert">Certains fichiers n\'ont pas pu être hébergés. Vérifiez les messages ci-dessous puis réessayez (seuls les fichiers restants seront renvoyés).</div>' : '') +
      '<ol class="admin-log" id="adminMigrationLog">' + migrationLogHTML() + '</ol>' +
      (failed ? '<div class="admin-actions-row"><button class="btn btn-primary" type="button" data-admin-action="migrate-retry">' + icon("arrow-up") + ' Réessayer les fichiers restants</button><button class="btn btn-outline" type="button" data-admin-action="migrate-back">' + icon("check") + ' Revenir à la liste</button></div>' : '') +
    '</div>';
  }

  function fetchLocalBlob(src) {
    var url;
    try { url = new URL(src, window.location.href).href; } catch (e) { url = src; }
    return window.fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("fichier local introuvable (HTTP " + response.status + ")");
      return response.blob();
    }, function () {
      throw new Error("lecture impossible — ouvrez le site via http:// (demarrer.bat) puis réessayez");
    });
  }

  function runMigration() {
    if (!state.migration || state.migration.running) return;
    var items = state.migration.items;
    state.migration.running = true;
    state.migration.finished = false;
    render();
    var chain = Promise.resolve();
    items.forEach(function (item) {
      chain = chain.then(function () {
        if (state.migration && state.migration.aborted) return;
        if (item.status === "done") return;
        item.status = "running";
        item.message = "";
        updateMigrationLog();
        return fetchLocalBlob(item.src).then(function (blob) {
          return uploadToStorage(item.target, blob, item.contentType).then(function () {
            var patch = {};
            if (item.kind === "preview") patch.preview = publicUrlOf(item.target);
            else patch.file = publicUrlOf(item.target);
            return restRequest("resources?id=eq." + encodeURIComponent(item.id), { method: "PATCH", body: patch, prefer: "return=minimal" }).then(function () {
              var row = null;
              state.resources.forEach(function (r) { if (r.id === item.id) row = r; });
              if (row) {
                if (item.kind === "preview") row.preview = patch.preview;
                else row.file = patch.file;
              }
            });
          });
        }).then(function () {
          item.status = "done";
          item.message = "";
        }).catch(function (err) {
          item.status = "error";
          var msg = err && err.message ? err.message : String(err);
          if (err && err.name === "AuthError") {
            item.message = msg;
            if (state.migration) {
              state.migration.aborted = true;
              state.migration.running = false;
              state.migration.finished = true;
            }
            clearSession();
            state.session = null;
            state.loginError = msg;
            state.view = "login";
            render();
            return;
          }
          if (/failed to fetch/i.test(msg)) msg = "connexion à Supabase interrompue";
          item.message = msg;
        }).then(function () {
          updateMigrationLog();
        });
      });
    });
    chain.then(function () {
      if (!state.migration) return;
      state.migration.running = false;
      state.migration.finished = true;
      var counts = migrationCounts(state.migration.items);
      if (counts.error === 0 && counts.total > 0) {
        updateMigrationLog();
        toast("Tous les fichiers sont hébergés dans Supabase Storage.", "check");
        window.setTimeout(function () {
          var message = "Migration terminée : " + counts.done + " fichier" + (counts.done > 1 ? 's' : '') + " hébergé" + (counts.done > 1 ? 's' : '') + " dans Supabase Storage.";
          if (isAdminHash()) {
            flashAndReload(message, "check");
          } else {
            clearFlash();
            toast(message, "check");
          }
        }, 1100);
      } else if (state.view === "migrate") {
        render();
      }
    });
  }

  /* --- Formulaire ressource ---------------------------------------------- */
  function buildFormValues(row) {
    row = row || {};
    var values = {
      id: row.id || "",
      title: row.title || "",
      subtitle: row.subtitle || "",
      author: row.author || "",
      source: row.source || "",
      year: row.year == null ? "" : String(row.year),
      pages: row.pages == null ? "" : String(row.pages),
      language: row.language || "Français",
      audience: row.audience || "",
      tags: Array.isArray(row.tags) ? row.tags.join(", ") : "",
      category_id: row.category_id || "",
      level_id: row.level_id || "",
      subject_id: row.subject_id || "",
      type_id: row.type_id || "",
      file: row.file || "",
      size: row.size || "",
      preview: row.preview || "",
      description: row.description || "",
      cover_palette: row.cover_palette || "royal",
      cover_motif: row.cover_motif || "code",
      cover_lines: Array.isArray(row.cover_lines) ? row.cover_lines.join("\n") : "",
      cover_note: row.cover_note || "",
      cover_title_size: row.cover_title_size == null ? "" : String(row.cover_title_size),
      cover_rtl: !!row.cover_rtl,
      featured: !!row.featured,
      published: row.published === undefined ? true : !!row.published,
      position: row.position == null ? "" : String(row.position)
    };
    if (!row.id) {
      /* Nouvelle ressource : valeurs de départ pratiques. */
      var cats = categories();
      var firstCat = Object.keys(cats)[0] || "";
      values.category_id = firstCat;
      var firstLevel = levelsForCategory(firstCat)[0];
      values.level_id = firstLevel ? firstLevel.id : "";
      var firstSubject = firstLevel ? resolveSubjects(firstLevel)[0] : "";
      values.subject_id = firstSubject || "";
      values.type_id = Object.keys(types())[0] || "";
      values.pages = "";
      values.published = true;
    }
    return values;
  }

  function selectOptions(pairs, current, placeholder) {
    var html = placeholder ? '<option value="">' + esc(placeholder) + '</option>' : '';
    pairs.forEach(function (pair) {
      html += '<option value="' + esc(pair[0]) + '"' + (String(pair[0]) === String(current) ? ' selected' : '') + '>' + esc(pair[1]) + '</option>';
    });
    return html;
  }

  function categoryPairs() {
    var cats = categories();
    return Object.keys(cats).map(function (id) { return [id, cats[id].label || id]; });
  }

  function levelPairs(catId) {
    return levelsForCategory(catId).map(function (lvl) { return [lvl.id, lvl.label || lvl.id]; });
  }

  function subjectPairs(levelId) {
    var lvl = getLevel(levelId);
    var all = subjects();
    return resolveSubjects(lvl).map(function (id) { return [id, all[id].label || id]; });
  }

  function typePairs() {
    var map = types();
    return Object.keys(map).map(function (id) { return [id, map[id].label || id]; });
  }

  function formSection(title, subtitle, bodyHTML) {
    return '<section class="admin-form-section">' +
      '<div class="admin-form-section-head"><h3>' + esc(title) + '</h3>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : '') + '</div>' +
      '<div class="admin-form-grid">' + bodyHTML + '</div>' +
    '</section>';
  }

  function viewForm() {
    var v = state.formValues || {};
    var editing = state.editing;
    var isEdit = !!editing;
    var title = isEdit ? 'Modifier la ressource' : 'Nouvelle ressource';
    var fileIsHttp = /^https?:\/\//i.test(v.file || "");
    var previewIsHttp = /^https?:\/\//i.test(v.preview || "");
    var currentFileInfo = isEdit && editing.file
      ? '<p class="admin-current">' + icon("file-text") + ' Fichier actuel : <code>' + esc(editing.file) + '</code>' + (fileIsHttp ? ' <span class="admin-badge">Storage / externe</span>' : ' <span class="admin-badge admin-badge--warn">Local</span>') + '</p>'
      : '';
    var currentPreviewInfo = isEdit && editing.preview
      ? '<p class="admin-current">' + icon("file-text") + ' Aperçu actuel : <code>' + esc(editing.preview) + '</code>' + (previewIsHttp ? ' <span class="admin-badge">Storage / externe</span>' : ' <span class="admin-badge admin-badge--warn">Local</span>') + '</p>'
      : '';

    return '<div class="admin-form-view">' +
      '<button class="text-link admin-back-btn" type="button" data-admin-action="cancel">' + icon("arrow-left") + ' Retour à la liste</button>' +
      '<div class="admin-card">' +
        '<div class="admin-form-head">' +
          '<div><p class="eyebrow">' + (isEdit ? 'Modification' : 'Création') + '</p><h2>' + esc(title) + '</h2></div>' +
          (isEdit ? '<code class="admin-id-pill">' + esc(editing.id) + '</code>' : '') +
        '</div>' +
        '<div class="admin-error" id="adminFormError" role="alert" hidden></div>' +
        '<form id="adminResourceForm" class="admin-form" novalidate>' +
          formSection("Informations générales", "Ce que les visiteurs lisent sur la fiche et dans le catalogue.",
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_title">Titre <span class="admin-req">*</span></label>' +
              '<input id="f_title" name="title" type="text" required value="' + esc(v.title) + '" placeholder="Ex. Algèbre 3 — Algèbre linéaire">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_id">Identifiant <span class="admin-req">*</span></label>' +
              '<input id="f_id" name="id" type="text" required value="' + esc(v.id) + '" placeholder="ex. algebre-3-lineaire" pattern="[a-z0-9][a-z0-9_-]*"' + (isEdit ? ' readonly' : '') + ' autocomplete="off" spellcheck="false">' +
              '<small>' + (isEdit ? 'L\'identifiant n\'est pas modifiable (utilisé dans les liens ?livre=…).' : 'Minuscules, chiffres et tirets uniquement. Sert dans l\'adresse <code>?livre=…</code>.') + '</small>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_author">Auteur</label>' +
              '<input id="f_author" name="author" type="text" value="' + esc(v.author) + '" placeholder="Nom de l\'auteur">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_source">Source / éditeur</label>' +
              '<input id="f_source" name="source" type="text" value="' + esc(v.source) + '" placeholder="Éditeur, université, site d\'origine…">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_subtitle">Sous-titre</label>' +
              '<input id="f_subtitle" name="subtitle" type="text" value="' + esc(v.subtitle) + '" placeholder="Facultatif">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_audience">Public visé</label>' +
              '<input id="f_audience" name="audience" type="text" value="' + esc(v.audience) + '" placeholder="Ex. Élève, Tous publics…">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_year">Année</label>' +
              '<input id="f_year" name="year" type="number" inputmode="numeric" min="1000" max="2100" value="' + esc(v.year) + '" placeholder="Ex. 2025">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_pages">Nombre de pages</label>' +
              '<input id="f_pages" name="pages" type="number" inputmode="numeric" min="0" value="' + esc(v.pages) + '" placeholder="Ex. 120">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_language">Langue</label>' +
              '<select id="f_language" name="language">' +
                selectOptions(languagesList().map(function (l) { return [l, l]; }), v.language) +
              '</select>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_size">Taille affichée</label>' +
              '<input id="f_size" name="size" type="text" value="' + esc(v.size) + '" placeholder="Ex. 2,4 Mo">' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_tags">Mots-clés (tags)</label>' +
              '<input id="f_tags" name="tags" type="text" value="' + esc(v.tags) + '" placeholder="Séparés par des virgules : Algèbre, Matrices, Débutant">' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_description">Description</label>' +
              '<textarea id="f_description" name="description" rows="4" placeholder="Présentation affichée sur la fiche de la ressource…">' + esc(v.description) + '</textarea>' +
            '</div>'
          ) +
          formSection("Classement dans le parcours", "Catégorie → Niveau → Matière → Type de ressource.",
            '<div class="admin-field">' +
              '<label for="f_category">Catégorie <span class="admin-req">*</span></label>' +
              '<select id="f_category" name="category_id" data-admin-select="category" required>' +
                selectOptions(categoryPairs(), v.category_id, "— Choisir —") +
              '</select>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_level">Niveau <span class="admin-req">*</span></label>' +
              '<select id="f_level" name="level_id" data-admin-select="level" required>' +
                selectOptions(levelPairs(v.category_id), v.level_id, "— Choisir —") +
              '</select>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_subject">Matière <span class="admin-req">*</span></label>' +
              '<select id="f_subject" name="subject_id" required>' +
                selectOptions(subjectPairs(v.level_id), v.subject_id, "— Choisir —") +
              '</select>' +
              '<small>Les matières proposées dépendent du niveau (ex. pas de Physique-Chimie en Sixième).</small>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_type">Type de ressource <span class="admin-req">*</span></label>' +
              '<select id="f_type" name="type_id" required>' +
                selectOptions(typePairs(), v.type_id, "— Choisir —") +
              '</select>' +
            '</div>'
          ) +
          formSection("Fichier PDF", "Le document lu par les visiteurs.",
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_file">Adresse ou chemin du fichier <span class="admin-req">*</span></label>' +
              '<input id="f_file" name="file" type="text" required value="' + esc(v.file) + '" placeholder="books/mon-cours.pdf ou https://…supabase.co/storage/v1/object/public/books/mon-cours.pdf" autocomplete="off" spellcheck="false">' +
              '<small>Chemin local dans <code>books/</code> ou URL complète (Supabase Storage, autre hébergement…).</small>' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_pdf_upload">Ou téléverser un nouveau PDF dans Supabase Storage</label>' +
              '<input id="f_pdf_upload" type="file" accept=".pdf,application/pdf">' +
              '<small>Facultatif. Le fichier sera envoyé dans le bucket <code>books</code> sous le nom <code>' + esc(v.id || 'identifiant') + '.pdf</code> (50 Mo maximum) et remplacera l\'adresse ci-dessus.</small>' +
              (v.id ? '' : '<small>L\'identifiant doit être renseigné (ou généré à partir du titre) pour nommer le fichier.</small>') +
            '</div>' +
            currentFileInfo
          ) +
          formSection("Aperçu de la première page", "Image affichée sur la fiche (facultatif).",
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_preview">Adresse ou chemin de l\'aperçu</label>' +
              '<input id="f_preview" name="preview" type="text" value="' + esc(v.preview) + '" placeholder="assets/img/previews/mon-cours.jpg ou https://…" autocomplete="off" spellcheck="false">' +
              '<small>Laissez vide si vous n\'avez pas d\'aperçu : la fiche affichera seulement la couverture.</small>' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_preview_upload">Ou téléverser une nouvelle image d\'aperçu</label>' +
              '<input id="f_preview_upload" type="file" accept="image/jpeg,image/png,image/webp">' +
              '<small>JPG, PNG ou WebP (50 Mo maximum). Envoyée dans <code>books/previews/</code>.</small>' +
            '</div>' +
            currentPreviewInfo
          ) +
          formSection("Couverture générée", "Palette bleue, motif et texte de la couverture SVG.",
            '<div class="admin-field">' +
              '<label for="f_palette">Palette</label>' +
              '<select id="f_palette" name="cover_palette">' + selectOptions(PALETTE_OPTIONS, v.cover_palette) + '</select>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_motif">Motif</label>' +
              '<select id="f_motif" name="cover_motif">' + selectOptions(MOTIF_OPTIONS, v.cover_motif) + '</select>' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_note">Note au-dessus du titre</label>' +
              '<input id="f_note" name="cover_note" type="text" value="' + esc(v.cover_note) + '" placeholder="Ex. COURS · TERMINALE">' +
            '</div>' +
            '<div class="admin-field">' +
              '<label for="f_title_size">Taille du titre</label>' +
              '<input id="f_title_size" name="cover_title_size" type="number" min="18" max="90" value="' + esc(v.cover_title_size) + '" placeholder="42 par défaut">' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label for="f_lines">Lignes du titre sur la couverture</label>' +
              '<textarea id="f_lines" name="cover_lines" rows="3" placeholder="Une ligne par ligne de titre (3 maximum).&#10;Ex. :&#10;Algèbre 3&#10;Algèbre linéaire">' + esc(v.cover_lines) + '</textarea>' +
              '<small>Une ligne par ligne de titre (3 au maximum). Laissez vide pour utiliser le titre de la ressource.</small>' +
            '</div>' +
            '<div class="admin-field admin-field--wide">' +
              '<label class="admin-check"><input id="f_rtl" name="cover_rtl" type="checkbox"' + (v.cover_rtl ? ' checked' : '') + '> <span>Texte de droite à gauche (couverture en arabe)</span></label>' +
            '</div>'
          ) +
          formSection("Publication", "Visibilité et mise en avant sur le site.",
            '<div class="admin-field">' +
              '<label for="f_position">Position dans les listes</label>' +
              '<input id="f_position" name="position" type="number" inputmode="numeric" value="' + esc(v.position) + '" placeholder="Vide = à la fin">' +
              '<small>Les petites valeurs passent en premier ; vide = à la fin.</small>' +
            '</div>' +
            '<div class="admin-field admin-field--checks">' +
              '<label class="admin-check"><input id="f_featured" name="featured" type="checkbox"' + (v.featured ? ' checked' : '') + '> <span><strong>Mettre à la une</strong><small>Affichée sur l\'accueil (section « À la une »).</small></span></label>' +
              '<label class="admin-check"><input id="f_published" name="published" type="checkbox"' + (v.published ? ' checked' : '') + '> <span><strong>Publier la ressource</strong><small>Décoché = brouillon, invisible sur le site public.</small></span></label>' +
            '</div>'
          ) +
          '<div class="admin-form-footer">' +
            '<p class="admin-form-status" id="adminFormStatus" role="status" aria-live="polite"></p>' +
            '<div class="admin-actions-row">' +
              '<button class="btn btn-outline" type="button" data-admin-action="cancel">Annuler</button>' +
              '<button class="btn btn-primary btn-lg" type="submit" id="adminSaveBtn">' + icon("check") + ' ' + (isEdit ? 'Enregistrer les modifications' : 'Créer la ressource') + '</button>' +
            '</div>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------------
     Rendu & navigation interne
     ------------------------------------------------------------------------ */
  function render() {
    if (!root) return;
    var html = "";
    if (state.view === "loading") html = viewLoading();
    else if (state.view === "offline") html = viewOffline();
    else if (state.view === "login") html = viewLogin();
    else if (state.view === "setup") html = viewSetup();
    else if (state.view === "not-admin") html = viewNotAdmin();
    else if (state.view === "error") html = viewError();
    else if (state.view === "dashboard") html = viewDashboard();
    else if (state.view === "form") html = viewForm();
    else if (state.view === "migrate") html = viewMigrate();
    root.innerHTML = html;
    if (state.view === "dashboard") updateAdminListCount();
    if (state.view === "migrate" && state.migration && state.migration.running) updateMigrationLog();
  }

  function openNew() {
    state.editing = null;
    state.formValues = buildFormValues(null);
    state.view = "form";
    render();
    scrollTop();
  }

  function openEdit(id) {
    var row = null;
    state.resources.forEach(function (r) { if (r.id === id) row = r; });
    if (!row) { toast("Ressource introuvable.", "info"); return; }
    state.editing = row;
    state.formValues = buildFormValues(row);
    state.view = "form";
    render();
    scrollTop();
  }

  function openMigrate() {
    state.migration = {
      items: buildMigrationPlan(),
      running: false,
      finished: false
    };
    if (!state.migration.items.length) {
      state.migration = null;
      toast("Tous les fichiers sont déjà hébergés dans Supabase Storage.", "check");
      return;
    }
    state.view = "migrate";
    render();
    scrollTop();
  }

  function backToDashboard(reload) {
    if (state.migration && state.migration.running) return;
    state.editing = null;
    state.formValues = null;
    state.migration = null;
    if (reload) {
      state.view = "loading";
      render();
      ensureToken().then(loadResources).then(function () {
        state.view = "dashboard";
        render();
      }).catch(function (err) {
        if (err && err.name === "AuthError") { clearSession(); state.session = null; state.loginError = err.message; state.view = "login"; }
        else { state.errorMessage = networkMessage(err); state.view = "error"; }
        render();
      });
      return;
    }
    state.view = "dashboard";
    render();
    scrollTop();
  }

  /* ------------------------------------------------------------------------
     Formulaire : lecture, validation, enregistrement
     ------------------------------------------------------------------------ */
  function fieldValue(name) {
    var el = root.querySelector('[name="' + name + '"]');
    if (!el) return "";
    if (el.type === "checkbox") return !!el.checked;
    return el.value;
  }

  function syncFormValues() {
    if (state.view !== "form") return;
    var names = ["id", "title", "subtitle", "author", "source", "year", "pages", "language", "audience", "tags",
      "category_id", "level_id", "subject_id", "type_id", "file", "size", "preview", "description",
      "cover_palette", "cover_motif", "cover_lines", "cover_note", "cover_title_size", "position"];
    if (!state.formValues) state.formValues = {};
    names.forEach(function (name) {
      var el = root.querySelector('[name="' + name + '"]');
      if (el) state.formValues[name] = el.value;
    });
    state.formValues.cover_rtl = !!fieldValue("cover_rtl");
    state.formValues.featured = !!fieldValue("featured");
    state.formValues.published = !!fieldValue("published");
  }

  function slugify(text) {
    var s = norm(text).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
    if (s.length > 60) s = s.slice(0, 60).replace(/-+$/g, "");
    if (!/^[a-z0-9]/.test(s)) s = "ressource" + (s ? "-" + s : "");
    return s;
  }

  function showFormError(message) {
    var box = document.getElementById("adminFormError");
    if (box) {
      box.textContent = message;
      box.hidden = false;
      try { box.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
    } else {
      toast(message, "info");
    }
    setFormBusy(false, "");
  }

  function setFormBusy(busy, statusText) {
    var btn = document.getElementById("adminSaveBtn");
    if (btn) btn.disabled = !!busy;
    var status = document.getElementById("adminFormStatus");
    if (status) status.textContent = statusText || "";
    $$("#adminResourceForm input, #adminResourceForm select, #adminResourceForm textarea, #adminResourceForm button[data-admin-action]").forEach(function (el) {
      if (el.id === "adminSaveBtn") return;
    });
  }

  function splitList(value) {
    return String(value || "").split(",").map(function (part) { return part.trim(); }).filter(function (part) { return part !== ""; });
  }

  function splitLines(value) {
    return String(value || "").split(/\r?\n/).map(function (part) { return part.trim(); }).filter(function (part) { return part !== ""; });
  }

  function readIntOrNull(value, label, min, max) {
    var raw = String(value == null ? "" : value).trim();
    if (raw === "") return { ok: true, value: null };
    if (!/^-?\d+$/.test(raw)) return { ok: false, error: "« " + label + " » doit être un nombre entier." };
    var num = parseInt(raw, 10);
    if (min != null && num < min) return { ok: false, error: "« " + label + " » doit être supérieur ou égal à " + min + "." };
    if (max != null && num > max) return { ok: false, error: "« " + label + " » doit être inférieur ou égal à " + max + "." };
    return { ok: true, value: num };
  }

  function mapDbError(err) {
    var code = err && err.code ? String(err.code) : "";
    if (code === "23505") return "Cet identifiant est déjà utilisé par une autre ressource. Choisissez-en un autre.";
    if (code === "23503") return "Classement invalide : catégorie, niveau, matière ou type introuvable dans la base.";
    if (code === "23514") return "Une valeur ne respecte pas les règles de la base (identifiant, nombre de pages…).";
    if (code === "42501" || (err && err.status === 401) || (err && err.status === 403)) {
      return "Action refusée par la base de données. Vérifiez que votre compte figure bien dans la table public.admins (supabase/admin.sql).";
    }
    if (code === "PGRST116") return "Ressource introuvable (elle a peut-être déjà été supprimée).";
    if (err && err.status === 404) return "Ressource ou service introuvable (vérifiez que supabase/admin.sql a bien été exécuté).";
    var raw = err && err.message ? err.message : "Erreur inconnue.";
    if (/row-level security/i.test(raw)) return "Action refusée par la sécurité de la base (RLS) : votre compte n'est pas administrateur.";
    return raw;
  }

  function handleFormSubmit(form) {
    if (!state.formValues) state.formValues = {};
    var errorBox = document.getElementById("adminFormError");
    if (errorBox) errorBox.hidden = true;

    var v = {
      id: String(fieldValue("id") || "").trim().toLowerCase(),
      title: String(fieldValue("title") || "").trim(),
      subtitle: String(fieldValue("subtitle") || "").trim(),
      author: String(fieldValue("author") || "").trim(),
      source: String(fieldValue("source") || "").trim(),
      year: String(fieldValue("year") || "").trim(),
      pages: String(fieldValue("pages") || "").trim(),
      language: String(fieldValue("language") || "").trim() || "Français",
      audience: String(fieldValue("audience") || "").trim(),
      tags: String(fieldValue("tags") || ""),
      category_id: String(fieldValue("category_id") || "").trim(),
      level_id: String(fieldValue("level_id") || "").trim(),
      subject_id: String(fieldValue("subject_id") || "").trim(),
      type_id: String(fieldValue("type_id") || "").trim(),
      file: String(fieldValue("file") || "").trim(),
      size: String(fieldValue("size") || "").trim(),
      preview: String(fieldValue("preview") || "").trim(),
      description: String(fieldValue("description") || "").trim(),
      cover_palette: String(fieldValue("cover_palette") || "royal").trim(),
      cover_motif: String(fieldValue("cover_motif") || "code").trim(),
      cover_lines: String(fieldValue("cover_lines") || ""),
      cover_note: String(fieldValue("cover_note") || "").trim(),
      cover_title_size: String(fieldValue("cover_title_size") || "").trim(),
      cover_rtl: !!fieldValue("cover_rtl"),
      featured: !!fieldValue("featured"),
      published: !!fieldValue("published"),
      position: String(fieldValue("position") || "").trim()
    };

    var isEdit = !!state.editing;
    var originalId = isEdit ? state.editing.id : "";

    if (!v.id) {
      if (isEdit) v.id = originalId;
      else {
        v.id = slugify(v.title);
        var idInput = root.querySelector('[name="id"]');
        if (idInput) idInput.value = v.id;
      }
    }
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(v.id)) {
      showFormError("Identifiant invalide : utilisez uniquement des minuscules sans accent, des chiffres, des tirets ou des tirets bas (ex. algebre-3-lineaire).");
      return;
    }
    if (!v.title) { showFormError("Le titre est obligatoire."); return; }

    var catMap = categories();
    var level = getLevel(v.level_id);
    var subjMap = subjects();
    var typeMap = types();
    if (!catMap[v.category_id]) { showFormError("Choisissez une catégorie."); return; }
    if (!level) { showFormError("Choisissez un niveau."); return; }
    if (level.category !== v.category_id) { showFormError("Le niveau choisi n'appartient pas à la catégorie sélectionnée."); return; }
    var allowedSubjects = resolveSubjects(level);
    if (!subjMap[v.subject_id] || allowedSubjects.indexOf(v.subject_id) === -1) {
      showFormError("La matière choisie n'est pas enseignée dans ce niveau. Choisissez une matière de la liste.");
      return;
    }
    if (!typeMap[v.type_id]) { showFormError("Choisissez un type de ressource."); return; }

    var pages = readIntOrNull(v.pages, "Nombre de pages", 0, null);
    if (!pages.ok) { showFormError(pages.error); return; }
    var year = readIntOrNull(v.year, "Année", 1000, 2100);
    if (!year.ok) { showFormError(year.error); return; }
    var titleSize = readIntOrNull(v.cover_title_size, "Taille du titre", 18, 90);
    if (!titleSize.ok) { showFormError(titleSize.error); return; }
    var position = readIntOrNull(v.position, "Position", null, null);
    if (!position.ok) { showFormError(position.error); return; }

    var coverLines = splitLines(v.cover_lines);
    if (coverLines.length > 3) { showFormError("La couverture accepte 3 lignes de titre au maximum."); return; }
    if (!coverLines.length) coverLines = [v.title];

    var pdfInput = document.getElementById("f_pdf_upload");
    var previewInput = document.getElementById("f_preview_upload");
    var pdfFile = pdfInput && pdfInput.files && pdfInput.files[0] ? pdfInput.files[0] : null;
    var previewFile = previewInput && previewInput.files && previewInput.files[0] ? previewInput.files[0] : null;

    if (!v.file && !pdfFile) {
      showFormError(isEdit ? "Le fichier PDF est obligatoire (adresse existante ou nouveau fichier à téléverser)." : "Ajoutez le PDF : indiquez son adresse/chemin ou téléversez un fichier.");
      return;
    }
    if (pdfFile) {
      var pdfName = String(pdfFile.name || "").toLowerCase();
      if (pdfFile.type !== "application/pdf" && !/\.pdf$/.test(pdfName)) {
        showFormError("Le fichier à téléverser doit être un PDF."); return;
      }
      if (pdfFile.size > MAX_UPLOAD) { showFormError("Le PDF dépasse 50 Mo (limite du bucket Supabase Storage)."); return; }
    }
    if (previewFile) {
      var okImage = previewFile.type === "image/jpeg" || previewFile.type === "image/png" || previewFile.type === "image/webp" || /\.(jpe?g|png|webp)$/i.test(previewFile.name || "");
      if (!okImage) { showFormError("L'aperçu doit être une image JPG, PNG ou WebP."); return; }
      if (previewFile.size > MAX_UPLOAD) { showFormError("L'image d'aperçu dépasse 50 Mo."); return; }
    }

    var paletteNames = PALETTE_OPTIONS.map(function (p) { return p[0]; });
    var motifNames = MOTIF_OPTIONS.map(function (m) { return m[0]; });
    if (paletteNames.indexOf(v.cover_palette) === -1) v.cover_palette = "royal";
    if (motifNames.indexOf(v.cover_motif) === -1) v.cover_motif = "code";

    var payload = {
      id: v.id,
      title: v.title,
      subtitle: v.subtitle,
      author: v.author,
      source: v.source,
      year: year.value,
      pages: pages.value == null ? 0 : pages.value,
      language: v.language,
      audience: v.audience,
      category_id: v.category_id,
      level_id: v.level_id,
      subject_id: v.subject_id,
      type_id: v.type_id,
      file: v.file,
      size: v.size,
      tags: splitList(v.tags),
      description: v.description,
      cover_palette: v.cover_palette,
      cover_motif: v.cover_motif,
      cover_lines: coverLines,
      cover_title_size: titleSize.value,
      cover_note: v.cover_note,
      cover_rtl: v.cover_rtl,
      preview: v.preview,
      featured: v.featured,
      published: v.published,
      position: position.value
    };
    if (isEdit) delete payload.id;

    setFormBusy(true, "Enregistrement en cours…");

    var chain = Promise.resolve();

    if (pdfFile) {
      chain = chain.then(function () {
        setFormBusy(true, "Téléversement du PDF dans Supabase Storage…");
        var target = v.id + ".pdf";
        return uploadToStorage(target, pdfFile, "application/pdf").then(function () {
          payload.file = publicUrlOf(target);
        }, function (err) {
          if (err && err.name === "AuthError") throw err;
          throw new Error("Téléversement du PDF impossible : " + (err && err.message ? err.message : "erreur inconnue") + (err && err.status === 403 ? " (vérifiez que votre compte est administrateur et que supabase/admin.sql a été exécuté)" : ""));
        });
      });
    }

    if (previewFile) {
      chain = chain.then(function () {
        setFormBusy(true, "Téléversement de l'aperçu dans Supabase Storage…");
        var ext = imageExtOf(extOf(previewFile.name || "") || (previewFile.type === "image/png" ? "png" : previewFile.type === "image/webp" ? "webp" : "jpg"));
        var target = "previews/" + v.id + "." + ext;
        return uploadToStorage(target, previewFile, imageTypeOf(ext)).then(function () {
          payload.preview = publicUrlOf(target);
        }, function (err) {
          if (err && err.name === "AuthError") throw err;
          throw new Error("Téléversement de l'aperçu impossible : " + (err && err.message ? err.message : "erreur inconnue"));
        });
      });
    }

    chain = chain.then(function () {
      setFormBusy(true, "Enregistrement dans la base…");
      if (isEdit) {
        return restRequest("resources?id=eq." + encodeURIComponent(originalId), { method: "PATCH", body: payload, prefer: "return=minimal" });
      }
      return restRequest("resources", { method: "POST", body: payload, prefer: "return=minimal" });
    }).then(function () {
      flashAndReload(isEdit ? "Ressource « " + v.title + " » mise à jour." : "Ressource « " + v.title + " » créée.", "check");
    }).catch(function (err) {
      if (err && err.name === "AuthError") {
        clearSession(); state.session = null; state.loginError = err.message; state.view = "login"; render(); return;
      }
      showFormError(mapDbError(err));
    });
  }

  function handleDelete(id) {
    var row = null;
    state.resources.forEach(function (r) { if (r.id === id) row = r; });
    if (!row) return;
    var label = row.title || row.id;
    if (!window.confirm("Supprimer définitivement la ressource « " + label + " » ?\n\nLe PDF et l'aperçu éventuellement hébergés dans Supabase Storage ne sont pas supprimés.")) return;
    restRequest("resources?id=eq." + encodeURIComponent(id), { method: "DELETE", prefer: "return=minimal" }).then(function () {
      flashAndReload("Ressource « " + label + " » supprimée.", "trash");
    }).catch(function (err) {
      if (err && err.name === "AuthError") {
        clearSession(); state.session = null; state.loginError = err.message; state.view = "login"; render(); return;
      }
      toast(mapDbError(err), "info");
    });
  }

  /* ------------------------------------------------------------------------
     Événements
     ------------------------------------------------------------------------ */
  function copyText(text, okMessage) {
    function fallback() {
      try { window.prompt("Copiez la commande :", text); } catch (e) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMessage || "Copié.", "check"); }, fallback);
    } else {
      fallback();
    }
  }

  function onClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var actionEl = target.closest("[data-admin-action]");
    if (!actionEl || !root.contains(actionEl)) return;
    var action = actionEl.getAttribute("data-admin-action");
    var id = actionEl.getAttribute("data-id");

    if (action === "reload") { window.location.reload(); return; }
    if (action === "retry") { resumeSession(); return; }
    if (action === "logout") { logout(); return; }
    if (action === "copy-sql") { copyText(adminSqlFor(state.session ? state.session.email : ""), "Commande SQL copiée dans le presse-papiers."); return; }
    if (action === "new") { openNew(); return; }
    if (action === "edit") { openEdit(id); return; }
    if (action === "delete") { handleDelete(id); return; }
    if (action === "cancel") { backToDashboard(false); return; }
    if (action === "refresh") { backToDashboard(true); return; }
    if (action === "migrate-open") { openMigrate(); return; }
    if (action === "migrate-start") { runMigration(); return; }
    if (action === "migrate-retry") {
      openMigrate();
      if (state.migration) runMigration();
      return;
    }
    if (action === "migrate-back") {
      backToDashboard(!!(state.migration && state.migration.finished));
      return;
    }
  }

  function onInput(event) {
    var target = event.target;
    if (!target || target.id !== "adminSearch") return;
    state.search = target.value || "";
    renderResourceList();
  }

  function onChange(event) {
    var target = event.target;
    if (!target || !target.getAttribute) return;
    if (state.view === "form" && target.getAttribute("data-admin-select") === "category") {
      syncFormValues();
      state.formValues.category_id = target.value;
      state.formValues.level_id = "";
      state.formValues.subject_id = "";
      render();
      return;
    }
    if (state.view === "form" && target.getAttribute("data-admin-select") === "level") {
      syncFormValues();
      state.formValues.level_id = target.value;
      var allowed = subjectPairs(target.value).map(function (p) { return p[0]; });
      if (allowed.indexOf(state.formValues.subject_id) === -1) state.formValues.subject_id = "";
      render();
      return;
    }
  }

  function onSubmit(event) {
    var form = event.target;
    if (!form || !form.getAttribute) return;
    // Attention : form.id renvoie le champ nommé "id" (HTMLFormElement), pas l'attribut id.
    var formId = form.getAttribute("id");
    if (formId === "adminLoginForm") {
      event.preventDefault();
      handleLogin(form);
      return;
    }
    if (formId === "adminResourceForm") {
      event.preventDefault();
      handleFormSubmit(form);
    }
  }

  function bind() {
    if (bound || !root) return;
    bound = true;
    root.addEventListener("click", onClick);
    root.addEventListener("input", onInput);
    root.addEventListener("change", onChange);
    root.addEventListener("submit", onSubmit);
  }

  function enterAdmin() {
    if (!root) return;
    /* Un hébergement en cours continue même si l'on a quitté puis rouvert #admin. */
    if (state.migration && state.migration.running && state.session) {
      state.entered = true;
      state.view = "migrate";
      render();
      return;
    }
    state.entered = true;
    if (!configured() || window.RVS_DATA_SOURCE !== "supabase") {
      state.view = "offline";
      render();
      return;
    }
    showFlash();
    var stored = readSession();
    if (!stored) {
      state.session = null;
      state.isAdmin = false;
      state.view = "login";
      render();
      return;
    }
    state.session = stored;
    resumeSession();
  }

  function leaveAdmin() {
    state.entered = false;
  }

  function isAdminHash() {
    return /^#\/?admin(?:[\/?]|$)/.test(window.location.hash || "");
  }

  function init() {
    root = document.getElementById("adminApp");
    if (!root) return;
    bind();
    document.addEventListener("rvs:route", function (event) {
      var route = event && event.detail ? event.detail.route : "";
      if (route === "admin") enterAdmin();
      else leaveAdmin();
    });
    if (document.documentElement.getAttribute("data-rvs-ready") === "1" && isAdminHash()) enterAdmin();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
