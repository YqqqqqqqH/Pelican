import { world } from './roads_dup.mjs';
// 各类道路：路中/路边 处地形高出路面的比例（>2 cm）
const K = {}; for (const e of world.edges) { if (e.kind === 'plank' || e.bridge || e.kind==='stair') continue; const A = world.nodes[e.a]; for (let t = .3; t < e.len; t += .7) for (const v of [0, .5, .95]) { const x = A.x + e.dx * t - e.dz * v * e.half, z = A.z + e.dz * t + e.dx * v * e.half, y = e.y0 + (e.y1 - e.y0) * t / e.len, q = world.roadAt(x, z); if (q.e !== e) continue; const h = world.heightAt(x, z) - y, k = e.name + '|' + e.kind; const o = K[k] ??= { n: 0, up: 0, max: -9, at: null }; o.n++; if (h > .02) o.up++; if (h > o.max) { o.max = h; o.at = [x | 0, z | 0]; } } }
for (const k in K) if (K[k].up) console.log(k, K[k].n, (100 * K[k].up / K[k].n).toFixed(1) + '%', K[k].max.toFixed(2), K[k].at.join());
