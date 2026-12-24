// 地块 → 建筑体量（纯数据、确定性）：退线、层数、层高、屋顶、用途。渲染、碰撞、室内、地图都以这里为准。
import { clamp, lerp, rng } from '../common.js';
const area = P => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; };
// 各区规则：front 临街退线、back 后退线（占进深比例）、fl 层数分布、fh 层高、styles 权重
export const RULE = {
  centro: { front: [0, 0], back: .16, fl: [[2, 6], [3, 4], [4, 1], [1, 1.4], [7, .5]], fh: [4.1, 5.2], styles: { colonial: 6, republican: 4, modern50: 1.4, corralon: .8 }, vacant: .02 },
  miraflores: { front: [2.5, 5], back: .2, fl: [[2, 1.6], [5, 2], [7, 3], [10, 2], [16, 1.2], [20, .5]], fh: [2.8, 3.1], styles: { apart: 6, tower: 2, chalet: 1.6, glass: .6 }, vacant: .03 },
  barranco: { front: [0, 1.6], back: .2, fl: [[1, 4], [2, 5], [3, .8], [5, .5]], fh: [3.6, 4.6], styles: { republican: 5, chalet: 2, painted: 3, apart: .7 }, vacant: .03 },
  popular: { front: [0, .8], back: .12, fl: [[1, 1.2], [2, 4], [3, 4], [4, 2], [5, .8]], fh: [2.6, 2.9], styles: { selfbuilt: 5, shopfront: 3, modern50: 1, workshop: 1 }, vacant: .04 },
  cerro: { front: [0, .5], back: .06, fl: [[1, 5], [2, 4], [3, 1.4]], fh: [2.35, 2.6], styles: { brick: 6, plaster: 3, plywood: 1.8 }, vacant: .09 },
  puerto: { front: [0, .6], back: .14, fl: [[1, 4], [2, 5], [3, 1]], fh: [2.7, 3.2], styles: { selfbuilt: 3, painted: 3, shopfront: 2, workshop: 1.5 }, vacant: .04 },
  costa: { front: [0, 1], back: .24, fl: [[1, 5], [2, 4], [3, .7]], fh: [2.9, 3.6], styles: { painted: 4, adobe: 3, selfbuilt: 2, shopfront: 1 }, vacant: .08 },
  valle: { front: [0, .4], back: .3, fl: [[1, 6], [2, 2.6]], fh: [3, 3.8], styles: { adobe: 5, painted: 3, selfbuilt: 1.4 }, vacant: .06 },
  oasis: { front: [1, 3], back: .2, fl: [[1, 4], [2, 4]], fh: [3, 3.4], styles: { painted: 4, adobe: 2, chalet: 2 }, vacant: .05 },
  andes: { front: [0, .2], back: .34, fl: [[1, 3], [2, 6]], fh: [2.4, 2.8], styles: { andean: 7, andeanWhite: 3 }, vacant: .06 },
  inca: { front: [0, 0], back: .38, fl: [[1, 4], [2, 5]], fh: [2.5, 2.9], styles: { incaBase: 6, andean: 3 }, vacant: .05 },
  puna: { front: [0, 1.5], back: .4, fl: [[1, 6], [2, 1.5]], fh: [2.2, 2.6], styles: { stoneThatch: 3, andean: 4, tinRoof: 3 }, vacant: .16 },
  selva: { front: [0, 1], back: .16, fl: [[1, 7], [2, 1.6]], fh: [2.6, 3], styles: { stilt: 7, stiltTin: 4 }, vacant: .06 } };
const pickW = (o, r) => { let s = 0; const e = Array.isArray(o) ? o : Object.entries(o); for (const q of e) s += q[1]; r *= s; for (const q of e) if ((r -= q[1]) <= 0) return q[0]; return e[0][0]; };
export const ROOF = { andean: ['gable', .52], andeanWhite: ['gable', .5], incaBase: ['gable', .56], stoneThatch: ['gable', .95], tinRoof: ['gable', .28], stilt: ['hip', .85], stiltTin: ['gable', .42], chalet: ['hip', .34], adobe: ['flat', 0], corralon: ['flat', 0], plywood: ['flat', .06] };
// lot: {id, t 镇, d 区, P [[x,z,临街]]}；heightAt 给地面
export function building(lot, heightAt, roadY) {
  const R = rng(lot.id * 7919 + 13), C = RULE[lot.d]; if (!C) return null; const n = lot.P.length, A = area(lot.P), sg = Math.sign(A) || 1; if (Math.abs(A) < 26) return null; const vacant = R() < C.vacant;
  // 主临街边：最长的临街边
  let fi = -1, fl = 0; const L = []; for (let i = 0; i < n; i++) { const a = lot.P[i], b = lot.P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); L.push(l); if (a[2] && l > fl) { fl = l; fi = i; } } const inner = fi < 0; if (inner) { fi = L.indexOf(Math.max(...L)); }
  const a = lot.P[fi], b = lot.P[(fi + 1) % n], ux = (b[0] - a[0]) / L[fi], uz = (b[1] - a[1]) / L[fi]; const nx = uz * sg, nz = -ux * sg; // 外法线
  const f0 = lerp(C.front[0], C.front[1], R()), side = lot.d === 'miraflores' || lot.d === 'selva' ? lerp(.6, 2.2, R()) : lot.d === 'puna' ? 1.2 : R() < .1 ? .7 : 0; let dep = 0; for (const p of lot.P) dep = Math.max(dep, -((p[0] - a[0]) * nx + (p[1] - a[1]) * nz)); const back = dep * C.back * (.4 + R() * 1.2);
  const off = []; for (let i = 0; i < n; i++) { const p = lot.P[i], q = lot.P[(i + 1) % n], ex = (q[0] - p[0]) / L[i], ez = (q[1] - p[1]) / L[i], ox = ez * sg, oz = -ex * sg, k = ox * nx + oz * nz; off.push(i === fi || p[2] && k > -.5 ? f0 : k < -.6 && !p[2] ? back : p[2] ? f0 * .6 : side); }
  let P = shrink(lot.P, off, sg); if (!P) P = lot.P.map(p => [p[0], p[1]]); const FA = Math.abs(area(P)); if (FA < 16) return null;
  // 主方向盒
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { const u = p[0] * ux + p[1] * uz, v = p[0] * nx + p[1] * nz; x0 = Math.min(x0, u); x1 = Math.max(x1, u); z0 = Math.min(z0, v); z1 = Math.max(z1, v); } const cu = (x0 + x1) / 2, cv = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, x = cu * ux + cv * nx, z = cu * uz + cv * nz;
  const style = pickW(C.styles, R()); let floors = pickW(C.fl, R()); if (style === 'tower' || style === 'glass') floors = Math.max(12, floors + 6); if (style === 'chalet' || style === 'corralon') floors = Math.min(floors, 2); if (style === 'plywood' || style === 'stoneThatch' || style === 'workshop') floors = 1; if (FA < 45) floors = Math.min(floors, 3); if (FA < 160) floors = Math.min(floors, 7); const fh = lerp(C.fh[0], C.fh[1], R()), g0 = lot.d === 'popular' || lot.d === 'puerto' ? .3 : 0;
  let lo = 1e9, hi = -1e9; for (const p of P) { const h = heightAt(p[0], p[1]); lo = Math.min(lo, h); hi = Math.max(hi, h); } const mx = (a[0] + b[0]) / 2 + nx * 1, mz = (a[1] + b[1]) / 2 + nz * 1; let y = inner ? hi : roadY ? roadY(mx, mz) : heightAt(mx, mz); y = clamp(y + .16, lo + .1, hi + .5); if (style === 'stilt' || style === 'stiltTin') y = lo + lerp(1.3, 2.4, R());
  const h = floors * fh + g0, rf = ROOF[style] || ['flat', 0], rise = rf[0] === 'flat' ? 0 : Math.min(w, d) / 2 * rf[1];
  // 门：主临街边上，偏一侧；渲染、室内、居民都用它
  const e0 = P[fi], e1 = P[(fi + 1) % n], el = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]), dw = Math.min(1.1, el * .4), dt = el < 3 ? .5 : (R() < .5 ? lerp(.18, .35, R()) : lerp(.65, .82, R())), door = { x: lerp(e0[0], e1[0], dt), z: lerp(e0[1], e1[1], dt), y, nx, nz, w: dw, t: dt, len: el };
  return { door, id: lot.id, lot, town: lot.t, district: lot.d, P, sg, fi, ux, uz, nx, nz, x, z, w, d, rot: Math.atan2(nx, nz), y, base: lo - .6, floors, fh, g0, h, top: y + h, roof: rf[0], rise, style, seed: (lot.id * 2654435761) >>> 0, vacant, inner, shop: !inner && (style === 'shopfront' || R() < ({ centro: .5, popular: .3, puerto: .3, costa: .2, valle: .25, andes: .25, barranco: .22, miraflores: .16, cerro: .12, selva: .18 }[lot.d] || .1)), area: FA }; }
export function shrink(P, off, sg = 1) { const n = P.length, o = [], q = []; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; q.push([a[0] - dz * off[i] * sg, a[1] + dx * off[i] * sg, dx, dz]); } for (let i = 0; i < n; i++) { const a = q[(i + n - 1) % n], b = q[i], d = a[2] * b[3] - a[3] * b[2]; if (Math.abs(d) < .08) { o.push([b[0], b[1]]); continue; } const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d; o.push([a[0] + a[2] * t, a[1] + a[3] * t]); } const A = area(o); if (A * sg <= 4 || Math.abs(A) > Math.abs(area(P))) return null; for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; if ((b[0] - a[0]) * q[i][2] + (b[1] - a[1]) * q[i][3] < .3) return null; } return o; }
// 屋面高度（坡屋顶按主方向盒算；屋脊沿长边）
export function roofY(b, x, z) { if (b.roof === 'flat') return b.top; const dx = x - b.x, dz = z - b.z, u = Math.abs(dx * b.ux + dz * b.uz), v = Math.abs(dx * b.nx + dz * b.nz), long = b.w >= b.d, a = long ? b.d / 2 - v : b.w / 2 - u, e = long ? b.w / 2 - u : b.d / 2 - v, m = Math.min(b.w, b.d) / 2; return b.top + b.rise * clamp((b.roof === 'hip' ? Math.min(a, e) : a) / m, 0, 1); }
