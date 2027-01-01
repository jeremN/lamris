# Sampler

Un synthétiseur et sampler pour fabriquer des sons, notamment pour le jeu vidéo. Il tourne dans un navigateur, sur téléphone, et en app Mac autonome.

- Sept types de sources : tables d'ondes, analogique, bruit, échantillon, granulaire, corde, modal.
- Modulations, macros, effets sur trois lignes, timeline de clips et variations à chaque note.
- Enregistrement au micro, découpe en tranches, clavier MIDI, export en WAV.
- 25 sons de départ, dont 16 pour le jeu vidéo : impacts, interfaces, personnages, magie, machines, ambiances.

## Dossiers

- `engine/` : le moteur sonore, en Rust. C'est une bibliothèque ordinaire, réutilisable hors du navigateur ; `src/lib.rs` ajoute le pont WebAssembly.
- `web/` : toute l'app, prête à servir. `dsp.js` est le moteur compilé, `engine.js` décrit les réglages et parle au moteur, `presets.js` contient les sons de départ, `app.js` l'interface.
- `mac/` : l'app Mac (Electron), qui reprend `web/`. Voir `mac/LISEZMOI.md`.
- `test/` : les vérifications.

## Lancer

    npm run web        # puis ouvrir http://localhost:8080

    cd mac             # app Mac, Node.js 22 ou plus récent
    npm install
    npm run app

## Modifier le moteur

    rustup target add wasm32-unknown-unknown
    npm run engine     # compile engine/ et réécrit web/dsp.js

`test/moteur-js.js` est l'ancien moteur en JavaScript : `test/comparaison.js` vérifie que les deux donnent le même son, et `test/vitesse.js` mesure leur temps de calcul.

## Vérifier

    npm install
    npx playwright install chromium
    npm test

Le moteur seul se vérifie sans rien installer : `node test/moteur.js`.
