# Guide du joueur — Jump 'n Bump

Bienvenue dans **Jump 'n Bump**, un grand classique du jeu de plates-formes multijoueur local, jouable directement dans votre navigateur !

---

## 1. Histoire du jeu

_Jump 'n Bump_ a été créé en **1998** en Suède par le studio indépendant **Brainchild Design** (Mattias Brynervall, Andreas Brynervall, Martin Magnusson et Anders JG Nilsson) pour MS-DOS.

Distribué gratuitement à l'origine comme _emailware_, le jeu a rapidement conquis les joueurs grâce à son principe immédiatement amusant et son humour décalé. En **1999**, Brainchild Design a publié le code source sous licence libre **GPL**, permettant à la communauté de le porter sur Linux, Windows, macOS (via SDL puis SDL2) et aujourd'hui directement sur le Web en JavaScript/TypeScript.

- Site officiel de la version Web : <https://jumpnbump.net/>
- Article Wikipédia en français : <https://fr.wikipedia.org/wiki/Jump_%27n_Bump>

---

## 2. Principe et règles du jeu

Jusqu'à **4 joueurs** s'affrontent sur un même écran en incarnant quatre lapins :

| Joueur   | Lapin     | Couleur              |
| -------- | --------- | -------------------- |
| Joueur 1 | **Dott**  | Blanc                |
| Joueur 2 | **Jiffy** | Marron clair / Beige |
| Joueur 3 | **Fizz**  | Gris                 |
| Joueur 4 | **Mijji** | Marron foncé / Brun  |

### Comment jouer ?

1. **Sélection des participants** : Sur l'écran d'accueil en jeu (la cabane en bois), déplacez chaque lapin souhaitant participer sur le **tronc d'arbre** à droite pour lancer la manche.
2. **Objectif** : **Sautez sur la tête des autres lapins** pour les faire exploser et marquer un point !
3. **Terrain** : Les niveaux combinent différents types de tuiles :
    - **Solide** : plates-formes et murs classiques.
    - **Eau** : ralentit les mouvements et permet de nager vers le haut.
    - **Glace** : surface glissante avec forte inertie.
    - **Ressorts** : propulsent votre lapin très haut dans les airs.
4. **Fin de manche** : Appuyez sur `Échap` (`ESC`) pour afficher le tableau détaillé des scores (qui a écrasé qui), puis à nouveau sur `Échap` pour revenir au menu.

---

## 3. Contrôles

### Clavier (compatible AZERTY / QWERTY)

Les touches sont mappées sur leur **position physique** (scancodes `KeyboardEvent.code`), indépendamment de la disposition de votre clavier. Voici la correspondance sur un clavier **AZERTY français** et sur un clavier **QWERTY** :

| Lapin          | Action                 | Clavier AZERTY (FR)         | Clavier QWERTY              |
| -------------- | ---------------------- | --------------------------- | --------------------------- |
| **Dott** (J1)  | Gauche / Saut / Droite | `←` / `↑` / `→`             | `←` / `↑` / `→`             |
| **Jiffy** (J2) | Gauche / Saut / Droite | `Q` / `Z` / `D`             | `A` / `W` / `D`             |
| **Fizz** (J3)  | Gauche / Saut / Droite | `J` / `I` / `L`             | `J` / `I` / `L`             |
| **Mijji** (J4) | Gauche / Saut / Droite | `4` / `8` / `6` (pavé num.) | `4` / `8` / `6` (pavé num.) |

> **Astuce** : La souris peut également être assignée à un joueur depuis l'écran de configuration (`Clic gauche` = Gauche, `Clic molette` = Saut, `Clic droit` = Droite).

### Manettes (Web Gamepad API)

Le jeu détecte automatiquement vos manettes branchées (USB ou Bluetooth) :

1. Branchez votre manette et appuyez sur un bouton pour que le navigateur la détecte.
2. Sélectionnez-la dans le menu déroulant du lapin souhaité sur l'écran de démarrage.
3. Des profils pré-configurés existent pour certains modèles (ex. _8BitDo Micro_, _Nintendo Joy-Con_). Pour toute autre manette, cliquez sur **Configure** afin de mapper manuellement les directions (boutons ou stick analogique) et le saut.

### Raccourcis clavier en jeu

| Touche             | Effet                                                                |
| ------------------ | -------------------------------------------------------------------- |
| `1`, `2`, `3`, `4` | Active ou désactive l'**IA (bot)** pour Dott, Jiffy, Fizz ou Mijji   |
| `Maj + F` (`F`)    | Bascule le mode **plein écran**                                      |
| `?`                | Affiche / masque l'aide des raccourcis                               |
| `Échap` (`ESC`)    | Termine la manche en cours (ou quitte le jeu depuis le menu interne) |

---

## 4. Codes secrets (Cheats)

Pendant une partie, tapez directement l'un des mots suivants au clavier pour activer ou désactiver un mode secret :

| Code à taper              | Effet                                                              |
| ------------------------- | ------------------------------------------------------------------ |
| `pogostick`               | Tous les lapins rebondissent en continu comme sur un bâton sauteur |
| `bunniesinspace`          | Gravité réduite (ambiance lunaire)                                 |
| `jetpack`                 | Maintenir le saut permet de voler librement dans les airs          |
| `lordoftheflies`          | Les mouches du décor sont attirées par les lapins                  |
| `bloodisthickerthanwater` | L'eau du niveau se transforme en sang                              |

---

## 5. Niveaux personnalisés

- **256 niveaux communautaires** sont inclus directement dans l'application (accessibles via le bouton **Change level**, le bouton **Random** ou l'onglet **Levels**).
- Vous pouvez aussi charger n'importe quel fichier `.dat` depuis votre ordinateur grâce au bouton **Load Custom Level**.
- Les options de la page d'accueil permettent de désactiver les mouches (`No Flies`), le sang/gore (`No Gore`), les effets sonores (`Music, No Sound`) ou tout l'audio (`No Sound`).
