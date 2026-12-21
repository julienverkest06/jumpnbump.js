# Guide de contribution — Jump 'n Bump JS

Merci de contribuer à ce fork modernisé de **Jump 'n Bump** ! Ce guide explique comment installer le projet, travailler proprement sur le code et collaborer avec les agents IA intégrés au dépôt.

---

## 1. Prérequis

- **Git**
- **Bun 1.3+**

---

## 2. Installation et commandes utiles

```bash
# Cloner le dépôt
git clone https://github.com/julienverkest06/jumpnbump.js.git jumpnbump
cd jumpnbump

# Installer les dépendances
bun install

# Lancer le serveur de développement Vite
bun run dev

# Analyse statique (Oxlint)
bun run lint

# Vérifier / appliquer le formatage (Oxfmt)
bun run format:check
bun run format

# Vérifier les types TypeScript (tsc --noEmit)
bun run typecheck

# Suite complète (lint + format + typecheck)
bun run check

# Lancer les tests unitaires (Bun)
bun test

# Construire la version de production (avec pré-rendu SSG)
bun run build

# Prévisualiser le build de production
bun run preview
```

---

## 3. Conventions de développement

1. **Ne jamais casser le pré-rendu SSG (`preact-iso`)** :
    - Tout accès à `window`, `document` ou `navigator` dans `src/web/` doit être protégé (`typeof window !== 'undefined'`) ou placé dans un `useEffect`.
    - Toujours lancer `npm run build` (ou `bun run build`) pour confirmer que les 30 pages pré-rendues compilent sans erreur.
2. **Respecter les invariants du moteur de jeu** :
    - Résolution native fixe `400 × 256`.
    - Coordonnées en virgule fixe 16.16 (`1 px = 65536`).
    - Grille `ban_map` de `17` lignes (`Y`) × `22` colonnes (`X`), chaque tuile faisant `16 × 16` pixels.
    - Touches de déplacement basées sur `KeyboardEvent.code` (indépendance AZERTY/QWERTY).
3. **Privilégier des commits petits et atomiques** :
    - Format conseillé (_Conventional Commits_) : `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, `test:`.
    - Ne jamais affaiblir un test ou désactiver une règle TypeScript/linter pour masquer un problème.
4. **Licence GPL-2.0-or-later** :
    - Toute contribution doit être compatible avec la licence GNU GPL v2 ou ultérieure (voir `LICENSE` et `AUTHORS`).

---

## 4. Travailler avec des agents IA sur ce dépôt

Ce dépôt est configuré pour être immédiatement compréhensible par les assistants IA de codage (Claude Code, Antigravity, Codex, OpenCode, Cursor, etc.) :

- **`AGENTS.md`** : guide de référence universel du dépôt (architecture, commandes, invariants, pièges connus).
- **`CLAUDE.md`** : point d'entrée spécifique à Claude Code (renvoie vers `AGENTS.md`).
- **Skills modulaires** dans `.agents/skills/` (et exposés via `.claude/skills/`) :
    - `jumpnbump-modernize` — exécution incrémentale du plan de modernisation.
    - `jumpnbump-engine` — développement sur le moteur, la physique, le rendu palettisé et l'audio.
    - `jumpnbump-webgl` — moteur de rendu WebGL2 natif, LUT palette GPU, shaders modernes et fallback Canvas 2D.
    - `jumpnbump-levels` — gestion des niveaux `.dat` et de `src/web/levels.json`.
    - `jumpnbump-controls-ui` — interface Preact/Tailwind, Web Gamepad API et SSG.
    - `jumpnbump-qa-verify` — vérifications avant commit ou Pull Request.

Exemple d'utilisation : demandez simplement à votre agent IA :

> _« Applique la Phase 1 du plan de modernisation en suivant la skill `jumpnbump-modernize` et vérifie tout avec `jumpnbump-qa-verify`. »_
