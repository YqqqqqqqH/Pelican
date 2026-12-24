import { world, net } from './roads_dup.mjs';
// node dev/roads_x.mjs :kind :x;z  → 沿路横断面：地形-路面 高差 / 归属 / 距路边
const [x, z] = process.argv[3].slice(1).split(';').map(Number);
let b, bd = 1e9; for (const e of world.edges) { if (e.kind !== process.argv[2].slice(1)) continue; const A = world.nodes[e.a], t = Math.min(e.len, Math.max(0, (x - A.x) * e.dx + (z - A.z) * e.dz)), d = Math.hypot(A.x + e.dx * t - x, A.z + e.dz * t - z); if (d < bd) { bd = d; b = { e, t }; } }
const e = b.e, A = world.nodes[e.a]; console.log(e.name, e.kind, e.half, net.style(net.info(e).c)); for (let s = 0; s < 12; s += 2) { let o = ''; for (let v = -4; v <= 4; v += .8) { const X = A.x + e.dx * (b.t + s) - e.dz * v, Z = A.z + e.dz * (b.t + s) + e.dx * v, q = world.roadAt(X, Z); o += (world.heightAt(X, Z) - (e.y0 + (e.y1 - e.y0) * (b.t + s) / e.len)).toFixed(2) + '/' + (q.e === e ? 'S' : q.e ? q.e.kind : '-') + q.d.toFixed(1) + ' '; } console.log(o); }
