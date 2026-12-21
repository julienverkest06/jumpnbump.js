---
name: jumpnbump-modernize
description: Piloter et exécuter de façon incrémentale les phases du grand plan de modernisation de jumpnbump.js (migration Bun, Oxlint, formatage, TypeScript strict, tests bun test / Playwright, refactorisation du moteur, refonte graphique WebGL2 & shaders modernes, audio, i18n FR/EN et PWA). Utiliser cette skill dès qu'on demande de moderniser la stack, migrer vers Bun/Oxlint/TS strict/WebGL2 ou exécuter une phase de docs/PLAN-MODERNISATION.md.
---

# Skill : Modernisation de Jump 'n Bump JS

Cette skill guide l'exécution sûre et progressive de [`docs/PLAN-MODERNISATION.md`](../../../docs/PLAN-MODERNISATION.md).

## Règles d'or

1. **Une phase (ou sous-phase) par lot cohérent** : ne jamais mélanger la migration d'outillage (Phase 1), le durcissement TypeScript (Phase 2) et la refactorisation du moteur (Phase 4) dans le même diff géant.
2. **Ne jamais casser le build SSG** : le pré-rendu `preact-iso` (30 pages) doit toujours passer après chaque étape.
3. **Mettre à jour les docs et `AGENTS.md`** : quand les commandes passent de `npm` à `bun` + `oxlint`, actualiser `AGENTS.md`, `README.md` et `docs/CONTRIBUER.md` dans le même changement.

## Procédure par phase

### Phase 1 — Bun + Oxlint + Formatage + CI

1. Vérifier la version locale de Bun (`bun --version`).
2. Migrer le lockfile : supprimer `package-lock.json` et `.nvmrc` (qui indiquait Node 24 contre Node 22 en CI), exécuter `bun install` pour créer `bun.lock`.
3. Auditer et mettre à jour les dépendances vulnérables (16 vulnérabilités mesurées à la baseline) en vérifiant la compatibilité avec `@preact/preset-vite` et `@tailwindcss/vite`.
4. Installer `oxlint` (et `oxfmt` ou conserver Prettier ciblé sur `src/`) ainsi que `@types/bun`.
5. Créer `.oxlintrc.json` adapté au projet (Preact JSX, TypeScript, plugins `typescript`, `unicorn`, `import`, `jsx-a11y`).
6. Convertir `vite.config.js` en `vite.config.ts` et harmoniser les scripts `package.json` (`dev`, `build`, `preview`, `typecheck`, `lint`, `format`, `format:check`, `test`, `check`).
7. Mettre à jour `.github/workflows/ci.yml` (`actions/checkout@v4`, `oven-sh/setup-bun@v2`, `bun install --frozen-lockfile`, `bun run check`, `bun run build`).

### Phase 2 — TypeScript strict

1. Moderniser `tsconfig.json` : ajouter `"noEmit": true`, `"moduleResolution": "bundler"`, `"target": "ES2022"`, `"include": ["src", "vite.config.ts"]`, `"exclude": ["node_modules", "dist", "public"]`.
2. Remplacer `"baseUrl": "./src"` par des alias propres ou des imports relatifs homogènes (vérifier `src/engine.ts`, `src/context.ts`, `src/constants.ts`, `src/main.ts`, `src/web/pages/play.tsx`).
3. Résoudre les 188 erreurs strictes par familles :
    - Initialisation des classes (`Player`, `GameObject`, `Gob`, `Pob`, `Engine`) -> 38 `TS2564`.
    - Déclarations `globalThis.title` / `globalThis._meta` et imports `?url` dans `src/vite-env.d.ts` -> supprime les `@ts-ignore` de `src/sdl/sound.ts`.
    - Typage explicite des événements Preact (`JSX.TargetedEvent<...>`) et fonctions C-port (`c.ts`, `data.ts`, `level.ts`, `network.ts`).
    - Null-safety (`strictNullChecks`) et suppression des variables mortes (`TS6133`).
4. Activer `"strict": true` puis `"noUncheckedIndexedAccess": true` (sans contourner avec `as any`).

### Phase 3 — Tests (`bun test` + Playwright)

1. Créer `tests/unit/` couvrant en priorité :
    - `src/data.ts` sur le vrai fichier `public/jumpbump.dat` et des niveaux de `public/levels/`.
    - `src/cheats.ts` (les 5 codes secrets + `reset_cheats`).
    - `src/sdl/paletted-renderer.ts` (palette, transparence, masque).
    - Intégrité complète de `src/web/levels.json` face à `public/levels/`.
2. Ajouter des tests de composants Preact (`happy-dom` + `@testing-library/preact`) pour `Levels` et `Controls`.
3. Ajouter un test smoke Playwright pour le chargement du jeu et du `<canvas>`.

### Phase 4 — Bugs audités & découpage du moteur

1. Corriger d'abord les 16 bugs/anomalies listés dans `docs/PLAN-MODERNISATION.md` (Section 1), chacun accompagné d'un test de non-régression (attention au piège `case KEY.F` dans `src/sdl/interrpt.ts` pour `lordoftheflies` et aux buffers `400 * 256 * 4` dans `src/main.ts:424-425`).
2. Encapsuler `src/context.ts` dans une classe `GameWorld` sans état global mutable et introduire l'interface `GameRenderer` dans `src/sdl/` pour découpler le rendu du moteur.
3. Découper `src/main.ts` (1 815 lignes) et `src/menu.ts` (685 lignes) sous `src/engine/` en gardant une physique identique bit-à-bit.

### Phase 5 — Refonte graphique WebGL2, shaders modernes, audio & assets

1. Charger obligatoirement la skill **`jumpnbump-webgl`** avant d'implémenter le rendu GPU.
2. **Phase 5a (WebGL2 natif + fallback Canvas 2D)** : implémenter `WebGLRenderer` (LUT palette `256 × 1` `RGBA8` avec conversion 6-bit -> 8-bit uniforme, décor+masque `RG8`, atlas `.gob` `R8` dimensionné dynamiquement avec `UNPACK_ALIGNMENT = 1`, batching instancié `drawArraysInstanced` respectant `use_mask` avant/après masque, HiDPI `ResizeObserver` protégé contre `0 × 0`, gestion `webglcontextlost`/`webglcontextrestored`) et `Canvas2DRenderer` optimisé en repli automatique.
3. **Phase 5b (Shaders modernes & effets temps réel)** : FBO multi-passes avec profils sélectionnables (`Moderne HD` xBRZ/ScaleFX/sharp-bilinear, `Rétro Pixel-Perfect`, `CRT Rétro`) et effets optionnels (eau animée sur `ban_map` `BAN.WATER` mappée sur la zone jouable `352 × 256` et désactivée sur menu/scores, ombres/bloom, _screen-shake_, interpolation 60 -> 120/144 Hz).
4. **Phase 5c (Audio & assets)** : volumes Musique/SFX, Mute (`M`), cleanup `AudioContext`, miniatures `.webp` et script `scripts/verify-levels.ts`.

### Phases 6 à 7 — UI/UX (réglages WebGL2, i18n FR/EN, PWA), IA & Réseau

- Consulter les sections 3 (Phases 6–7) de `docs/PLAN-MODERNISATION.md` et charger les skills complémentaires (`jumpnbump-engine`, `jumpnbump-webgl`, `jumpnbump-controls-ui`, `jumpnbump-levels`).

## Vérification obligatoire

Avant de conclure une phase, toujours exécuter la skill **`jumpnbump-qa-verify`**.
