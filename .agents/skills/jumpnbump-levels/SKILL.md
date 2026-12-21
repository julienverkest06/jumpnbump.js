---
name: jumpnbump-levels
description: Inspecter, valider, corriger ou ajouter des niveaux Jump 'n Bump (.dat) et maintenir le catalogue src/web/levels.json ainsi que les aperçus dans public/levels/. Utiliser cette skill pour toute tâche liée aux niveaux, au format binaire .dat/.pcx/.gob ou au catalogue de niveaux.
---

# Skill : Gestion des niveaux (`.dat`) et catalogue

Ce projet embarque le niveau original (`public/jumpbump.dat`) et **256 niveaux communautaires** référencés dans `src/web/levels.json` et stockés dans `public/levels/`.

## Structure binaire d'une archive `.dat`

Décodée par `src/data.ts` (`read_dat_index`) :

1. **En-tête (4 octets, uint32 little-endian)** : `num_files_contained`.
2. **Table d'index (`num_files_contained × 20` octets)** :
    - `0..11` (12 octets) : nom ASCII du fichier (les caractères hors `0x20..0xFF` sont supprimés, lookup insensible à la casse en majuscules).
    - `12..15` (4 octets, uint32 LE) : `offset` depuis le début du fichier `.dat`.
    - `16..19` (4 octets, uint32 LE) : `len` (taille en octets).
3. **Fichiers attendus par le moteur (`init_program`, `init_level` & `menu_init`)** :
    - Carte : `LEVELMAP.TXT` (grille `16 × 22` chiffres `0..4`, la 17e ligne solide est ajoutée par `read_level()`).
    - Images PCX 256 couleurs (`400 × 256`) : `MENU.PCX`, `MENUMASK.PCX` (requis par `src/menu.ts:647`), `LEVEL.PCX`, `MASK.PCX`.
    - Planches de sprites `.gob` : `RABBIT.GOB`, `OBJECTS.GOB`, `FONT.GOB`, `NUMBERS.GOB`.
    - Musiques `.mod` : `JUMP.MOD`, `BUMP.MOD`, `SCORES.MOD`.
    - Effets sonores `.smp` : `DEATH.SMP`, `FLY.SMP`, `JUMP.SMP`, `SPRING.SMP`, `SPLASH.SMP`.

## Format du catalogue `src/web/levels.json`

Chaque entrée suit ce schéma :

```json
{
    "imageUrl": "nom-niveau.jpg",
    "name": "Nom lisible du niveau",
    "author": "Auteur ou Unknown",
    "authorUrl": "",
    "description": "",
    "size": "766 KB",
    "downloads": "0",
    "datFile": "nom-niveau.dat"
}
```

- Les niveaux recommandés mis en avant dans la modale de sélection sont listés dans `src/web/constants.ts` (`RECOMMENDED_LEVELS`).
- Les fichiers sont chargés depuis `/levels/<datFile>` et `/levels/<imageUrl>` (correspondant à `public/levels/`).

## Checklist d'ajout ou de validation d'un niveau

1. **Vérifier l'archive `.dat`** :
    - L'index est valide (offsets + longueurs dans les bornes du buffer).
    - Tous les fichiers obligatoires listés ci-dessus sont présents.
    - `LEVELMAP.TXT` contient bien `16 × 22 = 352` valeurs dans `[0..4]`.
    - `LEVEL.PCX`, `MASK.PCX`, `MENU.PCX` et `MENUMASK.PCX` se décodent sans dépassement sur `400 × 256` pixels.
2. **Vérifier les fichiers sur disque** :
    - `public/levels/<datFile>` existe.
    - `public/levels/<imageUrl>` existe (format léger `.jpg` ou `.webp`).
3. **Vérifier le catalogue** :
    - Pas de doublon sur `datFile` dans `src/web/levels.json`.
    - Mettre à jour `numberOfItems` dans `src/web/pages/levels.tsx` (ou le calculer dynamiquement depuis `levelData.length` !).
4. **Attention au poids Git et aux anomalies héritées** :
    - `public/` pèse déjà ~114 Mo. Éviter d'ajouter des images non compressées ou des doublons `.dat`.
    - Anomalies connues du dépôt amont : `public/levels/em5.dat` est tronqué (`SPLASH.SMP` et `SPRING.SMP` dépassent la taille du fichier), et `public/levels/` contient 2 `.jpg` orphelins (`submarines.jpg`, `custom-level.jpg`).
