//! Une note : ses modulateurs, ses huit sources et ses deux filtres.
use crate::fx::Flt;
use crate::math::*;
use crate::patch::*;
use crate::tables::{WF, WM, WN};
pub const BL: usize = 64;
const HP: f64 = 1.5708;
pub type Stereo = [[f32; BL]; 2];

pub struct Sample { pub l: Vec<f32>, pub r: Option<Vec<f32>>, pub sr: f64 }
impl Sample { #[inline] fn r(&self) -> &[f32] { self.r.as_deref().unwrap_or(&self.l) } }
/// Ce que toutes les notes partagent.
pub struct Ctx { pub sr: f64, pub p: Patch, pub smp: Vec<Option<Sample>>, pub ut: Vec<Option<Vec<f32>>>, pub tables: [Option<Vec<f32>>; 6], pub seq: [i64; NS], pub bend: f64, pub gp: [f64; 4], pub last_note: Option<f64>, pub hann: Vec<f32> }

#[derive(Clone, Copy, Default)]
struct Grain { on: bool, age: f64, len: f64, inc: f64, pos: f64, l: f64, r: f64 }
#[derive(Default)]
struct St {
    kind: Option<Kind>, live: bool, done: bool, first: bool, g0: f64, g1: f64, t: f64, clip: i32, abs: Option<f64>,
    ph: [f64; 8], z: [f64; 10], h: f64, // ondes, bruit
    pos: f64, sl: i64, // échantillon
    g: [Grain; 28], nx: f64, // grains
    b: Vec<f32>, w: usize, lp: f64, ex: f64, dc: f64, // corde
    hit: bool, c: [f64; 14], s: [f64; 14], a: [f64; 14], j: [f64; 14], nz: f64, // percussion
}
#[derive(Default, Clone, Copy)]
pub struct Opt { pub take: i64, pub slice: i64, pub solo: bool, pub seed: u32 }

pub struct Voice { pub on: bool, pub id: u64, pub note: f64, pub t: f64, pub rel: f64, pub m: Mods, pub cu: [f64; 2], pub fc: f64, vel: f64, f: [Flt; 2], st: [St; NS], lp: [f64; 4], er: [f32; 4], ev: [f32; 4], fm: [f32; BL], seed: i64, r: Rng, rnd: f64, slice: i64, from: f64, vr: [[f64; 3]; NS], tl: Option<Vec<Clip>>, clips: Vec<Clip>, end: f64 }

#[inline]
pub fn add(b: &mut Stereo, x: &Stereo, n: usize) { for c in 0..2 { for (a, x) in b[c][..n].iter_mut().zip(&x[c][..n]) { *a += *x; } } }
#[inline(always)]
fn at(b: &[f32], i: i64) -> f64 { if i >= 0 && (i as usize) < b.len() { b[i as usize] as f64 } else { 0.0 } }
/// Lecture d'échantillon à quatre points.
#[inline(always)]
fn herm(buf: &[f32], p: f64) -> f64 {
    let i = p.floor();
    let (f, i) = (p - i, i as i64);
    let [a, b, c, d] = if i >= 1 { if let Some(w) = buf.get(i as usize - 1..i as usize + 3) { [w[0] as f64, w[1] as f64, w[2] as f64, w[3] as f64] } else { [at(buf, i - 1), at(buf, i), at(buf, i + 1), at(buf, i + 2)] } } else { [at(buf, i - 1), at(buf, i), at(buf, i + 1), at(buf, i + 2)] };
    let (c1, c2, c3) = (0.5 * (c - a), a - 2.5 * b + 2.0 * c - 0.5 * d, 0.5 * (d - a) + 1.5 * (b - c));
    ((c3 * f + c2) * f + c1) * f + b
}
/// Adoucit un saut pour éviter le repliement.
#[inline(always)]
fn blep(t: f64, dt: f64) -> f64 { if t < dt { let t = t / dt; t + t - t * t - 1.0 } else if t > 1.0 - dt { let t = (t - 1.0) / dt; t * t + t + t + 1.0 } else { 0.0 } }

impl Voice {
    pub fn new(sr: f64, q: usize) -> Voice {
        Voice { on: false, id: 0, note: 0.0, t: 0.0, rel: -1.0, m: [0.0; NM], cu: [0.0; 2], fc: 0.0, vel: 0.0, f: [Flt::new(sr, q), Flt::new(sr, q)], st: Default::default(), lp: [0.0; 4], er: [0.0; 4], ev: [0.0; 4], fm: [0.0; BL], seed: 0, r: Rng(0), rnd: 0.0, slice: -1, from: 0.0, vr: [[0.0; 3]; NS], tl: None, clips: Vec::new(), end: 0.0 }
    }
    pub fn start(&mut self, e: &mut Ctx, note: f64, vel: f64, o: Opt, id: u64) {
        let p = &e.p;
        self.on = true; self.note = note; self.vel = vel; self.t = 0.0; self.rel = -1.0; self.id = id;
        self.lp = [0.0; 4]; self.ev = [0.0; 4]; self.m = [0.0; NM]; self.f[0].reset(); self.f[1].reset();
        self.seed = if p.lock { p.seed + o.take * 7919 } else { (o.seed >> 2) as i64 };
        self.r = Rng(self.seed as u32);
        self.rnd = self.r.bi(); self.slice = o.slice;
        self.from = e.last_note.unwrap_or(note); e.last_note = Some(note);
        for s in &mut self.st { s.live = false; s.done = false; s.clip = -1; }
        for v in &mut self.vr { *v = [self.r.bi(), self.r.bi(), self.r.next()]; }
        let mut c = self.tl.take().unwrap_or_else(|| std::mem::take(&mut self.clips)); // réutilise la mémoire
        c.clear();
        if p.tl_on && !p.clips.is_empty() && !o.solo {
            for q in &p.clips { let skip = self.r.next() * 100.0 >= q.ch; c.push(Clip { skip, t: (q.t + self.r.bi() * q.j / 1000.0).max(0.0), ..*q }); }
            self.end = c.iter().fold(0.0, |a, c| (c.t + c.d).max(a));
            self.tl = Some(c);
        } else { self.clips = c; }
    }
    pub fn set_quality(&mut self, sr: f64, q: usize) { self.f = [Flt::new(sr, q), Flt::new(sr, q)]; }
    /// (Re)démarre une source.
    fn init(&mut self, e: &mut Ctx, i: usize, clip: Option<i64>) {
        let (s, st, r) = (e.p.src[i].as_ref().unwrap(), &mut self.st[i], &mut self.r);
        if st.kind != Some(s.kind) { st.kind = Some(s.kind); st.abs = None; }
        st.live = true; st.done = false; st.t = 0.0; st.first = true; st.g0 = 0.0; st.g1 = 0.0;
        match s.kind {
            Kind::Wt | Kind::Va => { st.ph[0] = 0.0; for p in &mut st.ph[1..] { *p = r.next(); } }
            Kind::Noise => { st.z = [0.0; 10]; st.h = 0.0; }
            Kind::Smp => {
                st.pos = 0.0;
                let (mut k, n) = (clip.unwrap_or(self.slice), s.slices.len() as i64);
                if k < 0 && n > 0 {
                    match s.mode { Mode::Keys => k = (self.note as i64 - 36).rem_euclid(n), Mode::Pick => k = s.pick, Mode::Rand => k = (r.next() * n as f64) as i64, Mode::Seq => { k = e.seq[i]; e.seq[i] += 1; } Mode::Full => {} }
                    if k >= 0 { k %= n; }
                }
                st.sl = if k < n { k } else { -1 };
            }
            Kind::Gran => { for g in &mut st.g { g.on = false; } st.nx = 0.0; }
            Kind::Str => { st.b.clear(); st.b.resize(8192, 0.0); st.w = 0; st.lp = 0.0; st.ex = 0.0; st.dc = 0.0; }
            Kind::Modal => { st.c = [1.0; 14]; st.s = [0.0; 14]; st.hit = false; st.nz = 1.0; }
        }
    }
    fn mods(&mut self, e: &Ctx, n: usize) {
        let (p, m, dt) = (&e.p, &mut self.m, n as f64 / e.sr);
        let x = |x: f64| ((-5.0 * x).exp() - 0.0067379) / 0.9932621;
        for i in 0..4 {
            let (a, d, s, r, t) = (p.rv(pe(i, 0), m), p.rv(pe(i, 1), m), p.rv(pe(i, 2), m) / 100.0, p.rv(pe(i, 3), m), self.t + dt);
            let v = if self.rel < 0.0 {
                let v = if t < a { t / a } else { s + (1.0 - s) * if t - a > d { 0.0 } else { x((t - a) / d) } };
                self.er[i] = v as f32;
                v
            } else { let q = self.t - self.rel + dt; if q >= r { 0.0 } else { self.er[i] as f64 * x(q / r) } };
            self.ev[i] = v as f32; m[i] = v as f32;
        }
        for i in 0..4 {
            let l = p.lfo[i];
            let hz = p.lfo_hz(i, m);
            if l.trig { self.lp[i] += hz * dt; }
            m[4 + i] = shape(l.shape, if l.trig { self.lp[i] } else { e.gp[i] }, p.rv(pl(i, 1), m) / 100.0, if l.trig { self.seed + i as i64 } else { 77 + i as i64 }) as f32;
        }
        for i in 0..2 {
            let (tm, v, c) = (p.rv(pc(i, 0), m), p.rv(pc(i, 1), m) / 100.0, &p.crv[i]);
            let u = self.t / tm;
            let u = if c.looped { u - u.floor() } else { u.min(1.0) };
            self.cu[i] = u;
            if c.pts.len() < 2 { continue; }
            let last = c.pts.len() - 1;
            let q = u * last as f64;
            let k = (q as usize).min(last - 1);
            let y = c.pts[k] + (c.pts[k + 1] - c.pts[k]) * (q - k as f64);
            m[8 + i] = clamp(y + v * shape(5, self.t / tm * 6.0, 0.0, self.seed + 9 + i as i64), -1.0, 1.0) as f32;
        }
        for i in 0..8 { m[10 + i] = p.p[pm(i)].v as f32; }
        m[18] = self.vel as f32; m[19] = ((self.note - 60.0) / 60.0) as f32; m[20] = self.rnd as f32;
    }
    /// Calcule `n` échantillons et les ajoute aux trois lignes d'effets.
    pub fn block(&mut self, e: &mut Ctx, n: usize, bus: &mut [Stereo; 3]) {
        self.mods(e, n);
        let (sr, m, n1) = (e.sr, self.m, n as f64);
        let mut ab: [Stereo; 2] = [[[0.0; BL]; 2]; 2];
        let gl = e.p.rv(pg(2), &m) / 1000.0;
        let base = if gl > 0.001 && self.t < gl * 5.0 { self.note + (self.from - self.note) * (-self.t / gl * 1.5).exp() } else { self.note };
        let vary = e.p.rv(pg(1), &m) / 100.0;
        let (mut alive, mut used) = (false, [false; 2]);
        self.fm = [0.0; BL];
        for i in 0..NS {
            let Some(s) = &e.p.src[i] else { continue };
            if !s.on { continue; }
            let (kind, env, out, kt) = (s.kind, s.env, s.out, s.kt);
            let (mut amp, mut tp, now) = (0.0, 0.0, self.t);
            if let Some(tl) = &self.tl {
                let mut c: Option<usize> = None;
                for (k, q) in tl.iter().enumerate() { if q.s == i && !q.skip && now >= q.t && now < q.t + q.d && c.is_none_or(|c| q.t > tl[c].t) { c = Some(k); } }
                if let Some(c) = c {
                    let (q, u) = (tl[c], now - tl[c].t);
                    if self.st[i].clip != c as i32 || !self.st[i].live { self.init(e, i, q.sl); self.st[i].clip = c as i32; }
                    amp = db(q.g);
                    if q.fi > 0.0 && u < q.fi { amp *= (HP * u / q.fi).sin().powi(2); }
                    let rest = q.d - u - n1 / sr;
                    if q.fo > 0.0 && rest < q.fo { amp *= (HP * rest.max(0.0) / q.fo).sin().powi(2); }
                    if rest <= 0.0 { amp = 0.0; }
                    tp = q.p0 + (q.p1 - q.p0) * u / q.d;
                } else {
                    let st = &mut self.st[i];
                    if !st.live { continue; }
                    if st.g0 == 0.0 && st.g1 == 0.0 { st.live = false; continue; }
                }
            } else {
                if !self.st[i].live { self.init(e, i, None); }
                amp = self.ev[env] as f64;
                if !self.st[i].done && if self.rel < 0.0 { !(e.p.p[pe(env, 2)].v == 0.0 && amp <= 0.0001 && self.t > 0.05) } else { amp > 0.0 } { alive = true; }
            }
            if self.st[i].done { continue; }
            let (p, vr) = (&e.p, self.vr[i]);
            let (lv, pan) = (p.rv(ps(i, 0), &m), clamp(p.rv(ps(i, 1), &m) / 100.0 + vr[1] * vary * 0.3, -1.0, 1.0));
            let g = if lv <= -59.9 { 0.0 } else { db(lv + vr[1] * vary * 3.0) } * amp * (0.3 + 0.7 * self.vel);
            let (gl0, gr0) = (g * (1.0 - pan).min(1.0), g * (1.0 + pan).min(1.0));
            let sm = p.p[ps(i, 2)].v; // accord au demi-ton, modulations continues
            let note = if kind == Kind::Smp && !kt { 60.0 } else { base } + round(-36.0 + 72.0 * clamp(sm, 0.0, 1.0)) + (p.nv(ps(i, 2), &m) - sm) * 72.0 + p.rv(ps(i, 3), &m) / 100.0 + tp + vr[0] * vary * 4.0 + e.bend;
            let mut x: Stereo = [[0.0; BL]; 2];
            let q: [f64; 6] = std::array::from_fn(|k| p.rv(ps(i, 4 + k), &m));
            let hz = 440.0 * 2f64.powf((note - 69.0) / 12.0);
            {
                let [l, r] = &mut x;
                let (l, r, st) = (&mut l[..n], &mut r[..n], &mut self.st[i]);
                match kind {
                    Kind::Wt => wt(st, e, i, &q, l, r, hz, &self.fm),
                    Kind::Va => va(st, sr, &q, l, r, hz, &self.fm),
                    Kind::Noise => noise(st, sr, &q, l, r, hz, &mut self.r),
                    Kind::Smp => smp(st, e, i, &q, l, r, note, self.rel >= 0.0),
                    Kind::Gran => gran(st, e, i, &q, l, r, note, &mut self.r),
                    Kind::Str => string(st, sr, &q, l, r, hz, &mut self.r),
                    Kind::Modal => modal(st, sr, &q, l, r, hz, &mut self.r),
                }
            }
            let st = &mut self.st[i];
            if st.first { st.first = false; if st.g0 == 0.0 && (kind == Kind::Smp || amp > 0.9) { st.g0 = gl0; st.g1 = gr0; } }
            let (dl, dr, mut a, mut b) = ((gl0 - st.g0) / n1, (gr0 - st.g1) / n1, st.g0, st.g1);
            for k in 0..n { self.fm[k] = ((x[0][k] as f64 + x[1][k] as f64) * 0.5) as f32; a += dl; b += dr; x[0][k] = (x[0][k] as f64 * a) as f32; x[1][k] = (x[1][k] as f64 * b) as f32; }
            st.g0 = gl0; st.g1 = gr0; st.t += n1 / sr;
            if out < 3 { used[0] |= out != 1; used[1] |= out != 0; }
            match out { 0 => add(&mut ab[0], &x, n), 1 => add(&mut ab[1], &x, n), 2 => { add(&mut ab[0], &x, n); add(&mut ab[1], &x, n); } o => add(&mut bus[o - 3], &x, n) }
        }
        let p = &e.p;
        for j in 0..2 {
            let fc = p.rv(pf(j, 0), &m) * 2f64.powf((base - 60.0) / 12.0 * p.rv(pf(j, 4), &m) / 100.0);
            if j == 1 && p.serial { let a = ab[0]; add(&mut ab[1], &a, n); }
            if j == 0 { self.fc = fc; }
            if self.f[j].silent(used[j] || (j == 1 && p.serial)) { continue; }
            let [l, r] = &mut ab[j];
            self.f[j].run(&mut l[..n], &mut r[..n], p.flt[j].0, fc, p.rv(pf(j, 1), &m) / 100.0, p.rv(pf(j, 2), &m), p.rv(pf(j, 3), &m) / 100.0);
            if j == 1 || !p.serial { add(&mut bus[p.flt[j].1], &ab[j], n); }
        }
        self.t += n1 / sr;
        if if self.tl.is_some() { self.t > self.end + 0.01 } else { !alive && self.t > 0.01 } { self.on = false; }
    }
    /// Positions de lecture à afficher.
    pub fn positions(&self) -> impl Iterator<Item = (usize, f64)> + '_ { self.st.iter().enumerate().filter(|(_, s)| s.live && !s.done).filter_map(|(i, s)| s.abs.map(|a| (i, a))) }
}

/// Écart de hauteur et volumes gauche/droite de chaque voix d'unisson.
fn unison(u: usize, n: usize, det: f64) -> (f64, f64, f64) {
    let (sp, g) = (if n > 1 { u as f64 / (n - 1) as f64 * 2.0 - 1.0 } else { 0.0 }, 1.0 / (n as f64).sqrt());
    (2f64.powf(sp * det * 0.6 / 12.0), g * (1.0 - sp * 0.8).min(1.0), g * (1.0 + sp * 0.8).min(1.0))
}
#[allow(clippy::too_many_arguments)]
fn wt(st: &mut St, e: &Ctx, i: usize, q: &[f64; 6], l: &mut [f32], r: &mut [f32], f: f64, mod_: &[f32; BL]) {
    let s = e.p.src[i].as_ref().unwrap();
    let Some(t) = s.sample.and_then(|k| e.ut.get(k)?.as_ref()).or(e.tables[s.table].as_ref()) else { return };
    let (inc, x, wp, n, det, fm, off) = (f / e.sr, q[0] / 100.0 * (WF - 1) as f64, q[1] / 100.0, q[2] as usize, q[3] / 100.0, q[4] / 100.0, q[5] / 100.0);
    let k0 = (x as usize).min(WF - 2);
    let (fr, pw) = (x - k0 as f64, 2f64.powf(wp * 2.0));
    let lv = clamp((inc * WN as f64 * (1.0 + wp.abs() * 2.0 + fm * 3.0)).log2().ceil(), 0.0, (WM - 1) as f64) as usize;
    let tab = |k: usize| -> &[f32; WN + 1] { t[(k * WM + lv) * (WN + 1)..][..WN + 1].try_into().unwrap() };
    let (ta, tb) = (tab(k0), tab(k0 + 1));
    for u in 0..n {
        let (d, gl, gr) = unison(u, n, det);
        let (d, mut ph) = (d * inc, st.ph[u]);
        for ((l, r), m) in l.iter_mut().zip(r.iter_mut()).zip(mod_) {
            ph += d * (1.0 + fm * 8.0 * *m as f64); ph -= ph.floor();
            let mut q = ph + off; q -= q.floor();
            if wp != 0.0 { q = if q < 0.5 { 0.5 * (q * 2.0).powf(pw) } else { 1.0 - 0.5 * (2.0 - q * 2.0).powf(pw) }; }
            let w = q * WN as f64;
            let k = (w as usize).min(WN - 1);
            let h = w - k as f64;
            let (a, b) = (ta[k] as f64 + (ta[k + 1] as f64 - ta[k] as f64) * h, tb[k] as f64 + (tb[k + 1] as f64 - tb[k] as f64) * h);
            let y = a + (b - a) * fr;
            *l = (*l as f64 + y * gl) as f32; *r = (*r as f64 + y * gr) as f32;
        }
        st.ph[u] = ph;
    }
}
fn va(st: &mut St, sr: f64, q: &[f64; 6], l: &mut [f32], r: &mut [f32], f: f64, mod_: &[f32; BL]) {
    let (inc, sh, pw, n, det, fm, sub) = ((f / sr).min(0.45), q[0] / 100.0 * 3.0, clamp(q[1] / 100.0, 0.03, 0.97), q[2] as usize, q[3] / 100.0, q[4] / 100.0, q[5] / 100.0);
    let sg = (sh as usize).min(2);
    let fr = sh - sg as f64;
    for u in 0..n {
        let (d, gl, gr) = unison(u, n, det);
        let (d, mut ph) = (d * inc, st.ph[u]);
        macro_rules! go { ($y:expr) => { for ((l, r), m) in l.iter_mut().zip(r.iter_mut()).zip(mod_) { ph += d * (1.0 + fm * 8.0 * *m as f64); ph -= ph.floor(); let y: f64 = $y(ph); *l = (*l as f64 + y * gl) as f32; *r = (*r as f64 + y * gr) as f32; } } }
        let tri = |p: f64| { let v = p + 0.25; 1.0 - 4.0 * ((if v >= 1.0 { v - 1.0 } else { v }) - 0.5).abs() };
        let saw = |p: f64| (2.0 * p - 1.0 - blep(p, d)) * 0.7;
        match sg {
            0 => go!(|p| { let s = sin1(p); s + (tri(p) - s) * fr }),
            1 => go!(|p| { let t = tri(p); t + (saw(p) - t) * fr }),
            _ => go!(|p| { let mut q = p - pw; if q < 0.0 { q += 1.0; } let sq = (if p < pw { 1.0 } else { -1.0 } + blep(p, d) - blep(q, d) - (2.0 * pw - 1.0)) * 0.6; let s = saw(p); s + (sq - s) * fr }),
        }
        st.ph[u] = ph;
    }
    if sub > 0.0 { let mut ph = st.ph[7]; for (l, r) in l.iter_mut().zip(r.iter_mut()) { ph += inc * 0.5; if ph > 1.0 { ph -= 1.0; } let y = sin1(ph) * sub; *l = (*l as f64 + y) as f32; *r = (*r as f64 + y) as f32; } st.ph[7] = ph; }
}
fn noise(st: &mut St, sr: f64, q: &[f64; 6], l: &mut [f32], r: &mut [f32], f: f64, rng: &mut Rng) {
    let (col, rs, gr, wd, z) = (q[0] / 100.0, q[1] / 100.0, q[2] / 100.0, q[3] / 100.0, &mut st.z);
    let a = 1.0 - (-TAU * (120.0 * 150f64.powf(col)).min(sr * 0.45) / sr).exp();
    let (hp, lg, dens) = (if col > 0.6 { (col - 0.6) * 0.8 } else { 0.002 }, 1.0 + (1.0 - col) * 5.0, 6.0 * 3000f64.powf(1.0 - gr) / sr);
    let (g, k) = ((PI * clamp(f * 2.0, 30.0, sr * 0.4) / sr).tan(), 1.2 * 0.012f64.powf(rs));
    let a1 = 1.0 / (1.0 + g * (g + k));
    let a2 = g * a1;
    let (w1, gain) = ((rs * 3.0).min(1.0), 0.6 + k.sqrt() * 1.5 + rs * 0.5);
    for (l, r) in l.iter_mut().zip(r.iter_mut()) {
        let (mut x, mut y) = (rng.bi(), rng.bi());
        if gr > 0.01 {
            if rng.next() < dens { st.h = 1.0; }
            st.h *= 0.985;
            let w = (gr * 4.0).min(1.0);
            let h = 1.0 - w + st.h * (1.0 + gr * 1.5) * w;
            x *= h; y *= h;
        }
        y = x + (y - x) * wd;
        for (c, (v, o)) in [(x, l), (y, r)].into_iter().enumerate() {
            let z = &mut z[c * 5..c * 5 + 5];
            z[0] += a * (v - z[0]);
            let mut v = z[0] * lg * 0.5;
            z[1] += hp * (v - z[1]);
            v -= z[1];
            if rs > 0.001 { let v3 = v - z[3]; let (v1, v2) = (a1 * z[2] + a2 * v3, z[3] + a2 * z[2] + g * a2 * v3); z[2] = 2.0 * v1 - z[2]; z[3] = 2.0 * v2 - z[3]; v = v * (1.0 - w1) + v1 * w1 * gain; }
            *o = v as f32;
        }
    }
}
#[allow(clippy::too_many_arguments)]
fn smp(st: &mut St, e: &Ctx, i: usize, q: &[f64; 6], l: &mut [f32], r: &mut [f32], note: f64, rel: bool) {
    let s = e.p.src[i].as_ref().unwrap();
    let Some(w) = s.sample.and_then(|k| e.smp.get(k)?.as_ref()) else { st.done = true; return };
    let (len, sl, sr_) = (w.l.len() as f64, &s.slices, w.r());
    let (mut a, mut b) = (q[0] / 100.0, q[1] / 100.0);
    if b < a { std::mem::swap(&mut a, &mut b); }
    if st.sl >= 0 { let k = st.sl as usize; a = sl.get(k).copied().unwrap_or(0.0); b = sl.get(k + 1).copied().unwrap_or(b.max(a)); }
    a *= len; b *= len;
    let span = (b - a).max(16.0);
    let rate = w.sr / e.sr * 2f64.powf((note - 60.0) / 12.0) * q[3];
    let looped = s.looped != 0 && !(rel && s.looped == 3);
    let (xf, fd) = (if looped { (span * 0.5).min(q[2] / 100.0 * span * 0.5) } else { 0.0 }, 0.002 * w.sr);
    let (mut q, mono) = (st.pos, w.r.is_none());
    let place = |q: f64| if s.rev { b - 1.0 - q } else { a + q };
    for (ol, or) in l.iter_mut().zip(r.iter_mut()) {
        if q >= span { if looped { q = xf + (q - span) % (span - xf).max(1.0); } else { st.done = true; break; } }
        let p = place(q);
        let mut x = herm(&w.l, p);
        let mut y = if mono { x } else { herm(sr_, p) };
        if looped && q > span - xf {
            let t = (q - span + xf) / xf;
            let (w0, w1, p) = ((t * HP).cos(), (t * HP).sin(), place(q - span + xf));
            let x2 = herm(&w.l, p);
            x = x * w0 + x2 * w1; y = y * w0 + if mono { x2 } else { herm(sr_, p) } * w1;
        } else if !looped && span - q < fd { let t = (span - q) / fd; x *= t; y *= t; }
        *ol = x as f32; *or = y as f32;
        q += rate;
    }
    st.pos = q; st.abs = Some(if s.rev { b - q } else { a + q } / len);
}
#[allow(clippy::too_many_arguments)]
fn gran(st: &mut St, e: &Ctx, i: usize, q: &[f64; 6], l: &mut [f32], r: &mut [f32], note: f64, rng: &mut Rng) {
    let s = e.p.src[i].as_ref().unwrap();
    let Some(w) = s.sample.and_then(|k| e.smp.get(k)?.as_ref()) else { st.done = true; return };
    let (len, sr, pos, sz, dn, sp, pr, dr) = (w.l.len() as f64, e.sr, q[0] / 100.0, q[1] / 1000.0, q[2], q[3] / 100.0, q[4] / 100.0, q[5] / 100.0);
    let mut c = pos + dr * st.t * w.sr / len; c -= c.floor();
    st.abs = Some(c);
    st.nx -= l.len() as f64;
    while st.nx <= 0.0 {
        st.nx += sr / dn * (0.6 + 0.8 * rng.next());
        if let Some(g) = st.g.iter_mut().find(|g| !g.on) {
            let inc = w.sr / sr * 2f64.powf((note - 60.0 + rng.bi() * pr * 12.0) / 12.0);
            let pos = clamp((c + rng.bi() * sp * 0.5) * len, 0.0, (len - sz * sr * inc - 4.0).max(0.0));
            let (x, wd) = (rng.bi(), (0.3 + sp).min(1.0));
            *g = Grain { on: true, age: 0.0, len: sz * sr, inc, pos, l: (1.0 - x * wd).min(1.0), r: (1.0 + x * wd).min(1.0) };
        }
    }
    let (ng, wr) = (1.3 / (dn * sz).max(1.0).sqrt(), w.r());
    for g in st.g.iter_mut().filter(|g| g.on) {
        for (l, r) in l.iter_mut().zip(r.iter_mut()) {
            if g.age >= g.len { g.on = false; break; }
            let (h, k) = (e.hann[(g.age / g.len * 512.0) as usize] as f64 * ng, g.pos as i64);
            let t = g.pos - k as f64;
            let rd = |b: &[f32]| { let (x, y) = (at(b, k), at(b, k + 1)); x + (y - x) * t };
            *l = (*l as f64 + rd(&w.l) * h * g.l) as f32; *r = (*r as f64 + rd(wr) * h * g.r) as f32;
            g.pos += g.inc; g.age += 1.0;
        }
    }
}
fn string(st: &mut St, sr: f64, q: &[f64; 6], l: &mut [f32], r: &mut [f32], f: f64, rng: &mut Rng) {
    let (t60, br, pk, bl) = (q[0], q[1] / 100.0, q[2] / 100.0, q[3] / 100.0);
    let (a, w0) = (0.12 + 0.86 * br, TAU * f / sr);
    let del = ((1.0 - a) * w0.sin()).atan2(1.0 - (1.0 - a) * w0.cos()) / w0;
    let (d, fb, per) = (clamp(sr / f - del, 2.0, 8000.0), 10f64.powf(-3.0 / (f * t60)), sr / f);
    let tap = (per * (0.04 + pk * 0.46)).max(1.0);
    let b = &mut st.b[..8192];
    for (l, r) in l.iter_mut().zip(r.iter_mut()) {
        let x = if st.ex < per { rng.bi() * 0.9 } else if bl != 0.0 { rng.bi() * bl * 0.12 } else { 0.0 };
        st.ex += 1.0;
        let mut q = st.w as f64 - d; if q < 0.0 { q += 8192.0; }
        let k = q as usize;
        let (u, v) = (b[k & 8191] as f64, b[(k + 1) & 8191] as f64);
        st.lp += a * (u + (v - u) * (q - k as f64) - st.lp);
        b[st.w & 8191] = (x + st.lp * fb) as f32;
        let mut c = st.w as f64 - tap; if c < 0.0 { c += 8192.0; }
        let o = b[st.w & 8191] as f64 - b[c as usize & 8191] as f64 * 0.7;
        st.dc += 0.001 * (o - st.dc);
        *l = ((o - st.dc) * 0.75) as f32; *r = *l;
        st.w = (st.w + 1) & 8191;
    }
}
fn modal(st: &mut St, sr: f64, q: &[f64; 6], l: &mut [f32], r: &mut [f32], f: f64, rng: &mut Rng) {
    let (mt, t60, br, hit) = (q[0] / 100.0, q[1], q[2] / 100.0, q[3] / 100.0);
    if !st.hit { st.hit = true; for k in 0..14 { let x = k as f64; st.a[k] = (0.35 + 0.62 * br).powf(x) * (0.35 + 0.65 * ((x + 1.0) * (0.7 + hit * 2.0)).sin().abs()) * 0.5; } for j in &mut st.j { *j = rng.bi(); } }
    // les partiels encore audibles sont regroupés, puis tous avancés ensemble à chaque échantillon
    let (mut n, mut id) = (0, [0; 14]);
    let [mut cs, mut sn, mut pl, mut pr, mut x, mut y] = [[0.0; 14]; 6];
    for k in 0..14 {
        let h = k as f64;
        let w = TAU * f * (h + 1.0).powf(1.0 + mt * 0.75) * (1.0 + st.j[k] * mt * 0.06) / sr;
        if w > 2.8 || st.c[k] * st.c[k] + st.s[k] * st.s[k] < 1e-12 { continue; }
        let de = (-6.9 / (t60 / (1.0 + h * (0.9 - 0.7 * br)) * sr)).exp();
        (id[n], cs[n], sn[n], pl[n], pr[n], x[n], y[n]) = (k, w.cos() * de, w.sin() * de, st.a[k] * (1.0 - 0.35 * st.j[k]), st.a[k] * (1.0 + 0.35 * st.j[k]), st.c[k], st.s[k]);
        n += 1;
    }
    macro_rules! go { ($($w:literal)*) => { match n.div_ceil(2) * 2 { $($w => for (l, r) in l.iter_mut().zip(r.iter_mut()) {
        let (mut a, mut b) = ([0.0; 2], [0.0; 2]);
        for k in (0..$w).step_by(2) { for u in 0..2 { let q = k + u; let t = x[q] * cs[q] - y[q] * sn[q]; y[q] = x[q] * sn[q] + y[q] * cs[q]; x[q] = t; a[u] += y[q] * pl[q]; b[u] += y[q] * pr[q]; } }
        *l = (a[0] + a[1]) as f32; *r = (b[0] + b[1]) as f32;
    },)* _ => {} } } }
    go!(2 4 6 8 10 12 14);
    for k in 0..n { st.c[id[k]] = x[k]; st.s[id[k]] = y[k]; }
    if st.nz > 0.001 { let de = (-1.0 / ((0.001 + hit * 0.02) * sr)).exp(); for (l, r) in l.iter_mut().zip(r.iter_mut()) { let x = rng.bi() * st.nz * hit * 0.7; st.nz *= de; *l = (*l as f64 + x) as f32; *r = (*r as f64 + x) as f32; } }
}
