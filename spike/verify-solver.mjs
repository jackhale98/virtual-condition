import {fit} from './fit-solver.mjs'; let s=11;const rnd=()=>(s=(s*48271)%2147483647)/2147483647;
const sets={two:[[30,0],[-30,0]],rect:[[40,40],[-40,40],[-40,-40],[40,-40]],lop:[[0,0],[60,0],[60,25]]};
const tern=(f,a,b,n)=>{for(let i=0;i<n;i++){const u=a+(b-a)/3,v=b-(b-a)/3;f(u)<f(v)?b=v:a=u}return f((a+b)/2)};
for(const [k,P] of Object.entries(sets)){let mx=0,moved=0;const M=40;for(let j=0;j<M;j++){const e=P.map(()=>[(rnd()-.5)*.4,(rnd()-.5)*.4]),c=P.map(()=>rnd()*.1);
 const f=(x,y,t)=>Math.max(...P.map((p,i)=>Math.hypot(e[i][0]+x-t*p[1],e[i][1]+y+t*p[0])-c[i]));
 const ref=tern(x=>tern(y=>tern(t=>f(x,y,t),-.02,.02,34),-.4,.4,34),-.4,.4,34);const v=fit(P,e,c);mx=Math.max(mx,v-ref);if(f(0,0,0)-v>1e-3)moved++}
 console.log(k,'random cases',M,'worst error vs brute force (mm)',mx.toExponential(1),'| cases where the solver really had to move:',moved)}
