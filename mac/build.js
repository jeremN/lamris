// npm run app : fabrique Sampler.app dans dist/, signée localement.
require('./web.js');
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
(async () => {
  const { packager } = await import('@electron/packager');
  const [out] = await packager({ dir: __dirname, out: path.join(__dirname, 'dist'), overwrite: true, name: 'Sampler', appBundleId: 'local.sampler.app', platform: process.platform, arch: process.arch, icon: path.join(__dirname, 'icon'), ignore: [/^\/dist/, /^\/(build|web)\.js$/], extendInfo: { NSMicrophoneUsageDescription: 'Sampler enregistre des sons avec le micro quand tu lances une prise.' } });
  if (process.platform === 'darwin') execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(out, 'Sampler.app')], { stdio: 'inherit' });
  console.log('Prêt :', path.join(out, process.platform === 'darwin' ? 'Sampler.app' : 'Sampler'), fs.existsSync(out));
})().catch(e => { console.error(e); process.exit(1); });
