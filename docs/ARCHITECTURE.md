# Architecture technique de Jump 'n Bump (JS/TS)

Ce document décrit l'architecture actuelle du dépôt `jumpnbump.js` (version `3.0.0`, portage TypeScript/Web du jeu original _Jump 'n Bump_ de Brainchild Design).

---

## 1. Vue d'ensemble

L'application se compose de **quatre couches** principales dans `src/` (~7 040 lignes sur 43 fichiers TS/TSX/CSS) et d'un répertoire d'assets statiques `public/` (~114 Mo, incluant 256 niveaux communautaires).

```text
┌──────────────────────────────────────────────────────────────────────┐
│  1. Interface Web (Preact 10 + preact-iso SSG + Tailwind CSS v4)    │
│     src/web/  (pages, composants, hooks, styles, catalogue JSON)     │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ instancie & pilote
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  2. Façade & Moteur de jeu (portage C -> TypeScript)                 │
│     src/engine.ts -> src/main.ts, src/menu.ts, src/renderer.ts,      │
│     src/context.ts, src/level.ts, src/cheats.ts, src/network.ts,     │
│     src/animation.ts, src/loop.ts, src/constants.ts                  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ s'appuie sur
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  3. Couche d'émulation SDL / Web APIs                                │
│     src/sdl/ (gfx.ts, paletted-renderer.ts, events.ts, input.ts,     │
│               interrpt.ts, sound.ts)                                 │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ lit & décode
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  4. Chargeur d'archives binaires & Assets                            │
│     src/data.ts, src/assets.ts  <──  public/levels/*.dat (256 packs) │
│     Formats : .dat (pack), .pcx (images), .gob (sprites),            │
│               .mod (musiques tracker), .smp (effets PCM), .txt (map) │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 2. Arborescence détaillée

### Racine du projet

| Fichier / Dossier          | Rôle                                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`               | Point d'entrée HTML (`#app`, script pré-rendu `/src/web/app.tsx`)                                                                                       |
| `package.json`             | Dépendances (Preact, Vite 6, Tailwind v4, `@webtrack/mod`, `@webtrack/smp`, `crc`, `debounce`) et scripts                                               |
| `vite.config.js`           | Configuration Vite avec `@preact/preset-vite` (pré-rendu SSG activé sur `#app`) et `@tailwindcss/vite`                                                  |
| `tsconfig.json`            | Configuration TypeScript (actuellement permissive : `strict` désactivé)                                                                                 |
| `.github/workflows/ci.yml` | Pipeline CI GitHub Actions (Node 22 en CI vs `.nvmrc` = Node 24, `npm ci`, `lint`, `test`, `build`)                                                     |
| `public/`                  | Assets statiques : `jumpbump.dat` (niveau original), 256 packs `.dat` et 258 `.jpg` dans `public/levels/`, images OG, logo, `sitemap.xml`, `robots.txt` |
| `docs/`                    | Documentation projet en français et plan de modernisation                                                                                               |
| `.agents/skills/`          | Skills IA standardisés (lien symbolique également exposé dans `.claude/skills`)                                                                         |

### Couche Web (`src/web/`)

- **`app.tsx`** : Routeur `preact-iso` (`/`, `/levels/:page?`, `/about`, `/secrets`), hydratation côté client (`hydrate`) et export `prerender()` pour la génération statique (SSG).
- **`layout.tsx`** : Gabarit rétro inspiré du site historique de Brainchild Design, incluant le logo avec effet parallaxe (`ParallaxLogo`) et la navigation.
- **`pages/play.tsx`** (428 lignes) : Écran principal — choix du niveau (par défaut, catalogue, aléatoire ou fichier `.dat` local), options de jeu (`noflies`, `nogore`, `nosound`, `musicnosound`), configuration des contrôles et lancement du composant `<Game />`.
- **`pages/levels.tsx`** (246 lignes) : Galerie paginée et filtrable des 256 niveaux de `src/web/levels.json` avec téléchargement direct des fichiers `.dat`.
- **`pages/about.tsx`** & **`pages/secrets.tsx`** : Historique du jeu et page des codes secrets.
- **`components/game.tsx`** : Monte le `<canvas>`, télécharge le fichier `.dat` (ou utilise le buffer local), instancie `Engine` et gère les transitions d'état (`initial`, `running`, `paused`, `stopped`).
- **`components/controls.tsx`** & **`components/configure-controller.tsx`** : Affectation des périphériques (clavier, souris, manettes Web Gamepad API) pour les 4 lapins et assistant interactif de mapping boutons/axes.
- **`components/level-selector.tsx`** & **`level-item.tsx`** : Modale de sélection de niveau avec recherche et niveaux recommandés (`src/web/constants.ts`).
- **`components/game-info-overlay.tsx`** : Modale `<dialog>` d'aide rapide (raccourcis `?`, `F`, `ESC`, touches IA `1`–`4`).
- **`components/gamepad-debug.tsx`** : Panneau de diagnostic manette chargé paresseusement lorsque `?debug` est présent dans l'URL.
- **`hooks/gamepads.ts`** & **`hooks/page-meta.ts`** : Détection temps réel des manettes et gestion dynamique des balises `<meta>`, Open Graph, Twitter Card et JSON-LD (compatible SSG via `globalThis._meta`).

### Couche Moteur de jeu (`src/`)

- **`engine.ts`** : Façade orientée objet `Engine` autour des fonctions procédurales de `main.ts` (`init`, `run`, `pause`, `resume`, `stop`, callbacks `onStateChange` et `onExit`).
- **`main.ts`** (1 815 lignes) : Cœur historique issu du portage C — contient `main()`, `init_program()`, `init_level()`, `menu_loop()`, `game_loop()`, la physique des joueurs (`steer_players`, `player_action_left/right`), la détection de collisions (`collision_check`, `player_kill`), l'IA CPU (`cpu_move`), et la simulation des particules/objets (`update_objects`).
- **`menu.ts`** (685 lignes) : Écran de sélection en jeu (cabane en bois dans laquelle les lapins sautent sur le tronc pour entrer dans la partie) et affichage du tableau des scores de fin de manche.
- **`context.ts`** : Singleton global mutable `ctx` stockant l'état d'exécution (`state`), les drapeaux (`info`), les 4 joueurs (`player`), l'activation IA (`ai`), les 200 objets (`objects`) et les contrôles actifs (`controls`).
- **`renderer.ts`** : Gestion des sprites dynamiques (`pobs`), scores affichés en marge droite, traces persistantes (`leftovers`) et essaim de mouches (`flies`).
- **`level.ts`** : Grille de collision `ban_map` (`17 × 22` tuiles de `16 × 16` pixels) et accesseurs (`GET_BAN_MAP_XY`, `GET_BAN_MAP_TILE`, `GET_BAN_MAP_IN_WATER`).
- **`constants.ts`** : Constantes globales : résolution native `400 × 256`, palette 256 couleurs (`768` octets), types de tuiles (`BAN`), objets (`OBJ`), sons (`SFX`), musiques (`MOD`), touches clavier (`KEY`).
- **`animation.ts`** : Tables d'animation des lapins (marche, saut, chute, nage, mort) et des objets (ressort, éclaboussures, fumée, papillons, traces).
- **`cheats.ts`** : Détection des codes secrets tapés en cours de partie via un tampon circulaire inversé (`last_keys`).
- **`loop.ts`** : Boucle d'animation `run_in_frame_loop` basée sur `requestAnimationFrame` avec gestion des états `paused` et `stopped`.
- **`network.ts`** : Gestion des événements de mouvement et d'élimination (`processMovePacket`, `processKillPacket`). L'architecture conserve la structure client/serveur de la version SDL, mais le jeu tourne actuellement uniquement en local (`is_net = false`, `is_server = true`).
- **`data.ts` & `assets.ts`** : Lecture des archives `.dat`, décodage PCX RLE, extraction des planches de sprites `.gob` et registre en mémoire (`register_gob`/`get_gob`).
- **`c.ts`** : Utilitaires de compatibilité hérités du portage C (`memset`, `rnd`, `assert`, `toShort`).

### Couche d'émulation SDL (`src/sdl/`)

- **`paletted-renderer.ts`** : Moteur de rendu logiciel 256 couleurs actuel (CPU `CanvasRenderingContext2D.putImageData` en `400 × 256`) avec cache d'images indexé par empreinte CRC32 de la palette (`PalettedCache`). Gère l'arrière-plan, les sprites avec transparence (indice `0`), et le masque de premier plan (`mask.pcx`, ex. herbes/eau devant les lapins). _(Destiné à être remplacé en Phase 5 par un moteur **WebGL2 natif** avec LUT palette GPU, atlas `.gob` `R8`, shaders HD/CRT et fallback Canvas 2D — voir [`docs/PLAN-MODERNISATION.md`](./PLAN-MODERNISATION.md))._
- **`gfx.ts`** : Couche de compatibilité graphique (`gfx_init`, `put_pob`, `put_text`, `setpalette`, `fillpalette`, `draw_begin`/`draw_end`, `toggle_fullscreen`).
- **`events.ts`** : Capture globale des événements `keydown`/`keyup` (par `event.code` pour l'indépendance AZERTY/QWERTY) et souris (`mousedown`/`mouseup`).
- **`interrpt.ts`** : File d'événements, horloge à pas fixe **60 ticks/seconde** (`TICK_LENGTH = 1000 / 60`), raccourcis globaux (`1`–`4` pour basculer l'IA, `Shift+F` pour le plein écran) et historique `last_keys` pour les codes secrets.
- **`input.ts`** : Lecture unifiée des entrées clavier, souris et manettes (boutons et axes analogiques avec seuil `0.5` et calibration de ligne de base).
- **`sound.ts`** : Lecture des musiques Amiga ProTracker (`.mod`) via `@webtrack/mod` (AudioWorklet + WebAssembly) et des effets sonores PCM 8 bits (`.smp`) via `@webtrack/smp`, avec verrouillage de fréquence d'échantillonnage compatible Firefox (`8000`–`96000 Hz`) et déblocage automatique de l'audio au premier geste utilisateur.

---

## 3. Conventions techniques clés du moteur

1. **Résolution native** : `400 × 256` pixels (zone jouable `352 × 256` soit `22 × 16` tuiles de `16 × 16` px + panneau des scores de `48` px à droite).
2. **Virgule fixe 16.16** : Les positions (`x`, `y`) et vitesses (`x_add`, `y_add`) des joueurs et particules sont stockées sur des entiers décalés de 16 bits (`1 pixel = 65536 = 1 << 16`). Les conversions vers l'écran utilisent `x >> 16`.
3. **Palette VGA 6 bits** : Les fichiers `.pcx` et la logique historique manipulent des composantes RVB sur `0..63` (6 bits), converties en `0..255` lors du rendu via un décalage `<< 2` dans `setpalette`.
4. **Format des packs `.dat`** :
    - Octets `0..3` (uint32 LE) : nombre de fichiers contenus.
    - Pour chaque entrée (20 octets) : nom ASCII sur 12 octets, offset uint32 LE (4 octets), longueur uint32 LE (4 octets).
    - Contenu typique : `levelmap.txt`, `level.pcx`, `mask.pcx`, `menu.pcx`, `menumask.pcx`, `rabbit.gob`, `objects.gob`, `font.gob`, `numbers.gob`, `jump.mod`, `bump.mod`, `scores.mod`, `death.smp`, `fly.smp`, `jump.smp`, `spring.smp`, `splash.smp`.
5. **Indépendance clavier** : Les touches directionnelles utilisent `KeyboardEvent.code` (`ArrowLeft`, `KeyA`, `KeyW`, `KeyD`, etc.) afin que la position physique des touches reste identique sur un clavier AZERTY, QWERTY ou Dvorak. Les codes secrets, eux, utilisent `KeyboardEvent.key`.
6. **Pré-rendu SSG (`preact-iso`)** : Toute référence à `window`, `document` ou `navigator` dans `src/web/` doit être protégée par `typeof window !== 'undefined'` ou placée dans un `useEffect`, sous peine de casser `vite build`.
