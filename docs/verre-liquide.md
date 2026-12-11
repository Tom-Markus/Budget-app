# Verre liquide — guide et règles anti-bug

Le « verre liquide » est la capsule translucide des sous-onglets (Money, Routine…)
et des sélecteurs (*Semaine type · Vacances*, *Papa · Maman*, *Semaine · Mois*
du graphique des habitudes, jours de la semaine de Sport, périodes
*7J · 30J · 3M · TOUT* de Graphes & Dettes, du Grand Livre et du graphique
d'une enveloppe, *24h · 7j · 3M · 1A · 5A* du graphe des marchés dans News,
thème *Clair · Sombre* des Réglages), et des onglets de
catégories de News sur téléphone. On le retrouve aussi
sur les boutons secondaires posés sur le fond doré (Importer, Copier un jour,
Modifier, Actualiser), la capsule *À répartir* (Money > Enveloppes) et les
notifications (verre « dense »).
Ce guide explique comment le réutiliser ailleurs **sans réintroduire les bugs
déjà corrigés**. À lire avant de toucher aux classes `.verre-liquide*`, aux
jetons `--verre-*` ou au fond `MetaballFond`.

---

## 1. Les pièces

| Pièce | Où | Rôle |
|---|---|---|
| Jetons `--verre-*` | `src/styles/tokens.css` (clair **et** `[data-theme="dark"]`) | Toutes les valeurs : fond, bord, arête, brillance, reflets, ombre, flou, pastille |
| `.verre-liquide` | `src/styles/globals.css` | La capsule : fond translucide + flou de l'arrière-plan + arête lumineuse (`::before`) + brillance (`::after`) |
| `.verre-liquide-pastille` | `src/styles/globals.css` | La pastille plus dense qui marque l'option active |
| `<PastilleVerre actif>` | `src/components/verre/PastilleVerre.jsx` | La pastille animée (glisse d'une option à l'autre, ressort Framer Motion) |
| `<IndicateurGlissant>` | `src/components/IndicateurGlissant.jsx` | Le moteur commun : mesure l'option active **dans sa barre** et y fait glisser l'indicateur (pastilles de verre, traits dorés de la navigation) |
| `<SelecteurVerre>` | `src/components/verre/SelecteurVerre.jsx` | Sélecteur prêt à l'emploi (boutons à bascule) |
| `<BoutonVerre>` + `.verre-bouton` | `src/components/verre/BoutonVerre.jsx`, `globals.css` | Bouton secondaire en verre (44 px, focus, enfoncement au toucher) |
| `.verre-dense` + jetons `--verre-fond-dense`, `--verre-flou-dense` | `globals.css`, `tokens.css` | Verre plus couvrant pour ce qui flotte au-dessus du **contenu** (notifications) |
| `<FiltreCourbeVerre>` + `.courbe-verre` + jetons `--courbe-verre-*` | `src/components/verre/`, `globals.css`, `tokens.css` | Filtre SVG qui fait du trait d'une courbe un tube de verre (Patrimoine, Graphes & Dettes). Essai : à n'étendre qu'à bon escient |
| `SousOnglets.jsx` | `src/components/` | Le même verre pour une **navigation** (liens, `role="tab"`) |
| `MetaballFond.jsx` | `src/components/` | Le fond doré animé que le verre floute (voir règle 2) |

---

## 2. Recettes

### Un sélecteur à options (le cas le plus courant)

```jsx
import SelecteurVerre from '../components/verre/SelecteurVerre'

<SelecteurVerre
  label="Période affichée"                // nom lu par les lecteurs d'écran
  options={[
    { id: 'jour', label: 'Jour', Icone: Sun },   // Icone : facultative (lucide-react)
    { id: 'mois', label: 'Mois' },
  ]}
  valeur={periode}
  onChange={setPeriode}
/>
```

Rien d'autre à faire : 44 × 44 px minimum, focus visible, `aria-pressed`,
pastille animée, thème sombre, repli opaque, tout est inclus.

Options :
- `labelLong` dans une option : nom complet lu par les lecteurs d'écran (et
  infobulle) quand le libellé affiché est abrégé (`{ id: '7J', label: '7J',
  labelLong: '7 jours' }`) ;
- `iconesToujours` : garder les icônes sur téléphone (par défaut elles sont
  masquées pour gagner de la place).

Un même contrôle (ex. le choix de période) doit avoir partout le même
aspect : réutiliser `SelecteurVerre` plutôt qu'une version maison.

### Une barre de navigation entre pages

Copier le motif de `SousOnglets.jsx` (liens + `role="tablist"`/`"tab"`,
flèches du clavier, `aria-selected`). Ne pas utiliser `SelecteurVerre` pour
naviguer : ses boutons n'annoncent pas un changement de page.

### Une surface de verre simple (carte, barre flottante…)

```jsx
<div className="verre-liquide rounded-2xl p-4">…</div>
```

- Mettre l'arrondi (`rounded-*`) **sur l'élément lui-même** : l'arête et la
  brillance le reprennent (`border-radius: inherit`).
- `position: relative` est déjà dans la classe ; `sticky`, `fixed` ou
  `absolute` (Tailwind) passent devant sans souci.
- Texte : `text-encre` (principal) / `text-encre-secondaire` (secondaire).
  Pas de couleur en dur.

### Un bouton secondaire

```jsx
import BoutonVerre from '../components/verre/BoutonVerre'

<BoutonVerre onClick={ouvrir} aria-label="Importer un programme">
  <ClipboardPaste size={15} aria-hidden="true" />
  Importer
</BoutonVerre>
```

- Pour les actions **secondaires** posées sur le fond doré. L'action
  principale d'un écran reste un bouton plein (bordeaux) : le verre doit
  s'effacer derrière elle.
- Un bouton qui change d'aspect selon un état (ex. *Modifier* / *Terminé*
  des Habitudes) reste **un seul** `<button>` dont on change les classes
  (`verre-liquide verre-bouton` ↔ fond plein) : remplacer l'élément ferait
  perdre le focus clavier.

### Quelque chose qui flotte au-dessus du contenu (notification…)

Ajouter `verre-dense` à `verre-liquide`. Le verre normal est réglé pour
le fond doré : au-dessus d'une carte, on lirait le texte de dessous à
travers. Le verre dense garde l'arête et la brillance, avec un fond plus
couvrant et un flou plus fort (toujours **flou seul**, règle 1).

### Quand NE PAS mettre de verre

- Sur une carte opaque, sans rien derrière à flouter : le verre n'y est
  qu'une pastille blanchâtre (exception : les sélecteurs, pour qu'un même
  contrôle ait partout le même aspect).
- Les cartes et tuiles pleines de chiffres, les formulaires des pop-ups,
  les actions principales, les barres de navigation bleu nuit (identité de
  l'app ; l'or actif se lirait mal sur du verre clair).

### Une pastille dans un composant maison

Une seule pastille par barre, posée en **premier enfant** de la barre. Chaque
option est un enfant direct de la barre et porte `data-pastille` :

```jsx
<div className="verre-liquide relative flex rounded-full …">
  <PastilleVerre actif={valeurActive} />
  {options.map((option) => (
    <button
      key={option.valeur}
      data-pastille={option.valeur === valeurActive ? 'actif' : 'option'}
      className="relative …"
    >
      <span className="relative">{option.label}</span>   {/* relative : passe devant la pastille */}
    </button>
  ))}
</div>
```

La barre doit être `relative` (la pastille s'y positionne en `absolute`).

---

## 3. Règles anti-bug (chacune correspond à un bug réel)

1. **Flou seul : jamais de `saturate()` ni de `brightness()` dans `--verre-flou`.**
   Chrome ne les applique que par moments (pendant un fondu d'opacité ailleurs
   dans la page : changement d'onglet, rechargement). Résultat : la capsule
   virait à l'orange vif pendant ~0,2 s. `--verre-flou: blur(12px)` partout.

2. **Ne pas retirer la « scène isolée » de `MetaballFond`** (`.metaball-scene` :
   `isolation: isolate` + vélin et grain repeints dedans).
   Les bulles dorées se fondent dans le vélin par `mix-blend-mode`
   (`multiply` en clair, `screen` en sombre). Sans groupe isolé, le
   `backdrop-filter` du verre recevait parfois l'or **brut, non fusionné**
   → flash orange (pire en sombre). Même règle pour tout futur élément en
   `mix-blend-mode` placé derrière du verre : l'enfermer dans un groupe isolé
   qui contient aussi son fond.

3. **Ne pas remplacer `inset: 0` des couches `::before`/`::after` par une valeur
   négative.** Une capsule qui défile (`overflow-x: auto`) les rognerait.

4. **Garder `isolation: isolate` et `z-index: -1` des couches.** C'est ce qui
   les place entre le fond de l'élément et son contenu. Ne pas réutiliser
   `::before`/`::after` d'un élément `.verre-liquide` pour autre chose.

5. **Pas de `layoutId` pour une pastille ou un trait qui glisse : utiliser
   `IndicateurGlissant`** (ou `PastilleVerre`, qui s'appuie dessus).
   Deux bugs réels avec `layoutId` :
   - Framer Motion relie tous les éléments qui partagent un `layoutId`,
     **même si l'ancien vient d'être démonté** : en passant de Money à
     Routine, la pastille arrivait depuis l'onglet actif de Money ;
   - il mesure les positions **sur la page entière**. Or la barre des
     sous-onglets est collante (`sticky`), la barre du bas est fixe, et
     `Layout.jsx` remonte en haut de la page à chaque changement d'onglet :
     la pastille (et le trait doré du bas) arrivait « du bas », avec un
     décalage égal au défilement (jusqu'à ~800 px mesurés).
   `IndicateurGlissant` mesure l'option active **à l'intérieur de sa propre
   barre** (`offsetLeft`/`offsetTop`) : le défilement ne compte plus, et
   chaque pastille ne peut glisser que dans sa barre. Au premier affichage et
   au redimensionnement, elle se place sans glisser.

6. **Pas de verre dans du verre**, et méfiance avec un parent en `filter`,
   `mask`, `clip-path`, `mix-blend-mode` ou `opacity < 1`. D'après la norme
   CSS (« Backdrop Root », Filter Effects niveau 2), un tel parent limite ce
   que le verre peut voir : il ne voit plus le fond doré. Chrome l'applique de
   façon variable selon la composition.
   - Le fondu d'entrée des pages (`Layout.jsx`) passe par `opacity < 1`
     pendant 0,2 s. C'est vérifié : sans effet visible pour un verre placé
     dans la page (comme `SelecteurVerre`), car tout le contenu apparaît en
     même temps.
   - Pour tout nouveau cas, vérifier avec la méthode de la section 4.

7. **Le reset global met `border: none` sur les boutons et les champs.** Une
   bordure Tailwind sur un bouton demande `border-solid` (ou un style en ligne).
   Les classes `.verre-*` déclarent déjà leur bordure complète.

8. **Accessibilité** : zones tactiles ≥ 44 px, focus visible dessiné à
   l'intérieur (`focus-visible:outline-offset-[-2px]`), nom accessible sur le
   groupe. Les replis existent déjà, ne pas les retirer :
   - navigateur sans `backdrop-filter` → fond opaque (`--verre-fond-opaque`) ;
   - réglage système « Réduire la transparence » → verre opaque, sans flou ;
   - « Réduire les animations » → pastille sans glissement (`useReducedMotion`
     dans `IndicateurGlissant`, `MotionConfig` ailleurs).

---

## 4. Vérifier qu'il n'y a pas de flash

Le flash dure ~0,2 s : invisible sur une capture normale. La méthode qui l'a
mis en évidence (Playwright + protocole Chrome) :

1. Ouvrir une page avec du verre, puis figer les animations :
   ```js
   const cdp = await page.context().newCDPSession(page)
   await cdp.send('Animation.enable')
   await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.05 })
   ```
2. Cliquer sur un sous-onglet (ou recharger) : le contenu reste figé en plein
   fondu, au moment exact du flash.
3. Capturer une fine bande **dans** la capsule et en faire la couleur moyenne
   (`ffmpeg -i bande.png -vf scale=1:1 -f rawvideo -pix_fmt rgb24 -`).
4. Remettre la vitesse à 1, attendre, recapturer au repos.

Les deux couleurs doivent être identiques (± 2), en thème clair **et** sombre,
sur téléphone (390 px) **et** PC. Avant le correctif : rgb(134,121,99) au repos
contre rgb(187,146,73) pendant le fondu (sombre, téléphone).

Les tests s'exécutent dans Chromium. Sur iPhone (Safari), vérifier à l'œil :
changer d'onglet et recharger plusieurs fois, en clair puis en sombre.
