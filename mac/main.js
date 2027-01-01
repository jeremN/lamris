// App autonome : la même interface que la page, avec MIDI, micro et enregistrement direct des WAV.
const { app, BrowserWindow, protocol, session, ipcMain, dialog, systemPreferences, shell, nativeImage } = require('electron');
const fs = require('fs/promises'), fss = require('fs'), path = require('path');
const WEB = path.join(__dirname, 'web'), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
protocol.registerSchemesAsPrivileged([{ scheme: 'sampler', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
let win;
app.whenReady().then(async () => {
  protocol.handle('sampler', async q => { const f = path.normalize(path.join(WEB, decodeURIComponent(new URL(q.url).pathname).replace(/^\/$/, '/index.html'))); if (!f.startsWith(WEB + path.sep)) return new Response('', { status: 403 }); try { return new Response(await fs.readFile(f), { headers: { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' } }); } catch { return new Response('', { status: 404 }); } });
  const ok = p => ['media', 'midi', 'midiSysex', 'clipboard-sanitized-write'].includes(p), ours = u => (u || '').startsWith('sampler://');
  session.defaultSession.setPermissionRequestHandler(async (wc, p, cb, d) => { if (!ours(d.requestingUrl || wc.getURL()) || !ok(p)) return cb(false); if (p === 'media' && process.platform === 'darwin') return cb(await systemPreferences.askForMediaAccess('microphone')); cb(true); });
  session.defaultSession.setPermissionCheckHandler((wc, p, origin) => ours(origin) && ok(p));
  win = new BrowserWindow({ width: 1360, height: 920, minWidth: 420, minHeight: 560, backgroundColor: '#191215', title: 'Sampler', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (!ours(u)) e.preventDefault(); });
  win.loadURL('sampler://app/');
});
app.on('window-all-closed', () => app.quit());
ipcMain.handle('save', async (e, files) => {
  if (e.sender !== win?.webContents || !Array.isArray(files) || !files.length) return null;
  const clean = files.map(([n, d]) => [path.basename(String(n)), Buffer.from(d)]);
  if (clean.length === 1) { const r = await dialog.showSaveDialog(win, { defaultPath: clean[0][0], filters: [/\.mid$/i.test(clean[0][0]) ? { name: 'Fichier MIDI', extensions: ['mid'] } : { name: 'Audio WAV', extensions: ['wav'] }] }); if (r.canceled) return ''; await fs.writeFile(r.filePath, clean[0][1]); return path.basename(r.filePath); }
  const r = await dialog.showOpenDialog(win, { title: 'Où enregistrer les fichiers ?', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return '';
  for (const [n, d] of clean) { const x = path.parse(n); let f = path.join(r.filePaths[0], n), k = 2; for (;;) { try { await fs.writeFile(f, d, { flag: 'wx' }); break; } catch (er) { if (er.code !== 'EEXIST') throw er; f = path.join(r.filePaths[0], `${x.name} ${k++}${x.ext}`); } } }
  return clean.length + ' fichiers';
});
// Glisser un son vers un autre logiciel. Les fichiers restent dans Musique/Sampler : un projet Ableton ou Logic peut continuer à les lire.
ipcMain.on('drag', (e, files) => {
  if (e.sender !== win?.webContents || !Array.isArray(files) || !files.length) return;
  try {
    const dir = path.join(app.getPath('music'), 'Sampler'); fss.mkdirSync(dir, { recursive: true });
    const out = files.slice(0, 50).map(([n, d]) => { const b = Buffer.from(d), x = path.parse(path.basename(String(n))); for (let k = 1; ; k++) { const f = path.join(dir, `${x.name}${k > 1 ? ' ' + k : ''}.wav`); if (!fss.existsSync(f)) { fss.writeFileSync(f, b, { flag: 'wx' }); return f; } if (fss.statSync(f).size === b.length && fss.readFileSync(f).equals(b)) return f; } });
    e.sender.startDrag({ file: out[0], files: out, icon: nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 48 }) });
  } catch (er) { console.error('glisser', er); }
});
