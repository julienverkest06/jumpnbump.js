---
name: jumpnbump-webgl
description: Concevoir, implémenter ou déboguer le moteur de rendu WebGL2 de Jump 'n Bump JS (src/sdl/webgl-renderer.ts, shaders GLSL ES 3.00, LUT palette 256 couleurs GPU, atlas .gob R8, masque RG8, post-processing HD/CRT, effets temps réel eau/ombres/bloom et fallback Canvas2D). Utiliser cette skill pour toute tâche touchant le rendu WebGL2 ou les shaders graphiques.
---

# Skill : Rendu WebGL2 & Shaders modernes (`src/sdl/`)

Cette skill définit l'architecture, les invariants GPU et les pièges à éviter lors de la migration du rendu logiciel CPU (`src/sdl/paletted-renderer.ts`) vers **WebGL2 natif (GLSL ES 3.00)** prévue en **Phase 5** de [`docs/PLAN-MODERNISATION.md`](../../../docs/PLAN-MODERNISATION.md).

## 1. Architecture cible (`GameRenderer`)

- **Choix technique** : **WebGL2 natif sans dépendance lourde** (pas de Three.js ni PixiJS). Un pipeline dédié GLSL ES 3.00 reste léger (< 15 Ko gzip) et contrôle directement les textures indexées `R8`/`RG8` et la LUT palette dynamique.
- **Interface commune (`src/sdl/renderer-interface.ts`)** : `gfx.ts` ne parle qu'à `GameRenderer` (`init`, `setPalette`, `registerBackground`, `registerMask`, `registerGobAtlas`, `setCollisionMap`, `setSceneMode`, `beginFrame`, `drawSprite`, `drawPixel`, `endFrame`, `resize`, `setVisualOptions`, `dispose`).
- **Sélection & fallback** : tenter `canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false })` en premier ; si indisponible, basculer automatiquement sur un `Canvas2DRenderer` optimisé (`Uint32Array` + unique `ImageData` réutilisé).

> **Attention critique** : Un élément `<canvas>` HTML est verrouillé définitivement sur le premier type de contexte obtenu (`2d` ou `webgl2`). Ne jamais appeler `getContext('2d')` avant d'avoir vérifié/échoué sur `getContext('webgl2')`.

## 2. Formats de textures GPU & pipeline multi-passes

1. **LUT Palette (`256 × 1`, `RGBA8`)** :
    - Filtrage **`gl.NEAREST`**, wrap **`gl.CLAMP_TO_EDGE`**.
    - Mise à jour en `O(1)` via `gl.texSubImage2D` à chaque `setpalette()` / `fillpalette()` / `register_background()` avec conversion VGA 6-bit -> 8-bit uniforme `(v << 2) | (v >> 4)` (corrige le bug de `src/sdl/gfx.ts:68-71` où `register_background` omettait la conversion et mappe `63 -> 255` au lieu de `252`).
    - Préserve à 100 % les fondus plein écran (`cur_pal`, `menu_cur_pal`), les fondus texte du menu (`fade_pal` sur `240..255`) et le code secret `bloodisthickerthanwater` (`144..151`) sans jamais reconstruire l'atlas ni fuir en mémoire.
2. **Décor + Masque de premier plan (`400 × 256`, `RG8`)** :
    - Canal `R` = indice palette de `level.pcx` / `menu.pcx`.
    - Canal `G` = drapeau d'occlusion de `mask.pcx` / `menumask.pcx` (`> 0` -> dessiné par-dessus les sprites masqués).
    - Élimine définitivement le hack `findBestAlphaColor()` de `paletted-renderer.ts` (évite le scan de `102 400` px et l'échec si un niveau personnalisé utilise les 256 couleurs).
3. **Atlas de sprites `.gob` (`R8`, taille dynamique en puissance de 2)** :
    - Emballe les 4 banques (`rabbit`, `objects`, `font`, `numbers`) au chargement du niveau avec marge/extrusion d'1 px autour de chaque sprite pour éviter tout saignement UV.
    - Dimensionner dynamiquement l'atlas (ex. démarrage `512 × 512`, croissance puissance de 2 jusqu'à `gl.getParameter(gl.MAX_TEXTURE_SIZE)`) : si `jumpbump.dat` n'occupe que `40 029 px²` (`243` sprites), `public/levels/soutpark.dat` atteint `153 559 px²` avec un sprite de `243 × 68` px.
    - Filtrage **`gl.NEAREST`** obligatoire.
4. **Carte de collision pour shaders (`22 × 17`, `R8`, `gl.NEAREST`)** :
    - Upload optionnel de `ban_map` (`BAN.WATER = 2`, `BAN.ICE = 3`, etc.) permettant aux shaders d'appliquer ondulations et reflets uniquement sur les tuiles d'eau (compatible `bloodisthickerthanwater`).
    - **Mapping pixel -> tuile strict** : `ban_map` ne couvre que la zone jouable `352 × 256` (`22` cols × `16` lignes visibles de `16 × 16` px ; la ligne 16 est hors écran et `x >= 352` est le panneau des scores). Ne **jamais** échantillonner `ban_map` avec les UV plein écran `400 × 256` : tester `px < 352.0` et lire via `texelFetch(u_banMap, ivec2(int(px) >> 4, int(py) >> 4), 0)`.
    - **Scoping par scène (`setSceneMode`)** : désactiver le shader d'eau sur les écrans `menu` (`menu.pcx`) et `scores` (sinon `ban_map` ferait onduler des rectangles du menu ou du tableau des scores).
5. **Enchaînement des passes par frame** :
    - **Passe 1 — Scène logique (`400 × 256` dans un FBO `RGBA8`)** :
        1. Fond (`RG8.r` -> lookup LUT palette).
        2. Batch instancié (`gl.drawArraysInstanced`) des sprites **masqués** (`use_mask === 1` : `leftovers`, lapins, objets/particules, scores, mouches).
        3. Masque de premier plan (`RG8.g > 0` -> re-dessine `RG8.r` par-dessus les sprites masqués).
        4. Batch instancié des sprites **non masqués** (`use_mask !== 1` : texte `put_text` / HUD) — corrige les 9 niveaux `.dat` (`2vs2r2.dat`, `brainc.dat`, `psychadelic.dat`…) où `menumask.pcx` chevauche la zone de texte du menu `y = 215..235`.
    - **Passe 2 — Upscaling HiDPI & post-processing (vers le framebuffer écran)** :
        - Rendu à la résolution réelle (`ResizeObserver` + `devicePixelRatio` en respectant le ratio `400:256` et en réagissant au plein écran `Shift + F`).
        - Profils sélectionnables : **`Moderne HD`** (upscaling pixel-art type xBRZ / ScaleFX / sharp-bilinear), **`Rétro Pixel-Perfect`** (`NEAREST` / integer scaling), **`CRT Rétro`** (scanlines, masque phosphoré, légère courbure/halation).
        - Effets optionnels : eau animée (`BAN.WATER` sur `px < 352`, scène `game` uniquement), ombres portées douces & bloom/vignettage subtil, micro _screen-shake_ amorti, interpolation sous-pixel `60 -> 120/144 Hz` (sans jamais altérer le pas physique fixe `60 Hz`).

## 3. Invariants & pièges WebGL2 critiques

1. **`gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)` obligatoire** : par défaut WebGL aligne les lignes sur 4 octets ; `178/243` sprites de `jumpbump.dat` ont une largeur non multiple de 4 (`5`, `7`, `11`, `13` px…). Sans `UNPACK_ALIGNMENT = 1`, `texSubImage2D` en `R8` corrompt les sprites ou lève `INVALID_OPERATION`.
2. **Jamais de `gl.LINEAR` sur les textures indexées (`R8`/`RG8`)** : interpoler deux indices de palette (`10` et `20` -> `15`) produit des couleurs aléatoires aberrantes. Tout lissage/upscaling (xBRZ, sharp-bilinear, CRT, bloom) doit impérativement s'exécuter **après** la résolution LUT dans le FBO `RGBA8`.
3. **Mouches (`flies`) vs transparence `index === 0`** : sur les sprites `.gob`, l'indice `0` est transparent (`discard`). Pour les mouches dessinées par `set_pixel(..., 0)`, l'indice `0` est **opaque** (noir). Prévoir un flag d'instance (`u_opaqueZero` / bit de flags) pour ne pas faire disparaître l'essaim de mouches.
4. **Taille exacte des tampons `400 × 256` & rendu unique par frame** :
    - Corriger `src/main.ts:424-425` (`new Uint8ClampedArray(400 * 256 * 4)` -> `400 * 256`) et `paletted-renderer.ts:94,100` (`width * height * 3` -> `width * height`) avant upload `R8`/`RG8`.
    - S'assurer que `draw_end()` ne s'exécute que lorsque `update_count === 1` (`main.ts:318`, `menu.ts:621`) afin de ne pas déclencher plusieurs passes GPU (sans lapins) en rattrapage de ticks, et que `add_score()` remplace ses 8 slots fixes (`player * 2 + position`) au lieu d'empiler indéfiniment.
5. **Piège `<canvas>` `0 × 0` au montage & CSS `image-rendering`** :
    - Dans `src/web/app.css:80-84`, `.game-canvas-loading` applique `width: 0; height: 0` tant que `gameState === 'initial'` (actif pendant `new Engine(canvas)` -> `gfx_init(canvas)`), et `src/engine.ts:19-20` écrase `canvas.width/height`. Déléguer la taille du backing store au renderer et ignorer `width === 0 || height === 0` dans `resize()` (repli `400 × 256` jusqu'à visibilité).
    - Dans `src/web/app.css` (feuille active ; `src/web/global.css` est un fichier hérité non importé), ne pas forcer `image-rendering: pixelated` lorsque le canvas WebGL2 gère déjà sa résolution HiDPI native.
6. **Perte de contexte & fuites GPU** :
    - Écouter `webglcontextlost` (`event.preventDefault()`) et `webglcontextrestored` (recompiler programmes, ré-uploader LUT, décor, masque et atlas `.gob`).
    - Dans `dispose()`, appeler `deleteTexture`, `deleteBuffer`, `deleteVertexArray`, `deleteFramebuffer`, `deleteProgram` et retirer les écouteurs (`ResizeObserver`, events) ; appeler impérativement `engine.stop()` / `dispose()` dans le cleanup `useEffect` de `src/web/components/game.tsx` pour ne pas saturer la limite navigateur (~8–16 contextes WebGL).
7. **Compatibilité SSG (`preact-iso`)** : ne jamais référencer `WebGL2RenderingContext`, `window.devicePixelRatio` ou `ResizeObserver` au niveau module dans `src/web/` sans garde `typeof window !== 'undefined'`.
8. **Raccourci graphique sans casser les codes secrets** : utiliser **`Maj + G`** (`event.key === 'G'`, même motif `if`/`else` que `Maj + F`) et **jamais** la touche `g` nue, qui casserait le code secret `pogostick`.

## 4. Checklist de validation visuelle & technique

- [ ] 0 erreur GLSL / WebGL en console navigateur (Chrome & Firefox).
- [ ] Fallback `Canvas2DRenderer` testé (ex. `getContext` mocké retournant `null` pour `webgl2`).
- [ ] `mask.pcx` masque bien les lapins derrière l'herbe/eau et `put_text` (`use_mask = 2`) reste lisible même sur les niveaux où `menumask.pcx` recouvre `y = 215..235` (ex. `brainc.dat`, `2vs2r2.dat`).
- [ ] Fondus menu/jeu/scores (`cur_pal`, `menu_cur_pal`, `fade_pal` sur `240..255`) et code secret `bloodisthickerthanwater` (`144..151`) fonctionnent sans lag ni fuite mémoire.
- [ ] Shader d'eau strictement aligné sur les tuiles `BAN.WATER` dans `352 × 256` (jamais sur le panneau des scores `x >= 352`, ni sur le menu ou l'écran des scores).
- [ ] Reprise propre testée via `gl.getExtension('WEBGL_lose_context')?.loseContext()` puis `restoreContext()`, et 0 fuite après 5 cycles montage/démontage de `<Game />`.
- [ ] Bascule à chaud entre `Moderne HD`, `Rétro Pixel-Perfect` et `CRT` (et vérification que `Maj + G` ne perturbe pas la saisie de `pogostick`).
