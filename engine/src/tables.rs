//! Tables d'ondes et détection d'attaques.
use crate::math::*;
pub const WN: usize = 1024;
pub const WF: usize = 16;
pub const WM: usize = 9;
const H: usize = WN / 2;
/// Longueur d'une table : 16 images, 9 niveaux de finesse, 1025 points.
pub const LEN: usize = WF * WM * (WN + 1);

fn fft(re: &mut [f64], im: &mut [f64], inv: bool) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n { let mut b = n >> 1; while j & b != 0 { j ^= b; b >>= 1; } j ^= b; if i < j { re.swap(i, j); im.swap(i, j); } }
    let mut len = 2;
    while len <= n {
        let a = (if inv { TAU } else { -TAU }) / len as f64;
        let (wr, wi, h) = (a.cos(), a.sin(), len >> 1);
        for i in (0..n).step_by(len) {
            let (mut cr, mut ci) = (1.0, 0.0);
            for j in i..i + h {
                let k = j + h;
                let (xr, xi) = (re[k] * cr - im[k] * ci, re[k] * ci + im[k] * cr);
                re[k] = re[j] - xr; im[k] = im[j] - xi; re[j] += xr; im[j] += xi;
                let t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
            }
        }
        len <<= 1;
    }
}
fn build(mut frame: impl FnMut(usize, &mut [f64; H], &mut [f64; H])) -> Vec<f32> {
    let mut t = vec![0f32; LEN];
    for f in 0..WF {
        let (mut r, mut i) = ([0.0; H], [0.0; H]);
        frame(f, &mut r, &mut i);
        let mut g = 0.0;
        for m in 0..WM {
            let (mut re, mut im, top) = ([0.0; WN], [0.0; WN], H >> m);
            for h in 1..top.max(2) { re[h] = r[h] / 2.0; im[h] = i[h] / 2.0; re[WN - h] = re[h]; im[WN - h] = -im[h]; }
            fft(&mut re, &mut im, true);
            if m == 0 { let (mut pk, mut e) = (1e-6f64, 0.0); for x in re { pk = pk.max(x.abs()); e += x * x; } g = (1.0 / pk).min(0.5 / (e / WN as f64 + 1e-12).sqrt()); }
            let o = &mut t[(f * WM + m) * (WN + 1)..][..WN + 1];
            for k in 0..WN { o[k] = (re[k] * g) as f32; }
            o[WN] = o[0];
        }
    }
    t
}
/// Les six tables fournies.
pub fn builtin(n: usize) -> Vec<f32> {
    build(|f, r, i| for h in 1..H {
        let (k, x, n1) = (h as f64, f as f64 / (WF - 1) as f64, h as i64);
        let (s, c) = match n {
            0 => {
                let odd = h % 2 == 1;
                let (s, tri, saw, sq, y) = ((h == 1) as u8 as f64, if odd { (if h % 4 == 1 { 1.0 } else { -1.0 }) / (k * k) } else { 0.0 }, 1.0 / k * 0.7, if odd { 1.0 / k } else { 0.0 }, x * 3.0);
                (if y < 1.0 { s * (1.0 - y) + tri * y } else if y < 2.0 { tri * (2.0 - y) + saw * (y - 1.0) } else { saw * (3.0 - y) + sq * (y - 2.0) }, 0.0)
            }
            1 => ((PI * k * (0.5 - 0.47 * x)).sin() / k, 0.0),
            2 => ([1, 2, 3, 4, 6, 8, 12, 16, 24, 32].iter().position(|&q| q == h).map_or(0.0, |a| { let a = a as f64; 0.92f64.powf(a) * (0.25 + 0.75 * (a * 1.9 + x * 5.0).cos().abs()) * (a < 1.0 + x * 9.5) as u8 as f64 }), 0.0),
            3 => { let (c, c2) = (3.0 + x * 17.0, 22.0 - x * 9.0); ((-(k - c).powi(2) / 5.0).exp() + 0.5 * (-(k - c2).powi(2) / 9.0).exp() + 0.5 / (k * k), 0.0) }
            4 => { let (a, b) = (hash(n1 * 31, 7), hash(n1 * 17, 99)); let on = (a > 0.55 - x * 0.5) as u8 as f64; if h == 1 { (1.0, 0.0) } else { (on * (b * 3.0).cos() / k.powf(1.05), on * (b * 3.0).sin() / k.powf(1.05)) } }
            _ => { let p = hash(n1, 1234) * PI * x; let a = (1.0 + 0.9 * (k * (1.0 + x * 3.0)).sin()) / k.powf(1.0 - 0.35 * x); (a * p.cos(), a * p.sin()) }
        };
        i[h] = -s;
        r[h] = c;
    })
}
/// Table tirée d'un échantillon : cherche la période, puis relève 16 cycles.
pub fn from_sample(l: &[f32], sr: f64) -> Vec<f32> {
    let g = |i: usize| l.get(i).copied().unwrap_or(0.0) as f64;
    let (mut pk, mut at) = (0.0, 0);
    for (i, x) in l.iter().enumerate() { if x.abs() > pk { pk = x.abs(); at = i; } }
    let n = 4096.min(l.len() >> 1);
    let o = at.min(l.len().saturating_sub(n * 2));
    let (mut best, mut per) = (0.0, 512);
    let e0: f64 = 1e-9 + (0..n).step_by(2).map(|i| g(o + i).powi(2)).sum::<f64>();
    let mut lag = (sr / 900.0).floor() as usize;
    while (lag as f64) < (n as f64).min(sr / 40.0) {
        let (mut s, mut e) = (0.0, 1e-9);
        for i in (0..n).step_by(2) { let b = g(o + i + lag); s += g(o + i) * b; e += b * b; }
        let c = s / (e0 * e).sqrt();
        if c > best + 0.02 { best = c; per = lag; }
        lag += 1;
    }
    build(|f, r, i| {
        let (mut re, mut im) = ([0.0; WN], [0.0; WN]);
        let st = ((l.len() as f64 - per as f64 - 2.0) * f as f64 / WF as f64).floor();
        for (i, x) in re.iter_mut().enumerate() { let p = (st + (i * per) as f64 / WN as f64).max(0.0); let k = p as usize; *x = g(k) + (g(k + 1) - g(k)) * (p - k as f64); }
        fft(&mut re, &mut im, false);
        for h in 1..H { r[h] = re[h]; i[h] = im[h]; }
    })
}
/// Positions des attaques, entre 0 et 1.
pub fn detect(l: &[f32], r: &[f32], sr: f64, sens: f64, gap_ms: f64) -> Vec<f64> {
    const HOP: usize = 128;
    let n = l.len() / HOP;
    let (mut pk, mut p) = (1e-9f64, 0.0);
    let e: Vec<f32> = (0..n).map(|i| {
        let mut e = 0.0;
        for j in i * HOP..(i + 1) * HOP { let x = (l[j] as f64 + r[j] as f64) / 2.0; let d = x - 0.9 * p; p = x; e += d * d + 0.05 * x * x; }
        pk = pk.max(e);
        e as f32
    }).collect();
    let d: Vec<f64> = e.iter().map(|&e| (10.0 * (e as f64 / pk + 1e-7).log10()) as f32 as f64).collect();
    let (th, fl, gap) = (20.0 - 17.0 * sens, -22.0 - 34.0 * sens, (gap_ms / 1000.0 * sr / HOP as f64).max(1.0));
    let (mut out, mut last) = (vec![], -1e9);
    for i in 0..n {
        let lo = (1..=4).fold(1e9f64, |a, k| a.min(if i < k { -70.0 } else { d[i - k] }));
        if d[i] > fl && d[i] - lo > th && i as f64 - last >= gap && d[i] >= if i > 0 { d[i - 1] } else { -99.0 } {
            let (s0, s1) = (i.saturating_sub(1) * HOP, l.len().min((i + 2) * HOP));
            let a = l[s0..s1].iter().fold(0f64, |a, x| a.max(x.abs() as f64));
            let mut j = s0;
            while j < s1 && (l[j].abs() as f64) < a * 0.12 { j += 1; }
            out.push(j.saturating_sub(24) as f64 / l.len() as f64);
            last = i as f64;
        }
    }
    out
}
