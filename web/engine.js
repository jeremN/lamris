// Fiches des réglages, format des sons, et pont vers le moteur en Rust (dossier engine/, compilé dans dsp.js).
// Le même fichier tourne dans l'AudioWorklet, dans la page (rendu hors ligne) et dans Node (tests).
function samplerEngine(G) {
'use strict';
const BL = 64, TAU = Math.PI * 2, NS = 8;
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

// Forme d'un modulateur, pour le dessin (le moteur a la sienne dans engine/src/math.rs)
const shape = (k, ph, sk, seed) => { let c = Math.floor(ph), u = ph - c; if (sk) { const c = .5 + sk * .49; u = u < c ? u / c * .5 : .5 + (u - c) / (1 - c) * .5; } switch (k) { case 0: return Math.sin(TAU * u); case 1: return 1 - 4 * Math.abs(((u + .25) % 1) - .5); case 2: return 2 * u - 1; case 3: return u < .5 ? 1 : -1; case 4: return hash(c, seed); default: { const a = hash(c, seed), b = hash(c + 1, seed), t = u * u * (3 - 2 * u); return a + (b - a) * t; } } };
const TABLES = ['Classique', 'Impulsion', 'Orgue brisé', 'Formants', 'Verre', 'Rouille'].map(n => ({ n }));

/* ---------- Moteur compilé ---------- */
let module_ = null;
const bytes = () => { const s = atob(G.SAMPLER_DSP), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b; };
function setModule(m) { module_ = m; }
const instance = () => { if (!module_) throw Error('moteur pas encore chargé'); return new WebAssembly.Instance(module_, {}).exports; };
// La mémoire du moteur peut grandir à chaque réservation : on ne regarde son adresse qu'après.
const copyIn = (x, L, R) => { const l = x.left(L.length); new Float32Array(x.memory.buffer, l, L.length).set(L); const two = R && R !== L; const p = x.right(two ? L.length : 0); if (two) new Float32Array(x.memory.buffer, p, L.length).set(R); };
const WN = 1024, WF = 16, WM = 9;
function table(k, L, sr) { const x = instance(); if (L) copyIn(x, L); x.table(k, sr || 0); const A = new Float32Array(x.memory.buffer, x.floats(), WF * WM * (WN + 1)).slice(); return Array.from({ length: WF }, (_, f) => Array.from({ length: WM }, (_, m) => A.subarray((f * WM + m) * (WN + 1), (f * WM + m + 1) * (WN + 1)))); } // [image][finesse] -> 1025 points
const tableOf = i => { const T = TABLES[i] || TABLES[0]; return T.t || (T.t = table(TABLES.indexOf(T))); };
const tableFromSample = (L, sr) => table(-1, L, sr);
function detect(L, R, sr, sens, gapMs) { const x = instance(); copyIn(x, L, R); const n = x.detect(sr, sens, gapMs); return Array.from(new Float64Array(x.memory.buffer, x.numbers(), n)); }

// Place de chaque réglage dans le moteur ; même ordre que engine/src/patch.rs
const KEYS = { s: ['lvl', 'pan', 'semi', 'fine', 'p0', 'p1', 'p2', 'p3', 'p4', 'p5'], f: ['cut', 'res', 'drv', 'mix', 'key'], e: ['a', 'd', 's', 'r'], l: ['rate', 'skew'], c: ['time', 'var'], m: [''], x: ['lvl', 'pan'], q: ['q0', 'q1', 'q2', 'q3', 'q4'], g: ['vol', 'vary', 'glide'] };
const IDS = []; const ids = (c, n, name) => { for (let i = 0; i < n; i++) for (const k of KEYS[c]) IDS.push(name(i) + (k && '.' + k)); };
ids('s', 8, i => 's' + i); ids('f', 2, i => 'f' + i); ids('e', 4, i => 'e' + i); ids('l', 4, i => 'l' + i); ids('c', 2, i => 'c' + i); ids('m', 8, i => 'm' + i); ids('x', 3, i => 'x' + i); ids('q', 12, i => 'x' + (i >> 2) + (i & 3)); ids('g', 1, () => 'g');
const PID = new Map(IDS.map((k, i) => [k, i])), TN = Object.keys(TYPES), FN = Object.keys(FX), MODES = ['full', 'keys', 'pick', 'seq', 'rand'], KIND = { lin: 0, exp: 1, int: 2 };
function flat(P, slot) { // met le son à plat, dans l'ordre lu par Patch::read
  const o = [P.serial, P.bpm, P.seed | 0, P.lock, P.mono, P.tl.on]; for (const f of P.flt) o.push(f.type | 0, f.out | 0); for (const l of P.lfo) o.push(l.shape | 0, l.trig, l.sync); for (const c of P.crv) o.push(c.loop, c.pts.length, ...c.pts);
  for (let i = 0; i < NS; i++) { const s = P.src[i]; if (!s) { o.push(0); continue; } const sl = s.slices || []; o.push(1, TN.indexOf(s.type), s.on, s.out | 0, s.env | 0, s.table | 0, s.sample ? slot(s.sample) : -1, s.loop | 0, s.rev, s.kt, Math.max(0, MODES.indexOf(s.mode)), s.pick | 0, sl.length); for (const x of sl) o.push(x); }
  for (const l of P.lanes) { o.push(l.out | 0, l.mute); for (const f of l.fx) o.push(f ? FN.indexOf(f.type) : -1, f && f.on, f ? f.model | 0 : 0, f && f.sync); }
  o.push(P.tl.clips.length); for (const c of P.tl.clips) o.push(c.s, c.t, c.d, c.fi || 0, c.fo || 0, c.g || 0, c.p0 || 0, c.p1 || 0, c.ch ?? 100, c.j || 0, c.sl ?? -2);
  for (const id of IDS) { const s = spec(id, P); if (!s) { o.push(0, 3, 0, 0); continue; } const v = P.v[id]; o.push(typeof v === 'number' ? v : id[0] === 'm' ? 0 : defOf(s), KIND[s.k], s.a, s.b); }
  const R = P.mod.filter(m => MI[m.s] !== undefined && PID.has(m.d)); o.push(R.length); for (const m of R) o.push(PID.get(m.d), MI[m.s], m.a); return o;
}
class Engine {
  constructor(sr, ring = 12) { this.sr = sr; this.x = instance(); this.x.start(sr, ring); this.slots = new Map(); this.setPatch(initPatch()); }
  slot(id) { let k = this.slots.get(id); if (k === undefined) this.slots.set(id, k = this.slots.size); return k; }
  setPatch(P) { this.P = P; const o = flat(P, id => this.slot(id)), p = this.x.input(o.length); new Float64Array(this.x.memory.buffer, p, o.length).set(o); this.x.patch(); }
  setParam(id, v) { this.P.v[id] = v; const k = PID.get(id); if (k !== undefined) this.x.set(k, v); }
  setQuality(k) { this.x.quality(k); }
  morph(v, sec) { this.P.v = v; const o = IDS.map(id => { const s = spec(id, this.P); return typeof v[id] === 'number' ? v[id] : !s || id[0] === 'm' ? 0 : defOf(s); }), p = this.x.input(o.length); new Float64Array(this.x.memory.buffer, p, o.length).set(o); this.x.morph(sec); }
  setSample(id, L, R, sr) { copyIn(this.x, L, R); this.x.sample(this.slot(id), sr); this.tables(id); }
  tables(only) { for (const s of this.P.src) if (s && s.type === 'wt' && s.sample && (!only || s.sample === only)) this.x.use_table(this.slot(s.sample)); }
  noteOn(note, vel = .8, o = {}) { this.x.on(note, vel, o.take | 0, o.slice ?? -1, o.solo ? 1 : 0, Math.random() * 4294967296 >>> 0); }
  noteOff(note) { this.x.off(note); }
  panic() { this.x.panic(); }
  set bend(v) { this.x.bend(v); }
  render(L, R, N, at = 0) { for (let o = 0; o < N; o += 4096) { const n = Math.min(4096, N - o); this.x.render(n); const b = this.x.memory.buffer; L.set(new Float32Array(b, this.x.out(0), n), at + o); R.set(new Float32Array(b, this.x.out(1), n), at + o); } }
  grab(sec) { const n = this.x.grab(sec), A = new Float32Array(this.x.memory.buffer, this.x.floats(), n * 2); return { L: A.slice(0, n), R: A.slice(n), sr: this.sr }; }
  state() { const n = this.x.state(), A = new Float64Array(this.x.memory.buffer, this.x.numbers(), n), k = 5 + MODS.length, pos = []; for (let i = k; i < n; i += 2) pos.push([A[i], A[i + 1]]); return { n: A[0], m: Array.from(A.subarray(5, k)), t: A[1], cu: A[3] < 0 ? null : [A[3], A[4]], fc: A[2], pos }; }
}

// Joue une partition : ev = [temps en s, note, vélocité (0 pour relâcher)], triés. Sert en direct et hors ligne.
class Seq {
  constructor(E) { this.E = E; this.ev = []; this.held = new Set(); }
  set(d, now) { for (const n of this.held) this.E.noteOff(n); this.held.clear(); this.ev = d.ev || []; this.len = d.len; this.t0 = d.t0; this.loop = d.loop; this.n = this.i = 0; const p = now - d.t0; if (p <= 0 || !this.ev.length) return; this.n = this.loop ? Math.floor(p / this.len) : 0; this.i = this.ev.findIndex(e => e[0] >= p - this.n * this.len); if (this.i < 0) this.next(); }
  next() { this.i = 0; this.n++; if (!this.loop) this.ev = []; }
  run(now, dt) { while (this.ev.length) { const [t, n, v] = this.ev[this.i]; if (this.t0 + this.n * this.len + t >= now + dt) return; if (v) { this.E.noteOn(n, v); this.held.add(n); } else { this.E.noteOff(n); this.held.delete(n); } if (++this.i >= this.ev.length) this.next(); } }
}

/* ---------- Patch ---------- */
function newSrc(type, name) { return { type, on: true, name: name || TYPES[type].n, out: 0, env: 0, table: 0, sample: null, loop: 0, rev: false, kt: type === 'gran', mode: 'full', pick: 0, slices: [] }; }
function initPatch() { return { name: 'Vierge', v: {}, src: [newSrc('wt', 'Onde')], flt: [{ type: 0, out: 0 }, { type: 0, out: 1 }], serial: false, lfo: [0, 1, 2, 3].map(i => ({ shape: i === 3 ? 5 : 0, trig: true, sync: false })), crv: [0, 1].map(() => ({ loop: false, pts: Array.from({ length: 33 }, (_, i) => i / 16 - 1) })), mac: ['Macro 1', 'Macro 2', 'Macro 3', 'Macro 4', 'Macro 5', 'Macro 6', 'Macro 7', 'Macro 8'], mod: [], lanes: [0, 1, 2].map(() => ({ out: 3, mute: false, fx: [null, null, null, null] })), tl: { on: false, clips: [] }, bpm: 120, seed: 4181, lock: false, mono: false }; }
// Écrit une valeur réelle dans le patch
const put = (P, id, r) => { const s = spec(id, P); if (!s) throw Error('paramètre inconnu ' + id); P.v[id] = norm(s, r); return P; };

/* ---------- Rendu hors ligne ---------- */
function* offline(P, samples, o) { // o: note, vel, hold, len (s), sr, take
  const sr = o.sr || 48000, E = new Engine(sr, 0), used = new Set(P.src.map(s => s && s.sample)); E.setQuality(o.q || 1); E.setPatch(P.lock ? P : { ...P, lock: true }); for (const k in samples) if (used.has(k) && samples[k]) E.setSample(k, samples[k].L, samples[k].R, samples[k].sr);
  const N = Math.ceil(o.len * sr), L = new Float32Array(N), R = new Float32Array(N), h = o.hold === undefined ? N : Math.floor(o.hold * sr); E.noteOn(o.note ?? 60, o.vel ?? .85, { take: o.take | 0, slice: o.slice, solo: o.solo }); let rel = false;
  for (let i = 0; i < N; i += BL) { if (!rel && i >= h) { E.noteOff(o.note ?? 60); rel = true; } E.render(L, R, Math.min(BL, N - i), i); if ((i / BL) % 256 === 255) yield i / N; } return { L, R, sr };
}
const run = it => { let r; do r = it.next(); while (!r.done); return r.value; };
function trim(A, th = 6e-5) { let e = A.L.length; while (e > 1 && Math.abs(A.L[e - 1]) < th && Math.abs(A.R[e - 1]) < th) e--; e = Math.min(A.L.length, e + Math.floor(A.sr * .01)); return { L: A.L.slice(0, e), R: A.R.slice(0, e), sr: A.sr }; }
function seamless(A, pre, len, xf) { const sr = A.sr, p = Math.floor(pre * sr), n = Math.floor(len * sr), x = Math.min(Math.floor(xf * sr), n), f = c => { const o = A[c].slice(p, p + n); for (let i = 0; i < x; i++) { const t = i / x * 1.5708; o[i] = o[i] * Math.sin(t) + (A[c][p + n + i] || 0) * Math.cos(t); } return o; }; return { L: f('L'), R: f('R'), sr }; }
function wav(A, bits = 24) { const n = A.L.length, B = bits / 8, D = new DataView(new ArrayBuffer(44 + n * 2 * B)), s = (o, t) => [...t].forEach((c, i) => D.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); D.setUint32(4, 36 + n * 2 * B, true); s(8, 'WAVEfmt '); D.setUint32(16, 16, true); D.setUint16(20, 1, true); D.setUint16(22, 2, true); D.setUint32(24, A.sr, true); D.setUint32(28, A.sr * 2 * B, true); D.setUint16(32, 2 * B, true); D.setUint16(34, bits, true); s(36, 'data'); D.setUint32(40, n * 2 * B, true); let o = 44; for (let i = 0; i < n; i++) for (const X of [A.L, A.R]) { const v = Math.round(clamp(X[i], -1, 1) * 8388607); D.setUint8(o, v & 255); D.setInt16(o + 1, v >> 8, true); o += 3; } return D.buffer; }

// Dans la page, la compilation se fait à côté ; l'AudioWorklet reçoit le même programme à sa création.
let ready = Promise.resolve();
if (typeof module !== 'undefined' && typeof require === 'function') { G.SAMPLER_DSP = require('./dsp.js'); setModule(new WebAssembly.Module(bytes())); }
else if (G.SAMPLER_DSP) { ready = (async () => setModule(await WebAssembly.compile(bytes())))(); ready.catch(() => {}); }

const API = { BL, NS, Engine, Seq, TYPES, COMMON, FLT, ENV, LFO, CRV, FX, LANE, GLOB, SHAPES, FTYPES, DIST, DIVS, TABLES, MODS, MI, spec, real, norm, defOf, clamp, dB, rng, shape, ready, bytes, tableOf, tableFromSample, detect, newSrc, initPatch, put, offline, run, trim, seamless, wav };
G.SE = API; if (typeof module !== 'undefined') module.exports = API;

if (typeof registerProcessor === 'function') registerProcessor('sampler-engine', class extends AudioWorkletProcessor {
  constructor(o) { super(); setModule(new WebAssembly.Module(o.processorOptions.dsp)); const { ring, quiet } = o.processorOptions; this.e = new Engine(sampleRate, ring); this.q = new Seq(this.e); this.k = quiet ? -Infinity : 0; this.port.onmessage = ({ data: d }) => d.t === 'seq' ? this.q.set(d, currentTime) : command(this.e, d, m => this.port.postMessage(m)); this.port.postMessage({ t: 'ready' }); }
  process(_, [o]) { const l = o[0], r = o[1] || o[0]; this.q.run(currentTime, l.length / sampleRate); this.e.render(l, r, l.length); if (++this.k % 12 === 0) this.port.postMessage({ t: 'st', s: this.e.state() }); return true; }
});
if (typeof registerProcessor === 'function') registerProcessor('sampler-rec', class extends AudioWorkletProcessor { // micro : renvoie des blocs bruts
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process([i]) { const x = i[0]; if (x) for (let k = 0; k < x.length; k++) { this.b[this.n++] = x[k]; if (this.n === 2048) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(2048); this.n = 0; } } return true; }
});
function command(e, d, reply) {
  switch (d.t) { case 'p': e.setParam(d.id, d.v); break; case 'q': e.setQuality(d.v); break; case 'morph': e.morph(d.v, d.sec); break; case 'patch': e.setPatch(d.p); e.tables(); break; case 'smp': e.setSample(d.id, d.L, d.R, d.sr); break; case 'on': e.noteOn(d.n, d.v, d.o || {}); break; case 'off': e.noteOff(d.n); break; case 'panic': e.panic(); break; case 'bend': e.bend = d.v; break; case 'grab': { reply({ t: 'grab', k: d.k, a: e.grab(d.sec) }); break; } }
}
API.command = command;
}
samplerEngine(typeof globalThis !== 'undefined' ? globalThis : self);
