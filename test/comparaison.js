// Compare le moteur Rust au moteur JavaScript d'origine (moteur-js.js), gardé ici comme référence.
const N=require('../web/engine.js'),{SAMPLES,PRESETS}=require('../web/presets.js');const O=require('./moteur-js.js');const sr=48000,lim=+process.argv[2]||-70;let bad=0;
const smp={};for(const k in SAMPLES)smp[k]=SAMPLES[k][1](sr);const db=x=>20*Math.log10(x+1e-20);
const cmp=(name,p,o)=>{const a=O.run(O.offline(p,smp,o)),b=N.run(N.offline(p,smp,o));let d=0,e=0;for(const c of ['L','R'])for(let i=0;i<a.L.length;i++){d+=(a[c][i]-b[c][i])**2;e+=a[c][i]**2}const r=10*Math.log10((d+1e-20)/(e+1e-12));const ok=r<lim||d/a.L.length<1e-12;if(!ok)bad++;if(!ok||process.argv[3])console.log((ok?'ok    ':'ECHEC ')+name+' écart '+r.toFixed(0)+' dB');return r};
for(const q of PRESETS){const p=q.make();for(const s of p.src)if(s&&s.auto){const D=O.detect(smp[s.sample].L,smp[s.sample].R,sr,.65,60),E=N.detect(smp[s.sample].L,smp[s.sample].R,sr,.65,60);if(JSON.stringify(D)!==JSON.stringify(E)){bad++;console.log('ECHEC découpe')}s.slices=D;delete s.auto}cmp(q.name,p,{note:q.cat==='Sampler'?38:48,hold:1,len:2.5,sr,take:1})}
const one=(t,f)=>{const p=N.initPatch();p.src=[N.newSrc(t)];if(t==='smp'||t==='gran')p.src[0].sample='forge';f&&f(p);return p};
for(const t of Object.keys(N.TYPES))for(const x of [.15,.5,.85])cmp(t+' '+x,one(t,p=>N.TYPES[t].p.forEach((s,k)=>p.v['s0.p'+k]=x)),{note:55,len:.8,sr});
for(let m=0;m<8;m++)cmp('filtre '+m,one('va',p=>{p.flt[0].type=m;N.put(p,'f0.cut',900);N.put(p,'f0.res',60);N.put(p,'f0.drv',12)}),{note:45,len:.6,sr});
for(const t of Object.keys(N.FX))for(let m=0;m<(t==='dist'?9:1);m++)for(const sync of t==='dly'?[false,true]:[false])cmp('effet '+t+' '+m,one('va',p=>{p.lanes[0].fx[0]={type:t,on:true,model:m,sync}}),{note:50,hold:.3,len:1,sr});
for(let i=0;i<6;i++)cmp('table '+i,one('wt',p=>{p.src[0].table=i;p.v['s0.p0']=.6}),{note:50,len:.3,sr});cmp('table tirée d’un son',one('wt',p=>{p.src[0].sample='choeur'}),{note:50,len:.3,sr});
for(let k=0;k<6;k++)for(const sync of [false,true])cmp('LFO '+k,one('wt',p=>{p.lfo[0].shape=k;p.lfo[0].sync=sync;p.lfo[0].trig=!sync;p.v['l0.skew']=.7;p.mod=[{s:'l0',d:'s0.semi',a:.1},{s:'c0',d:'f0.cut',a:-.4},{s:'rnd',d:'s0.pan',a:.5}];p.v['c0.var']=.5}),{note:50,len:.8,sr});
for(const l of [1,2,3])for(const rev of [false,true])cmp('boucle '+l+(rev?' envers':''),one('smp',p=>{Object.assign(p.src[0],{loop:l,rev,kt:true});N.put(p,'s0.p0',10);N.put(p,'s0.p1',30)}),{note:57,hold:.8,len:1.5,sr});
for(const mode of ['keys','pick','seq','rand'])cmp('tranches '+mode,one('smp',p=>{Object.assign(p.src[0],{mode,pick:2,slices:[0,.2,.4,.7]})}),{note:38,len:.5,sr});
console.log(bad?bad+' écart(s) trop grand(s)':'tout passe');process.exit(bad?1:0);
