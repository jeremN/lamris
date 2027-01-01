//! Deux nombres traités d'un coup : gauche et droite.
use std::ops::{Add, Mul, Sub};
#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
mod imp {
    use core::arch::wasm32::*;
    #[derive(Clone, Copy)]
    pub struct F2(v128);
    impl F2 {
        #[inline(always)] pub fn new(a: f64, b: f64) -> F2 { F2(f64x2(a, b)) }
        #[inline(always)] pub fn get(self) -> (f64, f64) { (f64x2_extract_lane::<0>(self.0), f64x2_extract_lane::<1>(self.0)) }
        #[inline(always)] pub fn a(self, o: F2) -> F2 { F2(f64x2_add(self.0, o.0)) }
        #[inline(always)] pub fn s(self, o: F2) -> F2 { F2(f64x2_sub(self.0, o.0)) }
        #[inline(always)] pub fn m(self, o: F2) -> F2 { F2(f64x2_mul(self.0, o.0)) }
        #[inline(always)] pub fn d(self, o: F2) -> F2 { F2(f64x2_div(self.0, o.0)) }
        #[inline(always)] pub fn limit(self, x: f64) -> F2 { F2(f64x2_pmin(f64x2_splat(x), f64x2_pmax(f64x2_splat(-x), self.0))) }
    }
}
#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
mod imp {
    #[derive(Clone, Copy)]
    pub struct F2(f64, f64);
    impl F2 {
        #[inline(always)] pub fn new(a: f64, b: f64) -> F2 { F2(a, b) }
        #[inline(always)] pub fn get(self) -> (f64, f64) { (self.0, self.1) }
        #[inline(always)] pub fn a(self, o: F2) -> F2 { F2(self.0 + o.0, self.1 + o.1) }
        #[inline(always)] pub fn s(self, o: F2) -> F2 { F2(self.0 - o.0, self.1 - o.1) }
        #[inline(always)] pub fn m(self, o: F2) -> F2 { F2(self.0 * o.0, self.1 * o.1) }
        #[inline(always)] pub fn d(self, o: F2) -> F2 { F2(self.0 / o.0, self.1 / o.1) }
        #[inline(always)] pub fn limit(self, x: f64) -> F2 { F2(self.0.clamp(-x, x), self.1.clamp(-x, x)) }
    }
}
pub use imp::F2;
impl Add for F2 { type Output = F2; #[inline(always)] fn add(self, o: F2) -> F2 { self.a(o) } }
impl Sub for F2 { type Output = F2; #[inline(always)] fn sub(self, o: F2) -> F2 { self.s(o) } }
impl Mul for F2 { type Output = F2; #[inline(always)] fn mul(self, o: F2) -> F2 { self.m(o) } }
impl Mul<F2> for f64 { type Output = F2; #[inline(always)] fn mul(self, o: F2) -> F2 { F2::new(self, self).m(o) } }
impl F2 {
    /// Tangente hyperbolique, écart sous 1e-4 près de la saturation et bien moindre ailleurs.
    #[inline(always)]
    pub fn tanh(self) -> F2 {
        if cfg!(feature = "exact") { let (a, b) = self.get(); return F2::new(a.tanh(), b.tanh()); }
        let (x, k) = (self.limit(4.97), |v: f64| F2::new(v, v));
        let z = x * x;
        let z2 = z * z;
        (x * ((k(135135.0) + k(17325.0) * z) + z2 * (k(378.0) + z))).d((k(135135.0) + k(62370.0) * z) + z2 * (k(3150.0) + k(28.0) * z))
    }
}
