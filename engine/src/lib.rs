//! Moteur sonore de Sampler. Les modules forment une bibliothèque Rust ordinaire ;
//! ce fichier n'ajoute que les fonctions appelées par web/engine.js, une instance WebAssembly par moteur.
pub mod engine;
pub mod fx;
pub mod math;
pub mod over;
pub mod patch;
pub mod simd;
pub mod tables;
pub mod voice;

#[cfg(target_arch = "wasm32")]
mod ffi {
    use crate::{engine::Engine, patch::Patch, tables, voice::{Opt, Sample}};
    const OUT: usize = 4096;
    struct Host { e: Engine, buf: Vec<f64>, st: Vec<f64>, f: Vec<f32>, out: [Vec<f32>; 2], l: Vec<f32>, r: Vec<f32> }
    static mut HOST: Option<Host> = None;
    // Une instance n'a qu'un fil d'exécution et chaque fonction rend la main avant la suivante : un seul accès à la fois.
    #[allow(static_mut_refs)]
    fn host() -> &'static mut Host { unsafe { HOST.get_or_insert_with(|| Host { e: Engine::new(48000.0, 0.0), buf: vec![], st: vec![], f: vec![], out: [vec![0.0; OUT], vec![0.0; OUT]], l: vec![], r: vec![] }) } }

    #[no_mangle] pub extern "C" fn start(sr: f64, ring: f64) { host().e = Engine::new(sr, ring); }
    /// Zone d'entrée de `n` nombres, à remplir avant `patch`.
    #[no_mangle] pub extern "C" fn input(n: usize) -> *mut f64 { let b = &mut host().buf; b.clear(); b.resize(n, 0.0); b.as_mut_ptr() }
    #[no_mangle] pub extern "C" fn patch() { let h = host(); h.e.set_patch(Patch::read(&h.buf)); }
    #[no_mangle] pub extern "C" fn set(id: usize, v: f64) { host().e.set_param(id, v); }
    /// Zones gauche et droite d'un son à recevoir, avant `sample`, `table_of` ou `detect`.
    #[no_mangle] pub extern "C" fn left(n: usize) -> *mut f32 { let b = &mut host().l; *b = vec![0.0; n]; b.as_mut_ptr() }
    #[no_mangle] pub extern "C" fn right(n: usize) -> *mut f32 { let b = &mut host().r; *b = vec![0.0; n]; b.as_mut_ptr() }
    #[no_mangle] pub extern "C" fn sample(k: usize, sr: f64) { let h = host(); let (l, r) = (std::mem::take(&mut h.l), std::mem::take(&mut h.r)); h.e.set_sample(k, Sample { r: (r.len() == l.len()).then_some(r), l, sr }); }
    #[no_mangle] pub extern "C" fn use_table(k: usize) { host().e.use_table(k); }
    #[no_mangle] pub extern "C" fn on(note: f64, vel: f64, take: i32, slice: i32, solo: i32, seed: u32) { host().e.note_on(note, vel, Opt { take: take as i64, slice: slice as i64, solo: solo != 0, seed }); }
    #[no_mangle] pub extern "C" fn off(note: f64) { host().e.note_off(note); }
    #[no_mangle] pub extern "C" fn panic() { host().e.panic(); }
    /// Finesse du calcul : 1, 2 ou 4.
    #[no_mangle] pub extern "C" fn quality(k: usize) { host().e.set_quality(k); }
    /// Glisse vers les valeurs rangées dans `input`, en `sec` secondes.
    #[no_mangle] pub extern "C" fn morph(sec: f64) { let h = host(); h.e.morph(&h.buf, sec); }
    #[no_mangle] pub extern "C" fn bend(v: f64) { host().e.c.bend = v; }
    #[no_mangle] pub extern "C" fn out(c: usize) -> *const f32 { host().out[c & 1].as_ptr() }
    /// Calcule au plus 4096 échantillons, à lire dans `out`.
    #[no_mangle] pub extern "C" fn render(n: usize) { let h = host(); let n = n.min(OUT); let [l, r] = &mut h.out; h.e.render(&mut l[..n], &mut r[..n]); }
    #[no_mangle] pub extern "C" fn grab(sec: f64) -> usize { let h = host(); h.f = h.e.grab(sec); h.f.len() / 2 }
    #[no_mangle] pub extern "C" fn state() -> usize { let h = host(); h.e.state(&mut h.st); h.st.len() }
    #[no_mangle] pub extern "C" fn floats() -> *const f32 { host().f.as_ptr() }
    #[no_mangle] pub extern "C" fn numbers() -> *const f64 { host().st.as_ptr() }
    /// Table fournie (0 à 5), ou tirée du son reçu dans `left`.
    #[no_mangle] pub extern "C" fn table(k: i32, sr: f64) { let h = host(); h.f = if k >= 0 { tables::builtin(k as usize) } else { tables::from_sample(&h.l, sr) }; }
    #[no_mangle] pub extern "C" fn detect(sr: f64, sens: f64, gap: f64) -> usize { let h = host(); let r = if h.r.len() == h.l.len() { &h.r } else { &h.l }; h.st = tables::detect(&h.l, r, sr, sens, gap); h.st.len() }
}
