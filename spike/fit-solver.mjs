// Fast rigid best-fit: min over (x,y,theta) of max_i |e_i + t + theta*J*p_i| - c_i, smoothed-max Newton with annealing.
export function fit(P,e,c){ const n=P.length; let R=0;for(const p of P)R=Math.max(R,Math.hypot(p[0],p[1])); let x=0,y=0,q=0; // q=theta*R (length units)
  const jx=P.map(p=>-p[1]/R),jy=P.map(p=>p[0]/R),d=new Array(n),ux=new Array(n),uy=new Array(n),h=new Array(n),w=new Array(n);
  const hard=(x,y,q)=>{let m=-1e9;for(let i=0;i<n;i++)m=Math.max(m,Math.hypot(e[i][0]+x+q*jx[i],e[i][1]+y+q*jy[i])-c[i]);return m};
  const soft=(x,y,q,mu)=>{let mx=-1e9;for(let i=0;i<n;i++){const a=e[i][0]+x+q*jx[i],b=e[i][1]+y+q*jy[i];d[i]=Math.sqrt(a*a+b*b+mu*mu)-c[i];if(d[i]>mx)mx=d[i]}let S=0;for(let i=0;i<n;i++)S+=Math.exp((d[i]-mx)/mu);return mx+mu*Math.log(S)};
  let best=hard(0,0,0),scale=1e-3;for(const v of e)scale=Math.max(scale,Math.hypot(v[0],v[1]));
  for(let mu=scale;mu>1e-6;mu*=.25)for(let k=0;k<25;k++){
    let mx=-1e9;for(let i=0;i<n;i++){const a=e[i][0]+x+q*jx[i],b=e[i][1]+y+q*jy[i];h[i]=Math.sqrt(a*a+b*b+mu*mu);ux[i]=a/h[i];uy[i]=b/h[i];d[i]=h[i]-c[i];if(d[i]>mx)mx=d[i]}
    let W=0;for(let i=0;i<n;i++){w[i]=Math.exp((d[i]-mx)/mu);W+=w[i]}
    const g=[0,0,0],H=[[0,0,0],[0,0,0],[0,0,0]];
    for(let i=0;i<n;i++){const wi=w[i]/W,G=[ux[i],uy[i],ux[i]*jx[i]+uy[i]*jy[i]],A=[[1,0],[0,1],[jx[i],jy[i]]];
      for(let a=0;a<3;a++){g[a]+=wi*G[a];for(let b=0;b<3;b++)H[a][b]+=wi*((A[a][0]*A[b][0]+A[a][1]*A[b][1]-G[a]*G[b])/h[i]+G[a]*G[b]/mu)}}
    for(let a=0;a<3;a++){for(let b=0;b<3;b++)H[a][b]-=g[a]*g[b]/mu;H[a][a]+=1e-7/mu}
    const s=solve(H,g),dec=g[0]*s[0]+g[1]*s[1]+g[2]*s[2];if(!(dec>1e-4*mu))break;
    const F0=soft(x,y,q,mu);let st=1,ok=false;for(let j=0;j<25;j++){if(soft(x-st*s[0],y-st*s[1],q-st*s[2],mu)<=F0-1e-4*st*dec){ok=true;break}st*=.5}
    if(!ok)break;x-=st*s[0];y-=st*s[1];q-=st*s[2];best=Math.min(best,hard(x,y,q));
  } return best}
function solve(A,b){const M=A.map((r,i)=>[...r,b[i]]);for(let i=0;i<3;i++){let p=i;for(let r=i+1;r<3;r++)if(Math.abs(M[r][i])>Math.abs(M[p][i]))p=r;[M[i],M[p]]=[M[p],M[i]];for(let r=0;r<3;r++)if(r!==i){const k=M[r][i]/M[i][i];for(let c=i;c<4;c++)M[r][c]-=k*M[i][c]}}return M.map((r,i)=>r[3]/r[i])}
export function attack(P,rad,c,rnd){ // e_i anywhere on circle radius rad; structured starts + coordinate ascent
  const n=P.length,cs=P.map(()=>c),mk=a=>a.map(t=>[rad*Math.cos(t),rad*Math.sin(t)]);const base=P.map(p=>Math.atan2(p[1],p[0]));
  const starts=[base,base.map(a=>a+Math.PI),base.map((a,i)=>a+(i%2?1:-1)*Math.PI/2)];for(let k=0;k<3;k++)starts.push(base.map(()=>rnd()*2*Math.PI));
  let best=-1e9,arg;for(let a of starts){a=[...a];let v=fit(P,mk(a),cs);for(let st=Math.PI/3;st>.05;st*=.5){let go=true;while(go){go=false;for(let i=0;i<n;i++)for(const s of[st,-st]){const b=[...a];b[i]+=s;const w=fit(P,mk(b),cs);if(w>v+1e-7){v=w;a=b;go=true}}}}if(v>best){best=v;arg=a}}return{v:best,arg}}
