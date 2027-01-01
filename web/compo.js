'use strict';
// Onglet « Composer » : Claude propose un morceau à partir d'une idée, on le joue avec les sons de l'app, on le retouche, on l'exporte.
// Un morceau : { title, key, bpm, bars, beats, note, tracks: [{ name, sound, vol, mute, notes: [[début, note MIDI, durée, vélocité 1-127]] }] }, temps comptés en noires.
function samplerCompo(A) {
const { S, PS, HUE, h, btn, sel, toast, store, clone, num, str } = A, { put, newSrc, initPatch, clamp, rng } = S;
const MAXT = 6, MAXN = 1200, nz = (x, a, b, d) => num(typeof x === 'string' ? parseFloat(x) : x, a, b, d);

/* ---------- Instruments du compositeur ---------- */
const DRUMS = { 36: 'Grosse caisse', 37: 'Bord', 38: 'Caisse claire', 39: 'Clap', 41: 'Tom grave', 42: 'Charleston', 45: 'Tom médium', 46: 'Charl. ouvert', 48: 'Tom aigu', 49: 'Crash', 51: 'Ride' };
const KIT = ['k', 'r', 's', 'c', 's', 'tl', 'h', 'tl', 'h', 'tm', 'o', 'tm', 'th', 'x', 'th', 'd'], KLEN = { x: 1.6, o: .6, d: .9 }; // notes 36 à 51, comme la norme General MIDI
const KT = KIT.reduce((a, k) => [...a, a[a.length - 1] + (KLEN[k] || .5)], [0]);
function kit(sr) {
  const B = { L: new Float32Array(KT[16] * sr | 0), R: new Float32Array(KT[16] * sr | 0), sr };
  KIT.forEach((k, j) => { const r = rng(40 + j), o = KT[j] * sr | 0, n = Math.min((KT[j + 1] - KT[j]) * sr | 0, B.L.length - o), E = Math.exp, sn = f => Math.sin(6.2832 * f); let ph = 0, lp = 0, a1 = 0, a2 = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, w = r() * 2 - 1, a = w - a1, hp = a - a2; a1 = w; a2 = a; let x = 0, y = 0; // x au centre, y sur les côtés
      if (k === 'k') { ph += (47 + 140 * E(-t * 38)) / sr; x = Math.tanh(sn(ph) * 2) * E(-t * 8) + w * E(-t * 400) * .3; }
      if (k === 's') { ph += (182 + 70 * E(-t * 60)) / sr; lp += .6 * (w - lp); x = sn(ph) * E(-t * 20) * .55 + lp * E(-t * 15) * .75; y = w * E(-t * 18) * .12; }
      if (k === 'c') { lp += .5 * (w - lp); const e = t < .03 ? E(-(t % .011) * 260) : E(-(t - .03) * 20); x = (w - lp) * e * .75; y = w * e * .15; }
      if (k === 'r') x = (sn(810 * t) * .6 + sn(1720 * t) * .4) * E(-t * 75);
      if (k[0] === 't') { const f = { tl: 82, tm: 118, th: 168 }[k]; ph += f * (1 + .7 * E(-t * 24)) / sr; x = sn(ph) * E(-t * 9) * .85 + w * E(-t * 120) * .12; y = (k === 'tl' ? .25 : k === 'th' ? -.25 : 0) * x; }
      if (k === 'h') { x = hp * .36 * E(-t * 60); y = x * .3; }
      if (k === 'o') { x = hp * .24 * E(-t * 9); y = x * .3; }
      if (k === 'x') { const m = sn(3170 * t) * sn(4230 * t); x = (hp * .17 + m * .1) * E(-t * 3.2); y = a * .1 * E(-t * 3); }
      if (k === 'd') { x = (sn(4710 * t) * sn(2390 * t) * .22 + hp * .04) * E(-t * 4.5); y = -x * .25; }
      const g = Math.min(1, (n - i) / (sr * .02)); B.L[o + i] = (x + y) * g * .9; B.R[o + i] = (x - y) * g * .9; } });
  return B;
}
PS.SAMPLES.kit = ['Batterie', kit];
const mk = f => () => { const p = initPatch(), v = (k, r) => put(p, k, r), m = (s, d, a) => p.mod.push({ s, d, a }), fx = (i, j, type, q, o = {}) => { p.lanes[i].fx[j] = { type, on: true, model: 0, sync: false, ...o }; for (const k in q) v(`x${i}${j}.q${k}`, q[k]); }; f(p, v, m, fx); return p; };
const INS = {
  batterie: ['Batterie', 'batterie, notes 36 à 51 au format General MIDI (36 grosse caisse, 38 caisse claire, 39 clap, 42 charleston fermé, 46 charleston ouvert, 45/48 toms, 49 crash, 51 ride)', mk((p, v, m, fx) => { p.src = [newSrc('smp', 'Batterie')]; Object.assign(p.src[0], { sample: 'kit', mode: 'keys', slices: KT.slice(0, 16).map(t => t / KT[16]) }); v('s0.lvl', -3); v('s0.p2', 0); v('e0.a', .001); v('e0.s', 100); v('e0.r', 1.2); v('g.vol', 0); fx(0, 0, 'rev', { 0: 25, 1: .6, 4: 8 }); })],
  basse: ['Basse ronde', 'basse chaude et discrète, notes 28 à 52', mk((p, v, m) => { p.src = [newSrc('va', 'Basse')]; v('s0.p0', 52); v('f0.cut', 420); v('f0.res', 18); v('e0.a', .004); v('e0.d', .7); v('e0.s', 65); v('e0.r', .12); v('e1.d', .22); v('e1.s', 0); m('e1', 'f0.cut', .2); m('vel', 'f0.cut', .1); })],
  acide: ['Basse acide', 'basse synthétique mordante et résonante, notes 28 à 55', mk((p, v, m, fx) => { p.src = [newSrc('va', 'Acide')]; v('s0.p0', 66); v('f0.cut', 330); v('f0.res', 62); v('f0.drv', 8); v('e0.a', .002); v('e0.d', .5); v('e0.s', 60); v('e0.r', .08); v('e1.d', .2); v('e1.s', 0); m('e1', 'f0.cut', .32); m('vel', 'f0.cut', .14); fx(0, 0, 'dist', { 0: 8, 3: -4 }); })],
  touches: ['Touches douces', 'piano électrique doux, accords et mélodies, notes 48 à 84', mk((p, v, m, fx) => { p.src = [newSrc('va', 'Corps'), newSrc('modal', 'Marteau')]; v('s0.p0', 14); v('s1.p0', 22); v('s1.p1', .5); v('s1.p2', 40); v('s1.semi', 12); v('s1.lvl', -20); v('f0.cut', 3200); v('e0.a', .003); v('e0.d', 1.6); v('e0.s', 12); v('e0.r', .3); m('vel', 'f0.cut', .15); fx(0, 0, 'chor', { 1: 30, 4: 30 }); fx(0, 1, 'rev', { 0: 45, 1: 1.6, 4: 16 }); })],
  nappe: ['Nappe chaude', 'nappe large et lente, accords tenus, notes 48 à 79', mk((p, v, m, fx) => { p.src = [newSrc('va', 'Nappe')]; v('s0.p0', 62); v('s0.p2', 5); v('s0.p3', 28); v('f0.cut', 1500); v('e0.a', .35); v('e0.d', 2); v('e0.s', 85); v('e0.r', 1.1); v('l0.rate', .15); p.lfo[0].shape = 5; m('l0', 'f0.cut', .08); fx(0, 0, 'chor', {}); fx(0, 1, 'rev', { 0: 80, 1: 3.5, 4: 30 }); })],
  pince: ['Corde pincée', 'corde pincée type guitare ou harpe, arpèges et mélodies, notes 43 à 84', mk((p, v, m, fx) => { p.src = [newSrc('str', 'Corde')]; v('s0.p0', 2.4); v('s0.p1', 60); v('s0.p2', 28); v('e0.a', .001); v('e0.s', 100); v('e0.r', .35); m('vel', 's0.p1', .2); fx(0, 0, 'rev', { 0: 50, 1: 1.8, 4: 18 }); })],
  lead: ['Voix principale', 'synthé chantant pour la mélodie, notes 55 à 88', mk((p, v, m, fx) => { p.src = [newSrc('va', 'Lead')]; v('s0.p0', 55); v('s0.p2', 2); v('s0.p3', 12); v('f0.cut', 2600); v('f0.res', 15); v('e0.a', .012); v('e0.d', .6); v('e0.s', 75); v('e0.r', .2); v('l0.rate', 5); m('l0', 's0.fine', .025); fx(0, 0, 'dly', { 0: 330, 1: 30, 4: 16 }); fx(0, 1, 'rev', { 0: 50, 1: 1.8, 4: 16 }); })],
  puce: ['Puce 8 bits', 'onde carrée de console rétro, mélodies et arpèges rapides, notes 48 à 96', mk((p, v) => { p.src = [newSrc('va', 'Puce')]; v('s0.p0', 100); v('s0.p1', 25); v('e0.a', .001); v('e0.d', .25); v('e0.s', 55); v('e0.r', .03); v('f0.cut', 11000); })],
  cloche: ['Cloche claire', 'petite cloche ou boîte à musique, notes 60 à 96', mk((p, v, m, fx) => { p.src = [newSrc('modal', 'Cloche')]; v('s0.p0', 15); v('s0.p1', 1.8); v('s0.p2', 50); v('s0.p3', 12); v('e0.a', .001); v('e0.s', 100); v('e0.r', .9); fx(0, 0, 'rev', { 0: 65, 1: 2.6, 4: 24 }); })],
};
const IVOL = { batterie: 3, basse: 10, acide: 1, touches: 1, nappe: 2, pince: 9, lead: 11, puce: -1, cloche: 4 }; // volumes mesurés, voir test/compo.js
for (const k in INS) { const f = INS[k][2]; INS[k][2] = () => { const p = f(); p.name = INS[k][0]; if (IVOL[k] !== undefined) put(p, 'g.vol', IVOL[k]); return p; }; }
const EXTRA = { f2: 'nappe granulaire étrange et vaporeuse, attaque lente', f3: 'basse agressive qui pulse au tempo, notes longues entre 36 et 60', f4: 'nappe de verre aérienne, accords tenus', f6: 'grosse cloche de cuivre, notes isolées' };
const isDrum = t => t.sound === 'batterie';
const sounds = () => [['Instruments', Object.entries(INS).map(([k, x]) => [k, x[0]])], ['Sons de départ', PS.PRESETS.map((p, i) => ['f' + i, p.name])], ['Mes sons', Object.keys(A.mine()).map(n => ['u' + n, n])]].filter(g => g[1].length);
const known = k => Object.hasOwn(INS, k) || (/^f\d+$/.test(k) && !!PS.PRESETS[+k.slice(1)]) || (k[0] === 'u' && Object.hasOwn(A.mine(), k.slice(1)));
function patchOf(t) { const k = known(t.sound) ? t.sound : 'touches'; let p = Object.hasOwn(INS, k) ? INS[k][2]() : k[0] === 'f' ? PS.PRESETS[+k.slice(1)].make() : clone(A.mine()[k.slice(1)]); for (const s of p.src) if (s && s.auto) { const B = A.need(s.sample); if (B) s.slices = S.detect(B.L, B.R, B.sr, .65, 60); delete s.auto; } if (T) p.bpm = T.bpm; return p; }

/* ---------- Le morceau ---------- */
let T = null, cur = 0, pick = -1, grid = .25, past = [], future = [], last = '', title = '';
const len = () => T.bars * T.beats, r3 = x => Math.round(x * 1000) / 1000;
function tidy(q, base) { // vérifie un morceau venu de Claude, d'un fichier ou d'un autre appareil
  if (!q || typeof q !== 'object' || !Array.isArray(q.tracks)) return null;
  const o = { title: str(q.title, 60, base?.title || 'Sans titre').trim() || 'Sans titre', key: str(q.key, 30, ''), bpm: Math.round(nz(q.bpm, 40, 220, base?.bpm || 100)), bars: Math.round(nz(q.bars, 1, 32, base?.bars || 4)), beats: Math.round(nz(q.beats, 2, 7, base?.beats || 4)), note: str(q.note, 600, ''), tracks: [] }, end = o.bars * o.beats;
  for (const t of q.tracks.slice(0, MAXT)) { if (!t || typeof t !== 'object') continue;
    const b = base && Number.isInteger(t.keep) ? base.tracks[t.keep] : null, src = b || t, N = [];
    for (const n of (Array.isArray(src.notes) ? src.notes : []).slice(0, MAXN)) { if (!Array.isArray(n)) continue; const s = Number(n[0]), m = Math.round(Number(n[1])), d = Number(n[2]), v = Number(n[3] ?? 90); if (![s, m, d, v].every(isFinite) || s < 0 || s >= end - .01 || m < 12 || m > 120 || d <= 0) continue; N.push([r3(s), m, r3(clamp(d, .05, end - s)), Math.round(clamp(v, 1, 127))]); }
    const id = str(src.sound, 80, 'touches'); N.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    o.tracks.push({ name: str(src.name, 30, INS[id]?.[0] || 'Piste'), sound: known(id) ? id : 'touches', vol: nz(src.vol, -30, 6, 0), mute: src.mute === true, notes: N }); }
  return o.tracks.length ? o : null;
}
function commit() { const j = JSON.stringify(T); if (j === last) return; if (last) { past.push(last); if (past.length > 60) past.shift(); } future.length = 0; last = j; store.set('piece', T); live(); A.head(); }
function put_(q) { T = q; cur = clamp(cur, 0, T.tracks.length - 1); pick = -1; commit(); if (A.tab === 'compo') A.draw(); }
function jump(a, b) { if (!a.length) return; b.push(last); last = a.pop(); T = JSON.parse(last); cur = clamp(cur, 0, T.tracks.length - 1); pick = -1; store.set('piece', T); live(); A.draw(); }
const undo = () => jump(past, future), redo = () => jump(future, past);
const blank = () => ({ title: 'Mon morceau', key: '', bpm: 100, bars: 4, beats: 4, note: '', tracks: ['batterie', 'basse', 'touches'].map(s => ({ name: INS[s][0], sound: s, vol: 0, mute: false, notes: [] })) });
{ const s = tidy(store.get('piece')); if (s) { T = s; last = JSON.stringify(T); } }

/* ---------- Lecture ---------- */
const beat = () => 60 / T.bpm, db = x => Math.pow(10, x / 20), heard = t => !t.mute;
function events(t, times = 1) { const b = beat(), L = len() * b, E = []; for (let k = 0; k < times; k++) for (const [s, n, d, v] of t.notes) { const a = s * b; E.push([k * L + a, n, v / 127], [k * L + Math.max(a + .01, Math.min(a + d * b, L) - .003), n, 0]); } return E.sort((x, y) => x[0] - y[0] || (x[2] ? 1 : 0) - (y[2] ? 1 : 0)); }
const lim = x => { const a = Math.abs(x); return a < .8 ? x : Math.sign(x) * (.8 + .19 * Math.tanh((a - .8) / .19)); };
let pool = [], bus = null, on = false, loop = true, t0 = 0, rate = 0, opening = null, rec = false, soft = false;
function samplesTo(n, p) { for (const s of p.src) { if (!s || !s.sample || n.sent.has(s.sample)) continue; const B = A.need(s.sample); if (!B) continue; n.sent.add(s.sample); const L = B.L.slice(), R = B.R === B.L ? null : B.R.slice(); n.node.port.postMessage({ t: 'smp', id: s.sample, L, R, sr: B.sr }, R ? [L.buffer, R.buffer] : [L.buffer]); } }
async function nodes() { // un moteur par piste, réutilisés d'une lecture à l'autre
  await A.start(); const { ctx, ana, fallback } = A.audio(); if (!ctx || fallback) return false;
  if (!bus) { bus = ctx.createGain(); bus.gain.value = .25; const w = ctx.createWaveShaper(), c = new Float32Array(8193); for (let i = 0; i < c.length; i++) c[i] = lim((i / 4096 - 1) * 4); w.curve = c; bus.connect(w); w.connect(ana); }
  while (pool.length < T.tracks.length) { const node = new AudioWorkletNode(ctx, 'sampler-engine', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { dsp: S.bytes(), ring: 0, quiet: true } }), g = ctx.createGain(); node.connect(g); g.connect(bus); pool.push({ node, g, sent: new Set(), key: '', seq: '' }); await new Promise(r => { node.port.onmessage = r; setTimeout(r, 1500); }); }
  return true;
}
function dress(i) { const n = pool[i], t = T.tracks[i]; if (!n) return; if (!t) { n.g.gain.value = 0; return; } const p = patchOf(t), j = JSON.stringify(p); if (n.key !== j) { n.key = j; n.node.port.postMessage({ t: 'panic' }); samplesTo(n, p); n.node.port.postMessage({ t: 'patch', p }); } else samplesTo(n, p); n.g.gain.setTargetAtTime(heard(t) ? db(t.vol) : 0, A.audio().ctx.currentTime, .012); }
function live() { // applique les retouches sans couper la lecture
  if (!on || soft) { if (soft && on) stop(); return; } const { ctx } = A.audio(); if (pool.length < T.tracks.length) { nodes().then(() => on && live()); return; }
  const L = len() * beat(), now = ctx.currentTime; if (rate && rate !== T.bpm) t0 = now - (now - t0) * rate / T.bpm; rate = T.bpm;
  pool.forEach((n, i) => { const t = T.tracks[i]; dress(i); const ev = t ? events(t) : [], j = JSON.stringify([ev, L, t0, loop]); if (n.seq !== j) { n.seq = j; n.node.port.postMessage({ t: 'seq', ev, len: L, t0, loop }); } });
}
async function play() {
  if (!T || opening) return; stop(); A.stopBuf();
  opening = (async () => { if (!await nodes()) { soft = true; const M = await mix({ wrap: loop }); if (M) { A.playBuf(M, loop); on = true; t0 = A.audio().ctx?.currentTime || 0; rate = T.bpm; } } else { soft = false; on = true; rate = T.bpm; T.tracks.forEach((_, i) => dress(i)); t0 = A.audio().ctx.currentTime + .1; live(); } })().catch(() => toast('La lecture n’a pas pu démarrer.')); await opening; opening = null; bar(); tick();
}
function stop() { if (on && soft) A.stopBuf(); on = false; rec = false; for (const n of pool) { n.seq = ''; n.node.port.postMessage({ t: 'seq', ev: [] }); n.node.port.postMessage({ t: 'panic' }); } bar(); }
const where = () => { const { ctx } = A.audio(); if (!on || !ctx) return -1; const p = (ctx.currentTime - t0) / beat(); return p < 0 ? 0 : loop ? p % len() : p; };
function tick() { const e = document.getElementById('cph'); if (!on) { if (e) e.style.display = 'none'; return; } const p = where(); if (!loop && p > len() + 1) { stop(); return; } if (e && !document.hidden) { e.style.display = 'block'; e.style.left = Math.min(100, p / len() * 100) + '%'; } requestAnimationFrame(tick); }
const downs = new Map(); // touches du clavier tenues, jouées avec le son de la piste choisie
function key(n, v) { // vrai si la note a été prise en charge ici
  if (!v) { const d = downs.get(n); if (!d) return false; downs.delete(n); d.up = true; pool[d.i]?.node.port.postMessage({ t: 'off', n }); if (d.at !== null && T?.tracks[d.i]) { let e = where(); if (e >= 0) { if (e < d.at) e += len(); const q = x => Math.round(x / grid) * grid, s = q(d.at) % len(); T.tracks[d.i].notes.push([r3(s), n, r3(Math.min(Math.max(grid, q(e - d.at)), len() - s)), Math.round(clamp(v || d.v * 127, 1, 127))]); commit(); if (A.tab === 'compo') A.draw(); } } return true; }
  if (!T || !T.tracks[cur] || A.audio().fallback) return false; const d = { i: cur, v, at: rec && on ? where() : null, up: false }; downs.set(n, d);
  nodes().then(ok => { if (!ok || d.up) return; dress(d.i); if (!heard(T.tracks[d.i])) pool[d.i].g.gain.value = db(T.tracks[d.i].vol); pool[d.i].node.port.postMessage({ t: 'on', n, v }); }); return true;
}
const hear = (n, v) => { if (!on) { key(n, v / 127); setTimeout(() => key(n, 0), 220); } };

/* ---------- Rendu et export ---------- */
async function mix({ wrap = false, only = -1, q: fine = 1 } = {}) { // wrap : la traîne de fin revient au début, pour une boucle sans raccord
  const sr = 48000, L = len() * beat(), tail = wrap ? 0 : 5, n0 = Math.round(L * sr), N = wrap ? 2 * n0 : n0 + tail * sr, O = [new Float32Array(N), new Float32Array(N)], W = [new Float32Array(4096), new Float32Array(4096)], Q = T.tracks.map((t, i) => [t, i]).filter(([t, i]) => only < 0 ? heard(t) : i === only); let last = performance.now();
  for (const [k, [t]] of Q.entries()) { const E = new S.Engine(sr, 0), p = patchOf(t), q = new S.Seq(E), g = db(t.vol); for (const s of p.src) if (s && s.sample) { const B = A.need(s.sample); if (B) E.setSample(s.sample, B.L, B.R, B.sr); } E.setPatch(p); E.tables(); E.setQuality(fine); q.set({ ev: events(t, wrap ? 2 : 1), len: L * 2 + 99, t0: 0, loop: false }, 0);
    for (let i = 0; i < N; i += 64) { const c = Math.min(64, N - i); q.run(i / sr, c / sr); E.render(W[0], W[1], c); for (let x = 0; x < c; x++) { O[0][i + x] += W[0][x] * g; O[1][i + x] += W[1][x] * g; } if (i % 16384 === 0 && performance.now() - last > 40) { toast('Rendu… ' + Math.round((k + i / N) / Q.length * 100) + ' %'); await new Promise(f => setTimeout(f)); last = performance.now(); } } }
  for (const X of O) for (let i = 0; i < N; i++) X[i] = lim(X[i]); const a = wrap ? { L: O[0].slice(n0), R: O[1].slice(n0), sr } : S.trim({ L: O[0], R: O[1], sr }); return a;
}
function midi() { // fichier MIDI standard, une piste par instrument, batterie sur le canal 10
  const PPQ = 480, by = s => [...new TextEncoder().encode(s)], v = n => { const o = [n & 127]; while (n >>= 7) o.unshift(n & 127 | 128); return o; }, u32 = n => [n >>> 24, n >> 16 & 255, n >> 8 & 255, n & 255], chunk = (id, d) => [...by(id), ...u32(d.length), ...d], text = (k, s) => { const b = by(s); return [0, 255, k, ...v(b.length), ...b]; }, us = Math.round(6e7 / T.bpm), fin = [0, 255, 47, 0];
  const o = [...chunk('MThd', [0, 1, 0, T.tracks.length + 1, PPQ >> 8, PPQ & 255]), ...chunk('MTrk', [...text(3, T.title), 0, 255, 81, 3, us >> 16 & 255, us >> 8 & 255, us & 255, 0, 255, 88, 4, T.beats, 2, 24, 8, ...fin])];
  T.tracks.forEach((t, i) => { const c = isDrum(t) ? 9 : i, E = []; for (const [s, n, d, w] of t.notes) { const a = Math.round(s * PPQ); E.push([a, 1, n, w], [Math.max(a + 1, Math.round((s + d) * PPQ)), 0, n, 0]); } E.sort((a, b) => a[0] - b[0] || a[1] - b[1]); let p = 0; const d = text(3, t.name); for (const [a, k, n, w] of E) { d.push(...v(a - p), (k ? 144 : 128) | c, n, w); p = a; } for (const x of chunk('MTrk', [...d, ...fin])) o.push(x); });
  return new Uint8Array(o).buffer;
}
async function blob(f, b) { const d = window.samplerNative ? undefined : await A.dls(); if (d === null) return toast('L’export n’est pas disponible dans cette vue.'); if (d) { try { await d.save({ filename: f, data: b }); } catch (e) { return toast(e?.code === 'declined' ? 'Export annulé.' : 'L’export n’est pas possible ici.'); } } else { const a = h('a', { href: URL.createObjectURL(b), download: f }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } toast('Fichier créé : ' + f); }
const qx = () => [1, 2, 4].includes(store.get('qx')) ? store.get('qx') : 4; // même finesse d’export que dans le panneau Qualité
async function out(k) { const n = A.slug(T.title); if (k === 'mid') return A.save(n, [[n + '.mid', midi()]]); if (k === 'json') return blob(n + '.json', new Blob([JSON.stringify({ format: 'sampler-morceau', v: 1, piece: T })], { type: 'application/json' }));
  if (k === 'sep') { const F = []; for (const [i, t] of T.tracks.entries()) if (t.notes.length) F.push([`${n}-${i + 1}-${A.slug(t.name)}.wav`, S.wav(await mix({ only: i, wrap: true, q: qx() }))]); return F.length ? A.save(n + '-pistes', F) : toast('Aucune piste n’a de note.'); }
  return A.save(k === 'loop' ? n + '-boucle' : n, [[(k === 'loop' ? n + '-boucle' : n) + '.wav', S.wav(await mix({ wrap: k === 'loop', q: qx() }))]]); }

/* ---------- Demande à Claude ---------- */
const IDEAS = ['Exploration d’une grotte, calme et mystérieux', 'Combat de boss, rapide et tendu', 'Menu d’accueil doux, façon lo-fi', 'Village au matin, joyeux, façon console rétro'];
let ask = store.get('ask') || '', bars = 8, busy = null, state = '', error = '', manual = false, pasted = '', sample;
function prompt(edit) {
  const mineN = Object.keys(A.mine()).slice(0, 40), cat = [...Object.entries(INS).map(([k, x]) => `- "${k}" : ${x[1]}`), ...Object.entries(EXTRA).map(([k, d]) => `- "${k}" (${PS.PRESETS[+k.slice(1)].name}) : ${d}`), ...mineN.map(n => `- ${JSON.stringify('u' + n)} : son créé par l’utilisateur, à prendre s’il le nomme ou s’il convient clairement`)].join('\n');
  const light = edit && { title: T.title, key: T.key, bpm: T.bpm, bars: T.bars, beats: T.beats, tracks: T.tracks.map((t, i) => ({ index: i, name: t.name, sound: t.sound, vol: t.vol, notes: t.notes })) };
  return `Tu es compositeur et arrangeur. ${edit ? 'Modifie le morceau ci-dessous selon la demande.' : `Compose un court morceau de ${bars} mesures selon la demande.`} Il sera joué en boucle par un synthétiseur.

DEMANDE
${ask.trim().slice(0, 4000) || 'Surprends-moi.'}
${edit ? '\nMORCEAU ACTUEL\n' + JSON.stringify(light) + '\n' : ''}
SONS DISPONIBLES (champ "sound")
${cat}

FORMAT
Réponds seulement par un objet JSON, sans texte autour :
{"title":"titre court en français","key":"ré mineur","bpm":92,"bars":${edit ? T.bars : bars},"beats":4,"note":"une ou deux phrases simples en français : l’idée musicale et les accords","tracks":[{"name":"Basse","sound":"basse","vol":0,"notes":[[0,38,1.5,100],[2,45,0.5,84]]}]}
- Une note = [début, hauteur MIDI, durée, vélocité de 1 à 127]. Début et durée en noires depuis le début du morceau ; 60 = do central. Une croche dure 0.5, une double 0.25, un triolet de croches 0.333.
- "beats" = noires par mesure. Aucune note ne commence après bars × beats.
- De 2 à ${MAXT} pistes, 1000 notes au plus par piste. "vol" en dB, de -30 à 6, pour équilibrer.
- Le rythme de batterie ne va que sur "batterie", et "batterie" ne joue que ses notes 36 à 51.
${edit ? '- Pour garder une piste exactement telle quelle, écris seulement {"keep":index} à sa place. Fais-le pour toutes les pistes que la demande ne touche pas. Une piste absente est supprimée.\n' : ''}
MUSIQUE
- Respecte d’abord la demande : style, humeur, instruments, tempo, tonalité.
- Donne une vraie mélodie : un motif court qu’on retient, repris puis varié, avec des silences. Évite les gammes montées et descendues mécaniquement.
- Une progression d’accords qui va quelque part, des voix qui bougent peu d’un accord à l’autre, une basse qui dialogue avec la grosse caisse.
- Chaque piste reste dans son registre et laisse de la place aux autres. Accords entre 48 et 72, pas d’accord serré sous 48.
- Varie les vélocités. Fais évoluer le morceau : une deuxième moitié plus riche, une relance à la dernière mesure.
- La fin doit ramener naturellement au début, puisque le morceau tourne en boucle.`;
}
function parse(t) { t = String(t).trim(); for (const s of [t, t.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1], t.slice(t.search(/\{/), t.lastIndexOf('}') + 1)]) { if (!s) continue; try { return JSON.parse(s); } catch {} } return null; }
function take(raw, edit, base) { const q = tidy(raw?.format === 'sampler-morceau' ? raw.piece : raw, edit ? base : null); if (!q || !q.tracks.some(t => t.notes.length)) return false; const was = on; if (!edit) cur = Math.max(0, q.tracks.findIndex(t => !isDrum(t))); put_(q); if (was) play(); return true; }
const WHY = { not_granted: 'Claude n’a pas l’autorisation de répondre ici. Recharge la page pour qu’il la redemande.', sampling_disabled: 'Claude n’est pas disponible pour ce compte.', rate_limited: 'Trop de demandes pour l’instant, ou limite d’utilisation de ton compte atteinte. Réessaie plus tard.', session_expired: 'Ta session a expiré. Reconnecte-toi à Claude, puis recharge la page.', refused: 'Claude n’a pas voulu répondre à cette demande. Formule-la autrement.', invalid_json: 'La réponse de Claude est incomplète. Réessaie, ou demande moins de mesures.', prompt_too_large: 'Le morceau est trop long pour être modifié d’un coup.' };
async function compose(edit) {
  if (busy) return; if (!edit && !ask.trim()) ask = IDEAS[Math.random() * IDEAS.length | 0]; const ctl = busy = new AbortController(), base = edit ? clone(T) : null, t1 = Date.now(); error = ''; state = 'Claude réfléchit…'; A.draw();
  const clock = setInterval(() => say(), 1000); let n = 0; const say = () => { const e = document.getElementById('cst'); if (e) e.textContent = (n ? `Claude écrit… piste ${n}` : state) + ` (${Math.round((Date.now() - t1) / 1000)} s)`; };
  try { const q = await sample.json(prompt(edit), { signal: ctl.signal, cache: false, onText: ({ text }) => { n = (text.match(/"(notes|keep)"/g) || []).length; say(); } }); if (!take(q, edit, base)) error = WHY.invalid_json; }
  catch (e) { if (e?.code !== 'cancelled') error = WHY[e?.code] || 'La réponse n’est pas arrivée. Réessaie dans un moment.'; }
  clearInterval(clock); busy = null; if (A.tab === 'compo') A.draw(); else toast(error || 'Ton morceau est prêt dans « Composer ».');
}
async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const a = h('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok; } }
(async () => { sample = globalThis.claude?.use ? await globalThis.claude.use('sample').catch(() => null) : null; if (A.tab === 'compo') A.draw(); })();

/* ---------- Mes morceaux ---------- */
const all = () => store.get('pieces') || {}, docId = n => { let a = 0x811c9dc5, b = 0x1b873593; for (const c of n) { a = Math.imul(a ^ c.codePointAt(0), 16777619); b = Math.imul(b ^ c.codePointAt(0), 0x5bd1e995) ^ b >>> 13; } return 'c-' + (a >>> 0).toString(16) + (b >>> 0).toString(16); };
let far = {}, pushing = false, sure = '';
function merge(docs) { const m = all(); let ch = false; far = {}; for (const d of docs) { const x = d.data(); if (x?.k !== 'c' || typeof x.name !== 'string') continue; const at = num(x.at, 0, 1e15, 0); far[x.name] = at; if (at <= (m[x.name]?.at || 0)) continue; let p = null; if (!x.del) { try { p = tidy(JSON.parse(x.body)); } catch {} if (!p) continue; } m[x.name] = { at, p }; ch = true; } if (ch) { store.set('pieces', m); if (A.tab === 'compo' && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) A.draw(); } }
async function push() { if (pushing || !A.cloud.live || !A.cloud.col) return; pushing = true; try { for (const [n, x] of Object.entries(all())) if (x.at > (far[n] || 0)) { await A.cloud.col.doc(docId(n)).set({ k: 'c', name: n, at: x.at, del: !x.p, ...(x.p ? { body: JSON.stringify(x.p) } : {}) }); far[n] = x.at; } } catch { toast('Le morceau est gardé ici, mais pas encore envoyé à tes autres appareils.'); } finally { pushing = false; } }
function keepIt() { const m = all(); m[T.title] = { at: Date.now(), p: T }; if (!store.set('pieces', m)) return toast('Ce navigateur manque de place.'); toast('« ' + T.title + ' » est gardé.'); push(); A.draw(); }
function open(o) { const q = tidy(o?.piece); if (!q) return toast('Ce fichier est abîmé.'); stop(); put_(q); if (A.tab !== 'compo') A.go('compo'); toast('« ' + q.title + ' » est ouvert.'); }

/* ---------- Interface ---------- */
function bar() { const b = document.getElementById('cplay'); if (b) { b.textContent = on ? 'Arrêter' : 'Écouter'; } const r = document.getElementById('crec'); if (r) { r.classList.toggle('on', rec); r.setAttribute('aria-pressed', String(rec)); } }
const area = (v, f, a) => { const e = h('textarea', { rows: 3, ...a, oninput: () => f(e.value) }); e.value = v; e.addEventListener('keydown', x => x.stopPropagation()); return e; };
function askPanel() {
  const ready = typeof sample === 'function', wait = sample === undefined, byHand = !ready && !wait, edit = !!T;
  const act = e => byHand ? copy(prompt(e)).then(ok => { manual = e ? 'edit' : 'new'; A.draw(); toast(ok ? 'Demande copiée. Colle-la dans une conversation avec Claude.' : 'La copie est bloquée ici.'); }) : compose(e);
  return h('section', {}, h('h2', {}, 'Composer avec Claude'), area(ask, v => { ask = v; store.set('ask', v); }, { id: 'cask', 'aria-label': 'Ton idée', maxlength: 4000, placeholder: 'Décris ton idée : l’ambiance, le style, les instruments, le tempo… Ou demande un changement : « une basse plus discrète », « ajoute une mélodie ».' }),
    h('div', { c: 'row' }, IDEAS.map(t => btn(t, () => { ask = t; store.set('ask', t); A.draw(); }, { c: 'chip' }))),
    busy ? h('div', { c: 'row' }, h('span', { id: 'cst', role: 'status' }, state), btn('Arrêter', () => busy?.abort()))
      : h('div', { c: 'row' }, btn(byHand ? 'Copier la demande' : 'Composer un morceau', () => act(false), { c: 'go', disabled: wait }), sel([4, 8, 16].map(n => [n, n + ' mesures']), bars, v => { bars = +v; }, { 'aria-label': 'Longueur' }), edit && btn(byHand ? 'Copier la demande de changement' : 'Modifier ce morceau', () => { if (!ask.trim()) return toast('Écris d’abord ce que tu veux changer.'); act(true); }, { disabled: wait }), !edit && btn('Partir d’une page blanche', () => put_(blank()))),
    error && h('p', { role: 'alert' }, error),
    byHand && h('p', { c: 'hint' }, 'Claude ne répond pas directement dans cette version de l’app. Copie la demande, colle-la dans une conversation avec Claude, puis colle sa réponse ici.'),
    byHand && manual && h('div', { c: 'row' }, area(pasted, v => { pasted = v; }, { id: 'cpaste', 'aria-label': 'Réponse de Claude', placeholder: 'Colle ici la réponse de Claude' }), btn('Charger la réponse', () => { if (take(parse(pasted), manual === 'edit', T)) { pasted = ''; manual = false; A.draw(); } else toast('Cette réponse ne contient pas de morceau lisible. Copie-la en entier.'); }, { c: 'go' })));
}
function trackRow(t, i) {
  const s = h('select', { 'aria-label': 'Son de ' + t.name, onchange: () => { t.sound = s.value; pick = -1; commit(); A.draw(); } }, sounds().map(([c, l]) => h('optgroup', { label: c }, l.map(([k, n]) => h('option', { value: k, selected: k === t.sound }, n))))), v = h('input', { type: 'range', min: -30, max: 6, step: 1, value: t.vol, 'aria-label': 'Volume de ' + t.name, oninput: () => { t.vol = +v.value; if (on && pool[i] && !soft) dress(i); }, onchange: commit });
  return h('div', { c: 'ct' + (i === cur ? ' sel' : '') + (t.mute ? ' off' : ''), hue: HUE[i] }, btn([h('i'), h('span', {}, t.name)], () => { cur = i; pick = -1; A.draw(); }, { c: 'nm', 'aria-pressed': String(i === cur) }), s, v, btn('Muet', () => { t.mute = !t.mute; commit(); A.draw(); }, { on: t.mute }));
}
function roll() {
  const t = T.tracks[cur], drum = isDrum(t), L = len(), ns = t.notes; let rows;
  if (drum) rows = [...new Set([...Object.keys(DRUMS).map(Number), ...ns.map(n => n[1])])].sort((a, b) => b - a); else { let lo = ns.length ? Math.min(...ns.map(n => n[1])) - 4 : 48, hi = ns.length ? Math.max(...ns.map(n => n[1])) + 4 : 72; while (hi - lo < 23) { hi++; if (hi - lo < 23) lo--; } lo = clamp(lo, 12, 97); hi = clamp(hi, 35, 120); rows = Array.from({ length: hi - lo + 1 }, (_, k) => hi - k); }
  const H = 18, at = new Map(rows.map((n, k) => [n, k])), nm = n => drum ? DRUMS[n] || 'Note ' + n : ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'][n % 12] + (Math.floor(n / 12) - 1), pc = x => x / L * 100 + '%', q = x => Math.round(x / grid) * grid;
  const ghosts = drum ? [] : T.tracks.flatMap((o, i) => i === cur || isDrum(o) || o.mute ? [] : o.notes.filter(n => at.has(n[1])).map(n => h('s', { hue: HUE[i], style: `left:${pc(n[0])};width:${pc(n[2])};top:${at.get(n[1]) * H}px` })));
  const el = ns.map((n, k) => { const e = h('div', { c: 'nt' + (k === pick ? ' sel' : ''), tabindex: 0, role: 'button', 'aria-label': `${nm(n[1])}, temps ${String(r3(n[0] + 1)).replace('.', ',')}` }, h('u')), pos = () => { e.style.left = pc(n[0]); e.style.width = pc(n[2]); e.style.top = (at.get(n[1]) ?? 0) * H + 'px'; e.style.opacity = .45 + n[3] / 127 * .55; }; pos(); let d = null;
    e.addEventListener('pointerdown', v => { v.preventDefault(); v.stopPropagation(); e.setPointerCapture(v.pointerId); d = { x: v.clientX, y: v.clientY, n: n.slice(), r: v.target.tagName === 'U', w: box.clientWidth }; pick = k; box.querySelectorAll('.nt.sel').forEach(z => z.classList.remove('sel')); e.classList.add('sel'); insp(); e.focus({ preventScroll: true }); hear(n[1], n[3]); });
    e.addEventListener('pointermove', v => { if (!d || (!d.mv && Math.hypot(v.clientX - d.x, v.clientY - d.y) < 4)) return; d.mv = true; const x = (v.clientX - d.x) / d.w * L; if (d.r) n[2] = r3(clamp(q(d.n[2] + x), Math.min(grid, L - n[0]), L - n[0])); else { n[0] = r3(clamp(d.n[0] + q(x), 0, L - n[2])); const k = clamp((at.get(d.n[1]) ?? 0) + Math.round((v.clientY - d.y) / H), 0, rows.length - 1); if (rows[k] !== n[1]) { n[1] = rows[k]; hear(n[1], n[3]); } } pos(); });
    const up = () => { if (d?.mv) { d = null; commit(); A.draw(); } d = null; }; e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('click', v => v.stopPropagation());
    e.addEventListener('keydown', v => { if (v.key === 'Delete' || v.key === 'Backspace') { v.preventDefault(); del(); return; } const m = { ArrowLeft: [-grid, 0], ArrowRight: [grid, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[v.key]; if (!m) return; v.preventDefault(); n[0] = r3(clamp(n[0] + m[0], 0, L - n[2])); n[1] = rows[clamp((at.get(n[1]) ?? 0) + m[1], 0, rows.length - 1)]; pos(); commit(); }); return e; });
  const del = () => { ns.splice(pick, 1); pick = -1; commit(); A.draw(); };
  const box = h('div', { c: 'in', style: `height:${rows.length * H}px;min-width:${L * 22}px;--bt:${100 / L}%;--br:${100 / T.bars}%`, onclick: v => { const r = box.getBoundingClientRect(), s = Math.floor((v.clientX - r.left) / r.width * L / grid) * grid, n = rows[Math.floor((v.clientY - r.top) / H)]; if (n === undefined || s < 0 || s >= L) return; if (ns.length >= MAXN) return toast('Cette piste est pleine.'); const o = [r3(s), n, r3(Math.min(drum ? grid : Math.max(grid, .5), L - s)), 96]; ns.push(o); pick = ns.length - 1; hear(n, 96); commit(); A.draw(); } }, rows.map((n, k) => h('em', { c: !drum && [1, 3, 6, 8, 10].includes(n % 12) ? 'bk' : '', style: `top:${k * H}px;height:${H}px` })), h('div', { c: 'gl' }), ghosts, el, h('div', { c: 'ph', id: 'cph' }));
  const sc = h('div', { c: 'rs', onscroll: () => { roll.x = sc.scrollLeft; } }, box), info = h('div', { c: 'row' }), insp = () => { const n = ns[pick]; if (!n) return info.replaceChildren(h('p', { c: 'hint' }, 'Touche la grille pour ajouter une note. Glisse une note pour la déplacer, tire son bord droit pour l’allonger.')); const v = h('input', { type: 'range', min: 1, max: 127, value: n[3], 'aria-label': 'Force de la note', oninput: () => { n[3] = +v.value; }, onchange: () => { commit(); hear(n[1], n[3]); A.draw(); } }); info.replaceChildren(h('b', {}, nm(n[1])), h('label', { c: 'vl' }, 'Force', v), btn('Supprimer la note', del)); }; insp();
  requestAnimationFrame(() => { sc.scrollLeft = roll.x || 0; });
  return [h('div', { c: 'rw' + (drum ? ' dr' : ''), hue: HUE[cur] }, h('div', { c: 'rk' }, rows.map(n => h('span', { style: `height:${H}px` }, drum || n % 12 === 0 ? nm(n) : ''))), sc), info];
}
function view() {
  const m = all(), N = Object.keys(m).filter(n => m[n].p).sort((a, b) => a.localeCompare(b, 'fr')), o = [askPanel()];
  if (T) { const t = T.tracks[cur], nb = (v, a, b, f, l) => h('input', { c: 'nm nb', type: 'number', min: a, max: b, value: v, 'aria-label': l, onchange: e => { const x = Math.round(+e.target.value); if (isFinite(x) && x) f(clamp(x, a, b)); commit(); A.draw(); } });
    o.push(h('section', {}, h('div', { c: 'row' }, h('input', { c: 'nm ttl', id: 'ctitle', 'aria-label': 'Titre', value: T.title, onchange: e => { T.title = e.target.value.trim().slice(0, 60) || 'Sans titre'; commit(); A.draw(); } }), T.key && h('span', { c: 'hint' }, T.key), h('span', { c: 'grow' }), btn('Garder', keepIt), sel([['', 'Exporter…'], ['wav', 'Morceau en WAV'], ['loop', 'Boucle sans raccord en WAV'], ['sep', 'Pistes séparées en WAV'], ['mid', 'Fichier MIDI'], ['json', 'Fichier Sampler, pour un autre appareil']], '', k => { if (k) out(k).catch(() => toast('L’export a échoué.')).finally(() => { if (A.tab === 'compo') A.draw(); }); }, { 'aria-label': 'Exporter' })),
      T.note && h('p', {}, T.note),
      h('div', { c: 'row' }, btn(on ? 'Arrêter' : 'Écouter', () => on ? stop() : play(), { c: 'go', id: 'cplay' }), btn('En boucle', () => { loop = !loop; if (on) play(); A.draw(); }, { on: loop }), btn('Enregistrer au clavier', async () => { if (rec) { rec = false; return bar(); } if (!on) await play(); if (soft) return toast('L’enregistrement au clavier n’est pas possible dans ce navigateur.'); rec = on; bar(); }, { on: rec, id: 'crec', title: 'Ce que tu joues au clavier s’ajoute à la piste choisie' }), h('label', { c: 'vl' }, 'Tempo', nb(T.bpm, 40, 220, x => { T.bpm = x; }, 'Tempo')), h('label', { c: 'vl' }, 'Mesures', nb(T.bars, 1, 32, x => { T.bars = x; const e = len(); for (const t of T.tracks) t.notes = t.notes.filter(n => n[0] < e).map(n => [n[0], n[1], r3(Math.min(n[2], e - n[0])), n[3]]); pick = -1; }, 'Mesures')), sel([[1, 'Grille : noire'], [.5, 'Grille : croche'], [1 / 3, 'Grille : triolet'], [.25, 'Grille : double'], [.125, 'Grille : triple']], grid, v => { grid = +v; }, { 'aria-label': 'Grille' })),
      h('div', { c: 'cts' }, T.tracks.map(trackRow)),
      h('div', { c: 'row' }, T.tracks.length < MAXT && btn('+ Ajouter une piste', () => { T.tracks.push({ name: INS.lead[0], sound: 'lead', vol: 0, mute: false, notes: [] }); cur = T.tracks.length - 1; pick = -1; commit(); A.draw(); }), h('span', { c: 'grow' }), h('input', { c: 'nm', id: 'ctname', 'aria-label': 'Nom de la piste', value: t.name, onchange: e => { t.name = e.target.value.trim().slice(0, 30) || 'Piste'; commit(); A.draw(); } }), btn('Régler ce son', () => { const p = patchOf(t); A.rename(); A.go('synth'); A.load(p, false); toast('Enregistre ce son, puis choisis-le dans la piste.'); }), T.tracks.length > 1 && btn('Supprimer la piste', () => { T.tracks.splice(cur, 1); cur = Math.max(0, cur - 1); pick = -1; commit(); A.draw(); })),
      ...roll())); }
  if (N.length) o.push(h('section', {}, h('h2', {}, 'Mes morceaux'), h('div', { c: 'mine' }, N.map(n => h('div', { c: 'row' + (T?.title === n ? ' cur' : '') }, btn(n, () => { stop(); put_(clone(m[n].p)); }, { c: 'open' }), sure === n ? btn('Supprimer pour de bon', () => { sure = ''; const a = all(); a[n] = { at: Date.now(), p: null }; store.set('pieces', a); push(); A.draw(); }, { c: 'go' }) : btn('Supprimer', () => { sure = n; A.draw(); }, { 'aria-label': 'Supprimer « ' + n + ' »' }))))));
  return o;
}
addEventListener('keydown', e => { if (A.tab !== 'compo' || e.key !== ' ' || e.repeat || /INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) || !T) return; e.preventDefault(); on ? stop() : play(); });
return { view, undo, redo, past, future, stop, key, merge, push, open, INS, tidy, prompt, parse, midi, mix, take, get T() { return T; }, get on() { return on; }, set sample(f) { sample = f; } };
}
if (typeof module !== 'undefined') module.exports = samplerCompo;
