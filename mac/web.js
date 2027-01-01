// Reprend l'interface du dossier web/ du dépôt avant de lancer ou de fabriquer l'app.
const fs = require('fs'), path = require('path'), from = path.join(__dirname, '../web');
if (fs.existsSync(path.join(from, 'index.html'))) fs.cpSync(from, path.join(__dirname, 'web'), { recursive: true });
