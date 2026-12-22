// 环岛公路：闭合中心线，中间断开一段（海湾），骑手从断崖坡道起飞、滑翔到对岸。
import * as THREE from 'three';
import { clamp, smooth } from './common.js';

// x, y(路面高), z。前两点之间就是海湾。
const P = [
  [-62, 13.0, 200], [78, 3.2, 200],                     // 0 起飞唇口 → 1 落地坡
  [130, 2.7, 199], [185, 2.7, 188], [238, 3.2, 158], [276, 4.6, 108], [290, 7.2, 48], [278, 10.4, -8],
  [240, 13.4, -44], [196, 15.8, -36], [168, 17.6, -4], [134, 19.4, 16], [102, 21.2, -8], [96, 22.8, -52], [92, 24.6, -100],
  [56, 26.4, -142], [0, 27.6, -160], [-62, 27.8, -160], [-122, 27.0, -142], [-172, 25.6, -104], [-206, 24.0, -52],
  [-222, 22.0, 6], [-224, 19.6, 66], [-210, 17.0, 124], [-176, 14.6, 170], [-130, 12.6, 194], [-98, 11.7, 200],
];
export const ROAD_HALF = 2.4;       // 路面半宽
const N = 4096;

export function createTrack() {
  const curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p)), true, 'centripetal');
  curve.arcLengthDivisions = 8000;
  const length = curve.getLength(), ds = length / N;
  const pos = [], tan = [], right = [];
  for (let i = 0; i < N; i++) pos.push(curve.getPointAt(i / N));
  const idx = i => ((i % N) + N) % N;
  // 高度再平滑一次，去掉样条起伏
  for (let k = 0; k < 40; k++) { const y = pos.map(p => p.y); for (let i = 0; i < N; i++) pos[i].y = (y[idx(i - 3)] + y[i] * 2 + y[idx(i + 3)]) / 4; }
  // s=0 是唇口；唇口前 9m 渐升的木坡道
  const RAMP = 9, RAMP_H = 1.15;
  // 找到对岸
  let i1 = 0, best = 1e9; for (let i = 0; i < N / 4; i++) { const d = Math.hypot(pos[i].x - 78, pos[i].z - 200); if (d < best) { best = d; i1 = i; } }
  const gapEnd = i1 * ds;
  for (let i = 0; i < N; i++) { const d = length - i * ds; if (d < RAMP) pos[i].y += RAMP_H * Math.pow(1 - d / RAMP, 2); }
  pos[0].y = pos[N - 1].y * 2 - pos[N - 2].y; // 唇口端点
  for (let i = 0; i < N; i++) {
    const a = pos[idx(i - 1)], b = pos[idx(i + 1)];
    const t = i === 0 ? pos[0].clone().sub(pos[idx(-1)]).setY(0) : b.clone().sub(a); t.normalize(); tan.push(t);
    right.push(new THREE.Vector3(-t.z, 0, t.x).normalize()); // 前进方向的右手边
  }
  const kap = new Float32Array(N); // 水平曲率，右转为正
  for (let i = 0; i < N; i++) { const a = tan[idx(i - 6)], b = tan[idx(i + 6)];
    kap[i] = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z) / (12 * ds); }

  const wrap = s => ((s % length) + length) % length;
  // 采样：out = {pos, tan, right, kappa, slope}
  function sample(s, out = { pos: new THREE.Vector3(), tan: new THREE.Vector3(), right: new THREE.Vector3(), kappa: 0, slope: 0 }) {
    const f = wrap(s) / ds, i = Math.floor(f) % N, u = f - Math.floor(f), j = i === N - 1 ? i : i + 1; // 唇口处不跨越插值
    out.pos.lerpVectors(pos[i], pos[j], u); out.tan.lerpVectors(tan[i], tan[j], u).normalize();
    out.right.lerpVectors(right[i], right[j], u).normalize();
    out.kappa = kap[i] * (1 - u) + kap[j] * u; out.slope = out.tan.y / Math.hypot(out.tan.x, out.tan.z);
    return out;
  }
  // 最近点（xz 平面）。返回 {s, d(右为正的横向距离), y, dist}
  const CELL = 24, grid = new Map();
  for (let i = 0; i < N; i += 2) { const k = Math.floor(pos[i].x / CELL) + ',' + Math.floor(pos[i].z / CELL); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  function nearest(x, z, maxR = 1e9) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let b = 1e18, bi = -1;
    for (let r = 0; r < 30; r++) {
      if (bi >= 0 && (r - 1) * CELL > Math.sqrt(b)) break; if ((r - 1) * CELL > maxR) break;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const c = grid.get((cx + i) + ',' + (cz + j)); if (c) for (const q of c) { const dx = pos[q].x - x, dz = pos[q].z - z, dd = dx * dx + dz * dz; if (dd < b) { b = dd; bi = q; } } }
    }
    if (bi < 0) return null;
    const p = pos[bi], t = tan[bi], h = Math.hypot(t.x, t.z), along = ((x - p.x) * t.x + (z - p.z) * t.z) / h;
    const s = wrap(bi * ds + clamp(along, -2 * ds, 2 * ds)), d = (x - p.x) * right[bi].x + (z - p.z) * right[bi].z;
    return { s, d, y: p.y + t.y / h * clamp(along, -2 * ds, 2 * ds), dist: Math.sqrt(b) };
  }
  const isGap = s => { s = wrap(s); return s > 0.01 && s < gapEnd; };
  return { length, ds, N, pos, tan, right, kappa: kap, sample, nearest, wrap, isGap,
    gap: { start: 0, end: gapEnd, rampStart: length - RAMP }, landing: { s0: gapEnd, s1: gapEnd + 30 } };
}
