// Ancien moteur en JavaScript, gardé comme référence pour comparaison.js. L'app ne le charge pas.
// Seul changement : le délai pouvait lire une case après la fin de sa mémoire et se taire pour de bon.
function samplerEngine(G) {
'use strict';
const BL = 64, TAU = Math.PI * 2, NV = 12, NS = 8;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const dB = x => Math.pow(10, x / 20);
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = (n, s) => { let t = Math.imul(n ^ s, 0x5bd1e995); t ^= t >>> 13; t = Math.imul(t, 0x5bd1e995); t ^= t >>> 15; return (t >>> 0) / 2147483648 - 1; };

/* ---------- Paramètres : toujours stockés entre 0 et 1, convertis par leur fiche ---------- */
const lin = (n, a, b, d, u = '', q = 0) => ({ n, k: 'lin', a, b, d, u, q });
const exp = (n, a, b, d, u = '') => ({ n, k: 'exp', a, b, d, u });
const int = (n, a, b, d, u = '') => ({ n, k: 'int', a, b, d, u });
const pct = (n, d) => lin(n, 0, 100, d, '%');
const real = (s, x) => s.k === 'exp' ? s.a * Math.pow(s.b / s.a, x) : s.k === 'int' ? Math.round(s.a + (s.b - s.a) * x) : s.a + (s.b - s.a) * x;
const norm = (s, r) => clamp(s.k === 'exp' ? Math.log(r / s.a) / Math.log(s.b / s.a) : (r - s.a) / (s.b - s.a), 0, 1);

const COMMON = { lvl: lin('Niveau', -60, 6, -9, 'dB', 1), pan: lin('Pan', -100, 100, 0, ''), semi: int('Accord', -36, 36, 0, 'dt'), fine: lin('Finesse', -100, 100, 0, 'ct') };
const UNI = [int('Unisson', 1, 7, 1, ''), pct('Désaccord', 20)];
const TYPES = {
  wt: { n: 'Table d’ondes', p: [pct('Position', 20), lin('Torsion', -100, 100, 0, '%'), ...UNI, pct('FM préc.', 0), pct('Phase', 0)] },
  va: { n: 'Analogique', p: [pct('Forme', 66), pct('Largeur', 50), ...UNI, pct('FM préc.', 0), pct('Sub', 0)] },
  noise: { n: 'Bruit', p: [pct('Couleur', 60), pct('Résonance', 0), pct('Grain', 0), pct('Stéréo', 60)] },
  smp: { n: 'Sampler', p: [pct('Début', 0), pct('Fin', 100), pct('Fondu', 10), exp('Vitesse', .25, 4, 1, '×')] },
  gran: { n: 'Granulaire', p: [pct('Position', 30), exp('Taille', 8, 500, 90, 'ms'), exp('Densité', 2, 90, 28, '/s'), pct('Dispersion', 15), pct('Hauteur ±', 0), lin('Dérive', -100, 100, 10, '%')] },
  str: { n: 'Corde', p: [exp('Tenue', .08, 14, 3, 's'), pct('Brillance', 65), pct('Pincement', 25), pct('Souffle', 0)] },
  modal: { n: 'Percussion', p: [pct('Matière', 45), exp('Tenue', .03, 12, 1.6, 's'), pct('Brillance', 60), pct('Impact', 30)] },
};
const SHAPES = ['Sinus', 'Triangle', 'Rampe', 'Carré', 'Paliers', 'Dérive'];
const FTYPES = ['Passe-bas 24', 'Passe-bas 12', 'Passe-haut', 'Passe-bande', 'Coupe-bande', 'Peigne', 'Voyelle', 'Sans filtre'];
const FLT = { cut: exp('Coupure', 20, 18000, 18000, 'Hz'), res: pct('Résonance', 10), drv: lin('Saturation', 0, 36, 0, 'dB', 1), mix: pct('Mélange', 100), key: pct('Suivi clavier', 0) };
const ENV = { a: exp('Attaque', .001, 10, .002, 's'), d: exp('Déclin', .005, 15, .4, 's'), s: pct('Maintien', 80), r: exp('Relâche', .005, 15, .25, 's') };
const LFO = { rate: exp('Vitesse', .02, 40, 2, 'Hz'), skew: lin('Asymétrie', -100, 100, 0, '%') };
const CRV = { time: exp('Durée', .05, 60, 4, 's'), var: pct('Variation', 0) };
const DIVS = [['4 mes.', 1 / 16], ['2 mes.', 1 / 8], ['1 mes.', 1 / 4], ['1/2', 1 / 2], ['1/4', 1], ['1/8 p.', 4 / 3], ['1/8', 2], ['1/8 t.', 3], ['1/16', 4], ['1/16 t.', 6], ['1/32', 8]];
const DIST = [
  ['Douce', x => Math.tanh(x)], ['Dure', x => clamp(x, -1, 1)], ['Lampe', x => x > 0 ? 1 - Math.exp(-x) : -.8 * (1 - Math.exp(x * 1.25))],
  ['Diode', x => x > 0 ? Math.tanh(x) : .45 * Math.tanh(x / .45)], ['Asymétrique', x => clamp(x + .3 * x * x, -.7, 1)], ['Repli', x => Math.sin(x * 1.5708)],
  ['Redressée', x => Math.tanh(Math.abs(x)) * 2 - 1 + Math.exp(-Math.abs(x) * 6)], ['Enroulée', x => x - 2 * Math.floor((x + 1) / 2)], ['Marches', x => Math.round(clamp(x, -1, 1) * 6) / 6]];
const FX = {
  dist: { n: 'Distorsion', p: [lin('Gain', 0, 48, 14, 'dB', 1), lin('Biais', -100, 100, 0, '%'), exp('Tonalité', 200, 20000, 14000, 'Hz'), lin('Sortie', -36, 12, -6, 'dB', 1), pct('Mélange', 100)] },
  filt: { n: 'Filtre', p: [FLT.cut, FLT.res, FLT.drv, null, pct('Mélange', 100)] },
  comb: { n: 'Peigne', p: [exp('Accord', 30, 4000, 220, 'Hz'), pct('Retour', 70), pct('Amorti', 35), null, pct('Mélange', 45)] },
  dly: { n: 'Délai', p: [exp('Temps', 5, 1900, 320, 'ms'), pct('Retour', 45), exp('Tonalité', 300, 18000, 5000, 'Hz'), pct('Ping-pong', 80), pct('Mélange', 28)] },
  rev: { n: 'Réverbe', p: [pct('Taille', 60), exp('Durée', .2, 20, 2.6, 's'), pct('Amorti', 40), pct('Largeur', 100), pct('Mélange', 28)] },
  crush: { n: 'Broyeur', p: [lin('Bits', 1, 16, 8, '', 1), exp('Réduction', 1, 60, 4, '×'), pct('Gigue', 0), exp('Tonalité', 200, 20000, 16000, 'Hz'), pct('Mélange', 60)] },
  chor: { n: 'Chorus', p: [exp('Vitesse', .05, 8, .5, 'Hz'), pct('Profondeur', 45), pct('Retour', 10), pct('Largeur', 100), pct('Mélange', 50)] },
  trans: { n: 'Transitoires', p: [lin('Attaque', -18, 18, 6, 'dB', 1), lin('Corps', -18, 18, 0, 'dB', 1), exp('Temps', 5, 200, 30, 'ms'), null, pct('Mélange', 100)] },
  comp: { n: 'Compresseur', p: [lin('Seuil', -50, 0, -20, 'dB', 1), exp('Taux', 1, 20, 4, ':1'), exp('Attaque', .1, 100, 8, 'ms'), lin('Gain', 0, 24, 4, 'dB', 1), pct('Mélange', 100)] },
};
const LANE = { lvl: lin('Niveau', -60, 6, 0, 'dB', 1), pan: lin('Pan', -100, 100, 0, '') };
const GLOB = { vol: lin('Volume', -48, 24, 3, 'dB', 1), vary: pct('Variation', 0), glide: lin('Glissé', 0, 1000, 0, 'ms') };
const MACRO = pct('Macro', 0);
const MODS = ['e0', 'e1', 'e2', 'e3', 'l0', 'l1', 'l2', 'l3', 'c0', 'c1', 'm0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'vel', 'key', 'rnd'];
const MI = Object.fromEntries(MODS.map((m, i) => [m, i]));
// id : s0.lvl  f0.cut  e0.a  l0.rate  c0.time  m0  x0.lvl  x01.q2  g.vol
function spec(id, P) {
  const [h, k] = id.split('.'), c = h[0], i = +h[1];
  if (c === 's') return COMMON[k] || (k[0] === 'p' && P.src[i] ? TYPES[P.src[i].type].p[+k[1]] : null);
  if (c === 'f') return FLT[k]; if (c === 'e') return ENV[k]; if (c === 'l') return LFO[k]; if (c === 'c') return CRV[k];
  if (c === 'm') return MACRO; if (c === 'g') return GLOB[k];
  if (c === 'x') { if (h.length === 2) return LANE[k]; const f = P.lanes[i].fx[+h[2]]; return f ? FX[f.type].p[+k[1]] : null; }
  return null;
}
const defOf = s => norm(s, s.d);

/* ---------- FFT et tables d'ondes ---------- */
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (inv ? TAU : -TAU) / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1;
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = i; j < i + h; j++) { const k = j + h, xr = re[k] * cr - im[k] * ci, xi = re[k] * ci + im[k] * cr; re[k] = re[j] - xr; im[k] = im[j] - xi; re[j] += xr; im[j] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
const WN = 1024, WF = 16, WM = 9;
function buildTable(frame) { // frame(k) -> [re, im] spectres de WN/2 harmoniques
  const T = [];
  for (let f = 0; f < WF; f++) {
    const [R, I] = frame(f), mips = []; let g = 0;
    for (let m = 0; m < WM; m++) {
      const re = new Float64Array(WN), im = new Float64Array(WN), H = (WN >> 1) >> m;
      for (let h = 1; h < H; h++) { re[h] = R[h] / 2; im[h] = I[h] / 2; re[WN - h] = R[h] / 2; im[WN - h] = -I[h] / 2; }
      if (H <= 1) { re[1] = R[1] / 2; im[1] = I[1] / 2; re[WN - 1] = re[1]; im[WN - 1] = -im[1]; }
      fft(re, im, true);
      const o = new Float32Array(WN + 1);
      if (!m) { let pk = 1e-6, e = 0; for (let i = 0; i < WN; i++) { pk = Math.max(pk, Math.abs(re[i])); e += re[i] * re[i]; } g = Math.min(1 / pk, .5 / Math.sqrt(e / WN + 1e-12)); }
      for (let i = 0; i < WN; i++) o[i] = re[i] * g; o[WN] = o[0]; mips.push(o);
    }
    T.push(mips);
  }
  return T;
}
const spect = fn => f => { const R = new Float64Array(WN / 2), I = new Float64Array(WN / 2); for (let h = 1; h < WN / 2; h++) { const v = fn(h, f / (WF - 1)); I[h] = -(Array.isArray(v) ? v[0] : v); if (Array.isArray(v)) R[h] = v[1]; } return [R, I]; };
const TABLES = [
  ['Classique', spect((h, x) => { const tri = h % 2 ? (h % 4 === 1 ? 1 : -1) / (h * h) : 0, saw = 1 / h * .7, sq = h % 2 ? 1 / h : 0; const s = h === 1 ? 1 : 0, y = x * 3; return y < 1 ? s * (1 - y) + tri * y : y < 2 ? tri * (2 - y) + saw * (y - 1) : saw * (3 - y) + sq * (y - 2); })],
  ['Impulsion', spect((h, x) => Math.sin(Math.PI * h * (.5 - .47 * x)) / h)],
  ['Orgue brisé', spect((h, x) => { const a = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32].indexOf(h); return a < 0 ? 0 : Math.pow(.92, a) * (.25 + .75 * Math.abs(Math.cos(a * 1.9 + x * 5))) * (a < 1 + x * 9.5 ? 1 : 0); })],
  ['Formants', spect((h, x) => { const c = 3 + x * 17, c2 = 22 - x * 9; return (Math.exp(-((h - c) ** 2) / 5) + .5 * Math.exp(-((h - c2) ** 2) / 9)) + .5 / (h * h); })],
  ['Verre', spect((h, x) => { const r = hash(h * 31, 7), r2 = hash(h * 17, 99); const on = r > .55 - x * .5 ? 1 : 0; return h === 1 ? 1 : [on * Math.cos(r2 * 3) / Math.pow(h, 1.05), on * Math.sin(r2 * 3) / Math.pow(h, 1.05)]; })],
  ['Rouille', spect((h, x) => { const p = hash(h, 1234) * Math.PI * x; const a = (1 + .9 * Math.sin(h * (1 + x * 3))) / Math.pow(h, 1 - .35 * x); return [a * Math.cos(p), a * Math.sin(p)]; })],
].map(([n, f]) => ({ n, f, t: null }));
const tableOf = i => { const T = TABLES[i] || TABLES[0]; return T.t || (T.t = buildTable(T.f)); };
function tableFromSample(L, sr) { // cherche la période puis relève 16 cycles
  let pk = 0, at = 0; for (let i = 0; i < L.length; i++) if (Math.abs(L[i]) > pk) { pk = Math.abs(L[i]); at = i; }
  const N = Math.min(4096, L.length >> 1), o = clamp(at, 0, Math.max(0, L.length - N * 2)); let best = 0, per = 512;
  let e0 = 1e-9; for (let i = 0; i < N; i += 2) e0 += L[o + i] ** 2;
  for (let lag = Math.floor(sr / 900); lag < Math.min(N, sr / 40); lag++) { let s = 0, e = 1e-9; for (let i = 0; i < N; i += 2) { s += L[o + i] * L[o + i + lag]; e += L[o + i + lag] ** 2; } const c = s / Math.sqrt(e0 * e); if (c > best + .02) { best = c; per = lag; } }
  return buildTable(f => {
    const re = new Float64Array(WN), im = new Float64Array(WN), st = Math.floor((L.length - per - 2) * f / WF);
    for (let i = 0; i < WN; i++) { const p = Math.max(0, st + i * per / WN), k = p | 0; re[i] = (L[k] || 0) + ((L[k + 1] || 0) - (L[k] || 0)) * (p - k); }
    fft(re, im, false); const R = new Float64Array(WN / 2), I = new Float64Array(WN / 2); for (let h = 1; h < WN / 2; h++) { R[h] = re[h]; I[h] = im[h]; } return [R, I];
  });
}

/* ---------- Détection d'attaques ---------- */
function detect(L, R, sr, sens, gapMs) {
  const hop = 128, n = Math.floor(L.length / hop), E = new Float32Array(n); let pk = 1e-9, p = 0;
  for (let i = 0; i < n; i++) { let e = 0; for (let j = i * hop; j < (i + 1) * hop; j++) { const x = (L[j] + (R ? R[j] : L[j])) / 2, d = x - .9 * p; p = x; e += d * d + .05 * x * x; } E[i] = e; if (e > pk) pk = e; }
  const D = E.map(e => 10 * Math.log10(e / pk + 1e-7)), th = 20 - 17 * sens, fl = -22 - 34 * sens, gap = Math.max(1, gapMs / 1000 * sr / hop), out = []; let last = -1e9;
  for (let i = 0; i < n; i++) {
    let lo = 1e9; for (let k = 1; k <= 4; k++) lo = Math.min(lo, i - k < 0 ? -70 : D[i - k]);
    if (D[i] > fl && D[i] - lo > th && i - last >= gap && D[i] >= (D[i - 1] ?? -99)) {
      let a = 0; const s0 = Math.max(0, (i - 1) * hop), s1 = Math.min(L.length, (i + 2) * hop); for (let j = s0; j < s1; j++) a = Math.max(a, Math.abs(L[j]));
      let j = s0; while (j < s1 && Math.abs(L[j]) < a * .12) j++;
      out.push(Math.max(0, j - 24) / L.length); last = i;
    }
  }
  return out;
}

/* ---------- Filtre stéréo ---------- */
const VOW = [[730, 1090, 2440], [530, 1840, 2480], [270, 2290, 3010], [570, 840, 2410], [300, 870, 2240]];
class Flt {
  constructor(sr) { this.sr = sr; this.s = new Float64Array(12); this.b = null; this.w = 0; }
  reset() { this.s.fill(0); if (this.b) { this.b[0].fill(0); this.b[1].fill(0); } }
  run(L, R, n, type, fc, res, drv, mix) {
    if (type === 7 || mix <= 0) return;
    const sr = this.sr, g0 = dB(drv), mk = 1 / Math.sqrt(g0), S = this.s; fc = clamp(fc, 20, sr * .45);
    if (type === 5) {
      const b = this.b || (this.b = [new Float32Array(8192), new Float32Array(8192)]), d = sr / fc, fb = res * .985; let w = this.w;
      for (let i = 0; i < n; i++) { let p = w - d; if (p < 0) p += 8192; const k = p | 0, fr = p - k, k2 = (k + 1) & 8191; for (let c = 0; c < 2; c++) { const X = c ? R : L, x = X[i], y = b[c][k] + (b[c][k2] - b[c][k]) * fr; S[c] += .6 * (y - S[c]); b[c][w] = Math.tanh(x * g0 * .7) / .7 * mk + S[c] * fb; X[i] = x * (1 - mix) + (x + y) * .7 * mix; } w = (w + 1) & 8191; }
      this.w = w; return;
    }
    if (type === 6) {
      const u = clamp(Math.log(fc / 20) / Math.log(900), 0, .9999) * 4, i0 = u | 0, fr = u - i0, k = .28 - .2 * res;
      const F = [0, 1, 2].map(j => { const f = VOW[i0][j] + (VOW[i0 + 1][j] - VOW[i0][j]) * fr, g = Math.tan(Math.PI * f / sr), a1 = 1 / (1 + g * (g + k)); return [a1, g * a1, g * g * a1, k]; });
      for (let c = 0; c < 2; c++) { const X = c ? R : L; for (let i = 0; i < n; i++) { const x = X[i], xi = Math.tanh(x * g0) * mk; let y = 0; for (let j = 0; j < 3; j++) { const o = c * 6 + j * 2, q = F[j], v3 = xi - S[o + 1], v1 = q[0] * S[o] + q[1] * v3, v2 = S[o + 1] + q[1] * S[o] + q[2] * v3; S[o] = 2 * v1 - S[o]; S[o + 1] = 2 * v2 - S[o + 1]; y += v1 * q[3] * (1.6 - j * .4); } X[i] = x * (1 - mix) + y * 1.6 * mix; } }
      return;
    }
    const g = Math.tan(Math.PI * fc / sr), two = type === 0, k1 = two ? 1.85 - 1.2 * res : 2 - 1.94 * res, k2 = two ? .77 - .72 * res : 0, comp = 1 / (1 + res * (two ? .9 : .5));
    const a1 = 1 / (1 + g * (g + k1)), a2 = g * a1, a3 = g * a2, b1 = 1 / (1 + g * (g + k2)), b2 = g * b1, b3 = g * b2, sat = drv > .05;
    for (let c = 0; c < 2; c++) {
      const X = c ? R : L, o = c * 4;
      for (let i = 0; i < n; i++) {
        const x = X[i], xi = sat ? Math.tanh(x * g0) * mk : x; let v3 = xi - S[o + 1]; const v1 = a1 * S[o] + a2 * v3, v2 = S[o + 1] + a2 * S[o] + a3 * v3; S[o] = 2 * v1 - S[o]; S[o + 1] = 2 * v2 - S[o + 1];
        let y;
        if (type === 0) { v3 = v2 - S[o + 3]; const u1 = b1 * S[o + 2] + b2 * v3, u2 = S[o + 3] + b2 * S[o + 2] + b3 * v3; S[o + 2] = Math.tanh((2 * u1 - S[o + 2]) * .25) * 4; S[o + 3] = 2 * u2 - S[o + 3]; y = u2 * comp; }
        else if (type === 1) y = v2 * comp; else if (type === 2) y = xi - k1 * v1 - v2; else if (type === 3) y = v1 * k1 * (1 + res); else y = xi - k1 * v1;
        X[i] = x + (y - x) * mix;
      }
    }
  }
}

/* ---------- Effets ---------- */
class Fx {
  constructor(type, sr) { this.type = type; this.sr = sr; this.z = new Float64Array(24); this.w = 0; this.f = type === 'filt' ? new Flt(sr) : null; this.b = null; this.d = 0; }
  buf(k, n) { if (!this.b) this.b = Array.from({ length: k }, () => new Float32Array(n)); return this.b; }
  run(L, R, n, q, cfg, bpm) {
    const sr = this.sr, z = this.z, mix = q[4] / 100, X = [L, R];
    switch (this.type) {
      case 'dist': { const fn = DIST[cfg.model | 0][1], g = dB(q[0]), bi = q[1] / 100, dc = fn(bi), out = dB(q[3]), a = 1 - Math.exp(-TAU * Math.min(q[2], sr * .45) / sr);
        for (let c = 0; c < 2; c++) { const B = X[c]; let p = z[c], lp = z[c + 2]; for (let i = 0; i < n; i++) { const x = B[i], y = .5 * (fn((x + p) * .5 * g + bi) + fn(x * g + bi)) - dc; p = x; lp += a * (y - lp); B[i] = x * (1 - mix) + lp * out * mix; } z[c] = p; z[c + 2] = lp; } break; }
      case 'filt': this.f.run(L, R, n, cfg.model | 0, q[0], q[1] / 100, q[2], mix); break;
      case 'comb': { const b = this.buf(2, 8192), d = sr / q[0], fb = q[1] / 100 * .98, a = 1 - q[2] / 100 * .9; let w = this.w; for (let i = 0; i < n; i++) { let p = w - d; if (p < 0) p += 8192; const k = p | 0, f = p - k; for (let c = 0; c < 2; c++) { const y = b[c][k] + (b[c][(k + 1) & 8191] - b[c][k]) * f; z[c] += a * (y - z[c]); b[c][w] = X[c][i] + z[c] * fb; X[c][i] = X[c][i] * (1 - mix) + y * mix; } w = (w + 1) & 8191; } this.w = w; break; }
      case 'dly': { const N = 1 << 18, b = this.buf(2, N), fb = q[1] / 100, a = 1 - Math.exp(-TAU * q[2] / sr), pp = q[3] / 100; let tgt = (cfg.sync ? 60 / bpm / DIVS[clamp(Math.round(norm(FX.dly.p[0], q[0]) * 10), 0, 10)][1] : q[0] / 1000) * sr; tgt = clamp(tgt, 2, N - 4); if (!this.d) this.d = tgt; let w = this.w;
        for (let i = 0; i < n; i++) { this.d += .0004 * (tgt - this.d); let p = w - this.d; if (p < 0) p += N; if (p >= N) p = 0; const k = p | 0, f = p - k, k2 = (k + 1) & (N - 1), yl = b[0][k] + (b[0][k2] - b[0][k]) * f, yr = b[1][k] + (b[1][k2] - b[1][k]) * f; z[0] += a * (yl - z[0]); z[1] += a * (yr - z[1]); const m = (L[i] + R[i]) * .5; b[0][w] = L[i] * (1 - pp) + m * pp + fb * (z[0] * (1 - pp) + z[1] * pp); b[1][w] = R[i] * (1 - pp) + fb * (z[1] * (1 - pp) + z[0] * pp); L[i] = L[i] * (1 - mix * .5) + yl * mix; R[i] = R[i] * (1 - mix * .5) + yr * mix; w = (w + 1) & (N - 1); } this.w = w; break; }
      case 'rev': { const b = this.buf(8, 16384), len = [1423, 1637, 1867, 2131, 2473, 2791, 3187, 3541], s = (.35 + q[0] / 100 * 1.6) * sr / 48000, dm = 1 - q[2] / 100 * .85, wd = q[3] / 100, y = this.y || (this.y = new Float64Array(8)), G = this.g || (this.g = new Float64Array(8)); let w = this.w;
        for (let j = 0; j < 8; j++) G[j] = Math.pow(10, -3 * len[j] * s / (q[1] * sr));
        const mod = Math.sin(this.d += n / sr * 2.1) * 5;
        const pd = Math.floor(.012 * sr), pb = this.pd || (this.pd = [new Float32Array(8192), new Float32Array(8192)]);
        for (let i = 0; i < n; i++) { let sum = 0; for (let j = 0; j < 8; j++) { let p = w - len[j] * s - (j & 1 ? mod : -mod) - 6; if (p < 0) p += 16384; const k = p | 0, f = p - k, v = b[j][k] + (b[j][(k + 1) & 16383] - b[j][k]) * f; z[j] += dm * (v - z[j]); y[j] = z[j] * G[j]; sum += y[j]; }
          sum *= .25; const wi = w & 8191, ri = (w - pd) & 8191; pb[0][wi] = L[i]; pb[1][wi] = R[i]; const il = pb[0][ri] * .5, ir = pb[1][ri] * .5; for (let j = 0; j < 8; j++) b[j][w] = (j & 1 ? ir : il) + y[j] - sum;
          const ol = (y[0] - y[2] + y[4] - y[6]) * .8, or = (y[1] - y[3] + y[5] - y[7]) * .8, m = (ol + or) * .5; L[i] = L[i] * (1 - mix * .5) + (m + (ol - m) * wd) * mix; R[i] = R[i] * (1 - mix * .5) + (m + (or - m) * wd) * mix; w = (w + 1) & 16383; } this.w = w; break; }
      case 'crush': { const st = Math.pow(2, q[0] - 1), a = 1 - Math.exp(-TAU * Math.min(q[3], sr * .45) / sr); for (let i = 0; i < n; i++) { if (--this.d <= 0) { this.d += q[1] * (1 + (hash(this.w++, 5)) * q[2] / 100 * .9); z[0] = Math.round(L[i] * st) / st; z[1] = Math.round(R[i] * st) / st; } z[2] += a * (z[0] - z[2]); z[3] += a * (z[1] - z[3]); L[i] += (z[2] - L[i]) * mix; R[i] += (z[3] - R[i]) * mix; } break; }
      case 'chor': { const b = this.buf(2, 8192), dep = q[1] / 100 * .006 * sr, base = .009 * sr, fb = q[2] / 100 * .85, wd = q[3] / 100 * 1.57; let w = this.w, ph = this.d; const dp = TAU * q[0] / sr; for (let i = 0; i < n; i++) { ph += dp; for (let c = 0; c < 2; c++) { let p = w - base - dep * (1 + Math.sin(ph + c * wd)); if (p < 0) p += 8192; const k = p | 0, f = p - k, y = b[c][k] + (b[c][(k + 1) & 8191] - b[c][k]) * f; b[c][w] = X[c][i] + y * fb; X[c][i] = X[c][i] * (1 - mix * .5) + y * mix * .85; } w = (w + 1) & 8191; } this.w = w; this.d = ph % TAU; break; }
      case 'trans': { const af = 1 - Math.exp(-1 / (.0008 * sr)), as = 1 - Math.exp(-1000 / (q[2] * sr)), rel = 1 - Math.exp(-1 / (.12 * sr)); for (let i = 0; i < n; i++) { const e = Math.max(Math.abs(L[i]), Math.abs(R[i])); z[0] += (e > z[0] ? af : rel) * (e - z[0]); z[1] += (e > z[1] ? as : rel) * (e - z[1]); const t = clamp((z[0] - z[1]) / (z[0] + 1e-5), 0, 1), g = 1 + (dB(q[0] * t + q[1] * (1 - t)) - 1) * mix; z[2] += .05 * (g - z[2]); L[i] *= z[2]; R[i] *= z[2]; } break; }
      case 'comp': { const at = 1 - Math.exp(-1000 / (q[2] * sr)), rl = 1 - Math.exp(-1 / (.12 * sr)), mk = dB(q[3]); for (let i = 0; i < n; i++) { const e = 20 * Math.log10(Math.max(Math.abs(L[i]), Math.abs(R[i])) + 1e-6), ov = Math.max(0, e - q[0]) * (1 - 1 / q[1]); z[0] += (ov > z[0] ? at : rl) * (ov - z[0]); const g = 1 + (dB(-z[0]) * mk - 1) * mix; L[i] *= g; R[i] *= g; } break; }
    }
  }
}

/* ---------- Sources ---------- */
const HANN = Float32Array.from({ length: 513 }, (_, i) => .5 - .5 * Math.cos(TAU * i / 512));
const herm = (B, p) => { const i = Math.floor(p), f = p - i, a = B[i - 1] || 0, b = B[i] || 0, c = B[i + 1] || 0, d = B[i + 2] || 0, c1 = .5 * (c - a), c2 = a - 2.5 * b + 2 * c - .5 * d, c3 = .5 * (d - a) + 1.5 * (b - c); return ((c3 * f + c2) * f + c1) * f + b; };
const blep = (t, dt) => { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; };

class Voice {
  constructor(E) { this.E = E; this.on = false; this.f = [new Flt(E.sr), new Flt(E.sr)]; this.st = Array.from({ length: NS }, () => ({ type: '' })); this.m = new Float32Array(MODS.length); this.lp = new Float64Array(4); this.er = new Float32Array(4); this.ev = new Float32Array(4); this.fm = new Float32Array(BL); this.tl = null; this.id = 0; }
  start(note, vel, opt, id) {
    const E = this.E, P = E.P; this.on = true; this.note = note; this.vel = vel; this.t = 0; this.rel = -1; this.id = id; this.lp.fill(0); this.ev.fill(0); this.m.fill(0); this.f[0].reset(); this.f[1].reset();
    this.seed = P.lock ? (P.seed | 0) + (opt.take | 0) * 7919 : (Math.random() * 1e9) | 0; this.r = rng(this.seed); this.rnd = this.r() * 2 - 1; this.slice = opt.slice ?? -1; this.from = E.lastNote ?? note; E.lastNote = note;
    for (const s of this.st) { s.live = false; s.done = false; s.clip = -1; }
    this.vr = Array.from({ length: NS }, () => [this.r() * 2 - 1, this.r() * 2 - 1, this.r()]);
    this.tl = P.tl.on && P.tl.clips.length && !opt.solo ? P.tl.clips.map(c => ({ ...c, skip: this.r() * 100 >= (c.ch ?? 100), t: Math.max(0, c.t + (this.r() * 2 - 1) * (c.j || 0) / 1000) })) : null;
    if (this.tl) this.end = this.tl.reduce((a, c) => Math.max(a, c.t + c.d), 0);
  }
  init(i, s, clipSl) { // (re)démarre une source
    const st = this.st[i], sr = this.E.sr; if (st.type !== s.type) { for (const k in st) delete st[k]; st.type = s.type; } st.live = true; st.done = false; st.t = 0; st.first = true; st.g0 = 0; st.g1 = 0;
    if (s.type === 'wt' || s.type === 'va') { st.ph = st.ph || new Float64Array(8); for (let k = 0; k < 8; k++) st.ph[k] = k && !(s.type === 'wt' && k === 0) ? this.r() : 0; }
    if (s.type === 'noise') { st.z = new Float64Array(10); st.h = 0; }
    if (s.type === 'smp') { st.pos = 0; st.loop = 0; let k = clipSl ?? this.slice; const sl = s.slices || []; if (k < 0 && sl.length) { if (s.mode === 'keys') k = ((this.note - 36) % sl.length + sl.length) % sl.length; else if (s.mode === 'pick') k = s.pick | 0; else if (s.mode === 'rand') k = Math.floor(this.r() * sl.length); else if (s.mode === 'seq') k = (this.E.seq[i] = (this.E.seq[i] | 0) + 1) - 1; k = k >= 0 ? k % sl.length : k; } st.sl = k < sl.length ? k : -1; }
    if (s.type === 'gran') { st.g = st.g || Array.from({ length: 28 }, () => ({ on: 0 })); for (const g of st.g) g.on = 0; st.nx = 0; }
    if (s.type === 'str') { st.b = st.b || new Float32Array(8192); st.b.fill(0); st.w = 0; st.lp = 0; st.ex = 0; st.dc = 0; }
    if (s.type === 'modal') { st.c = new Float64Array(14); st.s = new Float64Array(14); st.a = null; st.nz = 1; }
  }
  mods(n) {
    const E = this.E, P = E.P, m = this.m, dt = n / E.sr;
    for (let i = 0; i < 4; i++) { const a = E.rv('e' + i + '.a', ENV.a, m), d = E.rv('e' + i + '.d', ENV.d, m), s = E.rv('e' + i + '.s', ENV.s, m) / 100, r = E.rv('e' + i + '.r', ENV.r, m), t = this.t + dt; let v; const X = x => (Math.exp(-5 * x) - .0067379) / .9932621;
      if (this.rel < 0) { v = t < a ? t / a : s + (1 - s) * (t - a > d ? 0 : X((t - a) / d)); this.er[i] = v; } else { const q = this.t - this.rel + dt; v = q >= r ? 0 : this.er[i] * X(q / r); } this.ev[i] = m[i] = v; }
    for (let i = 0; i < 4; i++) { const L = P.lfo[i], id = 'l' + i; let hz = E.rv(id + '.rate', LFO.rate, m); if (L.sync) hz = P.bpm / 60 * DIVS[Math.round(E.nv(id + '.rate', LFO.rate, m) * 10)][1]; if (L.trig) { this.lp[i] += hz * dt; } m[4 + i] = E.shape(L.shape | 0, L.trig ? this.lp[i] : E.gp[i], E.rv(id + '.skew', LFO.skew, m) / 100, L.trig ? this.seed + i : 77 + i); }
    for (let i = 0; i < 2; i++) { const T = E.rv('c' + i + '.time', CRV.time, m), v = E.rv('c' + i + '.var', CRV.var, m) / 100, C = P.crv[i]; let u = this.t / T; const cyc = Math.floor(u); u = C.loop ? u - cyc : Math.min(u, 1); this.cu = this.cu || [0, 0]; this.cu[i] = u; const N = C.pts.length - 1, p = u * N, k = Math.min(p | 0, N - 1), y = C.pts[k] + (C.pts[k + 1] - C.pts[k]) * (p - k); m[8 + i] = clamp(y + v * E.shape(5, this.t / T * 6, 0, this.seed + 9 + i), -1, 1); }
    for (let i = 0; i < 8; i++) m[10 + i] = E.P.v['m' + i] || 0; m[18] = this.vel; m[19] = (this.note - 60) / 60; m[20] = this.rnd;
  }
  block(n, bus) {
    const E = this.E, P = E.P, m = this.m, sr = E.sr; this.mods(n); const ab = [E.a, E.b]; for (const q of ab) { q[0].fill(0, 0, n); q[1].fill(0, 0, n); }
    const gl = E.rv('g.glide', GLOB.glide, m) / 1000, base = gl > .001 && this.t < gl * 5 ? this.note + (this.from - this.note) * Math.exp(-this.t / gl * 1.5) : this.note, vary = E.rv('g.vary', GLOB.vary, m) / 100; let alive = false, used = 0; this.fm.fill(0);
    for (let i = 0; i < P.src.length; i++) {
      const s = P.src[i]; if (!s || !s.on) continue; const st = this.st[i]; let amp, tp = 0, now = this.t;
      if (this.tl) { let c = -1; for (let k = 0; k < this.tl.length; k++) { const q = this.tl[k]; if (q.s === i && !q.skip && now >= q.t && now < q.t + q.d) c = (c < 0 || q.t > this.tl[c].t) ? k : c; }
        if (c < 0) { if (st.live) { if (st.g0 || st.g1) amp = 0; else { st.live = false; continue; } } else continue; }
        else { const q = this.tl[c], u = now - q.t; if (st.clip !== c || !st.live) { this.init(i, s, q.sl); st.clip = c; } amp = dB(q.g || 0); if (q.fi > 0 && u < q.fi) amp *= Math.sin(1.5708 * u / q.fi) ** 2; const rest = q.d - u - n / sr; if (q.fo > 0 && rest < q.fo) amp *= Math.sin(1.5708 * Math.max(0, rest) / q.fo) ** 2; if (rest <= 0) amp = 0; tp = (q.p0 || 0) + ((q.p1 || 0) - (q.p0 || 0)) * u / q.d; }
      } else { if (!st.live) this.init(i, s); amp = this.ev[s.env | 0]; if (!st.done && (this.rel < 0 ? !(P.v['e' + (s.env | 0) + '.s'] === 0 && amp <= .0001 && this.t > .05) : amp > 0)) alive = true; }
      if (st.done) continue;
      const id = E.sid[i], vr = this.vr[i], lv = E.rv(id.lvl, COMMON.lvl, m), pan = clamp(E.rv(id.pan, COMMON.pan, m) / 100 + vr[1] * vary * .3, -1, 1);
      const g = (lv <= -59.9 ? 0 : dB(lv + vr[1] * vary * 3)) * amp * (.3 + .7 * this.vel), gl0 = g * Math.min(1, 1 - pan), gr0 = g * Math.min(1, 1 + pan);
      const sm = E.P.v[id.semi] ?? .5, note = (s.type === 'smp' && !s.kt ? 60 : base) + real(COMMON.semi, clamp(sm, 0, 1)) + (E.nv(id.semi, COMMON.semi, m) - sm) * 72 + E.rv(id.fine, COMMON.fine, m) / 100 + tp + vr[0] * vary * 4 + E.bend;
      const L = E.tl, R = E.tr; this[s.type](st, s, id, L, R, n, 440 * Math.pow(2, (note - 69) / 12), note);
      if (st.first) { st.first = false; if (st.g0 === 0 && (s.type === 'smp' || amp > .9)) { st.g0 = gl0; st.g1 = gr0; } }
      const o = s.out | 0, dl = (gl0 - st.g0) / n, dr = (gr0 - st.g1) / n; let a = st.g0, b = st.g1; for (let k = 0; k < n; k++) { this.fm[k] = (L[k] + R[k]) * .5; a += dl; b += dr; L[k] *= a; R[k] *= b; } st.g0 = gl0; st.g1 = gr0; st.t += n / sr;
      if (o < 3) { if (o !== 1) { used |= 1; add(ab[0], L, R, n); } if (o !== 0) { used |= 2; add(ab[1], L, R, n); } } else add(bus[o - 3], L, R, n);
    }
    const F = P.flt; for (let j = 0; j < 2; j++) { const B = ab[j], id = 'f' + j; const key = E.rv(id + '.key', FLT.key, m) / 100, fc = E.rv(id + '.cut', FLT.cut, m) * Math.pow(2, (base - 60) / 12 * key); if (j === 1 && P.serial) add(B, ab[0][0], ab[0][1], n); this.f[j].run(B[0], B[1], n, F[j].type | 0, fc, E.rv(id + '.res', FLT.res, m) / 100, E.rv(id + '.drv', FLT.drv, m), E.rv(id + '.mix', FLT.mix, m) / 100); if (j === 1 || !P.serial) add(bus[F[j].out | 0], B[0], B[1], n); if (j === 0) this.fc = fc; }
    this.t += n / sr; if (this.tl ? this.t > this.end + .01 : (!alive && this.t > .01)) this.on = false;
  }
  wt(st, s, id, L, R, n, f) {
    const E = this.E, p = TYPES.wt.p, m = this.m, T = (s.sample && E.ut[s.sample]) || tableOf(s.table | 0), inc = f / E.sr, x = E.rv(id.p[0], p[0], m) / 100 * (WF - 1), wp = E.rv(id.p[1], p[1], m) / 100, N = E.rv(id.p[2], p[2], m), det = E.rv(id.p[3], p[3], m) / 100, fm = E.rv(id.p[4], p[4], m) / 100, off = E.rv(id.p[5], p[5], m) / 100;
    const k0 = Math.min(x | 0, WF - 2), fr = x - k0, x0 = st.x ?? x; L.fill(0, 0, n); R.fill(0, 0, n); st.x = x; const e = Math.pow(2, wp * 2), ng = 1 / Math.sqrt(N), M = clamp(Math.ceil(Math.log2(inc * WN * (1 + Math.abs(wp) * 2 + fm * 3))), 0, WM - 1), A = T[k0][M], B = T[k0 + 1][M];
    for (let u = 0; u < N; u++) { const sp = N > 1 ? u / (N - 1) * 2 - 1 : 0, d = inc * Math.pow(2, sp * det * .6 / 12), pl = ng * Math.min(1, 1 - sp * .8), pr = ng * Math.min(1, 1 + sp * .8); let ph = st.ph[u];
      for (let i = 0; i < n; i++) { ph += d * (1 + fm * 8 * this.fm[i]); ph -= Math.floor(ph); let q = ph + off; q -= Math.floor(q); if (wp) q = q < .5 ? .5 * Math.pow(q * 2, e) : 1 - .5 * Math.pow(2 - q * 2, e); const w = q * WN, k = w | 0, t = w - k, a = A[k] + (A[k + 1] - A[k]) * t, b = B[k] + (B[k + 1] - B[k]) * t, y = a + (b - a) * fr; L[i] += y * pl; R[i] += y * pr; } st.ph[u] = ph; }
  }
  va(st, s, id, L, R, n, f) {
    const E = this.E, p = TYPES.va.p, m = this.m, inc = Math.min(.45, f / E.sr), sh = E.rv(id.p[0], p[0], m) / 100 * 3, pw = clamp(E.rv(id.p[1], p[1], m) / 100, .03, .97), N = E.rv(id.p[2], p[2], m), det = E.rv(id.p[3], p[3], m) / 100, fm = E.rv(id.p[4], p[4], m) / 100, sub = E.rv(id.p[5], p[5], m) / 100; L.fill(0, 0, n); R.fill(0, 0, n); const ng = 1 / Math.sqrt(N), sg = Math.min(sh | 0, 2), fr = sh - sg;
    for (let u = 0; u < N; u++) { const sp = N > 1 ? u / (N - 1) * 2 - 1 : 0, d = inc * Math.pow(2, sp * det * .6 / 12), pl = ng * Math.min(1, 1 - sp * .8), pr = ng * Math.min(1, 1 + sp * .8); let ph = st.ph[u];
      for (let i = 0; i < n; i++) { ph += d * (1 + fm * 8 * this.fm[i]); ph -= Math.floor(ph);
        const sin = sg === 0 ? Math.sin(TAU * ph) : 0, tri = sg < 2 ? 1 - 4 * Math.abs(((ph + .25) % 1) - .5) : 0, saw = sg > 0 ? (2 * ph - 1 - blep(ph, d)) * .7 : 0; let sq = 0; if (sg === 2) { let q = ph - pw; if (q < 0) q += 1; sq = ((ph < pw ? 1 : -1) + blep(ph, d) - blep(q, d) - (2 * pw - 1)) * .6; }
        const y = sg === 0 ? sin + (tri - sin) * fr : sg === 1 ? tri + (saw - tri) * fr : saw + (sq - saw) * fr; L[i] += y * pl; R[i] += y * pr; } st.ph[u] = ph; }
    if (sub > 0) { let ph = st.ph[7]; for (let i = 0; i < n; i++) { ph += inc * .5; if (ph > 1) ph -= 1; const y = Math.sin(TAU * ph) * sub; L[i] += y; R[i] += y; } st.ph[7] = ph; }
  }
  noise(st, s, id, L, R, n, f) {
    const E = this.E, p = TYPES.noise.p, m = this.m, col = E.rv(id.p[0], p[0], m) / 100, rs = E.rv(id.p[1], p[1], m) / 100, gr = E.rv(id.p[2], p[2], m) / 100, wd = E.rv(id.p[3], p[3], m) / 100, z = st.z, sr = E.sr, r = this.r;
    const a = 1 - Math.exp(-TAU * Math.min(120 * Math.pow(150, col), sr * .45) / sr), hp = col > .6 ? (col - .6) * .8 : .002, lg = 1 + (1 - col) * 5, dens = 6 * Math.pow(3000, 1 - gr) / sr, g = Math.tan(Math.PI * clamp(f * 2, 30, sr * .4) / sr), k = 1.2 * Math.pow(.012, rs), a1 = 1 / (1 + g * (g + k)), a2 = g * a1;
    for (let i = 0; i < n; i++) { let x = r() * 2 - 1, y = r() * 2 - 1; if (gr > .01) { if (r() < dens) st.h = 1; st.h *= .985; const h = st.h * (1 + gr * 1.5); const w = Math.min(1, gr * 4); x *= 1 - w + h * w; y *= 1 - w + h * w; } y = x + (y - x) * wd;
      for (let c = 0; c < 2; c++) { const o = c * 5; let v = c ? y : x; z[o] += a * (v - z[o]); v = z[o] * lg * .5; z[o + 1] += hp * (v - z[o + 1]); v -= z[o + 1]; if (rs > .001) { const v3 = v - z[o + 3], v1 = a1 * z[o + 2] + a2 * v3, v2 = z[o + 3] + a2 * z[o + 2] + g * a2 * v3; z[o + 2] = 2 * v1 - z[o + 2]; z[o + 3] = 2 * v2 - z[o + 3]; const w = Math.min(1, rs * 3); v = v * (1 - w) + v1 * w * (.6 + Math.sqrt(k) * 1.5 + rs * .5) * (rs > .5 ? 1 : 1); } if (c) R[i] = v; else L[i] = v; } }
  }
  smp(st, s, id, L, R, n, f, note) {
    const E = this.E, p = TYPES.smp.p, m = this.m, S = E.smp[s.sample]; if (!S) { L.fill(0, 0, n); R.fill(0, 0, n); st.done = true; return; } const len = S.L.length; let a = E.rv(id.p[0], p[0], m) / 100, b = E.rv(id.p[1], p[1], m) / 100; if (b < a) { const t = a; a = b; b = t; }
    if (st.sl >= 0) { a = s.slices[st.sl] ?? 0; b = s.slices[st.sl + 1] ?? Math.max(b, a); } a *= len; b *= len; const span = Math.max(16, b - a), rate = S.sr / E.sr * Math.pow(2, (note - 60) / 12) * E.rv(id.p[3], p[3], m), loop = s.loop && !(this.rel >= 0 && s.loop === 3), xf = loop ? Math.min(span * .5, E.rv(id.p[2], p[2], m) / 100 * span * .5) : 0, fd = .002 * S.sr; let q = st.pos;
    for (let i = 0; i < n; i++) { let l = 0, r = 0; if (loop) { if (q >= span) q = xf + (q - span) % Math.max(1, span - xf); } else if (q >= span) { st.done = true; L[i] = R[i] = 0; continue; }
      const at = s.rev ? b - 1 - q : a + q; l = herm(S.L, at); r = S.R === S.L ? l : herm(S.R, at);
      if (loop && q > span - xf) { const t = (q - span + xf) / xf, q2 = q - span + xf, w0 = Math.cos(t * 1.5708), w1 = Math.sin(t * 1.5708), at2 = s.rev ? b - 1 - q2 : a + q2; l = l * w0 + herm(S.L, at2) * w1; r = r * w0 + herm(S.R, at2) * w1; } else if (!loop && span - q < fd) { const t = (span - q) / fd; l *= t; r *= t; }
      L[i] = l; R[i] = r; q += rate; } st.pos = q; st.abs = (s.rev ? b - q : a + q) / len;
  }
  gran(st, s, id, L, R, n, f, note) {
    const E = this.E, p = TYPES.gran.p, m = this.m, S = E.smp[s.sample]; L.fill(0, 0, n); R.fill(0, 0, n); if (!S) { st.done = true; return; } const len = S.L.length, pos = E.rv(id.p[0], p[0], m) / 100, sz = E.rv(id.p[1], p[1], m) / 1000, dn = E.rv(id.p[2], p[2], m), sp = E.rv(id.p[3], p[3], m) / 100, pr = E.rv(id.p[4], p[4], m) / 100, dr = E.rv(id.p[5], p[5], m) / 100, sr = E.sr, r = this.r;
    let c = pos + dr * st.t * S.sr / len; c -= Math.floor(c); st.abs = c; st.nx -= n; while (st.nx <= 0) { st.nx += sr / dn * (.6 + .8 * r()); const g = st.g.find(g => !g.on); if (g) { g.on = 1; g.age = 0; g.len = sz * sr; g.inc = S.sr / sr * Math.pow(2, (note - 60 + (r() * 2 - 1) * pr * 12) / 12); g.pos = clamp((c + (r() * 2 - 1) * sp * .5) * len, 0, Math.max(0, len - g.len * g.inc - 4)); const w = r() * 2 - 1, wd = Math.min(1, .3 + sp); g.l = Math.min(1, 1 - w * wd); g.r = Math.min(1, 1 + w * wd); } }
    const ng = 1.3 / Math.sqrt(Math.max(1, dn * sz)); for (const g of st.g) { if (!g.on) continue; for (let i = 0; i < n; i++) { if (g.age >= g.len) { g.on = 0; break; } const w = HANN[g.age / g.len * 512 | 0] * ng, k = g.pos | 0, t = g.pos - k; L[i] += ((S.L[k] || 0) + ((S.L[k + 1] || 0) - (S.L[k] || 0)) * t) * w * g.l; R[i] += ((S.R[k] || 0) + ((S.R[k + 1] || 0) - (S.R[k] || 0)) * t) * w * g.r; g.pos += g.inc; g.age++; } }
  }
  str(st, s, id, L, R, n, f) {
    const E = this.E, p = TYPES.str.p, m = this.m, sr = E.sr, T = E.rv(id.p[0], p[0], m), br = E.rv(id.p[1], p[1], m) / 100, pk = E.rv(id.p[2], p[2], m) / 100, bl = E.rv(id.p[3], p[3], m) / 100, r = this.r, a = .12 + .86 * br, w0 = TAU * f / sr, del = Math.atan2((1 - a) * Math.sin(w0), 1 - (1 - a) * Math.cos(w0)) / w0, d = clamp(sr / f - del, 2, 8000), fb = Math.pow(10, -3 / (f * T)), b = st.b, per = sr / f, tap = Math.max(1, per * (.04 + pk * .46)); let w = st.w, lp = st.lp;
    for (let i = 0; i < n; i++) { let x = 0; if (st.ex < per) x = (r() * 2 - 1) * .9; else if (bl) x = (r() * 2 - 1) * bl * .12; st.ex++; let q = w - d; if (q < 0) q += 8192; const k = q | 0, t = q - k, y = b[k] + (b[(k + 1) & 8191] - b[k]) * t; lp += a * (y - lp); b[w] = x + lp * fb; let c = w - tap; if (c < 0) c += 8192; const o = b[w] - b[c | 0] * .7; st.dc += .001 * (o - st.dc); L[i] = R[i] = (o - st.dc) * .75; w = (w + 1) & 8191; } st.w = w; st.lp = lp;
  }
  modal(st, s, id, L, R, n, f) {
    const E = this.E, p = TYPES.modal.p, m = this.m, sr = E.sr, mt = E.rv(id.p[0], p[0], m) / 100, T = E.rv(id.p[1], p[1], m), br = E.rv(id.p[2], p[2], m) / 100, hit = E.rv(id.p[3], p[3], m) / 100, r = this.r; L.fill(0, 0, n); R.fill(0, 0, n);
    if (!st.a) { st.a = Array.from({ length: 14 }, (_, k) => Math.pow(.35 + .62 * br, k) * (.35 + .65 * Math.abs(Math.sin((k + 1) * (.7 + hit * 2)))) * .5); st.j = Array.from({ length: 14 }, () => r() * 2 - 1); st.c.fill(1); }
    for (let k = 0; k < 14; k++) { const h = k + 1, ra = Math.pow(h, 1 + mt * .75) * (1 + st.j[k] * mt * .06), w = TAU * f * ra / sr; if (w > 2.8) continue; const de = Math.exp(-6.9 / (T / (1 + k * (.9 - .7 * br)) * sr)), cs = Math.cos(w) * de, sn = Math.sin(w) * de, pl = 1 - .35 * st.j[k], pr = 1 + .35 * st.j[k], A = st.a[k]; let x = st.c[k], y = st.s[k]; if (x * x + y * y < 1e-12) continue; for (let i = 0; i < n; i++) { const t = x * cs - y * sn; y = x * sn + y * cs; x = t; L[i] += y * A * pl; R[i] += y * A * pr; } st.c[k] = x; st.s[k] = y; }
    if (st.nz > .001) { const de = Math.exp(-1 / ((.001 + hit * .02) * sr)); for (let i = 0; i < n; i++) { const x = (r() * 2 - 1) * st.nz * hit * .7; st.nz *= de; L[i] += x; R[i] += x; } }
  }
}
function add(B, L, R, n) { const a = B[0], b = B[1]; for (let i = 0; i < n; i++) { a[i] += L[i]; b[i] += R[i]; } }

class Engine {
  constructor(sr) {
    this.sr = sr; const F = () => new Float32Array(BL); this.a = [F(), F()]; this.b = [F(), F()]; this.tl = F(); this.tr = F(); this.bus = [0, 1, 2].map(() => [F(), F()]); this.gp = new Float64Array(4); this.gm = new Float32Array(MODS.length); this.smp = {}; this.ut = {}; this.seq = []; this.bend = 0; this.take = 0;
    this.sid = Array.from({ length: NS }, (_, i) => ({ lvl: `s${i}.lvl`, pan: `s${i}.pan`, semi: `s${i}.semi`, fine: `s${i}.fine`, p: [0, 1, 2, 3, 4, 5].map(k => `s${i}.p${k}`) }));
    this.fx = [0, 1, 2].map(() => [null, null, null, null]); this.setPatch(initPatch()); this.V = Array.from({ length: NV }, () => new Voice(this)); this.n = 0; this.ring = [new Float32Array(sr * 12 | 0), new Float32Array(sr * 12 | 0)]; this.rw = 0; this.dc = new Float64Array(4); this.lastV = null; this.gv = 0;
  }
  setPatch(P) { this.P = P; const r = {}; for (const m of P.mod) if (MI[m.s] !== undefined) (r[m.d] = r[m.d] || []).push({ s: MI[m.s], a: m.a }); this.rt = r; P.lanes.forEach((l, i) => l.fx.forEach((f, j) => { if (!f) this.fx[i][j] = null; else if (!this.fx[i][j] || this.fx[i][j].type !== f.type) this.fx[i][j] = new Fx(f.type, this.sr); })); }
  setSample(id, L, R, sr) { this.smp[id] = { L, R: R || L, sr }; delete this.ut[id]; }
  useTable(id) { const S = this.smp[id]; if (S && !this.ut[id]) this.ut[id] = tableFromSample(S.L, S.sr); }
  nv(id, s, m) { let x = this.P.v[id]; if (x === undefined) x = defOf(s); const r = this.rt[id]; if (r) for (let k = 0; k < r.length; k++) x += r[k].a * m[r[k].s]; return x < 0 ? 0 : x > 1 ? 1 : x; }
  rv(id, s, m) { return real(s, this.nv(id, s, m)); }
  shape(k, ph, sk, seed) { let c = Math.floor(ph), u = ph - c; if (sk) { const c = .5 + sk * .49; u = u < c ? u / c * .5 : .5 + (u - c) / (1 - c) * .5; } switch (k) { case 0: return Math.sin(TAU * u); case 1: return 1 - 4 * Math.abs(((u + .25) % 1) - .5); case 2: return 2 * u - 1; case 3: return u < .5 ? 1 : -1; case 4: return hash(c, seed); default: { const a = hash(c, seed), b = hash(c + 1, seed), t = u * u * (3 - 2 * u); return a + (b - a) * t; } } }
  noteOn(note, vel = .8, opt = {}) { if (this.P.mono && !this.P.tl.on) for (const v of this.V) if (v.on && v.rel < 0) v.rel = v.t; let v = this.V.find(v => !v.on); if (!v) v = this.V.reduce((a, b) => ((b.rel >= 0) - (a.rel >= 0) || a.id - b.id) > 0 ? b : a); v.start(note, vel, { take: opt.take ?? (this.P.lock ? 0 : 0), ...opt }, ++this.n); this.lastV = v; return v; }
  noteOff(note) { for (const v of this.V) if (v.on && v.note === note && v.rel < 0) v.rel = v.t; }
  panic() { for (const v of this.V) v.on = false; for (const l of this.fx) l.forEach((f, j) => { if (f) l[j] = new Fx(f.type, this.sr); }); }
  render(L, R, N) { for (let o = 0; o < N; o += BL) this.chunk(L, R, o, Math.min(BL, N - o)); }
  chunk(L, R, o, n) {
    const P = this.P, bus = this.bus, m = this.gm, dt = n / this.sr; for (const b of bus) { b[0].fill(0); b[1].fill(0); }
    for (let i = 0; i < 4; i++) { const id = 'l' + i + '.rate'; this.gp[i] += (P.lfo[i].sync ? P.bpm / 60 * DIVS[Math.round(this.nv(id, LFO.rate, m) * 10)][1] : this.rv(id, LFO.rate, m)) * dt; }
    for (const v of this.V) if (v.on) v.block(n, bus);
    const lv = this.lastV; if (lv && lv.on) m.set(lv.m); else { for (let i = 0; i < 4; i++) { m[i] = 0; if (!P.lfo[i].trig) m[4 + i] = this.shape(P.lfo[i].shape | 0, this.gp[i], 0, 77 + i); } for (let i = 0; i < 8; i++) m[10 + i] = P.v['m' + i] || 0; }
    const oL = this.tl, oR = this.tr; oL.fill(0); oR.fill(0); const q = [0, 0, 0, 0, 0];
    for (let i = 0; i < 3; i++) { const l = P.lanes[i], B = bus[i]; for (let j = 0; j < 4; j++) { const f = l.fx[j]; if (!f || !f.on) continue; const S = FX[f.type].p; for (let k = 0; k < 5; k++) q[k] = S[k] ? this.rv(`x${i}${j}.q${k}`, S[k], m) : 0; this.fx[i][j].run(B[0], B[1], n, q, f, P.bpm); }
      const lv = this.rv(`x${i}.lvl`, LANE.lvl, m), g = lv <= -59.9 || l.mute ? 0 : dB(lv), pan = this.rv(`x${i}.pan`, LANE.pan, m) / 100, gl = g * Math.min(1, 1 - pan), gr = g * Math.min(1, 1 + pan), D = l.out > i && l.out < 3 ? bus[l.out] : null; for (let k = 0; k < n; k++) { const a = B[0][k] * gl, b = B[1][k] * gr; if (D) { D[0][k] += a; D[1][k] += b; } else { oL[k] += a; oR[k] += b; } } }
    const g = dB(this.rv('g.vol', GLOB.vol, m)), d = this.dc, lim = x => { const a = Math.abs(x); return a < .8 ? x : Math.sign(x) * (.8 + .19 * Math.tanh((a - .8) / .19)); }, RN = this.ring[0].length; if (!this.gv) this.gv = g;
    for (let k = 0; k < n; k++) { this.gv += .01 * (g - this.gv); let a = oL[k] * this.gv, b = oR[k] * this.gv; if (!(a > -1e4 && a < 1e4)) a = 0; if (!(b > -1e4 && b < 1e4)) b = 0; d[0] += .0006 * (a - d[0]); d[1] += .0006 * (b - d[1]); a = lim(a - d[0]); b = lim(b - d[1]); L[o + k] = a; R[o + k] = b; this.ring[0][this.rw] = a; this.ring[1][this.rw] = b; if (++this.rw === RN) this.rw = 0; }
  }
  grab(sec) { const N = this.ring[0].length, n = Math.min(N, Math.floor(sec * this.sr)), L = new Float32Array(n), R = new Float32Array(n); let p = (this.rw - n + N) % N; for (let i = 0; i < n; i++) { L[i] = this.ring[0][p]; R[i] = this.ring[1][p]; if (++p === N) p = 0; } return { L, R, sr: this.sr }; }
  state() { const v = this.lastV, on = v && v.on; return { n: this.V.reduce((a, v) => a + (v.on ? 1 : 0), 0), m: Array.from(this.gm), t: on ? v.t : -1, cu: on ? v.cu : null, fc: on ? v.fc : 0, pos: this.V.filter(v => v.on).flatMap(v => v.st.map((s, i) => s.live && !s.done && s.abs !== undefined ? [i, s.abs] : null).filter(Boolean)) }; }
}

/* ---------- Patch ---------- */
function newSrc(type, name) { return { type, on: true, name: name || TYPES[type].n, out: 0, env: 0, table: 0, sample: null, loop: 0, rev: false, kt: type === 'gran', mode: 'full', pick: 0, slices: [] }; }
function initPatch() { return { name: 'Vierge', v: {}, src: [newSrc('wt', 'Onde')], flt: [{ type: 0, out: 0 }, { type: 0, out: 1 }], serial: false, lfo: [0, 1, 2, 3].map(i => ({ shape: i === 3 ? 5 : 0, trig: true, sync: false })), crv: [0, 1].map(() => ({ loop: false, pts: Array.from({ length: 33 }, (_, i) => i / 16 - 1) })), mac: ['Macro 1', 'Macro 2', 'Macro 3', 'Macro 4', 'Macro 5', 'Macro 6', 'Macro 7', 'Macro 8'], mod: [], lanes: [0, 1, 2].map(() => ({ out: 3, mute: false, fx: [null, null, null, null] })), tl: { on: false, clips: [] }, bpm: 120, seed: 4181, lock: false, mono: false }; }
// Écrit une valeur réelle dans le patch
const put = (P, id, r) => { const s = spec(id, P); if (!s) throw Error('paramètre inconnu ' + id); P.v[id] = norm(s, r); return P; };

/* ---------- Rendu hors ligne ---------- */
function* offline(P, samples, o) { // o: note, vel, hold, len (s), sr, take
  const sr = o.sr || 48000, E = new Engine(sr); for (const k in samples) E.setSample(k, samples[k].L, samples[k].R, samples[k].sr); for (const s of P.src) if (s && s.type === 'wt' && s.sample) E.useTable(s.sample);
  E.setPatch(P.lock ? P : { ...P, lock: true }); const N = Math.ceil(o.len * sr), L = new Float32Array(N), R = new Float32Array(N), h = o.hold === undefined ? N : Math.floor(o.hold * sr); E.noteOn(o.note ?? 60, o.vel ?? .85, { take: o.take | 0, slice: o.slice, solo: o.solo }); let rel = false;
  for (let i = 0; i < N; i += BL) { if (!rel && i >= h) { E.noteOff(o.note ?? 60); rel = true; } E.chunk(L, R, i, Math.min(BL, N - i)); if ((i / BL) % 256 === 255) yield i / N; } return { L, R, sr };
}
const run = it => { let r; do r = it.next(); while (!r.done); return r.value; };
function trim(A, th = 6e-5) { let e = A.L.length; while (e > 1 && Math.abs(A.L[e - 1]) < th && Math.abs(A.R[e - 1]) < th) e--; e = Math.min(A.L.length, e + Math.floor(A.sr * .01)); return { L: A.L.slice(0, e), R: A.R.slice(0, e), sr: A.sr }; }
function seamless(A, pre, len, xf) { const sr = A.sr, p = Math.floor(pre * sr), n = Math.floor(len * sr), x = Math.min(Math.floor(xf * sr), n), f = c => { const o = A[c].slice(p, p + n); for (let i = 0; i < x; i++) { const t = i / x * 1.5708; o[i] = o[i] * Math.sin(t) + (A[c][p + n + i] || 0) * Math.cos(t); } return o; }; return { L: f('L'), R: f('R'), sr }; }
function wav(A, bits = 24) { const n = A.L.length, B = bits / 8, D = new DataView(new ArrayBuffer(44 + n * 2 * B)), s = (o, t) => [...t].forEach((c, i) => D.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); D.setUint32(4, 36 + n * 2 * B, true); s(8, 'WAVEfmt '); D.setUint32(16, 16, true); D.setUint16(20, 1, true); D.setUint16(22, 2, true); D.setUint32(24, A.sr, true); D.setUint32(28, A.sr * 2 * B, true); D.setUint16(32, 2 * B, true); D.setUint16(34, bits, true); s(36, 'data'); D.setUint32(40, n * 2 * B, true); let o = 44; for (let i = 0; i < n; i++) for (const X of [A.L, A.R]) { const v = Math.round(clamp(X[i], -1, 1) * 8388607); D.setUint8(o, v & 255); D.setInt16(o + 1, v >> 8, true); o += 3; } return D.buffer; }

const API = { BL, NS, Engine, TYPES, COMMON, FLT, ENV, LFO, CRV, FX, LANE, GLOB, SHAPES, FTYPES, DIST, DIVS, TABLES, MODS, MI, spec, real, norm, defOf, clamp, dB, rng, tableOf, tableFromSample, detect, newSrc, initPatch, put, offline, run, trim, seamless, wav, Flt };
G.SE = API; if (typeof module !== 'undefined') module.exports = API;

if (typeof registerProcessor === 'function') registerProcessor('sampler-engine', class extends AudioWorkletProcessor {
  constructor() { super(); this.e = new Engine(sampleRate); this.k = 0; this.port.onmessage = ({ data: d }) => command(this.e, d, m => this.port.postMessage(m)); }
  process(_, [o]) { const l = o[0], r = o[1] || o[0]; this.e.render(l, r, l.length); if (++this.k % 12 === 0) this.port.postMessage({ t: 'st', s: this.e.state() }); return true; }
});
if (typeof registerProcessor === 'function') registerProcessor('sampler-rec', class extends AudioWorkletProcessor { // micro : renvoie des blocs bruts
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process([i]) { const x = i[0]; if (x) for (let k = 0; k < x.length; k++) { this.b[this.n++] = x[k]; if (this.n === 2048) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(2048); this.n = 0; } } return true; }
});
function command(e, d, reply) {
  switch (d.t) { case 'p': e.P.v[d.id] = d.v; break; case 'patch': e.setPatch(d.p); for (const s of d.p.src) if (s && s.type === 'wt' && s.sample) e.useTable(s.sample); break; case 'smp': e.setSample(d.id, d.L, d.R, d.sr); break; case 'on': e.noteOn(d.n, d.v, d.o || {}); break; case 'off': e.noteOff(d.n); break; case 'panic': e.panic(); break; case 'bend': e.bend = d.v; break; case 'grab': { reply({ t: 'grab', k: d.k, a: e.grab(d.sec) }); break; } }
}
API.command = command;
}
samplerEngine(typeof globalThis !== 'undefined' ? globalThis : self);
