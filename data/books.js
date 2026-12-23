/*
 * LE RENDEZ-VOUS DU SAVOIR — Bibliothèque scolaire numérique
 * Données locales : catalogue, taxonomie et types de ressources.
 * --------------------------------------------------------------------------
 * IMPORTANT — Deux modes de fonctionnement :
 *
 *   • MODE SUPABASE (recommandé pour gérer le contenu en ligne) :
 *     si data/supabase.js contient l'URL du projet et la clé anon, le site
 *     lit la taxonomie et les ressources dans la base Supabase (tables
 *     public.categories, public.subjects, public.levels, public.resources…).
 *     Voir supabase/schema.sql, supabase/seed.sql et le README.
 *
 *   • MODE LOCAL / SECOURS (ce fichier) :
 *     sans configuration Supabase — ou si la base est vide / injoignable —
 *     le site utilise automatiquement les données ci-dessous. Elles servent
 *     aussi de source pour supabase/seed.sql.
 *
 * Organisation (un seul endroit à modifier pour chaque élément) :
 *   - SUBJECTS        : dictionnaire des matières (id → libellé, icône, description).
 *   - SUBJECT_GROUPS  : listes ordonnées de matières par groupe de niveaux.
 *   - LEVELS          : niveaux scolaires ; chaque niveau pointe vers un groupe
 *                       et peut exclure certaines matières (ex. Sixième/Cinquième
 *                       sans Physique-Chimie). Les matières sont dédupliquées
 *                       automatiquement par l'application.
 *   - RESOURCE_TYPES  : types de ressources (cours, exercices, corrigés, devoirs,
 *                       compositions, documents pédagogiques supplémentaires).
 *   - CATEGORIES      : les 3 grandes catégories (Primaire, Collège, Secondaire).
 *   - BOOKS           : les ressources (PDF) elles-mêmes.
 *
 * Pour ajouter une ressource en mode local :
 *   1. Déposez le fichier PDF dans le dossier « books/ ».
 *   2. Copiez un bloc de window.BOOKS et adaptez ses informations
 *      (category, level, subject et type doivent exister ci-dessous).
 *   3. Ajoutez éventuellement une image d'aperçu dans « assets/img/previews/ ».
 *   (En mode Supabase : ajoutez plutôt une ligne dans la table public.resources,
 *    depuis le Table Editor ou le SQL Editor de Supabase.)
 */

window.SITE = {
  name: "Le Rendez-vous du Savoir",
  nameUpper: "LE RENDEZ-VOUS DU SAVOIR",
  slogan: "La réussite n'est rien d'autre que la volonté",
  short: "RVS"
};

/* --------------------------------------------------------------------------
 * Matières
 * -------------------------------------------------------------------------- */
window.SUBJECTS = {
  mathematiques: {
    label: "Mathématiques",
    icon: "sigma",
    description: "Nombres, calcul, algèbre, analyse et probabilités."
  },
  "physique-chimie": {
    label: "Physique-Chimie",
    icon: "atom",
    description: "Lois de la matière, de l'énergie et de l'Univers."
  },
  svt: {
    label: "SVT",
    icon: "leaf",
    description: "Sciences de la vie et de la Terre : le vivant et notre planète."
  },
  francais: {
    label: "Français",
    icon: "pen",
    description: "Lecture, expression écrite, langue et littérature."
  },
  anglais: {
    label: "Anglais",
    icon: "globe",
    description: "Compréhension, expression et culture anglophones."
  },
  "histoire-geographie": {
    label: "Histoire-Géographie",
    icon: "compass",
    description: "Comprendre le temps, l'espace et les sociétés humaines."
  },
  "eveil-scientifique": {
    label: "Éveil scientifique",
    icon: "flask",
    description: "Découvrir le vivant, la matière et le monde qui nous entoure."
  },
  informatique: {
    label: "Informatique",
    icon: "code",
    description: "Programmation, architecture des ordinateurs et réseaux."
  },
  spiritualite: {
    label: "Spiritualité & Langues",
    icon: "sparkles",
    description: "Textes spirituels, poésie et langues."
  }
};

/* --------------------------------------------------------------------------
 * Groupes de matières (listes sans doublons, réutilisées par les niveaux)
 * -------------------------------------------------------------------------- */
window.SUBJECT_GROUPS = {
  primaire: ["mathematiques", "francais", "eveil-scientifique", "histoire-geographie"],
  college: ["mathematiques", "physique-chimie", "svt", "francais", "anglais", "histoire-geographie"],
  seconde: ["mathematiques", "physique-chimie", "svt", "francais", "anglais", "histoire-geographie"],
  /* Première et Terminale : les 6 matières communes + les matières déjà
     présentes dans le projet (Informatique, Spiritualité & Langues). */
  "premiere-terminale": [
    "mathematiques", "physique-chimie", "svt", "francais", "anglais",
    "histoire-geographie", "informatique", "spiritualite"
  ]
};

/* --------------------------------------------------------------------------
 * Catégories (3 grandes sections)
 * -------------------------------------------------------------------------- */
window.CATEGORIES = {
  primaire: {
    label: "Primaire",
    tagline: "CI · CE1 · CE2 · CM1 · CM2",
    description: "Les apprentissages fondamentaux : lire, écrire, compter et découvrir le monde, pas à pas.",
    icon: "pencil",
    accent: "sky"
  },
  college: {
    label: "Collège",
    tagline: "De la Sixième à la Troisième",
    description: "Consolider les bases et découvrir de nouvelles matières, de la Sixième à la Troisième.",
    icon: "layers",
    accent: "blue"
  },
  secondaire: {
    label: "Secondaire",
    tagline: "Seconde · Première · Terminale",
    description: "Approfondir les connaissances et préparer le baccalauréat avec des ressources adaptées.",
    icon: "graduation",
    accent: "navy"
  }
};

/* --------------------------------------------------------------------------
 * Niveaux scolaires
 * `group` désigne le groupe de matières ; `excludeSubjects` retire des matières
 * pour ce niveau (exception : pas de Physique-Chimie en Sixième ni Cinquième).
 * -------------------------------------------------------------------------- */
window.LEVELS = [
  { id: "ci", label: "CI", category: "primaire", group: "primaire", tagline: "Cours d'initiation", order: 1 },
  { id: "ce1", label: "CE1", category: "primaire", group: "primaire", tagline: "Cours élémentaire 1re année", order: 2 },
  { id: "ce2", label: "CE2", category: "primaire", group: "primaire", tagline: "Cours élémentaire 2e année", order: 3 },
  { id: "cm1", label: "CM1", category: "primaire", group: "primaire", tagline: "Cours moyen 1re année", order: 4 },
  { id: "cm2", label: "CM2", category: "primaire", group: "primaire", tagline: "Cours moyen 2e année", order: 5 },
  { id: "sixieme", label: "Sixième", category: "college", group: "college", excludeSubjects: ["physique-chimie"], tagline: "Cycle d'observation", order: 6 },
  { id: "cinquieme", label: "Cinquième", category: "college", group: "college", excludeSubjects: ["physique-chimie"], tagline: "Cycle d'observation", order: 7 },
  { id: "quatrieme", label: "Quatrième", category: "college", group: "college", tagline: "Cycle central", order: 8 },
  { id: "troisieme", label: "Troisième", category: "college", group: "college", tagline: "Préparation au brevet", order: 9 },
  { id: "seconde", label: "Seconde", category: "secondaire", group: "seconde", tagline: "Tronc commun", order: 10 },
  { id: "premiere", label: "Première", category: "secondaire", group: "premiere-terminale", tagline: "Cycle terminal", order: 11 },
  { id: "terminale", label: "Terminale", category: "secondaire", group: "premiere-terminale", tagline: "Préparation au baccalauréat", order: 12 }
];

/* --------------------------------------------------------------------------
 * Types de ressources
 * -------------------------------------------------------------------------- */
window.RESOURCE_TYPES = {
  cours: {
    label: "Cours",
    tagline: "Leçons et cours complets",
    description: "Des cours structurés et progressifs pour comprendre chaque notion.",
    icon: "book-open"
  },
  exercices: {
    label: "Exercices",
    tagline: "S'entraîner et appliquer",
    description: "Des séries d'exercices variés pour mettre en pratique ses connaissances.",
    icon: "pencil"
  },
  corriges: {
    label: "Corrigés",
    tagline: "Vérifier et comprendre",
    description: "Des corrigés détaillés et des annales pour progresser avec méthode.",
    icon: "check-circle"
  },
  devoirs: {
    label: "Devoirs",
    tagline: "S'exercer en conditions réelles",
    description: "Des devoirs surveillés et devoirs maison pour s'entraîner.",
    icon: "clipboard"
  },
  compositions: {
    label: "Compositions",
    tagline: "Préparer les évaluations",
    description: "Des compositions et épreuves types pour préparer les examens.",
    icon: "file-text"
  },
  documents: {
    label: "Documents pédagogiques",
    tagline: "Pour aller plus loin",
    description: "Supports complémentaires, fiches et documents pour approfondir.",
    icon: "folder"
  }
};

window.LANGUAGES = ["Français", "Arabe", "Anglais"];

/* --------------------------------------------------------------------------
 * Catalogue des ressources
 * Chaque ressource précise :
 *   category : primaire | college | secondaire
 *   level    : identifiant d'un niveau de window.LEVELS
 *   subject  : identifiant d'une matière de window.SUBJECTS
 *   type     : identifiant d'un type de window.RESOURCE_TYPES
 *   audience : public d'origine de la ressource (information conservée)
 * -------------------------------------------------------------------------- */
window.BOOKS = [
  {
    id: "apprenez-a-programmer-en-c",
    title: "Apprenez à programmer en C !",
    subtitle: "Le guide complet pour débuter en langage C",
    author: "Mathieu Nebra",
    source: "OpenClassrooms",
    year: 2013,
    pages: 409,
    language: "Français",
    audience: "Tous publics",
    category: "secondaire",
    level: "terminale",
    subject: "informatique",
    type: "cours",
    file: "books/apprenez-a-programmer-en-c.pdf",
    size: "9,7 Mo",
    featured: true,
    tags: ["Langage C", "Programmation", "Débutant"],
    description:
      "Un cours complet et pédagogique pour découvrir le langage C et poser des bases solides en programmation. Variables, conditions, boucles, fonctions, tableaux, pointeurs et fichiers : chaque notion est expliquée pas à pas, avec des exemples concrets pour progresser à son rythme.",
    cover: {
      palette: "azure",
      motif: "code",
      lines: ["Apprenez à", "programmer", "en C !"],
      titleSize: 43,
      note: "LE GUIDE COMPLET POUR DÉBUTER"
    },
    preview: "assets/img/previews/apprenez-a-programmer-en-c.jpg"
  },
  {
    id: "physique-terminale-s",
    title: "Physique Terminale S",
    subtitle: "218 exercices corrigés",
    author: "Mohamed Caambane",
    source: "Manuel scolaire",
    year: null,
    pages: 250,
    language: "Français",
    audience: "Lycée",
    category: "secondaire",
    level: "terminale",
    subject: "physique-chimie",
    type: "exercices",
    file: "books/physique-terminale-s.pdf",
    size: "7,8 Mo",
    featured: true,
    tags: ["Terminale S", "Exercices corrigés", "Baccalauréat"],
    description:
      "Un manuel progressif et illustré pour réviser tout le programme de physique en Terminale S : rappels de cours, conseils de méthode et 218 exercices corrigés couvrant la mécanique, l'électromagnétisme, l'électricité et la mécanique relativiste.",
    cover: {
      palette: "midnight",
      motif: "orbit",
      lines: ["Physique", "Terminale S"],
      titleSize: 50,
      note: "218 EXERCICES CORRIGÉS"
    },
    preview: "assets/img/previews/physique-terminale-s.jpg"
  },
  {
    id: "algebre-3-lineaire",
    title: "Algèbre 3 — Algèbre linéaire",
    subtitle: "Cours de première année universitaire (MI, S2)",
    author: "Abdelkader Zekhnini",
    source: "Université Mohammed Premier — Oujda",
    year: 2026,
    pages: 135,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "mathematiques",
    type: "cours",
    file: "books/algebre-3-lineaire.pdf",
    size: "1,3 Mo",
    tags: ["Algèbre linéaire", "Matrices", "Espaces vectoriels"],
    description:
      "Cours complet d'algèbre linéaire pour la première année universitaire (MI, S2) : matrices, déterminants, systèmes d'équations linéaires, espaces vectoriels et applications linéaires. Chaque chapitre se termine par des exercices variés pour s'entraîner.",
    cover: {
      palette: "royal",
      motif: "matrix",
      lines: ["Algèbre 3", "Algèbre", "linéaire"],
      titleSize: 44,
      note: "MATRICES & ESPACES VECTORIELS"
    },
    preview: "assets/img/previews/algebre-3-lineaire.jpg"
  },
  {
    id: "la-science-divine-et-la-spiritualite",
    title: "La Science divine et la spiritualité",
    subtitle: "Tome 1 — Ilmoul Rabaniyyah wal Rouhaniyyah",
    author: "Brahima Ouattara",
    source: "Édition numérique",
    year: null,
    pages: 425,
    language: "Français",
    audience: "Tous publics",
    category: "secondaire",
    level: "premiere",
    subject: "spiritualite",
    type: "documents",
    file: "books/la-science-divine-et-la-spiritualite.pdf",
    size: "14,3 Mo",
    tags: ["Spiritualité", "Réflexion", "Tome 1"],
    description:
      "Un ouvrage de réflexion spirituelle consacré à la science divine et à la spiritualité (Ilmoul Rabaniyyah wal Rouhaniyyah). L'auteur y explore les enseignements mystiques, le cheminement intérieur et le sens profond de la foi.",
    cover: {
      palette: "indigo",
      motif: "mandala",
      lines: ["La Science", "divine & la", "spiritualité"],
      titleSize: 41,
      note: "TOME 1 · ILMOUL RABANIYYAH"
    },
    preview: "assets/img/previews/la-science-divine-et-la-spiritualite.jpg"
  },
  {
    id: "programmation-orientee-objet-java",
    title: "Programmation orientée objet en Java",
    subtitle: "De la plateforme Java aux classes et objets",
    author: "Mohammed Gabli",
    source: "Université Mohammed Premier — Oujda",
    year: 2018,
    pages: 116,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "informatique",
    type: "cours",
    file: "books/programmation-orientee-objet-java.pdf",
    size: "1,2 Mo",
    tags: ["Java", "POO", "Classes & objets"],
    description:
      "Conçu pour les étudiants de licence en informatique, ce support retrace les fondements de la programmation orientée objet avec Java. De la plateforme Java aux classes et objets, il accompagne la découverte des principes essentiels : encapsulation, héritage, polymorphisme, classes abstraites et interfaces.",
    cover: {
      palette: "cobalt",
      motif: "objects",
      lines: ["Programmation", "orientée objet", "en Java"],
      titleSize: 40,
      note: "COURS UNIVERSITAIRE · SMI S5"
    },
    preview: "assets/img/previews/programmation-orientee-objet-java.jpg"
  },
  {
    id: "analyse-combinatoire-probabilites",
    title: "Analyse combinatoire & probabilités",
    subtitle: "Calcul des probabilités — Chapitre 1",
    author: "M. L. Diagne",
    source: "Université Iba Der Thiam de Thiès",
    year: 2026,
    pages: 258,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "mathematiques",
    type: "cours",
    file: "books/analyse-combinatoire-probabilites.pdf",
    size: "1,9 Mo",
    tags: ["Probabilités", "Dénombrement", "Combinatoire"],
    description:
      "Un support de cours vivant et illustré pour maîtriser l'analyse combinatoire : principes fondamentaux du dénombrement, factorielles, permutations, arrangements et combinaisons, avec application au calcul des probabilités. Idéal pour réviser les bases avant d'aborder les probabilités.",
    cover: {
      palette: "denim",
      motif: "dice",
      lines: ["Analyse", "combinatoire", "& probabilités"],
      titleSize: 41,
      note: "DÉNOMBREMENT & PROBABILITÉS"
    },
    preview: "assets/img/previews/analyse-combinatoire-probabilites.jpg"
  },
  {
    id: "programmation-web-1",
    title: "Programmation Web 1",
    subtitle: "Internet, HTML, CSS et JavaScript",
    author: "Youssef Douzi",
    source: "Université Mohammed Premier — Oujda",
    year: 2026,
    pages: 521,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "premiere",
    subject: "informatique",
    type: "cours",
    file: "books/programmation-web-1.pdf",
    size: "6,4 Mo",
    featured: true,
    tags: ["HTML", "CSS", "JavaScript", "Web"],
    description:
      "Un cours complet de programmation web pour partir de zéro : fonctionnement d'Internet et du Web, architecture client-serveur, puis création de pages avec HTML, CSS et JavaScript. Les notions sont présentées progressivement, avec de nombreux exemples et supports de cours.",
    cover: {
      palette: "ocean",
      motif: "browser",
      lines: ["Programmation", "Web 1"],
      titleSize: 43,
      note: "HTML · CSS · JAVASCRIPT"
    },
    preview: "assets/img/previews/programmation-web-1.jpg"
  },
  {
    id: "mecanique-du-point-materiel",
    title: "Mécanique du point matériel",
    subtitle: "Cours de mécanique — Filière MIP, S1",
    author: "A. Errahmani",
    source: "Université Mohammed Premier — Oujda",
    year: 2024,
    pages: 51,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "physique-chimie",
    type: "cours",
    file: "books/mecanique-du-point-materiel.pdf",
    size: "1,2 Mo",
    tags: ["Mécanique", "Cinématique", "Vecteurs"],
    description:
      "Cours de mécanique du point matériel pour la filière MIP (S1) : outils mathématiques (vecteurs, produits scalaire et vectoriel), systèmes de coordonnées, cinématique du point, mouvements et changements de référentiel. Un support rigoureux et progressif pour bien démarrer la physique universitaire.",
    cover: {
      palette: "steel",
      motif: "trajectories",
      lines: ["Mécanique", "du point", "matériel"],
      titleSize: 43,
      note: "CINÉMATIQUE & DYNAMIQUE"
    },
    preview: "assets/img/previews/mecanique-du-point-materiel.jpg"
  },
  {
    id: "architecture-des-ordinateurs",
    title: "Architecture des ordinateurs",
    subtitle: "Du codage binaire aux circuits et processeurs",
    author: "Jeremy Fix",
    source: "Support de cours universitaire",
    year: 2017,
    pages: 127,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "informatique",
    type: "cours",
    file: "books/architecture-des-ordinateurs.pdf",
    size: "2,4 Mo",
    tags: ["Architecture", "Binaire", "Circuits logiques"],
    description:
      "Ce support d'architecture des ordinateurs remonte la chaîne du calcul, du codage binaire aux circuits logiques, puis aux processeurs et à la mémoire. Une approche rigoureuse et illustrée, issue d'un cours universitaire, pour comprendre ce qui se joue vraiment derrière l'exécution d'un programme.",
    cover: {
      palette: "ice",
      motif: "chip",
      lines: ["Architecture", "des", "ordinateurs"],
      titleSize: 42,
      note: "DU BIT AU PROCESSEUR"
    },
    preview: "assets/img/previews/architecture-des-ordinateurs.jpg"
  },
  {
    id: "examens-nationaux-maths-2bac-sm",
    title: "Examens nationaux corrigés — Maths 2BAC SM",
    subtitle: "2008 – 2025",
    author: "Mohamed Souhail",
    source: "MTM Group — Casablanca",
    year: 2026,
    pages: 732,
    language: "Français",
    audience: "Lycée",
    category: "secondaire",
    level: "terminale",
    subject: "mathematiques",
    type: "corriges",
    file: "books/examens-nationaux-maths-2bac-sm.pdf",
    size: "3,1 Mo",
    featured: true,
    tags: ["Baccalauréat", "Annales", "Corrigés", "Sciences Maths"],
    description:
      "Plus de quinze années d'épreuves nationales de mathématiques (Bac Sciences Mathématiques, sessions normale et rattrapage) accompagnées de corrigés détaillés. Un outil de révision complet pour préparer l'échéance avec méthode.",
    cover: {
      palette: "navy",
      motif: "exam",
      lines: ["Examens", "nationaux", "corrigés"],
      titleSize: 43,
      note: "MATHS · 2BAC SM · 2008–2025"
    },
    preview: "assets/img/previews/examens-nationaux-maths-2bac-sm.jpg"
  },
  {
    id: "algebre-cours-maths-1",
    title: "Algèbre — Cours de Mathématiques 1",
    subtitle: "Logique, ensembles, applications et structures algébriques",
    author: "Mustapha Mechab",
    source: "Cours LMD Sciences et Techniques",
    year: null,
    pages: 60,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "mathematiques",
    type: "cours",
    file: "books/algebre-cours-maths-1.pdf",
    size: "0,4 Mo",
    tags: ["Algèbre", "Logique", "Structures"],
    description:
      "Un cours d'algèbre de première année LMD (Maths 1) qui couvre les éléments de logique, la théorie des ensembles et applications, puis les structures algébriques (groupes, anneaux). Rédigé dans un souci de clarté pour les étudiants en sciences et techniques.",
    cover: {
      palette: "sky",
      motif: "venn",
      lines: ["Algèbre"],
      titleSize: 66,
      note: "COURS DE MATHÉMATIQUES · MATHS 1"
    },
    preview: "assets/img/previews/algebre-cours-maths-1.jpg"
  },
  {
    id: "analyse-2",
    title: "Analyse 2",
    subtitle: "Primitives et calcul intégral — Filière MI, S2",
    author: "Zouheir Amara",
    source: "Cours universitaire",
    year: null,
    pages: 80,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "mathematiques",
    type: "cours",
    file: "books/analyse-2.pdf",
    size: "0,4 Mo",
    tags: ["Analyse", "Intégrales", "Primitives"],
    description:
      "Cours d'analyse de semestre 2 (filière MI) consacré au calcul intégral : primitives, intégrale de Riemann, méthodes d'intégration et applications. Un support structuré avec définitions, propriétés et exemples pour maîtriser pas à pas le calcul des intégrales.",
    cover: {
      palette: "cerulean",
      motif: "integral",
      lines: ["Analyse 2"],
      titleSize: 60,
      note: "PRIMITIVES & CALCUL INTÉGRAL"
    },
    preview: "assets/img/previews/analyse-2.jpg"
  },
  {
    id: "reseaux-tcp-ip",
    title: "Les Réseaux sur TCP/IP",
    subtitle: "Cours de réseaux informatiques — SMI S5",
    author: "Ibtissam Arrassen",
    source: "Cours universitaire",
    year: 2019,
    pages: 258,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "informatique",
    type: "cours",
    file: "books/reseaux-tcp-ip.pdf",
    size: "3,9 Mo",
    tags: ["Réseaux", "TCP/IP", "Adressage IP", "Routage"],
    description:
      "Ce support de cours présente les fondamentaux des réseaux informatiques et la suite des protocoles TCP/IP : modèles en couches (OSI et TCP/IP), topologies, adressage IP, ARP, DNS, routage et sous-réseaux, puis transport avec UDP et TCP. Une référence claire pour les étudiants en informatique.",
    cover: {
      palette: "slateblue",
      motif: "network",
      lines: ["Les Réseaux", "sur TCP/IP"],
      titleSize: 46,
      note: "TCP/IP · OSI · ROUTAGE"
    },
    preview: "assets/img/previews/reseaux-tcp-ip.jpg"
  },
  {
    id: "pointeurs-en-c",
    title: "Les pointeurs en C",
    subtitle: "Chapitre 4 — Mémoire et adresses",
    author: "Support de cours",
    source: "Cours de programmation en C",
    year: null,
    pages: 27,
    language: "Français",
    audience: "Licence",
    category: "secondaire",
    level: "terminale",
    subject: "informatique",
    type: "documents",
    file: "books/pointeurs-en-c.pdf",
    size: "0,1 Mo",
    tags: ["Langage C", "Pointeurs", "Mémoire"],
    description:
      "Un chapitre ciblé et efficace pour comprendre les pointeurs en langage C : déclaration, opérateurs & et *, accès aux variables pointées et manipulation de la mémoire, accompagné d'exemples de code commentés. Parfait pour réviser rapidement l'un des concepts clés du C.",
    cover: {
      palette: "night",
      motif: "pointer",
      lines: ["Les pointeurs", "en C"],
      titleSize: 48,
      note: "MÉMOIRE & ADRESSES"
    },
    preview: "assets/img/previews/pointeurs-en-c.jpg"
  },
  {
    id: "fakihatou-toulab",
    title: "Fakihatou Toulab",
    subtitle: "فاكهة الطلاب — Poème spirituel en arabe",
    author: "El Hadj Malick Sy",
    source: "Texte classique",
    year: null,
    pages: 40,
    language: "Arabe",
    audience: "Tous publics",
    category: "secondaire",
    level: "premiere",
    subject: "spiritualite",
    type: "documents",
    file: "books/fakihatou-toulab.pdf",
    size: "14,6 Mo",
    tags: ["Arabe", "Poésie", "Spiritualité"],
    description:
      "Un poème spirituel en langue arabe composé par El Hadj Malick Sy (1855–1922), grande figure de l'islam soufi en Afrique de l'Ouest. Un texte calligraphié à découvrir, lire et méditer.",
    cover: {
      palette: "powder",
      motif: "arabesque",
      lines: ["فاكهة", "الطلاب"],
      titleSize: 62,
      note: "POÈME SPIRITUEL EN ARABE",
      rtl: true
    },
    preview: "assets/img/previews/fakihatou-toulab.jpg"
  }
];
