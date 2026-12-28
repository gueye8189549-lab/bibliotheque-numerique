/* ==========================================================================
   LE RENDEZ-VOUS DU SAVOIR — Comptes visiteurs (obligatoires)
   --------------------------------------------------------------------------
   Fonctionnement :
     • Inscription, connexion, déconnexion et récupération du mot de passe
       via l'API Auth de Supabase (clé publique uniquement, jamais de secret) ;
     • la session visiteur est conservée dans le stockage local du navigateur
       (clé « rvs:user-session »), distincte de la session d'administration
       (« rvs:admin-session ») ;
     • les liens reçus par e-mail (confirmation, réinitialisation) arrivent
       sur le site avec des paramètres d'authentification : ils sont capturés
       puis immédiatement retirés de l'adresse avant que le routeur ne les
       remplace par la vue « Mon compte » ;
     • le compte est OBLIGATOIRE : toutes les pages de la bibliothèque
       (accueil, catalogue, fiches, lecture, téléchargement, mes lectures,
       à propos) exigent une session visiteur. Seuls l'espace #admin, les
       écrans de compte et la page « Accès & mentions » (#acces) restent
       accessibles sans compte ;
     • un visiteur sans compte qui demande une page protégée est redirigé
       vers #compte/inscription avec un message dédié ; la page demandée est
       mémorisée (clé « rvs:account-next ») pour y revenir après connexion
       ou après validation du lien de confirmation.

   L'interface est rendue dans #accountApp (section #page-compte de index.html).
   ========================================================================== */
(function () {
  "use strict";

  var CONFIG = window.RVS_SUPABASE || {};
  var SESSION_KEY = "rvs:user-session";
  var NEXT_KEY = "rvs:account-next";
  var PKCE_KEY = "rvs:account-pkce";
  var REQUEST_TIMEOUT = 15000;
  var ROUTE = "compte";
  var MIN_PASSWORD = 8;
  var MAX_PASSWORD = 72;
  var MAX_NAME = 60;
  var PROTECTED_HASH_RE = /^#\/?(?:accueil|catalogue|categorie|niveau|matiere|mes-lectures|a-propos)(?:[\/?][^#\s]*)?$/;
  var PUBLIC_HASH_RE = /^#\/?(?:compte|admin|acces)(?:[\/?]|$)/;
  var AUTH_QUERY_KEYS = ["code", "token_hash", "type", "error", "error_code", "error_description", "access_token", "refresh_token", "expires_in", "expires_at", "token_type", "provider_token", "provider_refresh_token"];
  var SITE_NAME = (window.SITE && window.SITE.name) || "Le Rendez-vous du Savoir";
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var root = null;
  var bound = false;
  var pendingAuth = null;

  var state = {
    active: false,
    entered: false,
    view: "loading",
    loadingMessage: "Chargement de votre espace…",
    session: null,
    refreshing: null,
    seq: 0,
    busy: "",
    notice: "",
    noticeKind: "ok",
    fieldErrors: {},
    values: {},
    focus: "",
    loginEmail: "",
    signupSent: "",
    signupEmail: "",
    forgotSent: "",
    resendEmail: "",
    recovery: false,
    retryAuth: null,
    retryRefresh: false,
    errorMessage: "",
    lastSub: "",
    userSyncing: false,
    gateNotice: false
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

  function icon(name, extraClass) {
    return "<svg class='icon" + (extraClass ? " " + extraClass : "") + "' aria-hidden='true'><use href='#icon-" + name + "'></use></svg>";
  }

  function cleanText(value, max) {
    var text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (max && text.length > max) text = text.slice(0, max);
    return text;
  }

  function cleanName(value) {
    return cleanText(value, 400).slice(0, MAX_NAME + 1);
  }

  function cleanEmail(value) {
    return String(value == null ? "" : value).trim().toLowerCase();
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function scrollTop() {
    try { window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" }); } catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
  }

  function safeStorageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeStorageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) {}
  }
  function safeStorageRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) {}
  }

  /* ------------------------------------------------------------------------
     Accès protégé : destination mémorisée et indicateurs d'authentification
     ------------------------------------------------------------------------ */
  function sessionPresent() {
    return !!(state.session && state.session.access_token);
  }

  function notifyAuthChange(reason) {
    try {
      var detail = { authenticated: sessionPresent(), reason: reason || "" };
      var evt;
      if (typeof window.CustomEvent === "function") {
        evt = new window.CustomEvent("rvs:auth", { detail: detail });
      } else {
        evt = document.createEvent("CustomEvent");
        evt.initCustomEvent("rvs:auth", false, false, detail);
      }
      document.dispatchEvent(evt);
    } catch (e) {}
  }

  function sanitizeNext(raw) {
    var value = String(raw == null ? "" : raw).trim();
    if (!value || value.length > 600) return "";
    var hashIdx = value.indexOf("#");
    if (hashIdx === -1) return "";
    var search = value.slice(0, hashIdx);
    var hash = value.slice(hashIdx);
    if (!PROTECTED_HASH_RE.test(hash)) return "";
    if (search && search.charAt(0) !== "?") return "";
    if (search) {
      var params = parseParams(search.slice(1));
      var kept = [];
      Object.keys(params).forEach(function (key) {
        if (AUTH_QUERY_KEYS.indexOf(key) !== -1) return;
        if (/[\u0000-\u001f\u007f]/.test(key) || /[\u0000-\u001f\u007f]/.test(params[key])) return;
        kept.push(encodeURIComponent(key) + "=" + encodeURIComponent(params[key]));
      });
      search = kept.length ? "?" + kept.join("&") : "";
    }
    return search + hash;
  }

  function readNext() {
    var raw = safeStorageGet(NEXT_KEY);
    if (!raw) return "";
    var clean = sanitizeNext(raw);
    if (!clean) safeStorageRemove(NEXT_KEY);
    return clean;
  }

  function writeNext(raw) {
    var clean = sanitizeNext(raw);
    if (clean) safeStorageSet(NEXT_KEY, clean);
    return clean;
  }

  function consumeNext() {
    var next = readNext();
    safeStorageRemove(NEXT_KEY);
    return next;
  }

  function prepareGate(raw) {
    var target = writeNext(raw) || "#accueil";
    state.gateNotice = true;
    return target;
  }

  function toast(message, iconName) {
    var region = document.getElementById("toastRegion");
    if (!region || !message) return;
    var node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = "<span class='toast-icon'>" + icon(iconName || "check") + "</span><span>" + esc(message) + "</span>";
    while (region.children.length >= 3) region.removeChild(region.firstChild);
    region.appendChild(node);
    window.setTimeout(function () {
      node.classList.add("is-leaving");
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 320);
    }, 3400);
  }

  /* ------------------------------------------------------------------------
     Configuration Supabase & requêtes Auth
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
    var key = apiKey();
    if (!/^https?:\/\//i.test(baseUrl()) || key === "") return false;
    if (/^sb_secret_/i.test(key)) return false;
    return true;
  }

  function redirectUrl() {
    var loc = window.location;
    if (loc.origin && loc.origin !== "null") return loc.origin + loc.pathname;
    return String(loc.href || "").split("#")[0].split("?")[0];
  }

  function errorDetail(data) {
    if (!data) return "";
    if (typeof data === "string") return cleanText(data, 240);
    return cleanText(data.msg || data.message || data.error_description || data.error || data.details || data.hint || "", 240);
  }

  function fetchJson(path, options) {
    options = options || {};
    var headers = { "apikey": apiKey(), "Accept": "application/json" };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (options.token) headers["Authorization"] = "Bearer " + options.token;
    var init = { method: options.method || "GET", headers: headers, cache: "no-store" };
    if (options.body !== undefined) init.body = JSON.stringify(options.body);

    var controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
    var timer = null;
    if (controller) {
      init.signal = controller.signal;
      timer = window.setTimeout(function () { try { controller.abort(); } catch (e) {} }, REQUEST_TIMEOUT);
    }

    return window.fetch(baseUrl() + "/auth/v1/" + path, init).then(function (response) {
      if (timer) window.clearTimeout(timer);
      return response.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = text; }
        }
        if (!response.ok) {
          var err = new Error(errorDetail(data) || ("Erreur HTTP " + response.status));
          err.status = response.status;
          err.code = (data && typeof data === "object" && (data.error_code || data.code || data.error)) || "";
          err.detail = data;
          throw err;
        }
        return data;
      });
    }, function (error) {
      if (timer) window.clearTimeout(timer);
      var e = new Error(error && error.message ? error.message : "Réseau indisponible");
      e.network = true;
      e.aborted = !!(error && error.name === "AbortError");
      throw e;
    });
  }

  function errorKey(err) {
    var code = String((err && err.code) || "").toLowerCase();
    var raw = String((err && err.message) || "").toLowerCase();
    return { code: code, raw: raw };
  }

  function friendlyError(err, context) {
    if (!err) return "Une erreur inattendue s'est produite.";
    if (err.userMessage) return err.userMessage;
    if (err.network) {
      if (err.aborted || /abort|timeout|délai/i.test(String(err.message || ""))) {
        return "Le service de compte met trop de temps à répondre. Vérifiez votre connexion puis réessayez.";
      }
      return "Impossible de joindre le service de compte. Vérifiez votre connexion Internet puis réessayez.";
    }
    var k = errorKey(err);
    var code = k.code;
    var raw = k.raw;
    if (code === "invalid_credentials" || /invalid login credentials|invalid credentials/.test(raw)) {
      return "E-mail ou mot de passe incorrect.";
    }
    if (code === "email_not_confirmed" || /email not confirmed|email.*not confirmed/.test(raw)) {
      return "Votre adresse e-mail n'est pas encore confirmée. Ouvrez le lien envoyé par e-mail (pensez aux courriers indésirables), puis reconnectez-vous.";
    }
    if (code === "user_already_exists" || code === "email_exists" || /already registered|already been registered|user already exists/.test(raw)) {
      return "Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou utilisez « Mot de passe oublié ? ».";
    }
    if (code === "weak_password" || /weak password|password should be at least|password.*characters/.test(raw)) {
      return "Mot de passe trop faible. Choisissez au moins 8 caractères, si possible avec des lettres, des chiffres et un symbole.";
    }
    if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || err.status === 429 || /rate limit|too many requests/.test(raw)) {
      return "Trop de demandes en peu de temps. Patientez quelques minutes avant de réessayer.";
    }
    if (code === "email_address_invalid" || /invalid email|unable to validate email|email address.*invalid/.test(raw)) {
      return "Cette adresse e-mail n'est pas valide ou n'est pas acceptée.";
    }
    if (code === "signup_disabled" || /signups not allowed|signup.*disabled/.test(raw)) {
      return "Les inscriptions sont momentanément désactivées. Réessayez plus tard.";
    }
    if (code === "email_provider_disabled" || /email logins are disabled/.test(raw)) {
      return "La connexion par e-mail n'est pas activée sur ce service.";
    }
    if (code === "otp_expired" || code === "access_denied" || /expired|invalid.*token|token.*invalid|link is invalid/.test(raw)) {
      return context === "recover"
        ? "Le lien de réinitialisation est invalide ou a expiré. Demandez un nouveau lien."
        : "Ce lien est invalide ou a expiré. Demandez un nouveau lien.";
    }
    if (code === "invalid_api_key" || /invalid api key|no api key/.test(raw)) {
      return "Le service de compte est mal configuré (clé publique Supabase invalide).";
    }
    if (code === "session_not_found" || code === "refresh_token_not_found" || code === "invalid_grant" || /refresh token|session.*not found|jwt expired/.test(raw)) {
      return "Votre session a expiré. Reconnectez-vous.";
    }
    if (err.status >= 500) return "Le service de compte est momentanément indisponible. Réessayez dans quelques instants.";
    if (err.message) return cleanText(err.message, 220);
    return "Une erreur est survenue" + (err.status ? " (HTTP " + err.status + ")" : "") + ". Réessayez.";
  }

  function isUnknownUserError(err) {
    if (!err) return false;
    if (err.status === 404) return true;
    return /user_not_found|user not found/.test(String(err.code || "").toLowerCase() + " " + String(err.message || "").toLowerCase());
  }

  /* ------------------------------------------------------------------------
     Session visiteur
     ------------------------------------------------------------------------ */
  function normalizeUser(raw) {
    raw = raw && typeof raw === "object" ? raw : {};
    var meta = raw.user_metadata && typeof raw.user_metadata === "object" ? raw.user_metadata : {};
    var firstName = meta.first_name != null ? cleanName(meta.first_name) : "";
    var normalizedMeta = {};
    if (firstName) normalizedMeta.first_name = firstName;
    return {
      id: String(raw.id || ""),
      email: String(raw.email || ""),
      created_at: raw.created_at || "",
      user_metadata: normalizedMeta
    };
  }

  function firstNameOf(user) {
    var meta = user && user.user_metadata && typeof user.user_metadata === "object" ? user.user_metadata : {};
    return meta.first_name != null ? cleanText(meta.first_name, MAX_NAME) : "";
  }

  function expiresAtMs(src) {
    var raw = src && src.expires_at;
    var n = Number(raw);
    if (raw != null && raw !== "" && isFinite(n) && n > 0) return n < 1000000000000 ? n * 1000 : n;
    var expIn = Number(src && src.expires_in);
    if (isFinite(expIn) && expIn > 0) return Date.now() + expIn * 1000;
    return Date.now() + 3600 * 1000;
  }

  function sessionFromPayload(data, fallbackUser) {
    if (!data || typeof data !== "object") return null;
    var src = data.session && data.session.access_token ? data.session : data;
    if (!src.access_token) return null;
    var user = normalizeUser(src.user || (data && data.user) || fallbackUser || {});
    return {
      access_token: String(src.access_token),
      refresh_token: String(src.refresh_token || ""),
      token_type: String(src.token_type || "bearer"),
      expires_at: expiresAtMs(src),
      user: user
    };
  }

  function readSession() {
    var raw = safeStorageGet(SESSION_KEY);
    if (!raw) return null;
    try {
      var data = JSON.parse(raw);
      if (!data || !data.access_token || !data.user || !data.user.email) {
        safeStorageRemove(SESSION_KEY);
        return null;
      }
      return {
        access_token: String(data.access_token),
        refresh_token: String(data.refresh_token || ""),
        token_type: String(data.token_type || "bearer"),
        expires_at: expiresAtMs(data),
        user: normalizeUser(data.user)
      };
    } catch (e) {
      safeStorageRemove(SESSION_KEY);
      return null;
    }
  }

  function saveSession(session) {
    if (!session || !session.access_token) return null;
    state.session = session;
    safeStorageSet(SESSION_KEY, JSON.stringify(session));
    syncIndicator();
    notifyAuthChange("session");
    return session;
  }

  function clearLocalSession() {
    state.session = null;
    state.refreshing = null;
    safeStorageRemove(SESSION_KEY);
    syncIndicator();
    notifyAuthChange("cleared");
  }

  /* Vérifie la présence d'une session et renouvelle silencieusement le jeton
     s'il arrive à expiration. En cas de session révoquée ou expirée sans
     jeton de renouvellement valide, la session locale est effacée et
     l'événement « rvs:auth » invite le routeur à réafficher l'inscription. */
  function isAuthenticated() {
    if (!sessionPresent()) return false;
    if (isExpiredSoon(state.session)) {
      ensureSession().catch(function (err) {
        if (err && err.authExpired && sessionPresent()) clearLocalSession();
      });
    }
    return true;
  }

  function makeAuthError(message) {
    var err = new Error(message || "Votre session a expiré. Reconnectez-vous.");
    err.authExpired = true;
    err.userMessage = message || "Votre session a expiré. Reconnectez-vous.";
    return err;
  }

  function isExpiredSoon(session) {
    return !session || !session.expires_at || session.expires_at <= Date.now() + 30000;
  }

  function refreshSession() {
    if (state.refreshing) return state.refreshing;
    var current = state.session;
    if (!current || !current.refresh_token) return Promise.reject(makeAuthError("Votre session a expiré. Reconnectez-vous."));
    state.refreshing = fetchJson("token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: current.refresh_token }
    }).then(function (data) {
      var fresh = sessionFromPayload(data, current.user);
      if (!fresh) throw new Error("Réponse de session inattendue.");
      state.refreshing = null;
      saveSession(fresh);
      return fresh;
    }, function (err) {
      state.refreshing = null;
      throw err;
    });
    return state.refreshing;
  }

  function ensureSession() {
    var current = state.session;
    if (!current) return Promise.reject(makeAuthError("Vous n'êtes pas connecté(e)."));
    if (!isExpiredSoon(current)) return Promise.resolve(current);
    return refreshSession().then(function (fresh) {
      return fresh;
    }, function (err) {
      if (err && err.network) throw err;
      clearLocalSession();
      throw makeAuthError("Votre session a expiré. Reconnectez-vous.");
    });
  }

  function authedRequest(path, options) {
    options = options || {};
    function call(session) {
      return fetchJson(path, { method: options.method || "GET", body: options.body, token: session.access_token });
    }
    return ensureSession().then(function (session) {
      return call(session).catch(function (err) {
        if (err && err.status === 401) {
          return refreshSession().then(function (fresh) { return call(fresh); }, function (refreshErr) {
            if (refreshErr && refreshErr.network) throw refreshErr;
            clearLocalSession();
            throw makeAuthError("Votre session a expiré. Reconnectez-vous.");
          }).catch(function (retryErr) {
            if (retryErr && retryErr.status === 401) {
              clearLocalSession();
              throw makeAuthError("Votre session a expiré. Reconnectez-vous.");
            }
            throw retryErr;
          });
        }
        throw err;
      });
    });
  }

  function loginRequest(email, password) {
    return fetchJson("token?grant_type=password", {
      method: "POST",
      body: { email: email, password: password }
    }).then(function (data) {
      var session = sessionFromPayload(data);
      if (!session || !session.user.email) throw new Error("Réponse d'authentification inattendue.");
      return session;
    });
  }

  function signupRequest(email, password, firstName) {
    var data = {};
    if (firstName) data.first_name = firstName;
    return fetchJson("signup?redirect_to=" + encodeURIComponent(redirectUrl()), {
      method: "POST",
      body: { email: email, password: password, data: data }
    });
  }

  function recoverRequest(email) {
    return fetchJson("recover?redirect_to=" + encodeURIComponent(redirectUrl()), {
      method: "POST",
      body: { email: email }
    });
  }

  function logoutRequest(token) {
    if (!token) return;
    try {
      fetchJson("logout?scope=local", { method: "POST", token: token }).catch(function () {});
    } catch (e) {}
  }

  /* ------------------------------------------------------------------------
     Lecture des paramètres d'authentification dans l'adresse
     ------------------------------------------------------------------------ */
  function parseParams(str) {
    var out = {};
    String(str || "").replace(/^[?#]/, "").split("&").forEach(function (pair) {
      if (!pair) return;
      var idx = pair.indexOf("=");
      var key = idx === -1 ? pair : pair.slice(0, idx);
      var val = idx === -1 ? "" : pair.slice(idx + 1);
      try { key = decodeURIComponent(key.replace(/\+/g, " ")); } catch (e) {}
      try { val = decodeURIComponent(val.replace(/\+/g, " ")); } catch (e2) {}
      if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = val;
    });
    return out;
  }

  function hasParam(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  function captureAuthFromUrl() {
    var loc = window.location;
    if (!loc) return null;
    var hashRaw = String(loc.hash || "");
    var queryRaw = String(loc.search || "");
    var hash = hashRaw && hashRaw.charAt(0) === "#" ? parseParams(hashRaw.slice(1)) : {};
    var query = queryRaw && queryRaw.charAt(0) === "?" ? parseParams(queryRaw.slice(1)) : {};
    var authQueryKeys = ["code", "token_hash", "type", "error", "error_code", "error_description"];
    var hashLooksAuth = hasParam(hash, "access_token") || hasParam(hash, "error") || hasParam(hash, "error_code") ||
      hasParam(hash, "error_description") ||
      (hasParam(hash, "type") && (hasParam(hash, "refresh_token") || hasParam(hash, "expires_in") || hasParam(hash, "token_type")));
    var queryLooksAuth = authQueryKeys.some(function (key) { return hasParam(query, key); });
    if (!hashLooksAuth && !queryLooksAuth) return null;

    var pending = null;
    if (hashLooksAuth) {
      if (hasParam(hash, "error") || hasParam(hash, "error_code") || hasParam(hash, "error_description")) {
        pending = { kind: "error", code: hash.error_code || hash.error || "", description: hash.error_description || "", type: hash.type || "" };
      } else if (hasParam(hash, "access_token")) {
        pending = {
          kind: "tokens",
          access_token: hash.access_token,
          refresh_token: hash.refresh_token || "",
          expires_in: hash.expires_in,
          expires_at: hash.expires_at,
          token_type: hash.token_type || "bearer",
          type: hash.type || ""
        };
      }
    }
    if (!pending && queryLooksAuth) {
      if (hasParam(query, "error") || hasParam(query, "error_code") || hasParam(query, "error_description")) {
        pending = { kind: "error", code: query.error_code || query.error || "", description: query.error_description || "", type: query.type || "" };
      } else if (hasParam(query, "code")) {
        pending = { kind: "code", code: query.code };
      } else if (hasParam(query, "token_hash")) {
        pending = { kind: "token_hash", token_hash: query.token_hash, type: query.type || "email" };
      }
    }
    if (!pending) return null;

    /* Retire immédiatement les paramètres sensibles de l'adresse et oriente
       vers la page « Mon compte » avant l'initialisation du routeur. */
    var cleanSearch = "";
    var remaining = [];
    Object.keys(query).forEach(function (key) {
      if (authQueryKeys.indexOf(key) !== -1) return;
      remaining.push(encodeURIComponent(key) + "=" + encodeURIComponent(query[key]));
    });
    if (remaining.length) cleanSearch = "?" + remaining.join("&");
    try {
      window.history.replaceState(null, "", loc.pathname + cleanSearch + "#" + ROUTE);
    } catch (e) {}
    return pending;
  }

  function incomingErrorMessage() {
    return "Ce lien est invalide, a expiré ou a déjà été utilisé. Demandez un nouveau lien pour continuer.";
  }

  /* ------------------------------------------------------------------------
     Indicateur de compte dans l'en-tête et le menu mobile
     ------------------------------------------------------------------------ */
  function syncIndicator() {
    var connected = !!(state.session && state.session.access_token);
    var btn = document.getElementById("accountNavBtn");
    if (btn) {
      btn.classList.toggle("is-connected", connected);
      btn.setAttribute("aria-label", connected ? "Mon compte (connecté)" : "Mon compte — se connecter ou créer un compte");
      btn.setAttribute("title", connected ? "Mon compte (connecté)" : "Mon compte — se connecter ou créer un compte");
    }
    var dot = document.getElementById("accountNavDot");
    if (dot) dot.hidden = !connected;
    var mobileState = document.getElementById("accountMobileState");
    if (mobileState) mobileState.hidden = !connected;
    var label = document.getElementById("accountMobileLabel");
    if (label) label.textContent = connected ? "Mon compte" : "Se connecter / S'inscrire";
  }

  function currentSubroute() {
    var raw = String(window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
    var parts = raw.split("/");
    if (parts[0] !== ROUTE) return null;
    try { return decodeURIComponent(parts[1] || "").toLowerCase(); } catch (e) { return String(parts[1] || "").toLowerCase(); }
  }

  function replaceHash(hash) {
    try { window.history.replaceState(null, "", hash); } catch (e) { try { window.location.hash = hash; } catch (e2) {} }
  }

  function isAccountHash() {
    return /^#\/?compte(?:[\/?]|$)/.test(window.location.hash || "");
  }

  function prefersTitleForView(view) {
    if (view === "profile" || view === "loading") return "Mon compte — " + SITE_NAME;
    var titles = {
      login: "Connexion",
      signup: "Créer un compte",
      forgot: "Mot de passe oublié",
      reset: "Nouveau mot de passe",
      "reset-expired": "Réinitialisation du mot de passe",
      "link-error": "Lien invalide",
      offline: "Comptes indisponibles"
    };
    var prefix = titles[view] || "Mon compte";
    return prefix + " — Mon compte — " + SITE_NAME;
  }

  /* ------------------------------------------------------------------------
     Fragments d'interface
     ------------------------------------------------------------------------ */
  function alertHTML(kind, message, id) {
    if (!message) return "";
    var isError = kind === "error";
    var isInfo = kind === "info";
    return "<div class='account-alert " + (isError ? "account-alert--error" : (isInfo ? "account-alert--info" : "account-alert--ok")) + "'" +
      (id ? " id='" + esc(id) + "'" : "") + " role='" + (isError ? "alert" : "status") + "'>" +
      icon(isError ? "info" : (isInfo ? "lock" : "check-circle")) + "<span>" + esc(message) + "</span></div>";
  }

  function fieldErrorHTML(name) {
    var msg = state.fieldErrors && state.fieldErrors[name];
    return msg ? "<p class='account-field-error' id='accountErr-" + esc(name) + "'>" + esc(msg) + "</p>" : "";
  }

  function fieldAria(name) {
    var has = !!(state.fieldErrors && state.fieldErrors[name]);
    return has ? " aria-invalid='true' aria-describedby='accountErr-" + esc(name) + "'" : "";
  }

  function inputClass(name, extra) {
    var has = !!(state.fieldErrors && state.fieldErrors[name]);
    return "account-input" + (extra ? " " + extra : "") + (has ? " is-invalid" : "");
  }

  function valueOf(name) {
    return state.values && state.values[name] != null ? state.values[name] : "";
  }

  function valueOrDefault(name, fallback) {
    var val = valueOf(name);
    return val !== "" ? val : (fallback || "");
  }

  function headHTML(iconName, title, lead) {
    return "<div class='account-head'>" +
      "<span class='account-icon'>" + icon(iconName) + "</span>" +
      "<h2>" + title + "</h2>" +
      "<p class='account-lead'>" + lead + "</p>" +
    "</div>";
  }

  function emailFieldHTML(opts) {
    var id = opts.id, name = opts.name, label = opts.label || "Adresse e-mail";
    var value = opts.value != null ? opts.value : "";
    var autocomplete = opts.autocomplete || "email";
    var placeholder = opts.placeholder || "vous@exemple.com";
    var errorName = opts.errorName || name;
    return "<div class='account-field'>" +
      "<label for='" + id + "'>" + label + "</label>" +
      "<div class='account-input-wrap'>" +
        "<span class='account-input-icon'>" + icon("mail") + "</span>" +
        "<input class='" + inputClass(errorName, "account-input--icon") + "' id='" + id + "' name='" + name + "' type='email' inputmode='email' autocomplete='" + autocomplete + "' autocapitalize='off' spellcheck='false' maxlength='254' required placeholder='" + esc(placeholder) + "' value='" + esc(value) + "'" + fieldAria(errorName) + ">" +
      "</div>" +
      fieldErrorHTML(errorName) +
    "</div>";
  }

  function passwordFieldHTML(opts) {
    var id = opts.id, name = opts.name, label = opts.label, autocomplete = opts.autocomplete || "current-password";
    var placeholder = opts.placeholder || "";
    var errorName = opts.errorName || name;
    var describedBy = fieldErrorHTML(errorName);
    return "<div class='account-field'>" +
      "<label for='" + id + "'>" + label + "</label>" +
      "<div class='account-input-wrap'>" +
        "<span class='account-input-icon'>" + icon("lock") + "</span>" +
        "<input class='" + inputClass(errorName, "account-input--icon account-input--toggle") + "' id='" + id + "' name='" + name + "' type='password' autocomplete='" + autocomplete + "' minlength='" + MIN_PASSWORD + "' maxlength='" + MAX_PASSWORD + "' required placeholder='" + esc(placeholder) + "'" + fieldAria(errorName) + ">" +
        "<button class='account-eye' type='button' data-account-action='toggle-password' data-target='" + id + "' aria-label='Afficher le mot de passe' aria-pressed='false' title='Afficher le mot de passe'>" + icon("eye") + "</button>" +
      "</div>" +
      (opts.hint ? "<p class='account-hint'>" + opts.hint + "</p>" : "") +
      describedBy +
    "</div>";
  }

  function setButtonBusy(btn, label) {
    if (!btn) return;
    if (label) {
      if (btn._rvsOriginalHtml == null) btn._rvsOriginalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = "<span class='account-spinner account-spinner--sm' aria-hidden='true'></span> " + esc(label);
    } else {
      if (btn._rvsOriginalHtml != null) { btn.innerHTML = btn._rvsOriginalHtml; btn._rvsOriginalHtml = null; }
      btn.disabled = false;
    }
  }

  function setFormBusy(form, label) {
    if (!form) return;
    var btn = form.querySelector("button[type='submit']");
    setButtonBusy(btn, label);
    if (label) form.setAttribute("aria-busy", "true");
    else form.removeAttribute("aria-busy");
  }

  function spinnerText(label) {
    return "<span class='account-spinner account-spinner--sm' aria-hidden='true'></span> " + esc(label);
  }

  /* ------------------------------------------------------------------------
     Vues : chargement, indisponibilité, connexion, inscription, mot de passe
     ------------------------------------------------------------------------ */
  function viewLoading() {
    return "<div class='account-card account-card--narrow account-center'>" +
      "<span class='account-spinner' aria-hidden='true'></span>" +
      "<p class='account-lead'>" + esc(state.loadingMessage || "Chargement de votre espace…") + "</p>" +
    "</div>";
  }

  function viewOffline() {
    return "<div class='account-card account-card--narrow'>" +
      headHTML("info", "Comptes indisponibles pour le moment",
        "Le service de compte s'appuie sur Supabase Auth. La connexion et la création de compte sont momentanément inaccessibles : l'accès à la bibliothèque est donc suspendu le temps de rétablir le service.") +
      "<p class='account-lead'>Si vous êtes administrateur, l'espace <a href='#admin'>Administration</a> reste accessible. Sinon, vérifiez votre connexion Internet puis réessayez dans quelques instants.</p>" +
      "<div class='account-actions'>" +
        "<button class='btn btn-primary' type='button' data-account-action='reload'>" + icon("arrow-up") + " Recharger la page</button>" +
        "<a class='btn btn-outline' href='#acces' data-route='acces'>" + icon("info") + " Accès &amp; mentions</a>" +
      "</div>" +
      "<p class='account-note'>" + icon("info") + "<span>Si vous gérez le site, vérifiez la configuration Supabase dans <code>data/supabase.js</code> et la connexion au projet.</span></p>" +
    "</div>";
  }

  function viewLogin() {
    return "<div class='account-card account-card--narrow'>" +
      headHTML("user", "Connexion à votre compte",
        "Connectez-vous pour accéder à la bibliothèque et retrouver votre espace personnel.") +
      alertHTML(state.noticeKind, state.notice, "accountLoginError") +
      (state.resendEmail ? "<div class='account-resend'>" +
        "<p>Vous n'avez pas reçu l'e-mail de confirmation ?</p>" +
        "<button class='btn btn-outline btn-block' type='button' data-account-action='resend-confirm' data-email='" + esc(state.resendEmail) + "'>" + icon("mail") + " Renvoyer l'e-mail de confirmation</button>" +
      "</div>" : "") +
      "<form id='accountLoginForm' class='account-form' data-account-form='login' novalidate>" +
        emailFieldHTML({ id: "accountEmail", name: "email", label: "Adresse e-mail", value: valueOrDefault("email", state.loginEmail), autocomplete: "username" }) +
        passwordFieldHTML({ id: "accountLoginPassword", name: "password", label: "Mot de passe", autocomplete: "current-password", placeholder: "Votre mot de passe" }) +
        "<div class='account-form-row'>" +
          "<a class='account-link' href='#compte/mot-de-passe-oublie'>Mot de passe oublié ?</a>" +
        "</div>" +
        "<button class='btn btn-primary btn-lg btn-block' type='submit'>" + icon("user") + " Se connecter</button>" +
      "</form>" +
      "<p class='account-switch'>Pas encore de compte ? <a href='#compte/inscription'>Créer un compte gratuitement</a></p>" +
      "<p class='account-note'>" + icon("info") + "<span>L'accès à la bibliothèque nécessite un compte gratuit. Consultez les <a href='#acces'>accès et mentions</a> pour en savoir plus.</span></p>" +
    "</div>";
  }

  function viewSignupSent() {
    return "<div class='account-card account-card--narrow'>" +
      headHTML("mail", "Vérifiez votre boîte mail", "Votre compte est presque prêt.") +
      alertHTML(state.noticeKind, state.notice, "accountSignupNotice") +
      "<div class='account-success'>" +
        "<span class='account-success-icon'>" + icon("mail") + "</span>" +
        "<div><strong>Un e-mail de confirmation a été envoyé à " + esc(state.signupSent) + ".</strong>" +
        "<p>Ouvrez ce message et cliquez sur le lien de confirmation pour activer votre compte : vous serez connecté(e) automatiquement et accéderez à la bibliothèque. Pensez à vérifier vos courriers indésirables.</p></div>" +
      "</div>" +
      "<p class='account-lead'>Si cette adresse possède déjà un compte, utilisez plutôt la connexion ou la réinitialisation du mot de passe ci-dessous.</p>" +
      "<div class='account-actions account-actions--stack'>" +
        "<button class='btn btn-primary btn-lg btn-block' type='button' data-account-action='resend-confirm' data-email='" + esc(state.signupSent) + "'>" + icon("mail") + " Renvoyer l'e-mail de confirmation</button>" +
        "<a class='btn btn-outline btn-block' href='#compte/connexion'>J'ai confirmé mon e-mail — me connecter</a>" +
        "<a class='btn btn-outline btn-block' href='#compte/mot-de-passe-oublie'>Mot de passe oublié ?</a>" +
      "</div>" +
      "<p class='account-switch'><button class='account-link account-link--button' type='button' data-account-action='signup-again'>Créer un autre compte</button></p>" +
      "<p class='account-note'>" + icon("info") + "<span>L'e-mail peut mettre quelques minutes à arriver. Le lien de confirmation est valable un temps limité ; passé ce délai, reconnectez-vous pour en recevoir un nouveau.</span></p>" +
    "</div>";
  }

  function viewSignup() {
    if (state.signupSent) return viewSignupSent();
    return "<div class='account-card account-card--narrow'>" +
      headHTML("user", "Créer un compte visiteur",
        "Créez votre compte gratuit pour accéder à la bibliothèque. Une confirmation de votre adresse e-mail est nécessaire avant la première connexion.") +
      (state.gateNotice ? alertHTML("info", "Créez votre compte pour accéder à la bibliothèque.", "accountGateNotice") : "") +
      alertHTML(state.noticeKind, state.notice, "accountSignupError") +
      "<form id='accountSignupForm' class='account-form' data-account-form='signup' novalidate>" +
        "<div class='account-field'>" +
          "<label for='accountFirstName'>Prénom <span class='account-optional'>(facultatif)</span></label>" +
          "<div class='account-input-wrap'>" +
            "<span class='account-input-icon'>" + icon("user") + "</span>" +
            "<input class='" + inputClass("firstName", "account-input--icon") + "' id='accountFirstName' name='firstName' type='text' autocomplete='given-name' maxlength='" + MAX_NAME + "' placeholder='Votre prénom' value='" + esc(valueOf("firstName")) + "'" + fieldAria("firstName") + ">" +
          "</div>" +
          fieldErrorHTML("firstName") +
        "</div>" +
        emailFieldHTML({ id: "accountSignupEmail", name: "email", label: "Adresse e-mail", value: valueOf("email"), autocomplete: "email", placeholder: "vous@exemple.com" }) +
        passwordFieldHTML({ id: "accountSignupPassword", name: "password", label: "Mot de passe", autocomplete: "new-password", placeholder: "Au moins 8 caractères", hint: "Au moins 8 caractères. Un mélange de lettres, de chiffres et de symboles est recommandé." }) +
        passwordFieldHTML({ id: "accountSignupConfirm", name: "confirm", label: "Confirmer le mot de passe", autocomplete: "new-password", placeholder: "Saisissez à nouveau le mot de passe", errorName: "confirm" }) +
        "<button class='btn btn-primary btn-lg btn-block' type='submit'>" + icon("user") + " Créer mon compte</button>" +
      "</form>" +
      "<p class='account-switch'>Vous avez déjà un compte ? <a href='#compte/connexion'>Se connecter</a></p>" +
      "<p class='account-note'>" + icon("info") + "<span>Votre adresse e-mail sert uniquement à vous connecter et à récupérer votre mot de passe. Vos favoris et votre historique restent stockés dans ce navigateur. <a href='#acces'>Accès &amp; mentions</a></span></p>" +
    "</div>";
  }

  function forgotFormHTML() {
    return "<form id='accountForgotForm' class='account-form' data-account-form='forgot' novalidate>" +
      emailFieldHTML({ id: "accountForgotEmail", name: "email", label: "Adresse e-mail du compte", value: valueOf("email"), autocomplete: "email", placeholder: "vous@exemple.com" }) +
      "<button class='btn btn-primary btn-lg btn-block' type='submit'>" + icon("mail") + " Envoyer le lien de réinitialisation</button>" +
    "</form>" +
    "<p class='account-switch'>Vous vous souvenez de votre mot de passe ? <a href='#compte/connexion'>Se connecter</a></p>" +
    "<p class='account-switch account-switch--sub'>Pas encore de compte ? <a href='#compte/inscription'>Créer un compte</a></p>";
  }

  function viewForgot() {
    if (state.forgotSent) {
      return "<div class='account-card account-card--narrow'>" +
        headHTML("mail", "Vérifiez votre boîte mail",
          "Si un compte est associé à cette adresse, un e-mail de réinitialisation vient d'être envoyé.") +
        alertHTML(state.noticeKind, state.notice, "accountForgotNotice") +
        "<div class='account-success'>" +
          "<span class='account-success-icon'>" + icon("mail") + "</span>" +
          "<div><strong>E-mail envoyé à " + esc(state.forgotSent) + "</strong>" +
          "<p>Ouvrez le lien contenu dans le message pour choisir un nouveau mot de passe. Il est valable un temps limité. Pensez à vérifier vos courriers indésirables.</p></div>" +
        "</div>" +
        "<div class='account-actions account-actions--stack'>" +
          "<button class='btn btn-primary btn-block' type='button' data-account-action='forgot-resend'>" + icon("mail") + " Renvoyer l'e-mail</button>" +
          "<a class='btn btn-outline btn-block' href='#compte/connexion'>" + icon("arrow-left") + " Retour à la connexion</a>" +
          "<button class='btn btn-outline btn-block' type='button' data-account-action='forgot-again'>Utiliser une autre adresse</button>" +
        "</div>" +
      "</div>";
    }
    return "<div class='account-card account-card--narrow'>" +
      headHTML("lock", "Mot de passe oublié ?",
        "Saisissez l'adresse e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe. Cela fonctionne aussi pour le compte administrateur.") +
      alertHTML(state.noticeKind, state.notice, "accountForgotError") +
      forgotFormHTML() +
      "<p class='account-note'>" + icon("info") + "<span>Pour protéger votre compte, le site indique toujours que l'e-mail a été envoyé, que l'adresse soit inscrite ou non. Le lien reçu est à usage unique.</span></p>" +
    "</div>";
  }

  function viewReset() {
    var email = state.session && state.session.user ? state.session.user.email : "";
    return "<div class='account-card account-card--narrow'>" +
      headHTML("lock", "Choisir un nouveau mot de passe",
        "Vous êtes bien arrivé(e) par le lien sécurisé de réinitialisation. Définissez maintenant un nouveau mot de passe pour votre compte.") +
      (email ? "<p class='account-readonly'>" + icon("mail") + "<span>" + esc(email) + "</span></p>" : "") +
      alertHTML(state.noticeKind, state.notice, "accountResetError") +
      "<form id='accountResetForm' class='account-form' data-account-form='reset' novalidate>" +
        passwordFieldHTML({ id: "accountResetPassword", name: "password", label: "Nouveau mot de passe", autocomplete: "new-password", placeholder: "Au moins 8 caractères", hint: "Au moins 8 caractères. Un mélange de lettres, de chiffres et de symboles est recommandé." }) +
        passwordFieldHTML({ id: "accountResetConfirm", name: "confirm", label: "Confirmer le nouveau mot de passe", autocomplete: "new-password", placeholder: "Saisissez à nouveau le mot de passe", errorName: "confirm" }) +
        "<button class='btn btn-primary btn-lg btn-block' type='submit'>" + icon("lock") + " Enregistrer le nouveau mot de passe</button>" +
      "</form>" +
      "<p class='account-switch'><a href='#compte/connexion'>Annuler et revenir à la connexion</a></p>" +
      "<p class='account-note'>" + icon("info") + "<span>Une fois le mot de passe enregistré, vous serez directement connecté(e) et pourrez accéder à la bibliothèque.</span></p>" +
    "</div>";
  }

  function viewResetExpired() {
    return "<div class='account-card account-card--narrow'>" +
      headHTML("info", "Lien de réinitialisation expiré",
        "Ce lien de réinitialisation est invalide, a expiré ou a déjà été utilisé. Par sécurité, chaque lien ne fonctionne qu'une seule fois et pour une durée limitée.") +
      "<div class='account-actions account-actions--stack'>" +
        "<a class='btn btn-primary btn-lg btn-block' href='#compte/mot-de-passe-oublie'>" + icon("mail") + " Demander un nouveau lien</a>" +
        "<a class='btn btn-outline btn-block' href='#compte/connexion'>" + icon("arrow-left") + " Retour à la connexion</a>" +
      "</div>" +
      "<p class='account-note'>" + icon("info") + "<span>Si vous êtes déjà connecté(e), vous pouvez aussi changer votre mot de passe depuis « Mon compte ».</span></p>" +
    "</div>";
  }

  function viewLinkError(message) {
    return "<div class='account-card account-card--narrow'>" +
      headHTML("info", "Lien invalide ou expiré",
        message || incomingErrorMessage()) +
      "<div class='account-actions account-actions--stack'>" +
        "<a class='btn btn-primary btn-lg btn-block' href='#compte/mot-de-passe-oublie'>" + icon("mail") + " Demander un nouveau lien</a>" +
        "<a class='btn btn-outline btn-block' href='#compte/connexion'>" + icon("arrow-left") + " Aller à la connexion</a>" +
      "</div>" +
      "<p class='account-note'>" + icon("info") + "<span>L'accès à la bibliothèque nécessite un compte actif. Demandez un nouveau lien ou connectez-vous avec votre mot de passe.</span></p>" +
    "</div>";
  }

  /* ------------------------------------------------------------------------
     Profil connecté
     ------------------------------------------------------------------------ */
  function readStoredList(key) {
    var raw = safeStorageGet(key);
    if (!raw) return [];
    try {
      var data = JSON.parse(raw);
      return Array.isArray(data) ? data : [];
    } catch (e) { return []; }
  }

  function plural(count, singular, pluralForm) {
    return count > 1 ? pluralForm : singular;
  }

  function formatDate(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return "";
    try {
      return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return date.toLocaleDateString();
    }
  }

  function viewProfile() {
    var user = state.session && state.session.user ? state.session.user : {};
    var email = user.email || "";
    var firstName = firstNameOf(user);
    var favoriteCount = readStoredList("lumen:favorites").length;
    var historyCount = readStoredList("lumen:history").length;
    var since = formatDate(user.created_at);
    var nameValue = state.values && state.values.firstName != null ? state.values.firstName : firstName;
    var passwordOpen = !!(state.fieldErrors && (state.fieldErrors.newPassword || state.fieldErrors.newConfirm));
    var greeting = firstName ? "Bonjour, " + esc(firstName) + "." : "Bonjour et bienvenue.";

    return "<div class='account-card account-card--profile'>" +
      "<div class='account-profile-top'>" +
        "<span class='account-avatar' aria-hidden='true'>" + icon("user") + "</span>" +
        "<div class='account-profile-id'>" +
          "<p class='account-eyebrow'>Votre espace personnel</p>" +
          "<h2>" + greeting + "</h2>" +
          "<p class='account-profile-email'>" + icon("mail") + "<span>" + esc(email) + "</span></p>" +
        "</div>" +
        "<span class='account-badge'>" + icon("check-circle") + " Compte visiteur</span>" +
      "</div>" +
      alertHTML(state.noticeKind, state.notice, "accountProfileNotice") +
      "<div class='account-stats'>" +
        "<div class='account-stat'>" +
          "<span class='account-stat-icon'>" + icon("heart") + "</span>" +
          "<div><strong>" + favoriteCount + "</strong><span>" + plural(favoriteCount, "favori enregistré", "favoris enregistrés") + "</span></div>" +
        "</div>" +
        "<div class='account-stat'>" +
          "<span class='account-stat-icon'>" + icon("clock") + "</span>" +
          "<div><strong>" + historyCount + "</strong><span>" + plural(historyCount, "lecture récente", "lectures récentes") + "</span></div>" +
        "</div>" +
        (since ? "<div class='account-stat'><span class='account-stat-icon'>" + icon("sparkles") + "</span><div><strong class='account-stat-date'>" + esc(since) + "</strong><span>Membre depuis</span></div></div>" : "") +
      "</div>" +
      "<p class='account-note'>" + icon("info") + "<span>Vos favoris et votre historique restent enregistrés dans ce navigateur, sur cet appareil. Retrouvez-les dans <a href='#mes-lectures'>Mes lectures</a>.</span></p>" +

      "<section class='account-section' aria-labelledby='accountInfoTitle'>" +
        "<h3 id='accountInfoTitle'>Vos informations</h3>" +
        "<form id='accountProfileForm' class='account-form' data-account-form='profile' novalidate>" +
          "<div class='account-field'>" +
            "<label for='accountProfileFirstName'>Prénom <span class='account-optional'>(facultatif)</span></label>" +
            "<div class='account-input-wrap'>" +
              "<span class='account-input-icon'>" + icon("user") + "</span>" +
              "<input class='" + inputClass("profileFirstName", "account-input--icon") + "' id='accountProfileFirstName' name='firstName' type='text' autocomplete='given-name' maxlength='" + MAX_NAME + "' placeholder='Votre prénom' value='" + esc(nameValue) + "'" + fieldAria("profileFirstName") + ">" +
            "</div>" +
            (state.fieldErrors && state.fieldErrors.profileFirstName ? "<p class='account-field-error' id='accountErr-profileFirstName'>" + esc(state.fieldErrors.profileFirstName) + "</p>" : "") +
          "</div>" +
          "<div class='account-field'>" +
            "<span class='account-label'>Adresse e-mail</span>" +
            "<div class='account-readonly'>" + icon("mail") + "<span>" + esc(email) + "</span>" + icon("lock", "account-readonly-lock") + "</div>" +
            "<p class='account-hint'>L'adresse e-mail sert d'identifiant de connexion et ne peut pas être modifiée ici.</p>" +
          "</div>" +
          "<div class='account-form-actions'>" +
            "<button class='btn btn-primary' type='submit'>" + icon("check") + " Enregistrer le prénom</button>" +
          "</div>" +
        "</form>" +
      "</section>" +

      "<section class='account-section' aria-labelledby='accountSecurityTitle'>" +
        "<h3 id='accountSecurityTitle'>Sécurité</h3>" +
        "<details class='account-details' id='accountPasswordDetails' data-account-password-details" + (passwordOpen ? " open" : "") + ">" +
          "<summary>Changer mon mot de passe</summary>" +
          "<form id='accountPasswordForm' class='account-form' data-account-form='password' novalidate>" +
            passwordFieldHTML({ id: "accountNewPassword", name: "newPassword", label: "Nouveau mot de passe", autocomplete: "new-password", placeholder: "Au moins 8 caractères", hint: "Au moins 8 caractères. Choisissez un mot de passe différent de l'actuel." }) +
            passwordFieldHTML({ id: "accountNewConfirm", name: "newConfirm", label: "Confirmer le nouveau mot de passe", autocomplete: "new-password", placeholder: "Saisissez à nouveau le mot de passe", errorName: "newConfirm" }) +
            "<div class='account-form-actions'>" +
              "<button class='btn btn-primary' type='submit'>" + icon("lock") + " Mettre à jour le mot de passe</button>" +
            "</div>" +
          "</form>" +
        "</details>" +
      "</section>" +

      "<div class='account-profile-actions'>" +
        "<a class='btn btn-outline' href='#catalogue' data-route='catalogue' data-reset='true'>" + icon("book-open") + " Explorer le catalogue</a>" +
        "<a class='btn btn-outline' href='#mes-lectures' data-route='mes-lectures'>" + icon("bookmark") + " Mes lectures</a>" +
        "<button class='btn btn-outline account-logout' type='button' data-account-action='logout'>" + icon("arrow-left") + " Se déconnecter</button>" +
      "</div>" +
      "<p class='account-note account-note--foot'>" + icon("info") + "<span>La déconnexion ne supprime ni vos favoris ni votre historique : ils restent stockés dans ce navigateur.</span></p>" +
    "</div>";
  }

  /* ------------------------------------------------------------------------
     Navigation interne, titre, rendu
     ------------------------------------------------------------------------ */
  function resetTransient() {
    state.notice = "";
    state.noticeKind = "ok";
    state.fieldErrors = {};
    state.focus = "";
  }

  function replaceAccountHash(sub) {
    state.lastSub = sub || "";
    replaceHash("#compte" + (sub ? "/" + sub : ""));
  }

  function renderAccount() {
    if (!root) return;
    var html = "";
    switch (state.view) {
      case "loading": html = viewLoading(); break;
      case "offline": html = viewOffline(); break;
      case "signup": html = viewSignup(); break;
      case "forgot": html = viewForgot(); break;
      case "reset": html = viewReset(); break;
      case "reset-expired": html = viewResetExpired(); break;
      case "link-error": html = viewLinkError(state.errorMessage); break;
      case "profile": html = viewProfile(); break;
      case "login":
      default:
        state.view = "login";
        html = viewLogin();
        break;
    }
    root.innerHTML = html;
    root.setAttribute("data-account-view", state.view);
    document.title = prefersTitleForView(state.view);
    if (state.focus) {
      var target = document.getElementById(state.focus);
      state.focus = "";
      if (target && typeof target.focus === "function") {
        try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) {} }
      }
    }
  }

  function refreshUser() {
    if (!state.session || state.userSyncing) return;
    state.userSyncing = true;
    authedRequest("user", { method: "GET" }).then(function (data) {
      state.userSyncing = false;
      var user = normalizeUser(data && data.user ? data.user : data);
      if (!user.email || !state.session) return;
      state.session = Object.assign({}, state.session, { user: user });
      safeStorageSet(SESSION_KEY, JSON.stringify(state.session));
      syncIndicator();
      var dirty = state.values && Object.keys(state.values).length > 0;
      if (state.active && state.view === "profile" && !dirty) renderAccount();
    }, function (err) {
      state.userSyncing = false;
      if (err && err.authExpired) {
        state.session = null;
        syncIndicator();
        notifyAuthChange("expired");
        if (state.active) {
          replaceAccountHash("connexion");
          resetTransient();
          state.view = "login";
          state.noticeKind = "error";
          state.notice = err.userMessage || "Votre session a expiré. Reconnectez-vous.";
          renderAccount();
        }
      }
    });
  }

  /* Navigue vers la page protégée demandée avant la redirection vers
     l'inscription. La page d'accueil de l'application (RVSApp) prend le relais
     en navigation interne ; sinon on recharge l'adresse mémorisée. */
  function goToSavedTarget() {
    var target = consumeNext();
    if (!target) return false;
    state.gateNotice = false;
    if (window.RVSApp && typeof window.RVSApp.openAfterAuth === "function") {
      try {
        if (window.RVSApp.openAfterAuth(target)) return true;
      } catch (e) {}
    }
    try {
      window.location.assign(redirectUrl() + target);
      return true;
    } catch (e2) {
      return false;
    }
  }

  /* Affiche uniquement la page « Mon compte » (utilisée quand le routeur
     principal est court-circuité par la garde d'accès). */
  function showAccountPage() {
    var page = document.getElementById("page-compte");
    if (!page) return;
    $$(".page").forEach(function (el) { el.hidden = el !== page; });
    page.hidden = false;
  }

  /* Appelée par le routeur lorsqu'une page protégée est demandée sans session
     active : mémorise la destination, affiche l'inscription avec le message
     de verrouillage et nettoie l'adresse (sans entrée d'historique). */
  function requireAccess(raw) {
    var target = writeNext(raw) || "#accueil";
    state.gateNotice = true;
    var loc = window.location;
    try {
      window.history.replaceState(null, "", loc.pathname + "#" + ROUTE + "/inscription");
    } catch (e) {
      try { loc.replace("#" + ROUTE + "/inscription"); } catch (e2) {}
    }
    state.active = true;
    showAccountPage();
    enterAccount();
    scrollTop();
    return target;
  }

  /* Affiche le profil ou revient à la page demandée après une connexion,
     une inscription confirmée ou la validation d'un lien e-mail. */
  function finishAuthUi(message, iconName) {
    state.values = {};
    state.fieldErrors = {};
    resetTransient();
    state.gateNotice = false;
    if (message) toast(message, iconName || "check-circle");
    if (goToSavedTarget()) return;
    if (!state.active) { syncIndicator(); return; }
    replaceAccountHash("");
    state.view = "profile";
    renderAccount();
    scrollTop();
  }

  function initialTargetFromLocation() {
    var rawHash = String(window.location.hash || "");
    var search = String(window.location.search || "");
    if (PUBLIC_HASH_RE.test(rawHash)) return null;
    var targetHash;
    if (/[?&]livre=/.test(search)) targetHash = "#catalogue";
    else if (PROTECTED_HASH_RE.test(rawHash)) targetHash = rawHash;
    else targetHash = "#accueil";
    return search + targetHash;
  }

  /* Avant le démarrage du routeur : un visiteur sans session qui demande une
     page protégée est envoyé vers l'inscription, la destination étant gardée.
     Les paramètres de recherche (ex. ?livre=…) sont retirés de l'adresse
     affichée puisqu'ils sont déjà enregistrés dans la destination. */
  function preGateInitialRoute() {
    if (pendingAuth || sessionPresent()) return false;
    var target = initialTargetFromLocation();
    if (!target) return false;
    var loc = window.location;
    prepareGate(target);
    try {
      window.history.replaceState(null, "", loc.pathname + "#" + ROUTE + "/inscription");
    } catch (e) {
      try { loc.replace("#" + ROUTE + "/inscription"); } catch (e2) {}
    }
    return true;
  }

  /* Affiche immédiatement la page de compte pendant que le routeur et les
     données se chargent (évite d'exposer l'accueil ou un écran vide). */
  function ensureAccountVisibleEarly() {
    if (document.documentElement.getAttribute("data-rvs-ready") === "1") return;
    if (!document.getElementById("page-compte")) return;
    showAccountPage();
    document.title = prefersTitleForView(state.view);
  }

  function enterAccount() {
    if (!root) return;
    state.active = true;

    if (!configured()) {
      resetTransient();
      state.view = "offline";
      renderAccount();
      return;
    }
    if (pendingAuth) {
      handlePendingAuth();
      return;
    }

    var sub = currentSubroute();
    if (sub == null) sub = "";
    var known = ["", "connexion", "inscription", "mot-de-passe-oublie", "nouveau-mot-de-passe"];
    if (known.indexOf(sub) === -1) {
      sub = "";
      replaceAccountHash("");
      state.lastSub = "";
    }
    if (state.lastSub !== sub) {
      if (state.lastSub === "inscription") state.signupSent = "";
      if (state.lastSub === "mot-de-passe-oublie") state.forgotSent = "";
      state.lastSub = sub;
      resetTransient();
      state.values = {};
      state.resendEmail = "";
      if (sub !== "inscription") state.gateNotice = false;
    }

    var hasSession = !!(state.session && state.session.access_token);

    if (sub === "nouveau-mot-de-passe") {
      if (!hasSession) {
        state.view = "reset-expired";
        renderAccount();
        return;
      }
      state.view = "reset";
      renderAccount();
      if (isExpiredSoon(state.session)) {
        ensureSession().then(function () {}, function (err) {
          if (err && err.authExpired && state.active && state.view === "reset") {
            syncIndicator();
            state.view = "reset-expired";
            renderAccount();
          }
        });
      }
      return;
    }

    if (sub === "inscription") {
      if (hasSession) {
        state.gateNotice = false;
        if (goToSavedTarget()) return;
        replaceAccountHash("");
        resetTransient();
        state.view = "profile";
        renderAccount();
        return;
      }
      state.view = "signup";
      renderAccount();
      return;
    }

    if (sub === "mot-de-passe-oublie") {
      state.view = "forgot";
      renderAccount();
      return;
    }

    if (hasSession) {
      if (readNext() && goToSavedTarget()) return;
      if (sub === "connexion") {
        replaceAccountHash("");
      }
      state.view = "profile";
      renderAccount();
      refreshUser();
      return;
    }

    state.view = "login";
    if (state.values.email == null && state.loginEmail) state.values.email = state.loginEmail;
    renderAccount();
  }

  /* ------------------------------------------------------------------------
     Liens reçus par e-mail (confirmation, réinitialisation)
     ------------------------------------------------------------------------ */
  function finishAfterLink(type) {
    var isSignup = type === "signup" || type === "email";
    finishAuthUi(isSignup ? "Votre adresse e-mail est confirmée. Vous êtes connecté(e)." : "Connexion confirmée. Vous êtes connecté(e).", "check-circle");
  }

  function finishRecovery() {
    state.recovery = true;
    resetTransient();
    replaceAccountHash("nouveau-mot-de-passe");
    state.view = "reset";
    renderAccount();
  }

  function pendingFailed(err, context) {
    clearLocalSession();
    syncIndicator();
    resetTransient();
    replaceAccountHash("");
    if (context === "recover") {
      state.view = "reset-expired";
    } else {
      state.view = "link-error";
      state.errorMessage = friendlyError(err, context);
    }
    renderAccount();
  }

  function adoptTokenSession(pending) {
    var type = String(pending.type || "").toLowerCase();
    if (pending.expires_at || pending.expires_in) {
      if (expiresAtMs(pending) <= Date.now()) {
        if (type === "recovery") {
          replaceAccountHash("");
          state.view = "reset-expired";
        } else {
          replaceAccountHash("");
          state.view = "link-error";
          state.errorMessage = "Ce lien de confirmation a expiré. Connectez-vous pour recevoir un nouveau lien.";
        }
        resetTransient();
        renderAccount();
        return;
      }
    }
    fetchJson("user", { token: pending.access_token }).then(function (data) {
      var user = normalizeUser(data && data.user ? data.user : data);
      if (!user.email) throw new Error("Compte introuvable.");
      saveSession({
        access_token: pending.access_token,
        refresh_token: pending.refresh_token || "",
        token_type: pending.token_type || "bearer",
        expires_at: expiresAtMs(pending),
        user: user
      });
      if (type === "recovery") finishRecovery();
      else finishAfterLink(type);
    }).catch(function (err) {
      pendingFailed(err, type === "recovery" ? "recover" : "");
    });
  }

  function handlePendingAuth() {
    var pending = pendingAuth;
    pendingAuth = null;
    state.active = true;
    resetTransient();
    if (!root) return;
    if (!configured()) {
      state.view = "offline";
      renderAccount();
      return;
    }
    if (pending.kind === "error") {
      replaceAccountHash("");
      state.view = "link-error";
      state.errorMessage = incomingErrorMessage();
      renderAccount();
      return;
    }
    state.view = "loading";
    state.loadingMessage = "Validation du lien sécurisé…";
    renderAccount();

    if (pending.kind === "tokens") {
      adoptTokenSession(pending);
      return;
    }
    if (pending.kind === "code") {
      var verifier = safeStorageGet(PKCE_KEY) || "";
      if (!verifier) {
        pendingFailed(new Error("Ce lien de connexion ne peut être finalisé que dans le navigateur qui l'a demandé. Reconnectez-vous ou demandez un nouveau lien."), "");
        return;
      }
      fetchJson("token?grant_type=pkce", {
        method: "POST",
        body: { auth_code: pending.code, code_verifier: verifier }
      }).then(function (data) {
        safeStorageRemove(PKCE_KEY);
        var session = sessionFromPayload(data);
        if (!session || !session.user.email) throw new Error("Réponse d'authentification inattendue.");
        saveSession(session);
        finishAfterLink("");
      }).catch(function (err) { pendingFailed(err, ""); });
      return;
    }
    if (pending.kind === "token_hash") {
      var type = String(pending.type || "email").toLowerCase();
      fetchJson("verify", {
        method: "POST",
        body: { type: type, token_hash: pending.token_hash }
      }).then(function (data) {
        var session = sessionFromPayload(data);
        if (!session) throw new Error("Ce lien a été validé, mais aucune session n'a pu être ouverte. Connectez-vous ou demandez un nouveau lien.");
        if (!session.user.email && data && data.user) session.user = normalizeUser(data.user);
        saveSession(session);
        if (type === "recovery") finishRecovery();
        else finishAfterLink(type);
      }).catch(function (err) { pendingFailed(err, type === "recovery" ? "recover" : ""); });
      return;
    }
    replaceAccountHash("");
    state.view = "link-error";
    state.errorMessage = incomingErrorMessage();
    renderAccount();
  }

  /* ------------------------------------------------------------------------
     Validation des formulaires
     ------------------------------------------------------------------------ */
  var FIELD_IDS = {
    login: { email: "accountEmail", password: "accountLoginPassword" },
    signup: { firstName: "accountFirstName", email: "accountSignupEmail", password: "accountSignupPassword", confirm: "accountSignupConfirm" },
    forgot: { email: "accountForgotEmail" },
    reset: { password: "accountResetPassword", confirm: "accountResetConfirm" },
    profile: { profileFirstName: "accountProfileFirstName" },
    password: { newPassword: "accountNewPassword", newConfirm: "accountNewConfirm" }
  };
  var FIELD_ORDER = {
    login: ["email", "password"],
    signup: ["firstName", "email", "password", "confirm"],
    forgot: ["email"],
    reset: ["password", "confirm"],
    profile: ["profileFirstName"],
    password: ["newPassword", "newConfirm"]
  };

  function readForm(form) {
    var data = {};
    Array.prototype.forEach.call(form.elements, function (field) {
      if (field.name) data[field.name] = field.value;
    });
    return data;
  }

  function errorsPresent(errors) {
    return Object.keys(errors || {}).some(function (key) { return !!errors[key]; });
  }

  function focusFirstError(kind, errors) {
    var order = FIELD_ORDER[kind] || [];
    var ids = FIELD_IDS[kind] || {};
    for (var i = 0; i < order.length; i++) {
      if (errors && errors[order[i]]) {
        state.focus = ids[order[i]] || "";
        return;
      }
    }
    state.focus = "";
  }

  function validateEmail(raw, errors) {
    var email = cleanEmail(raw);
    if (!email) {
      errors.email = "Saisissez votre adresse e-mail.";
      return "";
    }
    if (email.length > 254 || !EMAIL_RE.test(email)) {
      errors.email = "Saisissez une adresse e-mail valide (exemple : vous@exemple.com).";
      return "";
    }
    return email;
  }

  function validateNewPassword(raw, errors, key) {
    var value = String(raw == null ? "" : raw);
    if (!value) {
      errors[key] = "Choisissez un mot de passe.";
      return "";
    }
    if (value.length < MIN_PASSWORD) {
      errors[key] = "Le mot de passe doit contenir au moins " + MIN_PASSWORD + " caractères.";
      return "";
    }
    if (value.length > MAX_PASSWORD) {
      errors[key] = "Le mot de passe ne doit pas dépasser " + MAX_PASSWORD + " caractères.";
      return "";
    }
    return value;
  }

  function validateConfirmation(password, confirm, errors, key, emptyMessage) {
    var value = String(confirm == null ? "" : confirm);
    if (!value) {
      errors[key] = emptyMessage || "Confirmez le mot de passe.";
      return;
    }
    if (password && value !== password) {
      errors[key] = "Les deux mots de passe ne correspondent pas.";
    }
  }

  function passwordErrorMessage(err) {
    var k = errorKey(err);
    if (k.code === "same_password" || /same_password|different from the old|should be different/.test(k.code + " " + k.raw)) {
      return "Le nouveau mot de passe doit être différent de votre mot de passe actuel.";
    }
    return friendlyError(err, "reset");
  }

  /* ------------------------------------------------------------------------
     Connexion, inscription, mot de passe oublié, renvoi d'e-mail
     ------------------------------------------------------------------------ */
  function handleLogin(form) {
    var data = readForm(form);
    var errors = {};
    var email = validateEmail(data.email, errors);
    var password = String(data.password == null ? "" : data.password);
    if (!password) errors.password = "Saisissez votre mot de passe.";
    state.values = { email: cleanEmail(data.email) };
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      state.resendEmail = "";
      focusFirstError("login", errors);
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    state.resendEmail = "";
    setFormBusy(form, "Connexion en cours…");
    loginRequest(email, password).then(function (session) {
      saveSession(session);
      state.loginEmail = email;
      if (!state.active) return;
      finishAuthUi("Connexion réussie. Bon retour parmi nous !", "check-circle");
    }, function (err) {
      if (!state.active) return;
      var k = errorKey(err);
      state.fieldErrors = {};
      state.noticeKind = "error";
      state.notice = friendlyError(err, "login");
      state.resendEmail = (k.code === "email_not_confirmed" || /email not confirmed/.test(k.raw)) ? email : "";
      state.focus = "accountLoginPassword";
      state.view = "login";
      renderAccount();
    });
  }

  function handleSignup(form) {
    var data = readForm(form);
    var errors = {};
    var rawName = data.firstName == null ? "" : data.firstName;
    var firstName = cleanName(rawName);
    if (firstName.length > MAX_NAME) errors.firstName = "Le prénom ne doit pas dépasser " + MAX_NAME + " caractères.";
    var email = validateEmail(data.email, errors);
    var password = validateNewPassword(data.password, errors, "password");
    validateConfirmation(password, data.confirm, errors, "confirm", "Confirmez le mot de passe.");
    state.values = { firstName: cleanText(rawName, MAX_NAME), email: cleanEmail(data.email) };
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      focusFirstError("signup", errors);
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    setFormBusy(form, "Création du compte…");
    signupRequest(email, password, firstName).then(function (resp) {
      var session = sessionFromPayload(resp);
      if (session && session.user && session.user.email) {
        saveSession(session);
        state.loginEmail = email;
        state.signupSent = "";
        if (!state.active) return;
        finishAuthUi("Votre compte est créé. Vous êtes connecté(e).", "check-circle");
        return;
      }
      state.signupSent = email;
      state.signupEmail = email;
      state.values = {};
      state.fieldErrors = {};
      state.notice = "";
      state.noticeKind = "ok";
      if (!state.active) return;
      state.view = "signup";
      replaceAccountHash("inscription");
      renderAccount();
      scrollTop();
    }, function (err) {
      if (!state.active) return;
      var k = errorKey(err);
      state.fieldErrors = {};
      state.noticeKind = "error";
      state.notice = friendlyError(err, "signup");
      if (k.code === "user_already_exists" || k.code === "email_exists" || /already registered|already been registered|already exists/.test(k.raw)) {
        state.fieldErrors = { email: "Un compte existe déjà avec cette adresse e-mail. Connectez-vous ou réinitialisez votre mot de passe." };
        state.notice = "";
        state.focus = "accountSignupEmail";
      }
      state.view = "signup";
      renderAccount();
    });
  }

  function handleForgot(form, emailOverride, triggerBtn) {
    var data = emailOverride != null ? { email: emailOverride } : readForm(form);
    var errors = {};
    var email = validateEmail(data.email, errors);
    if (emailOverride == null) state.values = { email: cleanEmail(data.email) };
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      focusFirstError("forgot", errors);
      state.view = "forgot";
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    if (form) setFormBusy(form, "Envoi en cours…");
    else setButtonBusy(triggerBtn, "Envoi en cours…");
    recoverRequest(email).then(function () {
      state.forgotSent = email;
      state.values = {};
      state.fieldErrors = {};
      state.notice = "";
      state.noticeKind = "ok";
      if (!state.active) return;
      state.view = "forgot";
      replaceAccountHash("mot-de-passe-oublie");
      renderAccount();
      scrollTop();
    }, function (err) {
      if (!state.active) return;
      state.noticeKind = "error";
      state.notice = friendlyError(err, "recover");
      state.fieldErrors = {};
      state.view = "forgot";
      renderAccount();
    });
  }

  function resendConfirmation(email, btn) {
    email = cleanEmail(email);
    if (!email || !EMAIL_RE.test(email)) {
      toast("Adresse e-mail introuvable. Reconnectez-vous pour recevoir un nouvel e-mail.", "info");
      return;
    }
    setButtonBusy(btn, "Envoi en cours…");
    fetchJson("resend?redirect_to=" + encodeURIComponent(redirectUrl()), {
      method: "POST",
      body: { type: "signup", email: email }
    }).then(function () {
      setButtonBusy(btn, null);
      toast("E-mail de confirmation renvoyé à " + email + ".", "mail");
    }, function (err) {
      setButtonBusy(btn, null);
      if (!state.active) return;
      state.noticeKind = "error";
      state.notice = friendlyError(err, "signup");
      renderAccount();
    });
  }

  /* ------------------------------------------------------------------------
     Nouveau mot de passe, profil, déconnexion
     ------------------------------------------------------------------------ */
  function handleAuthFailure(err) {
    if (!err || !err.authExpired) return false;
    clearLocalSession();
    syncIndicator();
    replaceAccountHash("connexion");
    resetTransient();
    state.values = {};
    state.view = "login";
    state.noticeKind = "error";
    state.notice = err.userMessage || "Votre session a expiré. Reconnectez-vous.";
    renderAccount();
    return true;
  }

  function handleReset(form) {
    var data = readForm(form);
    var errors = {};
    var password = validateNewPassword(data.password, errors, "password");
    validateConfirmation(password, data.confirm, errors, "confirm", "Confirmez le nouveau mot de passe.");
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      focusFirstError("reset", errors);
      state.view = "reset";
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    setFormBusy(form, "Enregistrement…");
    ensureSession().then(function () {
      return authedRequest("user", { method: "PUT", body: { password: password } });
    }).then(function (resp) {
      if (state.session) {
        var user = normalizeUser(resp && resp.user ? resp.user : resp);
        saveSession(Object.assign({}, state.session, { user: user.email ? user : state.session.user }));
      }
      state.recovery = false;
      state.gateNotice = false;
      if (!state.active) { syncIndicator(); return; }
      if (state.view !== "reset") return;
      state.values = {};
      resetTransient();
      if (goToSavedTarget()) {
        toast("Mot de passe modifié.", "check-circle");
        return;
      }
      replaceAccountHash("");
      state.view = "profile";
      state.noticeKind = "ok";
      state.notice = "Votre mot de passe a bien été modifié. Vous êtes connecté(e) avec votre nouveau mot de passe.";
      toast("Mot de passe modifié.", "check-circle");
      renderAccount();
      scrollTop();
    }, function (err) {
      if (!state.active) return;
      if (state.view !== "reset") return;
      if (err && err.authExpired) {
        clearLocalSession();
        syncIndicator();
        resetTransient();
        replaceAccountHash("nouveau-mot-de-passe");
        state.view = "reset-expired";
        renderAccount();
        return;
      }
      var message = passwordErrorMessage(err);
      var k = errorKey(err);
      if (k.code === "weak_password" || k.code === "same_password" || /password|different from the old/.test(k.raw)) {
        state.fieldErrors = { password: message };
        state.notice = "";
        state.focus = "accountResetPassword";
      } else {
        state.fieldErrors = {};
        state.noticeKind = "error";
        state.notice = message;
      }
      state.view = "reset";
      renderAccount();
    });
  }

  function handleProfile(form) {
    var data = readForm(form);
    var rawName = data.firstName == null ? "" : data.firstName;
    var name = cleanName(rawName);
    var errors = {};
    if (name.length > MAX_NAME) errors.profileFirstName = "Le prénom ne doit pas dépasser " + MAX_NAME + " caractères.";
    state.values = { firstName: cleanText(rawName, MAX_NAME) };
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      focusFirstError("profile", errors);
      state.view = "profile";
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    setFormBusy(form, "Enregistrement…");
    authedRequest("user", { method: "PUT", body: { data: { first_name: name } } }).then(function (resp) {
      if (!state.session) return;
      var user = normalizeUser(resp && resp.user ? resp.user : resp);
      if (!user.email) {
        user = Object.assign({}, state.session.user);
        user.user_metadata = {};
        if (name) user.user_metadata.first_name = name;
      }
      saveSession(Object.assign({}, state.session, { user: user }));
      if (!state.active) { syncIndicator(); return; }
      if (state.view !== "profile") return;
      state.values = {};
      state.fieldErrors = {};
      state.noticeKind = "ok";
      state.notice = name ? "Votre prénom a été enregistré." : "Votre prénom a été retiré de votre compte.";
      toast("Informations mises à jour.", "check-circle");
      renderAccount();
    }, function (err) {
      if (!state.active) return;
      if (state.view !== "profile") return;
      if (handleAuthFailure(err)) return;
      state.fieldErrors = {};
      state.noticeKind = "error";
      state.notice = friendlyError(err, "");
      renderAccount();
    });
  }

  function handlePasswordChange(form) {
    var data = readForm(form);
    var errors = {};
    var newPassword = validateNewPassword(data.newPassword, errors, "newPassword");
    validateConfirmation(newPassword, data.newConfirm, errors, "newConfirm", "Confirmez le nouveau mot de passe.");
    if (errorsPresent(errors)) {
      state.fieldErrors = errors;
      state.notice = "";
      state.noticeKind = "ok";
      focusFirstError("password", errors);
      state.view = "profile";
      renderAccount();
      return;
    }
    state.fieldErrors = {};
    state.notice = "";
    setFormBusy(form, "Mise à jour…");
    authedRequest("user", { method: "PUT", body: { password: newPassword } }).then(function () {
      if (!state.active) return;
      if (state.view !== "profile") return;
      state.fieldErrors = {};
      state.noticeKind = "ok";
      state.notice = "Votre mot de passe a été mis à jour.";
      toast("Mot de passe mis à jour.", "check-circle");
      renderAccount();
    }, function (err) {
      if (!state.active) return;
      if (state.view !== "profile") return;
      if (handleAuthFailure(err)) return;
      var message = passwordErrorMessage(err);
      var k = errorKey(err);
      if (k.code === "weak_password" || k.code === "same_password" || /password|different from the old/.test(k.raw)) {
        state.fieldErrors = { newPassword: message };
        state.notice = "";
        state.focus = "accountNewPassword";
      } else {
        state.fieldErrors = {};
        state.noticeKind = "error";
        state.notice = message;
      }
      state.view = "profile";
      renderAccount();
    });
  }

  function handleLogout() {
    var token = state.session && state.session.access_token;
    state.session = null;
    safeStorageRemove(SESSION_KEY);
    safeStorageRemove(NEXT_KEY);
    state.gateNotice = false;
    syncIndicator();
    notifyAuthChange("logout");
    logoutRequest(token);
    state.recovery = false;
    state.values = {};
    resetTransient();
    state.resendEmail = "";
    replaceAccountHash("connexion");
    state.view = "login";
    toast("Vous êtes déconnecté(e). À bientôt !", "check-circle");
    renderAccount();
    scrollTop();
  }

  /* ------------------------------------------------------------------------
     Événements de l'interface
     ------------------------------------------------------------------------ */
  function errorKeyForField(formKind, fieldName) {
    if (formKind === "profile" && fieldName === "firstName") return "profileFirstName";
    return fieldName;
  }

  function clearFieldError(field, formKind) {
    var key = errorKeyForField(formKind, field.name);
    if (!state.fieldErrors || !state.fieldErrors[key]) return;
    delete state.fieldErrors[key];
    var errorEl = document.getElementById("accountErr-" + key);
    if (errorEl && errorEl.parentNode) errorEl.parentNode.removeChild(errorEl);
    field.classList.remove("is-invalid");
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
  }

  function onRootInput(event) {
    var field = event.target;
    if (!field || !field.name || !field.form) return;
    var formKind = field.form.getAttribute("data-account-form");
    if (!formKind) return;
    if (field.name === "email" || field.name === "firstName") state.values[field.name] = field.value;
    clearFieldError(field, formKind);
  }

  function onRootClick(event) {
    var target = event.target && event.target.closest ? event.target.closest("[data-account-action]") : null;
    if (!target || !root.contains(target)) return;
    var action = target.getAttribute("data-account-action");

    if (action === "toggle-password") {
      var input = document.getElementById(target.getAttribute("data-target") || "");
      if (!input) return;
      var show = input.type === "password";
      input.type = show ? "text" : "password";
      target.setAttribute("aria-pressed", show ? "true" : "false");
      target.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe");
      target.setAttribute("title", show ? "Masquer le mot de passe" : "Afficher le mot de passe");
      target.innerHTML = icon(show ? "eye-off" : "eye");
      return;
    }
    if (action === "reload") { window.location.reload(); return; }
    if (action === "signup-again") {
      state.signupSent = "";
      state.signupEmail = "";
      state.values = {};
      state.fieldErrors = {};
      state.notice = "";
      state.view = "signup";
      replaceAccountHash("inscription");
      renderAccount();
      return;
    }
    if (action === "forgot-again") {
      state.forgotSent = "";
      state.values = {};
      state.fieldErrors = {};
      state.notice = "";
      state.view = "forgot";
      replaceAccountHash("mot-de-passe-oublie");
      renderAccount();
      return;
    }
    if (action === "forgot-resend") {
      if (!state.forgotSent) return;
      handleForgot(null, state.forgotSent, target);
      return;
    }
    if (action === "resend-confirm") {
      resendConfirmation(target.getAttribute("data-email") || state.signupSent || state.resendEmail || "", target);
      return;
    }
    if (action === "logout") { handleLogout(); return; }
  }

  function onRootSubmit(event) {
    var form = event.target;
    if (!form || !form.getAttribute) return;
    var kind = form.getAttribute("data-account-form");
    if (!kind || !root.contains(form)) return;
    event.preventDefault();
    if (form.getAttribute("data-busy") === "1") return;
    form.setAttribute("data-busy", "1");
    if (kind === "login") handleLogin(form);
    else if (kind === "signup") handleSignup(form);
    else if (kind === "forgot") handleForgot(form);
    else if (kind === "reset") handleReset(form);
    else if (kind === "profile") handleProfile(form);
    else if (kind === "password") handlePasswordChange(form);
  }

  function onRouteEvent(event) {
    var route = event && event.detail ? event.detail.route : "";
    if (route === "compte") {
      state.active = true;
      enterAccount();
    } else {
      state.active = false;
    }
  }

  function onStorage(event) {
    if (event.key !== SESSION_KEY && event.key !== null) return;
    var previous = state.session;
    var next = readSession();
    var wasPresent = !!(previous && previous.access_token);
    var isPresent = !!(next && next.access_token);
    var changed = wasPresent !== isPresent || (previous && next && previous.access_token !== next.access_token);
    state.session = next || null;
    syncIndicator();
    if (!state.active || pendingAuth) {
      if (changed) notifyAuthChange(isPresent ? "storage-in" : "storage-out");
      return;
    }
    if (next) {
      if (state.view === "login" || state.view === "signup") {
        resetTransient();
        state.values = {};
        if (readNext() && goToSavedTarget()) return;
        replaceAccountHash("");
        state.view = "profile";
        renderAccount();
      } else if (state.view === "profile" && (!previous || !previous.user || previous.user.id !== next.user.id)) {
        renderAccount();
      }
    } else if (state.view === "profile" || state.view === "reset") {
      if (state.view === "reset") {
        state.view = "reset-expired";
        renderAccount();
        return;
      }
      replaceAccountHash("connexion");
      resetTransient();
      state.values = {};
      state.view = "login";
      state.noticeKind = "ok";
      state.notice = "Vous avez été déconnecté(e) dans un autre onglet.";
      renderAccount();
    }
  }

  function onOnline() {
    if (state.active && state.view === "offline") enterAccount();
  }

  /* ------------------------------------------------------------------------
     Démarrage
     ------------------------------------------------------------------------ */
  function initAccount() {
    root = document.getElementById("accountApp");
    if (!root) return;
    if (!state.session) state.session = readSession();
    syncIndicator();
    if (!bound) {
      bound = true;
      root.addEventListener("click", onRootClick);
      root.addEventListener("submit", onRootSubmit);
      root.addEventListener("input", onRootInput);
      document.addEventListener("rvs:route", onRouteEvent);
      window.addEventListener("storage", onStorage);
      window.addEventListener("online", onOnline);
    }
    if (document.documentElement.getAttribute("data-rvs-ready") === "1") {
      if (isAccountHash()) {
        state.active = true;
        enterAccount();
      }
    } else if (state.active) {
      enterAccount();
    }
  }

  /* API publique utilisée par le routeur (assets/js/app.js). */
  window.RVSAccount = {
    isAuthenticated: function () {
      if (!sessionPresent()) return false;
      if (!configured()) return true;
      return isAuthenticated();
    },
    hasSession: sessionPresent,
    requireAccess: requireAccess,
    rememberTarget: writeNext,
    consumeTarget: consumeNext,
    readTarget: readNext,
    refreshSession: ensureSession,
    signOut: handleLogout,
    getSession: function () { return state.session; }
  };

  /* Les paramètres d'authentification d'un lien e-mail doivent être lus et
     retirés de l'adresse avant le démarrage du routeur (assets/js/app.js). */
  try { pendingAuth = captureAuthFromUrl(); } catch (e) { pendingAuth = null; }
  state.session = readSession();
  syncIndicator();

  /* Garde d'accès synchrone : avant même le chargement d'app.js, un visiteur
     sans session qui demande une page protégée est redirigé vers l'inscription
     et la page d'accueil n'est jamais affichée. */
  if (pendingAuth) {
    state.view = "loading";
    ensureAccountVisibleEarly();
  } else if (!sessionPresent()) {
    if (preGateInitialRoute()) {
      state.active = true;
      state.view = "signup";
      ensureAccountVisibleEarly();
    }
  } else if (isAccountHash()) {
    state.view = "loading";
    ensureAccountVisibleEarly();
  }

  if (document.getElementById("accountApp")) {
    initAccount();
  } else if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAccount);
  } else {
    initAccount();
  }
})();
