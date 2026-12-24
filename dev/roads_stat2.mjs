import { loadData, createWorld } from '../src/peru/world.js'; const w = createWorld(await loadData());
const S={};const q=(a,p)=>{a.sort((x,y)=>x-y);return a[Math.floor((a.length-1)*p)].toFixed(2)};
for(const e of w.edges){const A=w.nodes[e.a],k=e.kind+(e.bridge?'|B':'');const s=S[k]??={c:[],e:[],o:[],n:0,bad:0};for(let t=2;t<e.len;t+=5)for(const u of[0,1,-1,2,-2]){const off=u===0?0:Math.sign(u)*(Math.abs(u)===1?e.half-.1:e.half+1.6);const x=A.x+e.dx*t-e.dz*off,z=A.z+e.dz*t+e.dx*off,r=w.roadAt(x,z);if(r.e!==e)continue;const y=e.y0+(e.y1-e.y0)*t/e.len,h=w.heightAt(x,z);(Math.abs(u)===0?s.c:Math.abs(u)===1?s.e:s.o).push(h-y)}}
for(const k in S){const s=S[k];for(const j of['c','e','o'])if(s[j].length)console.log(k,j,s[j].length,'min',q(s[j],0),'p1',q(s[j],.01),'p10',q(s[j],.1),'med',q(s[j],.5),'p90',q(s[j],.9),'p99',q(s[j],.99),'max',q(s[j],1),'>0.05:',(s[j].filter(v=>v>.05).length/s[j].length*100).toFixed(1)+'%')}
// 边穿楼
const bad={};let list=[];for(const e of w.edges){const A=w.nodes[e.a];let hit=0;for(let t=1;t<e.len;t+=2)for(const u of[0,e.half,-e.half])if(w.buildingAt(A.x+e.dx*t-e.dz*u,A.z+e.dz*t+e.dx*u))hit++;if(hit){bad[e.name+e.kind]=(bad[e.name+e.kind]||0)+1;if(list.length<20)list.push([e.id,e.name,A.x|0,A.z|0,hit])}}console.log(bad,JSON.stringify(list));
// 滨海路横剖面
for(let z=-850;z<900;z+=100){let l=null,bd=1e9;for(const e of w.edges)if(e.name==='滨海路'){const A=w.nodes[e.a];if(Math.abs(A.z-z)<bd){bd=Math.abs(A.z-z);l=[A.x,A.y]}}if(bd>60)continue;const r=[];for(let d=-90;d<=60;d+=8)r.push(w.heightAt(l[0]+d,z).toFixed(1));console.log(z,l.map(v=>v.toFixed(1)).join(),r.join(' '))}
const c=w.town.chorrillos;for(const z of[560,600,640,680,720]){const r=[];for(let x=-2900;x<-2500;x+=15)r.push(w.heightAt(x,z).toFixed(1));console.log('ch',z,r.join(' '))}
