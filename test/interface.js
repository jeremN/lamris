const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),cp=require('child_process');const S=require('../web/engine.js');
const srv=http.createServer((q,r)=>{const f=q.url==='/'?'/index.html':q.url;try{const b=fs.readFileSync(__dirname+'/../web'+f);r.setHeader('content-type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');r.end(b)}catch{r.statusCode=404;r.end()}}).listen(8124);
let bad=0;const ok=(c,m)=>{if(!c)bad++;console.log((c?'ok    ':'ECHEC ')+m)};
(async()=>{const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});const cx=await b.newContext({viewport:{width:1280,height:900},acceptDownloads:true});const p=await cx.newPage();p.on('pageerror',e=>{bad++;console.log('ERREUR',e.message,e.stack.split('\n').slice(0,3).join('|'))});
const U='http://localhost:8124/',ev=f=>p.evaluate(f),w=t=>p.waitForTimeout(t),tab=t=>p.click('#tab-'+t);
await p.goto(U);await p.waitForSelector('.pads button');await p.locator('#play .pads button').first().click();await w(300);await p.locator('#play .pads button').first().click();await w(110);ok(await ev(()=>__sampler.live.n>0),'pad : une voix joue');
// liaison LFO -> coupure
await tab('synth');await p.click('#mods button:has-text("LFO 1")');const k=p.locator('.k:has(label[title="Coupure"]) svg').first();let r=await k.boundingBox();await p.mouse.move(r.x+25,r.y+25);await p.mouse.down();await p.mouse.move(r.x+25,r.y+85,{steps:4});await p.mouse.up();ok(await ev(()=>__sampler.P.mod.some(m=>m.s==='l0'&&m.d==='f0.cut'&&m.a<-.2)),'liaison LFO vers coupure au glissé');await p.click('#arm button');
await p.keyboard.press('Control+z');ok(await ev(()=>!__sampler.P.mod.some(m=>m.s==='l0')),'annuler');await p.keyboard.press('Control+y');ok(await ev(()=>__sampler.P.mod.some(m=>m.s==='l0')),'rétablir');
// saisie
await p.locator('.k:has(label[title="Résonance"]) .val').first().click();await p.keyboard.type('42');await p.keyboard.press('Enter');ok(await ev(()=>Math.abs(__sampler.P.v['f0.res']-.42)<.001),'valeur saisie au clavier');
// découpe
await tab('smp');await p.click('text=Parts égales');ok(await ev(()=>__sampler.P.src[0].slices.length===8),'8 parts égales');await p.click('text=Couper à la main');const c=p.locator('canvas.draw').first();let q=await c.boundingBox();await p.mouse.click(q.x+q.width*.06,q.y+120);ok(await ev(()=>__sampler.P.src[0].slices.length===9),'coupe manuelle');await p.click('text=Fusionner');ok(await ev(()=>__sampler.P.src[0].slices.length===8),'fusion');await p.click('text=Détecter les attaques');
await p.click('text=Poser sur la timeline');ok(await ev(()=>__sampler.P.tl.clips.length===10&&__sampler.P.tl.clips[3].sl===3),'tranches posées sur la timeline');
const cl=p.locator('.clip').nth(3);let z=await cl.boundingBox();await p.mouse.move(z.x+8,z.y+15);await p.mouse.down();await p.mouse.move(z.x+60,z.y+15,{steps:5});await p.mouse.up();ok(await ev(()=>Math.abs(__sampler.P.tl.clips[3].t-.875)<.01),'clip déplacé');
// export
const dl=async f=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:30000}),f()]);const n='/tmp/dl-'+Math.random().toString(36).slice(2)+'.zip';await d.saveAs(n);const o=cp.execSync(`python3 -c "
import zipfile,wave,io,sys
z=zipfile.ZipFile('${n}');assert z.testzip() is None
for i in z.namelist():
  w=wave.open(io.BytesIO(z.read(i)));f=w.readframes(w.getnframes());print(i,w.getframerate(),w.getsampwidth()*8,'bits',round(w.getnframes()/w.getframerate(),2),'s crete',round(max(abs(int.from_bytes(f[k:k+3],'little',signed=True)) for k in range(0,len(f),3))/8388608,2))
"`).toString().trim();return o};
let o=await dl(()=>p.click('text=Exporter en WAV'));console.log(o);ok(/48000 24 bits/.test(o),'export timeline');
await p.selectOption('#preset','f7');await w(300);await tab('tl');o=await dl(()=>p.click('text=Exporter 5 variantes'));console.log(o);ok(o.split('\n').length===5,'5 variantes');
// capture
await tab('tl');await p.click('text=Écouter');await w(1900);await tab('cap');await p.locator('main >> text="Saisir"').click();await w(400);await p.screenshot({path:'/tmp/s-cap.png'});await p.click('text=Vers le sampler');await w(400);ok(await ev(()=>__sampler.P.src.some(s=>s&&s.type==='smp'&&/^u/.test(s.sample))),'capture vers sampler');const pk=await ev(()=>{const s=Object.values(__sampler.smp).find(s=>/Capture/.test(s.name));let m=0;for(const x of s.L)m=Math.max(m,Math.abs(x));return m});ok(pk>.1,'capture audible '+pk.toFixed(2));
await tab('cap');await p.click('text=Vers une table');await w(300);ok(await ev(()=>__sampler.P.src.some(s=>s&&s.type==='wt'&&s.sample)),'capture vers table d’ondes');
await p.selectOption('#preset','f5');await tab('cap');o=await dl(()=>p.locator('main button:has-text("Exporter en WAV")').last().click());console.log(o);ok(/ 4.0 s/.test(o),'boucle exportée');
// import
const L=new Float32Array(44100),R=L;for(let k=0;k<4;k++)for(let i=0;i<6000;i++)L[k*11025+i]=Math.sin(i*.09)*Math.exp(-i/1500)*.8;fs.writeFileSync('/tmp/quatre.wav',Buffer.from(S.wav({L,R,sr:44100})));await p.selectOption('#preset','f0');await tab('smp');await p.locator('input[type=file]').setInputFiles('/tmp/quatre.wav');await w(700);ok(await ev(()=>__sampler.P.src[0].slices.length===4),'import et découpe en 4');
await p.reload();await p.waitForSelector('#tab-smp');await w(500);ok(await ev(()=>/^u/.test(__sampler.P.src[0].sample)&&!!__sampler.smp[__sampler.P.src[0].sample]),'son importé retrouvé après rechargement');
// tous les patchs, tous les onglets
for(let i=0;i<9;i++){await p.selectOption('#preset','f'+i);for(const t of ['synth','smp','fx','mod','tl','cap'])await tab(t);await tab('synth');const n=await p.locator('.srcs .nm').count();for(let j=0;j<n;j++)await p.locator('.srcs .nm').nth(j).click();await p.keyboard.down('d');await w(120);const v=await ev(()=>__sampler.live.n);await p.keyboard.up('d');if(!v)ok(false,'patch '+i+' muet')}
// types de sources et effets ajoutés
await p.selectOption('#preset','f8');await tab('synth');for(const t of ['va','noise','smp','gran','str','modal','wt'])await p.selectOption('.srcs select',t);ok(await ev(()=>__sampler.P.src.length===8),'8 sources');await tab('fx');for(const t of ['dist','filt','comb','dly','rev','crush','chor','trans','comp'])await p.locator('select[aria-label="Ajouter un effet"]').first().selectOption(t);await p.locator('button[aria-label=Descendre]').first().click();ok(await ev(()=>__sampler.P.lanes.flatMap(l=>l.fx).filter(Boolean).length===9),'9 effets');
// secours sans AudioWorklet
const p2=await cx.newPage();p2.on('pageerror',e=>{bad++;console.log('ERREUR2',e.message)});await p2.addInitScript(()=>{delete window.AudioWorkletNode;localStorage.clear()});await p2.goto(U);await p2.waitForSelector('.pads button');await p2.locator('#play .pads button').first().click();await p2.waitForTimeout(500);await p2.locator('#play .pads button').first().click();await p2.waitForTimeout(120);ok(await p2.evaluate(()=>__sampler.fallback&&__sampler.live.n>0),'moteur de secours');
await p.setViewportSize({width:390,height:780});await p.selectOption('#preset','f0');await tab('synth');await w(300);await p.screenshot({path:'/tmp/m-synth.png'});await tab('smp');await p.screenshot({path:'/tmp/m-smp.png'});
console.log(bad?bad+' problème(s)':'tout passe');await b.close();srv.close()})().catch(e=>{console.log(e);process.exit(1)});
