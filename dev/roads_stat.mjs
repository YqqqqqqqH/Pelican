import { loadData, createWorld } from '../src/peru/world.js'; const w = createWorld(await loadData());
const K={}; for(const e of w.edges){const k=e.name+'|'+e.kind+(e.bridge?'|B':'');const q=K[k]??={n:0,len:0,hmin:9,hmax:0,smax:0,s:0};q.n++;q.len+=e.len;q.hmin=Math.min(q.hmin,e.half);q.hmax=Math.max(q.hmax,e.half);const s=Math.abs(e.y1-e.y0)/e.len;q.smax=Math.max(q.smax,s);q.s+=s}
for(const k of Object.keys(K).sort()){const q=K[k];console.log(k,q.n,'len',q.len.toFixed(0),'half',q.hmin,q.hmax,'smax',q.smax.toFixed(2),'savg',(q.s/q.n).toFixed(2))}
const deg={};for(const n of w.nodes){deg[n.edges.length]=(deg[n.edges.length]||0)+1}console.log('deg',deg,'edges',w.edges.length);
console.log('short edges',w.edges.filter(e=>e.len<3).length,w.edges.filter(e=>e.len<8).length);
const A=P=>{let s=0;for(let i=0,j=P.length-1;i<P.length;j=i++)s+=P[j][0]*P[i][1]-P[i][0]*P[j][1];return Math.abs(s/2)};
const LB=new Map();for(const l of w.lots){const c=[0,0];for(const p of l.P){c[0]+=p[0]/l.P.length;c[1]+=p[1]/l.P.length}const b=w.blockAt(c[0],c[1]);if(b)(LB.get(b.id)||LB.set(b.id,[]).get(b.id)).push(l)}
const BD={};for(const b of w.blocks){const k=b.t+'|'+b.d;(BD[k]??={n:0,a:0,empty:0,big:[]}).n++;const a=A(b.P),la=(LB.get(b.id)||[]).reduce((s,l)=>s+A(l.P),0);BD[k].a+=a;if(!la){BD[k].empty++;let x=0,z=0;for(const p of b.P){x+=p[0]/b.P.length;z+=p[1]/b.P.length}BD[k].big.push([a|0,x|0,z|0,b.P.length])}}
for(const k in BD){const q=BD[k];q.big.sort((a,b)=>b[0]-a[0]);console.log(k,'blocks',q.n,'area',q.a|0,'empty',q.empty,JSON.stringify(q.big.slice(0,8)))}
console.log('lots',w.lots.length,'vacant',w.buildings.filter(b=>b.vacant).length,'null',w.lots.filter(l=>!l.b).length);
console.log(w.towns.map(t=>[t.id,t.x,t.z,t.rx,t.rz].join(' ')).join('\n'));
