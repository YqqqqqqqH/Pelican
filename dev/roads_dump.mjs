import fs from 'node:fs'; import { loadData, createWorld } from '../src/peru/world.js'; const w = createWorld(await loadData());
const o={n:w.nodes.map(n=>[n.x,n.z,n.y,n.edges.length]),e:w.edges.map(e=>[e.a,e.b,e.kind,e.half,e.name,e.bridge]),l:w.lots.map(l=>[l.t,l.d,l.P,l.b?(l.b.vacant?1:2):0,l.b&&l.b.P]),b:w.blocks.map(b=>[b.t,b.d,b.P])};
fs.writeFileSync(process.argv[2],JSON.stringify(o)); const H=[];for(let z=-900;z<900;z+=4){const r=[];for(let x=-2900;x<-2400;x+=4)r.push(+w.heightAt(x,z).toFixed(1));H.push(r)}fs.writeFileSync(process.argv[2]+'.h',JSON.stringify(H));
