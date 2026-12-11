/**
 * src/lib/navigation.js
 * ----------------------------------------------------------------------------
 * Source unique de la navigation : catégories (« groupes ») → pages.
 *
 * Tout le reste en découle automatiquement :
 *   - les routes (App.jsx),
 *   - la barre du haut / du bas (Navbar.jsx),
 *   - la barre de sous-onglets (SousOnglets.jsx), affichée seulement si le
 *     groupe a PLUS D'UNE page.
 *
 * Il n'y a plus de page d'accueil : « / » ouvre la catégorie de départ
 * (GROUPE_DEPART, Money), sur son dernier sous-onglet consulté.
 *
 * Ajouter un sous-onglet (ex. Health > Sommeil) =
 *   1. une ligne dans `pages` ci-dessous,
 *   2. le composant de la page dans COMPOSANTS_PAGES (App.jsx).
 * Rien d'autre à modifier : la barre de sous-onglets apparaît toute seule.
 *
 * Noms affichés (mélange voulu) : les catégories de la barre principale en
 * anglais (Money, Routine, Health, News and markets), les sous-onglets en
 * français — sauf « Investment ». Le titre d'une page reprend EXACTEMENT le
 * label de son onglet : un écran = un seul nom.
 *
 * Champs d'un groupe :
 *   id          identifiant stable (sert de clé de mémoire, ne pas renommer)
 *   label       nom affiché (barre du haut, titre mobile, cartes)
 *   labelCourt  nom affiché dans la barre du bas mobile (facultatif)
 *   icon        icône Lucide
 *   base        URL racine du groupe (/money…) qui redirige vers le dernier
 *               sous-onglet ouvert — seulement pour les groupes à sous-pages
 *   description phrase de présentation de la catégorie
 *   utilitaire  true = hors navigation principale (Réglages → engrenage)
 *   pages[]     { id, label, path }
 * ----------------------------------------------------------------------------
 */
import {
  CalendarCheck, HeartPulse, Newspaper, Settings, Wallet,
} from 'lucide-react'

export const GROUPES = [
  {
    id: 'money',
    label: 'Money',
    icon: Wallet,
    base: '/money',
    description: 'Enveloppes, patrimoine, dettes et investissements.',
    pages: [
      { id: 'enveloppes', label: 'Enveloppes', path: '/money/enveloppes' },
      { id: 'graphes-dettes', label: 'Graphes & Dettes', path: '/money/graphes-dettes' },
      { id: 'investment', label: 'Investment', path: '/money/investment' },
    ],
  },
  {
    id: 'routine',
    label: 'Routine',
    icon: CalendarCheck,
    base: '/routine',
    description: 'Ton programme du jour et tes habitudes.',
    pages: [
      { id: 'programme-du-jour', label: 'Programme du jour', path: '/routine/programme-du-jour' },
      { id: 'habitudes', label: 'Habitudes', path: '/routine/habitudes' },
    ],
  },
  {
    id: 'health',
    label: 'Health',
    icon: HeartPulse,
    base: '/health',
    description: 'Tes séances et ton suivi sportif.',
    pages: [
      { id: 'sport', label: 'Sport', path: '/health/sport' },
    ],
  },
  {
    id: 'news',
    label: 'News and markets',
    labelCourt: 'News',
    icon: Newspaper,
    description: "L'actualité éco, les marchés et ton portefeuille en direct.",
    pages: [{ id: 'news', label: 'News and markets', path: '/news' }],
  },
  {
    id: 'reglages',
    label: 'Réglages',
    icon: Settings,
    utilitaire: true,
    pages: [{ id: 'reglages', label: 'Réglages', path: '/reglages' }],
  },
]

/** Groupes de la navigation principale (barre du haut PC, barre du bas mobile). */
export const GROUPES_PRINCIPAUX = GROUPES.filter((g) => !g.utilitaire)

/** Catégorie ouverte à l'arrivée sur l'app (URL « / »). */
export const GROUPE_DEPART = GROUPES.find((g) => g.id === 'money')

/** Groupe Réglages (engrenage de la barre du haut). */
export const GROUPE_REGLAGES = GROUPES.find((g) => g.id === 'reglages')

/** Toutes les pages, à plat, avec l'id de leur groupe. */
export const PAGES = GROUPES.flatMap((g) =>
  g.pages.map((p) => ({ ...p, groupeId: g.id }))
)

/** Anciennes URL (favoris, historique) → nouvelles URL. */
export const ANCIENNES_URLS = {
  '/graphes-dettes': '/money/graphes-dettes',
  '/investments': '/money/investment',
  '/sport': '/health/sport',
}

/** id de la zone de contenu pilotée par les sous-onglets (aria-controls). */
export const ID_PANNEAU_SOUS_ONGLET = 'panneau-sous-onglet'

/** true si le groupe doit afficher une barre de sous-onglets. */
export function aDesSousOnglets(groupe) {
  return !!groupe && groupe.pages.length > 1
}

/**
 * Retrouve le groupe et la page correspondant à une URL.
 * Renvoie { groupe, page } — page est null sur l'URL racine d'un groupe
 * (/money), qui n'est qu'une redirection. Renvoie null si l'URL est inconnue.
 */
export function trouverPage(pathname) {
  const chemin = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  for (const groupe of GROUPES) {
    const page = groupe.pages.find((p) => p.path === chemin)
    if (page) return { groupe, page }
    if (groupe.base === chemin) return { groupe, page: null }
  }
  return null
}

// ----------------------------------------------------------------------------
// Mémoire du dernier sous-onglet ouvert, par groupe.
// localStorage peut être indisponible (navigation privée, quota, stockage
// bloqué) : chaque accès est protégé par try/catch et une copie en mémoire
// garde le comportement pendant la session quoi qu'il arrive.
// ----------------------------------------------------------------------------
const CLE_MEMOIRE = 'tc:nav:dernier-sous-onglet'
let memoire = null

function lireMemoire() {
  if (memoire) return memoire
  memoire = {}
  try {
    const brut = JSON.parse(localStorage.getItem(CLE_MEMOIRE) ?? 'null')
    if (brut && typeof brut === 'object' && !Array.isArray(brut)) {
      for (const [cle, valeur] of Object.entries(brut)) {
        if (typeof valeur === 'string') memoire[cle] = valeur
      }
    }
  } catch {
    /* stockage illisible ou JSON corrompu : on repart de zéro */
  }
  return memoire
}

/** Retient `pageId` comme dernier sous-onglet ouvert du groupe `groupeId`. */
export function memoriserSousOnglet(groupeId, pageId) {
  const m = lireMemoire()
  if (m[groupeId] === pageId) return
  m[groupeId] = pageId
  try {
    localStorage.setItem(CLE_MEMOIRE, JSON.stringify(m))
  } catch {
    /* stockage indisponible : la mémoire de session suffit */
  }
}

/**
 * URL à ouvrir quand on clique sur un groupe : le dernier sous-onglet
 * mémorisé s'il existe encore, sinon la première page du groupe.
 */
export function cheminDuGroupe(groupe) {
  const idMemorise = lireMemoire()[groupe.id]
  const page = groupe.pages.find((p) => p.id === idMemorise) ?? groupe.pages[0]
  return page.path
}
