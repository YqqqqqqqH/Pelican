// 兽类的一层皮：躯干、颈、四肢、肩胯肌肉先写成距离场并圆滑相融，再把各自的网格顶点推到同一张表面上。
// 肩和大腿因此长在身上，不是贴上去的椭球；蒙皮权重也从同一个场里取，迈腿时皮跟着走。
import { interp } from '../game/birds_geo.js'; import { clamp, smooth } from '../common.js';
const { hypot, abs, max, min, sqrt } = Math; export const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
// 截面椭圆（n>2 渐方）的径向距离
const rad = (x, v, rx, ry, n) => { const l = hypot(x, v); if (l < 1e-6) return -min(rx, ry); const k = n === 2 ? hypot(x / rx, v / ry) : (abs(x / rx) ** n + abs(v / ry) ** n) ** (1 / n); return (1 - 1 / k) * l; };
// 沿 z 单调的放样体。Q: [z, 上沿, 下沿, 半宽]；lo 下半截面的方度
export function sLoft(Q, lo = 2) { const M = 72, n = Q.length - 1, z0 = Q[0][0], z1 = Q[n][0], T = new Float32Array((M + 1) * 3), K = [0, 1, 2, 3].map(k => Q.map(q => q[k])); let t = 0; for (let i = 0; i <= M; i++) { const z = z0 + (z1 - z0) * i / M; while (t < 1 && interp(K[0], t) < z) t += .002; const a = interp(K[1], t), b = interp(K[2], t); T[i * 3] = (a + b) / 2; T[i * 3 + 1] = max((a - b) / 2, 1e-3); T[i * 3 + 2] = max(interp(K[3], t), 1e-3); }
  const o = [0, 0, 0]; const at = z => { const u = clamp((z - z0) / (z1 - z0), 0, 1) * M, i = min(M - 1, u | 0), f = u - i; for (let k = 0; k < 3; k++) o[k] = T[i * 3 + k] + (T[i * 3 + 3 + k] - T[i * 3 + k]) * f; return o; };
  const f = (x, y, z) => { const q = at(z), v = y - q[0], d = rad(x, v, q[2], q[1], v < 0 ? lo : 2), e = max(z0 - z, z - z1, 0); return e > 0 ? hypot(max(d, 0), e) : d; }; f.at = at; f.z0 = z0; f.z1 = z1; return f; }
// 折线粗管（颈）：Q 同上，但沿自身走向取截面
export function sTube(Q) { const n = Q.length - 1, Y = Q.map(q => (q[1] + q[2]) / 2), Z = Q.map(q => q[0]); return (x, y, z) => { let b = 1e9; for (let i = 0; i < n; i++) { const dy = Y[i + 1] - Y[i], dz = Z[i + 1] - Z[i], l2 = dy * dy + dz * dz, t0 = ((y - Y[i]) * dy + (z - Z[i]) * dz) / l2, t = clamp(t0, 0, 1), vy = y - Y[i] - dy * t, vz = z - Z[i] - dz * t, rx = Q[i][3] + (Q[i + 1][3] - Q[i][3]) * t, h0 = (Q[i][1] - Q[i][2]) / 2, rh = h0 + ((Q[i + 1][1] - Q[i + 1][2]) / 2 - h0) * t; b = min(b, rad(x, hypot(vy, vz), rx, rh, 2)); } return b; }; }
export const sChain = (P, R) => (x, y, z) => { let b = 1e9; for (let i = 0; i < P.length - 1; i++) { const p = P[i], q = P[i + 1], ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], t = clamp(((x - p[0]) * ex + (y - p[1]) * ey + (z - p[2]) * ez) / (ex * ex + ey * ey + ez * ez), 0, 1); b = min(b, hypot(x - p[0] - ex * t, y - p[1] - ey * t, z - p[2] - ez * t) - R[i] - (R[i + 1] - R[i]) * t); } return b; };
export const sEll = ([cx, cy, cz, rx, ry, rz]) => (x, y, z) => { const a = (abs(x) - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k = hypot(a, b, c); if (k < 1e-4) return -min(rx, ry, rz); return (k - 1) * k / (hypot(a / rx, b / ry, c / rz) || 1); };
// 从 p 沿单位向量 (dx,dy,dz) 走到场的零面，最多 cap；改写 q，返回走了多远
export function march(F, q, dx, dy, dz, cap, n = 7, back = 0) { let t = 0; for (let i = 0; i < n; i++) { const d = F(q[0] + dx * t, q[1] + dy * t, q[2] + dz * t); if (abs(d) < 2e-4) break; t = clamp(t - d, -back, cap); } q[0] += dx * t; q[1] += dy * t; q[2] += dz * t; return t; }
export function grad(F, x, y, z, e, o) { const a = F(x + e, y, z) - F(x - e, y, z), b = F(x, y + e, z) - F(x, y - e, z), c = F(x, y, z + e) - F(x, y, z - e), l = hypot(a, b, c) || 1; o[0] = a / l; o[1] = b / l; o[2] = c / l; return o; }
// 整只兽的场。d 物种表；肢体按 |x| 对称，只算一侧
export function skinField(d, H) { const sc = Q => Q.map(q => q.slice(0, 4).map(v => v * H)), body = sLoft(sc(d.T)), neck = sTube(sc(d.N)), kn = (d.kn ?? .16) * H, kl = (d.kl ?? .10) * H;
  const lim = [d.fl, d.hl].map(q => { const m = q.p.length, u = m === 4 ? 1 : 2; return { f: sChain(q.p.map(c => c.map(v => v * H)), q.r.map(v => v * H)), y0: q.p[0][1] * H, y1: q.p[u][1] * H }; }), mus = (d.mus || []).map(q => [sEll(q.slice(0, 6).map(v => v * H)), (q[6] ?? .10) * H]);
  const core = (x, y, z) => { let a = smin(body(x, y, z), neck(x, y, z), kn); for (const [f, k] of mus) a = smin(a, f(x, y, z), k); return a; };
  const all = (x, y, z) => { const c = core(x, y, z), X = abs(x); return smin(smin(c, lim[0].f(X, y, z), kl), lim[1].f(X, y, z), kl); };
  // 某点有多“属于”腿：返回 [前0后1, 权重]
  const o = [0, 0]; const leg = (x, y, z) => { const X = abs(x), a = lim[0].f(X, y, z), b = lim[1].f(X, y, z), i = a < b ? 0 : 1, L = lim[i], m = clamp(.5 + .5 * (core(x, y, z) - min(a, b)) / kl, 0, 1); o[0] = i; o[1] = m * (.10 + .90 * smooth(L.y0 + .04 * H, L.y1, y)); return o; };
  return { all, core, leg, lim, kl, neck, body }; }
