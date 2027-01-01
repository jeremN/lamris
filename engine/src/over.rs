//! Suréchantillonnage : les distorsions et les filtres calculent 2 ou 4 fois plus d'échantillons,
//! ce qui repousse hors de l'audible les fréquences parasites qu'ils créent.
use crate::math::*;
use crate::simd::F2;
use crate::voice::BL;

/// Filtre demi-bande (Kaiser, environ 90 dB), pour doubler puis diviser la cadence.
struct Half { h: Vec<f64>, up: Vec<F2>, even: Vec<F2>, odd: Vec<F2> }
fn bessel(x: f64) -> f64 { let (mut s, mut t, mut k) = (1.0, 1.0, 1.0); while t > s * 1e-12 { t *= (x / 2.0 / k).powi(2); s += t; k += 1.0; } s }
impl Half {
    fn new(m: usize, block: usize) -> Half {
        let (c, beta, z) = ((2 * m - 1) as f64, 8.96, F2::new(0.0, 0.0));
        let mut h: Vec<f64> = (0..2 * m).map(|j| { let x = (2 * j) as f64 - c; (PI * x / 2.0).sin() / (PI * x) * bessel(beta * (1.0 - (x / (c + 1.0)).powi(2)).sqrt()) / bessel(beta) }).collect();
        let s: f64 = h.iter().sum();
        for x in &mut h { *x *= 0.5 / s; }
        Half { h, up: vec![z; 2 * m - 1 + block], even: vec![z; 2 * m - 1 + block], odd: vec![z; m + block] }
    }
    fn clear(&mut self) { for b in [&mut self.up, &mut self.even, &mut self.odd] { b.fill(F2::new(0.0, 0.0)); } }
    /// Somme pondérée des `2m` valeurs qui finissent à `i` ; le filtre est symétrique.
    #[inline(always)]
    fn sum(h: &[f64], w: &[F2]) -> F2 { let (n, mut s) = (h.len(), F2::new(0.0, 0.0)); for j in 0..n / 2 { s = s + h[j] * (w[j] + w[n - 1 - j]); } s }
    fn double(&mut self, x: &[F2], y: &mut [F2]) {
        let (n, t, m) = (x.len(), self.h.len(), self.h.len() / 2);
        self.up[t - 1..t - 1 + n].copy_from_slice(x);
        for i in 0..n { let w = &self.up[i..i + t]; y[2 * i] = 2.0 * Self::sum(&self.h, w); y[2 * i + 1] = w[m]; }
        self.up.copy_within(n..n + t - 1, 0);
    }
    fn halve(&mut self, x: &[F2], y: &mut [F2]) {
        let (n, t, m) = (y.len(), self.h.len(), self.h.len() / 2);
        for i in 0..n { self.even[t - 1 + i] = x[2 * i]; self.odd[m + i] = x[2 * i + 1]; }
        for (i, y) in y.iter_mut().enumerate() { *y = Self::sum(&self.h, &self.even[i..i + t]) + 0.5 * self.odd[i]; }
        self.even.copy_within(n..n + t - 1, 0);
        self.odd.copy_within(n..n + m, 0);
    }
}
pub struct Over { a: Half, b: Option<Half> }
impl Over {
    /// `k` : 2 ou 4.
    pub fn new(k: usize) -> Over { Over { a: Half::new(18, BL), b: (k > 2).then(|| Half::new(6, BL * 2)) } }
    pub fn clear(&mut self) { self.a.clear(); if let Some(b) = &mut self.b { b.clear(); } }
    /// Passe le bloc à cadence élevée, applique `f`, puis revient à la cadence de départ.
    pub fn run(&mut self, l: &mut [f32], r: &mut [f32], f: impl FnOnce(&mut [f32], &mut [f32])) {
        let (n, z) = (l.len(), F2::new(0.0, 0.0));
        let (mut x, mut y, mut w) = ([z; BL], [z; BL * 2], [z; BL * 4]);
        for (x, (l, r)) in x.iter_mut().zip(l.iter().zip(r.iter())) { *x = F2::new(*l as f64, *r as f64); }
        self.a.double(&x[..n], &mut y[..2 * n]);
        let hi = match &mut self.b { Some(b) => { b.double(&y[..2 * n], &mut w[..4 * n]); &mut w[..4 * n] } None => &mut y[..2 * n] };
        let (mut hl, mut hr) = ([0f32; BL * 4], [0f32; BL * 4]);
        let m = hi.len();
        for (k, v) in hi.iter().enumerate() { let (a, b) = v.get(); hl[k] = a as f32; hr[k] = b as f32; }
        f(&mut hl[..m], &mut hr[..m]);
        for (k, v) in hi.iter_mut().enumerate() { *v = F2::new(hl[k] as f64, hr[k] as f64); }
        if let Some(b) = &mut self.b { b.halve(&w[..4 * n], &mut y[..2 * n]); }
        self.a.halve(&y[..2 * n], &mut x[..n]);
        for (x, (l, r)) in x.iter().zip(l.iter_mut().zip(r.iter_mut())) { let (a, b) = x.get(); *l = a as f32; *r = b as f32; }
    }
}
