import {fit,attack} from './fit-solver.mjs';
let s=7;const rnd=()=>(s=(s*48271)%2147483647)/2147483647;
const rect=[[40,40],[-40,40],[-40,-40],[40,-40]], circ8=Array.from({length:8},(_,i)=>[46*Math.cos(i*Math.PI/4),46*Math.sin(i*Math.PI/4)]);
for(const [nm,P] of [['4 holes',rect],['8 holes',circ8]]){attack(P,.1,.15,rnd);
 for(const T of [.1,.15,.19,.2,.21,.3]){const t0=performance.now();const r=attack(P,.05+T/2,.15,rnd);const ms=performance.now()-t0;const vc=.05+T/2-.15;console.log(nm,'T',T,'search',r.v.toFixed(5),'closed',vc.toFixed(5),'diff',Math.abs(r.v-vc).toExponential(1),ms.toFixed(1)+'ms')}}
// acceptance score: fixed batch of 2000 covers; how many WORKING covers does each drawing accept? mate = pin gauge at VC 10.1
const N=2000,batch=[];const g=()=>{let t=0;for(let i=0;i<6;i++)t+=rnd();return (t-3)/Math.sqrt(.5)};
for(let k=0;k<N;k++)batch.push({d:10.1+rnd()*.5,e:rect.map(()=>[g()*.055,g()*.055])});
const works=batch.map(b=>b.d<=10.5+1e-9&&fit(rect,b.e,rect.map(()=>(b.d-10.1)/2))<=1e-6);const W=works.filter(Boolean).length;
const score=(lo,hi,T,mod)=>{const t0=performance.now();let acc=0,bad=0;batch.forEach((b,i)=>{if(b.d<lo||b.d>hi)return;const tz=T+(mod==='M'?b.d-lo:mod==='L'?hi-b.d:0);if(fit(rect,b.e,rect.map(()=>tz/2))<=1e-6){works[i]?acc++:bad++}});return `${(100*acc/W).toFixed(0)}% of working parts accepted, ${bad} accepted parts that jam, ${(performance.now()-t0).toFixed(0)}ms`};
console.log('working covers in batch',W,'of',N);
for(const a of [[10.3,10.5,.2,''],[10.3,10.5,.2,'M'],[10.3,10.5,.3,'M'],[10.3,10.5,.2,'L'],[10.1,10.5,0,'M']])console.log(a.join(' '),'->',score(...a));
