# Lamris

**Lamris** est un synthétiseur et un sampler pour fabriquer des sons, surtout pour le jeu vidéo. Il se joue dans un navigateur, sur ordinateur ou sur téléphone, et existe aussi en app Mac. Dans l'interface, l'app s'appelle pour l'instant « Sampler ».

![L'onglet Synthé : sources, table d'ondes et filtres](docs/synthe.png)

- [Le nom](#le-nom)
- [Ce que fait l'app](#ce-que-fait-lapp)
- [Démarrer](#démarrer)
- [Prise en main](#prise-en-main)
- [Comment c'est construit](#comment-cest-construit)
- [Développer](#développer)
- [Limites connues](#limites-connues)
- [Licence](#licence)

## Le nom

**Lamris** se lit en sindarin, une des langues elfiques de Tolkien, comme **« la faille de l'écho »** ou « l'écho fendu ».

| Élément | Sens | Où le trouver chez Tolkien |
|---|---|---|
| *lam* | « écho », de la racine √LAM, « son » | *Lammoth*, « le Grand Écho » |
| *ris*, forme courte de *riss* | « faille, fendu », de la racine √RIS, « couper, fendre » | *Imladris* (Fondcombe), « la profonde vallée de la faille » |

Le nom va bien à un sampler, qui prend un son et le coupe en tranches.

Ce mot est une reconstruction : ses deux éléments sont attestés, mais nous n'avons pas trouvé « Lamris » dans les lexiques consultés. Le sindarin a aussi un autre *lam*, « langue, langage », si bien qu'on pourrait également y lire « la langue fendue ».

Sources : [*lam* sur Parf Edhellen](https://elfdict.com/w/lam), [√LAM sur Eldamo](https://www.eldamo.org/content/words/word-2788343861.html), [√RIS sur Parf Edhellen](https://www.elfdict.com/w/ris/p), [*Imladris* sur Eldamo](https://eldamo.org/content/words/word-764812911.html).

## Ce que fait l'app

**Sources.** Un son empile jusqu'à huit sources, de sept types : table d'ondes, analogique, bruit, sampler, granulaire, corde et percussion. Une table d'ondes peut aussi être tirée d'un échantillon.

**Échantillons.** On importe un fichier audio ou on enregistre au micro. L'app découpe le son en tranches à chaque attaque et les répartit sur les touches.

**Filtres et effets.** Deux filtres, en parallèle ou en série, puis trois lignes de quatre effets : distorsion, filtre, peigne, délai, réverbe, broyeur, chorus, transitoires et compresseur.

**Modulations.** Quatre enveloppes, quatre LFO, deux courbes dessinées et huit macros, ainsi que la vélocité, la note et le hasard, peuvent agir sur les réglages.

**Scènes.** Un son garde jusqu'à huit scènes, c'est-à-dire huit états de tous ses boutons. On passe de l'une à l'autre en jouant, d'un coup ou en fondu.

**Timeline.** On place les sources dans le temps, avec fondus, volume, glissé de hauteur et hasard. C'est le moyen de monter un effet complet, comme un tir ou une porte.

![L'onglet Timeline : les clips d'un effet sonore](docs/timeline.png)

**Composer.** On décrit une idée, et Claude propose un morceau de quelques mesures : mélodie, accords, basse, rythme. On l'écoute avec les sons de l'app, on le retouche note par note ou on demande un changement, puis on l'exporte en WAV, en boucle, en pistes séparées ou en MIDI. Dans la page Claude, la demande part directement. Ailleurs, l'app prépare le texte à coller dans une conversation avec Claude, et relit la réponse.

**Export.** WAV stéréo 24 bits, seul ou en cinq variantes pour éviter la répétition dans un jeu. L'app sait aussi récupérer ce qui vient d'être joué (les 12 dernières secondes au plus) et fabriquer une boucle sans raccord audible.

**Glisser-déposer.** Dans l'app Mac, une poignée « Glisser le WAV » envoie le son vers Ableton, Logic, un moteur de jeu ou le Finder. Les fichiers restent dans `Musique/Sampler`, pour que les projets les retrouvent.

**Qualité.** Les filtres et les distorsions peuvent calculer deux ou quatre fois plus finement, ce qui adoucit les aigus des sons très distordus. Le réglage est séparé pour le jeu (normal au départ) et pour l'export (×4 au départ).

**Sons de départ.** 25 sons, dont 16 pour le jeu vidéo :

| Famille | Sons |
|---|---|
| Impacts | Impact lourd, Explosion, Coup d'épée |
| Arme | Tir laser |
| Interface | Clic d'interface, Validation, Refus, Objet ramassé |
| Personnage | Saut, Pas sur gravier |
| Magie | Téléportation, Bouclier actif |
| Machines | Moteur de vaisseau, Alarme, Porte mécanique |
| Ambiance | Caverne |

## Démarrer

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

### Dans le navigateur

    git clone https://github.com/jeremN/lamris.git
    cd lamris
    npm run web

Ouvre ensuite <http://localhost:8080>. Il faut un navigateur récent : Safari 16.4, Chrome 91 ou Firefox 89 au minimum.

### En app Mac

    cd lamris/mac
    npm install
    npm run app

L'app se trouve dans `mac/dist/Sampler-darwin-*/Sampler.app` : glisse-la dans Applications. Pour l'essayer sans la fabriquer, lance `npm start`.

## Prise en main

1. Choisis un son dans le menu du haut et joue quelques notes.
2. Dans **Synthé**, change les sources et leurs réglages. Touche une valeur pour l'écrire au clavier.
3. Pour moduler, touche un modulateur dans la barre du bas, puis le réglage à faire bouger.
4. Dans **Mes sons**, garde le résultat.

| Touche | Action |
|---|---|
| `Q` `S` `D` `F` `G` `H` `J` `K` `L` (AZERTY) | Notes blanches, à partir de do |
| `Z` `E` `T` `Y` `U` `O` (AZERTY) | Notes noires |
| `Cmd` ou `Ctrl` + `Z` | Annuler |
| `Cmd` ou `Ctrl` + `Maj` + `Z` | Rétablir |
| `1` à `8` | Passer à une scène |
| `Échap` | Abandonner une liaison de modulation |
| `Suppr` | Effacer le clip choisi dans la timeline |

Un clavier MIDI se branche depuis l'onglet **Modulations**, avec pédale, molette et potards assignables aux macros. Le changement de programme choisit la scène. Il faut Chrome ou l'app Mac.

Les sons enregistrés restent sur l'appareil. Pour les passer à un autre, **Mes sons** les range dans un fichier `.json`, échantillons compris. Si la page est hébergée dans Claude, ils se synchronisent tout seuls.

## Comment c'est construit

    engine/   moteur sonore en Rust
    web/      l'app, sans dépendance, prête à servir
    mac/      l'app Mac (Electron), qui reprend web/
    test/     les vérifications
    docs/     les images de ce fichier

L'interface est en JavaScript, sans framework. Le son est calculé en Rust, compilé en WebAssembly, dans le fil audio du navigateur.

| Fichier | Rôle |
|---|---|
| `engine/src/engine.rs` | notes, lignes d'effets, sortie |
| `engine/src/voice.rs` | une note : modulateurs, sources, filtres |
| `engine/src/fx.rs` | filtre et effets |
| `engine/src/over.rs` | calcul plus fin des filtres et distorsions |
| `engine/src/tables.rs` | tables d'ondes et détection des attaques |
| `engine/src/patch.rs` | lecture du son à jouer |
| `engine/src/lib.rs` | pont avec le navigateur |
| `web/engine.js` | fiches des réglages, format des sons, export |
| `web/presets.js` | sons de départ |
| `web/compo.js` | onglet Composer : demande à Claude, lecture, grille, export |
| `web/app.js` | interface |
| `web/dsp.js` | moteur compilé, généré |

`engine/` est une bibliothèque Rust ordinaire : elle peut servir hors du navigateur, par exemple comme base d'un plugin.

Le moteur a d'abord été écrit en JavaScript. Avec 12 notes simultanées, la version Rust prend en moyenne 4 % du temps de calcul disponible, contre 16 % avant (mesure faite sous Linux sur les 25 sons de départ, à refaire chez toi avec `test/vitesse.js`).

## Développer

### Modifier le moteur

Il faut [Rust](https://rustup.rs).

    rustup target add wasm32-unknown-unknown
    npm run engine

Cette commande compile `engine/` et réécrit `web/dsp.js`, à ajouter au commit.

### Ajouter un son de départ

Ajoute-le à la fin de `PRESETS` dans `web/presets.js`, et son volume à la fin de `VOLS`, dans le même ordre.

### Vérifier

    npm install
    npx playwright install chromium
    npm test

| Test | Ce qu'il vérifie |
|---|---|
| `moteur.js` | justesse, niveaux, stabilité aux réglages extrêmes, boucles |
| `comparaison.js` | même son que l'ancien moteur, gardé dans `moteur-js.js` |
| `qualite.js` | finesse du calcul et fondu entre scènes, côté moteur |
| `scenes.js` | scènes et qualité dans l'interface |
| `compo.js` | instruments du compositeur, lecture des réponses, boucle, MIDI |
| `composer.js` | l'onglet Composer, avec une réponse de Claude simulée |
| `interface.js` | tous les onglets, les exports, le format téléphone |
| `micro-midi.js` | micro et clavier MIDI, simulés |
| `mes-sons.js` | synchronisation et fichiers, avec des appareils simulés |
| `bureau.js`, `cadre-isole.js` | installation depuis Claude, page isolée |
| `app-mac.js` | l'app Electron, à lancer à part après `npm install` dans `mac/` |
| `vitesse.js` | temps de calcul, à lancer à part |

Les deux premiers, et `vitesse.js`, ne demandent aucune installation : `node test/moteur.js`.

## Limites connues

- Le MIDI n'a été testé qu'avec un clavier simulé.
- L'app Mac est signée localement, sans certificat Apple : sur un autre Mac que celui qui l'a fabriquée, macOS peut la bloquer.
- Il n'y a pas encore de version plugin (VST ou AU).
- Dans une page Claude, les WAV sont livrés dans un `.zip`.

## Licence

Aucune licence n'est choisie pour l'instant : le code est visible, mais tous les droits sont réservés.
