//! Le moteur complet : douze notes, trois lignes d'effets, sortie limitée.
use crate::fx::{self, Fx};
use crate::math::*;
use crate::patch::*;
use crate::tables;
use crate::voice::*;
const NV: usize = 12;

pub struct Engine { pub c: Ctx, v: Vec<Voice>, fx: [[Option<Fx>; 4]; 3], m: Mods, n: u64, ring: [Vec<f32>; 2], rw: usize, dc: [f64; 2], last: Option<usize>, gv: f64, idle: f64, q: usize, morph: Vec<(usize, f64, f64)>, left: f64, speed: f64 }
impl Engine {
    /// `ring` : secondes gardées pour « Saisir ».
    pub fn new(sr: f64, ring: f64) -> Engine {
        let rn = ((sr * ring) as usize).max(1);
        let c = Ctx { sr, p: Patch::read(&[]), smp: vec![], ut: vec![], tables: Default::default(), seq: [0; NS], bend: 0.0, gp: [0.0; 4], last_note: None, hann: (0..=512).map(|i| (0.5 - 0.5 * (TAU * i as f64 / 512.0).cos()) as f32).collect() };
        Engine { c, v: (0..NV).map(|_| Voice::new(sr, 1)).collect(), fx: Default::default(), m: [0.0; NM], n: 0, ring: [vec![0.0; rn], vec![0.0; rn]], rw: 0, dc: [0.0; 2], last: None, gv: 0.0, idle: 0.0, q: 1, morph: Vec::with_capacity(NP), left: 0.0, speed: 0.0 }
    }
    pub fn set_patch(&mut self, p: Patch) {
        for (l, fx) in p.lanes.iter().zip(&mut self.fx) { for (f, x) in l.fx.iter().zip(fx) { match f { None => *x = None, Some(f) => if x.as_ref().is_none_or(|x| x.kind != f.kind) { *x = Some(Fx::new(f.kind, self.c.sr, self.q)); } } } }
        for s in p.src.iter().flatten().filter(|s| s.kind == Kind::Wt) { self.c.tables[s.table].get_or_insert_with(|| tables::builtin(s.table)); }
        self.c.p = p;
        self.morph.clear();
    }
    /// Finesse du calcul des filtres et des distorsions : 1, 2 ou 4 fois la cadence.
    pub fn set_quality(&mut self, q: usize) {
        let q = match q { 0 | 1 => 1, 2 | 3 => 2, _ => 4 };
        if q == self.q { return; }
        self.q = q;
        for v in &mut self.v { v.set_quality(self.c.sr, q); }
        for f in self.fx.iter_mut().flatten().flatten().filter(|f| f.kind == fx::DIST || f.kind == fx::FILT) { *f = Fx::new(f.kind, self.c.sr, q); }
    }
    /// Un réglage changé à la main quitte le fondu en cours.
    pub fn set_param(&mut self, id: usize, v: f64) { if let Some(p) = self.c.p.p.get_mut(id) { p.set(v); self.morph.retain(|m| m.0 != id); } }
    /// Passe d'une scène à l'autre en `sec` secondes.
    pub fn morph(&mut self, to: &[f64], sec: f64) {
        self.morph.clear();
        for (i, (p, &t)) in self.c.p.p.iter_mut().zip(to).enumerate() { if (p.v - t).abs() > 1e-9 { if sec > 0.0 { self.morph.push((i, p.v, t)); } else { p.set(t); } } }
        self.left = 1.0;
        self.speed = if sec > 0.0 { 1.0 / sec } else { 0.0 };
    }
    pub fn set_sample(&mut self, k: usize, s: Sample) { if self.c.smp.len() <= k { self.c.smp.resize_with(k + 1, || None); self.c.ut.resize_with(k + 1, || None); } self.c.smp[k] = Some(s); self.c.ut[k] = None; }
    /// Prépare la table d'ondes tirée d'un échantillon.
    pub fn use_table(&mut self, k: usize) { if let Some(Some(s)) = self.c.smp.get(k) { self.c.ut[k].get_or_insert_with(|| tables::from_sample(&s.l, s.sr)); } }
    pub fn note_on(&mut self, note: f64, vel: f64, o: Opt) {
        if self.c.p.mono && !self.c.p.tl_on { for v in &mut self.v { if v.on && v.rel < 0.0 { v.rel = v.t; } } }
        // libre, sinon la plus ancienne déjà relâchée, sinon la plus ancienne
        let k = self.v.iter().position(|v| !v.on).unwrap_or_else(|| (0..NV).min_by_key(|&k| (self.v[k].rel < 0.0, self.v[k].id)).unwrap());
        self.n += 1;
        self.v[k].start(&mut self.c, note, vel, o, self.n);
        self.last = Some(k);
        self.idle = 0.0;
    }
    pub fn note_off(&mut self, note: f64) { for v in &mut self.v { if v.on && v.note == note && v.rel < 0.0 { v.rel = v.t; } } }
    pub fn panic(&mut self) { for v in &mut self.v { v.on = false; } for f in self.fx.iter_mut().flatten().flatten() { f.clear(); } }
    pub fn render(&mut self, l: &mut [f32], r: &mut [f32]) { for (l, r) in l.chunks_mut(BL).zip(r.chunks_mut(BL)) { self.chunk(l, r); } }
    fn chunk(&mut self, l: &mut [f32], r: &mut [f32]) {
        let (n, c) = (l.len(), &mut self.c);
        let dt = n as f64 / c.sr;
        if !self.morph.is_empty() {
            self.left = (self.left - dt * self.speed).max(0.0);
            for &(i, a, b) in &self.morph { c.p.p[i].set(b + (a - b) * self.left); }
            if self.left == 0.0 { self.morph.clear(); }
        }
        let mut bus: [Stereo; 3] = [[[0.0; BL]; 2]; 3];
        for i in 0..4 { c.gp[i] += c.p.lfo_hz(i, &self.m) * dt; }
        let mut any = false;
        for v in &mut self.v { if v.on { any = true; v.block(c, n, &mut bus); } }
        let (p, m) = (&c.p, &mut self.m);
        match self.last { Some(k) if self.v[k].on => *m = self.v[k].m, _ => { for i in 0..4 { m[i] = 0.0; if !p.lfo[i].trig { m[4 + i] = shape(p.lfo[i].shape, c.gp[i], 0.0, 77 + i as i64) as f32; } } for i in 0..8 { m[10 + i] = p.p[pm(i)].v as f32; } } }
        let mut o: Stereo = [[0.0; BL]; 2];
        let asleep = !any && self.idle > 4.0;
        for i in 0..3 {
            if asleep { break; } // plus rien à entendre : on laisse le processeur tranquille
            let lane = &p.lanes[i];
            for j in 0..4 {
                let (Some(f), Some(x)) = (lane.fx[j], &mut self.fx[i][j]) else { continue };
                if !f.on { continue; }
                let q: [f64; 5] = std::array::from_fn(|k| p.rv(pq(i, j, k), m));
                let sync = (f.kind == fx::DLY && f.sync).then(|| 60.0 / p.bpm / DIVS[round(p.nv(pq(i, j, 0), m) * 10.0) as usize]);
                let [a, b] = &mut bus[i];
                x.run(&mut a[..n], &mut b[..n], &q, f.model, sync);
            }
            let (lv, pan) = (p.rv(px(i, 0), m), p.rv(px(i, 1), m) / 100.0);
            let g = if lv <= -59.9 || lane.mute { 0.0 } else { db(lv) };
            let b = bus[i];
            let d = if lane.out > i && lane.out < 3 { &mut bus[lane.out] } else { &mut o };
            for (c, g) in [g * (1.0 - pan).min(1.0), g * (1.0 + pan).min(1.0)].into_iter().enumerate() { for (d, x) in d[c][..n].iter_mut().zip(&b[c]) { *d = (*d as f64 + (*x as f64 * g)) as f32; } }
        }
        let g = db(p.rv(pg(0), m));
        let lim = |x: f64| { let a = x.abs(); if a < 0.8 { x } else { x.signum() * (0.8 + 0.19 * ((a - 0.8) / 0.19).tanh()) } };
        if self.gv == 0.0 { self.gv = g; }
        let (mut pk, rn) = (0f32, self.ring[0].len());
        for k in 0..n {
            self.gv += 0.01 * (g - self.gv);
            for (c, out) in [&mut l[k], &mut r[k]].into_iter().enumerate() {
                let mut a = o[c][k] as f64 * self.gv;
                if !(a > -1e4 && a < 1e4) { a = 0.0; }
                self.dc[c] += 0.0006 * (a - self.dc[c]);
                *out = lim(a - self.dc[c]) as f32;
                self.ring[c][self.rw] = *out;
                pk = pk.max(o[c][k].abs());
            }
            self.rw += 1; if self.rw == rn { self.rw = 0; }
        }
        if any || pk > 1e-6 { self.idle = 0.0; } else if !asleep {
            self.idle += dt;
            if self.idle > 4.0 { self.dc = [0.0; 2]; for f in self.fx.iter_mut().flatten().flatten() { f.clear(); } }
        }
    }
    /// Les dernières secondes jouées : gauche puis droite.
    pub fn grab(&self, sec: f64) -> Vec<f32> {
        let rn = self.ring[0].len();
        let n = rn.min((sec * self.c.sr) as usize);
        let p = (self.rw + rn - n) % rn;
        self.ring.iter().flat_map(|b| (0..n).map(move |i| b[(p + i) % rn])).collect()
    }
    /// Ce que l'interface affiche : notes, temps, coupure, courbes, modulateurs, puis positions de lecture.
    pub fn state(&self, o: &mut Vec<f64>) {
        let v = self.last.map(|k| &self.v[k]).filter(|v| v.on);
        o.clear();
        o.extend([self.v.iter().filter(|v| v.on).count() as f64, v.map_or(-1.0, |v| v.t), v.map_or(0.0, |v| v.fc), v.map_or(-1.0, |v| v.cu[0]), v.map_or(-1.0, |v| v.cu[1])]);
        o.extend(self.m.iter().map(|&x| x as f64));
        for v in self.v.iter().filter(|v| v.on) { for (i, a) in v.positions() { o.extend([i as f64, a]); } }
    }
}
