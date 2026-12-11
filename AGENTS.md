# Consignes pour les assistants IA — Tom's Cabinet

Application personnelle (budget, routine, sport, actualités).
Stack : React 19 + Vite, Tailwind CSS 3, Framer Motion, Supabase, PWA, déployée
sur Vercel. Détails : `README.md`.

## Règles du projet

- **Français partout** : interface, noms de variables et de fonctions, commentaires, messages de commit.
- **Design system « Twilight »** : réutiliser les jetons et les classes existants.
  - Jetons : `src/styles/tokens.css`.
  - Classes : `typography.css`, `globals.css`, couleurs Tailwind branchées sur les jetons.
  - Pas de couleur ni de style codés en dur sans raison.
  - Thème sombre : `[data-theme="dark"]` ; vérifier chaque changement en clair **et** en sombre.
- **Reset CSS** : `button` et `input` ont `border: none`. Une bordure Tailwind sur ces éléments demande aussi `border-solid`.
- **Accessibilité** :
  - zones tactiles ≥ 44 px, focus visible ;
  - rôles et attributs ARIA (`aria-current`, `aria-pressed`, `tablist`/`tab`…) ;
  - respect de `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` dans `Layout.jsx`).
- **Mobile d'abord** : tester à 390 px (téléphone) et ≥ 1280 px (PC). Le seuil PC est `md:` = 768 px (`useIsDesktop`).
- **Navigation** : source unique dans `src/lib/navigation.js`. Pour ajouter un sous-onglet, voir `README.md`, section « Ajouter un sous-onglet ».
- **Pas de données personnelles dans le code** : les pages (Routine, Sport…) démarrent vides, chacun ajoute les siennes.

## À ne pas toucher sans l'accord explicite du propriétaire

- Supabase : schéma, migrations (`migrations/`), règles RLS, authentification Google.
- La configuration de déploiement (`vercel.json`, `vite.config.js` côté PWA).
- La branche `main` : un push sur `main` **déploie en production** (Vercel).

## Avant de livrer

```bash
npm run lint
npm test
npm run build
```

`npm run build` affiche déjà un avertissement « chunks larger than 500 kB ». Il ne faut pas en ajouter de nouveau.

## Verre liquide (capsules translucides)

**Lire `docs/verre-liquide.md` avant de créer ou modifier du verre liquide.**
- Pour un sélecteur : réutiliser `<SelecteurVerre>` (`src/components/verre/`).
- Pour une navigation : reprendre le motif de `SousOnglets.jsx`.

Règles essentielles (des bugs réels sont derrière) :
- `--verre-flou` = flou seul, **jamais** `saturate()` ni `brightness()`. Sinon flash orange au changement d'onglet et au rechargement.
- Ne pas retirer la scène isolée `.metaball-scene` de `MetaballFond.jsx`. Elle empêche le verre de voir l'or « brut ».
- Pas de `layoutId` pour une pastille ou un trait qui glisse : utiliser `<PastilleVerre actif>` / `IndicateurGlissant`, mesurés dans leur propre barre. Sinon la pastille arrive « du bas » (barre collante + retour en haut de page) ou depuis l'ancienne barre.
- Arrondi sur l'élément `.verre-liquide` lui-même. Pas de verre imbriqué dans du verre.
