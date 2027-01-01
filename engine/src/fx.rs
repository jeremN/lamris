//! Filtre stéréo et effets.
use crate::math::*;
use crate::over::Over;
use crate::simd::F2;
pub type Buf = [f32];

/// Ligne à retard stéréo dont la longueur est une puissance de deux.
#[derive(Default)]
pub struct Line { b: [Vec<f32>; 2], n: usize, w: usize }
impl Line {
    fn new(n: usize) -> Line { Line { b: [vec![0.0; n], vec![0.0; n]], n, w: 0 } }
    fn clear(&mut self) { for b in &mut self.b { b.fill(0.0); } }
    /// Lecture interpolée, `d` échantillons en arrière.
    #[inline(always)]
    fn at(&self, d: f64) -> (usize, usize, f64) {
        let mut p = self.w as f64 - d;
        if p < 0.0 { p += self.n as f64; }
        let k = p as usize;
        (k & (self.n - 1), (k + 1) & (self.n - 1), p - k as f64)
    }
    #[inline(always)]
    fn get(&self, c: usize, (k, k2, f): (usize, usize, f64)) -> f64 { let (a, b) = (self.b[c][k] as f64, self.b[c][k2] as f64); a + (b - a) * f }
    #[inline(always)]
    fn put(&mut self, c: usize, x: f64) { let w = self.w & (self.n - 1); self.b[c][w] = x as f32; }
    #[inline(always)]
    fn step(&mut self) { self.w = (self.w + 1) & (self.n - 1); }
}

const VOW: [[f64; 3]; 5] = [[730.0, 1090.0, 2440.0], [530.0, 1840.0, 2480.0], [270.0, 2290.0, 3010.0], [570.0, 840.0, 2410.0], [300.0, 870.0, 2240.0]];
pub struct Flt { sr: f64, s: [f64; 12], line: Option<Line>, q: usize, over: Option<Over>, tail: usize }
impl Flt {
    /// `q` : finesse du calcul, 1, 2 ou 4.
    pub fn new(sr: f64, q: usize) -> Flt { Flt { sr: sr * q as f64, s: [0.0; 12], line: None, q, over: (q > 1).then(|| Over::new(q)), tail: 0 } }
    pub fn reset(&mut self) { self.s = [0.0; 12]; self.tail = 0; if let Some(o) = &mut self.over { o.clear(); } if let Some(l) = &mut self.line { l.clear(); } }
    #[allow(clippy::too_many_arguments)]
    pub fn run(&mut self, l: &mut Buf, r: &mut Buf, kind: i32, fc: f64, res: f64, drv: f64, mix: f64) {
        // même sans filtre, le signal passe par le suréchantillonnage : A et B gardent ainsi le même retard
        match self.over.take() { Some(mut o) => { o.run(l, r, |l, r| self.core(l, r, kind, fc, res, drv, mix)); self.over = Some(o); } None => self.core(l, r, kind, fc, res, drv, mix) }
    }
    #[allow(clippy::too_many_arguments)]
    fn core(&mut self, l: &mut Buf, r: &mut Buf, kind: i32, fc: f64, res: f64, drv: f64, mix: f64) {
        if kind == 7 || mix <= 0.0 { return; }
        let sr = self.sr;
        let g0 = db(drv);
        let mk = 1.0 / g0.sqrt();
        let fc = clamp(fc, 20.0, sr * 0.45);
        let s = &mut self.s;
        if kind == 5 {
            let line = self.line.get_or_insert_with(|| Line::new(8192 * self.q));
            let (d, fb) = (sr / fc, res * 0.985);
            for (a, b) in l.iter_mut().zip(r.iter_mut()) {
                let p = line.at(d);
                for (c, x) in [a, b].into_iter().enumerate() {
                    let (v, y) = (*x as f64, line.get(c, p));
                    s[c] += 0.6 * (y - s[c]);
                    line.put(c, tanh(v * g0 * 0.7) / 0.7 * mk + s[c] * fb);
                    *x = (v * (1.0 - mix) + (v + y) * 0.7 * mix) as f32;
                }
                line.step();
            }
            return;
        }
        if kind == 6 {
            let u = clamp((fc / 20.0).ln() / 900f64.ln(), 0.0, 0.9999) * 4.0;
            let (i, k) = (u as usize, 0.28 - 0.2 * res);
            let fr = u - i as f64;
            let q = [0, 1, 2].map(|j| { let f = VOW[i][j] + (VOW[i + 1][j] - VOW[i][j]) * fr; let g = (PI * f / sr).tan(); let a = 1.0 / (1.0 + g * (g + k)); [a, g * a, g * g * a] });
            for (c, x) in [l, r].into_iter().enumerate() {
                for x in x.iter_mut() {
                    let v = *x as f64;
                    let xi = tanh(v * g0) * mk;
                    let mut y = 0.0;
                    for (j, q) in q.iter().enumerate() {
                        let o = c * 6 + j * 2;
                        let v3 = xi - s[o + 1];
                        let (v1, v2) = (q[0] * s[o] + q[1] * v3, s[o + 1] + q[1] * s[o] + q[2] * v3);
                        s[o] = 2.0 * v1 - s[o]; s[o + 1] = 2.0 * v2 - s[o + 1];
                        y += v1 * k * (1.6 - j as f64 * 0.4);
                    }
                    *x = (v * (1.0 - mix) + y * 1.6 * mix) as f32;
                }
            }
            return;
        }
        let (g, two) = ((PI * fc / sr).tan(), kind == 0);
        let (k1, k2) = if two { (1.85 - 1.2 * res, 0.77 - 0.72 * res) } else { (2.0 - 1.94 * res, 0.0) };
        let comp = 1.0 / (1.0 + res * if two { 0.9 } else { 0.5 });
        let (a1, b1) = (1.0 / (1.0 + g * (g + k1)), 1.0 / (1.0 + g * (g + k2)));
        let (a2, b2) = (g * a1, g * b1);
        let (a3, b3) = (g * a2, g * b2);
        let sat = drv > 0.05;
        let [mut s0, mut s1, mut s2, mut s3] = [0, 1, 2, 3].map(|k| F2::new(s[k], s[k + 4]));
        macro_rules! go { (|$xi:ident, $v1:ident, $v2:ident| $y:expr) => {
            for (l, r) in l.iter_mut().zip(r.iter_mut()) {
                let v = F2::new(*l as f64, *r as f64);
                let $xi = if sat { mk * (g0 * v).tanh() } else { v };
                let v3 = $xi - s1;
                let ($v1, $v2) = (a1 * s0 + a2 * v3, s1 + a2 * s0 + a3 * v3);
                s0 = $v1 + $v1 - s0; s1 = $v2 + $v2 - s1;
                let y = $y;
                let (a, b) = (v + mix * (y - v)).get();
                *l = a as f32; *r = b as f32;
            }
        } }
        match kind {
            0 => go!(|xi, v1, v2| { let v3 = v2 - s3; let (u1, u2) = (b1 * s2 + b2 * v3, s3 + b2 * s2 + b3 * v3); s2 = 4.0 * (0.25 * (u1 + u1 - s2)).tanh(); s3 = u2 + u2 - s3; comp * u2 }),
            1 => go!(|xi, v1, v2| comp * v2),
            2 => go!(|xi, v1, v2| xi - k1 * v1 - v2),
            3 => go!(|xi, v1, v2| (k1 * (1.0 + res)) * v1),
            _ => go!(|xi, v1, v2| xi - k1 * v1),
        }
        for (k, x) in [s0, s1, s2, s3].into_iter().enumerate() { (s[k], s[k + 4]) = x.get(); }
    }
    /// Vrai s'il ne reste rien à entendre dans le filtre, `fed` disant s'il reçoit du son.
    pub fn silent(&mut self, fed: bool) -> bool { self.tail = if fed { 2 } else { self.tail.saturating_sub(1) }; self.tail == 0 && self.line.is_none() && self.s.iter().all(|x| x.abs() < 1e-9) }
}

/// Courbes de distorsion ; même ordre que DIST dans web/engine.js.
#[inline(always)]
fn drive(k: i32, x: f64) -> f64 {
    match k {
        0 => tanh(x),
        1 => clamp(x, -1.0, 1.0),
        2 => if x > 0.0 { 1.0 - exp(-x) } else { -0.8 * (1.0 - exp(x * 1.25)) },
        3 => if x > 0.0 { tanh(x) } else { 0.45 * tanh(x / 0.45) },
        4 => clamp(x + 0.3 * x * x, -0.7, 1.0),
        5 => sin(x * 1.5708),
        6 => tanh(x.abs()) * 2.0 - 1.0 + exp(-x.abs() * 6.0),
        7 => x - 2.0 * ((x + 1.0) / 2.0).floor(),
        _ => round(clamp(x, -1.0, 1.0) * 6.0) / 6.0,
    }
}
#[inline(always)]
fn lp(sr: f64, hz: f64) -> f64 { 1.0 - (-TAU * hz / sr).exp() }
const RV: [f64; 8] = [1423.0, 1637.0, 1867.0, 2131.0, 2473.0, 2791.0, 3187.0, 3541.0];

/// Types d'effets ; même ordre que FX dans web/engine.js.
pub const DIST: i32 = 0; pub const FILT: i32 = 1; pub const COMB: i32 = 2; pub const DLY: i32 = 3; pub const REV: i32 = 4; pub const CRUSH: i32 = 5; pub const CHOR: i32 = 6; pub const TRANS: i32 = 7;
pub struct Fx { pub kind: i32, sr: f64, z: [f64; 8], n: i64, d: f64, flt: Flt, q: usize, over: Option<Over>, line: Line, pre: Line, rv: Vec<[f32; 8]>, w: usize }
impl Fx {
    pub fn new(kind: i32, sr: f64, q: usize) -> Fx {
        let n = match kind { COMB | CHOR => 8192, DLY => 1 << 18, _ => 0 };
        Fx { kind, sr, z: [0.0; 8], n: 0, d: 0.0, flt: Flt::new(sr, if kind == FILT { q } else { 1 }), q, over: (kind == DIST && q > 1).then(|| Over::new(q)), line: Line::new(n), pre: Line::new(if kind == REV { 8192 } else { 0 }), rv: vec![[0.0; 8]; if kind == REV { 16384 } else { 0 }], w: 0 }
    }
    /// Coupe la queue sans rien réallouer.
    pub fn clear(&mut self) { self.z = [0.0; 8]; self.n = 0; self.d = 0.0; self.flt.reset(); if let Some(o) = &mut self.over { o.clear(); } self.line.clear(); self.line.w = 0; self.pre.clear(); self.rv.fill([0.0; 8]); self.w = 0; }
    /// `q` : les cinq réglages en valeur réelle ; `sync` : durée du délai en secondes s'il suit le tempo.
    pub fn run(&mut self, l: &mut Buf, r: &mut Buf, q: &[f64; 5], model: i32, sync: Option<f64>) {
        let (sr, mix, z, n) = (self.sr, q[4] / 100.0, &mut self.z, l.len());
        match self.kind {
            DIST if self.q > 1 => {
                let hi = sr * self.q as f64;
                let (g, bi, out, a) = (db(q[0]), q[1] / 100.0, db(q[3]), lp(hi, q[2].min(sr * 0.45)));
                macro_rules! go { ($($k:literal)*) => { match model { $($k => { let dc = drive($k, bi); self.over.as_mut().unwrap().run(l, r, |l, r| for (c, b) in [l, r].into_iter().enumerate() { let mut y1 = z[c + 2]; for x in b.iter_mut() { let v = *x as f64; y1 += a * (drive($k, v * g + bi) - dc - y1); *x = (v * (1.0 - mix) + y1 * out * mix) as f32; } z[c + 2] = y1; }); })* _ => {} } } }
                go!(0 1 2 3 4 5 6 7 8);
            }
            DIST => {
                let (g, bi, out, a) = (db(q[0]), q[1] / 100.0, db(q[3]), lp(sr, q[2].min(sr * 0.45)));
                macro_rules! go { ($($k:literal)*) => { match model { $($k => { let dc = drive($k, bi); for (c, b) in [l, r].into_iter().enumerate() { let (mut p, mut y1) = (z[c], z[c + 2]); for x in b.iter_mut() { let v = *x as f64; let y = 0.5 * (drive($k, (v + p) * 0.5 * g + bi) + drive($k, v * g + bi)) - dc; p = v; y1 += a * (y - y1); *x = (v * (1.0 - mix) + y1 * out * mix) as f32; } z[c] = p; z[c + 2] = y1; } })* _ => {} } } }
                go!(0 1 2 3 4 5 6 7 8);
            }
            FILT => self.flt.run(l, r, model, q[0], q[1] / 100.0, q[2], mix),
            COMB => {
                let (d, fb, a) = (sr / q[0], q[1] / 100.0 * 0.98, 1.0 - q[2] / 100.0 * 0.9);
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    let p = self.line.at(d);
                    for (c, x) in [x, y].into_iter().enumerate() { let (v, y) = (*x as f64, self.line.get(c, p)); z[c] += a * (y - z[c]); self.line.put(c, v + z[c] * fb); *x = (v * (1.0 - mix) + y * mix) as f32; }
                    self.line.step();
                }
            }
            DLY => {
                let (fb, a, pp) = (q[1] / 100.0, lp(sr, q[2]), q[3] / 100.0);
                let tgt = clamp(sync.unwrap_or(q[0] / 1000.0) * sr, 2.0, ((1 << 18) - 4) as f64);
                if self.d == 0.0 { self.d = tgt; }
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    self.d += 0.0004 * (tgt - self.d);
                    let (p, vl, vr) = (self.line.at(self.d), *x as f64, *y as f64);
                    let (yl, yr) = (self.line.get(0, p), self.line.get(1, p));
                    z[0] += a * (yl - z[0]); z[1] += a * (yr - z[1]);
                    self.line.put(0, vl * (1.0 - pp) + (vl + vr) * 0.5 * pp + fb * (z[0] * (1.0 - pp) + z[1] * pp));
                    self.line.put(1, vr * (1.0 - pp) + fb * (z[1] * (1.0 - pp) + z[0] * pp));
                    *x = (vl * (1.0 - mix * 0.5) + yl * mix) as f32; *y = (vr * (1.0 - mix * 0.5) + yr * mix) as f32;
                    self.line.step();
                }
            }
            REV => {
                let (s, dm, wd) = ((0.35 + q[0] / 100.0 * 1.6) * sr / 48000.0, 1.0 - q[2] / 100.0 * 0.85, q[3] / 100.0);
                let g = RV.map(|k| 10f64.powf(-3.0 * k * s / (q[1] * sr)));
                self.d += n as f64 / sr * 2.1;
                let md = self.d.sin() * 5.0;
                // chaque ligne garde le même écart pendant le bloc : entier et fraction sont calculés une fois
                let dl: [(usize, f64); 8] = std::array::from_fn(|j| { let d = RV[j] * s + if j & 1 == 1 { md } else { -md } + 6.0; let e = d.ceil(); (e as usize, e - d) });
                let pd = (0.012 * sr) as usize;
                let (buf, mut w) = (&mut self.rv[..16384], self.w);
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    let (vl, vr) = (*x as f64, *y as f64);
                    let v: [f64; 8] = std::array::from_fn(|j| { let k = w.wrapping_sub(dl[j].0) & 16383; let (a, b) = (buf[k][j] as f64, buf[(k + 1) & 16383][j] as f64); a + (b - a) * dl[j].1 });
                    for j in 0..8 { z[j] += dm * (v[j] - z[j]); }
                    let o: [f64; 8] = std::array::from_fn(|j| z[j] * g[j]);
                    let sum = (o[0] + o[1] + o[2] + o[3] + o[4] + o[5] + o[6] + o[7]) * 0.25;
                    self.pre.put(0, vl); self.pre.put(1, vr);
                    let ri = self.pre.w.wrapping_sub(pd) & 8191;
                    let i = [self.pre.b[0][ri] as f64 * 0.5 - sum, self.pre.b[1][ri] as f64 * 0.5 - sum];
                    buf[w & 16383] = std::array::from_fn(|j| (o[j] + i[j & 1]) as f32);
                    let (ol, or) = ((o[0] - o[2] + o[4] - o[6]) * 0.8, (o[1] - o[3] + o[5] - o[7]) * 0.8);
                    let m = (ol + or) * 0.5;
                    *x = (vl * (1.0 - mix * 0.5) + (m + (ol - m) * wd) * mix) as f32; *y = (vr * (1.0 - mix * 0.5) + (m + (or - m) * wd) * mix) as f32;
                    w = (w + 1) & 16383; self.pre.step();
                }
                self.w = w;
            }
            CRUSH => {
                let (st, a) = (2f64.powf(q[0] - 1.0), lp(sr, q[3].min(sr * 0.45)));
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    let (vl, vr) = (*x as f64, *y as f64);
                    self.d -= 1.0;
                    if self.d <= 0.0 { self.d += q[1] * (1.0 + hash(self.n, 5) * q[2] / 100.0 * 0.9); self.n += 1; z[0] = round(vl * st) / st; z[1] = round(vr * st) / st; }
                    z[2] += a * (z[0] - z[2]); z[3] += a * (z[1] - z[3]);
                    *x = (vl + (z[2] - vl) * mix) as f32; *y = (vr + (z[3] - vr) * mix) as f32;
                }
            }
            CHOR => {
                let (dep, base, fb, wd, dp) = (q[1] / 100.0 * 0.006 * sr, 0.009 * sr, q[2] / 100.0 * 0.85, q[3] / 100.0 * 1.57, TAU * q[0] / sr);
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    self.d += dp;
                    for (c, x) in [x, y].into_iter().enumerate() {
                        let p = self.line.at(base + dep * (1.0 + sin(self.d + c as f64 * wd)));
                        let (v, y) = (*x as f64, self.line.get(c, p));
                        self.line.put(c, v + y * fb); *x = (v * (1.0 - mix * 0.5) + y * mix * 0.85) as f32;
                    }
                    self.line.step();
                }
                self.d %= TAU;
            }
            TRANS => {
                let (af, as_, rel) = (1.0 - (-1.0 / (0.0008 * sr)).exp(), 1.0 - (-1000.0 / (q[2] * sr)).exp(), 1.0 - (-1.0 / (0.12 * sr)).exp());
                let k = std::f64::consts::LN_10 / 20.0;
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    let e = x.abs().max(y.abs()) as f64;
                    z[0] += (if e > z[0] { af } else { rel }) * (e - z[0]); z[1] += (if e > z[1] { as_ } else { rel }) * (e - z[1]);
                    let t = clamp((z[0] - z[1]) / (z[0] + 1e-5), 0.0, 1.0);
                    let g = 1.0 + (exp(k * (q[0] * t + q[1] * (1.0 - t))) - 1.0) * mix;
                    z[2] += 0.05 * (g - z[2]);
                    *x = (*x as f64 * z[2]) as f32; *y = (*y as f64 * z[2]) as f32;
                }
            }
            _ => {
                let (at, rl, mk, k) = (1.0 - (-1000.0 / (q[2] * sr)).exp(), 1.0 - (-1.0 / (0.12 * sr)).exp(), db(q[3]), std::f64::consts::LN_10 / 20.0);
                for (x, y) in l.iter_mut().zip(r.iter_mut()) {
                    let e = 20.0 * (x.abs().max(y.abs()) as f64 + 1e-6).log10();
                    let ov = (e - q[0]).max(0.0) * (1.0 - 1.0 / q[1]);
                    z[0] += (if ov > z[0] { at } else { rl }) * (ov - z[0]);
                    let g = 1.0 + (exp(-k * z[0]) * mk - 1.0) * mix;
                    *x = (*x as f64 * g) as f32; *y = (*y as f64 * g) as f32;
                }
            }
        }
    }
}
