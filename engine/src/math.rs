//! Petites fonctions communes. Les versions rapides servent à chaque échantillon.
pub const TAU: f64 = std::f64::consts::PI * 2.0;
pub const PI: f64 = std::f64::consts::PI;

#[inline(always)]
pub fn clamp(x: f64, a: f64, b: f64) -> f64 { if x < a { a } else if x > b { b } else { x } }
#[inline]
pub fn db(x: f64) -> f64 { 10f64.powf(x / 20.0) }
/// Arrondi de JavaScript : les moitiés vont vers le haut.
#[inline]
pub fn round(x: f64) -> f64 { (x + 0.5).floor() }

/// Générateur reproductible (mulberry32).
#[derive(Clone, Copy)]
pub struct Rng(pub u32);
impl Rng {
    #[inline]
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let a = self.0;
        let mut t = (a ^ (a >> 15)).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4294967296.0
    }
    /// Entre -1 et 1.
    #[inline]
    pub fn bi(&mut self) -> f64 { self.next() * 2.0 - 1.0 }
}
/// Bruit déterministe entre -1 et 1.
#[inline]
pub fn hash(n: i64, s: i64) -> f64 {
    let mut t = ((n ^ s) as u32).wrapping_mul(0x5bd1e995);
    t ^= t >> 13;
    t = t.wrapping_mul(0x5bd1e995);
    t ^= t >> 15;
    t as f64 / 2147483648.0 - 1.0
}

/// exp(x), erreur relative sous 1e-9.
#[inline(always)]
pub fn exp(x: f64) -> f64 {
    if cfg!(feature = "exact") { return x.exp(); }
    let y = clamp(x, -700.0, 700.0) * std::f64::consts::LOG2_E;
    let k = (y + 0.5).floor();
    let f = (y - k) * std::f64::consts::LN_2;
    let p = 1.0 + f * (1.0 + f * (0.5 + f * (1.0 / 6.0 + f * (1.0 / 24.0 + f * (1.0 / 120.0 + f * (1.0 / 720.0 + f * (1.0 / 5040.0 + f / 40320.0)))))));
    p * f64::from_bits(((k as i64 + 1023) as u64) << 52)
}
/// Écart sous 1e-4 près de la saturation, bien moindre ailleurs.
#[inline(always)]
pub fn tanh(x: f64) -> f64 {
    if cfg!(feature = "exact") { return x.tanh(); }
    let x = clamp(x, -4.97, 4.97);
    let z = x * x;
    let z2 = z * z;
    x * ((135135.0 + 17325.0 * z) + z2 * (378.0 + z)) / ((135135.0 + 62370.0 * z) + z2 * (3150.0 + 28.0 * z))
}
/// sin(2π u) pour tout u, erreur sous 1e-8.
#[inline(always)]
pub fn sin1(u: f64) -> f64 {
    if cfg!(feature = "exact") { return (TAU * u).sin(); }
    let r = u - (u + 0.5).floor();
    // replié sur un quart de tour
    let q = if r > 0.25 { 0.5 - r } else if r < -0.25 { -0.5 - r } else { r };
    let x = q * TAU;
    let z = x * x;
    x * (1.0 + z * (-1.0 / 6.0 + z * (1.0 / 120.0 + z * (-1.0 / 5040.0 + z * (1.0 / 362880.0 + z * (-1.0 / 39916800.0 + z / 6227020800.0))))))
}
#[inline(always)]
pub fn sin(x: f64) -> f64 { if cfg!(feature = "exact") { x.sin() } else { sin1(x / TAU) } }

/// Formes des modulateurs.
pub fn shape(k: i32, ph: f64, sk: f64, seed: i64) -> f64 {
    let c = ph.floor();
    let mut u = ph - c;
    if sk != 0.0 { let c = 0.5 + sk * 0.49; u = if u < c { u / c * 0.5 } else { 0.5 + (u - c) / (1.0 - c) * 0.5 }; }
    let c = c as i64;
    match k {
        0 => (TAU * u).sin(),
        1 => 1.0 - 4.0 * ((u + 0.25) % 1.0 - 0.5).abs(),
        2 => 2.0 * u - 1.0,
        3 => if u < 0.5 { 1.0 } else { -1.0 },
        4 => hash(c, seed),
        _ => { let (a, b) = (hash(c, seed), hash(c + 1, seed)); a + (b - a) * u * u * (3.0 - 2.0 * u) }
    }
}
