---
name: jumpnbump-qa-verify
description: Exécuter le protocole de vérification qualité complet (typecheck, lint, formatage, tests unitaires/E2E, build SSG, intégrité des niveaux et propreté git) sur jumpnbump.js avant tout commit, fin de phase ou Pull Request. Utiliser cette skill à la fin de toute modification significative.
---

# Skill : Protocole de vérification qualité (QA)

Utiliser cette skill pour valider objectivement toute modification apportée à `jumpnbump.js` sans laisser de régression cachée.

## 1. Détecter la stack active (avant ou après Phase 1)

Vérifier `package.json` et la présence de `bun.lock` :

- **Mode actuel (npm/Node)** : scripts `npm run lint`, `npm run test`, `npm run build`.
- **Mode modernisé (Bun + Oxlint)** : scripts `bun run lint`, `bun run format:check`, `bun run typecheck`, `bun test`, `bun run build`.

## 2. Suite de vérifications obligatoires

### A. Analyse statique & formatage

- Avant Phase 1 : `npm run lint` (Prettier).
- Après Phase 1 : `bun run lint` (Oxlint avec 0 erreur) **et** `bun run format:check`.

### B. Vérification TypeScript

- Avant Phase 1 : `npm run test` _(puis nettoyer `lib/` si `noEmit` n'est pas encore activé dans `tsconfig.json`)_.
- Après Phase 1/2 : `bun run typecheck` (`tsc --noEmit` en mode strict, 0 erreur).

### C. Tests automatisés

- Dès que des tests existent (Phase 3+) : `bun test` (et tests E2E Playwright si l'UI ou le cycle de vie du jeu ont été modifiés).

### D. Build production & pré-rendu SSG

- Lancer `npm run build` (ou `bun run build`).
- Vérifier dans la sortie :
    1. Compilation Vite réussie sans erreur.
    2. Pré-rendu des **30 pages** (`/`, `/about`, `/secrets`, `/levels`, `/levels/1..26`) sans exception DOM/hydration.
    3. Après correction du bug SSG sur `levels.tsx`, vérifier que les pages `dist/levels/*/index.html` ne pèsent plus ~200 Ko chacune.

### E. Rendu WebGL2 & fallback Canvas 2D (Phase 5+)

- Vérifier 0 erreur / avertissement GLSL ou WebGL dans la console navigateur (Chrome & Firefox).
- Vérifier le repli transparent vers `Canvas2DRenderer` lorsque `getContext('webgl2')` renvoie `null`.
- Vérifier le rendu de `mask.pcx`, la lisibilité de `put_text` (`use_mask = 2`), les fondus de palette (`cur_pal`, `menu_cur_pal`, `fade_pal`), `bloodisthickerthanwater`, l'alignement du shader d'eau sur `352 × 256` (inactif sur menu/scores), la bascule à chaud entre profils (`Moderne HD`, `Rétro Pixel-Perfect`, `CRT`, raccourci `Maj + G` sans casser `pogostick`) et la reprise après `WEBGL_lose_context`.

### F. Intégrité des niveaux (si `public/levels/` ou `src/web/levels.json` a changé)

- Vérifier qu'aucune entrée de `src/web/levels.json` ne pointe vers un `.dat` ou un aperçu image manquant dans `public/levels/`.
- Vérifier l'absence de doublon sur `datFile`.

### G. Propreté Git & hygiène

- `git status` : vérifier qu'aucun fichier généré (`lib/`, `dist/`, artefacts temporaires) n'est suivi par erreur.
- Vérifier qu'aucun `@ts-ignore`, `as any`, ou `test.skip` n'a été introduit pour contourner une erreur.

## 3. Format de compte-rendu recommandé

Toujours rapporter explicitement :

1. Les commandes effectivement exécutées et leur code de sortie.
2. Les aspects testés en profondeur vs les vérifications manuelles ou non couvertes (ex. rendu canvas / audio navigateur si pas d'E2E lancé).
