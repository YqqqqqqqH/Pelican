import { loadData, createWorld } from '../../src/peru/world.js';
const w = createWorld(await loadData()); const c={},e={},v={};
for(const b of w.buildings){const k=b.town+'/'+b.district+'/'+b.style;c[k]=(c[k]||0)+1; e[b.P.length]=(e[b.P.length]||0)+1; if(b.vacant)v[b.town]=(v[b.town]||0)+1;}
console.log(JSON.stringify(c),e,v); console.log(Object.keys(w).join(' ')); console.log(w.towns.map(t=>JSON.stringify(t).slice(0,200)).join('\n'));
const b=w.buildings.find(b=>b.style==='colonial'); console.log(b);
for(const [x,z] of [[-1950,-520],[-2560,-200],[-2500,200],[-2100,120],[-1400,-650]]){const s=w.buildingsIn(x-40,z-40,x+40,z+40);let per=0,fl=0;for(const b of s){let p=0;for(let i=0;i<b.P.length;i++){const q=b.P[(i+1)%b.P.length];p+=Math.hypot(q[0]-b.P[i][0],q[1]-b.P[i][1])}per+=p;fl+=b.floors}console.log(x,z,'80m格',s.length||s.size,per|0,fl)}
