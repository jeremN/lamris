//! Le son à jouer, reçu de l'interface sous forme d'une suite de nombres (voir `flat` dans web/engine.js).
use crate::math::*;
pub const NS: usize = 8;
pub const NM: usize = 21;
pub const NP: usize = 195;
pub type Mods = [f32; NM];
/// Divisions du tempo, en coups par temps.
pub const DIVS: [f64; 11] = [1.0 / 16.0, 1.0 / 8.0, 1.0 / 4.0, 1.0 / 2.0, 1.0, 4.0 / 3.0, 2.0, 3.0, 4.0, 6.0, 8.0];

// Place de chaque paramètre ; même ordre que `pid` dans web/engine.js.
pub const fn ps(i: usize, k: usize) -> usize { i * 10 + k } // niveau, pan, accord, finesse, p0..p5
pub const fn pf(i: usize, k: usize) -> usize { 80 + i * 5 + k } // coupure, résonance, saturation, mélange, clavier
pub const fn pe(i: usize, k: usize) -> usize { 90 + i * 4 + k } // a, d, s, r
pub const fn pl(i: usize, k: usize) -> usize { 106 + i * 2 + k } // vitesse, asymétrie
pub const fn pc(i: usize, k: usize) -> usize { 114 + i * 2 + k } // durée, variation
pub const fn pm(i: usize) -> usize { 118 + i }
pub const fn px(i: usize, k: usize) -> usize { 126 + i * 2 + k } // niveau, pan de ligne
pub const fn pq(i: usize, j: usize, k: usize) -> usize { 132 + i * 20 + j * 5 + k } // réglages d'effet
pub const fn pg(k: usize) -> usize { 192 + k } // volume, variation, glissé

/// Une valeur entre 0 et 1, sa fiche de conversion et ses modulations.
#[derive(Clone, Copy, Default)]
pub struct Param { pub v: f64, kind: u8, a: f64, b: f64, lr: f64, real: f64, r0: u32, r1: u32 }
impl Param {
    fn to_real(&self, x: f64) -> f64 {
        match self.kind { 0 => self.a + (self.b - self.a) * x, 1 => self.a * (self.lr * x).exp(), 2 => round(self.a + (self.b - self.a) * x), _ => 0.0 }
    }
    pub fn set(&mut self, v: f64) { self.v = v; self.real = self.to_real(clamp(v, 0.0, 1.0)); }
}
#[derive(Clone, Copy, PartialEq)]
pub enum Kind { Wt, Va, Noise, Smp, Gran, Str, Modal }
#[derive(Clone, Copy, PartialEq)]
pub enum Mode { Full, Keys, Pick, Seq, Rand }
pub struct Src { pub kind: Kind, pub on: bool, pub out: usize, pub env: usize, pub table: usize, pub sample: Option<usize>, pub looped: i32, pub rev: bool, pub kt: bool, pub mode: Mode, pub pick: i64, pub slices: Vec<f64> }
#[derive(Clone, Copy, Default)]
pub struct Lfo { pub shape: i32, pub trig: bool, pub sync: bool }
#[derive(Default)]
pub struct Crv { pub looped: bool, pub pts: Vec<f64> }
#[derive(Clone, Copy)]
pub struct FxSlot { pub kind: i32, pub on: bool, pub model: i32, pub sync: bool }
#[derive(Clone, Copy, Default)]
pub struct Lane { pub out: usize, pub mute: bool, pub fx: [Option<FxSlot>; 4] }
#[derive(Clone, Copy)]
pub struct Clip { pub s: usize, pub t: f64, pub d: f64, pub fi: f64, pub fo: f64, pub g: f64, pub p0: f64, pub p1: f64, pub ch: f64, pub j: f64, pub sl: Option<i64>, pub skip: bool }

pub struct Patch {
    pub serial: bool, pub bpm: f64, pub seed: i64, pub lock: bool, pub mono: bool, pub tl_on: bool,
    pub flt: [(i32, usize); 2], pub lfo: [Lfo; 4], pub crv: [Crv; 2], pub src: [Option<Src>; NS], pub lanes: [Lane; 3], pub clips: Vec<Clip>,
    pub p: [Param; NP], routes: Vec<(usize, f64)>,
}
struct Rd<'a>(std::slice::Iter<'a, f64>);
impl Rd<'_> {
    fn f(&mut self) -> f64 { self.0.next().copied().unwrap_or(0.0) }
    fn b(&mut self) -> bool { self.f() != 0.0 }
    fn i(&mut self) -> i64 { self.f() as i64 }
    fn u(&mut self, max: usize) -> usize { (self.f() as usize).min(max) }
}
impl Patch {
    pub fn read(data: &[f64]) -> Patch {
        let r = &mut Rd(data.iter());
        let (serial, bpm, seed, lock, mono, tl_on) = (r.b(), r.f(), r.i(), r.b(), r.b(), r.b());
        let flt = [0; 2].map(|_| (r.i() as i32, r.u(2)));
        let lfo = [0; 4].map(|_| Lfo { shape: r.i() as i32, trig: r.b(), sync: r.b() });
        let crv = [0; 2].map(|_| { let (looped, n) = (r.b(), r.u(4096)); Crv { looped, pts: (0..n).map(|_| r.f()).collect() } });
        let src = [0; NS].map(|_| {
            if !r.b() { return None; }
            let kind = [Kind::Wt, Kind::Va, Kind::Noise, Kind::Smp, Kind::Gran, Kind::Str, Kind::Modal][r.u(6)];
            let (on, out, env, table, smp) = (r.b(), r.u(5), r.u(3), r.u(5), r.i());
            let (looped, rev, kt) = (r.i() as i32, r.b(), r.b());
            let mode = [Mode::Full, Mode::Keys, Mode::Pick, Mode::Seq, Mode::Rand][r.u(4)];
            let (pick, n) = (r.i(), r.u(65536));
            Some(Src { kind, on, out, env, table, sample: usize::try_from(smp).ok(), looped, rev, kt, mode, pick, slices: (0..n).map(|_| r.f()).collect() })
        });
        let lanes = [0; 3].map(|_| Lane { out: r.u(3), mute: r.b(), fx: [0; 4].map(|_| { let s = FxSlot { kind: r.i() as i32, on: r.b(), model: r.i() as i32, sync: r.b() }; (s.kind >= 0).then_some(s) }) });
        let n = r.u(65536);
        let clips = (0..n).map(|_| Clip { s: r.u(NS), t: r.f(), d: r.f(), fi: r.f(), fo: r.f(), g: r.f(), p0: r.f(), p1: r.f(), ch: r.f(), j: r.f(), sl: { let x = r.f(); (x >= -1.0).then_some(x as i64) }, skip: false }).collect();
        let mut p = [Param::default(); NP];
        for q in p.iter_mut() {
            let (v, kind, a, b) = (r.f(), r.f() as u8, r.f(), r.f());
            *q = Param { kind, a, b, lr: if kind == 1 { (b / a).ln() } else { 0.0 }, ..Default::default() };
            q.set(v);
        }
        let n = r.u(65536);
        let mut all: Vec<(usize, usize, f64)> = (0..n).map(|_| (r.u(NP - 1), r.u(NM - 1), r.f())).collect();
        all.sort_by_key(|x| x.0); // tri stable : l'ordre des modulations d'un même réglage est gardé
        for (k, x) in all.iter().enumerate() { let q = &mut p[x.0]; if q.r1 == 0 { q.r0 = k as u32; } q.r1 = k as u32 + 1; }
        Patch { serial, bpm, seed, lock, mono, tl_on, flt, lfo, crv, src, lanes, clips, p, routes: all.iter().map(|x| (x.1, x.2)).collect() }
    }
    /// Valeur entre 0 et 1, modulations comprises.
    #[inline]
    pub fn nv(&self, id: usize, m: &Mods) -> f64 {
        let q = &self.p[id];
        let mut x = q.v;
        for &(s, a) in &self.routes[q.r0 as usize..q.r1 as usize] { x += a * m[s] as f64; }
        clamp(x, 0.0, 1.0)
    }
    /// Valeur réelle, modulations comprises.
    #[inline]
    pub fn rv(&self, id: usize, m: &Mods) -> f64 { let q = &self.p[id]; if q.r0 == q.r1 { q.real } else { q.to_real(self.nv(id, m)) } }
    pub fn lfo_hz(&self, i: usize, m: &Mods) -> f64 { if self.lfo[i].sync { self.bpm / 60.0 * DIVS[round(self.nv(pl(i, 0), m) * 10.0) as usize] } else { self.rv(pl(i, 0), m) } }
}
