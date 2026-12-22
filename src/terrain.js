// 海岛：高度场、公路、崖壁、植被、村庄、灯塔与路旁道具。全部程序化。
// createTerrain({track, quality, renderer}) -> { group, heightAt(x,z), update(dt,camera,riderPos), ... }
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, GLSL_NOISE, atmosphere, clamp, lerp, smooth, rng } from './common.js';
import { ROAD_HALF } from './track.js';

// ───────────────────────── 高度场网格 ─────────────────────────
const NG = 1025, CELL = 0.75, SIZE = (NG - 1) * CELL, X0 = 30 - SIZE / 2, Z0 = 20 - SIZE / 2;

// ───────────────────────── JS 噪声 ─────────────────────────
const PERM = new Uint8Array(512), RND = new Float32Array(256);
{ const r = rng(90211), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; for (let i = 0; i < 256; i++) RND[i] = r(); }
const h1 = i => RND[PERM[i & 255]];
const h2 = (i, j) => RND[PERM[(PERM[i & 255] + j) & 255]];
function n2(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm2(x, y, o = 4) { let a = .5, s = 0, t = 0; for (let k = 0; k < o; k++) { s += a * n2(x, y); t += a; const q = 1.62 * x + 1.18 * y + 7.3; y = 1.62 * y - 1.18 * x + 3.1; x = q; a *= .5; } return s / t; }
function n3(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h);
  const A = PERM[i & 255], B = PERM[(i + 1) & 255], q = (P, jj, kk) => RND[PERM[(PERM[(P + jj) & 255] + kk) & 255]];
  const x00 = lerp(q(A, j, k), q(B, j, k), u), x10 = lerp(q(A, j + 1, k), q(B, j + 1, k), u), x01 = lerp(q(A, j, k + 1), q(B, j, k + 1), u), x11 = lerp(q(A, j + 1, k + 1), q(B, j + 1, k + 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w); }
function fbm3(x, y, z, o = 3) { let a = .5, s = 0, t = 0; for (let k = 0; k < o; k++) { s += a * n3(x, y, z); t += a; x = x * 2.03 + 5.1; y = y * 2.03 + 1.7; z = z * 2.03 + 9.2; a *= .5; } return s / t; }

// ───────────────────────── 海岸线（逆时针，陆地在左）：x, z, 崖度 0..1 ─────────────────────────
const COAST = [
  [75, 176, 0], [71, 200, 0], [74, 221, 0], [96, 231, 0], [130, 228, .05], [168, 221, 0], [205, 207, .12], [240, 187, .3], [270, 160, .62], [297, 124, .85], [313, 82, 1], [319, 44, 1],
  [309, 4, 1], [298, -32, 1], [272, -66, 1], [240, -76, 1], [210, -68, 1], [188, -50, .9], [172, -30, .7], [156, -15, .35], [140, -12, .25], [126, -24, .5], [122, -52, .85], [121, -84, 1], [115, -116, 1],
  [96, -146, 1], [66, -170, 1], [32, -186, 1], [12, -204, 1], [-2, -230, 1], [-26, -246, 1], [-50, -238, 1], [-64, -212, 1], [-78, -192, 1], [-110, -180, 1], [-144, -163, .95], [-178, -136, 1], [-204, -106, .8],
  [-224, -84, .9], [-240, -52, 1], [-246, -20, 1], [-252, 10, .8], [-250, 58, 1], [-247, 96, 1], [-236, 134, .9], [-216, 162, 1], [-196, 187, .85], [-164, 209, 1], [-128, 219, 1], [-98, 220, 1], [-77, 217, 1], [-66, 209, 1],
  [-64, 198, 1], [-63, 184, 1], [-63, 168, 1], [-56, 150, .55], [-38, 136, .1], [-14, 129, 0], [14, 127, 0], [40, 131, 0], [63, 139, 0], [77, 155, 0],
];
const HILLS = [[-100, -30, 62, 30], [-60, 70, 48, 15], [18, 12, 46, 21], [206, 66, 46, 24], [150, 96, 40, 11], [30, -80, 40, 10], [-150, 80, 40, 9], [-26, -214, 26, 4]];
export const LIGHTHOUSE = { x: -27, z: -219 };

function buildHeight(track, pads, paths) {
  const M = NG * NG, len = track.length, RAMP = 9, RAMP_H = 1.15, n = track.N;
  // 路面基准高度（扣掉木坡道的抬升）
  const ry = new Float32Array(n);
  for (let i = 0; i < n; i++) { const d = len - i * track.ds; ry[i] = track.pos[i].y - (d < RAMP ? RAMP_H * (1 - d / RAMP) ** 2 : 0); }
  // 海岸线重采样 1m，沿法线加不规则扰动
  const cc = new THREE.CatmullRomCurve3(COAST.map(p => new THREE.Vector3(p[0], p[2] * 10, p[1])), true, 'centripetal'); cc.arcLengthDivisions = 1600;
  const NC = Math.round(cc.getLength()), co = cc.getSpacedPoints(NC).slice(0, NC), cx = new Float32Array(NC), cz = new Float32Array(NC), ck = new Float32Array(NC), nx = new Float32Array(NC), nz = new Float32Array(NC);
  const w = i => ((i % NC) + NC) % NC;
  for (let i = 0; i < NC; i++) { const a = co[w(i - 4)], b = co[w(i + 4)], l = Math.hypot(b.x - a.x, b.z - a.z), k = clamp(co[i].y / 10, 0, 1);
    const ox = -(b.z - a.z) / l, oz = (b.x - a.x) / l; // 向海
    const nearGap = 1 - smooth(6, 26, Math.hypot(co[i].x + 64, co[i].z - 199)) * smooth(5, 30, Math.hypot(co[i].x - 72, co[i].z - 200));
    const amp = lerp(2.5, 7, k) * (1 - nearGap), e = ((fbm2(co[i].x / 26 + 9, co[i].z / 26 + 4, 4) - .5) * 2.6) * amp;
    cx[i] = co[i].x + ox * e; cz[i] = co[i].z + oz * e; ck[i] = k; }
  for (let it = 0; it < 3; it++) { const ax = cx.slice(), az = cz.slice(); for (let i = 0; i < NC; i++) { cx[i] = (ax[w(i - 1)] + 2 * ax[i] + ax[w(i + 1)]) / 4; cz[i] = (az[w(i - 1)] + 2 * az[i] + az[w(i + 1)]) / 4; } }
  for (let i = 0; i < NC; i++) { let a = w(i - 3), b = w(i + 3), l = Math.hypot(cx[b] - cx[a], cz[b] - cz[a]); nx[i] = -(cz[b] - cz[a]) / l; nz[i] = (cx[b] - cx[a]) / l; }
  // 最近点传播（两遍扫描）
  const prop = (px, pz, cnt, step, skip) => {
    const id = new Int32Array(M).fill(-1), D = new Float32Array(M).fill(1e9);
    for (let i = 0; i < cnt; i += step) { if (skip && skip(i)) continue; const gi = Math.round((px[i] - X0) / CELL), gj = Math.round((pz[i] - Z0) / CELL); if (gi < 0 || gj < 0 || gi >= NG || gj >= NG) continue;
      const c = gj * NG + gi, d = (px[i] - X0 - gi * CELL) ** 2 + (pz[i] - Z0 - gj * CELL) ** 2; if (d < D[c]) { D[c] = d; id[c] = i; } }
    const tr = (c, x, z, o) => { const q = id[o]; if (q >= 0) { const a = px[q] - x, b = pz[q] - z, d = a * a + b * b; if (d < D[c]) { D[c] = d; id[c] = q; } } };
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < NG; j++) { const z = Z0 + j * CELL; for (let i = 0; i < NG; i++) { const c = j * NG + i, x = X0 + i * CELL; if (i) tr(c, x, z, c - 1); if (j) { tr(c, x, z, c - NG); if (i) tr(c, x, z, c - NG - 1); if (i < NG - 1) tr(c, x, z, c - NG + 1); } } }
      for (let j = NG - 1; j >= 0; j--) { const z = Z0 + j * CELL; for (let i = NG - 1; i >= 0; i--) { const c = j * NG + i, x = X0 + i * CELL; if (i < NG - 1) tr(c, x, z, c + 1); if (j < NG - 1) { tr(c, x, z, c + NG); if (i) tr(c, x, z, c + NG - 1); if (i < NG - 1) tr(c, x, z, c + NG + 1); } } }
    }
    return { id, D };
  };
  const rx = new Float32Array(n), rz = new Float32Array(n); for (let i = 0; i < n; i++) { rx[i] = track.pos[i].x; rz[i] = track.pos[i].z; }
  const R = prop(rx, rz, n, 1, i => track.isGap(i * track.ds)), C = prop(cx, cz, NC, 1);
  // 海岸细化：折线上的带符号距离。符号用法线方向（1m 间距足够）
  const cd = new Float32Array(M), K = new Float32Array(M);
  for (let c = 0; c < M; c++) { const i = C.id[c], x = X0 + (c % NG) * CELL, z = Z0 + ((c / NG) | 0) * CELL, dx = x - cx[i], dz = z - cz[i], s = dx * nx[i] + dz * nz[i], d = Math.sqrt(C.D[c]); cd[c] = d < 1.5 ? -s : s > 0 ? -d : d; K[c] = ck[i]; }
  { // 崖度场模糊，抹掉中轴上的突变
    const t = new Float32Array(M), r = 7, blur = (src, dst, st, a, b, sb) => { for (let j = 0; j < b; j++) { let s = 0, o = j * sb; for (let i = -r; i <= r; i++) s += src[o + clamp(i, 0, a - 1) * st]; for (let i = 0; i < a; i++) { dst[o + i * st] = s / (2 * r + 1); s += src[o + Math.min(i + r + 1, a - 1) * st] - src[o + Math.max(i - r, 0) * st]; } } };
    for (let k = 0; k < 2; k++) { blur(K, t, 1, NG, NG, NG); blur(t, K, NG, NG, NG, 1); } }
  // 大尺度基面：路高的反距离权重 + 丘陵（粗网格 12m，双线性放大后由噪声掩盖）
  const GC = 65, cs = SIZE / (GC - 1), base = new Float32Array(GC * GC);
  for (let j = 0; j < GC; j++) for (let i = 0; i < GC; i++) { const x = X0 + i * cs, z = Z0 + j * cs; let s = 0, t = 0;
    for (let q = 0; q < n; q += 20) { if (track.isGap(q * track.ds)) continue; const d = (rx[q] - x) ** 2 + (rz[q] - z) ** 2 + 60, ww = 1 / (d * Math.sqrt(d)); s += ww * ry[q]; t += ww; }
    base[j * GC + i] = s / t; }
  const cub = (p, q, r, s, t) => q + .5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
  const baseAt = (x, z) => { const u = clamp((x - X0) / cs, 1, GC - 3), v = clamp((z - Z0) / cs, 1, GC - 3), i = u | 0, j = v | 0, f = u - i, g = v - j, B = (a, b) => base[(j + b) * GC + i + a];
    const r = b => cub(B(-1, b), B(0, b), B(1, b), B(2, b), f); return cub(r(-1), r(0), r(1), r(2), g); };

  const H = new Float32Array(M), rd = new Float32Array(M), dirt = new Float32Array(M);
  const launch = (x, z) => 1 - smooth(20, 60, Math.hypot(x + 60, z - 195));
  for (let c = 0; c < M; c++) {
    const cc_ = cd[c]; if (cc_ < -92) { H[c] = -40; rd[c] = 120; continue; } const x = X0 + (c % NG) * CELL, z = Z0 + ((c / NG) | 0) * CELL;
    const i = R.id[c], dx = x - rx[i], dz = z - rz[i], T = track.tan[i], th = Math.hypot(T.x, T.z), along = (dx * T.x + dz * T.z) / th, lat = dx * track.right[i].x + dz * track.right[i].z, dist = Math.sqrt(R.D[c]);
    const end = i === n - 1 || track.isGap((i - 1) * track.ds) || i === 0; const sd = end ? Math.max(Math.abs(lat), dist) : Math.abs(lat); rd[c] = Math.min(sd, 120);
    const kk = smooth(.2, .75, K[c]);
    if (cc_ < 0) { // 海床
      const a = -cc_, ln = launch(x, z), g = (.055 * a + .0024 * a * a) + (fbm2(x / 9, z / 9, 3) - .5) * smooth(2, 14, a) * 1.6;
      H[c] = Math.max(-40, lerp(-g - .02 * a, lerp(-1.6 - 1.4 * n2(x / 13, z / 13), -6.6, ln) - g * .9, kk)); continue; }
    // 陆地
    let hh = baseAt(x, z); for (const q of HILLS) { const d2 = ((x - q[0]) ** 2 + (z - q[1]) ** 2) / (q[2] * q[2]); if (d2 < 9) hh += q[3] * Math.exp(-d2) * 1.0; }
    const far = smooth(4, 40, dist);
    hh += ((fbm2(x / 46, z / 46, 4) - .5) * 9 * far + (fbm2(x / 11, z / 11, 3) - .5) * 1.7 * smooth(3.5, 12, dist));
    hh += (n2(x / 2.1, z / 2.1) - .5) * .16 * smooth(3.4, 5, dist);
    { const u = (x - 26) / 46, v = (z - 82) / 36, e = 1 - smooth(.62, 1.15, Math.sqrt(u * u + v * v)); if (e > 0) hh = lerp(hh, 6.2 + (106 - z) * .30 + (n2(x / 9, z / 9) - .5) * .6, e); }
    hh += kk * smooth(16, 3, cc_) * smooth(7, 15, dist) * ((fbm2(x / 15 + 21, z / 15, 3) - .62) * 9);
    // 近路：路基 + 内侧小边沟
    const seaward = lat > 0, y = ry[i] + (end ? 0 : T.y / th * clamp(along, -1, 1)), s_ = i * track.ds, deck = (s_ > len - RAMP - .5) || (s_ >= track.gap.end - 1 && s_ < track.gap.end + 26);
    const ditch = -.32 * Math.exp(-(((sd - 5.0) / .8) ** 2)) * (seaward ? .35 : 1), yb = y - (deck ? .42 : .11) + ditch + (n2(x / 1.7, z / 1.7) - .5) * .1 * smooth(3, 4, sd);
    const wr = end ? smooth(1.0, 7, dist) : smooth(3.3, seaward ? 17 : 30, sd);
    // 剖面：滩 / 崖
    const beach = .062 * cc_ + .0012 * cc_ * cc_ + (fbm2(x / 7, z / 7, 2) - .5) * .5 * smooth(2, 12, cc_), hb = lerp(beach, hh, smooth(9, 48, cc_));
    const t = clamp(cc_ / 3, 0, 1), foot = lerp(-1.6 - 1.4 * n2(x / 13, z / 13), -6.6, launch(x, z));
    const roadLand = m => lerp(yb, m, wr);
    const hc = lerp(foot, roadLand(hh), t), hbr = lerp(roadLand(hb), hb, 1 - smooth(0, 5, cc_));
    H[c] = lerp(hbr, hc, kk);
  }
  const at = (x, z) => { const u = (x - X0) / CELL, v = (z - Z0) / CELL; if (!(u >= 0 && v >= 0 && u < NG - 1 && v < NG - 1)) return -40; const i = u | 0, j = v | 0, f = u - i, g = v - j, c = j * NG + i;
    return (H[c] * (1 - f) + H[c + 1] * f) * (1 - g) + (H[c + NG] * (1 - f) + H[c + NG + 1] * f) * g; };
  const stamp = (x, z, r, fn) => { const i0 = Math.max(0, Math.ceil((x - r - X0) / CELL)), i1 = Math.min(NG - 1, Math.floor((x + r - X0) / CELL)), j0 = Math.max(0, Math.ceil((z - r - Z0) / CELL)), j1 = Math.min(NG - 1, Math.floor((z + r - Z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(X0 + i * CELL - x, Z0 + j * CELL - z); if (d < r) fn(j * NG + i, d, X0 + i * CELL, Z0 + j * CELL); } };
  // 小路：沿线压平一点并露土
  for (const p of paths) { const cv = new THREE.CatmullRomCurve3(p.pts.map(q => new THREE.Vector3(q[0], 0, q[1]))), m = Math.ceil(cv.getLength() / .6), hs = [];
    const pt = cv.getSpacedPoints(m); for (const q of pt) hs.push(at(q.x, q.z)); for (let k = 0; k < 12; k++) for (let i = 1; i < m; i++) hs[i] = (hs[i - 1] + hs[i + 1] + hs[i] * 2) / 4;
    pt.forEach((q, i) => stamp(q.x, q.z, p.w * 2.2, (c, d) => { const a = 1 - smooth(p.w * .7, p.w * 2.2, d); if (rd[c] < 3.4) return; H[c] = lerp(H[c], hs[i] - .03, a * .35); dirt[c] = Math.max(dirt[c], 1 - smooth(p.w * .55, p.w * 1.15, d + (n2(q.x + d * 3, q.z) - .5) * .5)); })); }
  // 建筑地坪
  for (const p of pads) { p.h = p.h ?? at(p.x, p.z) + (p.dh || 0); stamp(p.x, p.z, p.r * 1.9, (c, d) => { const a = 1 - smooth(p.r, p.r * 1.9, d); H[c] = lerp(H[c], p.h, a); dirt[c] = Math.max(dirt[c], (p.dirt ?? .8) * (1 - smooth(p.r * .85, p.r * 1.25, d + (n2(c * .37, d) - .5)))); }); }
  return { H, rd, cd, K, dirt, at, stamp, coast: { NC, cx, cz, ck, nx, nz }, ry };
}

// ───────────────────────── RTIN 自适应三角网（无裂缝），按块输出便于视锥剔除 ─────────────────────────
function buildTIN(H, weight, maxErr, chunks) {
  const T = NG - 1, nTri = T * T * 2 - 2, nPar = nTri - T * T, err = new Float32Array(NG * NG);
  const co = new Uint16Array(nTri * 4);
  for (let i = 0; i < nTri; i++) { let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; if (id & 1) { bx = by = cx = T; } else { ax = ay = cy = T; }
    while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; }
    const k = i * 4; co[k] = ax; co[k + 1] = ay; co[k + 2] = bx; co[k + 3] = by; }
  for (let i = nTri - 1; i >= 0; i--) { const k = i * 4, ax = co[k], ay = co[k + 1], bx = co[k + 2], by = co[k + 3], mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, m = my * NG + mx;
    const e = Math.abs((H[ay * NG + ax] + H[by * NG + bx]) / 2 - H[m]) * weight[m]; let v = Math.max(err[m], e);
    if (i < nPar) { v = Math.max(v, err[((ay + cy) >> 1) * NG + ((ax + cx) >> 1)], err[((by + cy) >> 1) * NG + ((bx + cx) >> 1)]); } err[m] = v; }
  const Q = chunks, cs = T / Q, out = Array.from({ length: Q * Q }, () => ({ map: new Map(), v: [], idx: [] })); let tris = 0;
  const emit = (ax, ay, bx, by, cx, cy) => { const ha = H[ay * NG + ax], hb = H[by * NG + bx], hc = H[cy * NG + cx]; if (ha < -26 && hb < -26 && hc < -26) return;
    const o = out[Math.min(Q - 1, ((ay + by + cy) / 3 / cs) | 0) * Q + Math.min(Q - 1, ((ax + bx + cx) / 3 / cs) | 0)]; tris++;
    const V = (x, y) => { const k = y * NG + x; let q = o.map.get(k); if (q === undefined) { q = o.v.length; o.map.set(k, q); o.v.push(k); } o.idx.push(q); }; V(ax, ay); V(bx, by); V(cx, cy); };
  const rec = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && err[my * NG + mx] > maxErr) { rec(cx, cy, ax, ay, mx, my); rec(bx, by, cx, cy, mx, my); } else emit(ax, ay, bx, by, cx, cy); };
  rec(0, 0, T, T, T, 0); rec(T, T, 0, 0, 0, T);
  return { out: out.filter(o => o.idx.length), tris };
}

// ───────────────────────── 程序化细节贴图（GPU 烘焙，可平铺，带 mip） ─────────────────────────
const TILE_GLSL = /* glsl */`
float ph(vec2 p, float per){ p = mod(p, per); return h21(p + 17.3); }
vec2 ph2(vec2 p, float per){ p = mod(p, per); return h22(p + 41.7); }
float pn(vec2 p, float per){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(ph(i,per),ph(i+vec2(1,0),per),f.x), mix(ph(i+vec2(0,1),per),ph(i+vec2(1,1),per),f.x), f.y); }
float pf(vec2 u, float per, int o){ float a=.5,s=0.,t=0.; for(int i=0;i<o;i++){ s+=a*pn(u*per,per); t+=a; a*=.5; per*=2.; u+=.137; } return s/t; }
vec3 pw(vec2 u, float per){ vec2 p=u*per, i=floor(p), f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=ph2(i+g,per); vec2 r=g+o-f; float d=dot(r,r); if(d<a){b=a;a=d;id=ph(i+g+3.,per);} else if(d<b) b=d; } return vec3(sqrt(a),sqrt(b),id); }
`;
const BAKE_VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
function bakeTile(quad, renderer, size, body, bump, norm) {
  const o = { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) }, rt = new THREE.WebGLRenderTarget(size, size, o);
  const m = new THREE.ShaderMaterial({ vertexShader: BAKE_VS, fragmentShader: 'varying vec2 vU;\n' + GLSL_NOISE + TILE_GLSL + body.src + (body.raw || 'void main(){ gl_FragColor=vec4(hv(vU),0.,1.); }'), depthTest: false, depthWrite: false });
  const draw = (mat, t) => { quad.material = mat; renderer.setRenderTarget(t); quad.render(renderer); };
  if (body.raw) draw(m, rt); else { const h = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); draw(m, h); norm.uniforms.t.value = h.texture; norm.uniforms.k.value.set(1 / size, bump); draw(norm, rt); h.dispose(); }
  m.dispose(); return rt.texture;
}
const normMat = () => new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: new THREE.Vector2() } }, vertexShader: BAKE_VS, fragmentShader: 'varying vec2 vU; uniform sampler2D t; uniform vec2 k; void main(){ vec2 a=texture2D(t,vU).rg; vec2 e=vec2(k.x,0.); vec2 g=vec2(texture2D(t,vU+e).r-texture2D(t,vU-e).r,texture2D(t,vU+e.yx).r-texture2D(t,vU-e.yx).r)*.5/k.x*k.y; vec3 n=normalize(vec3(-g,1.)); gl_FragColor=vec4(n.xy*.5+.5,a); }', depthTest: false, depthWrite: false });
const TILE = {
  noise: { src: '', raw: 'void main(){ vec4 c=vec4(pf(vU,4.,6),pf(vU+.31,5.,6),pf(vU+.57,8.,5),pf(vU+.83,16.,4)); gl_FragColor=clamp((c-.5)*1.75+.5,0.,1.); }' },
  rock: { src: `// 每格一片随机倾斜的断面 + 断续裂缝：硬岩的棱面感
    vec2 fc(vec2 u, vec2 per, out float id){ vec2 p=u*per, i=floor(p), f=fract(p); float a=9., b=9.; vec2 r0=vec2(0.), ii=vec2(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), k=mod(i+g,per), r=g+h22(k+41.7+per.x)-f; float d=dot(r,r); if(d<a){ b=a; a=d; r0=r; ii=k; } else if(d<b) b=d; } id=h21(ii+3.1+per.y); vec2 t=h22(ii+9.7)-.5; return vec2(id*.55+dot(r0,t)*1.1, sqrt(b)-sqrt(a)); }
    vec2 hv(vec2 u){ vec2 w=(vec2(pf(u,5.,3),pf(u+.4,5.,3))-.5)*.10+(vec2(pf(u,28.,3),pf(u+.6,28.,3))-.5)*.022; float a,b,c; vec2 A=fc(u+w,vec2(4.,7.),a), B=fc(u+w*.8+.3,vec2(11.,17.),b), D=fc(u+w*.5+.7,vec2(29.,41.),c);
      float m=pf(u+.21,4.,4), f=pf(u+w,8.,7), r=1.-abs(pf(u+w*1.5+.11,6.,6)*2.-1.); float ck=smoothstep(.07,.0,A.y)*smoothstep(.46,.60,m)+smoothstep(.06,.0,B.y)*smoothstep(.54,.68,pf(u+.63,6.,3))*.6;
      float h=.20+A.x*.36+B.x*.20+D.x*.09+(f-.5)*.62+(r-.6)*.22-ck*.22; return vec2(clamp(h,0.,1.), clamp(.5+(pf(u,20.,5)-.5)*1.1+(a-.5)*.14+(b-.5)*.14-ck*.22,0.,1.)); }` },
  soil: { src: `float peb(vec2 u,float per,float dens,out float id){ vec3 c=pw(u,per); id=c.z; float r=.2+.26*fract(c.z*7.3); return step(1.-dens,fract(c.z*13.7))*sqrt(max(0.,1.-pow(c.x/r,2.)))*r; }
    vec2 hv(vec2 u){ float a,b,c; float p1=peb(u,11.,.3,a),p2=peb(u+.37,27.,.5,b),p3=peb(u+.71,61.,.7,c); float f=pf(u,6.,8); float h=f*.5+max(p1*1.0,max(p2*.55,p3*.25)); float m=max(step(.01,p1),max(step(.01,p2),step(.03,p3)*.7)); return vec2(clamp(h,0.,1.), clamp(mix(.18+f*.45, .45+.45*fract((p1>0.01?a:p2>0.01?b:c)*5.1), m),0.,1.)); }` },
  asph: { src: `vec2 hv(vec2 u){ vec3 a=pw(u,46.), b=pw(u+.21,97.); float s1=smoothstep(.62,.1,a.x)*(.5+.5*a.z), s2=smoothstep(.6,.15,b.x)*(.35+.4*b.z); float f=pf(u,8.,6); float h=max(s1,s2)*.75+f*.2; float v=.30+.34*step(.02,s1-s2*.8)*(a.z-.2)+.18*b.z*s2+(f-.5)*.5; return vec2(clamp(h,0.,1.),clamp(v,0.,1.)); }` },
};
// ───────────────────────── 材质：地表共用 GLSL ─────────────────────────
const LAND_GLSL = /* glsl */`
uniform sampler2D tN, tB, tSun, tNoise, tRock, tSoil; uniform vec4 uMap; uniform vec3 uRiderPos;
vec3 gN; float gRough, gAO, gTrans;
vec2 mapUV(vec2 xz){ return (xz - uMap.xy) * uMap.z + uMap.w; }
// 高度场推算的远距离日照遮挡（.r 仅地形，.g 含树冠与房屋；实时阴影范围外才用 .g）
float farSun(vec3 p){ vec2 uv = mapUV(p.xz); if (uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return 1.;
  vec2 s = texture2D(tSun, uv).rg; float y = p.y + .45;
  return smoothstep(s.r-.5, s.r+.6, y) * mix(1., smoothstep(s.g-.5, s.g+.5, y), smoothstep(18., 26., distance(p.xz, uRiderPos.xz))); }
vec4 tri(sampler2D t, vec3 p, vec3 n, out vec3 dn){ vec3 w = pow(abs(n), vec3(5.)); w /= w.x+w.y+w.z;
  vec4 a = texture2D(t,p.zy), b = texture2D(t,p.xz), c = texture2D(t,p.xy); vec2 A=a.rg*2.-1., B=b.rg*2.-1., C=c.rg*2.-1.;
  dn = w.x*vec3(0.,A.y,A.x) + w.y*vec3(B.x,0.,B.y) + w.z*vec3(C.x,C.y,0.); return a*w.x + b*w.y + c*w.z; }
vec4 mac(vec2 xz){ return clamp((textureLod(tNoise,xz/31.,0.)*.5+textureLod(tNoise,mat2(.8,.6,-.6,.8)*xz/53.+.37,0.)*.5-.5)*1.45+.5,0.,1.); }
vec3 grassCol(vec2 xz, vec4 n1, vec4 n2){ 
  vec3 c = mix(vec3(.085,.125,.028), vec3(.15,.155,.045), smoothstep(.35,.62,n1.r));
  c = mix(c, vec3(.31,.24,.095), smoothstep(.46,.72,n1.g*.7+n2.r*.36)*.85);
  c = mix(c, vec3(.055,.095,.03), smoothstep(.58,.75,n2.b)*.6); return c; }
// 石灰岩：层理、赭色带、水渍、地衣、湿润基脚
void rockMat(vec3 p, vec3 n, out vec3 col, out float rough, out vec3 N, out float hh){
  vec3 d1,d2; vec4 a = tri(tRock,p/2.6,n,d1), b = tri(tRock,p/11.3+.37,n,d2); float nr = smoothstep(30.,6.,distance(cameraPosition,p)); vec3 d3=vec3(0.); vec4 fr=vec4(.5); if(nr>0.) fr=tri(tRock,p/.63+.19,n,d3); vec4 ns = texture2D(tNoise,p.xz/90.);
  float warp = (ns.r-.5)*5. + (b.b-.5)*1.4 + (p.x*.02-p.z*.015); float Y = p.y+warp;
  float l1 = texture2D(tNoise,vec2(Y/31.,.13)).g, l2 = texture2D(tNoise,vec2(Y/6.7,.61+p.x*.0011)).r, l3 = texture2D(tNoise,vec2(Y/1.6,.27+p.z*.002)).b;
  float side = smoothstep(.75,.35,abs(n.y));
  col = mix(vec3(.50,.465,.39), vec3(.76,.70,.585), smoothstep(.30,.58,l1+(l2-.5)*.4));
  col = mix(col, vec3(.60,.41,.21), smoothstep(.50,.68,l1*.35+l2*.75+(ns.a-.5)*.2)*.75);
  col = mix(col, vec3(.40,.20,.10), smoothstep(.62,.78,l2)*smoothstep(.45,.7,ns.g)*.6);
  col *= mix(1., .80+.40*l3, side*.8);
  col *= .62 + .62*a.a*(.6+.8*b.a); col *= 1.+(fr.a-.5)*.55*nr;
  float st = texture2D(tNoise,vec2((p.x-p.z)*.21,p.y*.017+.3)).g*texture2D(tNoise,vec2((p.x+p.z)*.055+.4,p.y*.012)).r;
  col = mix(col, col*vec3(.44,.43,.44), side*smoothstep(.30,.46,st)*.65);
  vec4 li = texture2D(tNoise,p.xz/3.1+p.y*.19); 
  col = mix(col, vec3(.40,.24,.045), smoothstep(.68,.8,li.b)*smoothstep(.5,.65,ns.b)*.55*smoothstep(1.5,5.,p.y));
  col = mix(col, vec3(.25,.27,.20), smoothstep(.6,.75,li.a)*.35);
  float wet = 1.-smoothstep(.25,1.25,p.y+(b.b-.5)*1.4); vec3 alg = mix(vec3(.05,.055,.035), vec3(.07,.09,.03), li.r);
  col = mix(col, mix(col*.36,alg,smoothstep(.9,.1,p.y+(li.g-.5)*.8)*.7), wet);
  rough = mix(.92, .42, wet); hh = a.b; float cav = smoothstep(.10,.48,a.b)*smoothstep(.08,.42,b.b); col *= mix(.62,1.05,cav);
  // 层理法线：细层边缘的水平刻线
  float e=.05; float l3b = texture2D(tNoise,vec2((Y+e)/1.6,.27+p.z*.002)).b; 
  N = normalize(n + d1*.8 + d2*.55 + d3*.55*nr + vec3(0.,(l3-l3b)*2.6*side,0.)); gAO = mix(.55,1.,cav); }
void gravelMat(vec2 xz, out vec3 col, out vec2 dn, out float h){ vec4 s = texture2D(tSoil,xz/1.05), l = texture2D(tNoise,xz/9.); 
  col = mix(vec3(.20,.155,.105), vec3(.37,.325,.26), s.a) * (.75+.5*l.r); dn = s.rg*2.-1.; h = s.b; }
vec4 leafLight; 
`;
const DIRECT_GLSL = /* glsl */`
void RE_Direct_Land(const in IncidentLight dl, const in vec3 gp, const in vec3 gn, const in vec3 gv, const in vec3 gc, const in PhysicalMaterial material, inout ReflectedLight rl){
  IncidentLight L = dl; if (dot(L.direction, (viewMatrix*vec4(uSunDir,0.)).xyz) > .999) L.color *= farSun(vAtmosPos);
  RE_Direct_Physical(L, gp, gn, gv, gc, material, rl);
  #ifdef FOLIAGE
    float t = pow(saturate(dot(-gv, L.direction)), 5.)*.9 + .32*saturate(.35-dot(gn, L.direction));
    rl.directDiffuse += L.color * gTrans * t * diffuseColorT;
  #endif
}
#undef RE_Direct
#define RE_Direct RE_Direct_Land
`;

function makeMaterials(ctx) {
  const { shared, quality } = ctx;
  // land(mat, {defs, vpars, vbegin, vnormal, fpars, color, foliage}, key)
  const land = (mat, o, key) => atmosphere(mat, s => {
    Object.assign(s.uniforms, shared, o.uniforms || {});
    if (o.vpars) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + o.vpars);
    if (o.vnormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', o.vnormal);
    if (o.vbegin) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', o.vbegin);
    s.fragmentShader = s.fragmentShader.replace('void main() {', (o.foliage ? '' : '') + (o.fpars || '') + '\nvoid main() {\n gN=vec3(0.,1.,0.); gRough=.9; gAO=1.; gTrans=0.;')
      .replace('varying vec3 vViewPosition;', 'varying vec3 vViewPosition;' + (o.foliage ? '\n#define FOLIAGE\nvec3 diffuseColorT=vec3(0.);' : ''))
      .replace('#include <common>', '#include <common>\n/*LAND*/')
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + DIRECT_GLSL)
      .replace('#include <color_fragment>', o.color)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', o.keepNormal ? (o.normalPost || '') : 'normal = normalize((viewMatrix*vec4(gN,0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO*gAO;');
    // atmosphere 会在 <common> 之后插入噪声与 uSunDir；LAND 放在它们之后
    s.fragmentShader = s.fragmentShader.replace('/*LAND*/', '').replace(/(return col \* T \+ ins \* \(1\. - T\);\s*\})/, '$1\n' + LAND_GLSL);
    if (o.post) o.post(s);
  }, key);

  const M = {};
  M.land = land;
  const std = p => new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, ...p });
  // 地形
  M.ground = land(std(), { color: /* glsl */`
    vec3 wp = vAtmosPos; vec2 uv = mapUV(wp.xz); vec4 tn = texture2D(tN,uv), tb = texture2D(tB,uv); float camD = distance(cameraPosition,wp);
    vec3 n = normalize(vec3(tn.x, sqrt(max(.02,1.-dot(tn.xy,tn.xy))), tn.y));
    vec4 n1 = texture2D(tNoise,wp.xz/170.), n2 = mac(wp.xz), n3 = mix(texture2D(tNoise,wp.xz/5.3),texture2D(tNoise,mat2(.6,.8,-.8,.6)*wp.xz/11.7+.2),smoothstep(20.,70.,camD)*.6);
    vec3 gc; vec2 gd; float gh; gravelMat(wp.xz,gc,gd,gh);
    // 草地
    vec3 gr = grassCol(wp.xz,n1,n2); float nearF = smoothstep(75.,18.,camD);
    vec4 so = texture2D(tSoil,wp.xz/2.3+.4); vec3 thatch = mix(vec3(.10,.075,.042), gr*1.05, .40+.45*n3.r) * (.55+.7*so.a);
    vec3 far_ = gr*(.62+.72*n3.g*n3.r*1.6)*(.85+.3*n3.a); 
    vec3 col = mix(far_, thatch, nearF); vec3 N = normalize(n + vec3((n3.r-.5)*.5,0.,(n3.b-.5)*.5)*(1.-nearF) + vec3(so.r*2.-1.,0.,so.g*2.-1.)*.45*nearF); float rough=.95; float ao = tn.z;
    // 露土/碎石
    float dw = smoothstep(.35,.65,max(tb.g, (1.-tb.r)*.9*step(tb.a,.5)) + (gh-.4)*.5 + (n3.b-.5)*.35);
    col = mix(col, gc*vec3(1.02,.96,.86), dw); N = normalize(mix(N, n+vec3(gd.x,0.,gd.y)*.8, dw));
    // 沙
    float sw = smoothstep(.35,.62,tb.a+(n3.g-.5)*.4); 
    if (sw>.001) { vec4 fs=texture2D(tSoil,wp.xz/.61+.13); float shell = step(.90,fs.a)*nearF*step(.5,n3.b); float rp = sin((wp.x*.55+wp.z*.84+(n2.r-.5)*9.)*7.+ (n3.r-.5)*6.); 
      vec3 sc = mix(vec3(.62,.50,.335), vec3(.76,.645,.46), n2.g) * (.88+.24*n3.a) * (.90+.2*fs.a) + shell*.10;
      float wetl = 1.-smoothstep(.12,.75,wp.y+(n2.b-.5)*.5); sc *= mix(1.,.46,wetl);
      float wrack = smoothstep(.10,.0,abs(wp.y-.95-(n2.r-.5)*.7))*smoothstep(.45,.62,n3.r+n3.a*.2); sc = mix(sc, vec3(.06,.045,.025), wrack*.8);
      col = mix(col,sc,sw); N = normalize(mix(N, n+vec3(.55,0.,.84)*cos(rp*1.57)*.17*rp*smoothstep(40.,8.,camD)*(1.-wetl)+vec3(fs.r*2.-1.,0.,fs.g*2.-1.)*.26, sw)); rough = mix(rough, mix(.93,.38,wetl), sw); }
    // 岩石
    float slope = 1.-n.y; float rw = smoothstep(.20,.36,slope+(n3.r-.5)*.16+(n2.g-.5)*.14); if (wp.y<-.4) rw=max(rw, smoothstep(.55,.7,n2.r)*(1.-sw)); 
    if (rw>.001) { vec3 rc,rn; float rr,rh; rockMat(wp,n,rc,rr,rn,rh); float k = smoothstep(.25,.75,rw+(rh-.45)*.6); col=mix(col,rc,k); N=normalize(mix(N,rn,k)); rough=mix(rough,rr,k); ao*=mix(1.,gAO,k); }
    col *= mix(1., .55, smoothstep(0.,-1.,wp.y)); rough=mix(rough,1.,smoothstep(.05,-.25,wp.y));
    gN = N; gRough = rough; gAO = ao; diffuseColor.rgb = col;` }, 'land-ground');
  // 崖壁 / 岩石
  const rockCol = (inst) => /* glsl */`
    vec3 wp = vAtmosPos; vec3 n = normalize(vWN); vec3 rc,rn; float rr,rh; rockMat(${inst ? 'wp+vSeed*17.' : 'wp'},n,rc,rr,rn,rh); ${inst ? '' : ''}
    float cavAO = gAO; vec4 n1 = texture2D(tNoise,wp.xz/170.), n2 = mac(wp.xz), n3=texture2D(tNoise,wp.xz/5.3);
    ${inst ? 'rc = mix(rc, vec3(dot(rc,vec3(.33)))*vec3(1.,.97,.9), .5)*(.75+.35*fract(vSeed*3.7));' : ''}
    float g = smoothstep(.62,.82,rn.y*.35+n.y*.65+(n3.r-.5)*.35)*smoothstep(${inst ? '2.,5.' : '3.,7.'},wp.y)*${inst ? '.55' : '1.'}; vec4 so=texture2D(tSoil,wp.xz/2.3+.4);
    vec3 gr = grassCol(wp.xz,n1,n2); vec3 turf = mix(gr*(.5+.8*n3.g), vec3(.15,.105,.06)*(.5+so.a), smoothstep(.5,.7,n3.b)*.6);
    rc = mix(rc,turf,g); rn = normalize(mix(rn, n+vec3(so.r*2.-1.,0.,so.g*2.-1.)*.5, g)); rr=mix(rr,.95,g);
    gN = rn; gRough = rr; gAO = cavAO*vAO; diffuseColor.rgb = rc*mix(.72,1.,vAO);`;
  M.cliff = land(std({ side: THREE.DoubleSide }), { vpars: 'attribute float aAO; varying float vAO; varying vec3 vWN;', vnormal: '#include <beginnormal_vertex>\n vWN = normal; vAO = aAO;', fpars: 'varying float vAO; varying vec3 vWN;', color: rockCol(false) }, 'land-cliff');
  M.rock = land(std(), { vpars: 'attribute float aAO; varying float vAO, vSeed; varying vec3 vWN;', vnormal: `#include <beginnormal_vertex>\n vAO = aAO; vSeed = fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.311); { mat3 im = mat3(instanceMatrix); vWN = normalize(im*(normal/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])))); }`, fpars: 'varying float vAO, vSeed; varying vec3 vWN;', color: rockCol(true) }, 'land-rock');
  // 公路
  M.road = land(std(), { uniforms: { tAsph: { value: ctx.tex.asph } }, vpars: 'attribute vec4 aR; varying vec4 vR; varying vec3 vWN;', vnormal: '#include <beginnormal_vertex>\n vR=aR; vWN=normal;', fpars: 'varying vec4 vR; varying vec3 vWN; uniform sampler2D tAsph; uniform vec3 uRoadS;', color: /* glsl */`
    vec3 wp=vAtmosPos; float d=vR.x, s=vR.y, ad=abs(d); vec3 rt=vec3(vR.z,0.,vR.w), nn=normalize(vWN), fw=cross(nn,rt); vec2 q=vec2(d,s); float camD=distance(cameraPosition,wp);
    vec4 A=texture2D(tAsph,q/.95), B=texture2D(tAsph,q/3.7+.3), l=texture2D(tNoise,wp.xz/23.), m=texture2D(tNoise,q/vec2(2.9,7.)), f=texture2D(tNoise,q/.8+.2);
    vec3 col = mix(vec3(.105,.103,.104), vec3(.185,.178,.168), A.a) * (.86+.42*l.r) * (.9+.2*B.a); vec4 A2=texture2D(tAsph,q.yx/.53+.4); vec2 dn=(A.rg+A2.rg-1.)*.42*smoothstep(26.,5.,camD); float rough=.86;
    // 轮迹：骨料磨光、略深
    float wt = exp(-pow((ad-.72)/.24,2.))+exp(-pow((ad-1.72)/.22,2.)); wt*=.55+.6*m.g; col*=1.-.17*wt; rough-=.20*wt; dn*=1.-.45*wt;
    // 中央油渍带
    col*=1.-.10*exp(-pow((ad-1.2)/.2,2.))*m.r;
    // 补丁
    { float c=floor(s/13.), r1=h21(vec2(c,3.)), r2=h21(vec2(c,7.)), r3=h21(vec2(c,11.)); if (r1>.42){ vec2 ctr=vec2(mix(-1.3,1.3,r2),(c+.25+.5*r3)*13.), hs=vec2(mix(.45,1.05,r3),mix(.6,2.6,r1*r1)); vec2 e=abs(q-ctr+(f.rg-.5)*.06)-hs; float sd=max(e.x,e.y);
      float in_=smoothstep(.012,-.012,sd), rim=smoothstep(.05,.015,abs(sd)); col=mix(col, mix(vec3(.062,.062,.066),vec3(.105),A.a)*(.85+.4*r2), in_*.85); col=mix(col,vec3(.022),rim*.75); rough=mix(rough,.5,rim*.7); dn*=1.-.4*rim; } }
    // 裂缝：龟裂 + 横向温度缝（部分灌过沥青）
    { vec2 w=(m.rg-.5)*.5; float am=smoothstep(.68,.82,l.g+m.b*.18-.06), al=0.; if(am>0.&&camD<26.){ vec2 cq=(q+(f.rg-.5)*.10)*6.5, ci=floor(cq), cf=fract(cq); float a1=9.,a2=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y), rr=o+h22(ci+o)*.9-cf; float dd=dot(rr,rr); if(dd<a1){a2=a1;a1=dd;}else if(dd<a2)a2=dd; } al=.8*smoothstep(.040+fwidth(d)*4.,.006,sqrt(a2)-sqrt(a1))*am*smoothstep(26.,12.,camD)*step(.3,m.g); } col*=1.-.75*al; rough=mix(rough,.95,al);
      float c=floor(s/8.5), y=(c+.5)*8.5+(h21(vec2(c,21.))-.5)*5.+(texture2D(tNoise,vec2(d*.09,c*.37)).r-.5)*1.3+(texture2D(tNoise,vec2(d*.9,c*.71)).b-.5)*.05; float cd=abs(s-y), on=step(.45,h21(vec2(c,33.)));
      float line=smoothstep(.014+fwidth(s),.003,cd)*on, tar=smoothstep(.034,.022,cd+(f.r-.5)*.03)*on*step(.55,h21(vec2(c,35.))); col=mix(col,vec3(.018),max(line*.8,tar*.9)); rough=mix(rough,.38,tar); dn*=1.-.8*tar;
      float jl=smoothstep(.012+fwidth(d),.002,abs(d-.03-(texture2D(tNoise,vec2(s*.11,.5)).g-.5)*.10))*smoothstep(.4,.6,l.b); col=mix(col,vec3(.025),jl*.7); }
    // 标线：磨损漆面
    { float wear=smoothstep(.30,.62,f.b*.55+m.b*.5+(A.b-.4)*.55); float ds=fract(s/7.5); float dash=smoothstep(0.,.004,ds)*smoothstep(.404,.4,ds);
      float yl=smoothstep(.058,.05,abs(d-(m.a-.5)*.012))*dash*(1.-wear*.88); float wl=smoothstep(.056,.048,abs(ad-2.13-(m.a-.5)*.02))*(1.-wear*.85);
      col=mix(col,vec3(.60,.36,.055)*(.75+.35*A.a),yl*.88); col=mix(col,vec3(.62,.60,.55)*(.75+.35*A.a),wl*.85); float pt=max(yl,wl); rough=mix(rough,.62,pt); dn*=1.-.45*pt; }
    // 边缘碎裂、沙土
    vec3 gc; vec2 gd; float gh; gravelMat(wp.xz,gc,gd,gh); gc*=vec3(1.02,.96,.86);
    float edge=2.40-.34*smoothstep(.45,.85,m.r*.6+f.g*.5)-.05*f.b; float ek=smoothstep(edge-.012,edge+.012,ad); 
    float lip=smoothstep(.07,.0,edge-ad)*(1.-ek); col*=1.-.45*lip;
    float sandy=smoothstep(uRoadS.x+75.,uRoadS.x+18.,s)*.38; float dust=smoothstep(.60,.96,(m.r*.45+l.b*.35+f.r*.22)+smoothstep(1.35,2.45,ad)*.33+sandy-(A.b-.4)*.35-wt*.12);
    vec3 sc=mix(gc,vec3(.52,.42,.29)*(.8+.35*f.a),sandy>.05?.75:.25); col=mix(col,sc,dust*.82*(1.-ek)); rough=mix(rough,.95,dust); dn=mix(dn,gd*.35,dust*.8);
    col=mix(col,gc,ek); dn=mix(dn,gd,ek); rough=mix(rough,.95,ek);
    gN=normalize(nn+rt*dn.x+fw*dn.y); gRough=rough; gAO=texture2D(tN,mapUV(wp.xz)).z*mix(1.,.6+.5*A.b,.6); diffuseColor.rgb=col;` }, 'land-road');
  M.road.userData.needRoadS = true;
  // 道具统一材质：vT.x = 类型
  // 0 旧木 1 漆木 2 白灰泥 3 毛石墙 4 陶瓦 5 锈铁 6 混凝土 7 玻璃窗 8 纯色织物 9 红白警示板 10 白漆石 11 黑洞
  const propFS = /* glsl */`
    vec3 wp=vAtmosPos; float ty=floor(vT.x+.5), sd=vT.y; vec3 lp=vLp; vec3 ln=normalize(cross(dFdx(lp),dFdy(lp))+1e-9); vec3 an=abs(ln); vec3 col=vColor.rgb; float rough=.85, H=0., bs=1.; metalP=0.; float camD=distance(cameraPosition,wp);
    vec2 u2 = an.y>an.x&&an.y>an.z ? lp.xz : an.x>an.z ? lp.zy : lp.xy; vec4 g=texture2D(tNoise,wp.xz*.13+wp.y*.17), f=texture2D(tNoise,u2*.9+sd*7.3), ff=texture2D(tNoise,u2*4.3+sd*3.1);
    if (ty<.5||ty==1.||ty==9.) { float v=(an.y>an.z?lp.z:lp.y)+sd*9.1; vec4 gr=texture2D(tNoise,vec2(lp.x*.28+sd*5.,v*3.1)), g2=texture2D(tNoise,vec2(lp.x*.9+sd,v*11.)); 
      vec4 g3=texture2D(tNoise,vec2(lp.x*1.7+sd*3.,v*27.)); float k=gr.r*.42+g2.b*.33+g3.r*.25; vec3 wood=vColor.rgb*mix(.55,1.35,k)*(.72+.56*sd); float crack=smoothstep(.27,.20,gr.g*.35+g2.r*.65); wood*=1.-.6*crack; { float kv=v*5.+sd*3.; vec2 kc=vec2(lp.x*1.3+sd*11.,kv*.33); vec2 ki=floor(kc), kf=fract(kc)-.5-(h22(ki)-.5)*.6; float kd=length(kf*vec2(.77,3.03/5.)*vec2(1.,1.)); float kn=step(.80,h21(ki+7.))*smoothstep(.085,.03,kd); wood*=1.-.6*kn*(.7+.3*sin(kd*220.)); } if(an.x>.8) wood*=.6+.3*sin(length(lp.yz-vec2(.01,.02)*sd)*180.); H=k*.0035-crack*.0035; rough=.86;
      if (ty>.5) { float pl=smoothstep(.50,.60,f.r*.5+gr.r*.35+ff.g*.22+(ty==9.?-.04:.0)); vec3 paint=vColor.rgb; if(ty==9.){ paint = fract((lp.x+lp.y*1.)*2.1)>.5?vec3(.55,.045,.025):vec3(.66,.63,.57); }
        paint*=.82+.3*f.g; wood=vec3(.26,.215,.165)*mix(.5,1.2,k); col=mix(paint,wood,pl); rough=mix(.5,.9,pl); H+=(1.-pl)*.0025; } else col=mix(wood,wood*vec3(.8,.9,.7),smoothstep(.6,.8,f.b)*.5); }
    else if (ty==2.) { float st=smoothstep(.5,.8,texture2D(tNoise,vec2(u2.x*.5+sd,u2.y*.045)).r); col=vColor.rgb*(.84+.24*f.r)*(1.-.22*st); float chip=smoothstep(.70,.73,f.g*.72+ff.r*.18+g.b*.14); col=mix(col,vec3(.38,.31,.22)*(.6+.7*ff.b),chip); col=mix(col,col*vec3(.6,.55,.45),smoothstep(.9,.0,lp.y+(f.b-.5))*.55); H=f.r*.012+ff.g*.003-chip*.012; rough=.93; }
    else if (ty==3.||ty==10.) { vec2 p=u2*(ty==3.?vec2(2.6,3.9):vec2(2.4,3.2))+sd*13.+(f.rg-.5)*.35; vec2 i=floor(p),fr=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y),r=o+.5+(h22(i+o)-.5)*.72-fr; float dd=max(abs(r.x),abs(r.y))*.6+length(r)*.4; if(dd<a){b=a;a=dd;id=h21(i+o);}else if(dd<b)b=dd; }
      float mo=smoothstep(.03,.14,b-a); vec4 rk=texture2D(tRock,u2*.55+id*3.); 
      if (ty==3.) { vec3 stn=mix(vec3(.40,.34,.25),vec3(.58,.51,.39),id)*vColor.rgb*1.6; stn=mix(stn,stn*vec3(1.05,.75,.5),step(.8,fract(id*7.))); col=mix(vec3(.34,.29,.22)*vColor.rgb*1.4,stn*(.55+.75*rk.a),mo); H=mo*.022+rk.b*.02; }
      else { float pl=smoothstep(.58,.70,f.g*.5+ff.r*.28+rk.b*.26+.10*smoothstep(.2,.0,lp.y)); col=mix(vColor.rgb*(.86+.2*f.r),vec3(.40,.35,.27)*(.5+.8*rk.a),pl); H=mo*.010*(1.-.5*pl)+rk.b*.012-(pl)*.004; col*=mix(.72,1.,mo); }
      col*=mix(.6,1.,smoothstep(-.05,.35,lp.y+(f.b-.5)*.3)); rough=.92; }
    else if (ty==4.) { float t=h21(floor(vec2(lp.x/.24+.5,lp.z/.36))+sd*31.); col=mix(vec3(.40,.145,.065),vec3(.60,.30,.15),t)*(.7+.5*f.r); col=mix(col,vec3(.66,.50,.34),step(.86,t)*.5); col=mix(col,vec3(.30,.27,.16),smoothstep(.55,.72,f.b*.6+g.r*.4)*.6); rough=.85; H=ff.r*.004; }
    else if (ty==5.) { vec3 r1=mix(vec3(.115,.043,.018),vec3(.31,.125,.045),f.r); r1=mix(r1,vec3(.045,.025,.02),smoothstep(.55,.7,f.g)); col=mix(r1*(.6+.7*ff.b),vColor.rgb,smoothstep(.60,.72,f.b*.7+ff.r*.3)*.7); rough=.82; metalP=.25; H=f.r*.006+ff.r*.004; }
    else if (ty==6.) { vec4 rk=texture2D(tSoil,u2*1.1+sd); float bd=smoothstep(.02,.0,abs(fract(lp.y/.6)-.5)*.6-.285)*.0; float seam=smoothstep(.012,.0,abs(fract(lp.y/.62+.5)-.5)*.62); col=vColor.rgb*(.6+.4*rk.a+.25*f.r)*(1.-.35*seam); float st=smoothstep(.45,.7,texture2D(tNoise,vec2(u2.x*.8+sd,u2.y*.05)).g); col=mix(col,vec3(.24,.115,.05),st*.45); H=rk.b*.02-seam*.01; rough=.9; }
    else if (ty==7.) { vec2 w=fract(lp.xy*vec2(1.,1.)); col=vec3(.018,.022,.027); rough=.12; float on=step(.35,sd); totalEmissiveRadiance+=vec3(3.4,1.75,.62)*uNight*on*(.55+.45*smoothstep(-.6,.5,lp.y))*(.8+.4*f.r); }
    else if (ty==8.) { col*=.75+.4*f.r; float wv=sin(u2.x*420.)*sin(u2.y*420.); col*=1.+.12*wv*smoothstep(4.,1.,camD); rough=.95; }
    else { col=vec3(.006); rough=1.; }
    // 海水线以下的藻与藤壶
    float tide=1.-smoothstep(.45,1.35,wp.y+(g.r-.5)*.7); if(ty!=7.){ col=mix(col,mix(vec3(.035,.04,.022),vec3(.30,.29,.25),step(.72,ff.b)*.7),tide*.85); rough=mix(rough,.5,tide); }
    { vec3 sx=dFdx(wp), sy=dFdy(wp), nn=normalize(vWN)*(gl_FrontFacing?1.:-1.); vec3 r1=cross(sy,nn), r2=cross(nn,sx); float det=dot(sx,r1); float hx=dFdx(H), hy=dFdy(H), mx=.55*length(sx), my=.55*length(sy); hx=clamp(hx,-mx,mx); hy=clamp(hy,-my,my); float fade=ty==10.?.7*smoothstep(12.,2.5,camD):smoothstep(45.,6.,camD);
      vec3 gd=sign(det)*(hx*r1+hy*r2); gN=normalize(max(abs(det),1e-9)*nn-gd*fade*1.6); }
    gRough=rough; gAO=vColor.r>=0.?vP:1.; diffuseColor.rgb=col;`;
  const propV = inst => ({ vpars: 'attribute vec3 aLp; attribute vec3 aT; varying vec3 vLp, vWN; varying vec2 vT; varying float vP;', vnormal: '#include <beginnormal_vertex>\n vLp=aLp; vT=aT.xy; vP=aT.z; ' + (inst ? 'vT.y=fract(vT.y+instanceMatrix[3].x*.7183+instanceMatrix[3].z*.3719); vWN=normalize(mat3(instanceMatrix)*normal);' : 'vWN=normal;'),
    fpars: 'varying vec3 vLp, vWN; varying vec2 vT; varying float vP; float metalP;', color: propFS, post: s => { s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalP;'); } });
  M.prop = land(std({ vertexColors: true, side: THREE.DoubleSide }), propV(false), 'land-prop');
  M.propI = land(std({ vertexColors: true }), propV(true), 'land-propI');
  // 叶簇
  const leafV = /* glsl */`
    attribute vec4 aLeaf; varying vec3 vWN; varying float vAO, vVar; uniform float uDepthPass;`;
  const leafBegin = /* glsl */`vec3 transformed = position; { vec3 ip=instanceMatrix[3].xyz; float ph=ip.x*.13+ip.z*.17; float w=length(uWind); float sw=aLeaf.x;
      float gust=sin(uTime*.9+ph)*.6+sin(uTime*2.1+ph*2.3+position.y*.4)*.3; transformed.xz += normalize(uWind)*gust*sw*sw*.02*w; 
      transformed += aLeaf.y*vec3(sin(uTime*3.7+position.x*3.+ph),sin(uTime*4.3+position.z*3.)*.7,cos(uTime*3.3+position.y*3.))*.012*w; }`;
  M.leaf = land(std({ map: ctx.tex.leaf, alphaTest: .42, side: THREE.DoubleSide, alphaToCoverage: true, vertexColors: true }), { foliage: true, keepNormal: true, normalPost: 'normal = normalize((viewMatrix*vec4(vWN,0.)).xyz);',
    vpars: leafV, vnormal: '#include <beginnormal_vertex>\n vWN = normalize(mat3(instanceMatrix)*normal); vAO=aLeaf.z; vVar=fract(instanceMatrix[3].x*.37+instanceMatrix[3].z*.73);', vbegin: leafBegin,
    fpars: 'varying vec3 vWN; varying float vAO, vVar;', color: /* glsl */`
      vec3 lum = diffuseColor.rgb; vec3 lc = vColor.rgb*mix(.30,1.5,lum.r); lc = mix(lc, lc*vec3(1.35,1.08,.6), (vVar-.3)*.45+lum.g*.25); diffuseColor.rgb = lc*mix(.38,1.,vAO); diffuseColorT = lc*vec3(1.25,1.2,.45); gTrans=.42*vAO; gRough=.72; gAO=vAO;`,
    post: s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `{ vec4 tx=texture2D(map,vMapUv); vec2 dd=fwidth(vMapUv)*1024.; tx.a*=1.+.30*max(0.,log2(max(dd.x,dd.y))); diffuseColor=vec4(tx.rgb,tx.a); }`); } }, 'land-leaf');
  M.leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: ctx.tex.leaf, alphaTest: .4, side: THREE.DoubleSide });
  M.leafDepth.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.uniforms.uWind = U.uWind; s.uniforms.uRiderPos = U.uRiderPos;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uWind; uniform vec3 uRiderPos; attribute vec4 aLeaf;').replace('#include <begin_vertex>', leafBegin + '\n if(distance(instanceMatrix[3].xz,uRiderPos.xz)>62.) transformed*=0.;'); };
  M.bark = land(std({ vertexColors: true }), { vpars: 'attribute vec4 aLeaf; varying vec3 vWN; varying vec2 vUvB; varying float vAO;', vnormal: '#include <beginnormal_vertex>\n vWN=normalize(mat3(instanceMatrix)*normal); vUvB=uv; vAO=aLeaf.z;', vbegin: leafBegin,
    fpars: 'varying vec3 vWN; varying vec2 vUvB; varying float vAO;', color: /* glsl */`
      vec3 d; vec4 r=tri(tRock,vAtmosPos*vec3(1.5,.45,1.5),normalize(vWN),d); float pl=smoothstep(.25,.6,r.b); diffuseColor.rgb=vColor.rgb*mix(.3,1.25,pl)*(.6+.7*r.a); gN=normalize(normalize(vWN)+d*1.3); gRough=.92; gAO=vAO*mix(.5,1.,pl);` }, 'land-bark');
  for (const k in M) if (M[k].isMaterial) M[k].name = k; return M;
}
// ───────────────────────── 几何小工具 ─────────────────────────
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), M4 = () => new THREE.Matrix4();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = M4(), _n3 = new THREE.Matrix3(), _v = V3(0, 0, 0), _w = V3(0, 0, 0);
const trs = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => M4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V3(sx, sy, sz));
class Geo { // 可增长的合并几何：位置/法线/颜色/局部坐标/类型
  constructor() { this.p = []; this.n = []; this.c = []; this.l = []; this.t = []; this.i = []; this.r = rng(4242); }
  get count() { return this.p.length / 3; }
  add(g, m, col, type, seed = this.r(), ao = 1, scaleLp = null) {
    const P = g.attributes.position, N = g.attributes.normal, b = this.count; _n3.getNormalMatrix(m); const L = g.attributes.lp;
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); if (L) this.l.push(L.getX(i), L.getY(i), L.getZ(i)); else this.l.push(_v.x, _v.y, _v.z); const y = _v.y; _v.applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z); _w.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); this.n.push(_w.x, _w.y, _w.z); this.c.push(col[0], col[1], col[2]); this.t.push(type, seed, typeof ao === 'function' ? ao(_v, y) : ao); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(b + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(b + i);
  }
  box(m, w, h, d, col, type, seed, ao) { this.add(boxGeo(w, h, d), m, col, type, seed, ao); }
  // 两点之间的杆件
  beam(a, b, w, h, col, type, seed, ao) { const d = b.clone().sub(a), L = d.length(), x = d.clone().normalize(), up = Math.abs(x.y) > .95 ? V3(1, 0, 0) : V3(0, 1, 0), z = x.clone().cross(up).normalize(), y = z.clone().cross(x); const m = M4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(.5)); this.add(boxGeo(L, h, w), m, col, type, seed, ao); }
  rod(a, b, r, col, type, seed, seg = 8, r2 = r) { const d = b.clone().sub(a), L = d.length(); const g = new THREE.CylinderGeometry(r2, r, L, seg, 1); _q.setFromUnitVectors(V3(0, 1, 0), d.normalize()); // 局部 x 轴取作木纹方向
    const P = g.attributes.position, lp = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { lp[i * 3] = P.getY(i); lp[i * 3 + 1] = P.getX(i); lp[i * 3 + 2] = P.getZ(i); } g.setAttribute('lp', new THREE.BufferAttribute(lp, 3)); this.add(g, M4().compose(a.clone().add(b).multiplyScalar(.5), _q.clone(), V3(1, 1, 1)), col, type, seed); }
  build() { const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('aLp', F(this.l, 3)); g.setAttribute('aT', F(this.t, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
const _boxes = new Map();
function boxGeo(w, h, d, bev = Math.min(w, h, d) * .13) { // 倒角盒：高光能勾出边
  const key = w.toFixed(3) + ',' + h.toFixed(3) + ',' + d.toFixed(3) + ',' + bev.toFixed(3); let g = _boxes.get(key); if (g) return g; bev = Math.min(bev, .03);
  const p = [], n = [], idx = [], S = [w / 2, h / 2, d / 2], quad = (a, b, c, e, nn) => { const o = p.length / 3; const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]]; const f = cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2] > 0; for (const v of [a, b, c, e]) { p.push(...v); n.push(...nn); } f ? idx.push(o, o + 1, o + 2, o, o + 2, o + 3) : idx.push(o, o + 2, o + 1, o, o + 3, o + 2); };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of [-1, 1]) { const v = (x, y) => { const q = [0, 0, 0]; q[a] = s * S[a]; q[b] = x * (S[b] - bev); q[c] = y * (S[c] - bev); return q; }, nn = [0, 0, 0]; nn[a] = s; quad(v(-1, -1), v(1, -1), v(1, 1), v(-1, 1), nn); }
    for (const s of [-1, 1]) for (const t of [-1, 1]) { const v = (which, z) => { const q = [0, 0, 0]; q[c] = z * (S[c] - bev); if (which) { q[a] = s * S[a]; q[b] = t * (S[b] - bev); } else { q[a] = s * (S[a] - bev); q[b] = t * S[b]; } return q; }, nn = [0, 0, 0]; nn[a] = s * .7071; nn[b] = t * .7071; quad(v(0, -1), v(1, -1), v(1, 1), v(0, 1), nn); } }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); _boxes.set(key, g); return g;
}

// ───────────────────────── 公路条带 ─────────────────────────
function buildRoad(track, s0, s1, mat, group) {
  const ds = [-3.55, -3.0, -2.62, -2.4, -1.9, -1.0, 0, 1.0, 1.9, 2.4, 2.62, 3.0, 3.55], yo = ds.map(d => { const a = Math.abs(d); return a <= 2.41 ? -.026 * (a / 2.4) ** 2 : a < 2.7 ? -.055 : a < 3.1 ? -.10 : -.42; });
  const step = .5, n = Math.ceil((s1 - s0) / step), W = ds.length, chunk = 180, o = track.sample(0), meshes = []; let verts = 0;
  for (let c = 0; c < n; c += chunk) { const m = Math.min(chunk, n - c), p = [], nr = [], a = [], idx = [];
    for (let i = 0; i <= m; i++) { const s = Math.min(s1, s0 + (c + i) * step); track.sample(s, o); const up = _v.copy(o.right).cross(o.tan).normalize().clone();
      for (let k = 0; k < W; k++) { const j = Math.abs(ds[k]) > 2.5 ? (n2(s * .9, ds[k] * 3) - .5) * .05 : 0; p.push(o.pos.x + o.right.x * ds[k], o.pos.y + yo[k] + j, o.pos.z + o.right.z * ds[k]); const tl = .022 * ds[k] / 2.4 + (Math.abs(ds[k]) > 2.9 ? Math.sign(ds[k]) * .35 : 0); const q = up.clone().addScaledVector(o.right, tl).normalize(); nr.push(q.x, q.y, q.z); a.push(ds[k], s, o.right.x, o.right.z); }
      if (i < m) for (let k = 0; k < W - 1; k++) { const b = i * W + k; idx.push(b, b + 1, b + W, b + 1, b + W + 1, b + W); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(a, 4)); g.setIndex(idx);
    const me = new THREE.Mesh(g, mat); me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me); meshes.push(me); verts += p.length / 3; }
  return verts;
}

// ───────────────────────── 崖壁：层理台阶 + 竖向裂隙 + 扶壁 + 海蚀龛 ─────────────────────────
function cliffDisp(u, x, y, z, k) {
  const yy = y + (n2(x / 38, z / 38) - .5) * 5 + (x * .02 - z * .015) + (n2(u / 5, y / 3) - .5) * .5;
  const M1 = smooth(.32, .68, fbm2(u / 17 + 40, y / 11 + 7, 2)), M2 = smooth(.35, .65, n2(u / 9 + 11, y / 7 + 3)); let d = (fbm2(u / 27 + 3, y / 70, 3) - .5) * 8.6 + (fbm2(u / 8.3, y / 13, 4) - .5) * 3.6;
  const L = yy / 2.15 + n2(yy * .23, 3.3) * 2.6, li = Math.floor(L), lf = L - li, a = h1(li + 40), b = h1(li + 41), amp = .5 + 1.0 * n2(u / 11, li * 3.7);
  d += (lerp(a, b, smooth(.80, 1, lf)) - .5) * 1.7 * amp * (.25 + M1) - .28 * smooth(.12, 0, lf) * M1;
  const L2 = yy / .62, l2 = Math.floor(L2), f2 = L2 - l2; d += (h1(l2 + 90) - .5) * .46 * M2 * (.4 + n2(u / 3.1, l2 * 1.3)) - .10 * M2 * smooth(.2, 0, f2);
  // 裂隙与岩块
  const w = u + (n2(u / 6, y / 4.5) - .5) * 3.2, c1 = w / 4.6, i1 = Math.floor(c1), f1 = c1 - i1, j1 = .15 + .7 * h1(i1 + 7), e1 = Math.abs(f1 - j1) * 4.6; d += (f1 > j1 ? h1(i1 + 8) - .5 : h1(i1 + 7) - .5) * 1.2 - 1.25 * Math.exp(-((e1 / .30) ** 2)) * smooth(.35, .7, n2(i1 * 5.1, y / 7));
  const c2 = (w + li * 1.7) / 1.45, i2 = Math.floor(c2), g2 = c2 - i2; d += (1.1 - M2) * ((h2(i2 + 5, li + 60) - .5) * .7 - .22 * smooth(.09, 0, Math.min(g2, 1 - g2)));
  d += (fbm3(x / 1.3, y / 1.1, z / 1.3, 3) - .5) * .6;
  return d * k - 1.9 * Math.exp(-(((y - .55) / 1.05) ** 2)) * (.4 + .9 * n2(u / 9, 1.7)); }
function buildCliffs(F, mat, group, q) {
  const { NC, cx, cz, ck, nx, nz } = F.coast, du = q > 1 ? .45 : q ? .7 : 1.1, dv = q > 1 ? .34 : q ? .5 : .8, NU = Math.floor(NC / du), info = []; let verts = 0, tris = 0;
  const wrapU = i => ((i % NU) + NU) % NU;
  for (let i = 0; i < NU; i++) { const u = i * NC / NU, a = Math.floor(u) % NC, b = (a + 1) % NC, f = u - Math.floor(u), x = lerp(cx[a], cx[b], f), z = lerp(cz[a], cz[b], f); let ox = lerp(nx[a], nx[b], f), oz = lerp(nz[a], nz[b], f); const l = Math.hypot(ox, oz); ox /= l; oz /= l;
    const top = F.at(x - ox * 3.7, z - oz * 3.7), bed = F.at(x + ox * 2.5, z + oz * 2.5); info.push({ u, x, z, ox, oz, top, bed, e: smooth(.30, .62, F.K[Math.round((z - Z0) / CELL) * NG + Math.round((x - X0) / CELL)]) * smooth(2, 5, top), c: 0 }); }
  // 凹角处收敛位移，避免自交
  for (let i = 0; i < NU; i++) { const A = info[wrapU(i - 8)], B = info[wrapU(i + 8)]; const cr = A.ox * B.oz - A.oz * B.ox; info[i].c = clamp(-cr, 0, 1); }
  const seg = Math.round(46 / du), nSeg = Math.ceil(NU / seg);
  for (let sg = 0; sg < nSeg; sg++) { const i0 = sg * seg, i1 = Math.min(NU, i0 + seg); let any = false, hm = 0; for (let i = i0; i <= i1; i++) { const I = info[wrapU(i)]; if (I.e > .02) any = true; hm = Math.max(hm, I.top - I.bed); } if (!any) continue;
    const NV = Math.max(8, Math.round(hm / dv)), W = NV + 7, m = i1 - i0, pad = 1, P = new Float32Array((m + 1 + 2 * pad) * W * 3), D = new Float32Array((m + 1 + 2 * pad) * W);
    for (let i = -pad; i <= m + pad; i++) { const I = info[wrapU(i0 + i)], y0 = Math.max(I.bed - .6, -7.5); for (let v = 0; v < W; v++) { const o = ((i + pad) * W + v) * 3; let y, c, d = 0;
      const lipN = 2.6 + 1.1 * n2(I.u / 6, 8.8); if (v <= NV) { const t = v / NV; y = lerp(y0, I.top - .05, t); d = cliffDisp(I.u, I.x, y, I.z, (1 - .75 * I.c) * lerp(1, .45, smooth(.86, 1, t))); c = lerp(-2.9, .7, Math.pow(t, .8)) - d; c = Math.min(c, 3 * t - .35 + .2 * t); }
        else { const t = (v - NV) / 6, tp = cliffDisp(I.u, I.x, I.top, I.z, (1 - .75 * I.c) * .45), cc = Math.min(1.0 - tp, 2.85); c = lerp(cc, 4.9, t); y = I.top - .05 + .16 * Math.sin(Math.PI * Math.min(1, t * 1.4)) * n2(I.u / 2, 3) + (n2(I.u * 1.1, t * 5) - .5) * .12; if (t > .3) y = Math.min(y, F.at(I.x - I.ox * c, I.z - I.oz * c) + lerp(.10, -.5, smooth(.3, 1, t)) + (t < .75 ? .06 : 0)); }
      c = lerp(5 + 2 * (v / W), c, I.e); if (I.e < .999) y -= (1 - I.e) * 1.2; P[o] = I.x - I.ox * c; P[o + 1] = y; P[o + 2] = I.z - I.oz * c; D[(i + pad) * W + v] = d; } }
    const cnt = (m + 1) * W, p = new Float32Array(cnt * 3), n = new Float32Array(cnt * 3), ao = new Float32Array(cnt), idx = [];
    for (let i = 0; i <= m; i++) for (let v = 0; v < W; v++) { const g = (i + pad) * W + v, o = i * W + v, vu = Math.min(W - 1, v + 1), vd = Math.max(0, v - 1), a = (g + W) * 3, b = (g - W) * 3, c = ((i + pad) * W + vu) * 3, d = ((i + pad) * W + vd) * 3;
      const ax = P[a] - P[b], ay = P[a + 1] - P[b + 1], az = P[a + 2] - P[b + 2], bx = P[c] - P[d], by = P[c + 1] - P[d + 1], bz = P[c + 2] - P[d + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = -Math.hypot(x, y, z) || 1; n[o * 3] = x / l; n[o * 3 + 1] = y / l; n[o * 3 + 2] = z / l;
      p.set(P.subarray(g * 3, g * 3 + 3), o * 3);
      const lap = (D[Math.min(g + 3, (i + pad) * W + NV)] + D[Math.max(g - 3, (i + pad) * W)]) / 2 - D[g], lu = (D[g + W] + D[g - W]) / 2 - D[g]; ao[o] = v > NV ? 1 : clamp(1 - lap * .55 - lu * .7, .28, 1);
      if (i < m && v < W - 1) { const b0 = o; idx.push(b0, b0 + W, b0 + 1, b0 + 1, b0 + W, b0 + W + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); g.setIndex(idx);
    const me = new THREE.Mesh(g, mat); me.receiveShadow = me.castShadow = true; me.matrixAutoUpdate = false; group.add(me); verts += cnt; tris += idx.length / 3; }
  return { verts, tris };
}

// ───────────────────────── 岩石 ─────────────────────────
function rockGeo(seed, detail, strat = 0) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVerts(g); const P = g.attributes.position, r = rng(seed), pl = [];
  for (let i = 0; i < 13; i++) pl.push([V3(r() - .5, (r() - .5) * .8, r() - .5).normalize(), .52 + r() * .36]);
  const ao = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); let k = 1; for (const [n, d] of pl) { const t = _v.dot(n); if (t > d) k = Math.min(k, d / t); }
    const f = (fbm3(_v.x * 2.1 + seed, _v.y * 2.6, _v.z * 2.1, 4) - .5), l = Math.floor(_v.y * 5.5 + f), s = strat * (h1(l + seed) - .5) * .22; k *= 1 + f * .34 + s; ao[i] = clamp(.95 + f * 1.1 + Math.min(0, _v.y) * .35, .35, 1); P.setXYZ(i, _v.x * k, _v.y * k, _v.z * k); }
  g.computeVertexNormals(); g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); return g;
}
function mergeVerts(g) { const P = g.attributes.position, m = new Map(), p = [], idx = []; for (let i = 0; i < P.count; i++) { const k = Math.round(P.getX(i) * 1e4) + '_' + Math.round(P.getY(i) * 1e4) + '_' + Math.round(P.getZ(i) * 1e4); let q = m.get(k); if (q === undefined) { q = p.length / 3; m.set(k, q); p.push(P.getX(i), P.getY(i), P.getZ(i)); } idx.push(q); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setIndex(idx); return o; }
function instanced(geo, mat, list, group, o = {}) { if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.name = mat.name; m.castShadow = o.cast !== false; m.receiveShadow = true; m.matrixAutoUpdate = false; if (o.depth) m.customDepthMaterial = o.depth; m.computeBoundingSphere(); group.add(m); return m; }

// ───────────────────────── 叶簇图集（canvas → 亮度/色相/覆盖率） ─────────────────────────
function leafAtlas(quality) {
  const S = quality ? 1024 : 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), r = rng(77), h = S / 2, k = S / 1024; x.lineCap = 'round';
  const cell = (i, f) => { x.save(); x.beginPath(); x.rect((i & 1) * h, (i >> 1) * h, h, h); x.clip(); x.translate((i & 1) * h + h / 2, (i >> 1) * h + h / 2); x.scale(k, k); f(); x.restore(); };
  const col = (l, g) => `rgb(${l * 255 | 0},${g * 255 | 0},0)`;
  // 0 松针簇：从小枝放射的针束
  cell(0, () => { for (let b = 0; b < 26; b++) { const a0 = r() * 6.283, d0 = Math.sqrt(r()) * 158, bx = Math.cos(a0) * d0, by = Math.sin(a0) * d0, dir = Math.atan2(by, bx) - .5 + r(); for (let i = 0; i < 34; i++) { const a = dir + (r() - .5) * 3.3, L = 42 + r() * 40; x.strokeStyle = col(.22 + .7 * r() * (.5 + b / 52), r()); x.lineWidth = 2.6 + r() * 2.2; x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + Math.cos(a) * L * .5, by + Math.sin(a) * L * .5 - 3, bx + Math.cos(a) * L, by + Math.sin(a) * L + 6); x.stroke(); } } });
  // 1 小阔叶（乳香木/橄榄）
  const leafs = (n, len, wid, R, twigs) => { for (let t = 0; t < twigs; t++) { const a = t / twigs * 6.283 + r(), L = R * (.6 + .4 * r()), ex = Math.cos(a) * L, ey = Math.sin(a) * L; x.strokeStyle = col(.2, .8); x.lineWidth = 3; x.beginPath(); x.moveTo(0, 0); x.lineTo(ex, ey); x.stroke(); for (let i = 0; i < n; i++) { const u = .12 + .92 * i / n, side = i & 1 ? 1 : -1, la = a + side * (.75 + r() * .5), px = ex * u, py = ey * u, q = len * (.7 + .5 * r()); x.save(); x.translate(px, py); x.rotate(la); const lum = .25 + .7 * r(); x.fillStyle = col(lum, r()); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(q * .5, -wid, q, 0); x.quadraticCurveTo(q * .5, wid, 0, 0); x.fill(); x.strokeStyle = col(lum * 1.25 > 1 ? 1 : lum * 1.25, .5); x.lineWidth = 1.2; x.beginPath(); x.moveTo(2, 0); x.lineTo(q * .9, 0); x.stroke(); x.restore(); } } };
  cell(1, () => { leafs(20, 58, 15, 200, 11); leafs(12, 52, 14, 110, 7); });
  // 2 柏树鳞枝：向上的羽状枝
  cell(2, () => { for (let b = 0; b < 95; b++) { let px = (r() - .5) * 330, py = 60 + r() * 170, a = -1.5708 + px / 700 + (r() - .5) * .5; const n = 9 + r() * 12, dim = .45 + .55 * b / 95; for (let i = 0; i < n; i++) { const w = 9 * (1 - i / n) + 3, lum = (.22 + .6 * r()) * dim * (.6 + .5 * i / n); a += (r() - .5) * .12; px += Math.cos(a) * 11; py += Math.sin(a) * 11; for (const s of [-1, 1]) { x.strokeStyle = col(lum, r()); x.lineWidth = 3.6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a + s * .6) * w * 1.7, py + Math.sin(a + s * .6) * w * 1.7); x.stroke(); } } } });
  // 3 荆豆/染料木：细枝 + 花点（g 通道=1 作花掩码由实例色处理）
  cell(3, () => { for (let b = 0; b < 60; b++) { const a = r() * 6.283, L = 100 + r() * 130; x.strokeStyle = col(.25 + .4 * r(), .2); x.lineWidth = 3.4; x.beginPath(); x.moveTo(Math.cos(a) * 20, Math.sin(a) * 20); x.lineTo(Math.cos(a) * L, Math.sin(a) * L); x.stroke(); for (let i = 0; i < 9; i++) { const u = .35 + .65 * r(); x.fillStyle = col(.65 + .35 * r(), 1); x.beginPath(); x.ellipse(Math.cos(a) * L * u + (r() - .5) * 16, Math.sin(a) * L * u + (r() - .5) * 16, 8, 6, r() * 3, 0, 7); x.fill(); } } });
  const d = x.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { const a = d[i * 4 + 3]; out[i * 4] = a > 20 ? d[i * 4] : 105; out[i * 4 + 1] = a > 20 ? d[i * 4 + 1] : 120; out[i * 4 + 2] = 0; out[i * 4 + 3] = a; }
  const t = new THREE.DataTexture(out, S, S); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
class Leafs { // 叶卡集合：position normal uv color aLeaf(sway, flutter, ao, -)
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.a = []; this.i = []; this.r = rng(seed); }
  card(c, dir, size, cell, nrm, col, ao, sway, flutter = 1) { const r = this.r, b = this.p.length / 3; // dir = 卡片“上”方向；中间一折，避免纸片感
    const up = dir.clone().normalize(), sd = V3(r() - .5, r() - .5, r() - .5).cross(up).normalize(), fn = sd.clone().cross(up), h = size / 2, u0 = (cell & 1) * .5, v0 = (cell >> 1) * .5, fl = r() < .5;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const sx = i - 1, sy = j * 2 - 1, k = sx ? -.22 * size : 0; this.p.push(c.x + sd.x * sx * h + up.x * sy * h + fn.x * k, c.y + sd.y * sx * h + up.y * sy * h + fn.y * k, c.z + sd.z * sx * h + up.z * sy * h + fn.z * k); const q = nrm.clone().addScaledVector(sd, sx * .35).addScaledVector(up, sy * .2).normalize(); this.n.push(q.x, q.y, q.z); const uu = fl ? 1 - i / 2 : i / 2; this.u.push(u0 + (.01 + .98 * uu) * .5, v0 + (.01 + .98 * (1 - j)) * .5); this.c.push(...col); this.a.push(sway, flutter, ao, 0); }
    this.i.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); }
  build() { const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('uv', F(this.u, 2)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('aLeaf', F(this.a, 4)); g.setIndex(this.i); return g; }
}
class Wood { constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.a = []; this.i = []; }
  tube(pts, r0, r1, seg, col, sw0, sw1, flare = 0) { const cv = new THREE.CatmullRomCurve3(pts), n = Math.max(3, pts.length * 3), fr = cv.computeFrenetFrames(n), b = this.p.length / 3; for (let i = 0; i <= n; i++) { const t = i / n, c = cv.getPointAt(t), R = lerp(r0, r1, Math.pow(t, .8)) * (1 + flare * Math.exp(-t * 14)); for (let k = 0; k <= seg; k++) { const a = k / seg * 6.2832, q = fr.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a)), rr = R * (1 + (n2(k % seg * 1.7 + 3, t * 9) - .5) * .28); this.p.push(c.x + q.x * rr, c.y + q.y * rr, c.z + q.z * rr); this.n.push(q.x, q.y, q.z); this.u.push(k / seg, t); this.c.push(...col); this.a.push(lerp(sw0, sw1, t), 0, lerp(.95, .6, t), 0); if (i < n && k < seg) { const o = b + i * (seg + 1) + k; this.i.push(o, o + 1, o + seg + 1, o + 1, o + seg + 2, o + seg + 1); } } } }
}
Wood.prototype.build = Leafs.prototype.build;

function pineGeo(seed, q) { // 伞松：弯干 + 伞骨分枝 + 扁平云团树冠
  const r = rng(seed), W = new Wood(), L = new Leafs(seed + 1), H = 8.6 + r() * 1.6, lean = (r() - .5) * 2.2, lz = (r() - .5) * 1.6, bark = [.34, .20, .125];
  const top = V3(lean, H * .62, lz); W.tube([V3(0, -.6, 0), V3(lean * .1, H * .2, lz * .25), V3(lean * .55, H * .42, lz * .6), top], .27, .16, 10, bark, 0, H * .3, .7);
  const n = q ? 17 : 11, cc = V3(lean * 1.15, H * .80, lz * 1.1), R = 3.9 + r() * .7;
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + r() * .5, d = Math.sqrt((i + .4) / n), c = V3(cc.x + Math.cos(a) * d * R, cc.y + (1 - d * d) * 1.25 + (r() - .5) * .5, cc.z + Math.sin(a) * d * R), rad = lerp(1.35, 1.0, d) * (.85 + .35 * r());
    if (i % 2 === 0 || d > .6) { const mid = top.clone().lerp(c, .55); mid.y -= .35; W.tube([top.clone().add(V3(0, -.3 - r() * .9, 0)), mid, c.clone().add(V3(0, -.25, 0))], .085, .025, 5, bark, H * .3, H * .42); }
    const m = q > 1 ? 34 : q ? 22 : 14; for (let k = 0; k < m; k++) { const y = 1 - 2 * (k + .5) / m, ph = k * 2.39996 + r(), s = Math.sqrt(1 - y * y), o = V3(Math.cos(ph) * s, y, Math.sin(ph) * s), t = .55 + .5 * Math.sqrt(r()), p = c.clone().add(V3(o.x * rad * t, (o.y < 0 ? o.y * .42 : o.y * .72) * rad * t, o.z * rad * t));
      const nr = o.clone().multiplyScalar(.8).add(p.clone().sub(cc).multiply(V3(.14, .35, .14))).add(V3(0, .28, 0)).normalize(), ao = clamp(.55 + o.y * .42 + (t - .8) * .5 + (p.y - cc.y) * .13, .16, 1); L.card(p, o.clone().add(V3(0, .5, 0)), 1.12 * (.8 + .45 * r()), 0, nr, [.062 + r() * .02, .105 + r() * .03, .030], ao, H * .42); } }
  return { wood: W.build(), leaf: L.build(), r: R + .6, h: H, y0: H * .62 };
}
function cypressGeo(seed, q) { const r = rng(seed), W = new Wood(), L = new Leafs(seed + 1), H = 9.5 + r() * 2; W.tube([V3(0, -.5, 0), V3(0, .8, 0), V3(0, 2.6, 0)], .19, .12, 8, [.24, .18, .13], 0, .4, .6);
  const n = q > 1 ? 900 : q ? 420 : 190; for (let i = 0; i < n; i++) { const t = (i + r()) / n, y = .55 + t * (H - .7), prof = Math.pow(Math.sin(Math.PI * Math.min(1, .10 + .90 * Math.pow(t, .78))), .62) * (1 - t * .42), a = i * 2.39996 + r() * .6, lump = .74 + .5 * fbm2((a % 6.283) * 1.1 + seed, y * 1.1, 2), R = .92 * prof * lump * (.62 + .38 * Math.sqrt(r())), p = V3(Math.cos(a) * R, y, Math.sin(a) * R), o = V3(Math.cos(a), .15, Math.sin(a));
    L.card(p, V3(Math.cos(a) * .22, 1, Math.sin(a) * .22), lerp(q > 1 ? .74 : 1.15, .52, t) * (.75 + .5 * r()), 2, o.clone().addScaledVector(V3(r() - .5, r() - .5, r() - .5), .28).normalize(), [.034, .066 + r() * .018, .026], clamp(.35 + .75 * R / (.92 * prof + .05) - .15 + (lump - 1) * .8, .2, 1), y * .55, .5); }
  return { wood: W.build(), leaf: L.build(), r: 1.0, h: H, y0: 0 }; }
function oliveGeo(seed, q) { const r = rng(seed), W = new Wood(), L = new Leafs(seed + 1), bark = [.27, .24, .20]; const H = 4.4 + r() * .8, fork = V3((r() - .5) * .5, 1.25, (r() - .5) * .5); W.tube([V3(0, -.4, 0), V3((r() - .5) * .4, .6, (r() - .5) * .4), fork], .34, .24, 9, bark, 0, .4, .6);
  const n = q ? 10 : 7; for (let i = 0; i < n; i++) { const a = i * 2.39996, d = .35 + .65 * Math.sqrt(i / n), c = V3(Math.cos(a) * 1.75 * d, H * .66 + (1 - d) * 1.5 + (r() - .5) * .7, Math.sin(a) * 1.75 * d); W.tube([fork.clone().add(V3(0, -.15, 0)), fork.clone().lerp(c, .5).add(V3(0, .15, 0)), c], .11, .025, 5, bark, .4, 1.6);
    const m = q > 1 ? 26 : 16; for (let k = 0; k < m; k++) { const y = 1 - 2 * (k + .5) / m, ph = k * 2.4 + r(), s = Math.sqrt(1 - y * y), o = V3(Math.cos(ph) * s, y, Math.sin(ph) * s), p = c.clone().addScaledVector(o, .85 * (.5 + .5 * r())); L.card(p, o.clone().add(V3(0, .2, 0)), .82 * (.8 + .4 * r()), 1, o.clone().multiplyScalar(.7).add(V3(c.x * .3, .3, c.z * .3)).normalize(), [.125 + r() * .03, .15 + r() * .03, .082], clamp(.6 + .4 * o.y, .22, 1), 1.6); } }
  return { wood: W.build(), leaf: L.build(), r: 2.4, h: H, y0: 1.4 }; }
function shrubGeo(seed, q, cell, col, flower) { const r = rng(seed), L = new Leafs(seed), n = q > 1 ? 58 : q ? 38 : 24; for (let i = 0; i < n; i++) { const y = r(), a = i * 2.39996, s = Math.sqrt(Math.max(0, 1 - y * y * .8)), lump = .75 + .5 * n2(a * 1.3 + seed, y * 3), o = V3(Math.cos(a) * s, y, Math.sin(a) * s), p = V3(o.x * .82 * lump, .08 + y * .72 * lump, o.z * .82 * lump); const c = flower && r() < flower.p * (.4 + y) ? flower.c : col; L.card(p, o.clone().add(V3(0, .5, 0)), .62 * (.8 + .5 * r()), cell, o.clone().add(V3(0, .25, 0)).normalize(), [c[0] * (.85 + .3 * r()), c[1] * (.85 + .3 * r()), c[2]], clamp(.30 + .7 * y + (lump - 1) * .6, .18, 1), 1, 1); } return L.build(); }
// ───────────────────────── 草与野花：随相机环绕重定位，全部在顶点着色器里落地 ─────────────────────────
function tuftGeo(blades, segs, seed, spread, wide) { const r = rng(seed), p = [], b = [], idx = []; for (let i = 0; i < blades; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * spread, o = p.length / 3, yaw = r() * 6.283, h = .6 + .55 * r(), lean = .25 + .75 * r(); for (let s = 0; s <= segs; s++) { const t = s / segs, w = wide * (1 - t * t * .92); for (const e of s === segs ? [0] : [-1, 1]) { p.push(e * w, t, lean); b.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); } if (s < segs) { const k = o + s * 2; if (s === segs - 1) idx.push(k, k + 1, k + 2); else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } } return { p, b, idx }; }
function wrapMesh(tuft, count, mat, seed, extra) { const g = new THREE.InstancedBufferGeometry(), r = rng(seed); g.setAttribute('position', new THREE.Float32BufferAttribute(tuft.p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(tuft.b, 4)); if (tuft.k) g.setAttribute('aK', new THREE.Float32BufferAttribute(tuft.k, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(tuft.p.length), 3)); g.setIndex(tuft.idx);
  const a = new Float32Array(count * 4), side = Math.ceil(Math.sqrt(count)); for (let i = 0; i < count; i++) { a[i * 4] = ((i % side) + r()) / side; a[i * 4 + 1] = (((i / side) | 0) + r()) / side; a[i * 4 + 2] = r(); a[i * 4 + 3] = r(); } g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; return m; }
const WRAP_GLSL = /* glsl */`
attribute vec4 aI, aB; uniform sampler2D tH, tN, tB, tNoise; uniform vec4 uMap; uniform vec4 uTile; uniform vec3 uCam; varying vec3 vWN; varying vec3 vCol; varying float vAO, vT;
vec2 mapUV(vec2 xz){ return (xz-uMap.xy)*uMap.z+uMap.w; }
float hAt(vec2 xz){ vec2 g=(xz-uMap.xy)/${CELL.toFixed(4)}; ivec2 i=ivec2(floor(g)); vec2 f=g-vec2(i); return mix(mix(texelFetch(tH,i,0).r,texelFetch(tH,i+ivec2(1,0),0).r,f.x),mix(texelFetch(tH,i+ivec2(0,1),0).r,texelFetch(tH,i+ivec2(1,1),0).r,f.x),f.y); }
`;
const GRASSCOL = LAND_GLSL.slice(LAND_GLSL.indexOf('vec4 mac('), LAND_GLSL.indexOf('// 石灰岩'));
function wrapMaterial(land, uniforms, kind) { // kind: grass | flower
  const flower = kind === 'flower';
  return land(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .7 }), { foliage: true, keepNormal: true, normalPost: 'normal = normalize((viewMatrix*vec4(vWN,0.)).xyz);', uniforms,
    vpars: WRAP_GLSL + GRASSCOL + (flower ? 'attribute vec4 aK; uniform float uKind;' : ''),
    vnormal: /* glsl */`
      vec3 objectNormal=vec3(0.,1.,0.); vec3 gPos=vec3(0.,-999.,0.); vWN=vec3(0.,1.,0.); vCol=vec3(0.); vAO=1.; vT=0.;
      { vec2 o=aI.xy*uTile.x, xz=o+floor((uCam.xy-o)/uTile.x+.5)*uTile.x; float dist=distance(xz,uCam.xy); vec2 uv=mapUV(xz); 
        float fade=smoothstep(uTile.z,uTile.z*.80,dist)*smoothstep(uTile.y*.80,uTile.y,dist+.001);
        vec4 vp=projectionMatrix*viewMatrix*vec4(xz.x,hAt(xz),xz.y,1.); bool vis=fade>.01&&vp.z>-vp.w-2.&&abs(vp.x)<vp.w*1.05+1.6&&vp.y>-vp.w*1.05-1.8;
        if(vis){ vec4 tb=texture2D(tB,uv); float dens=tb.r; vec4 n1=textureLod(tNoise,xz/170.,0.), n2=mac(xz), n3=textureLod(tNoise,xz/5.3,0.);
         ${flower ? `float patch_=uKind<.5?smoothstep(.56,.68,n2.a*.55+n1.b*.45)*step(.25,n3.r):uKind<1.5?smoothstep(.55,.70,n2.r*.6+n1.a*.4)*.8:smoothstep(.50,.66,n2.g*.5+n3.b*.5); float keep=dens*patch_;` : 'float keep=dens*(.55+.75*n3.g);'}
         if(aI.z<keep){ vec4 tn=texture2D(tN,uv); float rd=tn.w; float c=cos(aB.z+aI.w*6.283), s=sin(aB.z+aI.w*6.283);
          ${flower ? /* glsl */`
          float sz=(.75+.5*aI.w)*fade; float ca=cos(aI.w*40.), sa=sin(aI.w*40.); vec3 q=position*sz; q.xz=mat2(ca,sa,-sa,ca)*q.xz; float t=clamp(q.y/.6,0.,1.); vT=t; vec3 nn=normalize(aB.xyz); nn.xz=mat2(ca,sa,-sa,ca)*nn.xz; vWN=normalize(nn+vec3(0.,.4,0.));
          vec3 g=grassCol(xz,n1,n2); vCol=mix(g*1.1+vec3(.01,.02,.012), aK.rgb*(.75+.5*aI.w), aK.a); vAO=mix(.4,1.,clamp(q.y/.35,0.,1.)); vec2 base=xz;` : /* glsl */`
          float edge=smoothstep(2.6,4.6,rd), hgt=mix(.10,.50,smoothstep(.25,.8,n3.r*.5+n2.a*.55))*mix(.42,1.,edge)*(.5+.5*dens)*aB.w*(.75+.5*aI.w)*fade; bool stalk=fract(aI.w*7.13+aB.z)>.93; if(stalk) hgt*=1.55;
          vec2 base=xz+mat2(cos(aI.w*9.),sin(aI.w*9.),-sin(aI.w*9.),cos(aI.w*9.))*aB.xy; float t=position.y; vT=t; float lean=position.z*(.35+.4*n3.a)*hgt; vec2 f2=vec2(s,c), sd=vec2(c,-s);
          float w=position.x*uTile.w*(1.+dist*.055)*(stalk?.55:1.); vec3 q=vec3(sd.x*w+f2.x*lean*t*t, hgt*(t-.18*position.z*t*t), sd.y*w+f2.y*lean*t*t);
          vWN=normalize(vec3(tn.x,1.,tn.y)+vec3(sd.x*position.x*.5+f2.x*(.55-.5*t),.35*t,sd.y*position.x*.5+f2.y*(.55-.5*t))*.85);
          vec3 g=grassCol(xz,n1,n2); g*=mix(vec3(.80,.86,.8),vec3(1.45,1.22,1.0),fract(aI.w*3.7+aB.z*.31)); if(stalk) g=mix(g,vec3(.42,.32,.15),.75); vCol=mix(g*.55,g*1.22+vec3(.02,.012,0.),t); vAO=mix(.28,1.,smoothstep(0.,.55,t));`}
          float k=${flower ? 't*t*.55' : 't*t'}; float ph=dot(xz,normalize(uWind)); float wv=textureLod(tNoise,(xz-uWind*uTime*1.4)/38.,0.).g; vec2 wd=normalize(uWind)*((wv-.35)*.75*min(1.4,length(uWind)*.32)+sin(uTime*5.+ph*1.7+aI.w*6.)*.05)*q.y; q.xz+=wd*k; q.y-=dot(wd,wd)*k*.6;
          vec2 rr=base-uRiderPos.xz; float rl=length(rr), pr=smoothstep(1.35,.25,rl)*smoothstep(1.6,.3,uRiderPos.y-hAt(xz)); q.xz+=rr/max(rl,.05)*pr*q.y*.9; q.y*=1.-pr*.7;
          gPos=vec3(base.x+q.x, hAt(base)-.02+q.y, base.y+q.z); } } }`,
    vbegin: 'vec3 transformed=gPos;', fpars: 'varying vec3 vWN; varying vec3 vCol; varying float vAO, vT;',
    color: `diffuseColor.rgb=vCol*mix(.6,1.,vAO); diffuseColorT=vCol*vec3(1.2,1.25,.5); gTrans=${flower ? '.35' : '.62'}*vAO; gRough=.62; gAO=vAO;` }, 'land-wrap-' + kind); }
function flowerGeo(kind, q) { // aB=法线, aK=花色+混合；position 直接为米
  const r = rng(31 + kind), p = [], b = [], k = [], idx = []; const tri = (A, B, C, n, col, m) => { const o = p.length / 3; for (const v of [A, B, C]) { p.push(v.x, v.y, v.z); b.push(n.x, n.y, n.z, 0); k.push(...col, m); } idx.push(o, o + 1, o + 2); };
  const stem = (a, c, w, m = 0) => { const s = V3(c.z - a.z, 0, a.x - c.x); if (s.length() < .01) s.set(1, 0, 0); s.normalize().multiplyScalar(w); const n = V3(a.x + c.x, .2, a.z + c.z).normalize(); tri(a.clone().sub(s), a.clone().add(s), c, n, [.1, .15, .06], m); };
  if (kind === 0) { const N = q ? 18 : 11; for (let i = 0; i < N; i++) { const a = i * 2.4, d = Math.sqrt(i / N), base = V3(Math.cos(a) * .10 * d, 0, Math.sin(a) * .10 * d), h = (.42 + .2 * r()) * (1 - .22 * d), tip = V3(Math.cos(a) * .40 * d, h, Math.sin(a) * .40 * d); stem(base, tip, .006); // 花穗：三棱锥 + 顶
      const dir = tip.clone().sub(base).normalize(), c = [.17 + r() * .07, .095 + r() * .03, .40 + r() * .12]; for (let w = 0; w < 3; w++) { const L = .052 - w * .006, s0 = tip.clone().addScaledVector(dir, -.05 + w * .040), s1 = s0.clone().addScaledVector(dir, L * .4), s2 = s0.clone().addScaledVector(dir, L), R0 = .0125 - w * .0022; for (let j = 0; j < 3; j++) { const e = k => V3(Math.cos(k * 2.094 + i + w), .15, Math.sin(k * 2.094 + i + w)), A = s1.clone().addScaledVector(e(j), R0), B = s1.clone().addScaledVector(e(j + 1), R0), n = e(j).add(e(j + 1)).normalize(), cc = c.map(x => x * (.75 + .5 * r())); tri(A, B, s2, n, cc, 1); tri(B, A, s0, n, cc.map(x => x * .7), 1); } } }
    for (let i = 0; i < 12; i++) { const a = i * 2.4, d = .14 + .12 * r(); stem(V3(0, 0, 0), V3(Math.cos(a) * d, .16 + .14 * r(), Math.sin(a) * d), .016, .0); } }
  else { const N = kind === 1 ? 5 : 5; for (let i = 0; i < N; i++) { const a = r() * 6.28, d = .28 * Math.sqrt(r()), base = V3(Math.cos(a) * d, 0, Math.sin(a) * d), h = kind === 1 ? .34 + r() * .22 : .2 + .2 * r(), t = V3(base.x + (r() - .5) * .1, h, base.z + (r() - .5) * .1); stem(base, t, kind === 1 ? .0055 : .004); const n = V3((r() - .5) * .9, 1, (r() - .5) * .9).normalize(), u = V3(1, 0, 0).cross(n).normalize(), v = u.clone().cross(n), R = kind === 1 ? .032 : .026, pet = kind === 1 ? 5 : 8, c = kind === 1 ? [.52 + r() * .16, .028, .010] : r() < .6 ? [.80, .56, .035] : [.78, .76, .68];
      if (kind === 1) for (let j = 0; j < 4; j++) { const a0 = j * 1.571 + r() * .3, P = (an, rr, up) => t.clone().addScaledVector(u, Math.cos(an) * rr * R).addScaledVector(v, Math.sin(an) * rr * R).addScaledVector(n, up * R), w1 = .86, cc = c.map(x => x * (.8 + .35 * r())), dk = cc.map(x => x * .45), h = .75 + .3 * r(), pn = n.clone().multiplyScalar(.75).addScaledVector(u, -Math.cos(a0) * .6).addScaledVector(v, -Math.sin(a0) * .6).normalize(); const A = P(a0, .05, 0), B = P(a0 - w1, .72, .34), D = P(a0 + w1, .72, .34), E = P(a0 - .62, 1.05, h), G_ = P(a0, 1.16, h * .82), I = P(a0 + .62, 1.05, h); tri(A, B, D, pn, dk, 1); tri(B, E, G_, pn, cc, 1); tri(B, G_, D, pn, cc.map(x => x * .85), 1); tri(D, G_, I, pn, cc, 1); }
      else for (let j = 0; j < pet; j++) { const a0 = j / pet * 6.283, wd = kind === 1 ? .78 : .34, P = (an, rr, up) => t.clone().addScaledVector(u, Math.cos(an) * rr).addScaledVector(v, Math.sin(an) * rr).addScaledVector(n, up); const cc = c.map(x => x * (.8 + .3 * r())), rise = kind === 1 ? .024 : .004; tri(P(a0, .004, 0), P(a0 - wd, R * .85, rise), P(a0 + wd, R * .85, rise), n, cc, 1); tri(P(a0 - wd, R * .85, rise), P(a0, R * 1.18, rise * 1.2), P(a0 + wd, R * .85, rise), n, cc, 1); }
      const cd = kind === 1 ? [.02, .015, .02] : [.55, .30, .02]; for (let j = 0; j < 4; j++) { const q0 = j * 1.571, q1 = q0 + 1.571, s = kind === 1 ? .011 : .012; tri(t.clone().addScaledVector(n, .014), t.clone().addScaledVector(u, Math.cos(q0) * s).addScaledVector(v, Math.sin(q0) * s).addScaledVector(n, .005), t.clone().addScaledVector(u, Math.cos(q1) * s).addScaledVector(v, Math.sin(q1) * s).addScaledVector(n, .005), n, cd, 1); } } }
  return { p, b, k, idx }; }

// ───────────────────────── 太阳方向高度场阴影（日照方向变化时才重算） ─────────────────────────
function sunShadow(renderer, tHC, quality) {
  const S = quality ? 1024 : 512, rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), last = V3(0, 0, 0);
  const mat = new THREE.ShaderMaterial({ uniforms: { tHC: { value: tHC }, uL: { value: V3(0, 1, 0) } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }', depthTest: false, depthWrite: false, fragmentShader: /* glsl */`varying vec2 vU; uniform sampler2D tHC; uniform vec3 uL;
    void main(){ float lh=max(length(uL.xz),1e-3), tn=max(uL.y,.012)/lh; vec2 d=uL.xz/lh/${SIZE.toFixed(1)}; float tm=min(66./tn,420.); vec2 s=vec2(-60.); float jit=fract(sin(dot(vU*991.,vec2(12.9898,78.233)))*43758.5)*.6;
      for(int i=0;i<72;i++){ float u=(float(i)+jit)/72.; float t=1.6+tm*u*u; vec2 h=texture2D(tHC,vU+d*t).rg; s=max(s,h-t*tn); } gl_FragColor=vec4(s,0.,1.); }` });
  const quad = new FullScreenQuad(mat);
  return { texture: rt.texture, update(dir) { if (last.distanceToSquared(dir) < 4e-6) return; last.copy(dir); mat.uniforms.uL.value.copy(dir); const o = renderer.getRenderTarget(), a = renderer.autoClear, x = renderer.xr.enabled; renderer.xr.enabled = false; renderer.autoClear = false; renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(o); renderer.autoClear = a; renderer.xr.enabled = x; } };
}

// ───────────────────────── 建筑与道具 ─────────────────────────
const C = { white: [.72, .69, .62], cream: [.68, .57, .40], ochre: [.60, .38, .19], pink: [.62, .40, .30], stone: [.55, .50, .42], wood: [.30, .235, .165], dark: [.15, .11, .08], grey: [.36, .32, .27], blue: [.045, .16, .30], green: [.06, .19, .13], red: [.40, .05, .03], rust: [.30, .12, .05], conc: [.40, .375, .33], rope: [.42, .33, .20], teal: [.07, .28, .29] };
function roofPlane(len, run, tileW = .24, tileL = .36) { // 筒瓦屋面：局部 x 沿屋脊，z 沿坡向下，真实起伏
  const nx = Math.round(len / tileW) * 6, nz = Math.round(run / tileL), p = [], n = [], idx = []; const prof = u => { const f = u - Math.round(u); return Math.abs(f) < .30 ? .065 * Math.sqrt(1 - (f / .30) ** 2) : -.018 * (1 - ((Math.abs(f) - .4) / .1) ** 2); };
  for (let j = 0; j < nz; j++) for (const e of [0, 1]) for (let i = 0; i <= nx; i++) { const x = (i / nx - .5) * len, u = x / tileW; const y = prof(u) + (e ? .035 : 0) + .02 * h2(Math.round(u) + 9, j + 3), dy = (prof(u + .02) - prof(u - .02)) / (.04 * tileW); p.push(x, y, (j + e * 1.06) * tileL); const l = Math.hypot(dy, 1); n.push(-dy / l, 1 / l, .06); if (i < nx) { const o = (j * 2 + e) * (nx + 1) + i; if (!e) idx.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2); else if (j < nz - 1) idx.push(o, o + nx + 1, o + 1, o + 1, o + nx + 1, o + nx + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); return g; }
function house(G, x, y, z, yaw, w, d, h, o = {}) { // 正面朝局部 +z
  const r = rng((x * 131 + z * 17) | 0), B = trs(x, y, z, 0, yaw), at = (a, b, c, rx = 0, ry = 0, rz = 0) => B.clone().multiply(trs(a, b, c, rx, ry, rz)), wt = o.stone ? 3 : 2, wc = o.col || C.white, sd = r(), gao = (v, ly) => .62 + .38 * smooth(-h / 2, -h / 2 + 1.0, ly);
  const wall = boxGeo(w, h + 1.4, d, .02), L = wall.attributes.position, lp = new Float32Array(L.count * 3); for (let i = 0; i < L.count; i++) { lp[i * 3] = L.getX(i); lp[i * 3 + 1] = L.getY(i) + (h + 1.4) / 2 - 1.4; lp[i * 3 + 2] = L.getZ(i); } const wg = wall.clone(); wg.setAttribute('lp', new THREE.BufferAttribute(lp, 3)); G.add(wg, at(0, h / 2 - .7, 0), wc, wt, sd, (v, ly) => .6 + .4 * smooth(-h / 2 + .5, h / 2 - .3, ly));
  const pitch = o.pitch || .42, half = d / 2, rise = half * pitch, ang = Math.atan(pitch), run = Math.hypot(half, rise) + .38, len = w + .5;
  // 山墙三角
  { const g = new THREE.BufferGeometry(), p = [], n = []; for (const s of [-1, 1]) { const X = s * w / 2; const a = [X, h - .02, -half], b = [X, h - .02, half], c = [X, h + rise, 0]; p.push(...(s > 0 ? [...b, ...a, ...c] : [...a, ...b, ...c])); for (let i = 0; i < 3; i++) n.push(s, 0, 0); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.add(g, B, wc, wt, sd, .95); }
  const rp = roofPlane(len, run); for (const s of [0, 1]) { const m = at(0, h + rise + .10, 0, 0, s * Math.PI).multiply(trs(0, 0, 0, ang)); G.add(rp, m, C.ochre, 4, r(), 1); const u = m.clone().multiply(trs(0, -.07, run / 2)); G.box(u, len - .06, .05, run - .05, C.dark, 0, r(), .4); }
  for (let i = 0, k = Math.round(len / .42); i < k; i++) { const g = new THREE.CylinderGeometry(.11, .125, .46, 8, 1, false, 0, Math.PI); G.add(g, at((i + .5) * len / k - len / 2, h + rise + .09, 0, 0, 0, Math.PI / 2 + .02), C.ochre, 4, r(), 1); }
  // 石角
  if (!o.stone) for (const sx of [-1, 1]) for (let k = 0; k < Math.floor(h / .42); k++) { const l = k & 1; G.box(at(sx * (w / 2 - (l ? .20 : .13)), .2 + k * .42, d / 2 + .012), l ? .40 : .26, .38, .05, C.stone, 3, r(), .85); }
  const win = (a, b, c, ry, ww = .72, hh = 1.05, sh = o.sh || C.blue) => { const m = at(a, b, c, 0, ry), q = (X, Y, Z, W, H, D, col, t, ao) => G.box(m.clone().multiply(trs(X, Y, Z)), W, H, D, col, t, r(), ao); const gl = new THREE.PlaneGeometry(ww, hh); G.add(gl, m.clone().multiply(trs(0, 0, .012)), C.dark, 7, r(), 1);
    q(0, hh / 2 + .07, .035, ww + .26, .14, .10, C.stone, 6); q(0, -hh / 2 - .05, .07, ww + .3, .09, .2, C.stone, 6); for (const s of [-1, 1]) { q(s * (ww / 2 + .03), 0, .03, .06, hh, .08, C.wood, 1); const op = r() < .8, M = m.clone().multiply(trs(s * (ww / 2 + .06), 0, .06, 0, op ? s * (-.10 - r() * .35) : s * Math.PI * .97)); const sw = ww / 2; for (let k = 0; k < 2; k++) G.box(M.clone().multiply(trs(s * (.03 + k * (sw - .06)), 0, 0)), .055, hh, .04, sh, 1, r()); for (let k = 0; k < 9; k++) G.box(M.clone().multiply(trs(s * sw / 2, -hh / 2 + (k + .5) * hh / 9, 0, .5)), sw - .07, .085, .014, sh, 1, r()); for (const k of [-1, 1]) G.box(M.clone().multiply(trs(s * sw / 2, k * (hh / 2 - .03), 0)), sw, .06, .042, sh, 1, r()); }
    q(0, 0, .025, .035, hh, .035, C.white, 1); q(0, hh * .12, .025, ww, .035, .035, C.white, 1); };
  const fl = h > 4 ? 2 : 1, F = d / 2 + .005, nw = Math.max(2, Math.floor(w / 2.1)); const door = Math.floor(r() * nw);
  for (let f = 0; f < fl; f++) for (let i = 0; i < nw; i++) { const X = (i + .5) * w / nw - w / 2, Y = 1.55 + f * 2.65; if (f === 0 && i === door) { const dc = r() < .5 ? C.blue : C.green; G.box(at(X, 1.02, F + .01), 1.0, 2.04, .06, dc, 1, r()); for (const s of [-1, 1]) G.box(at(X + s * .58, 1.08, F + .04), .16, 2.18, .14, C.stone, 6, r()); G.box(at(X, 2.22, F + .05), 1.45, .2, .16, C.stone, 6, r()); G.box(at(X, -.10, F + .45), 1.6, .24, .9, C.stone, 3, r()); G.box(at(X, -.34, F + .85), 1.9, .24, .9, C.stone, 3, r()); G.box(at(X + .36, 1.02, F + .06), .04, .12, .05, C.rust, 5, r()); } else win(X, Y, F, 0); }
  for (const s of [-1, 1]) for (let f = 0; f < fl; f++) if (r() < .75) win(s * (w / 2 + .005), 1.55 + f * 2.65, (r() - .5) * d * .4, s * Math.PI / 2); for (let i = 0; i < nw; i++) if (r() < .6) win((i + .5) * w / nw - w / 2, 1.55 + (fl - 1) * 2.65, -F, Math.PI);
  { const X = (r() < .5 ? -1 : 1) * w * .3, Y = h + rise; G.box(at(X, Y + .15, -d * .16), .55, 1.5, .5, wc, wt, r(), .9); G.box(at(X, Y + .93, -d * .16), .7, .08, .64, C.stone, 6, r()); for (const s of [-1, 1]) G.box(at(X + s * .2, Y + 1.1, -d * .16), .08, .3, .4, C.ochre, 4, r()); G.box(at(X, Y + 1.27, -d * .16), .62, .05, .58, C.ochre, 4, r()); }
}
function boat(G, m, hullCol, r) { // 倒扣木船：搭接船壳
  const L = 4.3, nS = 26, strakes = 7, p = [], idx = [], uv = [], nn = []; for (const side of [-1, 1]) for (let k = 0; k < strakes; k++) { const b = p.length / 3; for (let i = 0; i <= nS; i++) { const t = i / nS, u = t * 2 - 1, half = .78 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), .75) * (u > 0 ? 1 : .92 + .08 * (1 + u)), dep = .60 - .17 * u * u; for (const e of [0, 1]) { const q = (k + e * 1.12) / strakes, a = q * Math.PI / 2, w = half * Math.pow(Math.sin(a), .72) + (e ? 0 : .012), y = dep * Math.pow(Math.max(0, Math.cos(Math.min(a, 1.5708))), .85); p.push(side * w, y, u * L / 2 * (1 - .05 * q)); uv.push(u * L / 2, k * .13 + e * .1, side); nn.push(0, 0, 0); } if (i < nS) { const o = b + i * 2; side > 0 ? idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3) : idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); { const N = g.attributes.normal; for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); } g.setAttribute('lp', new THREE.Float32BufferAttribute(uv, 3)); G.add(g, m, hullCol, 1, r(), (v, y) => .5 + .5 * smooth(0, .5, y));
  const kp = []; for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; kp.push(V3(0, .60 - .17 * u * u + .03, u * L / 2).applyMatrix4(m)); } for (let i = 0; i < 12; i++) G.beam(kp[i], kp[i + 1], .05, .09, C.wood, 0, .5); for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const f = i2 => { const u = i2 / 6 - 1, h = .79 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), .75); return V3(s * h, .05, u * L / 2 * .95).applyMatrix4(m); }; G.beam(f(i), f(i + 1), .05, .07, C.white, 1, .3); } }
function decalAtlas() { const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
  // 0: 告示牌（左上 512x512）
  x.fillStyle = '#e9e2cf'; x.fillRect(0, 0, 512, 512); x.strokeStyle = '#a3170c'; x.lineWidth = 26; x.strokeRect(22, 22, 468, 468); x.fillStyle = '#a3170c'; x.font = '900 104px "Microsoft YaHei",sans-serif'; x.fillText('前方断路', 256, 120); x.fillStyle = '#1c1a18'; x.font = '900 62px Arial,sans-serif'; x.fillText('BRIDGE OUT', 256, 222); x.fillStyle = '#1c1a18'; x.beginPath(); x.moveTo(60, 400); x.lineTo(180, 400); x.lineTo(180, 455); x.lineTo(60, 455); x.moveTo(332, 400); x.lineTo(452, 400); x.lineTo(452, 455); x.lineTo(332, 455); x.fill(); x.lineWidth = 9; x.strokeStyle = '#1c1a18'; x.setLineDash([22, 14]); x.beginPath(); x.moveTo(150, 380); x.quadraticCurveTo(256, 230, 362, 380); x.stroke(); x.setLineDash([]);
  // 粉笔涂鸦：一只鸟
  x.strokeStyle = '#2456a8'; x.lineWidth = 7; x.beginPath(); x.moveTo(214, 316); x.quadraticCurveTo(240, 290, 256, 312); x.quadraticCurveTo(276, 288, 304, 312); x.stroke();
  // 1: 里程碑 5 块（右上）
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = j * 4 + i, X = 512 + i * 128, Y = j * 128; x.fillStyle = '#dcd6c6'; x.fillRect(X, Y, 128, 128); x.fillStyle = '#23211e'; x.font = '900 26px Arial'; x.fillText('KM', X + 64, 26 + Y); x.font = '900 58px Arial'; x.fillText((k / 10).toFixed(1), X + 64, Y + 76); }
  // 2: 船名、店招
  const nm = ['STELLA', '海鸥', 'PELICANO', '风来', 'TAVERNA', '灯塔 →']; nm.forEach((t, i) => { const X = (i % 2) * 512, Y = 512 + (i >> 1) * 128; x.fillStyle = i < 4 ? '#d8d4c8' : i === 4 ? '#28506b' : '#e5dcc3'; x.fillRect(X, Y, 512, 128); x.fillStyle = i === 4 ? '#efe6cf' : '#20303c'; x.font = '900 74px Georgia,"Microsoft YaHei",serif'; x.fillText(t, X + 256, Y + 66); });
  // 磨损
  const r = rng(5); x.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${90 + r() * 60 | 0},${70 + r() * 40 | 0},${50 + r() * 30 | 0},${r() * .35})`; const s = r() * r() * 16; x.fillRect(r() * S, r() * S, s, s * (.4 + r())); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
class Decals { constructor() { this.p = []; this.n = []; this.u = []; this.i = []; } add(m, w, h, X, Y, W, H) { const b = this.p.length / 3, n = V3(0, 0, 1).transformDirection(m); for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { _v.set((a - .5) * w, (c - .5) * h, 0).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z); this.n.push(n.x, n.y, n.z); this.u.push((X + a * W) / 1024, 1 - (Y + (1 - c) * H) / 1024); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); return g; } }
// ───────────────────────── 主函数 ─────────────────────────
export function createTerrain({ track, quality = 2, renderer }) {
  const q = quality | 0, group = new THREE.Group(); group.name = 'terrain'; const stats = { t: {} }; let T0 = performance.now(); const lap = k => { const t = performance.now(); stats.t[k] = Math.round(t - T0); T0 = t; };
  // 村庄布局：海湾尽头山坡，面海（朝 +z）
  const HS = [[14, 98, .08, 7.2, 5.6, 5.4, C.white], [25, 96, -.18, 6, 5.2, 3.1, C.cream], [36, 100, -.32, 6.6, 5.6, 5.3, C.pink], [4, 92, .3, 6, 5, 3.1, null], [19, 83, .05, 8, 5.8, 5.5, C.ochre], [32, 84, -.22, 6.4, 5.2, 3.2, C.white], [44, 88, -.4, 7, 5.4, 5.2, null], [7, 78, .25, 6.6, 5.4, 5.3, C.white], [24, 70, 0, 7, 5.4, 3.2, null], [38, 71, -.25, 6.2, 5.2, 5.2, C.cream], [12, 64, .15, 6.4, 5.2, 3.2, C.white], [52, 76, -.5, 6, 5, 3.1, C.white]];
  const pads = HS.map(a => ({ x: a[0], z: a[1], r: Math.hypot(a[3], a[4]) / 2 + .8 })); pads.push({ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 7, dh: .6, dirt: .55 }, { x: LIGHTHOUSE.x + 12, z: LIGHTHOUSE.z + 7, r: 5, dirt: .5 }, { x: 27, z: 61, r: 6 });
  const lane = [[96, 6], [84, 22], [70, 40], [60, 58], [48, 66], [31, 77], [20, 90], [22, 106], [18, 118], [14, 126]];
  const paths = [{ pts: lane, w: 1.5 }, { pts: [[-28, -163], [-30, -178], [-22, -192], [-27, -210]], w: 1.3 }, { pts: [[31, 77], [42, 80], [50, 84]], w: 1 }, { pts: [[24, 90], [10, 88], [5, 85]], w: .9 }];
  const F = buildHeight(track, pads, paths); lap('height');
  const { H, rd, cd, at, dirt } = F, M = NG * NG, R = rng(1717);
  const solids = []; // 房屋占地 [x,z,yaw,w,d,h]，供玩法碰撞
  const near = (x, z) => track.nearest(x, z);

  // ── 礁石与海蚀柱落点（影响高度场，供浅水/泡沫） ──
  const reefs = [], stacks = []; { const { NC, cx, cz, ck, nx, nz } = F.coast;
    for (let i = 0; i < NC; i += 2) { if (R() > (ck[i] > .5 ? .52 : .05)) continue; const off = 1.2 + R() * R() * 11, x = cx[i] + nx[i] * off, z = cz[i] + nz[i] * off; if (Math.abs(z - 200) < 50 && x > -56 && x < 90) continue; const s = .5 + R() * R() * 2.6 * (ck[i] > .5 ? 1 : .5); reefs.push([x, z, s, R()]); }
    for (const [x, z, r, h] of [[-46, -262, 5.5, 17], [-60, -270, 3.2, 9], [336, 18, 5, 15], [330, -8, 3, 7], [-268, 40, 4.6, 13], [-262, 148, 3.4, 8], [160, -60, 3.2, 9]]) { if (cd[Math.round((z - Z0) / CELL) * NG + Math.round((x - X0) / CELL)] < -1) stacks.push([x, z, r, h]); }
    for (const [x, z, s] of reefs) F.stamp(x, z, s * 2.6, (c, d) => { const k = 1 - smooth(s * .5, s * 2.6, d); if (cd[c] < 0) H[c] = Math.max(H[c], lerp(H[c], .12 * s, k)); });
    for (const [x, z, r, h] of stacks) F.stamp(x, z, r * 3.2, (c, d) => { const k = 1 - smooth(r * .8, r * 3.2, d); if (cd[c] < 0) H[c] = lerp(H[c], .4, k); }); }

  // ── 贴图：高度、法线+AO+路距、混合权重 ──
  const nA = new Uint16Array(M * 4), bA = new Uint8Array(M * 4), HF = THREE.DataUtils.toHalfFloat, w = new Float32Array(M), slopeA = new Float32Array(M);
  const lowH = new Float32Array(M); { const r = 6, t = new Float32Array(M), bl = (s, d, st, sb) => { for (let j = 0; j < NG; j++) { let a = 0, o = j * sb; for (let i = -r; i <= r; i++) a += Math.max(-3, s[o + clamp(i, 0, NG - 1) * st]); for (let i = 0; i < NG; i++) { d[o + i * st] = a / (2 * r + 1); a += Math.max(-3, s[o + Math.min(i + r + 1, NG - 1) * st]) - Math.max(-3, s[o + Math.max(i - r, 0) * st]); } } }; bl(H, t, 1, NG); bl(t, lowH, NG, 1); }
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const c = j * NG + i; if (cd[c] < -70) { nA[c * 4 + 2] = 15360; nA[c * 4 + 3] = 22400; w[c] = .1; bA[c * 4 + 3] = 255; continue; } const l = H[i ? c - 1 : c], r = H[i < NG - 1 ? c + 1 : c], u = H[j ? c - NG : c], d = H[j < NG - 1 ? c + NG : c]; let nx = (l - r) / (2 * CELL), nz = (u - d) / (2 * CELL); const il = 1 / Math.sqrt(nx * nx + nz * nz + 1); nx *= il; nz *= il; const sl = 1 - il; slopeA[c] = sl;
    const h = H[c], x = X0 + i * CELL, z = Z0 + j * CELL, ao = clamp(1 + (h - lowH[c]) * .22, .45, 1); nA[c * 4] = HF(nx); nA[c * 4 + 1] = HF(nz); nA[c * 4 + 2] = HF(ao); nA[c * 4 + 3] = HF(rd[c]);
    const co = cd[c], K = F.K[c]; let sand = 0, dr = dirt[c], gr = 0;
    if (co < 0) sand = smooth(.7, .3, K); else if (co < 60) { const nn = n2(x / 6, z / 6) * 9 + n2(x / 17 + 9, z / 17) * 14; sand = smooth(.55, .25, K) * smooth(22, 12, co + nn - 9) * smooth(5.2, 2.6, h); }
    if (h > .7) { gr = smooth(.36, .22, sl) * (1 - smooth(.3, .6, dr)) * (1 - smooth(.25, .6, sand)) * smooth(2.95, 3.55, rd[c] + (n2(x / 1.3, z / 1.3) - .5) * .7) * smooth(3.3, 4.6, co); const bald = fbm2(x / 13 + 40, z / 13, 3); gr *= lerp(1, smooth(.30, .46, bald), .8) * (h < 3.2 ? lerp(.55, 1, smooth(8, 26, co)) : 1); dr = Math.max(dr, (1 - smooth(3.0, 3.7, rd[c])) * .9); }
    bA[c * 4] = gr * 255; bA[c * 4 + 1] = clamp(dr, 0, 1) * 255; bA[c * 4 + 2] = 0; bA[c * 4 + 3] = sand * 255;
    w[c] = h < -5 ? .22 : rd[c] < 9 ? 7 : rd[c] < 30 ? lerp(7, 1.7, (rd[c] - 9) / 21) : co > -3 ? 1.1 : .6; }
  const tx = (d, f, t, lin) => { const x = new THREE.DataTexture(d, NG, NG, f, t); x.minFilter = x.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; x.needsUpdate = true; return x; };
  const tN = tx(nA, THREE.RGBAFormat, THREE.HalfFloatType, true), tB = tx(bA, THREE.RGBAFormat, THREE.UnsignedByteType, true), tH = tx(H, THREE.RedFormat, THREE.FloatType, false); lap('maps');

  // ── GPU 烘焙细节贴图 ──
  const quad = new FullScreenQuad(), oldRT = renderer.getRenderTarget(), oldAC = renderer.autoClear; renderer.autoClear = false; const Z = q ? 1024 : 512;
  const nm = normMat(), tex = { noise: bakeTile(quad, renderer, 512, TILE.noise, 0), rock: bakeTile(quad, renderer, Z, TILE.rock, .10, nm), soil: bakeTile(quad, renderer, Z, TILE.soil, .07, nm), asph: bakeTile(quad, renderer, Z, TILE.asph, .022, nm), leaf: leafAtlas(q) };
  renderer.setRenderTarget(oldRT); renderer.autoClear = oldAC; lap('bake');

  // ── 植被落点 ──
  const canopy = new Float32Array(M); canopy.set(H); const pines = [[], []], cyps = [[], []], olives = [[], []], shrubs = [[], [], []], rocks = [[], [], [], []];
  const cellOf = (x, z) => Math.round((z - Z0) / CELL) * NG + Math.round((x - X0) / CELL); const occ = [];
  const free = (x, z, r) => { for (const o of occ) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < (o[2] + r) ** 2) return false; return true; };
  for (const p of pads) occ.push([p.x, p.z, p.r * .85]);
  const ok = (x, z, road, coast, sl = .16) => { const c = cellOf(x, z); return rd[c] > road && cd[c] > coast && slopeA[c] < sl && dirt[c] < .25 && H[c] > 1.6; };
  const put = (list, V, x, z, s, tilt = .05) => { const v = (R() * V.length) | 0; list[v].push(trs(x, at(x, z), z, (R() - .5) * tilt, R() * 6.283, (R() - .5) * tilt, s * (.92 + .16 * R()), s, s * (.92 + .16 * R()))); const g = V[v]; F.stamp(x, z, g.r * s, (c, d) => { const y = at(x, z) + s * (g.h * (1 - .22 * (d / (g.r * s)) ** 2)); canopy[c] = Math.max(canopy[c], y); }); };
  const PG = [pineGeo(3, q), pineGeo(11, q)], CG = [cypressGeo(5, q), cypressGeo(23, q)], OG = [oliveGeo(8, q), oliveGeo(29, q)]; lap('trees');
  const o = track.sample(0), trees = []; // 树干位置，供镜头避让 [x, z, 遮挡半径]
  const tryPine = (x, z, s = 1) => { if (ok(x, z, 6.3, 7) && free(x, z, 2.4 * s)) { put(pines, PG, x, z, s); trees.push([x, z, .55 * s]); occ.push([x, z, 2.4 * s]); return true; } return false; };
  // 路边成组伞松：为骑手视角造景（内侧为主，给树荫）
  for (let s = 340; s < track.length - 30; s += 9 + R() * 26) { if (n2(s / 70, 3.1) < .40) continue; track.sample(s, o); const d = (R() < .82 ? -1 : 1) * (6.8 + R() * 8); tryPine(o.pos.x + o.right.x * d, o.pos.z + o.right.z * d, .8 + .35 * R()); }
  for (let i = 0, k = 0; i < 900 && k < (q ? 95 : 55); i++) { const x = -240 + R() * 530, z = -190 + R() * 380; if (fbm2(x / 50 + 7, z / 50 + 2, 3) < .53) continue; if (tryPine(x, z, .75 + .5 * R())) k++; }
  const tryCyp = (x, z, s) => { if (ok(x, z, 4.6, 7) && free(x, z, .8)) { put(cyps, CG, x, z, s, .03); trees.push([x, z, 1.0 * s]); occ.push([x, z, .8]); } };
  for (const [s0, s1, d, st] of [[545, 640, -5.6, 7], [1235, 1300, -5.8, 8], [905, 950, -5.8, 7.5]]) for (let s = s0; s < s1; s += st) { track.sample(s, o); tryCyp(o.pos.x + o.right.x * d, o.pos.z + o.right.z * d, .72 + .3 * R()); }
  for (const p of HS) for (let i = 0; i < 2; i++) { const a = R() * 6.28; tryCyp(p[0] + Math.cos(a) * 7, p[1] + Math.sin(a) * 7, .6 + .35 * R()); }
  for (let i = 0; i < 160; i++) { const x = -200 + R() * 460, z = -140 + R() * 280; if (n2(x / 28, z / 28 + 5) > .70) tryCyp(x, z, .6 + .5 * R()); }
  const tryOl = (x, z) => { if (ok(x, z, 6, 8, .2) && free(x, z, 1.9)) { put(olives, OG, x, z, .8 + .35 * R()); trees.push([x, z, 2.2]); occ.push([x, z, 1.9]); } };
  for (let i = -4; i < 9; i++) for (let j = 0; j < 6; j++) tryOl(66 + i * 6.4 + R() * 1.6, 72 + j * 6.6 + R() * 1.6); for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) tryOl(-54 + i * 6.5 + R() * 2, 78 + j * 6.5 + R() * 2);
  for (let i = 0; i < 90; i++) tryOl(-210 + R() * 480, -150 + R() * 300);
  const SG = [{ r: 1, h: .85 }, { r: 1, h: .85 }, { r: 1, h: .9 }], nSh = [450, 800, 1250][q] ?? 1250;
  for (let i = 0, k = 0; i < nSh * 6 && k < nSh; i++) { let x, z; if (R() < .45) { track.sample(R() * track.length, o); const d = (R() < .6 ? -1 : 1) * (4.7 + R() * 9); x = o.pos.x + o.right.x * d; z = o.pos.z + o.right.z * d; } else { x = -250 + R() * 570; z = -245 + R() * 480; }
    if (!(x > X0 + 9 && z > Z0 + 9)) continue; const c = cellOf(x, z); if (rd[c] < 4.6 || cd[c] < 5.2 || H[c] < 1.7 || slopeA[c] > .3 || dirt[c] > .3) continue; if (fbm2(x / 15 + 3, z / 15, 3) < .47 || !free(x, z, .5)) continue; const seaside = rd[c] < 9; const s = (seaside ? .55 : .7) + R() * R() * (seaside ? .5 : 1.3); const kind = n2(x / 24 + 50, z / 24) > .56 ? 2 : (R() * 2) | 0; shrubs[kind].push(trs(x, at(x, z) - .08, z, 0, R() * 6.28, 0, s * (1 + R() * .4), s * (.8 + .4 * R()), s)); k++; F.stamp(x, z, s, (cc, d) => canopy[cc] = Math.max(canopy[cc], at(x, z) + s * .5)); }
  // ── 岩石 ──
  const rk = (x, y, z, s, fl = .7) => rocks[s < .42 ? 3 : (R() * 3) | 0].push(trs(x, y, z, R() * .6, R() * 6.28, R() * .6, s * (.8 + .5 * R()), s * fl * (.8 + .4 * R()), s));
  for (const [x, z, s, r] of reefs) rk(x, -.25 * s + r * .3, z, s * 1.1, .8);
  for (let i = 0, k = 0; i < 4000 && k < 210; i++) { const x = -250 + R() * 560, z = -245 + R() * 470, c = cellOf(x, z); if (cd[c] < 2 || rd[c] < 5 || H[c] < .5 || dirt[c] > .4) continue; if (slopeA[c] < .14 && fbm2(x / 20, z / 20 + 70, 2) < .60) continue; const s = .25 + R() * R() * 1.5; rk(x, at(x, z) + s * .1, z, s); k++; }
  for (let s = 3; s < track.length; s += 2.2 + R() * 5) { if (track.isGap(s)) continue; track.sample(s, o); const d = (R() < .5 ? -1 : 1) * (4.1 + R() * 2.2), x = o.pos.x + o.right.x * d, z = o.pos.z + o.right.z * d; if (cd[cellOf(x, z)] < 3) continue; const z_ = .06 + R() * R() * .34; rk(x, at(x, z) + z_ * .15, z, z_, .75); }
  // 落地端护岸抛石
  for (let i = 0; i < 120; i++) { const a = -1.9 + R() * 3.8, d = 3.2 + R() * 3.4, x = 78.8 - Math.cos(a) * d * .95, z = 200 + Math.sin(a) * d * 1.15; if (Math.abs(z - 200) < 2.7 && x > 77) continue; rk(x, at(x, z) + .1, z, .35 + R() * .5, .85); } lap('scatter');

  // ── 阴影图 ──
  for (const p of HS) F.stamp(p[0], p[1], Math.hypot(p[3], p[4]) * .5, (c, d, x, z) => { const a = Math.cos(p[2]), b = Math.sin(p[2]), u = (x - p[0]) * a - (z - p[1]) * b, v = (x - p[0]) * b + (z - p[1]) * a; if (Math.abs(u) < p[3] / 2 + .3 && Math.abs(v) < p[4] / 2 + .3) canopy[c] = at(p[0], p[1]) + p[5] + (p[4] / 2 - Math.abs(v)) * .42; });
  const lhY = at(LIGHTHOUSE.x, LIGHTHOUSE.z); F.stamp(LIGHTHOUSE.x, LIGHTHOUSE.z, 2.1, c => canopy[c] = lhY + 21);
  const hc = new Uint16Array(M * 2); for (let c = 0; c < M; c++) { hc[c * 2] = HF(H[c]); hc[c * 2 + 1] = HF(canopy[c]); } const tHC = tx(hc, THREE.RGFormat, THREE.HalfFloatType, true), sun = sunShadow(renderer, tHC, q);
  const shared = { tN: { value: tN }, tB: { value: tB }, tSun: { value: sun.texture }, tNoise: { value: tex.noise }, tRock: { value: tex.rock }, tSoil: { value: tex.soil }, uMap: { value: new THREE.Vector4(X0, Z0, (NG - 1) / NG / SIZE, .5 / NG) } };
  const mats = makeMaterials({ shared, tex, quality: q }); lap('mats');

  // ── 地形网格 ──
  { const { out, tris } = buildTIN(H, w, [.24, .13, .085][q] ?? .085, 8); stats.terrainTris = tris; let v = 0; for (const c of out) { const n = c.v.length, p = new Float32Array(n * 3), no = new Int8Array(n * 4); for (let i = 0; i < n; i++) { const k = c.v[i], ix = k % NG, iz = (k / NG) | 0; p[i * 3] = X0 + ix * CELL; p[i * 3 + 1] = H[k]; p[i * 3 + 2] = Z0 + iz * CELL; const l = H[ix ? k - 1 : k], r = H[ix < NG - 1 ? k + 1 : k], u = H[iz ? k - NG : k], d = H[iz < NG - 1 ? k + NG : k], a = (l - r) / (2 * CELL), b = (u - d) / (2 * CELL), il = 127 / Math.sqrt(a * a + b * b + 1); no[i * 4] = a * il; no[i * 4 + 1] = il; no[i * 4 + 2] = b * il; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 4, true)); g.setIndex(c.idx); const m = new THREE.Mesh(g, mats.ground); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; group.add(m); v += n; } stats.terrainVerts = v; } lap('tin');
  stats.cliff = buildCliffs(F, mats.cliff, group, q); lap('cliff');
  mats.road.userData.s = null; const deckLen = 26; stats.roadVerts = buildRoad(track, track.gap.end + deckLen - .3, track.gap.rampStart + .15, mats.road, group);
  shared.uRoadS = { value: V3(track.gap.end, 0, 0) }; lap('road');

  // ── 植被/岩石网格 ──
  const veg = (V, list) => V.forEach((g, i) => { instanced(g.wood, mats.bark, list[i], group, { depth: null }); instanced(g.leaf, mats.leaf, list[i], group, { depth: mats.leafDepth }); });
  veg(PG, pines); veg(CG, cyps); veg(OG, olives);
  const SGeo = [shrubGeo(4, q, 1, [.075, .115, .04]), shrubGeo(9, q, 1, [.115, .13, .055]), shrubGeo(14, q, 3, [.075, .115, .035], { p: .75, c: [.62, .42, .025] })]; SGeo.forEach((g, i) => instanced(g, mats.leaf, shrubs[i], group, { depth: mats.leafDepth }));
  const RG = [0, 1, 2, 3].map(i => rockGeo(20 + i * 7, i > 2 ? 2 : q > 1 ? 7 : q ? 5 : 3, .6)); RG.forEach((g, i) => instanced(g, mats.rock, rocks[i], group));
  { // 海蚀柱：带层理的独立石柱
    const list = stacks.map(([x, z, r, h], i) => { const n = q ? 90 : 48, m = q ? Math.round(h / .22) : Math.round(h / .5), p = [], idx = []; for (let j = 0; j <= m; j++) for (let k = 0; k <= n; k++) { const t = j / m, y = lerp(-6, h, t), a = k / n * 6.2832, dx = Math.cos(a), dz = Math.sin(a), px = x + dx * r, pz = z + dz * r, u = 40 * i + 8 * n2(dx * 1.4 + 5 + i, dz * 1.4 + 5) * 2; const cap = clamp((t - .88) / .12, 0, 1); let R_ = r * lerp(1.25, .74, smooth(-6, h, y)) + cliffDisp(u, px, y, pz, .62) + (fbm3(dx * 1.3 + i, y / 6, dz * 1.3, 3) - .5) * r * .9; R_ = Math.max(.02, R_) * (cap ? 1 - cap ** 1.6 : 1) + .02; const yc = cap ? lerp(y, h * .88 + .5 * Math.sqrt(cap) + fbm2((x + dx * R_) / 1.6, (z + dz * R_) / 1.6, 3) * 1.3 * smooth(0, .4, cap), smooth(0, .15, cap)) : y; p.push(x + dx * R_, yc, z + dz * R_); if (j < m && k < n) { const b = j * (n + 1) + k; idx.push(b, b + n + 1, b + 1, b + 1, b + n + 1, b + n + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; });
    const p = [], n = [], idx = []; for (const g of list) { const b = p.length / 3; for (const v of g.attributes.position.array) p.push(v); for (const v of g.attributes.normal.array) n.push(v); for (const v of g.index.array) idx.push(b + v); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(1), 1)); g.setIndex(idx); const me = new THREE.Mesh(g, mats.cliff); me.receiveShadow = me.castShadow = true; group.add(me); } lap('veg');

  // ── 道具 ──
  const dec = new Decals(), addProp = (G, cast = true) => { const m = new THREE.Mesh(G.build(), mats.prop); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); stats.propVerts = (stats.propVerts || 0) + G.count; return m; };
  const frame = (s, d, y = 0, yaw = 0) => { track.sample(s, o); const x = o.right.clone().negate(), z = o.tan.clone(), u = z.clone().cross(x).normalize(); const p = o.pos.clone().addScaledVector(o.right, d); p.y += y; return M4().makeBasis(x, u, z).setPosition(p).multiply(trs(0, 0, 0, 0, yaw)); };
  const upright = (s, d, y = 0, yaw = 0) => { track.sample(s, o); const p = o.pos.clone().addScaledVector(o.right, d); return trs(p.x, y === null ? at(p.x, p.z) : p.y + y, p.z, 0, Math.atan2(o.tan.x, o.tan.z) + yaw); };
  { // 起飞木坡道 + 支撑架 + 断桥残端
    const G = new Geo(), r = rng(66), L = track.length, s0 = track.gap.rampStart - .1; const plank = (s, wid, y = 0) => { const j = r(), over = (r() - .5) * .16, m = frame(s, over * .5, -.028 + y, (r() - .5) * .012); G.box(m, 2 * ROAD_HALF + .36 + over, .055, wid, [C.wood[0] * (.8 + .5 * j), C.wood[1] * (.8 + .5 * j), C.wood[2] * (.85 + .45 * j)], 0, r(), .95);
      for (const x of [-1.72, 0, 1.72]) for (const z of [-.26, .26]) { const g = new THREE.CylinderGeometry(.0085, .0085, .006, 6); G.add(g, m.clone().multiply(trs(x + (r() - .5) * .03, .029, z * wid)), [.12, .09, .07], 5, r(), .9); } };
    for (let s = s0; s < L - .1; s += .206) plank(Math.min(s + .1, L - .0935), .196);
    const pt = (s, d, y) => { track.sample(Math.min(s, L - .002), o); return o.pos.clone().addScaledVector(o.right, d).add(V3(0, y, 0)); };
    for (const d of [-1.72, 0, 1.72]) for (let k = 0; k < 6; k++) G.beam(pt(s0 + k * 1.5, d, -.15), pt(Math.min(L - .06, s0 + (k + 1) * 1.5 + .05), d, -.15), .13, .19, C.grey, 0, r());
    for (const s of [L - 6.2, L - 4.2, L - 2.4]) for (const d of [-1.95, 1.95]) { const a = pt(s, d, -.2), b = a.clone(); b.y = at(a.x, a.z) - .5; if (a.y - b.y > .3 && a.y - b.y < 4) G.beam(b, a, .17, .17, C.grey, 0, r()); }
    G.beam(pt(L - .35, -2.35, -.34), pt(L - .35, 2.35, -.34), .2, .2, C.grey, 0, r()); G.beam(pt(L - 2.4, -2.35, -.34), pt(L - 2.4, 2.35, -.34), .2, .2, C.grey, 0, r());
    for (const d of [-1.9, 0, 1.9]) { const a = pt(L - .4, d, -.38); G.beam(V3(-67.6, 8.3 + Math.abs(d) * .2, 200 + d * .95), a, .19, .19, C.grey, 0, r()); G.beam(V3(-65.6, 10.4, 200 + d), pt(L - 1.7, d, -.38), .14, .14, C.wood, 0, r()); }
    // 侧护沿与旗杆绳
    for (const sd of [-1, 1]) { for (let k = 0; k < 3; k++) G.beam(pt(s0 + .3 + k * 2.9, sd * 2.42, .05), pt(s0 + 3.1 + k * 2.9 - .02, sd * 2.42, .05), .10, .11, C.wood, 0, r()); }
    // 旧桥残端：锈梁从崖里伸出，偏离航线 z≥208
    for (const z of [208.6, 211.4]) { const e = -56.5 + (z > 210 ? 1.8 : 0); G.box(trs((-70 + e) / 2, 11.35, z, 0, 0, -.018), e + 70, .035, .34, C.rust, 5, r()); G.box(trs((-70 + e) / 2, 11.02, z, 0, 0, -.018), e + 70, .64, .03, C.rust, 5, r()); G.box(trs((-70 + e) / 2, 10.69, z, 0, 0, -.018), e + 70, .035, .34, C.rust, 5, r()); for (let x = -64; x < e; x += 1.1) for (const s of [-1, 1]) G.box(trs(x, 11.02, z + s * .08), .03, .6, .13, C.rust, 5, r()); }
    for (let x = -64.5; x < -57; x += 1.25) G.beam(V3(x, 11.0, 208.6), V3(x + (r() < .3 ? .5 : 0), 11.0 - (x > -59 ? .5 : 0), 211.4), .12, .16, C.rust, 5, r());
    for (let i = 0; i < 9; i++) G.rod(V3(-60.5, 10.5 - r() * .3, 208.2 + i * .42), V3(-59 + r() * .7, 10.3 - r() * .9, 208.1 + i * .42 + r() * .3), .012, C.rust, 5, r(), 5); for (let k = 0; k < 6; k++) G.box(trs(-66.6 + k * .12, 9.75 - k * 1.7, 210), 5.0 + k * .18, 1.72, 5.0 + k * .26, C.stone, 3, .2 + k * .11, .95);
    // 水中旧桥墩
    const pier = (x, z, top, br) => { const m = trs(x, 0, z, 0, .06); let y = -8.5; while (y < top) { const h = .62, t = clamp((y + 8.5) / 14, 0, 1), W = lerp(1.9, 1.35, t), D = lerp(4.0, 3.2, t); if (y > top - 1.3 && br) { for (const s of [-1, 1]) if (r() < .75) G.box(m.clone().multiply(trs((r() - .5) * .1, y + h / 2, s * D * .26, (r() - .5) * .06, 0, (r() - .5) * .05)), W * (.7 + r() * .3), h, D * (.32 + r() * .15), C.conc, 6, r()); } else G.box(m.clone().multiply(trs(0, y + h / 2, 0)), W, h - .012, D, C.conc, 6, r()); y += h; } G.box(m.clone().multiply(trs(0, -5.5, 0)), 3, 4.6, 5, C.conc, 6, r()); for (let i = 0; i < 7; i++) G.rod(V3(x + (r() - .5) * .8, top - .9, z + (r() - .5) * 2), V3(x + (r() - .5) * 1.4, top + .2 + r() * .5, z + (r() - .5) * 2.4), .014, C.rust, 5, r(), 5); };
    pier(-30, 210.5, 6.4, 1); pier(8, 210.8, 4.2, 1); pier(46, 210.5, 2.9, 1); G.box(trs(-27.6, 5.6, 210.6, 0, .1, -.62), 7.5, .5, .28, C.rust, 5, r()); G.box(trs(-27.6, 5.88, 210.6, 0, .1, -.62), 7.5, .04, .5, C.rust, 5, r());
    addProp(G); }
  { // 落地木坡与栈道
    const G = new Geo(), r = rng(99), a = track.gap.end; for (let s = a; s < a + deckLen; s += .232) { const j = r(), t = (s - a) / deckLen, ov = (r() - .5) * .22, m = frame(s + .11, ov * .5, -.03, (r() - .5) * .016); G.box(m, 2 * ROAD_HALF + .3 + ov, .055, .218, [.36 * (.8 + .5 * j), .30 * (.8 + .5 * j), .22 * (.8 + .5 * j)], 0, r(), .95); for (const x of [-1.8, 0, 1.8]) for (const z of [-.05, .05]) { const g = new THREE.CylinderGeometry(.0085, .0085, .006, 6); G.add(g, m.clone().multiply(trs(x, .029, z)), [.12, .09, .07], 5, r(), .9); } }
    const pt = (s, d, y) => { track.sample(s, o); return o.pos.clone().addScaledVector(o.right, d).add(V3(0, y, 0)); };
    for (const d of [-2.3, -.8, .8, 2.3]) for (let k = 0; k < 8; k++) G.beam(pt(a + .05 + k * 3.2, d, -.17), pt(a + 3.3 + k * 3.2, d, -.17), .15, .2, C.grey, 0, r());
    for (let k = 0; k < 7; k++) for (const d of [-2.3, 2.3]) { const p = pt(a + .25 + k * 3.6, d, 0), b = p.clone(); b.y = at(p.x, p.z) - .7; G.rod(b, p.clone().add(V3(0, -.09, 0)), .11, C.grey, 0, r(), 10); }
    for (let k = 0; k < 5; k++) { const y = 2.7 - k * .3; G.beam(V3(77.86, y, 197.2), V3(77.86, y, 202.8), .13, .27, C.grey, 0, r(), .8); } // 端面木墙
    // 沙滩小船、渔网架、桶
    for (const [x, z, y, c, t] of [[58, 139.5, .5, C.blue, .1], [51, 135.2, 2.2, C.white, -.09], [104, 222, 1.9, C.teal, .08]]) boat(G, trs(x, at(x, z) - .03, z, .02, y, t), c, r);
    // 木栈桥
    { const px = 26, z0 = 124, z1 = 153, dk = 1.25; for (let z = z0; z < z1; z += .24) { if (r() < .05) continue; G.box(trs(px + (r() - .5) * .05, dk, z, 0, (r() - .5) * .03, (r() - .5) * .012), 1.9 + r() * .15, .05, .215, C.wood, 0, r(), .95); } for (const s of [-1, 1]) { for (let z = z0; z < z1 - 1; z += 3.6) { G.beam(V3(px + s * .78, dk - .13, z), V3(px + s * .78, dk - .13, Math.min(z1, z + 3.7)), .12, .18, C.grey, 0, r()); const b = at(px + s * .95, z); G.rod(V3(px + s * .98, b - .8, z + .3), V3(px + s * .95, dk + (r() < .4 ? .85 : .1), z + .3), .10, C.grey, 0, r(), 9, .085); } for (let z = z0 + .3; z < z1 - 4; z += 7.2) G.beam(V3(px - .95, dk - .3, z), V3(px + .95, dk - .85, z), .06, .14, C.wood, 0, r()); }
      for (let k = 0; k < 6; k++) G.box(trs(px + 1.06, dk - .2 - k * .3, z1 - 2), .05, .05, .5, C.wood, 0, r()); for (const s of [-1, 1]) G.beam(V3(px + 1.06, dk + .5, z1 - 2 + s * .26), V3(px + 1.06, -1.2, z1 - 2 + s * .26), .06, .07, C.wood, 0, r()); }
    for (let i = 0; i < 5; i++) { const x = 25.6 + (i % 2) * .6, z = 149 + (i >> 1) * .62; for (let k = 0; k < 5; k++) for (const s of [-1, 1]) G.box(trs(x, 1.32 + k * .075, z + s * .2), .5, .05, .02, C.wood, 0, r()); for (const s of [-1, 1]) G.box(trs(x + s * .24, 1.47, z), .02, .36, .4, C.wood, 0, r()); }
    for (const x of [45, 47.3, 49.6]) { const z = 133.5, y = at(x, z); G.rod(V3(x, y - .3, z), V3(x, y + 1.7, z), .045, C.grey, 0, r()); } for (const h of [1.6, 1.0]) G.rod(V3(44.8, at(47, 133.5) + h, 133.5), V3(49.8, at(47, 133.5) + h, 133.5), .03, C.grey, 0, r()); for (let i = 0; i < 60; i++) { const x = 45.1 + r() * 4.4, y = at(47, 133.5) + 1.6; G.rod(V3(x, y, 133.5), V3(x + (r() - .5) * .5, y - .6 - r() * .7, 133.5 + (r() - .5) * .25), .009, C.teal, 8, r(), 4); }
    addProp(G); }
  { // 路障、标牌、里程碑
    const G = new Geo(), r = rng(12), bar = (m, fallen) => { for (const s of [-1, 1]) { for (const t of [-1, 1]) G.beam(V3(s * .95, .02, t * .32).applyMatrix4(m), V3(s * .95, 1.05, t * .04).applyMatrix4(m), .05, .07, C.wood, 0, r()); G.beam(V3(s * .95, .3, -.25).applyMatrix4(m), V3(s * .95, .3, .25).applyMatrix4(m), .03, .05, C.wood, 0, r()); } for (const y of [.92, .58]) G.box(m.clone().multiply(trs(0, y, .10 + (.95 - y) * .22, .24)), 2.35, .22, .03, C.white, 9, r()); };
    bar(upright(track.length - 13, -4.0, null, 1.15).multiply(trs(0, .02, 0))); bar(upright(track.length - 12.2, 3.6, null, -.75)); { const m = upright(track.length - 17.5, -4.6, null, .4).multiply(trs(0, .30, 0, 1.45)); bar(m); }
    const sign = (s, d, yaw, tilt) => { const m = upright(s, d, null, Math.PI + yaw).multiply(trs(0, 0, 0, 0, 0, tilt)); G.beam(V3(0, -.4, 0).applyMatrix4(m), V3(0, 2.15, 0).applyMatrix4(m), .07, .07, C.grey, 0, r()); G.box(m.clone().multiply(trs(0, 1.75, .05)), .94, .94, .025, C.wood, 0, r()); dec.add(m.clone().multiply(trs(0, 1.75, .066)), .9, .9, 0, 0, 512, 512); }; sign(track.length - 26, 3.9, .12, .09); sign(track.gap.end + 40, -3.9, Math.PI - .1, -.06); bar(upright(track.gap.end + 34, 3.9, null, 1.3)); bar(upright(track.gap.end + 36, -4.1, null, -1.05));
    // 锥桶
    const cone = (m) => { G.box(m.clone().multiply(trs(0, .015, 0)), .34, .03, .34, [.05, .05, .05], 8, r()); const cc = [[.62, .10, .015], [.68, .66, .6], [.62, .10, .015]]; for (let k = 0; k < 3; k++) { const g = new THREE.CylinderGeometry(lerp(.125, .025, (k + 1) / 3), lerp(.125, .025, k / 3), .18, 16, 1, k < 2); G.add(g, m.clone().multiply(trs(0, .12 + k * .18, 0)), cc[k], 8, r()); } };
    cone(upright(track.length - 15, 3.3, null)); cone(upright(track.length - 14.4, 4.0, null).multiply(trs(0, .13, 0, 1.75))); cone(upright(track.length - 10.5, -3.6, null)); cone(upright(track.gap.end + 31, 3.4, null));
    for (let s = 200, k = 2; s < track.length - 20; s += 100, k++) { if (track.isGap(s)) continue; const m = upright(s, 3.75, null, Math.PI - .5); const g = new THREE.CylinderGeometry(.17, .19, .52, 20, 1, true); G.add(g, m.clone().multiply(trs(0, .22, 0, 0, 0, 0, 1, 1, .55)), C.white, 10, r(), (v, y) => .6 + .4 * smooth(-.2, .1, y)); const g2 = new THREE.SphereGeometry(.17, 20, 8, 0, 6.2832, 0, Math.PI / 2); G.add(g2, m.clone().multiply(trs(0, .48, 0, 0, 0, 0, 1, .8, .55)), k % 5 ? [.55, .33, .05] : C.red, 1, r()); const dm = m.clone().multiply(trs(0, .30, .101)); dec.add(dm, .20, .24, 512 + (k % 4) * 128, ((k >> 2) % 4) * 128, 128, 128); }
    { const p = upright(964, 4.6, null, Math.PI + .5); G.beam(V3(0, -.3, 0).applyMatrix4(p), V3(0, 1.9, 0).applyMatrix4(p), .08, .08, C.grey, 0, r()); G.box(p.clone().multiply(trs(.25, 1.65, .05)), 1.1, .28, .03, C.wood, 0, r()); dec.add(p.clone().multiply(trs(.25, 1.65, .07)), 1.06, .265, 512, 768, 512, 128); }
    addProp(G); }
  { // 实例化：白漆石墩、石墙块、木护栏
    const G1 = new Geo(); { const g = new THREE.CylinderGeometry(.125, .16, .5, 18, 3); G1.add(g, trs(0, .2, 0), C.white, 10, .3, (v, y) => .55 + .45 * smooth(-.15, .1, y)); G1.add(new THREE.SphereGeometry(.125, 18, 6, 0, 6.2832, 0, 1.57), trs(0, .45, 0, 0, 0, 0, 1, .55, 1), C.white, 10, .3); const b = new THREE.CylinderGeometry(.134, .137, .09, 18, 1, true); G1.add(b, trs(0, .36, 0), [.55, .06, .03], 1, .6); }
    const bol = [], wal = [], rail = []; const ground = (s, d) => { track.sample(s, o); return at(o.pos.x + o.right.x * d, o.pos.z + o.right.z * d); };
    for (const [a, b] of [[300, 470], [806, 926], [1185, 1325], [178, 214]]) for (let s = a; s < b; s += 2.5) if (R() > .04) bol.push(upright(s, 3.42 + (R() - .5) * .08, null, R() * 6).multiply(trs(0, 0, 0, (R() - .5) * .10, 0, (R() - .5) * .10)));
    for (const [a, b] of [[486, 690], [1332, 1440]]) for (let s = a, k = 0; s < b; s += .92, k++) { if (k % 14 === 13) continue; const m = frame(s, 3.55, 0, 0); track.sample(s, o); const y = ground(s, 3.55); m.elements[13] = y; wal.push(m.multiply(trs((R() - .5) * .03, .17, 0, 0, (R() - .5) * .03, 0, 1, .92 + .16 * R(), 1))); }
    for (const [a, b] of [[704, 770], [1012, 1176], [1452, 1512]]) for (let s = a; s < b; s += 2.4) { const m = frame(s, 3.5, 0, 0); m.elements[13] = ground(s, 3.5); rail.push(m.multiply(trs(0, 0, 0, 0, (R() - .5) * .02))); } for (let s = 1470; s < 1508; s += 2.4) { const m = frame(s, -3.5, 0, 0); m.elements[13] = ground(s, -3.5); rail.push(m); }
    const G2 = new Geo(); { const g = new THREE.BoxGeometry(.36, .52, .95, 4, 5, 8), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), rr = 1 - .10 * smooth(.16, .26, y) * (Math.abs(x) > .1 ? 1 : 0); P.setXYZ(i, x * rr + (n3(x * 4, y * 4 + 2, z * 4) - .5) * .06, y + (n3(x * 3 + 5, y, z * 3) - .5) * .035, z); } g.computeVertexNormals(); G2.add(g, M4(), C.white, 10, .4, (v, y) => .55 + .45 * smooth(-.2, .1, y)); G2.box(trs(0, .29, 0), .45, .075, .94, C.white, 10, .7); }
    const G3 = new Geo(); { const r = rng(3); G3.rod(V3(0, -.4, 0), V3(0, .78, 0), .062, C.grey, 0, .2, 10, .055); G3.rod(V3(-.03, .66, -.12), V3(.0, .66, 2.52), .045, C.wood, 0, .7, 9, .04); G3.rod(V3(-.03, .36, -.1), V3(.0, .34, 2.5), .04, C.wood, 0, .4, 9, .036); for (const y of [.66, .36]) for (let k = 0; k < 4; k++) G3.rod(V3(-.075, y - .05 + k * .022, -.04), V3(.07, y - .04 + k * .022, .05), .009, C.rope, 8, .5, 5); }
    const I = (G, l) => { const m = instanced(G.build(), mats.propI, l, group); stats.propVerts += G.count; return m; }; I(G1, bol); I(G2, wal); I(G3, rail); }
  { // 渔村
    HS.forEach(a => solids.push([a[0], a[1], a[2], a[3], a[4], a[5] + 1.2])); solids.push([27, 61, Math.PI / 2, 8, 5, 5.4], [LIGHTHOUSE.x, LIGHTHOUSE.z, 0, 4.2, 4.2, 19], [LIGHTHOUSE.x + 12, LIGHTHOUSE.z + 7, .35, 7, 5, 4]); const G = new Geo(), r = rng(808); HS.forEach((a, i) => house(G, a[0], at(a[0], a[1]), a[1], a[2], a[3], a[4], a[5], { col: a[6] || C.stone, stone: !a[6], sh: [C.blue, C.green, C.teal, C.red][i % 4] }));
    // 小教堂
    { const x = 27, z = 61, y = at(x, z); house(G, x, y, z, Math.PI / 2, 8, 5, 4.6, { col: C.white, pitch: .55 }); G.box(trs(x, y + 4.2, z + 5.2), 2.4, 10, 2.4, C.white, 2, .3); for (const s of [-1, 1]) for (const t of [-1, 1]) G.box(trs(x + s * .95, y + 10.1, z + 5.2 + t * .95), .5, 2.2, .5, C.white, 2, .3); G.box(trs(x, y + 11.35, z + 5.2), 2.7, .3, 2.7, C.stone, 6, .4); G.add(new THREE.ConeGeometry(1.75, 1.6, 4, 1), trs(x, y + 12.3, z + 5.2, 0, Math.PI / 4), C.ochre, 4, .5); G.add(new THREE.SphereGeometry(.42, 16, 10, 0, 6.3, 0, 1.8), trs(x, y + 10.2, z + 5.2, 0, 0, 0, 1, 1.25, 1), [.28, .19, .06], 5, .4); G.box(trs(x, y + 13.6, z + 5.2), .07, 1.1, .07, C.dark, 5, .5); G.box(trs(x, y + 13.8, z + 5.2), .5, .07, .07, C.dark, 5, .5); }
    // 石砌挡墙（随坡）、晾衣绳、陶罐、遮阳棚
    for (const [x0, z0, x1, z1] of [[1, 103, 20, 103.6], [21.5, 101, 30, 102.4], [30.5, 104.2, 42, 107], [-1, 87.4, 12, 86.6], [15, 88.6, 29, 88.9], [38, 94, 50, 90], [17, 74.8, 31, 74.8], [33, 76.4, 45, 78.6]]) { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.1); let ty = -9; for (let i = 0; i <= n; i++) ty = Math.max(ty, at(lerp(x0, x1, i / n), lerp(z0, z1, i / n) - .9)); ty += .12; for (let i = 0; i < n; i++) { const t = (i + .5) / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (dirt[cellOf(x, z)] > .75 && r() < .8) continue; const yw = -Math.atan2(z1 - z0, x1 - x0), g0 = at(x, z + .5) - .4, hh = ty - g0; if (hh < .5) continue; G.box(trs(x, g0 + hh / 2, z, 0, yw + (r() - .5) * .02), 1.12, hh, .5, C.stone, 3, .37, (v, yy) => .6 + .4 * smooth(-hh / 2 + .3, -hh / 2 + 1.1, yy)); G.box(trs(x, ty + .05, z, 0, yw), 1.08, .10, .60, C.stone, 6, r()); } }
    const line = (a, b, sag) => { let p = a; for (let i = 1; i <= 10; i++) { const t = i / 10, q2 = a.clone().lerp(b, t); q2.y -= sag * 4 * t * (1 - t); G.rod(p, q2, .008, C.rope, 8, .5, 4); if (i > 1 && i < 10 && r() < .75) { const m = p.clone().add(q2).multiplyScalar(.5), g = new THREE.PlaneGeometry(.42 + r() * .3, .5 + r() * .4, 5, 5), P = g.attributes.position; for (let k = 0; k < P.count; k++) P.setZ(k, Math.sin(P.getX(k) * 9 + i) * .05 * (.5 - P.getY(k))); g.computeVertexNormals(); const h = g.parameters.height; G.add(g, trs(m.x, m.y - h / 2, m.z, 0, -Math.atan2(b.z - a.z, b.x - a.x)), [[.72, .7, .66], [.62, .12, .08], [.10, .26, .42], [.66, .52, .2]][(r() * 4) | 0], 8, r()); } p = q2; } }; const P_ = (x, h, z) => V3(x, at(x, z) + h, z);
    line(P_(17.6, 4.2, 99), P_(22.5, 2.8, 97), .25); line(P_(23, 4, 84), P_(29, 2.9, 85), .3); line(P_(39, 4.1, 99), P_(43, 4, 91), .3);
    for (let i = 0; i < 26; i++) { const h = HS[(r() * HS.length) | 0], a = h[2], u = (r() - .5) * h[3], v = h[4] / 2 + .3, x = h[0] + u * Math.cos(a) + v * Math.sin(a), z = h[1] - u * Math.sin(a) + v * Math.cos(a), y = at(h[0], h[1]), g = new THREE.LatheGeometry([[.10, 0], [.15, .05], [.19, .2], [.17, .34], [.12, .40], [.145, .43], [.12, .44], [.0, .38]].map(p => new THREE.Vector2(p[0], p[1])), 14); G.add(g, trs(x, y, z, 0, 0, 0, 1, .8 + r() * .5, 1), C.ochre, 4, r()); }
    addProp(G, true); }
  let beam, lamp; { // 灯塔
    const G = new Geo(), { x, z } = LIGHTHOUSE, y = lhY, r = rng(5), cyl = (r0, r1, h, yy, col, t, seg = 48, ao = 1, open = false, hs = 1) => { const g = new THREE.CylinderGeometry(r1, r0, h, seg, hs, open), P = g.attributes.position, lp = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)); lp[i * 3] = P.getX(i); lp[i * 3 + 1] = P.getY(i) + yy; lp[i * 3 + 2] = P.getZ(i); } g.setAttribute('lp', new THREE.BufferAttribute(lp, 3)); G.add(g, trs(x, y + yy, z), col, t, .42, ao); };
    cyl(3.2, 3.1, 1.6, .2, C.stone, 3, 48); cyl(2.35, 1.55, 15.5, 8.7, C.white, 2, 64, (v, yy) => .7 + .3 * smooth(-7.7, -5, yy), true, 12); cyl(2.12, 1.99, 2.2, 6.1, [.46, .06, .035], 2, 64, 1, true); cyl(1.80, 1.67, 2.2, 12.1, [.46, .06, .035], 2, 64, 1, true);
    for (let k = 0; k < 4; k++) cyl(1.55 + k * .17, 1.62 + k * .17, .16, 16.4 + k * .15, C.white, 2, 48, .7); cyl(2.4, 2.4, .16, 17.05, C.stone, 6, 48);
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.2832, b = (i + 1) / 22 * 6.2832, p = (t, h) => V3(x + Math.cos(t) * 2.28, y + 17.1 + h, z + Math.sin(t) * 2.28); G.rod(p(a, 0), p(a, 1.05), .02, C.dark, 5, .2, 6); for (const h of [.35, .7, 1.05]) G.rod(p(a, h), p(b, h), h > 1 ? .024 : .013, C.dark, 5, .2, 5); }
    cyl(1.32, 1.32, .7, 17.45, C.white, 2, 32); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; G.beam(V3(x + Math.cos(a) * 1.25, y + 17.8, z + Math.sin(a) * 1.25), V3(x + Math.cos(a) * 1.25, y + 19.7, z + Math.sin(a) * 1.25), .05, .05, C.dark, 5, .4); } cyl(1.3, 1.3, .06, 18.75, C.dark, 5, 32); cyl(1.42, 1.42, .1, 19.7, C.dark, 5, 32); { const g = new THREE.SphereGeometry(1.42, 32, 10, 0, 6.2832, 0, Math.PI / 2); G.add(g, trs(x, y + 19.74, z, 0, 0, 0, 1, .72, 1), [.30, .05, .03], 1, .5); } G.add(new THREE.SphereGeometry(.17, 12, 10), trs(x, y + 20.9, z), C.dark, 5, .4); G.rod(V3(x, y + 20.9, z), V3(x, y + 22.6, z), .018, C.dark, 5, .4, 6);
    { const m = trs(x, y, z, 0, .35); G.box(m.clone().multiply(trs(0, 2.0, 2.22)), 1.0, 2.0, .16, C.green, 1, .4); G.box(m.clone().multiply(trs(0, 3.1, 2.2)), 1.5, .22, .3, C.stone, 6, .4); for (const s of [-1, 1]) G.box(m.clone().multiply(trs(s * .62, 2.0, 2.2)), .2, 2.1, .28, C.stone, 6, .4); for (let k = 0; k < 5; k++) G.box(m.clone().multiply(trs(0, .85 - k * .2, 2.7 + k * .3)), 1.7, .2, .75, C.stone, 6, r()); for (const [h, a] of [[7.2, .35], [10.2, .75], [13.2, .35]]) { const R0 = lerp(2.35, 1.55, (h - .95) / 15.5), n = trs(x, y + h, z, 0, a); G.box(n.clone().multiply(trs(0, 0, R0 - .02)), .74, 1.12, .14, C.stone, 6, .3); G.add(new THREE.PlaneGeometry(.46, .82), n.clone().multiply(trs(0, 0, R0 + .055)), C.dark, 7, .9); } }
    house(G, x + 12, at(x + 12, z + 7), z + 7, .35, 7, 5, 3.1, { col: C.white, sh: C.green }); { const n = 30; for (let i = 0; i < n; i++) { const a = i / n * 6.2832; if (a > .9 && a < 1.7) continue; const X = x + Math.cos(a) * 9, Z_ = z + Math.sin(a) * 8.4; if (cd[cellOf(X, Z_)] < 5) continue; G.box(trs(X, at(X, Z_) + .25, Z_, 0, -a + Math.PI / 2), 1.92, .95, .42, C.white, 10, r(), (v, yy) => .6 + .4 * smooth(-.3, .2, yy)); } }
    addProp(G);
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 1.85, 20, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x9fb8bd, roughness: .06, metalness: 0, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false })); atmosphere(gl.material, null, 'lh-glass'); gl.position.set(x, y + 18.75, z); group.add(gl);
    const lensMat = atmosphere(new THREE.MeshStandardMaterial({ color: 0xc8b98a, roughness: .15, metalness: .3 }), s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'float rib=.6+.4*sin(vAtmosPos.y*42.); diffuseColor.rgb*=rib; totalEmissiveRadiance+=vec3(1.,.82,.5)*rib*(.15+26.*uNight);'); }, 'lh-lens'); lamp = new THREE.Mesh(new THREE.CapsuleGeometry(.42, .5, 6, 20), lensMat); lamp.position.set(x, y + 18.75, z); group.add(lamp);
    // 光束：双向体积光锥
    const bg = new THREE.CylinderGeometry(5.5, .4, 150, 28, 12, true); bg.translate(0, 75, 0); bg.rotateZ(-Math.PI / 2); const bg2 = bg.clone().rotateY(Math.PI), p = [...bg.attributes.position.array, ...bg2.attributes.position.array], n = [...bg.attributes.normal.array, ...bg2.attributes.normal.array], ix = [...bg.index.array, ...Array.from(bg2.index.array, v => v + bg.attributes.position.count)]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
    beam = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uNight: U.uNight }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec3 vN,vP; varying float vD; void main(){ vD=abs(position.x)/150.; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec3 vN,vP; varying float vD; uniform float uNight; void main(){ vec3 v=normalize(cameraPosition-vP); float f=pow(clamp(abs(dot(normalize(vN),v)),0.,1.),2.2); float a=f*pow(clamp(1.-vD,0.,1.),2.2)*.34*uNight; gl_FragColor=vec4(vec3(1.,.86,.58)*a,1.); }' })); beam.position.set(x, y + 18.75, z); beam.visible = false; beam.frustumCulled = false; group.add(beam); }
  { const m = atmosphere(new THREE.MeshStandardMaterial({ map: decalAtlas(), roughness: .7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.FrontSide }), null, 'land-decal'); const me = new THREE.Mesh(dec.build(), m); me.receiveShadow = true; group.add(me); } lap('props');

  // ── 草与花 ──
  const wraps = []; const addWrap = (tuft, count, kind, tile, r0, r1, wid, extra = {}) => { const u = { ...shared, tH: { value: tH }, uTile: { value: new THREE.Vector4(tile, r0, r1, wid) }, uCam: { value: V3(0, 0, 0) }, ...extra }; const mat = wrapMaterial(mats.land, u, kind); const m = wrapMesh(tuft, count, mat, wraps.length * 7 + 5); mat.name = kind; wraps.push({ m, tile, u }); group.add(m); stats.grassTris = (stats.grassTris || 0) + count * tuft.idx.length / 3; };
  const gd = [.35, .65, 1][q] ?? 1; // uTile = 平铺边长, 内半径, 外半径, 叶宽
  addWrap(tuftGeo(6, 4, 1, .10, 1), 36000 * gd | 0, 'grass', 27, 0, 13.4, .0042); addWrap(tuftGeo(6, 2, 2, .17, 1), 42000 * gd | 0, 'grass', 74, 10.8, 37, .0052); addWrap(tuftGeo(5, 1, 3, .34, 1), 52000 * gd | 0, 'grass', 196, 30, 98, .0068);
  addWrap(flowerGeo(0, q), 3000 * gd | 0, 'flower', 88, 0, 44, 1, { uKind: { value: 0 } }); addWrap(flowerGeo(1, q), 4600 * gd | 0, 'flower', 70, 0, 35, 1, { uKind: { value: 1 } }); addWrap(flowerGeo(2, q), 4000 * gd | 0, 'flower', 60, 0, 30, 1, { uKind: { value: 2 } }); lap('grass');

  group.traverse(x => { if (x.isMesh && !x.matrixAutoUpdate) x.updateMatrix(); }); quad.dispose();
  sun.update(U.uSunDir.value); lap('sun'); stats.meshes = 0; group.traverse(x => { if (x.isMesh) stats.meshes++; }); stats.counts = { pines: pines.flat().length, cyps: cyps.flat().length, olives: olives.flat().length, shrubs: shrubs.flat().length, rocks: rocks.flat().length };

  const dir = V3(0, 0, 0); let ang = 0;
  function update(dt, camera, riderPos) {
    if (riderPos) U.uRiderPos.value.copy(riderPos); // 主循环通常已写入，重复无害
    sun.update(U.uSunDir.value); const night = U.uNight.value; beam.visible = night > .02; if (beam.visible) { ang += dt * .55; beam.rotation.y = ang; }
    camera.getWorldDirection(dir); const l = Math.hypot(dir.x, dir.z) || 1; for (let i = 0; i < wraps.length; i++) { const w = wraps[i], cx = camera.matrixWorld.elements[12], cz = camera.matrixWorld.elements[14]; w.u.uCam.value.set(cx, cz, 0); }
  }
  return { group, trees, solids, heightAt: at, update, stats, lighthouse: V3(LIGHTHOUSE.x, lhY + 18.75, LIGHTHOUSE.z), textures: tex, coastDistance: (x, z) => { const i = Math.round((x - X0) / CELL), j = Math.round((z - Z0) / CELL); return i < 0 || j < 0 || i >= NG || j >= NG ? -200 : cd[j * NG + i]; }, heightTexture: { texture: tH, x0: X0, z0: Z0, size: SIZE, n: NG } };
}
