# CLAUDE.md

Ce dépôt utilise [`AGENTS.md`](./AGENTS.md) comme source de vérité unique pour les instructions destinées aux agents IA.

Veuillez lire **`AGENTS.md`** en priorité avant toute modification, puis charger les skills pertinentes dans `.claude/skills/` (lien vers `.agents/skills/`) selon la tâche :

- `jumpnbump-modernize` — Plan de modernisation (`docs/PLAN-MODERNISATION.md`)
- `jumpnbump-engine` — Moteur de jeu, physique, rendu 256 couleurs et audio
- `jumpnbump-webgl` — Moteur de rendu WebGL2, LUT palette GPU, shaders modernes (HD/CRT) et fallback Canvas 2D
- `jumpnbump-levels` — Archives `.dat` et catalogue des 256 niveaux
- `jumpnbump-controls-ui` — Interface Preact/Tailwind, manettes et SSG
- `jumpnbump-qa-verify` — Vérification qualité complète avant commit/PR

Langue de documentation du projet : **français**.
