#!/bin/sh
# Compile le moteur et le range dans web/dsp.js, que la page charge comme un simple script.
set -e
cd "$(dirname "$0")"
export RUSTFLAGS="-C target-feature=+simd128,+bulk-memory --remap-path-prefix=$HOME=~"
cargo build --release --target wasm32-unknown-unknown "$@"
node -e '
const fs = require("fs"), b = fs.readFileSync("target/wasm32-unknown-unknown/release/sampler_engine.wasm");
fs.writeFileSync("../web/dsp.js", "// Moteur sonore compilé depuis engine/ (Rust). Ne pas modifier à la main : lancer engine/build.sh.\nvar SAMPLER_DSP = \"" + b.toString("base64") + "\";\nif (typeof module !== \"undefined\") module.exports = SAMPLER_DSP;\n");
console.log("web/dsp.js :", Math.round(b.length / 1024), "Ko compilés");'
