# AGENTS.md — Instructions pour agents IA (`jumpnbump.js`)

Ce fichier fournit aux agents de codage IA le contexte technique, les commandes et les invariants critiques du dépôt **Jump 'n Bump JS** (fork `julienverkest06/jumpnbump.js`).

---

## 1. Contexte du projet

- **Nature** : Portage Web en TypeScript/Preact du jeu multijoueur local _Jump 'n Bump_ (Brainchild Design, 1998, GPL-2.0-or-later).
- **Langue de documentation** : **Français** (toute nouvelle documentation utilisateur, plan ou commentaire d'architecture est rédigé en français).
- **Stack actuelle** : **Bun** (`bun.lock`), **Oxlint**, **Oxfmt**, Vite 6 (`vite.config.ts`), Preact 10, `preact-iso` (SSG 30 pages), Tailwind CSS v4, TypeScript 5.9, `@webtrack/mod` (WASM/AudioWorklet), `@webtrack/smp`.
- **Plan de modernisation en cours** : voir [`docs/PLAN-MODERNISATION.md`](./docs/PLAN-MODERNISATION.md).

---

## 2. Cartographie rapide

- `src/engine.ts`, `src/main.ts` (1 815 l.), `src/menu.ts` (685 l.) : moteur de jeu et boucle principale.
- `src/context.ts` : état global mutable (`ctx`) des joueurs, objets, contrôles et drapeaux.
- `src/data.ts`, `src/assets.ts`, `src/level.ts` : décodeurs binaires `.dat` / `.pcx` / `.gob` et grille de collision `ban_map` (`17 × 22`).
- `src/sdl/` : couche d'émulation SDL (`paletted-renderer.ts`, `gfx.ts`, `events.ts`, `interrpt.ts`, `input.ts`, `sound.ts`).
- `src/web/` : interface Preact + Tailwind CSS v4 + pré-rendu SSG (`app.tsx`, `pages/*`, `components/*`, `hooks/*`, `levels.json`).
- `public/` : `jumpbump.dat` + 256 niveaux `.dat` (et 258 `.jpg`, dont 2 orphelins) dans `public/levels/` _(note : `em5.dat` est tronqué dans le dépôt amont)_.
- `docs/` : documentation complète en français (`PLAN-MODERNISATION.md`, `ARCHITECTURE.md`, `GUIDE-JOUEUR.md`, `CONTRIBUER.md`).

---

## 3. Commandes de vérification

- Installation : `bun install --frozen-lockfile`
- Développement : `bun run dev`
- Lint : `bun run lint` (`oxlint --deny-warnings`)
- Formatage : `bun run format:check` (`oxfmt --check .`) / `bun run format`
- Typecheck : `bun run typecheck` (`tsc --noEmit`)
- Vérification complète : `bun run check`
- Tests : `bun test`
- Build production + SSG : `bun run build` _(doit pré-rendre les 30 pages sans erreur)_

---

## 4. Invariants critiques à ne jamais casser

1. **Pré-rendu SSG (`preact-iso`)** : Ne jamais accéder à `window`, `document` ou `navigator` au niveau module ou pendant le premier rendu dans `src/web/` sans garde `typeof window !== 'undefined'`. Vérifier systématiquement avec `build`.
2. **Résolution & physique** : Résolution native `400 × 256`, tuiles `16 × 16`, grille `17` lignes (`Y`) × `22` colonnes (`X`), coordonnées virgule fixe `16.16` (`1 px = 65536`).
3. **Palette VGA 6-bit & rendu WebGL2** : Les données `.pcx` et `setpalette` travaillent en 6 bits (`0..63`) convertis via `<< 2` vers 8 bits (`0..255`). En WebGL2 (Phase 5), toutes les textures indexées (`R8`/`RG8`) doivent utiliser `gl.NEAREST` et `UNPACK_ALIGNMENT = 1` ; tout lissage/upscaling s'effectue **après** résolution de la LUT palette `256 × 1`, avec fallback automatique Canvas 2D.
4. **Indépendance clavier** : Les déplacements utilisent `KeyboardEvent.code` (`ArrowLeft`, `KeyA`, etc.) pour rester cohérents en AZERTY/QWERTY. Les codes secrets utilisent `KeyboardEvent.key`.
5. **Audio navigateur** : Les fréquences PCM doivent être bornées à `8000..96000 Hz` (compatibilité Firefox) et la musique `.mod` ne doit démarrer qu'après un geste utilisateur.
6. **Hygiène des tests & types** : Ne jamais ajouter `@ts-ignore`, `: any` ou désactiver un test/lint pour faire passer un changement.

---

## 5. Skills disponibles

Les skills du projet se trouvent dans `.agents/skills/` (et sont exposés via le lien `.claude/skills/`). Chargez la skill pertinente avant d'intervenir sur son domaine :

| Skill                                                                      | Quand l'utiliser                                                                                      |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [`jumpnbump-modernize`](./.agents/skills/jumpnbump-modernize/SKILL.md)     | Exécuter une phase du plan de modernisation (Bun, Oxlint, TypeScript strict, WebGL2, tests, refacto). |
| [`jumpnbump-engine`](./.agents/skills/jumpnbump-engine/SKILL.md)           | Modifier le moteur de jeu, la physique, l'IA CPU, le rendu palettisé ou l'audio SDL/WebTrack.         |
| [`jumpnbump-webgl`](./.agents/skills/jumpnbump-webgl/SKILL.md)             | Implémenter ou déboguer le moteur de rendu WebGL2, LUT palette GPU, shaders HD/CRT et fallback 2D.    |
| [`jumpnbump-levels`](./.agents/skills/jumpnbump-levels/SKILL.md)           | Inspecter, valider ou ajouter des niveaux `.dat` et mettre à jour `src/web/levels.json`.              |
| [`jumpnbump-controls-ui`](./.agents/skills/jumpnbump-controls-ui/SKILL.md) | Modifier l'UI Preact/Tailwind, les manettes Gamepad API, l'i18n ou les routes SSG.                    |
| [`jumpnbump-qa-verify`](./.agents/skills/jumpnbump-qa-verify/SKILL.md)     | Exécuter la checklist complète de validation avant tout commit ou PR.                                 |
