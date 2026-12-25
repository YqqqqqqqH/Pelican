// 地形补丁：建世界之前直接改高度网格（三次样条、画面、碰撞、草木都从这里取数，不用另开机制）。只动两处：马丘比丘山脊与瓦伊纳比丘峰、马拉斯盐田的扇形坡。
import { clamp, lerp, smooth } from '../common.js'; import { META as M } from './data.js'; import { AX, AG, cityY, agField, agMask, baseY } from './rural_machu_plan.js'; import { FAN, fanY } from './rural_maras_plan.js';
const { NX, NZ, CELL, X0, Z0, CX, CZ } = M;
const patch = (D, x0, z0, x1, z1, f) => { for (let j = Math.floor((z0 - Z0) / CELL); j <= Math.ceil((z1 - Z0) / CELL); j++) for (let i = Math.floor((x0 - X0) / CELL); i <= Math.ceil((x1 - X0) / CELL); i++) { const k = j * NX + i; D.H[k] = f(X0 + i * CELL, Z0 + j * CELL, D.H[k]); } };
const paint = (D, x0, z0, x1, z1, f) => { const C = CELL * 2; for (let j = Math.floor((z0 - Z0) / C); j <= Math.ceil((z1 - Z0) / C); j++) for (let i = Math.floor((x0 - X0) / C); i <= Math.ceil((x1 - X0) / C); i++) f(X0 + (i + .5) * C, Z0 + (j + .5) * C, D, (j * CX + i) * 4); };
const smax = (a, b, k) => { const h = clamp(.5 + .5 * (a - b) / k, 0, 1); return lerp(b, a, h) + k * h * (1 - h); };
const OFF = [[0, 0]]; for (const r of [4.5, 8]) for (let a = 0; a < 8; a++) OFF.push([Math.cos(a * .7854) * r, Math.sin(a * .7854) * r]);
// 城下的地：取附近最低的台面再压低一点，台面和挡墙盖住它
const under = (x, z) => { let m = 1e9; for (const [a, b] of OFF) { const X = x + a, Z = z + b; const c = cityY(X - AX(Z), Z); if (c !== null) m = Math.min(m, c - 1); else if (agMask(X, Z) > 0) m = Math.min(m, agField(X, Z) - .8); } return m; };
// 糖塔山：顶圆、壁陡，外圈收得更快，不压到河
const loaf = (x, z, cx, cz, top, k, r0, rm) => { const dx = x - cx, dz = z - cz, a = Math.atan2(dz, dx), r = Math.hypot(dx, dz) * (1 + .10 * Math.sin(a * 3 + 1) + .06 * Math.sin(a * 7)); return top - k * (Math.sqrt(r * r + r0 * r0) - r0) - Math.max(0, r - rm) ** 2 * .06; };
// 离最近河岸几米：河谷不动
const SEG = []; for (const r of M.rivers) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1]; if (Math.max(a[0], b[0]) > 2950 && Math.min(a[0], b[0]) < 3450 && Math.max(a[1], b[1]) > -1150 && Math.min(a[1], b[1]) < -400) SEG.push([a, b]); }
const riv = (x, z) => { let m = 1e9; for (const [a, b] of SEG) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - lerp(a[3], b[3], t)); } return m; };
export function landform(D) {
  patch(D, 3010, -1040, 3345, -490, (x, z, h) => { const ax = AX(clamp(z, -803, -600)), u = x - ax, cu = clamp(u, -76, 76), cz = clamp(z, -801, AG.v1 - 4), d = Math.hypot(u - cu, z - cz); let y = h;
    if (d < .01) { const m = under(x, z); y = m < 1e8 ? m : h; } else { let e = under(ax + cu, cz); if (e > 1e8) e = baseY(cz) - 4; const north = smooth(-612, -660, z), west = u < 0 ? north : 0, fl = lerp(468, 392, smooth(-650, -880, z));
      const w0 = 1 - smooth(4, 34, d), t0 = e - .8 - .55 * d; y = lerp(h, t0, w0); if (west > 0) { const wd = -76 - u, w1 = west * smooth(0, 6, wd) * (1 - smooth(62, 118, wd)), t1 = Math.max(fl, e - 1.5 - 1.55 * Math.max(0, wd)); if (z > -835) y = lerp(y, t1, w1 * (1 - smooth(-806, -835, z))); } if (z < -801) { const t = smooth(-801, -850, z), sd = lerp(e - 3, 452, t) - 1.8 * Math.max(0, -862 - z) - .9 * Math.max(0, Math.abs(x - lerp(3214, 3168, t)) - 22); y = smax(y, sd, 6); } }
    return lerp(h, smax(smax(y, loaf(x, z, 3126, -938, 640, 2.45, 34, 96), 7), loaf(x, z, 3080, -866, 532, 2.1, 16, 44), 6), smooth(6, 46, riv(x, z))); });
  // 山峰披绿：陡壁留岩，缓处是矮林
  paint(D, 3030, -1040, 3230, -830, (x, z, D, k) => { const q = 1 - smooth(70, 110, Math.hypot(x - 3126, z + 938)); if (q > 0) { D.m0[k + 2] = Math.max(D.m0[k + 2], 255 * q); D.m0[k + 3] = Math.max(D.m0[k + 3], 235 * q); } });
  const F = FAN; patch(D, F.x - 20, F.z - 130, F.x + 150, F.z + 110, (x, z, h) => { const [y, w] = fanY(x, z); return lerp(h, y, w); });
  return D; }
