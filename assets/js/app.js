/* ==========================================================================
   LE RENDEZ-VOUS DU SAVOIR — Bibliothèque scolaire numérique
   Application (JavaScript classique, sans dépendance ni build)
   --------------------------------------------------------------------------
   Sommaire :
     1. Utilitaires, données & stockage local
     2. Générateur de couvertures SVG (déclinées en bleu)
     3. État de l'application, favoris & historique
     4. Accueil & cartes de ressources
     5. Catalogue (recherche, 5 filtres, tri, pagination)
     6. Parcours : catégorie → niveau → matière → ressources
     7. Mes lectures
     8. Fiche ressource (modale)
     9. Lecteur PDF
    10. Navigation, thème, événements & démarrage
   --------------------------------------------------------------------------
   Taxonomie (data/books.js) :
     window.SITE, window.SUBJECTS, window.SUBJECT_GROUPS, window.CATEGORIES,
     window.LEVELS, window.RESOURCE_TYPES, window.LANGUAGES, window.BOOKS
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     1. Utilitaires, données & stockage local
     ------------------------------------------------------------------------ */
  var SITE = window.SITE || { name: "Le Rendez-vous du Savoir", nameUpper: "LE RENDEZ-VOUS DU SAVOIR", slogan: "La réussite n'est rien d'autre que la volonté" };
  var BOOKS = Array.isArray(window.BOOKS) ? window.BOOKS : [];
  var SUBJECTS = window.SUBJECTS || {};
  var SUBJECT_GROUPS = window.SUBJECT_GROUPS || {};
  var CATEGORIES = window.CATEGORIES || {};
  var RESOURCE_TYPES = window.RESOURCE_TYPES || {};
  var LANGUAGES = Array.isArray(window.LANGUAGES) ? window.LANGUAGES : [];
  var LEVELS = (Array.isArray(window.LEVELS) ? window.LEVELS.slice() : []).sort(function (a, b) {
    return (Number(a.order) || 0) - (Number(b.order) || 0);
  });

  var CATEGORY_KEYS = Object.keys(CATEGORIES);
  var SUBJECT_KEYS = Object.keys(SUBJECTS);
  var TYPE_KEYS = Object.keys(RESOURCE_TYPES);
  var PAGE_SIZE = 8;
  var MAX_HISTORY = 20;
  var ROUTES = ["accueil", "catalogue", "categorie", "niveau", "matiere", "mes-lectures", "a-propos", "compte", "admin", "acces"];
  /* Pages consultables sans compte visiteur : écrans de compte, administration
     (protégée par sa propre session) et page publique « Accès & mentions ». */
  var PUBLIC_ROUTES = ["compte", "admin", "acces"];
  var PAGE_TITLES = {
    accueil: SITE.name + " — Bibliothèque scolaire numérique",
    catalogue: "Catalogue — " + SITE.name,
    "mes-lectures": "Mes lectures — " + SITE.name,
    "a-propos": "À propos — " + SITE.name,
    compte: "Mon compte — " + SITE.name,
    admin: "Administration — " + SITE.name,
    acces: "Accès & mentions — " + SITE.name
  };
  var STORAGE_KEYS = {
    favorites: "lumen:favorites",
    history: "lumen:history",
    theme: "lumen:theme"
  };
  /* Alias de recherche utiles (mots courants des élèves) */
  var SUBJECT_ALIASES = {
    mathematiques: "maths math",
    "physique-chimie": "physique chimie pc",
    svt: "biologie geologie",
    francais: "lettres grammaire",
    anglais: "english",
    "histoire-geographie": "histoire geo",
    "eveil-scientifique": "eveil sciences",
    informatique: "info programmation numerique",
    spiritualite: "arabe religion foi"
  };

  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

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
    if (s.normalize) {
      s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    return s.replace(/[\u064B-\u0652\u0670\u0640]/g, "").replace(/\s+/g, " ").trim();
  }

  function icon(name, extraClass) {
    return '<svg class="icon' + (extraClass ? " " + extraClass : "") + '" aria-hidden="true"><use href="#icon-' + name + '"></use></svg>';
  }

  function formatNumber(value) {
    try { return Number(value).toLocaleString("fr-FR"); } catch (e) { return String(value); }
  }

  function plural(count, singular, pluralForm) {
    return count > 1 ? pluralForm : singular;
  }

  function unique(list) {
    var seen = {};
    return list.filter(function (item) {
      if (seen[item]) return false;
      seen[item] = true;
      return true;
    });
  }

  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    },
    getRaw: function (key) {
      try { return window.localStorage.getItem(key); } catch (e) { return null; }
    },
    setRaw: function (key, value) {
      try { window.localStorage.setItem(key, value); } catch (e) {}
    }
  };

  var bookById = {};
  BOOKS.forEach(function (book, index) {
    book._index = index;
    bookById[book.id] = book;
  });

  var levelByIdMap = {};
  LEVELS.forEach(function (level) { levelByIdMap[level.id] = level; });

  /* --- Petites fonctions d'accès à la taxonomie --- */
  function getLevel(id) { return levelByIdMap[id] || null; }
  function categoryLabel(id) { return (CATEGORIES[id] && CATEGORIES[id].label) || id || ""; }
  function subjectLabel(id) { return (SUBJECTS[id] && SUBJECTS[id].label) || id || ""; }
  function typeLabel(id) { return (RESOURCE_TYPES[id] && RESOURCE_TYPES[id].label) || id || ""; }
  function levelLabel(id) { var l = getLevel(id); return l ? l.label : (id || ""); }

  function levelsByCategory(catId) {
    return LEVELS.filter(function (level) { return level.category === catId; });
  }

  /* Matières d'un niveau : groupe du niveau, moins les exclusions éventuelles
     (ex. Physique-Chimie en Sixième/Cinquième), sans doublon, dans l'ordre. */
  function resolveSubjects(level) {
    if (!level) return [];
    var group = SUBJECT_GROUPS[level.group] || [];
    var excluded = Array.isArray(level.excludeSubjects) ? level.excludeSubjects : [];
    return unique(group).filter(function (id) {
      return !!SUBJECTS[id] && excluded.indexOf(id) === -1;
    });
  }

  function booksByCategory(catId) {
    return BOOKS.filter(function (b) { return b.category === catId; });
  }
  function booksForLevel(levelId) {
    return BOOKS.filter(function (b) { return b.level === levelId; });
  }
  function booksForSubject(levelId, subjectId) {
    return BOOKS.filter(function (b) { return b.level === levelId && b.subject === subjectId; });
  }
  function sortFeaturedFirst(list) {
    return list.slice().sort(function (a, b) {
      return ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) || (a._index - b._index);
    });
  }

  /* Index de recherche enrichi (titre, auteur, catégorie, niveau, matière, type, tags…) */
  var searchIndex = {};
  BOOKS.forEach(function (book) {
    var lvl = getLevel(book.level);
    searchIndex[book.id] = norm([
      book.title, book.subtitle, book.author, book.source, book.year, book.language, book.audience,
      book.category, categoryLabel(book.category),
      book.level, lvl ? lvl.label : "", lvl ? lvl.tagline : "",
      book.subject, subjectLabel(book.subject), SUBJECT_ALIASES[book.subject] || "",
      book.type, typeLabel(book.type),
      (book.tags || []).join(" "), book.description
    ].join(" "));
  });

  /* ------------------------------------------------------------------------
     2. Générateur de couvertures SVG (palettes déclinées en bleu)
     ------------------------------------------------------------------------ */
  var PALETTES = {
    azure:     { bg1: "#1A86DA", bg2: "#0F5CA6", ink: "#F5FAFF", muted: "#C2E0F8", accent: "#A8DAFF", accent2: "#6FC8FF", soft: "#2496E8" },
    royal:     { bg1: "#2455A4", bg2: "#12306A", ink: "#F4F8FF", muted: "#B7CBEA", accent: "#7CC4FF", accent2: "#4FA8F5", soft: "#2C63B8" },
    midnight:  { bg1: "#142C56", bg2: "#081326", ink: "#F2F7FF", muted: "#A3B9DA", accent: "#4FB0F5", accent2: "#8CCBFA", soft: "#1C3C70" },
    indigo:    { bg1: "#2B4BA8", bg2: "#162A66", ink: "#F3F6FF", muted: "#B9C6EC", accent: "#8FD0FF", accent2: "#6E9CF2", soft: "#3559BC" },
    cobalt:    { bg1: "#1B62C4", bg2: "#0D3478", ink: "#F5F9FF", muted: "#B8CEEE", accent: "#7FD1FF", accent2: "#4E9BF0", soft: "#2470D4" },
    denim:     { bg1: "#2F6FB0", bg2: "#173F70", ink: "#F4F8FD", muted: "#BBD0E6", accent: "#8FD3FF", accent2: "#5FB0EA", soft: "#3A7DBF" },
    ocean:     { bg1: "#0F6FA8", bg2: "#073B61", ink: "#F1F9FE", muted: "#A9CEE2", accent: "#6FD6FF", accent2: "#3FB2E8", soft: "#1781BC" },
    steel:     { bg1: "#3C6C99", bg2: "#1E3F5F", ink: "#F3F8FC", muted: "#B9CEE0", accent: "#86D2FF", accent2: "#5DB2E6", soft: "#4A7DAB" },
    ice:       { bg1: "#DCEBFA", bg2: "#B7D5F2", ink: "#0E2A4A", muted: "#3E6188", accent: "#1568B8", accent2: "#2A8ADB", soft: "#CFE3F7" },
    navy:      { bg1: "#1A3F7A", bg2: "#0A1E42", ink: "#F3F7FD", muted: "#ACBFDD", accent: "#55B0F5", accent2: "#8BCBFA", soft: "#234D90" },
    sky:       { bg1: "#3AA3EE", bg2: "#1576C8", ink: "#FFFFFF", muted: "#D2EBFC", accent: "#EAF6FF", accent2: "#B5E0FF", soft: "#4DB1F2" },
    cerulean:  { bg1: "#1285CC", bg2: "#0A5488", ink: "#F4FBFF", muted: "#B8DDEF", accent: "#8FE0FF", accent2: "#4FC0F0", soft: "#1A94DB" },
    slateblue: { bg1: "#345A9E", bg2: "#1A315E", ink: "#F3F7FE", muted: "#B5C6E4", accent: "#7CC4FF", accent2: "#5A9BE8", soft: "#3F69B2" },
    night:     { bg1: "#0E2038", bg2: "#050D1A", ink: "#F1F7FF", muted: "#97AECB", accent: "#45A9F0", accent2: "#7CC2F5", soft: "#16304F" },
    powder:    { bg1: "#E4EEF9", bg2: "#C2DAF0", ink: "#11335A", muted: "#48688E", accent: "#1A6FBF", accent2: "#3D93DD", soft: "#D6E6F6" }
  };

  var coverSeq = 0;

  var MOTIFS = {
    code: function (p) {
      return '' +
        '<text x="38" y="294" font-family="\'Newsreader\', Georgia, serif" font-size="126" font-weight="500" fill="' + p.accent + '" opacity="0.94">{</text>' +
        '<text x="362" y="294" text-anchor="end" font-family="\'Newsreader\', Georgia, serif" font-size="126" font-weight="500" fill="' + p.accent + '" opacity="0.94">}</text>' +
        '<rect x="94" y="152" width="212" height="142" rx="16" fill="' + p.soft + '" opacity="0.88" stroke="' + p.ink + '" stroke-opacity="0.16"/>' +
        '<circle cx="114" cy="172" r="4" fill="' + p.accent + '"/><circle cx="128" cy="172" r="4" fill="' + p.accent2 + '" opacity="0.9"/><circle cx="142" cy="172" r="4" fill="' + p.ink + '" opacity="0.45"/>' +
        '<rect x="110" y="194" width="92" height="8" rx="4" fill="' + p.accent + '"/>' +
        '<rect x="110" y="212" width="138" height="8" rx="4" fill="' + p.ink + '" opacity="0.34"/>' +
        '<rect x="126" y="230" width="104" height="8" rx="4" fill="' + p.accent2 + '" opacity="0.9"/>' +
        '<rect x="126" y="248" width="70" height="8" rx="4" fill="' + p.ink + '" opacity="0.34"/>' +
        '<rect x="110" y="266" width="54" height="8" rx="4" fill="' + p.accent + '" opacity="0.7"/>';
    },
    objects: function (p) {
      return '' +
        '<path d="M200 188 V 226 M 125 262 V 226 H 275 V 262" stroke="' + p.accent2 + '" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>' +
        '<rect x="142" y="132" width="116" height="56" rx="16" fill="' + p.accent + '"/>' +
        '<text x="200" y="166" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="800" font-size="16" letter-spacing="1.4" fill="' + p.bg2 + '">CLASSE</text>' +
        '<rect x="60" y="262" width="130" height="54" rx="15" fill="' + p.soft + '" stroke="' + p.accent + '" stroke-width="2"/>' +
        '<circle cx="84" cy="289" r="7" fill="' + p.accent + '"/><rect x="100" y="284" width="66" height="9" rx="4.5" fill="' + p.ink + '" opacity="0.55"/>' +
        '<rect x="210" y="262" width="130" height="54" rx="15" fill="' + p.soft + '" stroke="' + p.accent2 + '" stroke-width="2"/>' +
        '<circle cx="234" cy="289" r="7" fill="' + p.accent2 + '"/><rect x="250" y="284" width="66" height="9" rx="4.5" fill="' + p.ink + '" opacity="0.55"/>' +
        '<circle cx="200" cy="226" r="5" fill="' + p.accent + '"/>';
    },
    chip: function (p) {
      var pins = "";
      for (var i = 0; i < 5; i++) {
        var x = 160 + i * 20;
        var y = 216 + i * 18;
        pins += '<path d="M' + x + ' 176 V 198 M' + x + ' 302 V 324 M 118 ' + y + ' H 140 M 260 ' + y + ' H 282" stroke="' + p.accent2 + '" stroke-width="3" stroke-linecap="round" fill="none"/>';
      }
      return pins +
        '<path d="M160 176 V 150 H 104 M 240 176 V 148 H 312 M 118 270 H 84 V 326" stroke="' + p.accent2 + '" stroke-width="2" fill="none" opacity="0.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="104" cy="150" r="5" fill="' + p.accent + '"/><circle cx="312" cy="148" r="5" fill="' + p.accent + '"/><circle cx="84" cy="326" r="5" fill="' + p.accent + '"/>' +
        '<rect x="140" y="198" width="120" height="104" rx="18" fill="' + p.soft + '" stroke="' + p.accent + '" stroke-width="2.2"/>' +
        '<rect x="172" y="226" width="56" height="48" rx="9" fill="' + p.accent + '"/>' +
        '<rect x="184" y="238" width="32" height="5" rx="2.5" fill="' + p.bg2 + '" opacity="0.75"/><rect x="184" y="250" width="22" height="5" rx="2.5" fill="' + p.bg2 + '" opacity="0.55"/><rect x="184" y="262" width="28" height="5" rx="2.5" fill="' + p.bg2 + '" opacity="0.75"/>';
    },
    browser: function (p) {
      return '' +
        '<rect x="52" y="146" width="296" height="184" rx="16" fill="' + p.soft + '" opacity="0.94" stroke="' + p.ink + '" stroke-opacity="0.18" stroke-width="1.5"/>' +
        '<path d="M52 180 H 348" stroke="' + p.ink + '" stroke-opacity="0.16"/>' +
        '<circle cx="74" cy="163" r="4" fill="' + p.accent + '"/><circle cx="88" cy="163" r="4" fill="' + p.accent2 + '"/><circle cx="102" cy="163" r="4" fill="' + p.ink + '" opacity="0.4"/>' +
        '<rect x="118" y="156" width="150" height="14" rx="7" fill="' + p.ink + '" opacity="0.12"/>' +
        '<rect x="70" y="194" width="122" height="76" rx="10" fill="' + p.accent + '"/>' +
        '<rect x="82" y="208" width="58" height="8" rx="4" fill="' + p.bg2 + '" opacity="0.82"/>' +
        '<rect x="82" y="223" width="86" height="6" rx="3" fill="' + p.bg2 + '" opacity="0.45"/>' +
        '<rect x="82" y="246" width="40" height="12" rx="6" fill="' + p.bg2 + '" opacity="0.88"/>' +
        '<rect x="204" y="194" width="126" height="34" rx="9" fill="' + p.accent2 + '" opacity="0.88"/>' +
        '<rect x="204" y="236" width="126" height="34" rx="9" fill="' + p.ink + '" opacity="0.16"/>' +
        '<rect x="70" y="282" width="260" height="8" rx="4" fill="' + p.ink + '" opacity="0.16"/>' +
        '<rect x="70" y="298" width="180" height="8" rx="4" fill="' + p.ink + '" opacity="0.12"/>';
    },
    network: function (p) {
      var sats = [[96, 170], [304, 162], [110, 318], [296, 314]];
      var lines = sats.map(function (s) {
        return '<path d="M200 238 L' + s[0] + ' ' + s[1] + '" stroke="' + p.ink + '" stroke-opacity="0.45" stroke-width="2.2" fill="none"/>';
      }).join("");
      var nodes = sats.map(function (s) {
        return '<circle cx="' + s[0] + '" cy="' + s[1] + '" r="18" fill="' + p.soft + '" stroke="' + p.accent2 + '" stroke-width="2.4"/><circle cx="' + s[0] + '" cy="' + s[1] + '" r="6" fill="' + p.accent + '"/>';
      }).join("");
      return '<circle cx="200" cy="238" r="122" fill="none" stroke="' + p.ink + '" stroke-opacity="0.16" stroke-dasharray="3 8"/>' +
        lines + nodes +
        '<circle cx="200" cy="238" r="36" fill="' + p.accent + '"/>' +
        '<text x="200" y="244" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="800" font-size="17" fill="' + p.bg2 + '">IP</text>';
    },
    pointer: function (p) {
      var cells = ["0x10", "0x24", "0x3F", "0x58"];
      var out = "";
      for (var i = 0; i < 4; i++) {
        var x = 48 + i * 78;
        var on = i === 2;
        out += '<rect x="' + x + '" y="250" width="66" height="66" rx="12" fill="' + (on ? p.accent : p.soft) + '" fill-opacity="' + (on ? "0.32" : "1") + '" stroke="' + (on ? p.accent : p.ink) + '" stroke-opacity="' + (on ? "1" : "0.2") + '" stroke-width="' + (on ? "2.6" : "1.5") + '"/>' +
          '<text x="' + (x + 33) + '" y="289" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="700" font-size="11.5" fill="' + p.ink + '" opacity="' + (on ? "0.95" : "0.6") + '">' + cells[i] + '</text>' +
          '<text x="' + (x + 33) + '" y="340" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="800" font-size="10" fill="' + p.muted + '">' + i + '</text>';
      }
      return out +
        '<rect x="176" y="148" width="72" height="40" rx="11" fill="' + p.accent + '"/>' +
        '<text x="212" y="177" text-anchor="middle" font-family="\'Newsreader\', Georgia, serif" font-style="italic" font-weight="600" font-size="25" fill="' + p.bg2 + '">p</text>' +
        '<path d="M212 190 C 212 226 237 212 237 244" stroke="' + p.accent + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        '<path d="M230 240 L 237 254 L 244 240 Z" fill="' + p.accent + '"/>' +
        '<text x="48" y="160" font-family="\'Karla\', sans-serif" font-weight="800" font-size="10" letter-spacing="1.6" fill="' + p.muted + '">MÉMOIRE</text>';
    },
    venn: function (p) {
      return '' +
        '<circle cx="164" cy="230" r="82" fill="' + p.accent + '" opacity="0.8"/>' +
        '<circle cx="242" cy="230" r="82" fill="' + p.accent2 + '" opacity="0.82"/>' +
        '<circle cx="164" cy="230" r="82" fill="none" stroke="' + p.ink + '" stroke-opacity="0.28" stroke-width="1.5"/>' +
        '<circle cx="242" cy="230" r="82" fill="none" stroke="' + p.ink + '" stroke-opacity="0.28" stroke-width="1.5"/>' +
        '<text x="104" y="142" font-family="\'Newsreader\', Georgia, serif" font-weight="600" font-size="25" fill="' + p.ink + '">A</text>' +
        '<text x="296" y="142" text-anchor="end" font-family="\'Newsreader\', Georgia, serif" font-weight="600" font-size="25" fill="' + p.ink + '">B</text>' +
        '<text x="200" y="346" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="800" font-size="11" letter-spacing="1.6" fill="' + p.ink + '" opacity="0.72">A ∩ B</text>';
    },
    integral: function (p) {
      return '' +
        '<path d="M146 304 C 190 298 194 198 248 192 S 312 252 340 184" fill="none" stroke="' + p.accent + '" stroke-width="3.6" stroke-linecap="round"/>' +
        '<path d="M146 304 C 190 298 194 198 248 192 S 312 252 340 184 L 340 318 L 146 318 Z" fill="' + p.accent + '" opacity="0.13"/>' +
        '<path d="M132 148 V 318 H 346" fill="none" stroke="' + p.ink + '" stroke-opacity="0.32" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M132 286 H 126 M132 250 H 126 M132 214 H 126 M132 178 H 126" stroke="' + p.ink + '" stroke-opacity="0.32" stroke-width="1.6" stroke-linecap="round"/>' +
        '<text x="56" y="316" font-family="\'Newsreader\', Georgia, serif" font-size="176" font-weight="500" fill="' + p.accent + '">∫</text>' +
        '<text x="342" y="342" text-anchor="end" font-family="\'Karla\', sans-serif" font-weight="800" font-size="11" letter-spacing="1.5" fill="' + p.muted + '">CALCUL INTÉGRAL</text>';
    },
    matrix: function (p) {
      var nums = [["1", "2", "0"], ["0", "1", "3"], ["4", "0", "1"]];
      var rows = "";
      nums.forEach(function (row, r) {
        row.forEach(function (n, c) {
          rows += '<text x="' + (148 + c * 52) + '" y="' + (218 + r * 38) + '" text-anchor="middle" font-family="\'Newsreader\', Georgia, serif" font-weight="600" font-size="31" fill="' + p.ink + '">' + n + '</text>';
        });
      });
      return '<circle cx="200" cy="232" r="128" fill="none" stroke="' + p.ink + '" stroke-opacity="0.18" stroke-dasharray="3 8"/>' +
        '<circle cx="200" cy="232" r="100" fill="' + p.soft + '" opacity="0.55"/>' +
        '<path d="M114 158 H 92 V 310 H 114 M 286 158 H 308 V 310 H 286" fill="none" stroke="' + p.accent + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
        rows +
        '<text x="200" y="346" text-anchor="middle" font-family="\'Karla\', sans-serif" font-weight="800" font-size="11" letter-spacing="1.5" fill="' + p.muted + '">A · x = λx</text>';
    },
    dice: function (p) {
      return '' +
        '<g transform="rotate(-10 146 218)"><rect x="96" y="168" width="100" height="100" rx="22" fill="' + p.ink + '"/>' +
        '<circle cx="122" cy="194" r="8" fill="' + p.bg1 + '"/><circle cx="170" cy="194" r="8" fill="' + p.bg1 + '"/><circle cx="146" cy="218" r="8" fill="' + p.bg1 + '"/><circle cx="122" cy="242" r="8" fill="' + p.bg1 + '"/><circle cx="170" cy="242" r="8" fill="' + p.bg1 + '"/></g>' +
        '<g transform="rotate(12 258 266)"><rect x="208" y="216" width="100" height="100" rx="22" fill="' + p.accent + '"/>' +
        '<circle cx="234" cy="242" r="8" fill="' + p.bg2 + '"/><circle cx="282" cy="242" r="8" fill="' + p.bg2 + '"/><circle cx="234" cy="290" r="8" fill="' + p.bg2 + '"/><circle cx="282" cy="290" r="8" fill="' + p.bg2 + '"/></g>' +
        '<circle cx="76" cy="302" r="7" fill="' + p.accent2 + '"/><circle cx="326" cy="162" r="6" fill="' + p.accent2 + '"/><circle cx="82" cy="152" r="4" fill="' + p.accent + '"/>';
    },
    exam: function (p) {
      return '' +
        '<g transform="rotate(-4 200 244)">' +
        '<rect x="112" y="136" width="176" height="214" rx="12" fill="#F7FBFF"/>' +
        '<path d="M254 136 H 288 V 170 Z" fill="' + p.bg1 + '" opacity="0.22"/>' +
        '<rect x="130" y="162" width="86" height="10" rx="5" fill="' + p.bg1 + '"/>' +
        '<text x="130" y="194" font-family="\'Karla\', sans-serif" font-weight="800" font-size="9.5" letter-spacing="1.4" fill="' + p.bg1 + '">2008 — 2025</text>' +
        '<rect x="130" y="208" width="138" height="6" rx="3" fill="' + p.bg1 + '" opacity="0.3"/>' +
        '<rect x="130" y="224" width="116" height="6" rx="3" fill="' + p.bg1 + '" opacity="0.3"/>' +
        '<rect x="130" y="240" width="132" height="6" rx="3" fill="' + p.bg1 + '" opacity="0.3"/>' +
        '<rect x="130" y="256" width="92" height="6" rx="3" fill="' + p.bg1 + '" opacity="0.3"/>' +
        '<circle cx="256" cy="304" r="28" fill="' + p.bg1 + '"/><circle cx="256" cy="304" r="21" fill="none" stroke="' + p.accent + '" stroke-width="2.2"/>' +
        '<path d="m256 289 4.4 9 9.9 1.4-7.2 7 1.7 9.9-8.8-4.7-8.8 4.7 1.7-9.9-7.2-7 9.9-1.4Z" fill="' + p.accent + '"/>' +
        '</g>';
    },
    trajectories: function (p) {
      return '' +
        '<circle cx="234" cy="200" r="46" fill="' + p.soft + '" opacity="0.55" stroke="' + p.accent2 + '" stroke-opacity="0.55" stroke-dasharray="3 7"/>' +
        '<path d="M128 148 V 318 H 344" fill="none" stroke="' + p.ink + '" stroke-opacity="0.32" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M128 318 Q 234 78 340 318" fill="none" stroke="' + p.accent + '" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="0.5 10"/>' +
        '<path d="M162 334 H 172 M 192 334 H 202 M 222 334 H 232 M 252 334 H 262 M 282 334 H 292 M 312 334 H 322" stroke="' + p.ink + '" stroke-opacity="0.28" stroke-width="1.6" stroke-linecap="round"/>' +
        '<circle cx="191.6" cy="217.2" r="7" fill="' + p.accent2 + '"/><circle cx="276.4" cy="217.2" r="7" fill="' + p.accent2 + '"/>' +
        '<circle cx="234" cy="198" r="10" fill="' + p.accent + '"/>' +
        '<path d="M128 318 L 178 262" stroke="' + p.accent2 + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>' +
        '<path d="M170 267 L 182 258 L 179 272 Z" fill="' + p.accent2 + '"/>' +
        '<text x="134" y="160" font-family="\'Karla\', sans-serif" font-weight="700" font-size="12" fill="' + p.muted + '">y</text>' +
        '<text x="334" y="308" text-anchor="end" font-family="\'Karla\', sans-serif" font-weight="700" font-size="12" fill="' + p.muted + '">x</text>';
    },
    orbit: function (p) {
      var rings = [0, 60, 120].map(function (a) {
        return '<ellipse cx="200" cy="230" rx="126" ry="46" fill="none" stroke="' + p.accent2 + '" stroke-width="2.2" opacity="0.9" transform="rotate(' + a + ' 200 230)"/>';
      }).join("");
      return '<circle cx="200" cy="230" r="120" fill="none" stroke="' + p.ink + '" stroke-opacity="0.22" stroke-dasharray="2 8"/>' +
        rings +
        '<circle cx="326" cy="230" r="9" fill="' + p.accent + '"/><circle cx="263" cy="339" r="9" fill="' + p.ink + '"/><circle cx="263" cy="121" r="9" fill="' + p.ink + '"/><circle cx="74" cy="230" r="7" fill="' + p.accent2 + '"/>' +
        '<circle cx="200" cy="230" r="18" fill="' + p.accent + '"/><circle cx="195" cy="224" r="5" fill="#FFFFFF" opacity="0.35"/>';
    },
    mandala: function (p) {
      var petals = "";
      for (var k = 0; k < 8; k++) {
        petals += '<ellipse cx="200" cy="180" rx="12" ry="25" fill="' + p.accent + '" opacity="0.5" transform="rotate(' + (k * 45) + ' 200 232)"/>';
      }
      return '<circle cx="200" cy="232" r="112" fill="none" stroke="' + p.accent2 + '" stroke-opacity="0.45" stroke-width="1.5"/>' +
        '<circle cx="200" cy="232" r="100" fill="none" stroke="' + p.accent + '" stroke-opacity="0.38" stroke-width="1.2" stroke-dasharray="2 6"/>' +
        petals +
        '<rect x="126" y="158" width="148" height="148" fill="none" stroke="' + p.accent + '" stroke-width="2.4"/>' +
        '<rect x="126" y="158" width="148" height="148" fill="none" stroke="' + p.accent2 + '" stroke-width="2.2" transform="rotate(45 200 232)"/>' +
        '<circle cx="200" cy="232" r="64" fill="' + p.soft + '" fill-opacity="0.6" stroke="' + p.accent + '" stroke-width="2"/>' +
        '<circle cx="200" cy="232" r="30" fill="' + p.accent + '"/><circle cx="200" cy="232" r="10" fill="' + p.bg2 + '" opacity="0.82"/>';
    },
    arabesque: function (p) {
      return '<circle cx="200" cy="228" r="122" fill="none" stroke="' + p.accent2 + '" stroke-opacity="0.35" stroke-dasharray="2 7"/>' +
        '<path d="M120 334 V 236 C 120 178 158 140 200 112 C 242 140 280 178 280 236 V 334" fill="none" stroke="' + p.accent + '" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M138 334 V 240 C 138 192 168 160 200 136 C 232 160 262 192 262 240 V 334 Z" fill="' + p.soft + '" fill-opacity="0.7" stroke="' + p.accent2 + '" stroke-width="2"/>' +
        '<rect x="187" y="152" width="26" height="26" fill="none" stroke="' + p.accent2 + '" stroke-width="2" transform="rotate(45 200 165)"/>' +
        '<circle cx="200" cy="168" r="6" fill="' + p.accent + '"/>' +
        '<circle cx="196" cy="256" r="25" fill="' + p.accent + '"/><circle cx="207" cy="248" r="21" fill="' + p.soft + '"/>' +
        '<circle cx="76" cy="156" r="5" fill="' + p.accent + '"/><circle cx="326" cy="156" r="5" fill="' + p.accent2 + '"/><circle cx="74" cy="322" r="4" fill="' + p.accent2 + '"/><circle cx="328" cy="322" r="4" fill="' + p.accent + '"/>' +
        '<path d="M120 334 H 280" stroke="' + p.accent + '" stroke-width="3" stroke-linecap="round"/>';
    }
  };

  function coverHTML(book) {
    var c = book.cover || {};
    var p = PALETTES[c.palette] || PALETTES.azure;
    var uid = "cv" + (++coverSeq);
    var lvl = getLevel(book.level);
    var catLabel = categoryLabel(book.category);
    var lvlLabel = lvl ? lvl.label : levelLabel(book.level);
    var topLabel = (catLabel + " · " + lvlLabel).toUpperCase();
    var topSize = topLabel.length > 24 ? 8.6 : 9.6;
    var topLs = topLabel.length > 24 ? 1.2 : 1.5;
    var lines = (Array.isArray(c.lines) && c.lines.length) ? c.lines : [book.title];
    var ts = c.titleSize || 42;
    var lh = ts * 1.04;
    var rtl = !!c.rtl;
    var firstBase = (rtl ? 512 : 508) - (lines.length - 1) * lh;
    var noteY = firstBase - (rtl ? 84 : 46);
    var tx = rtl ? 368 : 34;
    var anchor = rtl ? "end" : "start";
    var num = ("0" + (book._index + 1)).slice(-2);
    var note = c.note || "";
    var noteSize = note.length > 28 ? 9.3 : 10.4;
    var noteLs = note.length > 28 ? 1.35 : 1.75;
    var motif = (MOTIFS[c.motif] || MOTIFS.code)(p);
    var dots = "";
    for (var r = 0; r < 3; r++) {
      for (var k = 0; k < 4; k++) {
        dots += '<circle cx="' + (34 + k * 11) + '" cy="' + (64 + r * 11) + '" r="1.3" fill="' + p.ink + '" opacity="0.24"/>';
      }
    }
    var titleFont = rtl
      ? "'Newsreader', 'Noto Naskh Arabic', 'Traditional Arabic', 'Scheherazade New', 'Segoe UI', Tahoma, serif"
      : "'Newsreader', Georgia, 'Times New Roman', serif";
    var titles = lines.map(function (line, i) {
      return '<text x="' + tx + '" y="' + (firstBase + i * lh).toFixed(1) + '" text-anchor="' + anchor + '">' + esc(line) + '</text>';
    }).join("");
    var dividerX = rtl ? 320 : 34;

    return '<svg class="cover-svg" viewBox="0 0 400 600" role="img" aria-label="Couverture de ' + esc(book.title) + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<linearGradient id="' + uid + 'g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + p.bg1 + '"/><stop offset="1" stop-color="' + p.bg2 + '"/></linearGradient>' +
        '<radialGradient id="' + uid + 'l" cx="0.18" cy="0.04" r="0.95"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/><stop offset="0.62" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="400" height="600" fill="url(#' + uid + 'g)"/>' +
      '<rect width="400" height="600" fill="url(#' + uid + 'l)"/>' +
      '<circle cx="338" cy="118" r="150" fill="' + p.accent + '" opacity="0.11"/>' +
      '<circle cx="40" cy="560" r="130" fill="' + p.accent2 + '" opacity="0.07"/>' +
      '<g>' + motif + '</g>' +
      dots +
      '<text x="34" y="46" font-family="\'Karla\', sans-serif" font-weight="800" font-size="' + topSize + '" letter-spacing="' + topLs + '" fill="' + p.muted + '">' + esc(topLabel) + '</text>' +
      '<text x="366" y="46" text-anchor="end" font-family="\'Karla\', sans-serif" font-weight="800" font-size="10" letter-spacing="1.6" fill="' + p.muted + '" opacity="0.85">N° ' + num + '</text>' +
      '<line x1="34" y1="58" x2="366" y2="58" stroke="' + p.ink + '" stroke-opacity="0.13" stroke-width="1"/>' +
      '<text x="' + tx + '" y="' + noteY.toFixed(1) + '" text-anchor="' + anchor + '" font-family="\'Karla\', sans-serif" font-weight="800" font-size="' + noteSize + '" letter-spacing="' + noteLs + '" fill="' + p.accent + '">' + esc(note) + '</text>' +
      '<g font-family="' + titleFont + '" font-weight="600" font-size="' + ts + '" fill="' + p.ink + '" letter-spacing="-0.6">' + titles + '</g>' +
      '<rect x="' + dividerX + '" y="528" width="46" height="3" rx="1.5" fill="' + p.accent + '"/>' +
      '<text x="34" y="557" font-family="\'Karla\', sans-serif" font-weight="700" font-size="14" fill="' + p.ink + '">' + esc(book.author) + '</text>' +
      '<text x="34" y="580" font-family="\'Karla\', sans-serif" font-weight="800" font-size="8.2" letter-spacing="1.55" fill="' + p.muted + '">' + esc(SITE.nameUpper || "LE RENDEZ-VOUS DU SAVOIR") + '</text>' +
      '<rect x="0" y="0" width="10" height="600" fill="#000000" opacity="0.17"/>' +
      '<rect x="10" y="0" width="2" height="600" fill="#FFFFFF" opacity="0.16"/>' +
    '</svg>';
  }

  /* ------------------------------------------------------------------------
     3. État de l'application, favoris & historique
     ------------------------------------------------------------------------ */
  function emptyFilters() {
    return { query: "", categories: [], levels: [], subjects: [], types: [], languages: [] };
  }

  var state = {
    route: "accueil",
    category: null,
    level: null,
    subject: null,
    subjectKey: "",
    subjectType: "all",
    filters: emptyFilters(),
    sort: "featured",
    view: "grid",
    visible: PAGE_SIZE,
    tab: "saved",
    favorites: [],
    history: [],
    modalId: null,
    readerId: null,
    filtersOpen: false,
    menuOpen: false,
    pendingAnchor: "",
    theme: "light",
    modalFocus: null,
    readerFocus: null
  };
  var els = {};
  var readerTimer = null;
  var scrollTicking = false;

  function loadFavorites() {
    var raw = store.get(STORAGE_KEYS.favorites, []);
    if (!Array.isArray(raw)) raw = [];
    var seen = {};
    state.favorites = raw.filter(function (id) {
      if (typeof id !== "string" || !bookById[id] || seen[id]) return false;
      seen[id] = true;
      return true;
    });
  }

  function saveFavorites() { store.set(STORAGE_KEYS.favorites, state.favorites); }
  function isFav(id) { return state.favorites.indexOf(id) !== -1; }

  function loadHistory() {
    var raw = store.get(STORAGE_KEYS.history, []);
    if (!Array.isArray(raw)) raw = [];
    var seen = {};
    state.history = raw.filter(function (entry) {
      if (!entry || typeof entry.id !== "string" || !bookById[entry.id] || seen[entry.id]) return false;
      seen[entry.id] = true;
      return true;
    }).map(function (entry) {
      return { id: entry.id, at: Number(entry.at) || Date.now() };
    }).sort(function (a, b) { return b.at - a.at; }).slice(0, MAX_HISTORY);
  }

  function saveHistory() { store.set(STORAGE_KEYS.history, state.history); }

  function recordHistory(id) {
    if (!bookById[id]) return;
    state.history = state.history.filter(function (entry) { return entry.id !== id; });
    state.history.unshift({ id: id, at: Date.now() });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
    saveHistory();
  }

  function relativeDate(ts) {
    var diff = Date.now() - ts;
    if (diff < 60000) return "à l'instant";
    var minutes = Math.floor(diff / 60000);
    if (minutes < 60) return "il y a " + minutes + " min";
    var hours = Math.floor(minutes / 60);
    if (hours < 24) return "il y a " + hours + " h";
    var days = Math.floor(hours / 24);
    if (days === 1) return "hier";
    if (days < 7) return "il y a " + days + " jours";
    try {
      return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return new Date(ts).toLocaleDateString();
    }
  }

  function favLabel(book, active) {
    return active
      ? "Retirer « " + book.title + " » des enregistrés"
      : "Enregistrer « " + book.title + " » dans mes lectures";
  }

  function favButtonHTML(book, cls) {
    var active = isFav(book.id);
    return '<button class="' + cls + (active ? " is-active" : "") + '" type="button" data-fav="' + esc(book.id) + '" aria-pressed="' + active + '" aria-label="' + esc(favLabel(book, active)) + '" title="' + (active ? "Retirer des enregistrés" : "Enregistrer dans mes lectures") + '">' + icon("heart") + '</button>';
  }

  function syncFavButtons(id) {
    var book = bookById[id];
    if (!book) return;
    var active = isFav(id);
    $$('[data-fav="' + id + '"]').forEach(function (btn) {
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      btn.setAttribute("aria-label", favLabel(book, active));
      btn.setAttribute("title", active ? "Retirer des enregistrés" : "Enregistrer dans mes lectures");
    });
  }

  function syncAllFavButtons() {
    $$("[data-fav]").forEach(function (btn) { syncFavButtons(btn.getAttribute("data-fav")); });
  }

  function updateFavBadge() {
    var count = state.favorites.length;
    [els.favCount, els.favCountMobile].forEach(function (badge) {
      if (!badge) return;
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });
  }

  function syncScrollLock() {
    var locked = !!(state.modalId || state.readerId || state.filtersOpen);
    document.body.classList.toggle("no-scroll", locked);
  }

  function toast(message, iconName) {
    if (!els.toastRegion) return;
    var node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = '<span class="toast-icon">' + icon(iconName || "check") + '</span><span>' + esc(message) + '</span>';
    while (els.toastRegion.children.length >= 3) {
      els.toastRegion.removeChild(els.toastRegion.firstChild);
    }
    els.toastRegion.appendChild(node);
    window.setTimeout(function () {
      node.classList.add("is-leaving");
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 320);
    }, 2800);
  }

  function toggleFavorite(id) {
    var book = bookById[id];
    if (!book) return;
    if (!isAuthenticated()) { gateRoute(accessTargetFromLocation(state.route)); return; }
    var idx = state.favorites.indexOf(id);
    var added = idx === -1;
    if (added) state.favorites.unshift(id);
    else state.favorites.splice(idx, 1);
    saveFavorites();
    syncFavButtons(id);
    updateFavBadge();
    if (state.route === "mes-lectures") renderLibrary();
    toast(added ? "« " + book.title + " » ajoutée à vos lectures." : "« " + book.title + " » retirée de vos lectures.", added ? "check" : "heart");
  }

  /* ------------------------------------------------------------------------
     4. Accueil & cartes de ressources
     ------------------------------------------------------------------------ */
  function bookCardHTML(book) {
    var cat = CATEGORIES[book.category] || { label: "" };
    var lvlLabel = levelLabel(book.level);
    return '<article class="book-card" data-book="' + esc(book.id) + '">' +
      '<div class="book-cover-wrap">' +
        '<button class="book-cover-btn" type="button" data-open-book="' + esc(book.id) + '" aria-label="Voir la fiche de ' + esc(book.title) + '">' + coverHTML(book) + '</button>' +
        (book.featured ? '<span class="book-ribbon">' + icon("star") + 'À la une</span>' : '') +
        favButtonHTML(book, "heart-btn") +
      '</div>' +
      '<div class="book-info">' +
        '<div class="book-top">' +
          '<span class="book-cat">' + esc(cat.label) + ' · ' + esc(lvlLabel) + '</span>' +
          '<span class="book-type-badge">' + esc(typeLabel(book.type)) + '</span>' +
        '</div>' +
        '<h3 class="book-title"><button type="button" data-open-book="' + esc(book.id) + '">' + esc(book.title) + '</button></h3>' +
        '<p class="book-author">' + esc(book.author) + '</p>' +
        '<div class="book-meta">' +
          '<span>' + icon("layers") + esc(subjectLabel(book.subject)) + '</span>' +
          '<span>' + icon("file-text") + book.pages + ' p.</span>' +
          '<span>' + icon("globe") + esc(book.language) + '</span>' +
        '</div>' +
        '<p class="book-desc">' + esc(book.description) + '</p>' +
        '<div class="book-actions-list">' +
          '<button class="btn btn-primary btn-sm" type="button" data-read="' + esc(book.id) + '">' + icon("book-open") + '<span>Lire en ligne</span></button>' +
          '<button class="btn btn-outline btn-sm" type="button" data-open-book="' + esc(book.id) + '">' + icon("info") + '<span>Fiche</span></button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderCategories() {
    els.categoryGrid.innerHTML = CATEGORY_KEYS.map(function (key) {
      var cat = CATEGORIES[key];
      var levels = levelsByCategory(key);
      var count = booksByCategory(key).length;
      return '<a class="category-card cat-' + esc(cat.accent || "blue") + '" href="#categorie/' + esc(key) + '" aria-label="Explorer la catégorie ' + esc(cat.label) + '">' +
        '<span class="category-watermark" aria-hidden="true">' + icon(cat.icon) + '</span>' +
        '<span class="category-card-top">' +
          '<span class="category-icon">' + icon(cat.icon) + '</span>' +
          '<span class="category-count">' + levels.length + ' ' + plural(levels.length, "niveau", "niveaux") + '</span>' +
        '</span>' +
        '<span class="category-card-body">' +
          '<span class="category-kicker">' + esc(cat.tagline) + '</span>' +
          '<span class="category-title">' + esc(cat.label) + '</span>' +
          '<span class="category-desc">' + esc(cat.description) + '</span>' +
          '<span class="category-levels-mini">' + levels.map(function (l) { return '<span>' + esc(l.label) + '</span>'; }).join("") + '</span>' +
        '</span>' +
        '<span class="category-card-foot"><span>' + count + ' ' + plural(count, "ressource disponible", "ressources disponibles") + '</span><span class="category-arrow">' + icon("arrow-right") + '</span></span>' +
      '</a>';
    }).join("");
  }

  function renderLevelsOverview() {
    els.levelsOverview.innerHTML = CATEGORY_KEYS.map(function (key) {
      var cat = CATEGORIES[key];
      var levels = levelsByCategory(key);
      var chips = levels.map(function (lvl) {
        var subjectsCount = resolveSubjects(lvl).length;
        return '<a class="level-chip" href="#niveau/' + esc(key) + '/' + esc(lvl.id) + '">' +
          '<span class="level-chip-label">' + esc(lvl.label) + '</span>' +
          '<span class="level-chip-meta">' + subjectsCount + ' ' + plural(subjectsCount, "matière", "matières") + '</span>' +
          icon("chevron-right") +
        '</a>';
      }).join("");
      return '<div class="levels-group">' +
        '<div class="levels-group-head">' +
          '<span class="levels-group-icon">' + icon(cat.icon) + '</span>' +
          '<span class="levels-group-title"><strong>' + esc(cat.label) + '</strong><span>' + levels.length + ' ' + plural(levels.length, "niveau", "niveaux") + '</span></span>' +
          '<a class="levels-group-link" href="#categorie/' + esc(key) + '" aria-label="Voir la catégorie ' + esc(cat.label) + '">' + icon("arrow-right") + '</a>' +
        '</div>' +
        '<div class="levels-group-list">' + chips + '</div>' +
      '</div>';
    }).join("");
  }

  function renderTypeGrid() {
    els.typeGrid.innerHTML = TYPE_KEYS.map(function (key) {
      var t = RESOURCE_TYPES[key];
      var count = BOOKS.filter(function (b) { return b.type === key; }).length;
      return '<a class="type-card" href="#catalogue" data-route="catalogue" data-reset="true" data-type="' + esc(key) + '" aria-label="Voir les ressources de type ' + esc(t.label) + '">' +
        '<span class="type-icon">' + icon(t.icon) + '</span>' +
        '<span class="type-body"><strong>' + esc(t.label) + '</strong><span>' + esc(t.tagline) + '</span></span>' +
        '<span class="type-foot"><span class="type-count">' + count + ' ' + plural(count, "ressource", "ressources") + '</span><span class="category-arrow">' + icon("arrow-right") + '</span></span>' +
      '</a>';
    }).join("");
  }

  function renderHeroStage() {
    var picks = BOOKS.filter(function (b) { return b.featured; });
    var main = picks[0] || BOOKS[0];
    var mid = picks[1] || BOOKS[1] || main;
    var back = picks[2] || BOOKS[2] || mid;
    if (!main || !els.heroBookMain) return;
    els.heroBookMain.innerHTML = coverHTML(main);
    els.heroBookMid.innerHTML = coverHTML(mid);
    els.heroBookBack.innerHTML = coverHTML(back);
    els.heroBookMain.setAttribute("data-hero-id", main.id);
    els.heroBookMain.setAttribute("aria-label", "Découvrir la ressource « " + main.title + " »");
    els.heroBookMain.setAttribute("title", main.title);
  }

  function renderFeatured() {
    var picks = sortFeaturedFirst(BOOKS.filter(function (b) { return b.featured; })).slice(0, 4);
    els.featuredGrid.innerHTML = picks.map(bookCardHTML).join("");
  }

  function renderStats() {
    var totalPages = BOOKS.reduce(function (sum, b) { return sum + (Number(b.pages) || 0); }, 0);
    if (els.statBooks) els.statBooks.textContent = String(BOOKS.length);
    if (els.statLevels) els.statLevels.textContent = String(LEVELS.length);
    if (els.statSubjects) els.statSubjects.textContent = String(SUBJECT_KEYS.length);
    if (els.catalogHeroCount) els.catalogHeroCount.textContent = BOOKS.length + " " + plural(BOOKS.length, "ressource", "ressources");
    if (els.aboutBooksCount) els.aboutBooksCount.textContent = String(BOOKS.length);
    if (els.aboutPagesCount) els.aboutPagesCount.textContent = formatNumber(totalPages);
    if (els.aboutCategoriesCount) els.aboutCategoriesCount.textContent = String(CATEGORY_KEYS.length);
    if (els.aboutLevelsCount) els.aboutLevelsCount.textContent = String(LEVELS.length);
  }

  /* ------------------------------------------------------------------------
     5. Catalogue : recherche, 5 filtres, tri & pagination
     ------------------------------------------------------------------------ */
  function filterOptionHTML(kind, value, label, count) {
    return '<label class="filter-option' + (count === 0 ? " is-empty" : "") + '">' +
      '<input type="checkbox" data-filter="' + esc(kind) + '" value="' + esc(value) + '">' +
      '<span class="checkbox-ui" aria-hidden="true"></span>' +
      '<span class="filter-label">' + esc(label) + '</span>' +
      '<span class="filter-count">' + count + '</span>' +
    '</label>';
  }

  function buildFilterOptions() {
    els.filterCategories.innerHTML = CATEGORY_KEYS.map(function (key) {
      return filterOptionHTML("categories", key, CATEGORIES[key].label, booksByCategory(key).length);
    }).join("");

    els.filterLevels.innerHTML = LEVELS.map(function (lvl) {
      return filterOptionHTML("levels", lvl.id, lvl.label + " · " + categoryLabel(lvl.category), booksForLevel(lvl.id).length);
    }).join("");

    els.filterSubjects.innerHTML = SUBJECT_KEYS.map(function (key) {
      var count = BOOKS.filter(function (b) { return b.subject === key; }).length;
      return filterOptionHTML("subjects", key, subjectLabel(key), count);
    }).join("");

    els.filterTypes.innerHTML = TYPE_KEYS.map(function (key) {
      var count = BOOKS.filter(function (b) { return b.type === key; }).length;
      return filterOptionHTML("types", key, typeLabel(key), count);
    }).join("");

    els.filterLanguages.innerHTML = LANGUAGES.map(function (lang) {
      var count = BOOKS.filter(function (b) { return b.language === lang; }).length;
      return filterOptionHTML("languages", lang, lang, count);
    }).join("");
  }

  function syncFilterInputs() {
    $$("input[data-filter]", els.filtersPanel).forEach(function (input) {
      var kind = input.getAttribute("data-filter");
      input.checked = state.filters[kind].indexOf(input.value) !== -1;
    });
  }

  function getFilteredBooks() {
    var tokens = norm(state.filters.query).split(" ").filter(Boolean);
    var list = BOOKS.filter(function (book) {
      if (state.filters.categories.length && state.filters.categories.indexOf(book.category) === -1) return false;
      if (state.filters.levels.length && state.filters.levels.indexOf(book.level) === -1) return false;
      if (state.filters.subjects.length && state.filters.subjects.indexOf(book.subject) === -1) return false;
      if (state.filters.types.length && state.filters.types.indexOf(book.type) === -1) return false;
      if (state.filters.languages.length && state.filters.languages.indexOf(book.language) === -1) return false;
      if (tokens.length) {
        var hay = searchIndex[book.id] || "";
        for (var i = 0; i < tokens.length; i++) {
          if (hay.indexOf(tokens[i]) === -1) return false;
        }
      }
      return true;
    });

    var sorted = list.slice();
    switch (state.sort) {
      case "title-asc":
        sorted.sort(function (a, b) { return a.title.localeCompare(b.title, "fr", { sensitivity: "base" }) || a._index - b._index; });
        break;
      case "author-asc":
        sorted.sort(function (a, b) { return a.author.localeCompare(b.author, "fr", { sensitivity: "base" }) || a._index - b._index; });
        break;
      case "pages-desc":
        sorted.sort(function (a, b) { return (b.pages - a.pages) || a._index - b._index; });
        break;
      case "pages-asc":
        sorted.sort(function (a, b) { return (a.pages - b.pages) || a._index - b._index; });
        break;
      default:
        sorted = sortFeaturedFirst(sorted);
    }
    return sorted;
  }

  function activeFilterCount() {
    return state.filters.categories.length + state.filters.levels.length + state.filters.subjects.length +
      state.filters.types.length + state.filters.languages.length;
  }

  function chipHTML(kind, value, label) {
    return '<span class="filter-chip">' + esc(label) +
      '<button type="button" data-remove-filter="' + esc(kind) + ':' + esc(value) + '" aria-label="Retirer le filtre ' + esc(label) + '">' + icon("x") + '</button></span>';
  }

  function renderActiveChips() {
    var chips = [];
    state.filters.categories.forEach(function (key) {
      if (CATEGORIES[key]) chips.push(chipHTML("categories", key, CATEGORIES[key].label));
    });
    state.filters.levels.forEach(function (id) {
      chips.push(chipHTML("levels", id, levelLabel(id)));
    });
    state.filters.subjects.forEach(function (id) {
      chips.push(chipHTML("subjects", id, subjectLabel(id)));
    });
    state.filters.types.forEach(function (id) {
      chips.push(chipHTML("types", id, typeLabel(id)));
    });
    state.filters.languages.forEach(function (lang) {
      chips.push(chipHTML("languages", lang, lang));
    });
    var query = state.filters.query.trim();
    if (query) chips.push(chipHTML("query", "", "Recherche : « " + query + " »"));

    if (!chips.length) {
      els.activeChips.hidden = true;
      els.activeChips.innerHTML = "";
      return;
    }
    els.activeChips.hidden = false;
    els.activeChips.innerHTML = chips.join("") + '<button class="chips-clear" type="button" data-reset-filters>Tout effacer</button>';
  }

  function renderCatalog() {
    if (!els.catalogGrid) return;
    var results = getFilteredBooks();
    var total = results.length;
    var selected = activeFilterCount();

    els.activeFilterCount.hidden = selected === 0;
    els.activeFilterCount.textContent = String(selected);
    els.resultsCount.innerHTML = '<strong>' + total + '</strong> ' + plural(total, "ressource", "ressources");

    renderActiveChips();

    els.catalogGrid.classList.toggle("books-grid", state.view === "grid");
    els.catalogGrid.classList.toggle("books-list", state.view === "list");

    if (!total) {
      els.catalogGrid.innerHTML = "";
      els.catalogGrid.hidden = true;
      els.catalogEmpty.hidden = false;
      els.loadMoreWrap.hidden = true;
      return;
    }

    els.catalogEmpty.hidden = true;
    els.catalogGrid.hidden = false;
    var shown = Math.min(state.visible, total);
    els.catalogGrid.innerHTML = results.slice(0, shown).map(bookCardHTML).join("");
    if (total > state.visible) {
      els.loadMoreWrap.hidden = false;
      els.loadMoreInfo.textContent = "Vous avez parcouru " + shown + " " + plural(shown, "ressource", "ressources") + " sur " + total + ".";
      els.loadMoreBtn.hidden = false;
    } else {
      els.loadMoreWrap.hidden = true;
    }
  }

  function resetCatalogFilters() {
    state.filters = emptyFilters();
    state.visible = PAGE_SIZE;
    if (els.catalogSearchInput) els.catalogSearchInput.value = "";
    syncFilterInputs();
    renderCatalog();
  }

  function findSubjectByLabel(query) {
    var nq = norm(query);
    if (!nq) return null;
    for (var i = 0; i < SUBJECT_KEYS.length; i++) {
      var key = SUBJECT_KEYS[i];
      if (norm(subjectLabel(key)) === nq) return key;
      var aliases = norm(SUBJECT_ALIASES[key] || "").split(" ").filter(Boolean);
      if (aliases.indexOf(nq) !== -1) return key;
    }
    return null;
  }

  function findTypeByLabel(query) {
    var nq = norm(query);
    if (!nq) return null;
    for (var i = 0; i < TYPE_KEYS.length; i++) {
      if (norm(typeLabel(TYPE_KEYS[i])) === nq) return TYPE_KEYS[i];
    }
    return null;
  }

  function findLevelByLabel(query) {
    var nq = norm(query);
    if (!nq) return null;
    for (var i = 0; i < LEVELS.length; i++) {
      if (norm(LEVELS[i].label) === nq || norm(LEVELS[i].id) === nq) return LEVELS[i].id;
    }
    return null;
  }

  function findCategoryByLabel(query) {
    var nq = norm(query);
    if (!nq) return null;
    for (var i = 0; i < CATEGORY_KEYS.length; i++) {
      if (norm(CATEGORIES[CATEGORY_KEYS[i]].label) === nq) return CATEGORY_KEYS[i];
    }
    return null;
  }

  /* Recherche rapide (héros, tags) : un mot exact de la taxonomie devient un
     filtre ; sinon c'est une recherche plein texte. */
  function applyQuickSearch(query) {
    query = String(query == null ? "" : query).trim();
    state.filters = emptyFilters();
    var subj = findSubjectByLabel(query);
    var type = subj ? null : findTypeByLabel(query);
    var lvl = (subj || type) ? null : findLevelByLabel(query);
    var cat = (subj || type || lvl) ? null : findCategoryByLabel(query);
    if (subj) state.filters.subjects = [subj];
    else if (type) state.filters.types = [type];
    else if (lvl) state.filters.levels = [lvl];
    else if (cat) state.filters.categories = [cat];
    else state.filters.query = query;
    state.visible = PAGE_SIZE;
    if (els.catalogSearchInput) els.catalogSearchInput.value = state.filters.query;
    syncFilterInputs();
    renderCatalog();
  }

  function applySingleFilter(kind, value, exclusive) {
    if (exclusive) state.filters = emptyFilters();
    if (!Array.isArray(state.filters[kind])) return;
    if (state.filters[kind].indexOf(value) === -1) state.filters[kind].push(value);
    state.visible = PAGE_SIZE;
    if (els.catalogSearchInput) els.catalogSearchInput.value = state.filters.query;
    syncFilterInputs();
    renderCatalog();
  }

  function removeFilterToken(token) {
    var sep = token.indexOf(":");
    if (sep === -1) return;
    var kind = token.slice(0, sep);
    var value = token.slice(sep + 1);
    if (kind === "query") {
      state.filters.query = "";
      if (els.catalogSearchInput) els.catalogSearchInput.value = "";
    } else if (Array.isArray(state.filters[kind])) {
      state.filters[kind] = state.filters[kind].filter(function (item) { return item !== value; });
    }
    state.visible = PAGE_SIZE;
    syncFilterInputs();
    renderCatalog();
  }

  /* ------------------------------------------------------------------------
     6. Parcours : catégorie → niveau → matière → ressources
     ------------------------------------------------------------------------ */
  function breadcrumbHTML(items) {
    return items.map(function (item, i) {
      var sep = i > 0 ? icon("chevron-right") : "";
      if (item.href) {
        return sep + '<a href="' + esc(item.href) + '">' + esc(item.label) + '</a>';
      }
      return sep + '<span aria-current="page">' + esc(item.label) + '</span>';
    }).join("");
  }

  /* --- 6a. Page catégorie : les niveaux de la catégorie --- */
  function levelCardHTML(catId, lvl) {
    var cat = CATEGORIES[catId] || { icon: "layers" };
    var subjects = resolveSubjects(lvl);
    var count = booksForLevel(lvl.id).length;
    var mini = subjects.slice(0, 4).map(function (id) {
      return '<span>' + esc(subjectLabel(id)) + '</span>';
    }).join("");
    if (subjects.length > 4) mini += '<span>+' + (subjects.length - 4) + '</span>';
    return '<a class="level-card" href="#niveau/' + esc(catId) + '/' + esc(lvl.id) + '" aria-label="' + esc(lvl.label) + ' — ' + subjects.length + ' ' + plural(subjects.length, "matière", "matières") + '">' +
      '<div class="level-card-head">' +
        '<span class="level-icon">' + icon(cat.icon || "layers") + '</span>' +
        '<span class="category-arrow">' + icon("arrow-right") + '</span>' +
      '</div>' +
      '<span class="level-name">' + esc(lvl.label) + '</span>' +
      (lvl.tagline ? '<span class="level-tagline">' + esc(lvl.tagline) + '</span>' : '') +
      '<span class="level-subjects-mini">' + mini + '</span>' +
      '<span class="level-foot"><span>' + subjects.length + ' ' + plural(subjects.length, "matière", "matières") + '</span><span>' + count + ' ' + plural(count, "ressource", "ressources") + '</span></span>' +
    '</a>';
  }

  function renderCategoryPage(catId) {
    var cat = CATEGORIES[catId];
    if (!cat) return;
    var levels = levelsByCategory(catId);
    var resources = sortFeaturedFirst(booksByCategory(catId));

    els.categoryBreadcrumb.innerHTML = breadcrumbHTML([
      { label: "Accueil", href: "#accueil" },
      { label: cat.label }
    ]);
    els.categoryEyebrow.textContent = "Parcours · Catégorie";
    els.categoryTitle.textContent = cat.label;
    els.categoryLead.textContent = cat.description + " Choisissez un niveau pour découvrir les matières et les ressources correspondantes.";
    els.categoryBadgeIcon.innerHTML = icon(cat.icon || "layers");
    els.categoryBadgeTitle.textContent = levels.length + " " + plural(levels.length, "niveau", "niveaux");
    els.categoryBadgeText.textContent = resources.length + " " + plural(resources.length, "ressource disponible", "ressources disponibles");
    els.categoryLevelsLead.textContent = cat.tagline + " : sélectionnez la classe pour découvrir les matières et les ressources correspondantes.";
    els.categoryLevels.innerHTML = levels.map(function (lvl) { return levelCardHTML(catId, lvl); }).join("");

    if (resources.length) {
      els.categoryResourcesSection.hidden = false;
      els.categoryResources.innerHTML = resources.slice(0, 8).map(bookCardHTML).join("");
      els.categoryCatalogLink.setAttribute("data-category", catId);
      els.categoryCatalogLink.innerHTML = (resources.length === 1 ? "Voir la ressource dans le catalogue" : "Voir les " + resources.length + " ressources dans le catalogue") + icon("arrow-right");
    } else {
      els.categoryResourcesSection.hidden = true;
      els.categoryResources.innerHTML = "";
      els.categoryCatalogLink.setAttribute("data-category", "");
    }
  }

  /* --- 6b. Page niveau : les matières du niveau --- */
  function subjectCardHTML(catId, levelId, subjectId) {
    var subj = SUBJECTS[subjectId] || { label: subjectId, icon: "folder", description: "" };
    var books = sortFeaturedFirst(booksForSubject(levelId, subjectId));
    var count = books.length;
    var types = unique(books.map(function (b) { return b.type; })).filter(function (t) { return !!RESOURCE_TYPES[t]; });
    var typesHTML = types.length
      ? '<span class="subject-types">' + types.map(function (t) { return '<span>' + esc(typeLabel(t)) + '</span>'; }).join("") + '</span>'
      : '<span class="subject-types is-empty"><span>Aucune ressource pour le moment</span></span>';
    return '<a class="subject-card' + (count ? " has-resources" : "") + '" href="#matiere/' + esc(catId) + '/' + esc(levelId) + '/' + esc(subjectId) + '" aria-label="' + esc(subj.label) + ' en ' + esc(levelLabel(levelId)) + ' — ' + count + ' ' + plural(count, "ressource", "ressources") + '">' +
      '<div class="subject-card-top">' +
        '<span class="subject-icon">' + icon(subj.icon || "folder") + '</span>' +
        '<span class="subject-count">' + count + ' ' + plural(count, "ressource", "ressources") + '</span>' +
      '</div>' +
      '<span class="subject-name">' + esc(subj.label) + '</span>' +
      (subj.description ? '<p class="subject-desc">' + esc(subj.description) + '</p>' : '') +
      typesHTML +
      '<span class="subject-foot"><span>' + (count ? "Voir les ressources" : "Découvrir la matière") + '</span><span class="category-arrow">' + icon("arrow-right") + '</span></span>' +
    '</a>';
  }

  function renderLevelPage(catId, levelId) {
    var cat = CATEGORIES[catId];
    var lvl = getLevel(levelId);
    if (!cat || !lvl) return;
    var subjects = resolveSubjects(lvl);
    var resources = sortFeaturedFirst(booksForLevel(levelId));

    els.levelBreadcrumb.innerHTML = breadcrumbHTML([
      { label: "Accueil", href: "#accueil" },
      { label: cat.label, href: "#categorie/" + catId },
      { label: lvl.label }
    ]);
    els.levelEyebrow.textContent = cat.label + " · Niveau";
    els.levelTitle.textContent = lvl.label;
    els.levelLead.textContent = (lvl.tagline ? lvl.tagline + " : " : "") + "choisissez une matière pour découvrir ses cours, exercices, corrigés, devoirs, compositions et documents pédagogiques.";
    els.levelBadgeTitle.textContent = subjects.length + " " + plural(subjects.length, "matière", "matières");
    els.levelBadgeText.textContent = resources.length
      ? resources.length + " " + plural(resources.length, "ressource disponible", "ressources disponibles")
      : "à explorer";

    if (Array.isArray(lvl.excludeSubjects) && lvl.excludeSubjects.length) {
      var names = lvl.excludeSubjects.map(subjectLabel);
      var many = names.length > 1;
      els.levelExcludeNote.hidden = false;
      els.levelExcludeNote.innerHTML = icon("info") + '<span>' + esc(names.join(", ")) +
        (many ? " ne sont pas enseignées" : " n'est pas enseignée") + " en " + esc(lvl.label) + " : " +
        (many ? "elles sont introduites" : "elle est introduite") + " à partir de la Quatrième.</span>";
    } else {
      els.levelExcludeNote.hidden = true;
      els.levelExcludeNote.innerHTML = "";
    }

    els.levelSubjects.innerHTML = subjects.map(function (id) { return subjectCardHTML(catId, levelId, id); }).join("");

    if (resources.length) {
      els.levelResourcesSection.hidden = false;
      els.levelResources.innerHTML = resources.slice(0, 8).map(bookCardHTML).join("");
      els.levelCatalogLink.setAttribute("data-level", levelId);
      els.levelCatalogLink.innerHTML = (resources.length === 1 ? "Voir la ressource dans le catalogue" : "Voir les " + resources.length + " ressources dans le catalogue") + icon("arrow-right");
    } else {
      els.levelResourcesSection.hidden = true;
      els.levelResources.innerHTML = "";
      els.levelCatalogLink.setAttribute("data-level", "");
    }
  }

  /* --- 6c. Page matière : les ressources, filtrées par type --- */
  function subjectPillHTML(typeKey, label, iconName, count, active) {
    return '<button class="type-pill' + (active ? " is-active" : "") + (count === 0 ? " has-zero" : "") + '" type="button" role="tab" aria-selected="' + (active ? "true" : "false") + '" data-subject-type="' + esc(typeKey) + '">' +
      icon(iconName) + esc(label) + ' <span class="type-pill-count">' + count + '</span></button>';
  }

  function renderSubjectResults(books) {
    var all = books ? sortFeaturedFirst(books) : sortFeaturedFirst(booksForSubject(state.level, state.subject));
    var active = state.subjectType || "all";
    if (active !== "all" && (!RESOURCE_TYPES[active] || TYPE_KEYS.indexOf(active) === -1)) active = state.subjectType = "all";

    var pills = subjectPillHTML("all", "Toutes", "layers", all.length, active === "all");
    TYPE_KEYS.forEach(function (key) {
      var t = RESOURCE_TYPES[key];
      var count = all.filter(function (b) { return b.type === key; }).length;
      pills += subjectPillHTML(key, t.label, t.icon || "folder", count, active === key);
    });
    els.subjectTypeTabs.innerHTML = pills;

    var filtered = active === "all" ? all : all.filter(function (b) { return b.type === active; });
    els.subjectResultsCount.innerHTML = '<strong>' + filtered.length + '</strong> ' + plural(filtered.length, "ressource", "ressources") +
      (active === "all" ? "" : " · " + esc(typeLabel(active)));

    if (!filtered.length) {
      els.subjectResources.innerHTML = "";
      els.subjectResources.hidden = true;
      els.subjectEmpty.hidden = false;
      if (!all.length) {
        els.subjectEmptyTitle.textContent = "Ressources en préparation";
        els.subjectEmptyText.textContent = "Les ressources de " + subjectLabel(state.subject) + " en " + levelLabel(state.level) + " seront ajoutées progressivement. En attendant, explorez les autres matières de la classe ou le catalogue.";
        els.subjectShowAll.hidden = true;
      } else {
        els.subjectEmptyTitle.textContent = "Aucune ressource de ce type";
        els.subjectEmptyText.textContent = "Il n'y a pas encore de « " + typeLabel(active) + " » dans cette matière. Affichez toutes les ressources ou choisissez un autre type.";
        els.subjectShowAll.hidden = false;
      }
      return;
    }

    els.subjectEmpty.hidden = true;
    els.subjectResources.hidden = false;
    els.subjectResources.innerHTML = filtered.map(bookCardHTML).join("");
  }

  function renderSubjectPage(catId, levelId, subjectId) {
    var cat = CATEGORIES[catId];
    var lvl = getLevel(levelId);
    var subj = SUBJECTS[subjectId];
    if (!cat || !lvl || !subj) return;

    var key = catId + "/" + levelId + "/" + subjectId;
    if (state.subjectKey !== key) {
      state.subjectKey = key;
      state.subjectType = "all";
    }

    var books = sortFeaturedFirst(booksForSubject(levelId, subjectId));
    var subjects = resolveSubjects(lvl);

    els.subjectBreadcrumb.innerHTML = breadcrumbHTML([
      { label: "Accueil", href: "#accueil" },
      { label: cat.label, href: "#categorie/" + catId },
      { label: lvl.label, href: "#niveau/" + catId + "/" + levelId },
      { label: subj.label }
    ]);
    els.subjectEyebrow.textContent = cat.label + " · " + lvl.label;
    els.subjectTitle.textContent = subj.label;
    els.subjectLead.textContent = (subj.description ? subj.description + " " : "") +
      "Retrouvez ici les cours, exercices, corrigés, devoirs, compositions et documents pédagogiques de " + lvl.label + ", classés par type de ressource.";
    els.subjectBadgeTitle.textContent = books.length + " " + plural(books.length, "ressource", "ressources");
    els.subjectBadgeText.textContent = books.length ? "dans cette matière" : "à venir dans cette matière";

    renderSubjectResults(books);

    if (subjects.length > 1) {
      els.subjectSiblings.hidden = false;
      els.subjectSiblings.innerHTML = '<p class="siblings-title">Autres matières en ' + esc(lvl.label) + '</p><div class="siblings-list">' +
        subjects.map(function (id) {
          var s = SUBJECTS[id];
          var count = booksForSubject(levelId, id).length;
          var current = id === subjectId;
          return '<a class="sibling-link' + (current ? " is-current" : "") + '" href="#matiere/' + esc(catId) + '/' + esc(levelId) + '/' + esc(id) + '"' + (current ? ' aria-current="page"' : "") + '>' +
            icon(s.icon || "folder") + esc(s.label) + ' <small>' + count + '</small></a>';
        }).join("") + '</div>';
    } else {
      els.subjectSiblings.hidden = true;
      els.subjectSiblings.innerHTML = "";
    }
  }

  /* ------------------------------------------------------------------------
     7. Mes lectures : favoris & historique
     ------------------------------------------------------------------------ */
  function applyLibraryTab() {
    $$(".library-tab").forEach(function (tab) {
      var active = tab.getAttribute("data-tab") === state.tab;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.setAttribute("tabindex", active ? "0" : "-1");
    });
    els.librarySaved.hidden = state.tab !== "saved";
    els.libraryHistory.hidden = state.tab !== "history";
  }

  function historyItemHTML(entry) {
    var b = bookById[entry.id];
    if (!b) return "";
    var cat = CATEGORIES[b.category] || { label: "" };
    return '<article class="history-item">' +
      '<button class="history-cover" type="button" data-open-book="' + esc(b.id) + '" aria-label="Voir la fiche de ' + esc(b.title) + '">' + coverHTML(b) + '</button>' +
      '<div class="history-info">' +
        '<span class="book-cat">' + esc(cat.label) + ' · ' + esc(levelLabel(b.level)) + ' · ' + esc(typeLabel(b.type)) + '</span>' +
        '<h3>' + esc(b.title) + '</h3>' +
        '<p>' + esc(b.author) + ' <span class="history-date">' + icon("clock") + relativeDate(entry.at) + '</span></p>' +
      '</div>' +
      '<div class="history-actions">' +
        '<button class="btn btn-primary btn-sm" type="button" data-read="' + esc(b.id) + '" aria-label="Reprendre la lecture de ' + esc(b.title) + '">' + icon("book-open") + '<span class="hide-xs">Reprendre</span></button>' +
        '<button class="icon-btn icon-btn-sm" type="button" data-open-book="' + esc(b.id) + '" aria-label="Voir la fiche de ' + esc(b.title) + '" title="Voir la fiche">' + icon("info") + '</button>' +
        '<button class="icon-btn icon-btn-sm" type="button" data-history-remove="' + esc(b.id) + '" aria-label="Retirer ' + esc(b.title) + ' de l\'historique" title="Retirer de l\'historique">' + icon("x") + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderLibrary() {
    if (!els.libraryStats) return;
    var saved = state.favorites.map(function (id) { return bookById[id]; }).filter(Boolean);
    var historyItems = state.history.filter(function (entry) { return !!bookById[entry.id]; });
    var explored = {};
    saved.forEach(function (b) { explored[b.category] = true; });
    historyItems.forEach(function (entry) { explored[bookById[entry.id].category] = true; });
    var exploredCount = Object.keys(explored).length;

    els.libraryStats.innerHTML =
      '<div class="library-stat"><span class="library-stat-icon">' + icon("heart") + '</span><div><strong>' + saved.length + '</strong><span>' + plural(saved.length, "ressource enregistrée", "ressources enregistrées") + '</span></div></div>' +
      '<div class="library-stat"><span class="library-stat-icon">' + icon("clock") + '</span><div><strong>' + historyItems.length + '</strong><span>' + plural(historyItems.length, "lecture récente", "lectures récentes") + '</span></div></div>' +
      '<div class="library-stat"><span class="library-stat-icon">' + icon("sparkles") + '</span><div><strong>' + exploredCount + '</strong><span>' + plural(exploredCount, "catégorie explorée", "catégories explorées") + '</span></div></div>';

    els.tabSavedCount.textContent = String(saved.length);
    els.tabHistoryCount.textContent = String(historyItems.length);

    if (!saved.length) {
      els.librarySaved.innerHTML = '<div class="empty-state">' +
        '<span class="empty-icon">' + icon("bookmark") + '</span>' +
        '<h3>Votre étagère est encore vide</h3>' +
        '<p>Parcourez le catalogue et touchez le cœur d\'une ressource pour la retrouver ici, bien au chaud.</p>' +
        '<button class="btn btn-primary" type="button" data-route="catalogue" data-reset="true">Explorer le catalogue ' + icon("arrow-right") + '</button>' +
      '</div>';
    } else {
      els.librarySaved.innerHTML = '<div class="books-grid">' + saved.map(bookCardHTML).join("") + '</div>' +
        '<p class="library-note">' + icon("shield") + ' Vos favoris sont enregistrés uniquement dans ce navigateur.</p>';
    }

    if (!historyItems.length) {
      els.libraryHistory.innerHTML = '<div class="empty-state">' +
        '<span class="empty-icon">' + icon("clock") + '</span>' +
        '<h3>Aucune lecture pour l\'instant</h3>' +
        '<p>Ouvrez une ressource en ligne : elle apparaîtra ici pour que vous puissiez la reprendre en un clic.</p>' +
        '<button class="btn btn-primary" type="button" data-route="catalogue" data-reset="true">Choisir une ressource ' + icon("arrow-right") + '</button>' +
      '</div>';
    } else {
      els.libraryHistory.innerHTML = '<div class="history-head"><p>Vos dernières lectures, de la plus récente à la plus ancienne.</p>' +
        '<button class="link-btn danger" type="button" data-clear-history>' + icon("trash") + ' Effacer l\'historique</button></div>' +
        '<div class="history-list">' + historyItems.map(historyItemHTML).join("") + '</div>';
    }

    applyLibraryTab();
  }

  function removeHistoryEntry(id) {
    var before = state.history.length;
    state.history = state.history.filter(function (entry) { return entry.id !== id; });
    if (state.history.length === before) return;
    saveHistory();
    renderLibrary();
    toast("Lecture retirée de l'historique.", "check");
  }

  function clearHistory() {
    state.history = [];
    saveHistory();
    renderLibrary();
    toast("Historique de lecture effacé.", "check");
  }

  /* ------------------------------------------------------------------------
     8. Fiche ressource (modale)
     ------------------------------------------------------------------------ */
  function fileName(path) {
    return String(path || "").split("/").pop();
  }

  /* Ressources liées : même matière + même niveau, puis même matière,
     puis même niveau, puis même catégorie, puis les ressources à la une. */
  function getRelated(book) {
    var result = [];
    var used = {};
    used[book.id] = true;
    function add(list) {
      for (var i = 0; i < list.length && result.length < 3; i++) {
        if (!used[list[i].id]) {
          used[list[i].id] = true;
          result.push(list[i]);
        }
      }
    }
    add(sortFeaturedFirst(BOOKS.filter(function (b) { return b.subject === book.subject && b.level === book.level; })));
    add(sortFeaturedFirst(BOOKS.filter(function (b) { return b.subject === book.subject; })));
    add(sortFeaturedFirst(BOOKS.filter(function (b) { return b.level === book.level; })));
    add(sortFeaturedFirst(BOOKS.filter(function (b) { return b.category === book.category; })));
    add(sortFeaturedFirst(BOOKS.filter(function (b) { return b.featured; }).concat(BOOKS)));
    return result;
  }

  function relatedCardHTML(book) {
    return '<button class="related-card" type="button" data-open-book="' + esc(book.id) + '">' +
      '<span class="related-cover">' + coverHTML(book) + '</span>' +
      '<span class="related-text"><small>' + esc(levelLabel(book.level)) + ' · ' + esc(subjectLabel(book.subject)) + '</small><strong>' + esc(book.title) + '</strong></span>' +
    '</button>';
  }

  function modalHTML(book) {
    var catLbl = categoryLabel(book.category);
    var lvlLbl = levelLabel(book.level);
    var subjLbl = subjectLabel(book.subject);
    var fav = isFav(book.id);
    var authorMeta = [book.source, book.year].filter(Boolean).join(" · ");
    var related = getRelated(book);
    var tags = (book.tags || []).map(function (tag) { return '<span class="tag-pill">' + esc(tag) + '</span>'; }).join("");

    return '<div class="modal-book">' +
      '<div class="modal-cover-col">' +
        '<div class="modal-cover">' + coverHTML(book) + '</div>' +
        '<div class="modal-quick">' +
          '<div><span>Pages</span><strong>' + esc(book.pages) + '</strong></div>' +
          '<div><span>Langue</span><strong>' + esc(book.language) + '</strong></div>' +
          '<div><span>Niveau</span><strong>' + esc(lvlLbl) + '</strong></div>' +
          '<div><span>Type</span><strong>' + esc(typeLabel(book.type)) + '</strong></div>' +
        '</div>' +
      '</div>' +
      '<div class="modal-body">' +
        '<p class="eyebrow">' + esc(catLbl) + ' · ' + esc(lvlLbl) + ' · ' + esc(subjLbl) + '</p>' +
        '<h2 id="modalTitle">' + esc(book.title) + '</h2>' +
        (book.subtitle ? '<p class="modal-subtitle">' + esc(book.subtitle) + '</p>' : '') +
        '<p class="modal-author">par <strong>' + esc(book.author) + '</strong>' + (authorMeta ? ' · ' + esc(authorMeta) : '') + (book.size ? ' · PDF ' + esc(book.size) : '') + '</p>' +
        (tags ? '<div class="modal-tags">' + tags + '</div>' : '') +
        '<p class="modal-desc">' + esc(book.description) + '</p>' +
        '<div class="modal-actions">' +
          '<button class="btn btn-primary btn-lg" type="button" data-read="' + esc(book.id) + '">' + icon("book-open") + ' Lire en ligne</button>' +
          '<a class="btn btn-outline btn-lg" href="' + esc(book.file) + '" download="' + esc(fileName(book.file)) + '">' + icon("download") + ' Télécharger</a>' +
          '<button class="icon-btn' + (fav ? " is-active" : "") + '" type="button" data-fav="' + esc(book.id) + '" aria-pressed="' + fav + '" aria-label="' + esc(favLabel(book, fav)) + '" title="' + (fav ? "Retirer des enregistrés" : "Enregistrer dans mes lectures") + '">' + icon("heart") + '</button>' +
          '<button class="icon-btn" type="button" data-share="' + esc(book.id) + '" aria-label="Partager ' + esc(book.title) + '" title="Partager">' + icon("share") + '</button>' +
        '</div>' +
        '<div class="modal-preview">' +
          '<div class="modal-preview-head"><h3>Aperçu de la première page</h3><span>Cliquez pour ouvrir le lecteur</span></div>' +
          '<button class="modal-preview-frame" type="button" data-read="' + esc(book.id) + '" aria-label="Ouvrir le lecteur : ' + esc(book.title) + '">' +
            '<img src="' + esc(book.preview) + '" alt="Aperçu de la première page de ' + esc(book.title) + '" loading="lazy">' +
            '<span class="modal-preview-cta">Ouvrir la ressource ' + icon("arrow-up-right") + '</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    (related.length ? '<div class="modal-related"><h3>À découvrir également</h3><div class="related-grid">' + related.map(relatedCardHTML).join("") + '</div></div>' : '');
  }

  function stripBookParam() {
    try {
      if (window.location.search && /[?&]livre=/.test(window.location.search)) {
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      }
    } catch (e) {}
  }

  function openModal(id, options) {
    options = options || {};
    var book = bookById[id];
    if (!book) return;
    if (!isAuthenticated()) { gateRoute(accessTargetFromLocation(state.route)); return; }
    if (!state.modalId) state.modalFocus = options.trigger || document.activeElement;
    state.modalId = id;
    els.modalContent.innerHTML = modalHTML(book);
    els.bookModal.hidden = false;
    els.modalDialog.scrollTop = 0;
    syncScrollLock();
    window.requestAnimationFrame(function () {
      var closeBtn = $(".modal-close", els.bookModal);
      if (closeBtn) closeBtn.focus();
    });
  }

  function closeModal() {
    if (!state.modalId) return;
    state.modalId = null;
    els.bookModal.hidden = true;
    els.modalContent.innerHTML = "";
    syncScrollLock();
    stripBookParam();
    var previous = state.modalFocus;
    state.modalFocus = null;
    if (previous && document.contains(previous) && typeof previous.focus === "function") {
      try { previous.focus({ preventScroll: true }); } catch (e) { previous.focus(); }
    }
  }

  function shareBook(id) {
    var book = bookById[id];
    if (!book) return;
    var base = window.location.href.split("#")[0].split("?")[0];
    var link = base + "?livre=" + encodeURIComponent(book.id) + "#catalogue";
    var payload = {
      title: book.title,
      text: book.title + " — " + book.author + " · à lire sur " + SITE.name,
      url: link
    };
    function copyLink() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () {
          toast("Lien de la ressource copié dans le presse-papiers.", "check");
        }).catch(function () {
          window.prompt("Copiez le lien vers cette ressource :", link);
        });
      } else {
        window.prompt("Copiez le lien vers cette ressource :", link);
      }
    }
    if (typeof navigator.share === "function") {
      navigator.share(payload).catch(function (err) {
        if (!err || err.name !== "AbortError") copyLink();
      });
    } else {
      copyLink();
    }
  }

  /* ------------------------------------------------------------------------
     9. Lecteur PDF, plein écran & panneaux
     ------------------------------------------------------------------------ */
  var readerLoaded = false;

  function hideReaderLoading() {
    if (els.readerLoading) els.readerLoading.classList.add("is-hidden");
  }

  /* Les navigateurs Android n'affichent pas les PDF dans une iframe :
     on propose alors une ouverture dans un nouvel onglet ou le téléchargement. */
  function readerNeedsFallback() {
    return /Android/i.test(navigator.userAgent || "");
  }

  function showReaderFallback() {
    if (els.readerFallback) els.readerFallback.hidden = false;
    hideReaderLoading();
  }

  function openReader(id, trigger) {
    var book = bookById[id];
    if (!book) return;
    if (!isAuthenticated()) { gateRoute(accessTargetFromLocation(state.route)); return; }
    if (!state.readerId) state.readerFocus = trigger || document.activeElement;
    state.readerId = id;
    els.readerTitle.textContent = book.title;
    els.readerAuthor.textContent = book.author + (book.source ? " · " + book.source : "");
    els.readerMini.innerHTML = coverHTML(book);
    els.readerOpen.setAttribute("href", book.file);
    els.readerDownload.setAttribute("href", book.file);
    els.readerDownload.setAttribute("download", fileName(book.file));
    if (els.readerFallbackOpen) els.readerFallbackOpen.setAttribute("href", book.file);
    if (els.readerFallbackDownload) {
      els.readerFallbackDownload.setAttribute("href", book.file);
      els.readerFallbackDownload.setAttribute("download", fileName(book.file));
    }
    if (els.readerFallback) els.readerFallback.hidden = true;
    els.readerLoading.classList.remove("is-hidden");
    window.clearTimeout(readerTimer);
    readerLoaded = false;

    if (readerNeedsFallback()) {
      els.readerFrame.onload = null;
      els.readerFrame.src = "about:blank";
      showReaderFallback();
    } else {
      els.readerFrame.onload = function () {
        readerLoaded = true;
        window.setTimeout(hideReaderLoading, 160);
      };
      els.readerFrame.src = book.file + "#view=Fit&navpanes=0";
      readerTimer = window.setTimeout(function () {
        if (!readerLoaded) showReaderFallback();
      }, 5000);
    }

    els.reader.hidden = false;
    els.reader.setAttribute("aria-hidden", "false");
    syncScrollLock();
    recordHistory(id);
    window.setTimeout(function () {
      if (els.readerClose) els.readerClose.focus();
    }, 60);
  }

  function closeReader() {
    if (!state.readerId) return;
    state.readerId = null;
    window.clearTimeout(readerTimer);
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        var p = document.exitFullscreen();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    els.reader.hidden = true;
    els.reader.setAttribute("aria-hidden", "true");
    els.readerFrame.onload = null;
    els.readerFrame.src = "about:blank";
    els.readerLoading.classList.remove("is-hidden");
    if (els.readerFallback) els.readerFallback.hidden = true;
    updateFullscreenButton();
    syncScrollLock();
    var previous = state.readerFocus;
    state.readerFocus = null;
    if (state.route === "mes-lectures") renderLibrary();
    if (previous && document.contains(previous) && typeof previous.focus === "function") {
      try { previous.focus({ preventScroll: true }); } catch (e) { previous.focus(); }
    }
  }

  function updateFullscreenButton() {
    if (!els.readerFullscreen) return;
    var active = !!(document.fullscreenElement && (document.fullscreenElement === els.readerShell || document.fullscreenElement === els.reader));
    var label = active ? "Quitter le plein écran" : "Passer en plein écran";
    els.readerFullscreen.setAttribute("aria-label", label);
    els.readerFullscreen.setAttribute("title", label);
    els.readerFullscreen.classList.toggle("is-active", active);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      if (document.exitFullscreen) {
        try {
          var p = document.exitFullscreen();
          if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      }
    } else if (els.readerShell.requestFullscreen) {
      try {
        var q = els.readerShell.requestFullscreen();
        if (q && q.catch) q.catch(function () { toast("Le plein écran n'est pas disponible ici.", "info"); });
      } catch (e) {
        toast("Le plein écran n'est pas disponible ici.", "info");
      }
    } else {
      toast("Le plein écran n'est pas disponible dans ce navigateur.", "info");
    }
  }

  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function trapFocus(container, event) {
    var items = $$(FOCUSABLE, container).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
    if (!items.length) { event.preventDefault(); return; }
    var first = items[0];
    var last = items[items.length - 1];
    if (event.shiftKey) {
      if (document.activeElement === first || !container.contains(document.activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !container.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }

  function openFilters() {
    state.filtersOpen = true;
    els.filtersPanel.classList.add("is-open");
    els.filtersBackdrop.hidden = false;
    els.filtersToggle.setAttribute("aria-expanded", "true");
    syncScrollLock();
    /* On remonte le panneau et on place le focus sur son contenu (sans faire
       défiler jusqu'au bouton du bas), pour que les premiers filtres restent visibles. */
    window.setTimeout(function () {
      if (!state.filtersOpen) return;
      els.filtersPanel.scrollTop = 0;
      try { els.filtersPanel.focus({ preventScroll: true }); } catch (e) { els.filtersPanel.focus(); }
    }, 80);
  }

  function closeFilters(returnFocus) {
    if (!state.filtersOpen) return;
    state.filtersOpen = false;
    els.filtersPanel.classList.remove("is-open");
    els.filtersBackdrop.hidden = true;
    els.filtersToggle.setAttribute("aria-expanded", "false");
    syncScrollLock();
    if (returnFocus !== false && els.filtersToggle && els.filtersToggle.offsetParent !== null) {
      try { els.filtersToggle.focus({ preventScroll: true }); } catch (e) { els.filtersToggle.focus(); }
    }
  }

  function openMenu() {
    state.menuOpen = true;
    els.mobileMenu.hidden = false;
    els.menuToggle.setAttribute("aria-expanded", "true");
    els.menuToggle.setAttribute("aria-label", "Fermer le menu");
  }

  function closeMenu(returnFocus) {
    if (!state.menuOpen) return;
    state.menuOpen = false;
    els.mobileMenu.hidden = true;
    els.menuToggle.setAttribute("aria-expanded", "false");
    els.menuToggle.setAttribute("aria-label", "Ouvrir le menu");
    if (returnFocus && els.menuToggle) els.menuToggle.focus();
  }

  function applyTheme(theme, persist) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    if (persist) store.setRaw(STORAGE_KEYS.theme, state.theme);
    if (els.themeToggle) {
      var label = state.theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre";
      els.themeToggle.setAttribute("aria-label", label);
      els.themeToggle.setAttribute("title", label);
      els.themeToggle.setAttribute("aria-pressed", String(state.theme === "dark"));
    }
    if (els.themeColor) els.themeColor.setAttribute("content", state.theme === "dark" ? "#081322" : "#168FE5");
  }

  function toggleTheme() {
    var next = state.theme === "dark" ? "light" : "dark";
    applyTheme(next, true);
    toast(next === "dark" ? "Thème sombre activé." : "Thème clair activé.", next === "dark" ? "moon" : "sun");
  }

  /* ------------------------------------------------------------------------
     10. Navigation, événements & démarrage
     ------------------------------------------------------------------------ */
  /* --- Contrôle d'accès : toutes les pages de la bibliothèque exigent un
         compte visiteur actif (garde gérée avec assets/js/account.js). --- */
  function isProtectedRoute(route) {
    return ROUTES.indexOf(route) !== -1 && PUBLIC_ROUTES.indexOf(route) === -1;
  }

  function isAuthenticated() {
    var gate = window.RVSAccount;
    return !!(gate && typeof gate.isAuthenticated === "function" && gate.isAuthenticated());
  }

  function accessTargetFromLocation(fallbackRoute) {
    var hash = String(window.location.hash || "");
    var search = String(window.location.search || "");
    if (/[?&]livre=/.test(search)) {
      var keepHash = /^#\/?(?:catalogue|accueil)(?:[\/?]|$)/.test(hash) ? hash : "#catalogue";
      return search + keepHash;
    }
    if (/^#\/?(?:accueil|catalogue|categorie|niveau|matiere|mes-lectures|a-propos)(?:[\/?][^#\s]*)?$/.test(hash)) return hash;
    var route = (fallbackRoute && isProtectedRoute(fallbackRoute)) ? fallbackRoute : "accueil";
    return "#" + route;
  }

  function gateRoute(target) {
    var dest = target || accessTargetFromLocation(state.route);
    closeModal();
    closeReader();
    closeFilters(false);
    closeMenu(false);
    var gate = window.RVSAccount;
    if (gate && typeof gate.requireAccess === "function") {
      gate.requireAccess(dest);
      state.route = "compte";
      state.category = null;
      state.level = null;
      state.subject = null;
      setActiveNav("compte");
      return true;
    }
    try { window.location.replace("#compte/inscription"); } catch (e) { window.location.hash = "#compte/inscription"; }
    return true;
  }

  function onAuthChange(event) {
    var detail = event && event.detail ? event.detail : {};
    if (detail.authenticated) return;
    if (!isProtectedRoute(state.route)) return;
    gateRoute(accessTargetFromLocation(state.route));
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  /* Analyse du hash : #accueil, #catalogue, #mes-lectures, #a-propos,
     #categorie/<cat>, #niveau/<cat>/<level>, #matiere/<cat>/<level>/<subject>.
     Retourne null si le hash n'est pas une route (ex. ancre #main). */
  function parseHash() {
    var raw = String(window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
    if (!raw) return null;
    var parts = raw.split("/").map(function (part) {
      try { return decodeURIComponent(part); } catch (e) { return part; }
    });
    var route = parts[0];
    if (ROUTES.indexOf(route) === -1) return null;

    if (route === "categorie") {
      var catId = parts[1];
      if (!catId || !CATEGORIES[catId]) return { route: "accueil", category: null, level: null, subject: null, fixHash: "#accueil" };
      return { route: "categorie", category: catId, level: null, subject: null };
    }

    if (route === "niveau" || route === "matiere") {
      var categoryId = parts[1];
      var levelId = parts[2];
      var lvl = getLevel(levelId);
      /* Niveau inconnu : on revient à la catégorie demandée si elle existe,
         sinon à l'accueil. */
      if (!lvl) {
        if (CATEGORIES[categoryId]) {
          return { route: "categorie", category: categoryId, level: null, subject: null, fixHash: "#categorie/" + categoryId };
        }
        return { route: "accueil", category: null, level: null, subject: null, fixHash: "#accueil" };
      }
      var realCat = lvl.category;
      var catOk = CATEGORIES[categoryId] && categoryId === realCat;
      if (route === "matiere") {
        var subjectId = parts[3];
        /* Matière absente de ce niveau (ex. Physique-Chimie en Sixième) ou
           catégorie erronée : on affiche la bonne page et on corrige l'adresse. */
        if (!catOk || !SUBJECTS[subjectId] || resolveSubjects(lvl).indexOf(subjectId) === -1) {
          return { route: "niveau", category: realCat, level: levelId, subject: null, fixHash: "#niveau/" + realCat + "/" + levelId };
        }
        return { route: "matiere", category: realCat, level: levelId, subject: subjectId };
      }
      if (!catOk) {
        return { route: "niveau", category: realCat, level: levelId, subject: null, fixHash: "#niveau/" + realCat + "/" + levelId };
      }
      return { route: "niveau", category: realCat, level: levelId, subject: null };
    }

    return { route: route, category: null, level: null, subject: null };
  }

  /* Le hash correspond-il à une ancre réelle de la page (ex. #main, #faq) ? */
  function hashIsPageAnchor() {
    var raw = String(window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
    if (!raw) return true;
    try { raw = decodeURIComponent(raw); } catch (e) {}
    return !!document.getElementById(raw);
  }

  function routeFromHash() {
    var info = parseHash();
    return info ? info.route : null;
  }

  function setActiveNav(route) {
    var mainRoute = (route === "categorie" || route === "niveau" || route === "matiere") ? "" : route;
    $$(".nav-link, .mobile-link, #accountNavBtn").forEach(function (link) {
      var active = !!mainRoute && link.getAttribute("data-route") === mainRoute;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function showRoute(info, options) {
    options = options || {};
    if (!info || ROUTES.indexOf(info.route) === -1) info = { route: "accueil" };
    var route = info.route;
    if (isProtectedRoute(route) && !isAuthenticated()) {
      gateRoute(accessTargetFromLocation(route));
      return;
    }
    state.route = route;
    state.category = info.category || null;
    state.level = info.level || null;
    state.subject = info.subject || null;

    $$(".page").forEach(function (page) {
      page.hidden = page.getAttribute("data-page") !== route;
    });
    setActiveNav(route);

    if (route === "accueil") {
      document.title = PAGE_TITLES.accueil;
    } else if (route === "catalogue") {
      document.title = PAGE_TITLES.catalogue;
      renderCatalog();
    } else if (route === "categorie") {
      document.title = categoryLabel(state.category) + " — " + SITE.name;
      renderCategoryPage(state.category);
    } else if (route === "niveau") {
      document.title = levelLabel(state.level) + " — " + SITE.name;
      renderLevelPage(state.category, state.level);
    } else if (route === "matiere") {
      document.title = subjectLabel(state.subject) + " · " + levelLabel(state.level) + " — " + SITE.name;
      renderSubjectPage(state.category, state.level, state.subject);
    } else if (route === "mes-lectures") {
      document.title = PAGE_TITLES["mes-lectures"];
      renderLibrary();
    } else if (route === "a-propos") {
      document.title = PAGE_TITLES["a-propos"];
    } else if (route === "compte") {
      document.title = PAGE_TITLES.compte;
    } else if (route === "admin") {
      document.title = PAGE_TITLES.admin;
    } else if (route === "acces") {
      document.title = PAGE_TITLES.acces;
    }

    if (info.fixHash) {
      try { window.history.replaceState(null, "", info.fixHash); } catch (e) {}
    }

    /* Prévient les modules complémentaires (ex. assets/js/admin.js). */
    try {
      var routeEvent;
      if (typeof window.CustomEvent === "function") {
        routeEvent = new window.CustomEvent("rvs:route", { detail: { route: route } });
      } else {
        routeEvent = document.createEvent("CustomEvent");
        routeEvent.initCustomEvent("rvs:route", false, false, { route: route });
      }
      document.dispatchEvent(routeEvent);
    } catch (e) {}

    var anchor = options.anchor != null ? options.anchor : state.pendingAnchor;
    state.pendingAnchor = "";

    if (anchor) {
      window.setTimeout(function () {
        var target = document.getElementById(anchor);
        if (!target) return;
        var headerH = els.header ? els.header.offsetHeight : 78;
        var top = target.getBoundingClientRect().top + (window.pageYOffset || 0) - headerH - 18;
        window.scrollTo({ top: Math.max(top, 0), behavior: prefersReducedMotion() ? "auto" : "smooth" });
      }, 80);
    } else {
      window.scrollTo(0, 0);
    }
  }

  function navigateTo(route, anchor) {
    if (ROUTES.indexOf(route) === -1) return;
    /* Une sous-route de « compte » (ex. #compte/inscription) ne doit pas être
       confondue avec la page « Mon compte » : le bouton d'en-tête ramène à #compte. */
    var raw = String(window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
    var onAccountSubroute = route === "compte" && raw !== "compte" && raw.indexOf("compte/") === 0;
    if (routeFromHash() === route && !onAccountSubroute) {
      showRoute(parseHash() || { route: route }, { anchor: anchor || "" });
    } else {
      state.pendingAnchor = anchor || "";
      window.location.hash = "#" + route;
    }
  }

  function handleRouteEl(el) {
    var route = el.getAttribute("data-route");
    if (ROUTES.indexOf(route) === -1) return;
    if (isProtectedRoute(route) && !isAuthenticated()) {
      var anchor = el.getAttribute("data-anchor") || "";
      if (anchor) state.pendingAnchor = anchor;
      gateRoute("#" + route);
      return;
    }
    if (el.getAttribute("data-reset") === "true") resetCatalogFilters();
    var category = el.getAttribute("data-category");
    if (category) applySingleFilter("categories", category, false);
    var level = el.getAttribute("data-level");
    if (level) applySingleFilter("levels", level, false);
    var type = el.getAttribute("data-type");
    if (type) applySingleFilter("types", type, false);
    var subject = el.getAttribute("data-subject");
    if (subject) applySingleFilter("subjects", subject, false);
    var tab = el.getAttribute("data-tab");
    if (tab === "saved" || tab === "history") {
      state.tab = tab;
      applyLibraryTab();
    }
    closeMenu(false);
    if (route !== "catalogue") closeFilters(false);
    navigateTo(route, el.getAttribute("data-anchor") || "");
  }

  function setCatalogView(view) {
    state.view = view === "list" ? "list" : "grid";
    var isList = state.view === "list";
    els.viewGrid.classList.toggle("is-active", !isList);
    els.viewGrid.setAttribute("aria-pressed", String(!isList));
    els.viewList.classList.toggle("is-active", isList);
    els.viewList.setAttribute("aria-pressed", String(isList));
    renderCatalog();
  }

  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      scrollTicking = false;
      var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
      var docHeight = document.documentElement.scrollHeight - window.innerHeight;
      var progress = docHeight > 0 ? Math.min(Math.max(scrollTop / docHeight, 0), 1) : 0;
      if (els.scrollProgress) els.scrollProgress.style.transform = "scaleX(" + progress.toFixed(4) + ")";
      if (els.header) els.header.classList.toggle("is-scrolled", scrollTop > 8);
      if (els.toTop) els.toTop.hidden = scrollTop < 520;
    });
  }

  function onDocumentClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;

    var routeEl = target.closest("[data-route]");
    if (routeEl) {
      event.preventDefault();
      handleRouteEl(routeEl);
      return;
    }

    if (target.closest("[data-close-modal]")) {
      closeModal();
      return;
    }

    var readEl = target.closest("[data-read]");
    if (readEl) {
      event.preventDefault();
      openReader(readEl.getAttribute("data-read"), readEl);
      return;
    }

    var openBookEl = target.closest("[data-open-book]");
    if (openBookEl) {
      openModal(openBookEl.getAttribute("data-open-book"), { trigger: openBookEl });
      return;
    }

    var favEl = target.closest("[data-fav]");
    if (favEl) {
      toggleFavorite(favEl.getAttribute("data-fav"));
      return;
    }

    var shareEl = target.closest("[data-share]");
    if (shareEl) {
      shareBook(shareEl.getAttribute("data-share"));
      return;
    }

    var subjectTypeEl = target.closest("[data-subject-type]");
    if (subjectTypeEl) {
      state.subjectType = subjectTypeEl.getAttribute("data-subject-type") || "all";
      renderSubjectResults();
      var activePill = $('.type-pill[data-subject-type="' + state.subjectType + '"]', els.subjectTypeTabs);
      if (activePill) {
        try { activePill.focus({ preventScroll: true }); } catch (e) { activePill.focus(); }
      }
      return;
    }

    var removeFilterEl = target.closest("[data-remove-filter]");
    if (removeFilterEl) {
      removeFilterToken(removeFilterEl.getAttribute("data-remove-filter"));
      return;
    }

    if (target.closest("[data-reset-filters]")) {
      resetCatalogFilters();
      return;
    }

    if (target.closest("[data-clear-history]")) {
      clearHistory();
      return;
    }

    var historyRemoveEl = target.closest("[data-history-remove]");
    if (historyRemoveEl) {
      removeHistoryEntry(historyRemoveEl.getAttribute("data-history-remove"));
      return;
    }

    var tabEl = target.closest(".library-tab");
    if (tabEl) {
      state.tab = tabEl.getAttribute("data-tab") === "history" ? "history" : "saved";
      applyLibraryTab();
      return;
    }

    var tagEl = target.closest("[data-tag]");
    if (tagEl) {
      applyQuickSearch(tagEl.getAttribute("data-tag"));
      navigateTo("catalogue");
      return;
    }

    if (state.menuOpen && !target.closest("#siteHeader")) closeMenu(false);
  }

  function onKeydown(event) {
    if (event.key === "Escape") {
      if (state.readerId) { event.preventDefault(); closeReader(); return; }
      if (state.modalId) { event.preventDefault(); closeModal(); return; }
      if (state.filtersOpen) { event.preventDefault(); closeFilters(true); return; }
      if (state.menuOpen) { event.preventDefault(); closeMenu(true); return; }
    }
    if (event.key === "Tab") {
      if (state.readerId) { trapFocus(els.readerShell, event); return; }
      if (state.modalId) { trapFocus(els.modalDialog, event); return; }
      if (state.filtersOpen) { trapFocus(els.filtersPanel, event); return; }
    }
    if ((event.key === "Enter" || event.key === " ") && event.target === els.heroBookMain) {
      event.preventDefault();
      openModal(els.heroBookMain.getAttribute("data-hero-id"), { trigger: els.heroBookMain });
      return;
    }
    var pill = event.target && event.target.closest ? event.target.closest(".type-pill") : null;
    if (pill && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      var pills = $$(".type-pill", els.subjectTypeTabs);
      var idx = pills.indexOf(pill);
      var nextPill = pills[(idx + (event.key === "ArrowRight" ? 1 : pills.length - 1)) % pills.length];
      if (nextPill) nextPill.click();
      return;
    }
    var tab = event.target && event.target.closest ? event.target.closest(".library-tab") : null;
    if (tab && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
      event.preventDefault();
      var next = tab.getAttribute("data-tab") === "saved" ? "history" : "saved";
      state.tab = next;
      applyLibraryTab();
      var nextTab = $('.library-tab[data-tab="' + next + '"]');
      if (nextTab) nextTab.focus();
    }
  }

  function cacheEls() {
    els.header = $("#siteHeader");
    els.scrollProgress = $("#scrollProgress");
    els.themeToggle = $("#themeToggle");
    els.themeColor = $("#themeColor");
    els.menuToggle = $("#menuToggle");
    els.mobileMenu = $("#mobileMenu");
    els.favCount = $("#favCount");
    els.favCountMobile = $("#favCountMobile");

    /* Accueil */
    els.heroSearch = $("#heroSearch");
    els.heroSearchInput = $("#heroSearchInput");
    els.heroBookMain = $("#heroBookMain");
    els.heroBookMid = $("#heroBookMid");
    els.heroBookBack = $("#heroBookBack");
    els.statBooks = $("#statBooks");
    els.statLevels = $("#statLevels");
    els.statSubjects = $("#statSubjects");
    els.categoryGrid = $("#categoryGrid");
    els.levelsOverview = $("#levelsOverview");
    els.typeGrid = $("#typeGrid");
    els.featuredGrid = $("#featuredGrid");

    /* Catalogue */
    els.catalogHeroCount = $("#catalogHeroCount");
    els.catalogSearch = $("#catalogSearch");
    els.catalogSearchInput = $("#catalogSearchInput");
    els.filtersPanel = $("#filtersPanel");
    els.filtersToggle = $("#filtersToggle");
    els.filtersBackdrop = $("#filtersBackdrop");
    els.closeFilters = $("#closeFilters");
    els.filterCategories = $("#filterCategories");
    els.filterLevels = $("#filterLevels");
    els.filterSubjects = $("#filterSubjects");
    els.filterTypes = $("#filterTypes");
    els.filterLanguages = $("#filterLanguages");
    els.resetFiltersTop = $("#resetFiltersTop");
    els.resetFiltersEmpty = $("#resetFiltersEmpty");
    els.activeFilterCount = $("#activeFilterCount");
    els.resultsCount = $("#resultsCount");
    els.sortSelect = $("#sortSelect");
    els.viewGrid = $("#viewGrid");
    els.viewList = $("#viewList");
    els.activeChips = $("#activeChips");
    els.catalogGrid = $("#catalogGrid");
    els.catalogEmpty = $("#catalogEmpty");
    els.loadMoreWrap = $("#loadMoreWrap");
    els.loadMoreBtn = $("#loadMoreBtn");
    els.loadMoreInfo = $("#loadMoreInfo");

    /* Page catégorie */
    els.categoryBreadcrumb = $("#categoryBreadcrumb");
    els.categoryEyebrow = $("#categoryEyebrow");
    els.categoryTitle = $("#categoryTitle");
    els.categoryLead = $("#categoryLead");
    els.categoryBadgeIcon = $("#categoryBadgeIcon");
    els.categoryBadgeTitle = $("#categoryBadgeTitle");
    els.categoryBadgeText = $("#categoryBadgeText");
    els.categoryLevelsLead = $("#categoryLevelsLead");
    els.categoryLevels = $("#categoryLevels");
    els.categoryResourcesSection = $("#categoryResourcesSection");
    els.categoryCatalogLink = $("#categoryCatalogLink");
    els.categoryResources = $("#categoryResources");

    /* Page niveau */
    els.levelBreadcrumb = $("#levelBreadcrumb");
    els.levelEyebrow = $("#levelEyebrow");
    els.levelTitle = $("#levelTitle");
    els.levelLead = $("#levelLead");
    els.levelExcludeNote = $("#levelExcludeNote");
    els.levelBadgeTitle = $("#levelBadgeTitle");
    els.levelBadgeText = $("#levelBadgeText");
    els.levelSubjects = $("#levelSubjects");
    els.levelResourcesSection = $("#levelResourcesSection");
    els.levelCatalogLink = $("#levelCatalogLink");
    els.levelResources = $("#levelResources");

    /* Page matière */
    els.subjectBreadcrumb = $("#subjectBreadcrumb");
    els.subjectEyebrow = $("#subjectEyebrow");
    els.subjectTitle = $("#subjectTitle");
    els.subjectLead = $("#subjectLead");
    els.subjectBadgeTitle = $("#subjectBadgeTitle");
    els.subjectBadgeText = $("#subjectBadgeText");
    els.subjectTypeTabs = $("#subjectTypeTabs");
    els.subjectResultsCount = $("#subjectResultsCount");
    els.subjectResources = $("#subjectResources");
    els.subjectEmpty = $("#subjectEmpty");
    els.subjectEmptyTitle = $("#subjectEmptyTitle");
    els.subjectEmptyText = $("#subjectEmptyText");
    els.subjectShowAll = $("#subjectShowAll");
    els.subjectSiblings = $("#subjectSiblings");

    /* Mes lectures & à propos */
    els.libraryStats = $("#libraryStats");
    els.tabSavedCount = $("#tabSavedCount");
    els.tabHistoryCount = $("#tabHistoryCount");
    els.librarySaved = $("#librarySaved");
    els.libraryHistory = $("#libraryHistory");
    els.aboutBooksCount = $("#aboutBooksCount");
    els.aboutPagesCount = $("#aboutPagesCount");
    els.aboutCategoriesCount = $("#aboutCategoriesCount");
    els.aboutLevelsCount = $("#aboutLevelsCount");

    /* Modale, lecteur, divers */
    els.bookModal = $("#bookModal");
    els.modalDialog = $("#bookModal .modal-dialog");
    els.modalContent = $("#modalContent");
    els.reader = $("#reader");
    els.readerShell = $("#readerShell");
    els.readerClose = $("#readerClose");
    els.readerTitle = $("#readerTitle");
    els.readerAuthor = $("#readerAuthor");
    els.readerMini = $("#readerMini");
    els.readerOpen = $("#readerOpen");
    els.readerDownload = $("#readerDownload");
    els.readerFullscreen = $("#readerFullscreen");
    els.readerLoading = $("#readerLoading");
    els.readerFrame = $("#readerFrame");
    els.readerFallback = $("#readerFallback");
    els.readerFallbackOpen = $("#readerFallbackOpen");
    els.readerFallbackDownload = $("#readerFallbackDownload");
    els.toastRegion = $("#toastRegion");
    els.toTop = $("#toTop");
  }

  function bindEvents() {
    if (els.themeToggle) els.themeToggle.addEventListener("click", toggleTheme);
    if (els.menuToggle) els.menuToggle.addEventListener("click", function () {
      if (state.menuOpen) closeMenu(true); else openMenu();
    });

    if (els.heroSearch) els.heroSearch.addEventListener("submit", function (event) {
      event.preventDefault();
      closeMenu(false);
      applyQuickSearch(els.heroSearchInput ? els.heroSearchInput.value : "");
      navigateTo("catalogue");
    });

    if (els.heroBookMain) els.heroBookMain.addEventListener("click", function () {
      openModal(els.heroBookMain.getAttribute("data-hero-id"), { trigger: els.heroBookMain });
    });

    if (els.subjectShowAll) els.subjectShowAll.addEventListener("click", function () {
      state.subjectType = "all";
      renderSubjectResults();
      var allPill = $('.type-pill[data-subject-type="all"]', els.subjectTypeTabs);
      if (allPill) {
        try { allPill.focus({ preventScroll: true }); } catch (e) { allPill.focus(); }
      }
    });

    if (els.catalogSearchInput) els.catalogSearchInput.addEventListener("input", function () {
      state.filters.query = els.catalogSearchInput.value;
      state.visible = PAGE_SIZE;
      renderCatalog();
    });
    if (els.catalogSearch) els.catalogSearch.addEventListener("submit", function (event) {
      event.preventDefault();
      state.filters.query = els.catalogSearchInput ? els.catalogSearchInput.value : "";
      state.visible = PAGE_SIZE;
      renderCatalog();
      if (els.catalogSearchInput) els.catalogSearchInput.blur();
    });

    if (els.filtersPanel) els.filtersPanel.addEventListener("change", function (event) {
      var input = event.target;
      if (!input || input.type !== "checkbox" || !input.getAttribute("data-filter")) return;
      var kind = input.getAttribute("data-filter");
      var list = state.filters[kind];
      if (!Array.isArray(list)) return;
      if (input.checked) {
        if (list.indexOf(input.value) === -1) list.push(input.value);
      } else {
        state.filters[kind] = list.filter(function (value) { return value !== input.value; });
      }
      state.visible = PAGE_SIZE;
      renderCatalog();
    });

    if (els.filtersToggle) els.filtersToggle.addEventListener("click", function () {
      if (state.filtersOpen) closeFilters(true); else openFilters();
    });
    if (els.closeFilters) els.closeFilters.addEventListener("click", function () { closeFilters(true); });
    if (els.filtersBackdrop) els.filtersBackdrop.addEventListener("click", function () { closeFilters(true); });
    if (els.resetFiltersTop) els.resetFiltersTop.addEventListener("click", resetCatalogFilters);
    if (els.resetFiltersEmpty) els.resetFiltersEmpty.addEventListener("click", function () {
      resetCatalogFilters();
      if (els.catalogSearchInput) els.catalogSearchInput.focus();
    });
    if (els.sortSelect) els.sortSelect.addEventListener("change", function () {
      state.sort = els.sortSelect.value;
      state.visible = PAGE_SIZE;
      renderCatalog();
    });
    if (els.viewGrid) els.viewGrid.addEventListener("click", function () { setCatalogView("grid"); });
    if (els.viewList) els.viewList.addEventListener("click", function () { setCatalogView("list"); });
    if (els.loadMoreBtn) els.loadMoreBtn.addEventListener("click", function () {
      state.visible += PAGE_SIZE;
      renderCatalog();
    });

    if (els.readerClose) els.readerClose.addEventListener("click", closeReader);
    if (els.readerFullscreen) els.readerFullscreen.addEventListener("click", toggleFullscreen);
    if (els.readerFrame) els.readerFrame.addEventListener("load", function () {
      if (state.readerId) window.setTimeout(hideReaderLoading, 200);
    });
    document.addEventListener("fullscreenchange", updateFullscreenButton);

    if (els.toTop) els.toTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });

    document.addEventListener("click", onDocumentClick);
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("rvs:auth", onAuthChange);

    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    window.addEventListener("storage", function (event) {
      if (event.key === STORAGE_KEYS.favorites) {
        loadFavorites();
        updateFavBadge();
        syncAllFavButtons();
        if (state.route === "mes-lectures") renderLibrary();
      } else if (event.key === STORAGE_KEYS.history) {
        loadHistory();
        if (state.route === "mes-lectures") renderLibrary();
      } else if (event.key === STORAGE_KEYS.theme) {
        applyTheme(event.newValue === "dark" ? "dark" : "light", false);
      }
    });

    if (window.matchMedia) {
      var desktop = window.matchMedia("(min-width: 981px)");
      var onDesktop = function (event) {
        if (!event.matches) return;
        if (state.filtersOpen) closeFilters(false);
        if (state.menuOpen) closeMenu(false);
      };
      if (desktop.addEventListener) desktop.addEventListener("change", onDesktop);
      else if (desktop.addListener) desktop.addListener(onDesktop);
    }
  }

  function onHashChange() {
    var info = parseHash();
    if (!info) {
      /* Ancre interne réelle (#main, #faq…) : on reste sur la page. */
      if (hashIsPageAnchor()) return;
      try { window.history.replaceState(null, "", "#accueil"); } catch (e) {}
      info = { route: "accueil" };
    }
    closeMenu(false);
    closeFilters(false);
    showRoute(info);
  }

  function initDeepLink() {
    if (state.route === "admin" || state.route === "compte" || state.route === "acces") return;
    var id = null;
    try { id = new URLSearchParams(window.location.search).get("livre"); } catch (e) { id = null; }
    if (!id || !bookById[id]) return;
    if (!isAuthenticated()) { gateRoute(accessTargetFromLocation("catalogue")); return; }
    if (state.route !== "catalogue") {
      state.pendingAnchor = "";
      window.location.hash = "#catalogue";
    }
    window.setTimeout(function () {
      if (bookById[id]) openModal(id);
    }, 160);
  }

  function init() {
    cacheEls();
    loadFavorites();
    loadHistory();

    var savedTheme = store.getRaw(STORAGE_KEYS.theme);
    applyTheme(savedTheme === "dark" ? "dark" : "light", false);

    buildFilterOptions();
    syncFilterInputs();
    renderStats();
    renderCategories();
    renderLevelsOverview();
    renderTypeGrid();
    renderHeroStage();
    renderFeatured();
    renderLibrary();
    renderCatalog();
    updateFavBadge();

    bindEvents();

    var initial = parseHash();
    if (!initial && !hashIsPageAnchor()) {
      try { window.history.replaceState(null, "", "#accueil"); } catch (e) {}
    }
    showRoute(initial || { route: "accueil" });
    initDeepLink();
    onScroll();
    /* Signale aux modules chargés ensuite que le routage est prêt. */
    document.documentElement.setAttribute("data-rvs-ready", "1");
  }

  /* API publique utilisée par le module de compte (assets/js/account.js) pour
     rouvrir la page demandée avant la redirection vers l'inscription. */
  window.RVSApp = {
    version: "1.0",
    routes: ROUTES.slice(),
    isAuthenticated: isAuthenticated,
    openAfterAuth: function (target) {
      var value = String(target == null ? "" : target);
      var hashIdx = value.indexOf("#");
      if (hashIdx === -1) return false;
      var search = value.slice(0, hashIdx);
      var hash = value.slice(hashIdx);
      if (search && search.charAt(0) !== "?") return false;
      if (!/^#\/?(?:accueil|catalogue|categorie|niveau|matiere|mes-lectures|a-propos)(?:[\/?][^#\s]*)?$/.test(hash)) return false;
      if (!isAuthenticated()) return false;
      closeModal();
      closeReader();
      closeFilters(false);
      closeMenu(false);
      try {
        window.history.replaceState(null, "", window.location.pathname + search + hash);
      } catch (e) {
        try { window.location.hash = hash; } catch (e2) { return false; }
      }
      var info = parseHash();
      if (!info) return false;
      showRoute(info);
      if (/[?&]livre=/.test(search)) initDeepLink();
      return true;
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
