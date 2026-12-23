// Arithmetic check of every Package 1 reference answer AND a just-too-loose neighbour. All mm.
const r=(n,ok,bad)=>console.log(n.padEnd(34),'reference:',ok.map(x=>x.toFixed(4)).join(' '),'| looser:',bad.map(x=>x.toFixed(4)).join(' '));
// margin >=0 means works
r('01 pin/bushing size',[10.0-10.0,.15-(10.1-9.95)],[10.0-10.01,.15-(10.1-9.94)]);
r('02 rod straightness M VC<=10.06',[10.06-(10+.06)],[10.06-(10+.07)]);
r('03 flat seal .05',[.05-.05],[.05-.06]);
r('05 boss perp M VC<=12.1',[12.1-(12+.1)],[12.1-(12+.11)]);
r('06 parallel .04',[.04-.04],[.04-.05]);
const brg=(T,m)=>.05-(T/2+(m==='M'?.02/2:0)); r('07 bearing bore RFS',[brg(.1)],[brg(.11),brg(.1,'M')]);
r('08 dowel cover',[(10.3-.2)-10.1],[(10.3-.21)-10.1]);
r('09 floating M8',[8.5-.5-8],[8.5-.51-8]);
const fx=(H,F,T1,T2,P,D,proj)=>H-(F+T1+T2*(proj?1:1+2*P/D)); r('10 fixed, projected / not',[fx(8.6,8,.3,.3,12,16,true)],[fx(8.6,8,.31,.3,12,16,true),fx(8.6,8,.3,.3,12,16,false)]);
r('11 zero at MMC',[(10.1-0)-10.1],[(10.1-.01)-10.1]);
const wall=(T,m)=>{let w=9;for(let h=12;h<=12.2001;h+=.01){const t=T+(m==='L'?12.2-h:m==='M'?h-12:0);w=Math.min(w,(20-h)/2-t/2)}return w-3.6}; r('12 LMC wall>=3.6',[wall(.6,'L')],[wall(.61,'L'),wall(.6,'M')]); console.log('   RFS 0.6 also safe, margin',wall(.6).toFixed(4));
// contrast
const L=h=>{const c=[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};const C=(a,b)=>{const[x,y]=[L(a),L(b)].sort((p,q)=>q-p);return((x+.05)/(y+.05)).toFixed(1)};
const t={film:'#E3E8E6',ink:'#1C2224',granite:'#343A3B',steel:'#A9B1B0',blue:'#1F3FA8',blueOnGranite:'#8FA8F5',red:'#B3261E'};
console.log('ink/film',C(t.ink,t.film),'blue/film',C(t.blue,t.film),'red/film',C(t.red,t.film),'film/granite',C(t.film,t.granite),'lightblue/granite',C(t.blueOnGranite,t.granite),'steel/granite',C(t.steel,t.granite));
