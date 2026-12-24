# Jump 'n Bump JS — Remaster WebGL2 & Liquid Glass HD

[![Licence : GPL-2.0-or-later](https://img.shields.io/badge/licence-GPL--2.0--or--later-blue.svg)](./LICENSE)
[![TypeScript strict](https://img.shields.io/badge/TypeScript-5.9%20strict-3178C6.svg)](./tsconfig.json)
[![Rendu : WebGL2 + Liquid Glass HD 4x](https://img.shields.io/badge/WebGL2-Liquid%20Glass%20HD%204x-00A8E8.svg)](./public/hd-packs/glass-remaster/manifest.json)
[![Runtime : Bun](https://img.shields.io/badge/Bun-1.3%2B-fbf0df.svg)](https://bun.sh/)

![Capture d'écran de Jump 'n Bump JS avec le pack HD Liquid Glass (WebGL2)](./docs/images/screenshot-liquid-glass.png "Jump 'n Bump JS — Rendu WebGL2 & Pack HD Liquid Glass")

> **Jouer en ligne (remaster WebGL2 & Liquid Glass HD) : <https://julienverkest06.github.io/jumpnbump.js/>** 🐰✨
>
> **Dépôt GitHub : <https://github.com/julienverkest06/jumpnbump.js>** · **Version originale (upstream) : <https://jumpnbump.net/>** · **[Jump 'n Bump sur Wikipédia](https://fr.wikipedia.org/wiki/Jump_%27n_Bump)**

Portage Web modernisé et remasterisé du jeu multijoueur local culte **Jump 'n Bump** ! Jusqu'à **4 joueurs** (humains ou bots IA) incarnent des lapins (**Dott**, **Jiffy**, **Fizz** et **Mijji**) et s'affrontent sur un même écran en se sautant sur la tête dans **256 niveaux** jouables au clavier, à la souris, à la manette ou au tactile.

Créé en **1998** pour MS-DOS par **Brainchild Design**, libéré sous licence **GNU GPL** en 1999, puis porté vers SDL, SDL2 et en JavaScript/TypeScript par Jamie Sinclair, ce fork (`julienverkest06/jumpnbump.js`) modernise intégralement le projet avec un **moteur de rendu WebGL2 natif**, un **pack graphique 4× « Nature & Liquid Glass HD »**, un **éditeur de niveaux `.dat` intégré**, une interface **FR/EN + PWA** et un socle **Bun + Oxlint + Oxfmt + TypeScript strict**.

---

## Remaster WebGL2 & effet Liquid Glass HD

Le jeu embarque un moteur de rendu **WebGL2 natif** (avec fallback automatique Canvas 2D) et le pack graphique haute définition **4× « Nature & Liquid Glass HD »** (`1600 × 1024`) pour le niveau original :

|                          Version originale (1998 — 400×256)                          |                                  Remaster WebGL2 & Liquid Glass HD (4×)                                  |
| :----------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------: |
| ![Version originale 1998](./public/screenshot-large.jpg 'Version originale 400×256') | ![Remaster Liquid Glass HD](./docs/images/screenshot-liquid-glass.png 'Remaster WebGL2 Liquid Glass HD') |

<details>
<summary>Voir également l'écran-titre remasterisé en Liquid Glass HD</summary>

![Écran-titre Jump 'n Bump JS en Liquid Glass HD](./docs/images/screenshot-menu-liquid-glass.png 'Écran-titre HD Liquid Glass')

</details>

### Ce que contient le pipeline graphique

- **Pack 4× « Nature & Liquid Glass HD »** (`public/hd-packs/glass-remaster/`) : décor HD (`level-bg.png`), masque de premier plan translucide Liquid Glass (`level-mask.png`), 72 poses de lapins HD (`rabbits-hd.png`), objets et particules Liquid Glass (`objects-hd.png`), chiffres de score HUD SDF Liquid Glass (`numbers-hd.png`), écran-titre HD et police Liquid Glass synchronisée au fondu (`menu-bg.png`, `menu-mask.png`, `font-hd.png`).
- **3 profils visuels commutables à la volée (`Maj + G`)** : **Modern HD**, **Retro Pixel** (rendu fidèle 256 couleurs par LUT palette GPU) et **CRT** (scanlines & courbure).
- **Effets temps réel configurables** : shader d'eau animée, ombres portées & bloom, tremblement d'impact (_screen shake_).
- **Compatibilité totale** : atlas `.gob` dynamique pour les 256 niveaux communautaires et repli automatique vers Canvas 2D si WebGL2 n'est pas disponible.

---

## Principales fonctionnalités

- **Multijoueur local jusqu'à 4 joueurs** : clavier (AZERTY/QWERTY), souris, manettes (Web Gamepad API), contrôles tactiles mobiles et bots IA activables individuellement.
- **Interface Web moderne (FR / EN & PWA)** : panneau dédié aux réglages graphiques WebGL2 et audio (volumes musique `.mod` et bruitages `.smp` indépendants, mode muet), sauvegarde automatique dans `localStorage` et application installable hors-ligne (`manifest.webmanifest` + service worker).
- **256 niveaux communautaires + éditeur `.dat` intégré** : galerie paginée sur `/levels`, chargement de fichiers `.dat` locaux et éditeur/inspecteur visuel de grille de collision `16 × 22` (Solide, Eau, Glace, Ressort) sur `/editor` avec export `.dat`.
- **Simulateur headless & bots** : moteur découplé permettant l'exécution de parties déterministes sans navigateur (`bun run bench:bots`) et couche de transport réseau prête pour le jeu en ligne.
- **Socle technique moderne & vérifié** : Bun, Vite 6, Preact 10 + `preact-iso` (31 pages SSG pré-rendues), Tailwind CSS v4, TypeScript 5.9 strict, Oxlint, Oxfmt et 30 tests unitaires (`bun test`).

---

## Contrôles rapides

Les touches de déplacement sont **indépendantes de la disposition clavier** (elles utilisent `KeyboardEvent.code`, positions physiques des touches). Voici la correspondance sur clavier **AZERTY (FR)** et **QWERTY** :

| Lapin          | Clavier AZERTY (FR)            | Clavier QWERTY                 |
| -------------- | ------------------------------ | ------------------------------ |
| **Dott** (J1)  | `←`, `↑`, `→`                  | `←`, `↑`, `→`                  |
| **Jiffy** (J2) | `Q`, `Z`, `D`                  | `A`, `W`, `D`                  |
| **Fizz** (J3)  | `J`, `I`, `L`                  | `J`, `I`, `L`                  |
| **Mijji** (J4) | `4`, `8`, `6` (pavé numérique) | `4`, `8`, `6` (pavé numérique) |

- **Manettes** : support natif via la _Web Gamepad API_ (profils pré-configurés _8BitDo Micro_, _Joy-Con_, et assistant de configuration **Configure** pour toute autre manette).
- **Souris & tactile** : souris assignable à un joueur dans le menu des contrôles, et pavé tactile activable pour le joueur 1 sur mobile/tablette.
- **Raccourcis clavier en jeu** :
    - `1`, `2`, `3`, `4` : active/désactive l'IA (bot) pour chaque lapin.
    - `Maj + G` (`G`) : bascule le profil graphique WebGL2 (**Modern HD** → **Retro Pixel** → **CRT**).
    - `Maj + F` (`F`) : bascule le mode plein écran.
    - `?` : affiche/masque l'aide rapide et les réglages.
    - `Échap` (`ESC`) : termine la manche en cours ou quitte vers l'interface Web.

---

## Niveaux personnalisés & codes secrets

- **256 niveaux communautaires** sont inclus dans `public/levels/` (accessibles via **Changer de niveau**, **Niveau aléatoire** ou la page `/levels`).
- **Éditeur `.dat`** : ouvrez `/editor` pour inspecter et modifier la grille `16 × 22` d'un niveau puis exporter votre propre fichier `.dat`.
- **Import local** : chargez n'importe quel fichier `.dat` depuis votre ordinateur via le bouton dédié.
- **Codes secrets** : tapez `pogostick`, `bunniesinspace`, `jetpack`, `lordoftheflies` ou `bloodisthickerthanwater` en pleine partie pour activer les modes cachés !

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
bun run lint          # Analyse statique (Oxlint, --deny-warnings)
bun run format:check  # Vérification du formatage (Oxfmt)
bun run typecheck     # Vérification TypeScript strict (tsc --noEmit)
bun test              # Suite de tests unitaires (30 tests Bun)
bun run check         # Lint + formatage + typecheck + tests
bun run verify:levels # Vérification d'intégrité des 256 niveaux .dat
bun run bench:bots    # Benchmark headless des bots IA
bun run build         # Build de production + pré-rendu SSG (31 pages)
bun run preview       # Prévisualisation du build local
```

---

## Documentation en français

Toute la documentation du projet est disponible dans [`docs/`](./docs/) :

- 🏗️ **[Architecture technique (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)** — Cartographie complète du moteur, de la couche SDL/WebGL2, de l'UI Preact/SSG et des formats binaires `.dat`/`.gob`/`.pcx`.
- 🐰 **[Guide du joueur (`docs/GUIDE-JOUEUR.md`)](./docs/GUIDE-JOUEUR.md)** — Histoire du jeu, règles, contrôles AZERTY/manettes, codes secrets et niveaux.
- 📋 **[Plan de modernisation (`docs/PLAN-MODERNISATION.md`)](./docs/PLAN-MODERNISATION.md)** — Audit initial, bugs corrigés et détail des 7 phases réalisées.
- 🤝 **[Guide de contribution (`docs/CONTRIBUER.md`)](./docs/CONTRIBUER.md)** — Workflow de développement, conventions et utilisation des agents IA.

---

## Compatibilité IA & Skills

Ce dépôt est conçu pour être **natif IA** (_AI-ready_) avec Claude Code, Antigravity, Codex, OpenCode ou Cursor :

- [`AGENTS.md`](./AGENTS.md) — Instructions universelles du dépôt pour les agents IA.
- [`CLAUDE.md`](./CLAUDE.md) — Point d'entrée dédié à Claude Code.
- [`.agents/skills/`](./.agents/skills/) (également exposé via `.claude/skills/`) :
    - `jumpnbump-modernize` — Pilotage incrémental du plan de modernisation.
    - `jumpnbump-engine` — Moteur de jeu, physique 16.16, rendu palettisé et audio MOD/SMP.
    - `jumpnbump-webgl` — Pipeline GPU WebGL2 natif, LUT palette 256 couleurs, shaders modernes (HD/CRT, eau animée, ombres/bloom) et pack HD Liquid Glass.
    - `jumpnbump-levels` — Format binaire `.dat`, validation et gestion du catalogue des 256 niveaux.
    - `jumpnbump-controls-ui` — Interface Preact + Tailwind v4, manettes Gamepad API, i18n FR/EN et règles SSG.
    - `jumpnbump-qa-verify` — Checklist et commandes de vérification qualité avant commit/PR.

---

## Licence & crédits

_Jump 'n Bump_ est distribué sous licence **GNU General Public License v2.0 ou ultérieure (`GPL-2.0-or-later`)**. Voir [`LICENSE`](./LICENSE) et [`AUTHORS`](./AUTHORS) pour l'ensemble des crédits (Brainchild Design pour le jeu original de 1998, les mainteneurs SDL/SDL2, Jamie Sinclair pour le portage JavaScript/TypeScript initial, et `julienverkest06` pour la modernisation WebGL2 & Liquid Glass HD).
