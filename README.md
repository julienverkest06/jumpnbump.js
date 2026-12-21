# Jump 'n Bump (JavaScript / TypeScript)

![Capture d'écran de Jump 'n Bump](/public/screenshot.png 'Capture d’écran de Jump ’n Bump')

> **Jouer en ligne (version originale Web) : <https://jumpnbump.net/>** 🐰✨
>
> **En savoir plus sur le jeu : [Jump 'n Bump sur Wikipédia](https://fr.wikipedia.org/wiki/Jump_%27n_Bump)**

Portage Web moderne du célèbre jeu culte **Jump 'n Bump** ! Jusqu'à **4 joueurs** incarnent des lapins (**Dott**, **Jiffy**, **Fizz** et **Mijji**) et s'affrontent sur un même écran en se sautant sur la tête dans plus de **250 niveaux** jouables au clavier, à la souris ou à la manette.

Créé en **1998** pour MS-DOS par **Brainchild Design**, libéré sous licence **GNU GPL** en 1999, puis porté vers SDL, SDL2 et enfin en JavaScript/TypeScript par Jamie Sinclair, ce dépôt est un **fork en cours de modernisation** (`julienverkest06/jumpnbump.js`) visant un socle **Bun + Oxlint + TypeScript strict + Rendu WebGL2 & shaders modernes + Tests + Compatibilité IA**.

---

## Contrôles rapides

Les touches de déplacement sont **indépendantes de la disposition clavier** (elles utilisent les positions physiques des touches). Voici la correspondance sur clavier **AZERTY (FR)** et **QWERTY** :

| Lapin          | Clavier AZERTY (FR)            | Clavier QWERTY                 |
| -------------- | ------------------------------ | ------------------------------ |
| **Dott** (J1)  | `←`, `↑`, `→`                  | `←`, `↑`, `→`                  |
| **Jiffy** (J2) | `Q`, `Z`, `D`                  | `A`, `W`, `D`                  |
| **Fizz** (J3)  | `J`, `I`, `L`                  | `J`, `I`, `L`                  |
| **Mijji** (J4) | `4`, `8`, `6` (pavé numérique) | `4`, `8`, `6` (pavé numérique) |

- **Manettes** : support natif via la _Web Gamepad API_ (profils pré-configurés _8BitDo Micro_, _Joy-Con_, et assistant de configuration **Configure** pour toute autre manette).
- **Souris** : assignable à un joueur dans le menu des contrôles.
- **Raccourcis** :
    - `1`, `2`, `3`, `4` : active/désactive l'IA (bot) pour chaque lapin.
    - `?` : affiche/masque l'aide des raccourcis.
    - `Maj + F` (`F`) : bascule le mode plein écran.
    - `Échap` (`ESC`) : termine la manche en cours ou quitte vers l'interface Web.

---

## Niveaux personnalisés & codes secrets

- **256 niveaux communautaires** sont inclus dans `public/levels/` (accessibles via **Change level**, **Random** ou la page `/levels`).
- Chargez n'importe quel fichier `.dat` local via le bouton **Load Custom Level**.
- Tapez `pogostick`, `bunniesinspace`, `jetpack`, `lordoftheflies` ou `bloodisthickerthanwater` en pleine partie pour activer les modes secrets !

---

## Installation & développement

Prérequis : **Bun 1.3+**.

```bash
git clone https://github.com/julienverkest06/jumpnbump.js.git jumpnbump
cd jumpnbump
bun install
bun run dev
```

Autres commandes disponibles :

```bash
bun run lint         # Analyse statique (Oxlint)
bun run format:check # Vérification du formatage (Oxfmt)
bun run typecheck    # Vérification TypeScript (tsc --noEmit)
bun run check        # Lint + formatage + typecheck
bun test             # Suite de tests unitaires (Bun)
bun run build        # Build de production + pré-rendu SSG (30 pages)
bun run preview      # Prévisualisation du build local
```

---

## Documentation en français

Toute la documentation du projet est disponible dans [`docs/`](./docs/) :

- 📋 **[Grand plan de modernisation (`docs/PLAN-MODERNISATION.md`)](./docs/PLAN-MODERNISATION.md)** — Audit chiffré, bugs identifiés et feuille de route en 7 phases (Bun, Oxlint, TypeScript strict, tests, refacto moteur, **refonte graphique WebGL2 & shaders modernes**, audio/assets, UI/i18n/PWA, IA & multijoueur).
- 🏗️ **[Architecture technique (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)** — Cartographie complète du moteur, de la couche SDL, de l'UI Preact/SSG et des formats binaires `.dat`/`.gob`/`.pcx`.
- 🐰 **[Guide du joueur (`docs/GUIDE-JOUEUR.md`)](./docs/GUIDE-JOUEUR.md)** — Histoire du jeu, règles, contrôles AZERTY/manettes, codes secrets et niveaux.
- 🤝 **[Guide de contribution (`docs/CONTRIBUER.md`)](./docs/CONTRIBUER.md)** — Workflow de développement, conventions et utilisation des agents IA.

---

## Compatibilité IA & Skills

Ce dépôt est conçu pour être **natif IA** (_AI-ready_) afin d'accélérer sa modernisation et sa maintenance avec des assistants de codage (Claude Code, Antigravity, Codex, OpenCode, Cursor…) :

- [`AGENTS.md`](./AGENTS.md) — Instructions universelles du dépôt pour les agents IA.
- [`CLAUDE.md`](./CLAUDE.md) — Point d'entrée dédié à Claude Code.
- [`.agents/skills/`](./.agents/skills/) (également exposé via `.claude/skills/`) :
    - `jumpnbump-modernize` — Pilotage incrémental des 7 phases de modernisation.
    - `jumpnbump-engine` — Expertise sur le moteur de jeu, la physique 16.16, le rendu palettisé et l'audio MOD/SMP.
    - `jumpnbump-webgl` — Pipeline GPU WebGL2 natif, LUT palette 256 couleurs, shaders modernes (HD/CRT, eau animée, ombres/bloom) et fallback Canvas 2D.
    - `jumpnbump-levels` — Format binaire `.dat`, validation et gestion du catalogue des 256 niveaux.
    - `jumpnbump-controls-ui` — Interface Preact + Tailwind v4, manettes Gamepad API et règles SSG.
    - `jumpnbump-qa-verify` — Checklist et commandes de vérification qualité avant commit/PR.

---

## Licence & crédits

_Jump 'n Bump_ est distribué sous licence **GNU General Public License v2.0 ou ultérieure (`GPL-2.0-or-later`)**. Voir [`LICENSE`](./LICENSE) et [`AUTHORS`](./AUTHORS) pour l'ensemble des crédits (Brainchild Design, portages SDL/SDL2, et portage JavaScript original par Jamie Sinclair).
