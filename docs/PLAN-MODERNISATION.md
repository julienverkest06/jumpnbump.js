# Grand plan de modernisation — Jump 'n Bump JS

Ce document présente le plan de modernisation complet du fork `julienverkest06/jumpnbump.js` (basé sur la version `3.0.0` de Jamie Sinclair). Il s'appuie sur un **audit réel du dépôt** effectué directement sur le code source, la configuration, les dépendances et le build SSG.

---

## 1. Audit de l'existant (état des lieux mesuré)

### Métriques de référence (baseline)

| Indicateur                   | Valeur mesurée                                                                                                  | Constat                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Code source (`src/`)         | **7 039 lignes** (43 fichiers : 41 TS/TSX + 2 CSS)                                                              | Monolithes dans `src/main.ts` (1 815 lignes) et `src/menu.ts` (685 lignes)                                                                      |
| Assets (`public/`)           | **114 Mo** (`jumpbump.dat`, 256 niveaux `.dat` + 258 `.jpg` dans `public/levels/`)                              | Poids élevé dans Git ; `em5.dat` tronqué et 2 `.jpg` orphelins (`submarines.jpg`, `custom-level.jpg`)                                           |
| Runtime / Gestionnaire       | Node **24** (`.nvmrc`) vs Node **22** (CI) + `npm` (`package-lock.json`)                                        | Incohérence `.nvmrc`/CI ; Bun (`1.3.6`) disponible localement mais non configuré                                                                |
| Vulnérabilités `npm audit`   | **16 vulnérabilités** (2 critiques, 7 hautes, 6 modérées, 1 faible)                                             | Dépendances transitives à mettre à jour                                                                                                         |
| TypeScript (`tsconfig.json`) | `strict` désactivé (`noImplicitAny: false`, `strictNullChecks: false`)                                          | `npm run test` exécute `tsc` **sans `noEmit`** (émet des fichiers dans `lib/` !)                                                                |
| Erreurs TS en mode strict    | **188 erreurs** (`51 TS7005`, `38 TS2564`, `27 TS6133`, `21 TS2345`, `14 TS7034`, `9 TS7006`, `8 TS2362`, etc.) | Dette de typage importante mais maîtrisable incrémentalement                                                                                    |
| Lint / Formatage             | Aucun linter (`npm run lint` = `prettier -l .`, lent sur tout le dépôt dont `levels.json`)                      | Pas d'analyse statique (pas d'Oxlint ni ESLint), formatage global lent (~6 s à chaud, >20 s à froid)                                            |
| Tests automatisés            | **0 test** unitaire, composant ou E2E                                                                           | Aucun filet de sécurité pour refactorer le moteur                                                                                               |
| Build SSG (`vite build`)     | **30 pages pré-rendues** (~8–30 s selon le cache disque)                                                        | **Bug SSG** : chaque page `/levels/1..26` pèse **~200 Ko** car les 256 niveaux sont rendus avant pagination dans `useEffect` !                  |
| Rendu graphique              | CPU logiciel (`CanvasRenderingContext2D.putImageData` en `400 × 256`, étiré en CSS `pixelated`)                 | Blitting pixel-par-pixel en JS ; 100 % cache miss et fuite mémoire dans `PalettedCache` lors des fondus ; visuel daté (pas de shaders ni HiDPI) |
| CI GitHub Actions            | `actions/checkout@v3`, `actions/setup-node@v3`                                                                  | Actions obsolètes, pipeline basé sur `npm ci`                                                                                                   |

### Bugs et anomalies réels identifiés lors de l'audit

1. **`src/sdl/gfx.ts:87-95` (`fillpalette`)** : La boucle incrémente `i += 3` **et** indexe `newPal[i * 3]` (triple multiplication), laissant 2/3 de la palette non remplis.
2. **`src/sdl/gfx.ts:38-45` (`set_pixel`)** : Utilise une clé de cache fixe `'fly'` (une seule couleur mise en cache à vie dans `PalettedCache`) et un tableau de 3 octets pour un sprite `1 × 1`.
3. **`src/cheats.ts:46-54` (`bloodisthickerthanwater`)** : Remplit 24 octets (8 couleurs RVB) dans un tableau de 32 octets puis appelle `setpalette(144, 32, pal)`, qui lit hors bornes jusqu'à l'indice 95 (`undefined << 2 === 0`) et écrase en noir les 24 couleurs de palette suivantes (`152..175`). Doit appeler `setpalette(144, 8, pal)`.
4. **`src/data.ts:58-72` (`dat_open` / `dat_filelen`)** : Accès à `datafile_index[name].offset` sans optional chaining ; lève un `TypeError` avant le contrôle `if (offset == null)`.
5. **`src/main.ts:659-669` (`map_tile`)** : Bornes inversées (`pos_x >= 17 || pos_y >= 22`) alors que la grille `ban_map` fait `17` lignes (`Y`) × `22` colonnes (`X`).
6. **`src/main.ts:732-736` (`cpu_move`)** : Bug copier-coller `lm = 0; lm = 0;` au lieu de `lm = 0; rm = 0;`, empêchant l'IA de s'arrêter vers la droite.
7. **`src/web/components/game.tsx:34-51`** : Le `useEffect` lance `engine.run()` sans fonction de nettoyage (`return () => engine.stop()`), causant une fuite de boucle `requestAnimationFrame` et d'écouteurs d'événements en cas de démontage anticipé.
8. **`src/web/components/game-info-overlay.tsx:67,148-149`** : Teste `e.key !== 'enter'` (minuscule) au lieu de `'Enter'` — attention : sur un `<button>`, `onClick` se déclenche déjà sur `Enter`, il faut donc retirer `onKeyDown` (ou appeler `e.preventDefault()`) pour éviter un double basculement ; coquille `"Dot"` au lieu de `"Dott"` aux lignes 23 et 42.
9. **`src/web/pages/levels.tsx:64-65`** : Initialise `levelsToShow` avec tous les 256 niveaux ; comme `useEffect` ne s'exécute pas en SSG, les 27 pages `/levels/*` embarquent toutes les 256 entrées (~5,4 Mo d'HTML redondant).
10. **`src/web/pages/levels.tsx:207` (et ligne 165)** : L'attribut `download={`${level.datFile}.dat`}` produit une double extension **`.dat.dat`** (car `level.datFile` se termine déjà par `.dat`), et les `<option>` de pagination n'ont pas de prop `key`.
11. **`src/sdl/sound.ts:60-63,145-153`** : `channels[channel].push(sfx)` accumule indéfiniment les instances `Smp`, et `dj_stop_sfx_channel` arrête les sons sans vider `channels[channel_num]`.
12. **`src/sdl/interrpt.ts:85-95` (piège `case KEY.F`)** : Le fallthrough vers `default:` lorsque `event.key !== 'F'` est **intentionnel** afin que la lettre minuscule `'f'` reste enregistrée dans `add_last_key()` (nécessaire au code secret **`lordoftheflies`**) et `addkey()`. À réécrire avec un `if`/`else` explicite pour satisfaire Oxlint **sans** ajouter un `break` naïf qui casserait `lordoftheflies`.
13. **`src/network.ts:123-125`** : La condition de victoire à `JNB_END_SCORE` (100 points) est commentée (`// endscore_reached = 1;`).
14. **Intégrité des assets (`public/levels/`)** : L'audit binaire des 257 archives `.dat` montre que **`public/levels/em5.dat` est tronqué** de `15 256` octets (`SPLASH.SMP` tronqué et `SPRING.SMP` hors bornes : fin à `637 848` pour un fichier de `622 592` octets). De plus, `public/levels/` contient 2 aperçus `.jpg` non référencés dans `levels.json` (`submarines.jpg` et un doublon `custom-level.jpg` qui masque un chemin `/levels//custom-level.jpg` généré par `src/web/pages/play.tsx:165`).
15. **Documentation & URLs codées en dur** : Le `README.md` original inversait les touches de Dott et Jiffy, et `app.tsx`, `layout.tsx`, `about.tsx`, `play.tsx`, `levels.tsx`, `secrets.tsx`, `hooks/page-meta.ts` ainsi que `public/sitemap.xml` pointent en dur vers `jumpnbump.net` / `jamsinclair/jumpnbump.js`.
16. **Pipeline de rendu CPU daté & anomalies bloquantes pour WebGL (`src/sdl/paletted-renderer.ts:16-39,92-104`, `src/sdl/gfx.ts:48-71`, `src/renderer.ts:117-125,168-175`, `src/main.ts:259-318,424-425`, `src/menu.ts:533-621`)** :
    - `PalettedCache` met en cache les `ImageData` par `(sprite.key, crc32(palette))` sans jamais évincer les anciennes palettes : à chaque fondu (`cur_pal` en jeu/scores, `menu_cur_pal` et `fade_pal` du texte menu `setpalette(240, 16, fade_pal)`), chaque frame subit un **cache miss complet** (re-rasterisation CPU du fond `102 400` px, du masque et des sprites) et accumule les `ImageData` en mémoire.
    - `register_background()` (`src/sdl/gfx.ts:68-71`) passe la palette 6 bits (`0..63` issue de `read_pcx`) directement à `renderer.setPalette(pal)` **sans** conversion 6-bit -> 8-bit (contrairement à `setpalette()`), rendant la palette initiale 4× trop sombre jusqu'au premier `setpalette()`.
    - Les tampons `background.data` et `mask.data` sont alloués à `width * height * 3` (`paletted-renderer.ts:94,100`) et l'écran final de scores passe `new Uint8ClampedArray(400 * 256 * 4)` (`main.ts:424-425`) au lieu de `400 * 256` (`102 400` octets) — dépassement silencieux en Canvas 2D mais bloquant lors d'un upload en texture WebGL `R8`/`RG8`.
    - `add_score()` (`src/renderer.ts:117-125`) ignore les paramètres `player` et `position` et empile indéfiniment via `scores.pobs.push(pob)` à chaque point marqué (surdessin non borné au même endroit, nuisible aux buffers d'instances et aux ombres WebGL2).
    - Dans les boucles `while (update_count > 0)` (`src/main.ts:259-318`, `src/menu.ts:533-621`), `draw_pobs()` et `draw_flies()` sont gardés par `if (update_count == 1)` mais `draw_end()` s'exécute à **chaque tick de rattrapage**, déclenchant plusieurs rendus complets (sans lapins) par frame navigateur lors d'une chute de FPS.
    - `put_pob()` (`src/sdl/gfx.ts:48-66`) ignore le paramètre `use_mask` : le texte `put_text()` (`use_mask = 2`, censé être au-dessus du masque) est dessiné sous `mask.pcx`/`menumask.pcx` (l'audit binaire montre que **9 niveaux** — ex. `2vs2r2.dat`, `brainc.dat`, `psychadelic.dat` — ont des pixels `menumask.pcx` chevauchant la zone de texte du menu `y = 215..235`). De plus, `redraw_flies_background()` (`src/renderer.ts:168-175`, aujourd'hui commenté à `main.ts:314`) est un vestige DOS appelant `get_pixel()` qui renvoie toujours `0`.

---

## 2. Architecture cible de modernisation

| Domaine                   | État actuel                                           | Cible modernisée                                                                                                                                                                                                                                             |
| ------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime & Package Manager | Node 22/24 + `npm` (`package-lock.json`)              | **Bun** (`bun.lock`, `bun install`, `bun run`, `bun test`)                                                                                                                                                                                                   |
| Linter                    | Aucun                                                 | **Oxlint** (`.oxlintrc.json`, règles `correctness`, `suspicious`, `typescript`, `unicorn`, `jsx-a11y`, `import`)                                                                                                                                             |
| Formateur                 | Prettier (`prettier -l .`, lent globalement)          | **Oxfmt** (exécution < 1 s ; ou Prettier ciblé sur `src/`, `docs/` et `.agents/skills/` hors `levels.json`)                                                                                                                                                  |
| Langage                   | TypeScript 5.8 permissif (`strict: false`)            | **TypeScript strict** (`strict: true`, `noEmit: true`, `noUncheckedIndexedAccess: true`, `moduleResolution: "bundler"`, `verbatimModuleSyntax: true`)                                                                                                        |
| Bundler                   | Vite 6 (`vite.config.js`)                             | **Vite** typé (`vite.config.ts`) + alias propres (`@/`)                                                                                                                                                                                                      |
| Tests                     | `tsc` seul                                            | **`bun test`** (unitaires & intégration moteur/parseurs) + **Playwright** (E2E navigateur)                                                                                                                                                                   |
| Moteur de jeu             | Monolithe `main.ts` + singleton global `ctx`          | Modules découplés (`src/engine/*`) avec état encapsulé `GameWorld` injectable                                                                                                                                                                                |
| Rendu graphique           | CPU Canvas 2D (`PalettedRenderer`, `400 × 256` étiré) | **WebGL2 natif** (`WebGLRenderer` derrière `GameRenderer`, fallback `Canvas2DRenderer`) : LUT palette GPU `256 × 1`, atlas `.gob` `R8`, batching instancié, HiDPI et shaders modernes (`Moderne HD`, `Rétro Pixel-Perfect`, `CRT`, eau animée, ombres/bloom) |
| CI / CD                   | GitHub Actions v3 + Node/npm                          | GitHub Actions v4 + `oven-sh/setup-bun@v2` (lint + typecheck + tests + build SSG)                                                                                                                                                                            |
| Compatibilité IA          | Aucune                                                | `AGENTS.md`, `CLAUDE.md` et **Skills modulaires** (`.agents/skills/` + `.claude/skills`)                                                                                                                                                                     |

---

## 3. Plan d'exécution par phases

### Phase 1 — Socle d'outillage moderne (Bun + Oxlint + Formatage + CI)

**Objectif** : Remplacer la chaîne `npm` + `prettier` lente par un socle ultra-rapide et sécurisé.

1. **Migration vers Bun** :
    - Supprimer `package-lock.json` et `.nvmrc`, générer `bun.lock` via `bun install`.
    - Mettre à jour les dépendances pour corriger les **16 vulnérabilités** (`bun audit` / `bun update`).
    - Passer `vite.config.js` en `vite.config.ts` et ajouter `@types/bun` en `devDependencies`.
    - Harmoniser les scripts `package.json` :
        - `dev`: `bunx --bun vite`
        - `build`: `bunx --bun vite build`
        - `preview`: `bunx --bun vite preview`
        - `typecheck`: `bunx tsc --noEmit`
        - `lint`: `bunx oxlint --deny-warnings src`
        - `format`: `bunx oxfmt --write .` (ou Prettier ciblé `src/ docs/ *.md`, en excluant `src/web/levels.json` si trop lourd)
        - `format:check`: `bunx oxfmt --check .`
        - `test`: `bun test`
        - `check`: `bun run lint && bun run format:check && bun run typecheck && bun test`
2. **Intégration d'Oxlint** :
    - Installer `oxlint` (et évaluer `oxlint-tsgolint` pour les règles _type-aware_).
    - Créer `.oxlintrc.json` activant les catégories `correctness` (erreur), `suspicious` (erreur/avertissement), `perf` (avertissement), et les plugins `typescript`, `unicorn`, `import`, `jsx-a11y`.
    - Corriger les alertes immédiates (`var` -> `let`/`const`, `throw 'string'` -> `throw new Error(...)`, `==` -> `===`, fallthroughs, variables inutilisées).
3. **Modernisation de la CI (`.github/workflows/ci.yml`)** :
    - Passer à `actions/checkout@v4` et `oven-sh/setup-bun@v2`.
    - Exécuter : `bun install --frozen-lockfile`, `bun run check`, `bun run build`.
    - Ajouter une étape de cache et de vérification des vulnérabilités.

**Critères de validation Phase 1** :

- `bun install --frozen-lockfile` réussit sans erreur.
- `bun run lint` tourne en < 1 seconde avec 0 erreur.
- `bun run build` produit les 30 pages SSG sans régression.
- `bun audit` n'affiche plus de vulnérabilité critique ou haute.

---

### Phase 2 — TypeScript strict & hygiène de compilation

**Objectif** : Éliminer les 188 erreurs de typage strict et moderniser `tsconfig.json`.

1. **Moderniser `tsconfig.json`** :
    - Ajouter `"noEmit": true` (pour que `tsc` ne pollue plus `lib/`).
    - Passer `"target": "ES2022"`, `"moduleResolution": "bundler"`, `"verbatimModuleSyntax": true`, `"isolatedModules": true`.
    - Restreindre `"include": ["src", "vite.config.ts"]` et `"exclude": ["node_modules", "dist", "public"]` (accélère drastiquement `tsc` en évitant de parcourir `public/`).
    - Remplacer `"baseUrl": "./src"` par des alias explicites `"paths": { "@/*": ["./src/*"] }` (et configurer `resolve.alias` dans `vite.config.ts`), ou convertir les rares imports nus (`'inputs'`, `'engine'`, `'sdl/paletted-renderer'`) en chemins cohérents.
2. **Résolution progressive des 188 erreurs strictes** :
    - **Étape 2a (Classes & initialisation — 38 `TS2564`)** : Initialiser tous les champs de `Player`, `GameObject`, `Gob`, `Pob`, `Engine`.
    - **Étape 2b (`noImplicitAny` — 74 `TS7005`/`TS7034`/`TS7006`)** : Typer `c.ts`, `data.ts`, `level.ts`, `renderer.ts`, `main.ts`, `menu.ts`, `network.ts`, et remplacer les `(e: any)` des composants Preact par `JSX.TargetedEvent<HTMLInputElement>` / `HTMLSelectElement`.
    - **Étape 2c (`strictNullChecks` — 30+ `TS2345`/`TS18048`/`TS2538`)** : Protéger `canvas.getContext('2d')`, `document.getElementById('app')`, `get_gob(...)`, `tracks[currentTrack]`, `datafile_index[...]`.
    - **Étape 2d (`globalThis` & modules — `TS7017`/`TS7016`/`@ts-ignore`)** : Déclarer `globalThis.title` et `globalThis._meta` dans `src/vite-env.d.ts`, ajouter les déclarations `?url` pour `@webtrack/mod/dist/*` afin de supprimer les `@ts-ignore` dans `src/sdl/sound.ts`.
    - **Étape 2e (Nettoyage — 27 `TS6133`, 8 `TS2362`)** : Supprimer le code mort et corriger les conversions booléen/entier (`lm = !lm` dans `cpu_move` -> `boolean`).
    - **Étape 2f (Durcissement final)** : Activer `"noUncheckedIndexedAccess": true` et `"exactOptionalPropertyTypes": true` sur les nouveaux modules.

**Critères de validation Phase 2** :

- `bun run typecheck` passe avec **0 erreur** sous `"strict": true`.
- Plus aucun `any` implicite, `@ts-ignore` ou `var` dans `src/`.

---

### Phase 3 — Stratégie de tests (`bun test` + Playwright)

**Objectif** : Construire un filet de sécurité automatisé avant toute refactorisation lourde du moteur.

1. **Tests unitaires rapides (`bun test`)** dans `tests/unit/` :
    - **Parseur binaire (`data.ts`)** : Tests réels sur `public/jumpbump.dat` et un échantillon de niveaux `public/levels/*.dat` (lecture de l'index, dimensions `17 × 22` de `read_level()`, décodage PCX `400 × 256`, extraction des `.gob`, gestion propre d'un fichier manquant ou corrompu).
    - **Codes secrets (`cheats.ts`)** : Activation/désactivation des 5 codes secrets, remise à zéro via `reset_cheats()`.
    - **Moteur de rendu (`paletted-renderer.ts` puis `GameRenderer`)** : Conversion palette 6-bit/8-bit, cache/atlas, transparence `alphaColor`, extraction de masque, contrat commun WebGL2 / fallback Canvas 2D.
    - **Entrées (`sdl/input.ts`)** : Lecture clavier, souris, boutons manette et axes analogiques avec `baseline`.
    - **Physique & collisions (après découplage)** : Test déterministe du saut, de la glace, de l'eau, des ressorts et de l'écrasement entre deux lapins.
    - **Intégrité du catalogue (`levels.json`)** : Test automatisé vérifiant que les 256 entrées de `src/web/levels.json` possèdent bien leur fichier `.dat` et leur miniature `.jpg` dans `public/levels/`.
2. **Tests composants Preact** (`@testing-library/preact` + `happy-dom`) :
    - Pagination et recherche de `Levels` (vérification qu'une page n'affiche bien que 10 niveaux dès le premier rendu !).
    - Détection de conflits de touches dans `Controls`.
3. **Tests E2E Playwright** dans `tests/e2e/` :
    - Navigation `/`, `/levels`, `/about`, `/secrets` sans erreur console.
    - Sélection d'un niveau, clic sur **Play**, vérification du `<canvas>` visible (contexte WebGL2 initialisé ou fallback Canvas 2D gracieux, 0 erreur de compilation shader GLSL), ouverture/fermeture de la modale `?` et sortie avec `ESC`.

**Critères de validation Phase 3** :

- `bun test` exécute la suite unitaire en < 2 secondes.
- Intégrité des 256 niveaux vérifiée automatiquement en CI.

---

### Phase 4 — Corrections de bugs & refactorisation du moteur de jeu

**Objectif** : Corriger tous les bugs recensés et rendre le moteur maintenable, modulaire et sans état global.

1. **Lot de corrections de bugs (Quick Wins sécurisés par les tests de la Phase 3)** :
    - Corriger `fillpalette` et `set_pixel` dans `src/sdl/gfx.ts`, ainsi que `setpalette(144, 8, pal)` dans `src/cheats.ts`.
    - Corriger `dat_open` / `dat_filelen` dans `src/data.ts` (vérification d'existence + `throw new Error`).
    - Corriger `map_tile` (`pos_x >= 22 || pos_y >= 17`) et `cpu_move` (`lm = 0; rm = 0;`) dans `src/main.ts`.
    - Corriger le nettoyage du `useEffect` dans `src/web/components/game.tsx` (`return () => engine.stop()`).
    - Corriger `src/web/components/game-info-overlay.tsx` (`onKeyDown` redondant sur `<button>` + coquille `"Dot"` -> `"Dott"`).
    - Corriger la pagination initiale en SSG dans `src/web/pages/levels.tsx` (réduit chaque HTML `/levels/*` de ~200 Ko à ~15 Ko !), l'attribut `download={level.datFile}` (supprime `.dat.dat`) et les `key` manquantes.
    - Corriger `imageUrl` des niveaux personnalisés dans `src/web/pages/play.tsx`, supprimer les 2 `.jpg` orphelins de `public/levels/` et remplacer/réparer l'archive tronquée `public/levels/em5.dat`.
    - Purger les SFX terminés et vider `channels[channel_num]` dans `dj_stop_sfx_channel` (`src/sdl/sound.ts`), et remplacer le fallthrough `case KEY.F` dans `src/sdl/interrpt.ts` par un `if`/`else` explicite préservant `lordoftheflies`.
    - Corriger les tampons de l'écran final des scores (`new Uint8ClampedArray(400 * 256)` au lieu de `400 * 256 * 4` dans `src/main.ts:424-425`), normaliser la palette 6-bit -> 8-bit dans `register_background()` (`src/sdl/gfx.ts:68-71`), remplacer l'empilement infini dans `add_score()` (`src/renderer.ts:117-125`) par 8 emplacements fixes (`player * 2 + position`), garder `draw_end()` sur `update_count === 1` (`main.ts:318`, `menu.ts:621`) et supprimer le code mort DOS `redraw_flies_background()` (`src/renderer.ts:168-175`).
2. **Découpage architectural du moteur (`src/engine/`)** :
    - Remplacer le singleton global `src/context.ts` par une classe `GameWorld` instanciée par `Engine` (permet plusieurs instances, tests isolés, reset garanti à 100 %).
    - Introduire une interface `GameRenderer` dans `src/sdl/` découplant `gfx.ts` du backend de rendu afin d'accueillir le moteur **WebGL2** en Phase 5 sans modifier la logique de jeu.
    - Découper `src/main.ts` (1 815 lignes) et `src/menu.ts` (685 lignes) en modules ciblés :
        - `src/engine/world.ts` (état complet du jeu : joueurs, objets, mouches, palette, scores, cheats)
        - `src/engine/physics.ts` (`steerPlayers`, gravité, eau, glace, ressorts)
        - `src/engine/collision.ts` (`checkCollisions`, `killPlayer`, détection de victoire)
        - `src/engine/ai.ts` (`updateCpuPlayers`, découplé des touches clavier)
        - `src/engine/particles.ts` (`updateObjects`, fourrure, fumée, papillons, éclaboussures)
        - `src/engine/menu-scene.ts` & `src/engine/scores-scene.ts`
        - `src/engine/dat-loader.ts` (parseur pur sans variables globales : `parseDatArchive(buffer)`)
    - Moderniser les noms en `camelCase` cohérent dans les nouveaux modules (tout en conservant des commentaires de correspondance pour le code historique si utile).

**Critères de validation Phase 4** :

- Aucun fichier moteur ne dépasse ~400 lignes.
- Zéro variable globale mutable partagée entre parties.
- Deux lancements/arrêts successifs d'un niveau ne provoquent aucune fuite d'écouteurs ou d'état.

---

### Phase 5 — Refonte graphique WebGL2, shaders modernes, audio & optimisation des assets

**Objectif** : Remplacer le rendu logiciel CPU daté (`400 × 256` étiré en Canvas 2D) par un **pipeline GPU WebGL2 moderne** (fluide en HiDPI 60–144 FPS avec shaders d'upscaling et effets temps réel configurables), tout en préservant **100 % de compatibilité avec les 256 packs `.dat` existants**, améliorer l'audio et alléger les assets.

> **Choix d'architecture graphique** : **WebGL2 natif (GLSL ES 3.00, zéro dépendance 3D lourde)**. Des moteurs génériques comme Three.js ou PixiJS sont surdimensionnés pour un jeu 2D palettisé `400 × 256` et gèrent mal les textures indexées 8 bits + LUT dynamique. Un renderer WebGL2 dédié (~500–800 lignes de TypeScript + shaders GLSL, < 15 Ko gzip) garantit un contrôle total sur les textures `R8`/`RG8`, la LUT palette temps réel, les performances et un fallback propre vers Canvas 2D.

1. **Sous-phase 5a — Moteur de rendu WebGL2 (`src/sdl/webgl-renderer.ts`) & fallback Canvas 2D** :
    - **Abstraction `GameRenderer`** (`src/sdl/renderer-interface.ts`) : contrat unique (`init`, `setPalette`, `registerBackground`, `registerMask`, `registerGobAtlas`, `setCollisionMap`, `setSceneMode`, `beginFrame`, `drawSprite`, `drawPixel`, `endFrame`, `resize`, `setVisualOptions`, `dispose`) instanciant `WebGLRenderer` par défaut et basculant automatiquement sur un `Canvas2DRenderer` optimisé (`Uint32Array`, unique `ImageData` réutilisé, masque précalculé, buffers `width * height`) si WebGL2 est indisponible (anciens GPU, environnements headless).
    - **Palette LUT GPU en `O(1)`** : stocker la palette 256 couleurs dans une texture `256 × 1` `RGBA8` (`NEAREST`, `CLAMP_TO_EDGE`), mise à jour par `gl.texSubImage2D` (1 Ko) à chaque `setpalette` / `fillpalette` / `register_background` avec conversion VGA 6-bit -> 8-bit uniforme `(v << 2) | (v >> 4)` (mappant le blanc plein `63 -> 255` au lieu de `252`). Élimine totalement les 100 % de cache miss et la fuite mémoire de `PalettedCache` lors des fondus (`cur_pal`, `menu_cur_pal`, `fade_pal`) et garantit un fonctionnement instantané du code secret `bloodisthickerthanwater` (indices `144..151`).
    - **Fond + masque de premier plan en une texture `RG8` (`400 × 256`)** : canal `R` = indice palette du décor (`level.pcx`/`menu.pcx`), canal `G` = masque d'occlusion (`mask.pcx`/`menumask.pcx` > 0). Supprime définitivement le hack fragile `findBestAlphaColor()` (qui échoue dès qu'un niveau personnalisé utilise les 256 indices et impose un scan complet de `102 400` px à chaque `registerMask`).
    - **Atlas de sprites `.gob` en texture `R8` à taille dynamique** : au chargement du niveau, packer les 4 banques (`rabbit`, `objects`, `font`, `numbers`) dans un unique atlas GPU `R8` dimensionné dynamiquement en puissance de deux (jusqu'à `MAX_TEXTURE_SIZE`, car si `jumpbump.dat` n'occupe que `40 029 px²` avec marge 1 px, `public/levels/soutpark.dat` atteint `153 559 px²` avec un sprite de `243 × 68` px), avec extrusion 1 px et `gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)` obligatoire (`178/243` sprites de `jumpbump.dat` ont une largeur non multiple de 4). Toutes les textures indexées (`R8`/`RG8`) utilisent strictement `gl.NEAREST` pour ne jamais interpoler des indices de palette.
    - **Batching instancié (`gl.drawArraysInstanced`) respectant `use_mask`** : 4 sous-étapes GPU en Passe 1 — (1) décor de fond (`RG8.r`), (2) batch instancié des sprites masqués (`use_mask === 1` : `leftovers`, lapins, objets/particules, scores, mouches avec flag d'instance distinguant les mouches opaques d'indice `0` de la transparence `index === 0` des `.gob`), (3) masque de premier plan (`RG8.g > 0` par-dessus les sprites), (4) batch instancié des sprites non masqués (`use_mask !== 1` : texte `put_text` / HUD, évitant son masquage sur les 9 `.dat` où `menumask.pcx` chevauche `y = 215..235`).
    - **Rendu HiDPI & cycle de vie robuste** : déléguer la taille du backing store au renderer (retirer l'écrasement `canvas.width/height` dans `src/engine.ts:19-20`), adapter le framebuffer final via `ResizeObserver` + `devicePixelRatio` (en préservant le ratio `400:256`, en réagissant au plein écran `Shift + F`, et en ignorant le piège `0 × 0` dû à `.game-canvas-loading` dans `src/web/app.css:80-84` au montage initial), gérer `webglcontextlost` (`e.preventDefault()`) / `webglcontextrestored` (ré-upload automatique des textures/shaders) et libérer toutes les ressources GPU dans `dispose()` (appelé au démontage de `Game.tsx` pour ne pas épuiser la limite navigateur de ~8–16 contextes WebGL).
2. **Sous-phase 5b — Modernisation visuelle par shaders GLSL & effets temps réel (« Remaster GPU »)** :
    - **Pipeline multi-passes FBO** : Passe 1 résout les indices de palette en couleur vraie (`RGBA8`) dans un Framebuffer Object (FBO) logique `400 × 256` ; Passe 2 applique l'upscaling haute définition et les effets de post-processing vers l'écran HiDPI (le filtrage/lissage s'effectue **uniquement après** résolution de la LUT palette, en espace RVB).
    - **3 profils visuels sélectionnables à chaud** :
        - **Moderne HD (défaut cible)** : shader d'upscaling pixel-art haute qualité (**xBRZ / ScaleFX / EPX-style** ou **sharp-bilinear anti-scintillement**) qui adoucit les contours crénelés en haute définition tout en conservant la netteté des silhouettes et du texte.
        - **Rétro Pixel-Perfect (1998)** : upscaling net fidèle au rendu MS-DOS d'origine (`NEAREST` / _integer scaling_ / _sharp-bilinear_).
        - **CRT Rétro** : scanlines douces, masque phosphoré subtil, légère courbure et halo lumineux (_halation_).
    - **Couche d'effets modernes GPU (activables/désactivables individuellement)** :
        - **Eau animée par shader** : upload de la grille `ban_map` (`22 × 17` en texture `R8` `NEAREST`) en mappant explicitement les coordonnées pixels `(px, py)` de la **zone jouable `352 × 256` uniquement** (`px < 352.0`, `texelFetch(u_banMap, ivec2(int(px) >> 4, int(py) >> 4), 0)` — jamais en UV plein écran `400 × 256` !) afin d'appliquer ondulations, caustiques et reflets subtils sur `BAN.WATER` (désactivé sur les scènes `menu` et `scores` via `setSceneMode`, et automatiquement compatible avec la palette sang de `bloodisthickerthanwater`).
        - **Ombres portées & éclairage d'ambiance** : ombre douce de contact derrière les lapins/sprites sur le décor, bloom discret sur les éclats lumineux et vignettage subtil.
        - **Feedback d'impact & particules enrichies** : micro _screen-shake_ (tremblement caméra amorti à l'écrasement d'un lapin ou sur un ressort) et rendu fluide avec alpha-blending doux des particules/éclaboussures.
        - **Interpolation sous-pixel (60 -> 120/144 Hz)** : interpolation des positions `16.16` entre les deux derniers ticks physiques (`alpha = accumulator / TICK_LENGTH`) pour une fluidité moderne sur écrans haute fréquence tout en conservant la simulation strictement déterministe à `60 Hz`.
3. **Sous-phase 5c — Améliorations Audio (`src/sdl/sound.ts`) & optimisation des assets (`public/`)** :
    - Ajouter un contrôle de volume indépendant (Musique / SFX) et un raccourci Mute (`M`).
    - Nettoyer proprement `AudioContext` / nœuds `Mod` et `Smp` à la sortie du jeu (`deinit_program`).
    - Convertir les 256 miniatures `public/levels/*.jpg` en `.webp` (gain typique 40–60 %) avec attributs `width`/`height` explicites pour éviter le CLS.
    - Ajouter un script Bun `scripts/verify-levels.ts` (et optionnellement `scripts/generate-levels-manifest.ts`) pour maintenir `levels.json` propre.
    - À moyen terme, évaluer l'externalisation des 114 Mo de `.dat` vers un stockage objet (Cloudflare R2 / GitHub Releases / CDN) ou Git LFS si la taille du dépôt devient gênante.

**Critères de validation Phase 5** :

- 60+ FPS stables en plein écran HiDPI (y compris durant les fondus de palette et avec 4 joueurs + mouches + particules).
- 0 erreur ou avertissement GLSL/WebGL en console ; bascule transparente vers `Canvas2DRenderer` si WebGL2 est indisponible.
- Fidélité vérifiée sur un échantillon de packs `.dat` : `mask.pcx` (lapins derrière l'herbe/eau), fondus menu/scores, et `bloodisthickerthanwater` (palette + shader d'eau).
- Changement de profil graphique (`Moderne HD` / `Rétro Pixel-Perfect` / `CRT`) et d'effets à chaud sans redémarrer la partie.
- Aucune fuite GPU (`dispose()`) après 5 cycles chargement/arrêt, et reprise propre après simulation `WEBGL_lose_context`.

---

### Phase 6 — UI/UX moderne, Français (i18n), Accessibilité & PWA

**Objectif** : Offrir une interface soignée, bilingue (FR/EN), accessible et jouable hors-ligne.

1. **Internationalisation (i18n FR / EN)** :
    - Extraire les chaînes de `src/web/` dans un dictionnaire léger typé (`src/web/i18n/fr.ts`, `src/web/i18n/en.ts`), avec français activable/par défaut et bascule instantanée.
    - Externaliser l'URL du site et du dépôt Git dans des variables d'environnement Vite (`VITE_SITE_URL`, `VITE_REPO_URL`) afin de ne plus hardcoder `jumpnbump.net` / `jamsinclair/jumpnbump.js` dans `app.tsx`, `layout.tsx`, `about.tsx`, `play.tsx`, `levels.tsx`, `secrets.tsx`, `hooks/page-meta.ts` et `public/sitemap.xml`.
2. **Ergonomie & Accessibilité** :
    - Corriger l'indication des touches pour les claviers AZERTY (détection via `navigator.keyboard?.getLayoutMap()` quand disponible, avec affichage clair).
    - Ajouter un panneau de **réglages graphiques WebGL2** (choix du profil `Moderne HD` / `Rétro Pixel-Perfect` / `CRT`, bascules eau animée / ombres & bloom / screen-shake / interpolation haute fréquence, raccourci `Maj + G` en jeu — avec `event.key === 'G'` comme `Maj + F` afin de laisser `'g'` minuscule disponible pour le code secret `pogostick` — et indicateur discret WebGL2 vs fallback Canvas 2D).
    - Persister les options (dont les préférences graphiques et audio) et profils de manettes dans `localStorage`.
    - Ajouter un mode **contrôles tactiles** optionnel pour tablettes/smartphones.
    - Audit accessibilité (focus visible, contrastes, modales `<dialog>` natives).
3. **Mode PWA (hors-ligne)** :
    - Ajouter un `manifest.webmanifest` et un Service Worker léger (mise en cache du shell + niveaux récemment joués).

---

### Phase 7 — Évolutions majeures (IA avancée, Multijoueur réseau & Éditeur)

**Objectif** : Exploiter l'architecture propre et l'ouverture IA pour de nouvelles capacités.

1. **IA de jeu nouvelle génération & API Headless** :
    - Grâce au découplage `GameWorld` (Phase 4), exposer un mode **headless** (sans `<canvas>` ni audio) exécutable directement sous Bun (`tick(actions)` -> `observation`).
    - Améliorer les bots intégrés (niveaux de difficulté : Facile / Classique / Difficile, évitement des ennemis au-dessus, utilisation consciente des ressorts et de la glace).
    - Permettre le benchmarking ou l'entraînement d'agents IA / RL directement via `bun`.
2. **Multijoueur en ligne** :
    - Réactiver et moderniser la couche `src/network.ts` via **WebRTC DataChannel** (P2P faible latence) ou **WebSockets Bun** (`Bun.serve`), avec salles privées par code de partage.
3. **Inspecteur / Éditeur de niveaux `.dat` & Packs graphiques HD** :
    - Outil web pour inspecter un `.dat` (grille `levelmap.txt`, calques `level.pcx`/`mask.pcx`, sprites `.gob`), modifier la grille de tuiles et exporter un nouveau `.dat` valide.
    - **Packs graphiques HD optionnels (24/32-bit)** : grâce au pipeline `GameRenderer` RGBA en WebGL2, permettre le chargement optionnel de spritesheets et décors haute résolution (PNG/WebP) par-dessus un pack `.dat` tout en conservant strictement la même physique et grille `ban_map`.

---

## 4. Feuille de route recommandée (ordre d'exécution)

| Priorité | Étape                                                                                                        | Effort estimé | Valeur ajoutée                                            |
| -------- | ------------------------------------------------------------------------------------------------------------ | ------------- | --------------------------------------------------------- |
| **P0**   | Phase 1 : Bun + Oxlint + Formatage + MAJ dépendances + CI                                                    | 0,5 – 1 jour  | Vitesse ×10, sécurité (0 vulnérabilité), qualité continue |
| **P0**   | Phase 3 (socle) : Tests unitaires `bun test` (`.dat`, `cheats`, intégrité niveaux)                           | 0,5 – 1 jour  | Sécurise toutes les phases suivantes                      |
| **P1**   | Phase 2 : `tsconfig.json` strict + résolution des 188 erreurs                                                | 1 – 2 jours   | Robustesse totale du code TypeScript                      |
| **P1**   | Phase 4a : Corrections des 16 bugs/anomalies audités (dont bug SSG 200 Ko, `em5.dat` et buffers `400 × 256`) | 0,5 – 1 jour  | Gains immédiats de fiabilité et de poids de page          |
| **P2**   | Phase 4b : Découpage `main.ts` / `menu.ts`, `GameWorld` et interface `GameRenderer`                          | 2 – 3 jours   | Maintenabilité long terme + testabilité moteur            |
| **P2**   | Phase 5a : Moteur de rendu WebGL2 natif (LUT palette GPU, atlas `.gob`, fallback 2D)                         | 1,5 – 2 jours | Rendu GPU HiDPI 60+ FPS, fin des fuites `PalettedCache`   |
| **P2**   | Phase 5b/5c : Shaders modernes (`HD` / `CRT`, eau, ombres/bloom, 120 Hz) + Audio & WebP                      | 1,5 – 2 jours | Modernisation visuelle majeure + allègement des assets    |
| **P3**   | Phase 6 : UI réglages WebGL2, i18n FR/EN, persistance `localStorage`, a11y, PWA                              | 1 – 2 jours   | Expérience utilisateur moderne                            |
| **P4**   | Phase 7 : Mode headless IA, bots avancés, multijoueur réseau, éditeur `.dat` & packs HD                      | 3+ jours      | Fonctionnalités différenciantes                           |

---

## 5. Utilisation avec des agents IA

Ce dépôt embarque désormais des instructions (`AGENTS.md`, `CLAUDE.md`) et des **skills dédiés** dans `.agents/skills/` (également exposés dans `.claude/skills/`) permettant de piloter chaque phase de ce plan avec un agent de codage IA de manière structurée et vérifiable :

- `jumpnbump-modernize` : exécution pas-à-pas des phases de ce plan.
- `jumpnbump-engine` : modifications sûres du moteur de jeu et de la couche SDL.
- `jumpnbump-webgl` : implémentation et maintenance du moteur de rendu WebGL2, LUT palette GPU, shaders modernes et fallback Canvas 2D.
- `jumpnbump-levels` : travail sur les packs `.dat` et le catalogue des 256 niveaux.
- `jumpnbump-controls-ui` : interface Preact/Tailwind, manettes et contraintes SSG.
- `jumpnbump-qa-verify` : protocole complet de vérification avant commit/PR.
