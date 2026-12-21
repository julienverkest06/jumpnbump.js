---
name: jumpnbump-engine
description: Modifier ou déboguer le moteur de jeu Jump 'n Bump, la physique des lapins, les collisions, l'IA CPU, les codes secrets, le rendu logiciel 256 couleurs (PalettedRenderer), la couche SDL (src/sdl/) ou l'audio MOD/SMP (@webtrack). Utiliser cette skill pour toute tâche touchant src/*.ts ou src/sdl/*.ts.
---

# Skill : Moteur de jeu & Couche SDL (`src/` et `src/sdl/`)

Cette skill synthétise les mécanismes bas niveau du moteur issu du portage C/SDL2 vers TypeScript.

## Invariants techniques essentiels

1. **Résolution native** : `SCREEN_WIDTH = 400`, `SCREEN_HEIGHT = 256` (`src/constants.ts`).
    - Zone de jeu : `352 × 256` (`22 × 16` tuiles de `16 × 16` px).
    - Panneau de score : `48 px` à droite (`x = 352..399`).
2. **Grille de collision (`src/level.ts`)** :
    - `ban_map` a **`17` lignes (`Y = 0..16`, la ligne 16 étant un sol solide de sécurité)** et **`22` colonnes (`X = 0..21`)**.
    - Types (`BAN`) : `0 = VOID`, `1 = SOLID`, `2 = WATER`, `3 = ICE`, `4 = SPRING`.
    - Accès pixel -> tuile : `ban_map[y >> 4][x >> 4]`.
3. **Virgule fixe 16.16** :
    - Positions `player[i].x`, `player[i].y` et vitesses `x_add`, `y_add` sont en format `16.16` (`1 px = 65536`).
    - Toujours convertir en pixels écran via `>> 16` (jamais `/ 65536` sans tronquer, afin de préserver la fidélité des collisions).
4. **Horloge fixe 60 Hz (`src/sdl/interrpt.ts`)** :
    - `TICK_LENGTH = 1000 / 60`. `intr_sysupdate()` retourne le nombre de ticks écoulés et traite la file `poll_events()`.
    - La boucle principale passe par `run_in_frame_loop()` (`src/loop.ts`).
5. **Rendu 256 couleurs (`src/sdl/paletted-renderer.ts`, `src/sdl/gfx.ts` & future migration WebGL2)** :
    - Palette de `256 × 3 = 768` octets. Les fichiers `.pcx` stockent les composantes en 6 bits (`0..63`), converties en 8 bits (`<< 2`) dans `setpalette`.
    - `PalettedCache` met actuellement en cache les `ImageData` par `(sprite.key, crc32(palette))` (sans éviction -> fuite mémoire et 100 % cache miss lors des fondus).
    - Le masque de premier plan (`mask.pcx`) est dessiné **après** tous les sprites dynamiques pour permettre aux lapins de passer derrière les herbes ou sous l'eau.
    - Pour toute refonte vers **WebGL2** (`GameRenderer`, LUT palette `256 × 1`, atlas `.gob` `R8`, shaders HD/CRT), charger également la skill **`jumpnbump-webgl`**.
6. **Audio WebTrack (`src/sdl/sound.ts`)** :
    - Musiques `.mod` lues par `@webtrack/mod` (WASM + AudioWorklet via imports Vite `?url`).
    - Sons `.smp` PCM 8-bit lus par `@webtrack/smp`, avec fréquence bornée à `[8000, 96000]` Hz pour Firefox.
    - Déblocage audio obligatoire sur geste utilisateur (`touchstart`, `mousedown`, `keydown` hors flèches sur Firefox).

## Pièges et bugs historiques connus à connaître

- **`src/sdl/gfx.ts` (`fillpalette`)** : boucle buggée `for (let i = 0; i < newPal.length; i += 3)` combinée avec `newPal[i * 3]`. Utiliser `newPal[i]`, `newPal[i + 1]`, `newPal[i + 2]`.
- **`src/sdl/gfx.ts` (`set_pixel`)** : utilise `key: 'fly'` constante et un tableau de 3 éléments pour un sprite `1 × 1` -> la clé doit inclure la couleur (`fly_${color}`) et `data` doit contenir 1 seul octet `[color]`.
- **`src/sdl/gfx.ts:68-71` (`register_background`)** : passe la palette 6 bits (`0..63` issue de `read_pcx`) directement à `renderer.setPalette(pal)` sans conversion 6-bit -> 8-bit (`<< 2` ou `(v << 2) | (v >> 4)`), rendant la palette initiale 4× trop sombre jusqu'au premier `setpalette()`.
- **`src/main.ts:424-425`, `src/sdl/paletted-renderer.ts:94,100` & `src/renderer.ts`** : l'écran final de scores alloue `new Uint8ClampedArray(400 * 256 * 4)` (et `PalettedRenderer` alloue `width * height * 3`) au lieu de `400 * 256` (`102 400` octets) — bloquant pour l'upload WebGL `R8`/`RG8`. De plus, `add_score()` (`src/renderer.ts:117-125`) ignore `player`/`position` et empile indéfiniment dans `scores.pobs`, `draw_end()` (`main.ts:318`, `menu.ts:621`) tourne même lorsque `update_count > 1`, `put_pob()` ignore `use_mask = 2` (masquant `put_text` sur 9 `.dat`), et `redraw_flies_background()` (`src/renderer.ts:168-175`, commenté à `main.ts:314`) est du code mort DOS appelant `get_pixel()` (`0`).
- **`src/cheats.ts` (`bloodisthickerthanwater`)** : appelle `setpalette(144, 32, pal)` sur un tableau de 32 octets rempli de 24 octets (8 couleurs RVB) -> lit hors bornes et écrase 24 couleurs suivantes en noir ; doit appeler `setpalette(144, 8, pal)`.
- **`src/sdl/interrpt.ts` (`case KEY.F`)** : le fallthrough vers `default:` quand `event.key !== 'F'` est **intentionnel** pour que `'f'` minuscule active le code secret `lordoftheflies`. Ne jamais ajouter un `break;` naïf — utiliser un `if`/`else` explicite si Oxlint le signale.
- **`src/main.ts` (`map_tile`)** : les bornes `pos_x >= 17 || pos_y >= 22` sont inversées (doit être `pos_x >= 22 || pos_y >= 17`).
- **`src/main.ts` (`cpu_move`)** : double assignation `lm = 0; lm = 0;` au lieu de `lm = 0; rm = 0;`, et dépendance directe à `key_pressed(KEY.PL*_JUMP)`.
- **`src/data.ts` (`dat_open` / `dat_filelen`)** : déréférence `.offset` / `.len` avant de vérifier que l'entrée existe dans `datafile_index`.
- **`src/sdl/sound.ts`** : `channels[channel]` accumule les instances `Smp` sans jamais les libérer, et `dj_stop_sfx_channel` arrête les instances sans vider le tableau.
- **`src/context.ts`** : `resetContext()` ne réinitialise pas les variables globales situées dans `src/main.ts` (`endscore_reached`, `flies_enabled`, `pal`, `cur_pal`) ni `src/renderer.ts` (`flies`, `scores`, `leftovers`). Toujours vérifier le cycle `init -> run -> stop -> init` !

## Règles de modification

1. Préserver la sensation de jeu originale (_game feel_) : ne pas modifier les constantes de gravité/accélération sans demande explicite.
2. Pour toute correction de bug moteur ou refactorisation, écrire un test unitaire ciblé (`bun test`) reproduisant le comportement avant/après.
3. Éviter d'introduire de nouveaux états globaux : privilégier des fonctions pures ou des paramètres explicites en préparation de `GameWorld`.
