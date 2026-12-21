---
name: jumpnbump-controls-ui
description: Développer ou corriger l'interface Web Preact + Tailwind CSS v4 (src/web/), la gestion des manettes Web Gamepad API, les contrôles clavier/souris, les métadonnées SEO, l'internationalisation (FR/EN), l'accessibilité ou le pré-rendu SSG preact-iso. Utiliser cette skill pour toute modification dans src/web/ ou index.html.
---

# Skill : Interface Web Preact, Contrôles & SSG (`src/web/`)

Cette skill encadre le travail sur la couche Web construite avec **Preact 10**, **`preact-iso`** (routage + pré-rendu SSG) et **Tailwind CSS v4**.

## Contraintes critiques du pré-rendu SSG

`vite.config.js` active `@preact/preset-vite` avec `prerender: { enabled: true, renderTarget: '#app' }`. Lors de `vite build`, Vite exécute `prerender()` dans `src/web/app.tsx` côté Node/Bun pour générer **30 pages HTML statiques** (`/`, `/about`, `/secrets`, `/levels`, `/levels/1..26`).

1. **Zéro API DOM/navigateur hors garde** :
    - Protéger tout accès à `window`, `document`, `navigator`, `localStorage` par `typeof window !== 'undefined'` ou le placer dans `useEffect`.
    - Ne pas introduire de décalage d'hydratation (_hydration mismatch_) : les valeurs aléatoires ou spécifiques au navigateur (comme `onlineCount` dans `layout.tsx` ou `useGamepads()`) doivent être initialisées avec une valeur déterministe puis mises à jour dans `useEffect`.
2. **Métadonnées SEO (`src/web/hooks/page-meta.ts`)** :
    - En SSG (`typeof window === 'undefined'`), `usePageMeta` renseigne `globalThis.title` et `globalThis._meta`, consommés ensuite par `prerender()` dans `src/web/app.tsx`.
3. **Pagination SSG (`src/web/pages/levels.tsx`)** :
    - Calculer la tranche paginée (10 niveaux par page) **dès l'état initial** (ou via `useMemo`), et non uniquement dans `useEffect`, afin d'éviter d'embarquer les 256 niveaux dans chaque fichier HTML pré-rendu (~200 Ko par page dans l'état actuel).

## Gestion des contrôles & manettes

- **Ordre officiel des 4 lapins** (`src/constants.ts` & `src/web/components/controls.tsx`) :
    - `0` : **Dott** — Flèches (`ArrowLeft`, `ArrowRight`, `ArrowUp`)
    - `1` : **Jiffy** — `KeyA`, `KeyD`, `KeyW` (soit `Q`, `D`, `Z` en AZERTY)
    - `2` : **Fizz** — `KeyJ`, `KeyL`, `KeyI`
    - `3` : **Mijji** — Pavé numérique (`Numpad4`, `Numpad6`, `Numpad8`)
- **Format `GameInputDevice` (`src/inputs.ts`)** :
    - `keyboard` : `[leftCode, rightCode, jumpCode]` (codes `KeyboardEvent.code`).
    - `mouse` : `['0', '2', '1']` (indices `MouseEvent.button` : gauche, droit, molette).
    - `gamepad` : `id = "${gamepad.id}_${gamepad.index}"`, `mappings` composés de `'button_<idx>'` ou `'axis_<idx>_<pos|neg>_<baseline>'`.
- **Ajouter un profil de manette connu** :
    - Modifier `KNOWN_GAMEPAD_DEFAULTS` dans `src/web/components/controls.tsx` (prendre en compte les différences Chrome vs Firefox si nécessaire, comme pour _8BitDo Micro_).
    - Utiliser `?debug` dans l'URL pour afficher `<GamepadDebug />` et relever les indices exacts de boutons/axes.

## Pièges connus dans `src/web/`

- **`src/web/components/game.tsx`** : Ajouter un cleanup `return () => engine.stop();` (appelant `renderer.dispose()` en WebGL2) dans le `useEffect` qui instancie `Engine` afin d'éviter une fuite de boucle, d'écouteurs et de contextes WebGL si l'utilisateur navigue hors de la partie. Attention aussi à `.game-canvas-loading` (`width: 0; height: 0` dans `src/web/app.css:80-84`), encore active lorsque `gfx_init(canvas)` s'exécute !
- **`src/web/components/game-info-overlay.tsx`** : La garde clavier `e.key !== 'enter'` a une casse erronée (`'Enter'`), mais sur un `<button>` natif `onClick` gère déjà `Enter` — retirer `onKeyDown` (ou appeler `e.preventDefault()`) pour éviter un double basculement ; corriger aussi `"Dot"` -> `"Dott"` aux lignes 23 et 42.
- **`src/web/pages/levels.tsx`** : L'attribut `download={`${level.datFile}.dat`}` génère une double extension `.dat.dat` (ligne 207) et `<option>` manque de `key` (ligne 165).
- **`src/web/pages/play.tsx`** : `imageUrl: '/custom-level.jpg'` (ligne 165) produit `/levels//custom-level.jpg` lors du rendu dans `LevelPreview`.
- **Typage des événements Preact** : Remplacer `(e: any)` par `JSX.TargetedEvent<HTMLInputElement, Event>` ou `JSX.TargetedEvent<HTMLSelectElement, Event>` pour passer TypeScript strict.
- **Styles & Canvas WebGL2** : Les thèmes rétro Brainchild sont définis dans `src/web/app.css` (Tailwind v4 `@theme` / variables CSS ; `src/web/global.css` est un fichier hérité non importé). Lors de la migration WebGL2 (Phase 5/6), ne pas imposer `image-rendering: pixelated` sur le `<canvas>` HiDPI géré par shaders, et exposer les réglages graphiques (`Moderne HD` / `Rétro Pixel-Perfect` / `CRT`, effets eau/ombres/bloom/interpolation, raccourci `Maj + G` pour ne pas casser `pogostick`) persistés dans `localStorage` (toujours derrière une garde `typeof window !== 'undefined'`).
