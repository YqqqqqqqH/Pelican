// 法式定制小径钢架单车。局部坐标见 common.js：+Z 前，+X 骑手左侧，原点 = 后轮接地点。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, BIKE, atmosphere, smooth, clamp } from './common.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI, TAU = PI * 2;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

// ───────────────────────────── 材质槽：颜色 / 粗糙 / 金属 / 程序化种类
const K = { PLAIN: 0, HAMMER: 1, LEATHER: 2, CORK: 3, TREAD: 4, WALL: 5, LENS: 6, TAIL: 7, REFL: 8, RIM: 9, GRIT: 10, CABLE: 11, SADDLE: 12, OILY: 13 };
const M = (hex, rough, metal, kind = 0) => ({ c: new THREE.Color(hex), r: rough, m: metal, k: kind });
const CHROME = M(0xe9eaec, .07, 1), ALU = M(0xd3d5d8, .2, 1), SATIN = M(0xb9bcc0, .36, 1), DARK = M(0x3a3b3e, .42, .9),
  STEEL = M(0x9a9ca0, .3, 1), BRASS = M(0xe0aa4e, .16, 1), GOLD = M(0xf0c060, .22, 1), COPPER = M(0xc9764a, .24, 1),
  FENDER = M(0xdcdee0, .17, 1, K.HAMMER), LEATHER = M(0x7a3c18, .52, 0, K.LEATHER), SADDLE = M(0x7c3814, .40, 0, K.SADDLE),
  LUNDER = M(0x4a2a17, .85, 0, K.LEATHER), CORK = M(0xb98853, .78, 0, K.CORK), TREAD = M(0x191716, .82, 0, K.TREAD),
  WALL = M(0xdcc08c, .72, 0, K.WALL), RIM = M(0xced0d3, .2, 1, K.RIM), LENS = M(0xffffff, .05, 0, K.LENS), TAIL = M(0xa80a06, .08, 0, K.TAIL),
  AMBER = M(0xe86a08, .1, 0, K.REFL), GRIT = M(0x1b1b1d, .92, 0, K.GRIT), CABLE = M(0xd9c7a0, .45, 0, K.CABLE), BLACK = M(0x141414, .55, 0),
  CHAIN = M(0x6f6b66, .3, 1, K.OILY), CHAIN2 = M(0xc9bda6, .2, 1, K.OILY), PAINT = M(0xffffff, .36, .35);

// ───────────────────────────── 几何累积器
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.v = []; this.i = []; this.move = null; }
  // d = {p:[],n:[],u:[],i:[]|null}
  add(d, mat, mx = null) {
    const base = this.p.length / 3, cnt = d.p.length / 3, a = _a, n = _b, nm = mx && _nm.getNormalMatrix(mx);
    for (let k = 0; k < cnt; k++) {
      a.set(d.p[k * 3], d.p[k * 3 + 1], d.p[k * 3 + 2]); n.set(d.n[k * 3], d.n[k * 3 + 1], d.n[k * 3 + 2]);
      if (mx) { a.applyMatrix4(mx); n.applyMatrix3(nm); } n.normalize();
      this.p.push(a.x, a.y, a.z); this.n.push(n.x, n.y, n.z); this.u.push(d.u ? d.u[k * 2] : 0, d.u ? d.u[k * 2 + 1] : 0);
      this.c.push(mat.c.r, mat.c.g, mat.c.b); this.m.push(mat.r, mat.m, mat.k, 1);
      const mv = this.move && this.move(a, k, cnt); mv ? this.v.push(mv[0], mv[1], mv[2], mv[3]) : this.v.push(0, 0, 0, 0);
    }
    const I = d.i, len = I ? I.length : cnt, P = this.p, N = this.n;
    for (let k = 0; k < len; k += 3) { // 统一绕序：几何法线与顶点法线同向
      const i0 = base + (I ? I[k] : k); let i1 = base + (I ? I[k + 1] : k + 1), i2 = base + (I ? I[k + 2] : k + 2);
      const ax = P[i1 * 3] - P[i0 * 3], ay = P[i1 * 3 + 1] - P[i0 * 3 + 1], az = P[i1 * 3 + 2] - P[i0 * 3 + 2];
      const bx = P[i2 * 3] - P[i0 * 3], by = P[i2 * 3 + 1] - P[i0 * 3 + 1], bz = P[i2 * 3 + 2] - P[i0 * 3 + 2];
      const gx = ay * bz - az * by, gy = az * bx - ax * bz, gz = ax * by - ay * bx;
      if (gx * gx + gy * gy + gz * gz < 1e-22) continue;
      const s = gx * (N[i0 * 3] + N[i1 * 3] + N[i2 * 3]) + gy * (N[i0 * 3 + 1] + N[i1 * 3 + 1] + N[i2 * 3 + 1]) + gz * (N[i0 * 3 + 2] + N[i1 * 3 + 2] + N[i2 * 3 + 2]);
      if (s < 0) { const t = i1; i1 = i2; i2 = t; } this.i.push(i0, i1, i2);
    }
    return this;
  }
  geo(g, mat, mx) { const q = { p: g.attributes.position.array, n: g.attributes.normal.array, u: g.attributes.uv && g.attributes.uv.array, i: g.index && g.index.array }; this.add(q, mat, mx); g.dispose(); return this; }
  sweep(pts, r, mat, o) { return this.add(sweep(pts, r, o), mat); }
  rod(a, b, r, mat, o) { return this.add(sweep(line(a, b), r, o), mat); }
  lathe(prof, seg, mat, mx) { return this.add(lathe(prof, seg), mat, mx); }
  box(w, h, d, r, mat, mx, s = 2) { return this.geo(new RoundedBoxGeometry(w, h, d, s, r), mat, mx); }
  ball(p, r, mat, seg = 14) { return this.geo(new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)), mat, new THREE.Matrix4().makeTranslation(p)); }
  bolt(p, dir, r, mat = CHROME) { // 内六角圆柱头
    return this.lathe([[0, .55 * r], [.5 * r, .55 * r], [.52 * r, 1.15 * r], [.82 * r, 1.2 * r], [r, 1.0 * r], [r, 0], [1.35 * r, 0], [1.35 * r, -.3 * r], [0, -.3 * r]], 14, mat, orient(p, dir));
  }
  build(offset) {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s));
    f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.u, 2); f('color', this.c, 3); f('aMat', this.m, 4); f('aMv', this.v, 4);
    const nV = this.p.length / 3; g.setIndex(new THREE.BufferAttribute(nV > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.userData.offset = offset || V(0, 0, 0); return g;
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _nm = new THREE.Matrix3();

function orient(o, dir, ref) { // +Y → dir
  const y = dir.clone().normalize(), r = ref ? ref.clone() : (Math.abs(y.x) < .9 ? X.clone() : Z.clone());
  const x = r.addScaledVector(y, -r.dot(y)).normalize(), z = x.clone().cross(y);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(o);
}
const line = (a, b, step = .02) => { const n = Math.max(1, Math.ceil(a.distanceTo(b) / step)), r = []; for (let i = 0; i <= n; i++) r.push(a.clone().lerp(b, i / n)); return r; };
const spline = (pts, n = 40, closed = false) => new THREE.CatmullRomCurve3(pts, closed, 'centripetal').getSpacedPoints(n);
// 软管：样条 + 拉普拉斯松弛，去掉控制点处的折感；两端各 pin 点固定
function hose(ctrl, n, it = 40, pinA = 2, pinB = 2) { let p = spline(ctrl, n); for (let k = 0; k < it; k++) { const q = p.map(v => v.clone()); for (let i = pinA; i <= n - pinB; i++) q[i].copy(p[i - 1]).add(p[i + 1]).multiplyScalar(.25).addScaledVector(p[i], .5); p = q; } return p; }
function fillet(pts, rad, n = 6, closed = false) { // 折线倒圆角（钢丝折弯）
  const out = [], L = pts.length;
  for (let i = 0; i < L; i++) {
    if (!closed && (i === 0 || i === L - 1)) { out.push(pts[i].clone()); continue; }
    const p = pts[i], a = pts[(i + L - 1) % L], b = pts[(i + 1) % L], da = a.clone().sub(p), db = b.clone().sub(p);
    const r = Math.min(rad, da.length() * .48, db.length() * .48); da.setLength(r).add(p); db.setLength(r).add(p);
    for (let k = 0; k <= n; k++) { const t = k / n, s = 1 - t; out.push(V(0, 0, 0).addScaledVector(da, s * s).addScaledVector(p, 2 * s * t).addScaledVector(db, t * t)); }
  }
  if (closed) out.push(out[0].clone());
  const d = [out[0]]; for (let i = 1; i < out.length; i++) { const g = line(out[i - 1], out[i], .025); for (let k = 1; k < g.length; k++) if (g[k].distanceTo(d[d.length - 1]) > 1e-5) d.push(g[k]); }
  return d;
}
// 沿折线扫掠圆/椭圆截面。r: number | (t)=>number|[ra,rb]；ref 决定截面 a 轴方向
function sweep(pts, r, o = {}) {
  const seg = o.seg || 12, n = pts.length, closed = o.closed, p = [], nr = [], u = [], idx = [];
  const T = pts.map((q, i) => { const a = pts[i === 0 ? (closed ? n - 2 : 0) : i - 1], b = pts[i === n - 1 ? (closed ? 1 : n - 1) : i + 1]; return b.clone().sub(a).normalize(); });
  let A = o.ref ? o.ref.clone() : (Math.abs(T[0].x) < .8 ? X.clone() : Y.clone()); const fr = [];
  for (let i = 0; i < n; i++) { if (o.ref) A = o.ref.clone(); A.addScaledVector(T[i], -A.dot(T[i])).normalize(); fr.push([A.clone(), T[i].clone().cross(A).normalize()]); }
  let s = 0; const S = pts.map((q, i) => (s += i ? q.distanceTo(pts[i - 1]) : 0)), R = S.map((q, i) => { const w = typeof r === 'function' ? r(q / s, i) : r; return Array.isArray(w) ? w : [w, w]; });
  const rm = o.uvR || R[n >> 1][0];
  for (let i = 0; i < n; i++) {
    const j0 = Math.max(0, i - 1), j1 = Math.min(n - 1, i + 1), sl = (R[j1][0] - R[j0][0]) / Math.max(1e-6, S[j1] - S[j0]);
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * TAU, c = Math.cos(a), d = Math.sin(a), [ra, rb] = R[i], [E, F] = fr[i];
      const nx = c / ra, ny = d / rb, nl = Math.hypot(nx, ny);
      p.push(pts[i].x + E.x * c * ra + F.x * d * rb, pts[i].y + E.y * c * ra + F.y * d * rb, pts[i].z + E.z * c * ra + F.z * d * rb);
      nr.push((E.x * nx + F.x * ny) / nl - T[i].x * sl, (E.y * nx + F.y * ny) / nl - T[i].y * sl, (E.z * nx + F.z * ny) / nl - T[i].z * sl);
      u.push(a * rm, S[i]);
      if (i < n - 1 && k < seg) { const q = i * (seg + 1) + k, w = q + seg + 1; idx.push(q, w, q + 1, q + 1, w, w + 1); }
    }
  }
  if (!closed && o.caps !== false) for (const e of [0, n - 1]) { // 微圆端盖
    const sg = e ? 1 : -1, c0 = p.length / 3, [ra, rb] = R[e], [E, F] = fr[e]; const h = Math.min(ra, rb) * (o.dome || .25);
    for (let ring = 0; ring <= 3; ring++) { const f = ring / 3 * PI / 2, q = Math.cos(f), g = Math.sin(f); for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, c = Math.cos(a), d = Math.sin(a);
      const w = pts[e].clone().addScaledVector(E, c * ra * q).addScaledVector(F, d * rb * q).addScaledVector(T[e], sg * h * g); p.push(w.x, w.y, w.z);
      const m = E.clone().multiplyScalar(c * q * .6).addScaledVector(F, d * q * .6).addScaledVector(T[e], sg * (g + .15)).normalize(); nr.push(m.x, m.y, m.z); u.push(c * ra * q, d * rb * q);
      if (ring < 3 && k < seg) { const z = c0 + ring * (seg + 1) + k, y = z + seg + 1; idx.push(z, y, z + 1, z + 1, y, y + 1); } } }
  }
  return { p, n: nr, u, i: idx };
}
// 旋转体，轴 +Y，剖面 [r,y]；大转角自动断开法线
function lathe(prof, seg, crease = .6) {
  const p = [], n = [], u = [], idx = [], L = prof.length, N = [];
  for (let i = 0; i < L - 1; i++) { const dx = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dx, dy) || 1; N.push([dy / l, -dx / l]); }
  let area = 0; for (let i = 0; i < L; i++) { const a = prof[i], b = prof[(i + 1) % L]; area += a[0] * b[1] - b[0] * a[1]; }
  // 开口剖面首尾经轴线闭合；由有向面积确定外法线
  const sg = area >= 0 ? 1 : -1; let s = 0;
  const nAt = (i, j) => { const a = N[i], b = N[j]; if (!b || !a) return a || b; if (a[0] * b[0] + a[1] * b[1] < Math.cos(crease)) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  for (let i = 0; i < L - 1; i++) {
    const n0 = nAt(i, i - 1), n1 = nAt(i, i + 1), l = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]), b = p.length / 3;
    for (const [q, nn, ss] of [[prof[i], n0, s], [prof[i + 1], n1, s + l]]) for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, c = Math.cos(a), d = Math.sin(a); p.push(q[0] * c, q[1], q[0] * d); n.push(nn[0] * c * sg, nn[1] * sg, nn[0] * d * sg); u.push(a * Math.max(prof[i][0], prof[i + 1][0]), ss); }
    for (let k = 0; k < seg; k++) idx.push(b + k, b + k + seg + 1, b + k + 1, b + k + 1, b + k + seg + 1, b + k + seg + 2); s += l;
  }
  return { p, n, u, i: idx };
}
// 参数曲面，光滑法线。f(i/nu, j/nv, out)；flip 反向法线；uv(u,v)->[a,b]
function surf(f, nu, nv, o = {}) {
  const p = [], n = [], u = [], idx = [], q = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), d = V(0, 0, 0), e = 1e-3;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = i / nu, t = j / nv; f(s, t, q); p.push(q.x, q.y, q.z);
    f(Math.min(1, s + e), t, a); f(Math.max(0, s - e), t, b); f(s, Math.min(1, t + e), c); f(s, Math.max(0, t - e), d); a.sub(b); c.sub(d); a.cross(c).normalize(); if (o.flip) a.negate(); n.push(a.x, a.y, a.z);
    const w = o.uv ? o.uv(s, t) : [s, t]; u.push(w[0], w[1]); if (i < nu && j < nv) { const z = i * (nv + 1) + j, y = z + nv + 1; idx.push(z, y, z + 1, z + 1, y, y + 1); } }
  return { p, n, u, i: idx };
}
// 形状 (z,y) 沿 X 挤出，居中于 x
const EXT = new THREE.Matrix4().makeBasis(Z, Y, X.clone().negate());
function extrudeX(shape, th, bevel, curve = 8, crease = .7, o = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: th - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: o.bs || 2, curveSegments: curve });
  g.translate(0, 0, -(th - 2 * bevel) / 2); const h = flatFaces(toCreasedNormals(g, crease)); g.dispose(); return h;
}
// 挤出面（±Z）保持严格平面法线，避免倒角把大平面拉花
function flatFaces(g) { const p = g.attributes.position, n = g.attributes.normal, a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0); for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c).normalize(); if (Math.abs(b.z) > .999) for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 0, Math.sign(b.z)); } return g; }
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const poly = pts => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); return s; };
const circ = (x, y, r, P = THREE.Path) => { const c = new P(); c.absarc(x, y, r, 0, TAU, P === THREE.Path); return c; };

// ───────────────────────────── 车架几何常量（全部由 BIKE 推出）
const HT = V(...BIKE.headTop), BB = V(...BIKE.bb), RA = V(...BIKE.rearAxle), FA = V(...BIKE.frontAxle);
const SD = V(0, -Math.sin(BIKE.headAngle), Math.cos(BIKE.headAngle)), SN = V(0, Math.cos(BIKE.headAngle), Math.sin(BIKE.headAngle)); // 转向轴（向下）/ 其前方法线
const S = (t, n, x = 0) => HT.clone().addScaledVector(SD, t).addScaledVector(SN, n).setX(x);
const fa = FA.clone().sub(HT), FT = fa.dot(SD), FN = fa.dot(SN); // 前轴在转向坐标系的位置（FN = 前叉前倾量）
const SA = 66 * PI / 180, SEATD = V(0, Math.sin(SA), -Math.cos(SA)), seatAt = y => BB.clone().addScaledVector(SEATD, (y - BB.y) / SEATD.y);
const SLUG = seatAt(.558), STOP = seatAt(.584), TTH = S(.045, 0), DTH = S(.112, 0);
const CLX = -.040;                 // 链线
const R_FEND = .2625, HUBF = .0195, FLX = .026, RIMIN = .2035;
const SPK = 28, XR = 3 * TAU / 14; // 3-cross 的切向角

function lug(b, o, dir, r, L0, A, side = X, seg = 72, minor = .55) { // 带双曲尖的套管 + 金线
  const mx = orient(o, dir, side), th = .0012;
  const L = a => { const f = Math.abs(((a / PI) % 1 + 1) % 1 - .5) * 2; /* 0=上下 1=侧 */ const t = Math.max(0, 1 - (1 - f) * 2.1), q = Math.max(0, 1 - f * 2.6); return L0 + A * (t * t * (1.6 - .6 * t)) + A * minor * q * q + A * .1 * Math.cos(a * 8); };
  const rings = [[0, r + th, 0], [.6, r + th, 0], [0, r + th, -.0012], [0, r + th * .72, -.0003], [0, r + .0001, 0]], prev = [];
  const d = surf((s, t, q) => { const i = Math.min(4, Math.round(s * 4)), a = t * TAU, l = L(a), R = rings[i]; const y = i === 0 ? 0 : i === 1 ? l * .5 : l + R[2]; q.set(Math.cos(a) * R[1], y, Math.sin(a) * R[1]); }, 4, seg, { uv: (s, t) => [t * TAU * r, s * L0] });
  // 法线手工给：径向 + 倒角倾斜
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= seg; j++) { const k = (i * (seg + 1) + j) * 3, a = j / seg * TAU, y = i > 2 ? (i - 2) * .55 : 0; d.n[k] = Math.cos(a); d.n[k + 1] = y; d.n[k + 2] = Math.sin(a); }
  b.add(d, CHROME, mx);
  const g = surf((s, t, q) => { const a = t * TAU, R = r + .00028; q.set(Math.cos(a) * R, L(a) + .0002 + s * .0013, Math.sin(a) * R); }, 1, seg);
  for (let i = 0; i <= 1; i++) for (let j = 0; j <= seg; j++) { const k = (i * (seg + 1) + j) * 3, a = j / seg * TAU; d.n; g.n[k] = Math.cos(a); g.n[k + 1] = 0; g.n[k + 2] = Math.sin(a); }
  b.add(g, GOLD, mx);
}

// ───────────────────────────── 车架（静止组）
function buildFrame(paint, parts, hi) {
  const sg = hi ? 28 : 14;
  paint.rod(seatAt(.255), STOP, .0132, PAINT, { seg: sg, caps: false });
  paint.rod(SLUG, TTH, .0125, PAINT, { seg: sg, caps: false });
  paint.rod(BB, DTH, .0145, PAINT, { seg: sg, caps: false });
  paint.rod(S(.012, 0), S(.150, 0), .0172, PAINT, { seg: sg, caps: false });
  // 头管套管
  const ttd = SLUG.clone().sub(TTH).normalize(), dtd = BB.clone().sub(DTH).normalize();
  lug(parts, S(.045, 0), SD, .0172, .012, .014, X, 72, -.35); lug(parts, S(.045, 0), SD.clone().negate(), .0172, .024, .002);
  lug(parts, S(.112, 0), SD, .0172, .028, .002); lug(parts, S(.112, 0), SD.clone().negate(), .0172, .012, .014, X, 72, -.35);
  lug(parts, TTH, ttd, .0125, .036, .026); lug(parts, DTH, dtd, .0145, .042, .028);
  // 座管套管
  lug(parts, SLUG, SEATD.clone().negate(), .0132, .016, .026); lug(parts, SLUG, SEATD, .0132, .026, .001);
  lug(parts, SLUG, ttd.clone().negate(), .0125, .032, .026);
  // 五通
  const bbm = orient(BB, X);
  parts.lathe([[.0165, -.0305], [.0205, -.0305], [.0212, -.0295], [.0212, .0295], [.0205, .0305], [.0165, .0305]], 40, CHROME, bbm);
  for (const s of [1, -1]) { parts.lathe([[0, .0], [.0085, 0], [.0085, .0105], [.016, .0105], [.0178, .009], [.0178, 0], [.0178, -.004]], 36, SATIN, orient(BB.clone().setX(s * .028), V(s, 0, 0)));
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; parts.lathe([[0, 0], [.0011, 0], [.0013, -.0006]], 8, DARK, orient(V(s * .0386, BB.y + Math.cos(a) * .0135, BB.z + Math.sin(a) * .0135), V(s, 0, 0))); } }
  lug(parts, BB, SEATD, .0132, .034, .022); lug(parts, BB, dtd.clone().negate(), .0145, .036, .026);
  // 后叉
  const ssTop = SLUG.clone().addScaledVector(SEATD, .004);
  for (const s of [1, -1]) {
    const cs = spline([V(s * .017, .2455, .322), V(s * .0285, .246, .285), V(s * .0328, .2465, .245), V(s * .036, .247, .19), V(s * .0455, .2485, .09), V(s * .0505, .2495, .026)], 30);
    paint.sweep(cs, t => [lerp3(.0078, .0070, .0052, t), lerp3(.0098, .0085, .0054, t)], PAINT, { seg: hi ? 20 : 12, ref: X, dome: 1.2 });
    lug(parts, V(s * .015, .2455, .328), V(s * .32, .02, -1).normalize(), .0092, .024, .012, X, 48);
    const a = V(s * .0505, .264, .0045), b = ssTop.clone().setX(s * .0195), m1 = a.clone().lerp(b, .35).setX(s * .0425), m2 = a.clone().lerp(b, .72).setX(s * .0335);
    paint.sweep(spline([a, m1, m2, b], 30), t => .0052 + .0018 * Math.sin(PI * Math.min(1, t * .9 + .1)), PAINT, { seg: hi ? 18 : 10, caps: true });
    // 后上叉顶端的凹面装饰帽
    const sd = b.clone().sub(m2).normalize(); parts.sweep([b.clone().addScaledVector(sd, -.022), b.clone().addScaledVector(sd, -.012), b.clone().addScaledVector(sd, .004), b.clone().addScaledVector(sd, .012)], (t, i) => [.0067, .0074, .0072, .003][i], CHROME, { seg: 20, dome: .8 });
    parts.sweep([b.clone().addScaledVector(sd, -.0234), b.clone().addScaledVector(sd, -.022)], .00695, GOLD, { seg: 20, caps: false });
    // 勾爪：镀铬片 + 开槽 + 挡泥板孔
    const dsh = poly(fillet2([[-.013, -.013], [.008, -.012], [.034, -.006], [.034, .005], [.014, .009], [.0125, .024], [-.001, .024], [-.007, .011], [-.0135, .004]], .005)); dsh.holes.push(circ(-.0065, -.0072, .002));
    parts.geo(extrudeX(dsh, .0036, .0006), CHROME, at(s * .0505, .25, 0).multiply(EXT));
    wingnut(parts, V(s * .0525, .25, 0), s);
    // 后挡泥板撑杆
    for (const [al, ey] of [[2.42, .004], [3.32, -.007]]) { const c = Math.cos(al), d = Math.sin(al), r = .2495; const e = V(s * .0238, .25 + d * r, c * r);
      parts.sweep(fillet([V(s * .0555, .25 - .0072 + ey * .4, -.0065), V(s * .0545, .25 + d * .05, c * .05), V(s * .034, .25 + d * .226, c * .226), e], .02), .0016, CHROME, { seg: 8 });
      parts.lathe([[0, .003], [.0022, .003], [.0034, .0018], [.0034, 0], [.0044, 0], [.0044, -.001]], 12, CHROME, orient(e.clone().setX(s * .0245), V(s, 0, 0))); }
    parts.bolt(V(s * .0532, .2428, -.0065), V(s, 0, 0), .0023);
  }
  // 后刹桥 / 下叉桥
  const ssd = V(0, SLUG.y - .264, SLUG.z).normalize(), RO = RA.clone().addScaledVector(ssd, .2745);
  paint.rod(V(-.034, RO.y, RO.z), V(.034, RO.y, RO.z), .0048, PAINT, { seg: 14 });
  parts.rod(V(-.031, .2465, .2735), V(.031, .2465, .2735), .0042, CHROME, { seg: 12 });
  // 挡泥板
  fender(parts, RA, -.10, 3.62, hi); parts.bolt(V(0, .25 + .2635 * Math.sin(PI / 2 - .53), .2635 * Math.cos(PI / 2 - .53)), V(0, .86, .5), .0028);
  // 头碗
  const ring = [[.0125, 0], [.0186, 0], [.0196, .0012], [.0196, .0042], [.0182, .0062], [.0182, .0074], [.0204, .0084], [.0204, .0112], [.0188, .013], [.0125, .013]];
  parts.lathe(ring, 40, CHROME, orient(S(.0125, 0), SD.clone().negate())); parts.lathe(ring, 40, CHROME, orient(S(.1495, 0), SD));
  // 座管夹 + 座杆 + 鞍座
  parts.lathe([[.0134, 0], [.0162, 0], [.0166, .001], [.0166, .009], [.0158, .0102], [.0106, .0102]], 32, CHROME, orient(STOP.clone().addScaledVector(SEATD, -.008), SEATD));
  parts.lathe([[0, -.012], [.0042, -.012], [.0047, -.011], [.0047, .011], [.0042, .012], [0, .012]], 16, CHROME, orient(STOP.clone().addScaledVector(SEATD, -.0035).add(V(0, -.006, -.0165)), X)); 
  parts.bolt(STOP.clone().addScaledVector(SEATD, -.0035).add(V(.012, -.006, -.0165)), X, .0032);
  const CL = V(0, .6065, .1655); parts.rod(STOP, V(0, .604, .1702), .0106, ALU, { seg: 24 });
  saddle(parts, CL, hi);
  // 打气筒：挂在上管下方
  const up = TTH.clone().sub(SLUG).normalize(), dn = V(0, -up.z, up.y), p0 = SLUG.clone().addScaledVector(up, .070).addScaledVector(dn, .0245), pl = .335, pp = l => p0.clone().addScaledVector(up, l);
  paint.rod(pp(.05), pp(pl - .055), .0082, PAINT, { seg: 20 });
  parts.lathe([[0, -.004], [.0035, -.004], [.0045, -.001], [.0085, .0005], [.0088, .003], [.0088, .046], [.0094, .047], [.0094, .053], [.0084, .054]], 24, CHROME, orient(pp(0), up));
  parts.lathe([[.0084, -.002], [.0094, -.001], [.0094, .004], [.0090, .005], [.0086, .042], [.0072, .05], [.0045, .056], [0, .057]], 24, CHROME, orient(pp(pl - .057), up));
  for (const l of [.045, pl - .062]) parts.lathe([[.0083, 0], [.0087, .0002], [.0087, .0012], [.0083, .0014]], 24, GOLD, orient(pp(l + .008), up));
  for (const l of [.075, pl - .085]) { const q = pp(l); parts.box(.007, .012, .010, .002, CHROME, orient(q.clone().addScaledVector(dn, -.0105), dn.clone().negate())); parts.lathe([[.0083, -.004], [.0093, -.0035], [.0093, .0035], [.0083, .004]], 24, CHROME, orient(q, up)); }
  // 尾灯（后挡泥板上）
  { const al = 2.62, d = V(0, Math.sin(al), Math.cos(al)), o = RA.clone().addScaledVector(d, .264), bk = V(0, .10, -1).normalize();
    parts.lathe([[0, 0], [.011, 0], [.012, .001], [.009, .004], [.0055, .010], [.0055, .014]], 24, CHROME, orient(o, d));
    const c = o.clone().addScaledVector(d, .0185), mx = orient(c, bk);
    parts.lathe([[0, -.019], [.0045, -.0185], [.009, -.015], [.0122, -.008], [.0136, 0], [.0142, .0008], [.0142, .0032], [.0130, .0040]], 32, CHROME, mx);
    const g = lathe([[.0130, .0030], [.0118, .0062], [.0085, .0088], [.0045, .0102], [0, .0106]], 32); planarUV(g); parts.add(g, TAIL, mx); }
  // 上管背面走线：右刹车把 → 上管 → 后夹器（前段随转向变形）
  const top = up.clone().cross(X).multiplyScalar(-1); if (top.y < 0) top.negate();
  const lt = l => SLUG.clone().addScaledVector(up, l).addScaledVector(top, .0152), LL = SLUG.distanceTo(TTH);
  const hs = leverPt(-1), hr = [hs.out, hs.out.clone().addScaledVector(hs.dir, .030), V(-.090, .800, .742), V(-.036, .765, .757), V(-.026, .705, .715), V(-.0225, .655, .664), V(-.011, .634, .632), lt(LL - .062), lt(LL - .10), lt(LL - .15)];
  const nh = 64, hp = hose(hr, nh, 60, 3, 5); let sgm = 12;
  parts.move = (p, k) => { const i = Math.min(nh, Math.floor(k / (sgm + 1))) / nh; return [1 - smooth(.18, .74, i), 0, 0, 2]; };
  parts.sweep(hp, .0026, CABLE, { seg: sgm }); parts.move = null;
  const yk = caliper(parts, RO, ssd.clone().negate(), V(0, ssd.z, -ssd.y), .0665, .016);
  const hx = lt(.030), hang = SLUG.clone().addScaledVector(SEATD, .012).add(V(0, .004, -.0205));
  parts.sweep(spline([lt(LL - .148), lt(LL * .5), lt(.09), lt(.045).add(V(.004, .001, 0)), V(.0195, SLUG.y + .022, SLUG.z + .004), V(.014, hang.y + .008, hang.z + .006), hang.clone().add(V(0, .003, 0))], 46), .0026, CABLE, { seg: 12 });
  for (const l of [.10, .24, .37]) { const q = SLUG.clone().addScaledVector(up, l); parts.lathe([[.0126, -.003], [.0133, -.0028], [.0133, .0028], [.0126, .003]], 28, CHROME, orient(q, up)); parts.lathe([[.0026, -.0035], [.0036, -.003], [.0036, .003], [.0026, .0035]], 14, CHROME, orient(lt(l), up)); }
  parts.box(.010, .004, .022, .0015, CHROME, orient(hang.clone().add(V(0, -.003, .006)), V(0, 1, .1))); parts.lathe([[.0008, -.008], [.0034, -.007], [.0036, 0], [.0036, .004], [.0028, .005]], 14, BRASS, orient(hang, V(0, 1, .15)));
  parts.rod(hang, yk, .0008, STEEL, { seg: 6 });
}
const lerp3 = (a, b, c, t) => t < .5 ? a + (b - a) * t * 2 : b + (c - b) * (t - .5) * 2;
function fillet2(pts, r) { return fillet(pts.map(p => V(p[0], p[1], 0)), r, 5, true).slice(0, -1).map(p => [p.x, p.y]); }
function planarUV(g) { for (let k = 0; k < g.p.length / 3; k++) { g.u[k * 2] = g.p[k * 3]; g.u[k * 2 + 1] = g.p[k * 3 + 2]; } }

function wingnut(b, o, s) {
  const mx = orient(o, V(s, 0, 0), Y);
  b.lathe([[0, .0125], [.0026, .0125], [.0032, .0118], [.0032, .009], [.0052, .008], [.0066, .003], [.0085, .002], [.0085, 0], [.0078, -.001], [0, -.001]], 24, CHROME, mx);
  for (const k of [1, -1]) { const w = sweep(spline([V(k * .003, .005, 0), V(k * .008, .0075, 0), V(k * .013, .0118, 0), V(k * .0165, .0135, 0)], 10), t => [.0017, .0028 + .0026 * Math.sin(PI * (.15 + t * .75))], { seg: 12, ref: Y, dome: .8 }); b.add(w, CHROME, mx); }
}
// 锤纹挡泥板：a0→a1 自前向上向后（弧度，0=+Z）
function fender(b, c, a0, a1, hi) {
  const nu = hi ? 88 : 48, W = .0245, ph = 1.25, prof = (t, off, q, a) => { const f = (t * 2 - 1) * ph, w = W * (1 - .10 * smooth(.35, -.05, a)) - off * .6, r = R_FEND - off - .0145 * (1 - Math.cos(f)) / (1 - Math.cos(ph)); q.set(w * Math.sin(f) / Math.sin(ph), r, 0); };
  const f = off => (s, t, q) => { const a = a0 + (a1 - a0) * s; prof(t, off, q, a); const r = q.y; q.y = c.y + r * Math.sin(a); q.z = c.z + r * Math.cos(a); q.x += c.x; };
  const uv = (s, t) => [(a1 - a0) * s * R_FEND, (t - .5) * .058];
  const o = surf(f(0), nu, 18, { uv }), n = surf(f(.0009), nu, 14, { uv, flip: true });
  // 法线方向校正：外层朝外
  const fix = (d, sg) => { let s = 0; const k = (((nu >> 1) * ((d.p.length / 3) / (nu + 1))) + (((d.p.length / 3) / (nu + 1)) >> 1) | 0) * 3; s = (d.p[k + 1] - c.y) * d.n[k + 1] + (d.p[k + 2] - c.z) * d.n[k + 2]; if (s * sg < 0) for (let i = 0; i < d.n.length; i++) d.n[i] *= -1; };
  fix(o, 1); fix(n, -1); b.add(o, FENDER); b.add(n, { ...SATIN, c: SATIN.c.clone().multiplyScalar(.6), r: .5 });
  const q = V(0, 0, 0); for (const t of [0, 1]) { const pts = []; for (let i = 0; i <= nu; i++) { f(.0004)(i / nu, t, q); pts.push(q.clone()); } b.sweep(pts, .0013, CHROME, { seg: 8 }); }
  for (const s of [0, 1]) { const pts = []; for (let i = 0; i <= 18; i++) { f(.0004)(s, i / 18, q); pts.push(q.clone()); } b.sweep(pts, .0012, CHROME, { seg: 8 }); }
}
// 中拉夹器（Mafac 式）：O=叉肩/桥中心，t 向下（朝轮心），n 朝外；返回跨接线的轭位置
function caliper(b, O, t, n, padT, off) {
  const P = (x, dt, dn) => O.clone().addScaledVector(t, dt).addScaledVector(n, dn).setX(x), N0 = off + .004;
  b.bolt(P(0, 0, N0 + .006), n, .004); b.rod(P(0, 0, 0), P(0, 0, N0 + .006), .003, STEEL, { seg: 10 });
  b.sweep(spline([P(-.0335, .006, N0), P(-.024, -.004, N0), P(0, -.0075, N0), P(.024, -.004, N0), P(.0335, .006, N0)], 24), t => [.0025, .0055 + .002 * Math.cos((t - .5) * PI)], ALU, { seg: 14, ref: n });
  const yk = P(0, -.052, N0 + .004);
  for (const s of [1, -1]) {
    const pv = P(s * .0325, .005, N0 + .006), D = padT - .005; // 捏刹：下臂向内 1.8mm，上臂向外上
    b.move = p => { const l = _c.copy(p).sub(pv).dot(t); return [-s * .0022 * l / D, 0, 0, 0]; };
    b.sweep(spline([P(s * .0225, -.030, N0 + .006), P(s * .0285, -.016, N0 + .007), pv, P(s * .0355, .028, N0 + .006), P(s * .0335, padT - .002, N0 + .003)], 26), t => [.0026, .0046 + .0012 * Math.cos((t - .45) * PI)], ALU, { seg: 14, ref: n, dome: .6 });
    b.lathe([[0, .0062], [.0022, .0062], [.0024, .0052], [.0046, .0048], [.0056, .003], [.0056, -.004], [0, -.004]], 18, CHROME, orient(pv, n));
    // 刹车块：皮座 + 橡胶
    const pc = P(s * .0205, padT, off * .3), tang = n.clone(); b.box(.0062, .0088, .030, .0018, BLACK, orient(pc, t.clone().negate(), X)); b.box(.0045, .0106, .033, .0014, SATIN, orient(pc.clone().add(V(s * .0045, 0, 0)), t.clone().negate(), X));
    b.lathe([[0, .010], [.0022, .010], [.0036, .009], [.0036, .004], [.0022, .003], [.0022, -.012]], 12, CHROME, orient(P(s * .0335, padT, N0 + .002).setX(s * .034), V(s, 0, 0)));
    b.move = null; b.rod(P(s * .0225, -.030, N0 + .006), yk, .0008, STEEL, { seg: 6 }); b.ball(P(s * .0225, -.030, N0 + .0085), .0028, BRASS, 10);
  }
  b.lathe([[0, -.005], [.004, -.005], [.0052, -.003], [.0052, .002], [.003, .005], [.0009, .006]], 14, BRASS, orient(yk, t.clone().negate())); return yk;
}
const _c = V(0, 0, 0);

// ───────────────────────────── 鞍座
function saddle(b, CL, hi) {
  const [, SY, SZ] = BIKE.saddle, W = new THREE.CatmullRomCurve3([[0, .046], [.05, .061], [.14, .0675], [.28, .060], [.42, .043], [.58, .0275], [.78, .0195], [.93, .0160], [1, .0085]].map(p => V(p[0], p[1], 0))), wq = V(0, 0, 0);
  const wt = []; for (let i = 0; i <= 400; i++) { W.getPoint(i / 400, wq); wt.push([wq.x, wq.y]); }
  const w = s => { let i = 0; while (i < 399 && wt[i + 1][0] < s) i++; const a = wt[i], c = wt[i + 1], t = clamp((s - a[0]) / Math.max(1e-6, c[0] - a[0]), 0, 1); return a[1] + (c[1] - a[1]) * t; };
  const len = .212, f = off => (s, t, q) => {
    const ph = (t * 2 - 1), ww = w(s) - off, z = SZ - .103 + len * s + off * (s < .5 ? 1 : -1) * .6;
    const top = SY + .0065 * Math.pow(Math.abs(s - .486) / .486, 2) - .020 * Math.pow(Math.max(0, 1 - s / .085), 2) - .013 * Math.pow(Math.max(0, (s - .93) / .07), 2);
    const sk = (.027 - .006 * smooth(.3, .7, s) - .004 * smooth(.1, 0, s)) * (s > .5 ? 1 : 1), a = Math.abs(ph), c = Math.sin(Math.min(1, a) * PI / 2);
    q.set(Math.sign(ph) * ww * Math.pow(c, .92), top - off - sk * Math.pow(a, 3.2) - .002 * a * a, z);
  };
  const nu = hi ? 56 : 30, nv = hi ? 36 : 20, uv = (s, t) => [(t - .5) * .16, (s - .486) * len];
  const o = surf(f(0), nu, nv, { uv }), i = surf(f(.0038), nu, nv, { uv }), mid = (nu >> 1) * (nv + 1) + (nv >> 1), sg = o.n[mid * 3 + 1] > 0 ? 1 : -1;
  for (let k = 0; k < o.n.length; k++) { o.n[k] *= sg; i.n[k] *= -sg; } b.add(o, SADDLE); b.add(i, LUNDER);
  const q = V(0, 0, 0), e = [], g = f(.0019); for (let k = 0; k <= nu; k++) { g(k / nu, 0, q); e.push(q.clone()); } for (let k = 1; k <= nv; k++) { g(1, k / nv, q); e.push(q.clone()); } for (let k = nu - 1; k >= 0; k--) { g(k / nu, 1, q); e.push(q.clone()); } for (let k = nv - 1; k >= 0; k--) { g(0, k / nv, q); e.push(q.clone()); }
  b.sweep(e, .0022, { ...LEATHER, c: LEATHER.c.clone().multiplyScalar(.6) }, { seg: 8, closed: true, ref: Y.clone().add(V(.01, 0, .02)) });
  // 铜铆钉
  const h = f(0), q1 = V(0, 0, 0), q2 = V(0, 0, 0), rv = (s, t, r) => { h(s, t, q); h(s + .01, t, q1); h(s, t + .01, q2); const n = q1.sub(q).cross(q2.sub(q)).normalize(); if (n.y < 0) n.negate(); b.lathe([[0, r * .42], [r * .45, r * .38], [r * .8, r * .24], [r, .0002], [r, -.0006]], 18, COPPER, orient(q, n)); };
  for (const t of [.10, .26, .5, .74, .90]) rv(.045, t, .0044); for (const t of [.2, .5, .8]) rv(.965, t, .0026);
  // 钢骨 + 弹簧
  const rc = []; for (let k = -8; k <= 8; k++) { const a = k / 8; rc.push(V(a * .052, .6345 - .014 * a * a, SZ - .0905 + .012 * a * a)); }
  b.sweep(rc, [.0045, .0024], CHROME, { seg: 12, ref: Y }); 
  for (const s of [1, -1]) {
    const sx = s * .037, sz = SZ - .072, y0 = .5965, y1 = .6305, hx = [], T = 4.25; for (let k = 0; k <= 96; k++) { const t = k / 96, a = t * T * TAU * s; const rr = .0112 * (1 - .12 * Math.pow(Math.abs(t * 2 - 1), 6)); hx.push(V(sx + Math.cos(a) * rr, y0 + (y1 - y0) * t, sz + Math.sin(a) * rr)); }
    b.sweep(hx, .0019, CHROME, { seg: 9 });
    b.lathe([[0, -.0045], [.0055, -.0045], [.0062, -.003], [.0126, -.0026], [.0134, -.0016], [.0134, .0004], [.012, .001], [0, .001]], 24, CHROME, orient(V(sx, y0 - .002, sz), Y)); b.lathe([[0, 0], [.013, 0], [.0134, .001], [.0134, .003], [0, .004]], 24, CHROME, orient(V(sx, y1 + .001, sz), Y));
    b.sweep(spline([V(s * .007, .6335, SZ + .092), V(s * .0115, .624, SZ + .080), V(s * .0185, .613, CL.z + .018), V(s * .0200, .6095, CL.z), V(s * .0235, .6075, CL.z - .03), V(s * .034, .600, sz + .022), V(sx, .5955, sz + .002)], 34), .0032, CHROME, { seg: 12 });
    b.lathe([[0, .0085], [.003, .0085], [.0055, .0075], [.0095, .0062], [.0115, .004], [.0115, -.004], [.0095, -.0062], [0, -.0062]], 24, ALU, orient(V(s * .0200, CL.y + .003, CL.z), V(s, 0, 0)));
    b.lathe([[0, .004], [.0034, .004], [.0046, .0034], [.0046, 0]], 6, CHROME, orient(V(s * .0285, CL.y + .003, CL.z), V(s, 0, 0)));
  }
  b.lathe([[0, -.018], [.0105, -.018], [.0115, -.016], [.0118, 0], [.0115, .016], [.0105, .018], [0, .018]], 24, ALU, orient(V(0, CL.y + .002, CL.z), X));
  b.box(.022, .010, .008, .002, CHROME, at(0, .6325, SZ + .093)); b.rod(V(0, .628, SZ + .098), V(0, .6245, SZ + .072), .0022, STEEL, { seg: 10 });
}

// ───────────────────────────── 车把系
const GA = 28 * PI / 180;
function leverPt(s) { const G = V(s * BIKE.gripX, BIKE.grip[1], BIKE.grip[2]), e = V(s * Math.cos(GA), 0, -Math.sin(GA)), f = V(s * Math.sin(GA), 0, Math.cos(GA));
  const at = (a, b, c) => G.clone().addScaledVector(e, a).addScaledVector(f, b).add(V(0, c, 0)); return { G, e, f, at, out: at(-.082, .0185, -.002), dir: e.clone().negate().addScaledVector(f, .55).normalize() }; }
function buildSteer(paint, parts, hi) {
  // 前叉
  const cr = S(.1785, 0);
  for (const s of [1, -1]) {
    const pts = []; const n = 34; for (let i = 0; i <= n; i++) { const u = i / n, t = .176 + (FT - .010 - .176) * u, k = Math.max(0, (u - .42) / .58), q = (FN - .001) * Math.pow(k, 2.15); pts.push(S(t, q, s * (.0335 + (.0465 - .0335) * Math.pow(u, 1.3)))); }
    paint.sweep(pts, t => { const q = smooth(.1, 1, t); return [.0078 - .0030 * q, .0108 - .0060 * q]; }, PAINT, { seg: hi ? 22 : 12, ref: X });
    lug(parts, S(.172, 0, s * .0335), SD, .0095, .020, .020, X, 48);
    const e = FA.clone().setX(s * .0465), dsh = poly(fillet2([[-.011, -.010], [.010, -.0115], [.0125, .002], [.006, .012], [-.004, .024], [-.014, .023], [-.0095, .008]], .004)); dsh.holes.push(circ(.0062, -.0052, .0018));
    parts.geo(extrudeX(dsh, .0036, .0006), CHROME, at(e.x, e.y, e.z).multiply(EXT)); wingnut(parts, V(s * .0485, FA.y, FA.z), s);
  }
  // 平顶叉肩
  parts.geo(extrudeX(poly(fillet2([[-.0425, -.0075], [.0425, -.0075], [.0425, .0065], [.024, .0105], [-.024, .0105], [-.0425, .0065]], .004)), .0245, .0022, 6), CHROME, new THREE.Matrix4().makeBasis(X, SD.clone().negate(), SN).setPosition(cr).multiply(at(0, 0, 0)));
  parts.rod(S(.150, 0), S(.18, 0), .0125, STEEL, { seg: 20 });
  fender(parts, FA, .62, 3.62, hi);
  // 挡泥板撑杆 + 皮挡水片
  for (const s of [1, -1]) { const al = 3.32, c = Math.cos(al), d = Math.sin(al); const e = V(s * .0238, FA.y + d * .2495, FA.z + c * .2495);
    parts.sweep(fillet([V(s * .0512, FA.y - .0052, FA.z + .006), V(s * .0510, FA.y + d * .05, FA.z + c * .05), V(s * .034, FA.y + d * .226, FA.z + c * .226), e], .02), .0016, CHROME, { seg: 8 });
    parts.lathe([[0, .003], [.0022, .003], [.0034, .0018], [.0034, 0], [.0044, 0], [.0044, -.001]], 12, CHROME, orient(e.clone().setX(s * .0245), V(s, 0, 0))); parts.bolt(V(s * .0488, FA.y - .0052, FA.z + .0062), V(s, 0, 0), .0021); }
  { const a = 3.60, r = .2632, o = V(0, FA.y + r * Math.sin(a), FA.z + r * Math.cos(a)), dn = V(0, -Math.cos(a) * -1 * -1, 0); dn.set(0, Math.cos(a), -Math.sin(a)).normalize(); const ou = V(0, Math.sin(a), Math.cos(a));
    const fl = (off, flip) => surf((s, t, q) => { const w = .0215 + .011 * smooth(0, 1, s), k = t * 2 - 1; q.copy(o).addScaledVector(dn, -.014 + s * .062).addScaledVector(ou, off + .0012 - .010 * k * k * (1 - s * .7) - .008 * s * s); q.x = k * w * (1 - .10 * Math.pow(s, 8)); }, 14, 14, { uv: (s, t) => [t * .06, s * .06] });
    const A = fl(0), B2 = fl(-.0022), z = (7 * 15 + 7) * 3, sg = (A.n[z + 1] * ou.y + A.n[z + 2] * ou.z) > 0 ? 1 : -1; for (let i = 0; i < A.n.length; i++) { A.n[i] *= sg; B2.n[i] *= -sg; } parts.add(A, LEATHER); parts.add(B2, LUNDER);
    const rim = []; for (let k = 0; k <= 14; k++) rim.push(V(...A.p.slice(k * 15 * 3, k * 15 * 3 + 3))); for (let k = 1; k <= 14; k++) rim.push(V(...A.p.slice((14 * 15 + k) * 3, (14 * 15 + k) * 3 + 3))); for (let k = 13; k >= 0; k--) rim.push(V(...A.p.slice((k * 15 + 14) * 3, (k * 15 + 14) * 3 + 3))); parts.sweep(rim.map(p => p.addScaledVector(ou, -.0011)), .0012, { ...LEATHER, c: LEATHER.c.clone().multiplyScalar(.5) }, { seg: 6 });
    for (const x of [-.011, .011]) parts.lathe([[0, .0014], [.002, .0012], [.0032, .0002], [.0032, -.001]], 14, COPPER, orient(o.clone().addScaledVector(ou, .0008 - .0026).addScaledVector(dn, -.007).setX(x), ou)); }
  // 把立（鹅颈）
  const up = SD.clone().negate(), sB = S(-.002, 0), CP = V(0, .788, .672), kn = S(-.137, 0);
  parts.lathe([[.0112, 0], [.0178, 0], [.0186, .001], [.0186, .0075], [.0172, .0088], [.0112, .0088]], 6 * 6, CHROME, orient(sB, up));
  parts.sweep(fillet([S(-.004, 0), kn, CP], .022, 12), t => .0110 - .0012 * smooth(.6, 1, t), ALU, { seg: hi ? 28 : 16, dome: .2 });
  parts.lathe([[0, .0035], [.0035, .0035], [.0037, .0055], [.0058, .006], [.007, .0045], [.007, 0], [.0095, -.001], [.0095, -.004]], 24, CHROME, orient(kn.clone().addScaledVector(up, .0045).add(V(0, 0, .005)), up));
  parts.lathe([[.0118, -.0185], [.0152, -.0185], [.0162, -.0172], [.0166, 0], [.0162, .0172], [.0152, .0185], [.0118, .0185]], 36, ALU, orient(CP, X)); parts.box(.013, .012, .012, .002, ALU, at(0, CP.y - .017, CP.z + .003)); parts.bolt(V(.0065, CP.y - .0175, CP.z + .003), X, .0032);
  // 把
  const L = leverPt(1), bp = [V(0, .788, .672), V(.030, .788, .672), V(.075, .7885, .6765), V(.128, .794, .6775), L.at(-.062, 0, -.0012), L.at(-.046, 0, 0), L.at(0, 0, 0), L.at(.050, 0, 0)];
  const bar = bp.slice(1).reverse().map(p => V(-p.x, p.y, p.z)).concat(bp); parts.sweep(spline(bar, 110), t => .0104 + .0013 * smooth(.09, .05, Math.abs(t - .5)), CHROME, { seg: hi ? 24 : 14 });
  for (const s of [1, -1]) {
    const l = leverPt(s), mg = orient(l.G, l.e, Y);
    // 软木把套（微鼓）+ 皮质收口 + 铝端塞
    const pr = [[.0104, -.0515], [.0138, -.0515]]; for (let k = 0; k <= 14; k++) { const t = k / 14; pr.push([.0142 + .0018 * Math.sin(PI * t) - .0007 * Math.cos(PI * t * 2) * 0, -.0505 + .094 * t]); } pr.push([.0138, .0445]); pr.push([.0104, .0445]);
    parts.lathe(pr, hi ? 36 : 20, CORK, mg);
    parts.lathe([[.0106, -.058], [.0146, -.058], [.0154, -.057], [.0154, -.0505], [.0146, -.0495], [.0138, -.0495]], 32, LEATHER, mg); parts.lathe([[.0138, .0425], [.0146, .0425], [.0155, .0435], [.0155, .049], [.0146, .050], [.0104, .050]], 32, LEATHER, mg);
    parts.lathe([[.0135, .050], [.0135, .0515], [.0115, .0535], [.006, .0545], [.0055, .0538], [0, .0538]], 28, BRASS, mg);
    // 刹车把：夹环、座、杆
    parts.lathe([[.0106, -.075], [.0132, -.075], [.0138, -.074], [.0138, -.064], [.0132, -.063], [.0106, -.063]], 28, CHROME, mg);
    const pvt = l.at(-.069, .0185, -.002); parts.box(.013, .012, .022, .003, ALU, new THREE.Matrix4().makeBasis(l.f, Y, l.e.clone().multiplyScalar(s)).setPosition(pvt), 3); parts.bolt(pvt.clone().add(V(0, .006, 0)), Y, .0028);
    parts.move = p => { const d = Math.max(0, _c.copy(p).sub(pvt).dot(l.e)); return [-l.f.x * d * .16, 0, -l.f.z * d * .16, 0]; };
    const lp = spline([l.at(-.066, .0205, -.003), l.at(-.05, .029, -.005), l.at(-.024, .0355, -.008), l.at(.016, .0365, -.010), l.at(.046, .0385, -.009), l.at(.058, .0425, -.009)], 34);
    parts.sweep(lp, t => [.0022 + .0004 * Math.cos(t * 6), .0040 + .0016 * Math.sin(PI * clamp(t * 1.1, 0, 1))], ALU, { seg: 16, ref: Z.clone().multiplyScalar(1).addScaledVector(X, s * .53).normalize() }); parts.ball(l.at(.0585, .043, -.009), .0052, ALU, 18); parts.move = null;
    parts.lathe([[.0027, .0], [.0040, .001], [.0040, .006], [.0034, .008], [.0034, .012], [.0027, .0125]], 16, BRASS, orient(l.out.clone().addScaledVector(l.dir, -.004), l.dir));
  }
  // 前刹走线 + 头碗吊线座
  const hg = S(-.004, .0355), hb = S(-.004, .010); parts.box(.012, .0032, .034, .0014, CHROME, orient(hg.clone().lerp(hb, .42), up, X)); parts.lathe([[.0008, -.007], [.0034, -.006], [.0036, .001], [.0036, .005], [.0028, .006]], 14, BRASS, orient(hg, up));
  parts.sweep(hose([L.out, L.out.clone().addScaledVector(L.dir, .030), V(.085, .812, .744), V(.040, .803, .752), V(.010, .760, .735), hg.clone().addScaledVector(up, .030).addScaledVector(SN, .004), hg.clone().addScaledVector(up, .004)], 64, 50, 3, 3), .0026, CABLE, { seg: 12 });
  const yk = caliper(parts, S(.1785, 0), SD, SN, .0675, .0165); parts.rod(hg, yk, .0008, STEEL, { seg: 6 });
  rack(parts, hi); bell(parts, hi); headlamp(parts, hi);
  // 前灯导线
}
const RK = { y: .5490, z0: .752, z1: .935, w: .072 };
function rack(b, hi) {
  const { y, z0, z1, w } = RK, r = .0030;
  b.sweep(fillet([V(-w, y, z0), V(w, y, z0), V(w, y, z1), V(-w, y, z1)], .022, 8, true), r, CHROME, { seg: 12, closed: true, ref: Y });
  for (const x of [-.045, -.0225, 0, .0225, .045]) b.sweep(fillet([V(x, y - .0045, z0 - .001), V(x, y + .0008, z0 + .010), V(x, y + .0008, z1 - .010), V(x, y - .0045, z1 + .001)], .008), .0019, CHROME, { seg: 8 });
  for (const z of [z0 + .055, z1 - .055]) b.rod(V(-w, y - .0032, z), V(w, y - .0032, z), .0022, CHROME, { seg: 8 });
  // 后挡弓
  b.sweep(fillet([V(-.052, y, z0 + .002), V(-.050, y + .052, z0 - .012), V(.050, y + .052, z0 - .012), V(.052, y, z0 + .002)], .024, 8), .0028, CHROME, { seg: 12 }); b.rod(V(-.0508, y + .027, z0 - .0052), V(.0508, y + .027, z0 - .0052), .0018, CHROME, { seg: 8 });
  for (const s of [1, -1]) { // 撑杆到前勾爪
    b.sweep(fillet([V(s * w, y - .002, z0 + .100), V(s * (w + .001), y - .03, z0 + .101), V(s * .0555, FA.y + .03, FA.z + .003), V(s * .0508, FA.y + .013, FA.z - .001)], .02), .0027, CHROME, { seg: 10 });
    b.bolt(V(s * .0525, FA.y + .014, FA.z - .001), V(s, 0, 0), .0026); b.ball(V(s * w, y - .002, z0 + .100), .0045, CHROME, 12);
    b.sweep(fillet([V(s * .030, y - .004, z0 + .055), V(s * .030, y - .020, z0 + .02), S(.172, .0135, s * .030)], .018), .0024, CHROME, { seg: 8 });
  }
}
function headlamp(b) {
  const dir = V(0, -.07, 1).normalize(), c = V(0, .5385, .966), mx = orient(c, dir);
  b.lathe([[0, -.034], [.004, -.0335], [.010, -.031], [.017, -.024], [.0225, -.013], [.0250, -.002], [.0262, .001], [.0278, .002], [.0284, .0045], [.0278, .0075], [.0262, .0085], [.0252, .0075], [.0250, .0040]], 48, CHROME, mx);
  const g = lathe([[.0252, .0050], [.020, .0082], [.0125, .0104], [.006, .0114], [0, .0117]], 48); planarUV(g); b.add(g, LENS, mx);
  b.box(.006, .010, .016, .002, CHROME, at(0, .5625, .957)); b.sweep(fillet([V(0, RK.y - .001, RK.z1), V(0, .568, RK.z1 + .006), V(0, .5695, .957), V(0, .558, .960)], .008), [.0065, .0022], CHROME, { seg: 12, ref: X });
  b.bolt(V(.003, .5630, .957), X, .0030); b.lathe([[0, .004], [.0022, .0036], [.0028, 0]], 14, BRASS, orient(c.clone().add(V(0, .0265, -.008)), Y));
}
function bell(b, hi) {
  const c = V(.064, .7885 + .0105, .6755), n = V(.12, 1, -.18).normalize(), mx = orient(c, n);
  b.lathe([[.0108, -.005], [.0126, -.005], [.013, -.004], [.013, .004], [.0126, .005], [.0108, .005]], 28, CHROME, orient(V(.064, .7884, .6753), V(1, 0, .08)));
  b.lathe([[0, .0], [.007, 0], [.007, .006], [.013, .0068], [.0142, .008], [.0142, .0105], [0, .0105]], 28, CHROME, mx);
  const pr = [[.0192, .0098], [.0200, .0096], [.0204, .0106], [.0201, .0122]]; for (let k = 1; k <= 12; k++) { const a = k / 12 * PI / 2; pr.push([.0194 * Math.cos(a), .0125 + .0148 * Math.sin(a)]); }
  b.move = () => [.0004, .0002, 0, 1]; b.lathe(pr, hi ? 48 : 28, BRASS, mx); b.move = null;
  b.lathe([[0, .0312], [.0020, .0310], [.0032, .0298], [.0034, .0275], [.0042, .0262]], 18, CHROME, mx);
  const lp = [V(-.008, .0085, .012), V(-.013, .0085, .021), V(-.012, .0075, .030)].map(p => p.applyMatrix4(mx)); b.move = p => { const d = p.distanceTo(lp[0]); return [d * .45, 0, 0, 1]; };
  b.sweep(spline(lp, 10), t => [.0014, .0026 + .0022 * t], CHROME, { seg: 12, ref: n, dome: .8 }); b.move = null;
}

// ───────────────────────────── 轮组（轮心为原点）。ψ：位置 = (x, -r sinψ, r cosψ)，前进时 ψ 增大
const wp = (x, r, a) => V(x, -r * Math.sin(a), r * Math.cos(a));
const AX = new THREE.Matrix4().makeBasis(Z, X, Y); // 旋转体 +Y → +X
function buildWheel(b, sp, rear, hi) {
  const seg = hi ? 128 : 72, R = BIKE.wheelR, tr = BIKE.tyreR, rc = R - tr;
  // 轮胎：胎侧 + 胎面，uv = (周长, 截面弧长)
  const tyre = (a0, a1, n, mat, bump = 0) => { const d = surf((s, t, q) => { const a = a0 + (a1 - a0) * t, r = tr + bump * Math.sin(PI * t); q.set(Math.sin(a) * r, 0, 0); const rr = rc + Math.cos(a) * r, w = s * TAU; q.y = -rr * Math.sin(w); q.z = rr * Math.cos(w); }, seg, n, { uv: (s, t) => [s * TAU * R, tr * (a0 + (a1 - a0) * t)] });
    for (let i = 0; i <= seg; i++) for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n, w = i / seg * TAU, k = (i * (n + 1) + j) * 3; d.n[k] = Math.sin(a); d.n[k + 1] = -Math.cos(a) * Math.sin(w); d.n[k + 2] = Math.cos(a) * Math.cos(w); } b.add(d, mat); };
  tyre(-1.02, 1.02, hi ? 14 : 8, TREAD); tyre(1.02, 2.52, hi ? 8 : 5, WALL); tyre(-2.52, -1.02, hi ? 8 : 5, WALL);
  // 轮圈（箱形，抛光 + 刹车边）
  const prof = [[.2155, -.0108], [.2172, -.0122], [.2172, -.0132], [.2150, -.0138], [.2060, -.0136], [.2030, -.0112], [.2012, -.0060], [.2008, 0], [.2012, .0060], [.2030, .0112], [.2060, .0136], [.2150, .0138], [.2172, .0132], [.2172, .0122], [.2155, .0108], [.2110, .0100], [.2110, -.0100], [.2155, -.0108]];
  { const d = lathe(prof, seg); // 剖面是闭合环：法线朝外由有向面积保证
    b.add(d, RIM, AX); }
  // 花鼓
  const fr = [[0, -.0445], [.0042, -.0445], [.0044, -.040], [.0082, -.0395], [.0088, -.037], [.0088, -.033], [.0125, -.0325], [.0135, -.0305], [.0135, -.0282], [HUBF + .0032, -.0272], [HUBF + .0036, -.0264], [HUBF + .0036, -.0254], [HUBF + .0032, -.0246], [.0145, -.0236], [.0112, -.0195], [.0096, -.010], [.0093, 0]];
  const full = fr.concat(fr.slice(0, -1).reverse().map(p => [p[0], -p[1]])); if (rear) full.forEach(p => { if (p[1] < -.0325) p[0] *= .8; });
  b.lathe(full, hi ? 48 : 28, ALU, AX); b.lathe([[.0096, -.004], [.0104, -.0035], [.0104, .0035], [.0096, .004]], 28, CHROME, AX);
  // 辐条：左右各 14，3-cross；领/随 = 奇/偶；交叉处绕编
  const st = TAU / 14, sr = .00092, bendX = .0011;
  for (let side = 0; side < 2; side++) for (let j = 0; j < 14; j++) {
    const sx = side ? -1 : 1, lead = j & 1 ? -1 : 1, ha = j * st + side * st / 2, ra = ha + lead * XR, out = lead > 0 ? 1 : -1; // out：辐条在法兰外侧
    const hx = sx * (FLX + out * .0019), A = wp(hx, HUBF, ha), E = wp(sx * .0035, RIMIN, ra), H = wp(sx * (FLX - out * .0026), HUBF, ha);
    const at2 = u => A.clone().lerp(E, u), c3 = .47; // 第三交叉点：外侧辐条压到内侧
    const mid = at2(c3); mid.x -= sx * out * bendX;
    const n0 = at2(.03), path = [H, wp(sx * (FLX + out * .0006), HUBF, ha), wp(sx * (FLX + out * .0017), HUBF, ha).lerp(n0, .12), n0, at2(.2), at2(.36), mid, at2(.60), at2(.8), at2(.955)];
    sp.spoke(path, sr); // 帽头
    b.lathe([[0, .0006], [.0013, .0004], [.0019, -.0002], [.0019, -.0008]], 8, CHROME, orient(wp(sx * (FLX - out * .0015), HUBF, ha), V(-sx * out, 0, 0)));
    const dir = E.clone().sub(at2(.9)).normalize(); sp.sweepC([at2(.935), at2(.94), at2(.985), at2(1.01)], [.0013, .0020, .0020, .0023], 6, dir);
  }
  // 气门嘴
  const va = st / 4, vd = wp(0, 1, va).normalize(), vm = orient(wp(0, .2012, va), vd.clone().negate());
  sp.latheC([[.0034, 0], [.0034, .0022], [.0030, .003], [.0028, .003], [.0028, .019], [.0036, .0195], [.0036, .029], [.0030, .031], [0, .0315]], 12, vm, wp(0, .2012, va));
}
// 辐条专用：记录中心线，着色器里按转速缩细
class SpokeB extends Builder {
  constructor() { super(); this.q = []; }
  spoke(path, r) { const n0 = this.p.length / 3, d = sweep(path, r, { seg: 6, dome: .3 }); this.add(d, STEELS); this.cen(n0, path); }
  cen(n0, path) { const P = this.p, c = V(0, 0, 0), l = new THREE.Line3(); for (let k = n0; k < P.length / 3; k++) { _a.set(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); let bd = 1e9, bx = 0, by = 0, bz = 0; for (let i = 0; i < path.length - 1; i++) { l.set(path[i], path[i + 1]); l.closestPointToPoint(_a, true, c); const e = c.distanceToSquared(_a); if (e < bd) { bd = e; bx = c.x; by = c.y; bz = c.z; } } this.q.push(bx, by, bz); } }
  sweepC(pts, rs, seg) { const n0 = this.p.length / 3; this.add(sweep(pts, (t, i) => rs[i], { seg }), BRASSN); this.cen(n0, pts); }
  latheC(prof, seg, mx, c) { const n0 = this.p.length / 3; this.lathe(prof, seg, BRASS, mx); for (let k = n0; k < this.p.length / 3; k++) this.q.push(c.x, c.y, c.z); }
  build(o) { const g = super.build(o); g.setAttribute('aCen', new THREE.BufferAttribute(new Float32Array(this.q), 3)); return g; }
}
const STEELS = M(0xdfe1e4, .16, 1), BRASSN = M(0xd8b46a, .25, 1);

// ───────────────────────────── 传动
const PITCH = .0127, RR = PITCH / (2 * Math.sin(PI / BIKE.chainring)), RC = PITCH / (2 * Math.sin(PI / BIKE.cog)), ROL = .0039;
function gearPts(N, R, phase, tip) { const o = [], st = TAU / N; for (let k = 0; k < N; k++) { const a = -(phase + k * st), cr = Math.cos(a), sr = Math.sin(a); // 形状坐标 (z,y)，ψ → 角度取负
  for (let i = -4; i <= 4; i++) { const f = i / 4 * 1.25, r = R - ROL * Math.cos(f), t = ROL * Math.sin(f); o.push([r * cr - t * sr, r * sr + t * cr]); }
  const h = PITCH / 2; o.push([(R + tip * .55) * cr - (h - .0019) * sr, (R + tip * .55) * sr + (h - .0019) * cr]); o.push([(R + tip) * cr - (h - .0007) * sr, (R + tip) * sr + (h - .0007) * cr]); }
  // 下一齿的前侧由对称补点
  const q = []; for (let k = 0; k < N; k++) { const a = -(phase + k * st), cr = Math.cos(a), sr = Math.sin(a), h = PITCH / 2, m = (r, t) => q.push([r * cr - t * sr, r * sr + t * cr]);
    m(R + tip, -(h - .0007)); m(R + tip * .55, -(h - .0019)); for (let i = -4; i <= 4; i++) { const f = i / 4 * 1.25; m(R - ROL * Math.cos(f), ROL * Math.sin(f)); } m(R + tip * .55, h - .0019); m(R + tip, h - .0007); }
  // ψ 递增 → 形状角递减，逆序拼接
  const per = 13, out = []; for (let k = N - 1; k >= 0; k--) for (let i = 0; i < per; i++) out.push(q[k * per + i]); return out; }

function chainPath() { // 链条闭合路径，参数单位 = 链节。先求满足 77 节的下垂量
  const N = 77, C1 = RA, C2 = BB, dy = C2.y - C1.y, dz = C2.z - C1.z, D = Math.hypot(dy, dz), ca = (RC - RR) / D, sa = Math.sqrt(1 - ca * ca), uy = dy / D, uz = dz / D;
  const nU = [uy * ca + uz * sa, uz * ca - uy * sa], nL = [uy * ca - uz * sa, uz * ca + uy * sa], psi = n => Math.atan2(-n[0], n[1]);
  const pU = psi(nU), pL = psi(nL), sR = TAU / BIKE.chainring, sC = TAU / BIKE.cog, up = Math.sqrt(D * D - (RR - RC) ** 2);
  const solve = s => { const dl = Math.atan(4 * s / up), e = pL - dl, c = pL + dl, a = [C2.y - RR * Math.sin(e), C2.z + RR * Math.cos(e)], b = [C1.y - RC * Math.sin(c), C1.z + RC * Math.cos(c)], l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const n1 = (e - pU) / sR, n2 = l * (1 + 8 / 3 * (s / l) ** 2) / PITCH, n3 = (pU + TAU - c) / sC, n4 = up / PITCH; return { n1, n2, n3, n4, a, b, l, c, s, total: n1 + n2 + n3 + n4 }; };
  let lo = 0, hi = .06; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; solve(m).total < N ? lo = m : hi = m; } const q = solve(lo);
  const T1 = [C1.y + nU[0] * RC, C1.z + nU[1] * RC], T2 = [C2.y + nU[0] * RR, C2.z + nU[1] * RR], px = -(q.b[1] - q.a[1]) / q.l, py = (q.b[0] - q.a[0]) / q.l; // 下垂方向
  const sgn = px < 0 ? 1 : -1, P1 = q.n1, P2 = P1 + q.n2, P3 = P2 + q.n3;
  return { N, sag: q.s, total: q.total, phiR: pU, phiC: q.c - P2 * sC, at(p, o) { // o = [y,z]
    p %= N; if (p < 0) p += N;
    if (p < P1) { const a = pU + p * sR; o[0] = C2.y - RR * Math.sin(a); o[1] = C2.z + RR * Math.cos(a); }
    else if (p < P2) { const t = (p - P1) / q.n2, k = 4 * q.s * t * (1 - t) * sgn; o[0] = q.a[0] + (q.b[0] - q.a[0]) * t + px * k; o[1] = q.a[1] + (q.b[1] - q.a[1]) * t + py * k; }
    else if (p < P3) { const a = q.c + (p - P2) * sC; o[0] = C1.y - RC * Math.sin(a); o[1] = C1.z + RC * Math.cos(a); }
    else { const t = (p - P3) / (N - P3); o[0] = T1[0] + (T2[0] - T1[0]) * t; o[1] = T1[1] + (T2[1] - T1[1]) * t; } } };
}
function linkPlate(r, waist) { const s = new THREE.Shape(), a = .62; s.absarc(0, 0, r, a, TAU - a, false); s.quadraticCurveTo(PITCH / 2, -waist, PITCH - Math.cos(a) * r, -Math.sin(a) * r); s.absarc(PITCH, 0, r, PI + a, PI - a, false); s.quadraticCurveTo(PITCH / 2, waist, Math.cos(a) * r, Math.sin(a) * r); return s; }
function buildLink(b, type, hi) { // 0 外 1 内 2 半节（曲板）
  const cs = hi ? 7 : 3, pin = (z) => b.lathe([[0, -.0046], [.0014, -.0046], [.0019, -.0042], [.0019, .0042], [.0014, .0046], [0, .0046]], hi ? 9 : 6, CHAIN2, at(0, 0, z).multiply(AX)), rol = z => b.lathe([[.0019, -.0017], [.0036, -.0017], [ROL - .00005, -.0013], [ROL - .00005, .0013], [.0036, .0017], [.0019, .0017]], hi ? 12 : 8, STEEL, at(0, 0, z).multiply(AX));
  for (const s of [1, -1]) { const g = extrudeX(linkPlate(type === 1 ? .0044 : .0046, type === 1 ? .0024 : .0030), .00095, .0002, cs, .9, { bs: 1 }), x0 = s * .0036, x1 = s * .0024;
    if (type === 2) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = smooth(.35, .65, p.getX(i) / PITCH); p.setZ(i, p.getZ(i) - (x0 + (x1 - x0) * t)); } b.geo(g, CHAIN2, EXT); } else b.geo(g, type ? CHAIN : CHAIN2, at(type ? x1 : x0, 0, 0).multiply(EXT)); }
  if (type !== 1) pin(0); if (type === 0) pin(PITCH); if (type) rol(PITCH); if (type === 1) rol(0);
}
function buildCrank(b, path, hi) { // 中轴为原点；ψ 坐标：左曲柄 ψ=0
  const ring = poly(gearPts(BIKE.chainring, RR, path.phiR, .0040)); // 镂空：七尾小鱼
  const fish = [[1, 0], [.86, .16], [.62, .29], [.25, .37], [-.12, .33], [-.45, .19], [-.66, .09], [-.92, .30], [-1.04, .33], [-.94, 0]], fo = fish.concat(fish.slice(1, -1).reverse().map(p => [p[0], -p[1]]));
  const fc = new THREE.CatmullRomCurve3(fo.map(p => V(p[0], p[1], 0)), true, 'centripetal').getSpacedPoints(hi ? 48 : 24).slice(0, -1);
  for (let k = 0; k < 7; k++) { const a0 = k / 7 * TAU + .2, h = new THREE.Path(); fc.forEach((p, i) => { const a = a0 + p.x * .0135 / .0445, r = .0447 + p.y * .0165; const x = r * Math.cos(-a), y = r * Math.sin(-a); i ? h.lineTo(x, y) : h.moveTo(x, y); }); h.closePath(); ring.holes.push(h);
    const a1 = a0 + PI / 7; ring.holes.push(circ(.0535 * Math.cos(-a1), .0535 * Math.sin(-a1), .0032)); ring.holes.push(circ(.0305 * Math.cos(-a1), .0305 * Math.sin(-a1), .0046)); }
  b.geo(extrudeX(ring, .0022, .00035, 14, .5), ALU, at(CLX, 0, 0).multiply(EXT));
  b.lathe([[.012, -.0046], [.0215, -.0046], [.0232, -.0032], [.0235, -.0012], [.0235, .002], [.012, .002]], 40, ALU, at(CLX, 0, 0).multiply(AX));
  for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + .3; b.lathe([[0, .0012], [.0012, .0012], [.0014, .0022], [.0022, .0022], [.0027, .0014], [.0027, 0]], 14, BRASS, orient(wp(CLX - .0044, .0188, a), V(-1, 0, 0))); }
  for (const s of [1, -1]) { // 带凹槽的锻造曲柄
    const n = hi ? 30 : 16, C = BIKE.crank, secs = 26, xs = .0505, ps = s > 0 ? 0 : PI;
    const f = (u, t, q) => { const l = -.004 + (C + .004) * u, hw = .0098 - .0030 * smooth(0, .8, u), ht = .0046, a = t * TAU, k = 5, ca = Math.cos(a), sa = Math.sin(a), rr = Math.pow(Math.pow(Math.abs(ca), k) + Math.pow(Math.abs(sa), k), -1 / k);
      let x = ca * rr * ht, y = sa * rr * hw; const gv = smooth(.12, .24, u) * smooth(.90, .78, u); if (x > 0) x -= gv * .0022 * smooth(.62, .34, Math.abs(y) / hw); q.copy(wp(s * (xs + x), l, ps)); q.addScaledVector(wp(0, 1, ps + PI / 2), y); };
    const d = surf(f, n, 72, { uv: (u, t) => [t * .03, u * C] }); // 法线取向：外侧
    { let sm = 0; const cen = V(0, 0, 0); for (let j = 0; j < 72; j++) { const k = ((n >> 1) * 73 + j) * 3; cen.set(d.p[k] - s * xs, d.p[k + 1], d.p[k + 2]); const ax = wp(0, 1, ps); cen.addScaledVector(ax, -cen.dot(ax)); sm += cen.x * d.n[k] + cen.y * d.n[k + 1] + cen.z * d.n[k + 2]; } if (sm < 0) for (let i = 0; i < d.n.length; i++) d.n[i] *= -1; } b.add(d, ALU);
    b.lathe([[0, -.0065], [.0125, -.0065], [.0142, -.005], [.0142, .0032], [.0128, .0048], [.0085, .0050], [.0082, .0034], [.0064, .0034], [.006, .0044], [0, .0048]], 36, ALU, orient(V(s * xs, 0, 0), V(s, 0, 0)));
    const e = wp(s * xs, C, ps); b.lathe([[0, -.0056], [.0066, -.0056], [.0092, -.0046], [.0094, .0030], [.0082, .0048], [.0052, .0050], [.0050, .0058], [0, .0058]], 30, ALU, orient(e, V(s, 0, 0)));
    b.lathe([[0, 0], [.0062, 0], [.0062, .0032], [.0046, .0036], [.0046, .012], [0, .012]], 6, CHROME, orient(e.clone().setX(s * .0552), V(s, 0, 0)));
  }
}
const PEDH = .0092; // 踏面高出踏板轴
function buildPedal(b, s, hi) {
  const W = .070, L = .060, sh = new THREE.Shape(); { const r = .008, x = L / 2, y = W / 2; sh.moveTo(-x + r, -y); sh.lineTo(x - r, -y); sh.quadraticCurveTo(x, -y, x, -y + r); sh.lineTo(x, y - r); sh.quadraticCurveTo(x, y, x - r, y); sh.lineTo(-x + r, y); sh.quadraticCurveTo(-x, y, -x, y - r); sh.lineTo(-x, -y + r); sh.quadraticCurveTo(-x, -y, -x + r, -y); }
  const slot = (x0, x1, y0, y1, r) => { const p = new THREE.Path(); p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1); p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0); return p; };
  for (const k of [1, -1]) { sh.holes.push(slot(k > 0 ? .010 : -.024, k > 0 ? .024 : -.010, -.029, -.003, .003)); sh.holes.push(slot(k > 0 ? .010 : -.024, k > 0 ? .024 : -.010, .003, .029, .003)); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: .0125, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelOffset: -.0012, bevelSegments: 2, curveSegments: 5 }); g.translate(0, 0, -.00625); const h = flatFaces(toCreasedNormals(g, .7)); g.dispose();
  b.geo(h, SATIN, new THREE.Matrix4().makeBasis(Z, X, Y)); // 形状 x→z, y→x, 深→y
  for (const y of [1, -1]) { for (const z of [-.0270, 0, .0270]) b.box(.058, .0016, z ? .0044 : .0145, .0006, GRIT, at(0, y * .0080, z)); for (const x of [-.0305, 0, .0305]) for (const z of [-.017, .017]) b.lathe([[0, .0014], [.0011, .0012], [.0014, .0008], [.0014, -.001]], 8, CHROME, orient(V(x === 0 ? 0 : x, y * .0078, z), V(0, y, 0))); }
  b.lathe([[0, -.040], [.0052, -.040], [.0052, -.036], [.0088, -.035], [.0088, .034], [.0078, .0355], [.0078, .0385], [.0066, .040], [0, .0402]], 24, ALU, new THREE.Matrix4().makeBasis(Z, V(s, 0, 0), V(0, s, 0)));
  for (const z of [1, -1]) { b.box(.046, .0092, .003, .0012, CHROME, at(0, 0, z * .0302)); const q = new RoundedBoxGeometry(.043, .0070, .0026, 2, .001); const u = q.attributes.uv, p = q.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i), p.getY(i)); b.geo(q, AMBER, at(0, 0, z * .0314)); }
}
function buildCog(b, path) { const c = poly(gearPts(BIKE.cog, RC, path.phiC, .0040)); c.holes.push(circ(0, 0, .0135)); b.geo(extrudeX(c, .0022, .0003, 14, .5), STEEL, at(CLX, 0, 0).multiply(EXT));
  b.lathe([[.0135, -.0025], [.0192, -.0025], [.0205, -.0016], [.0205, .0048], [.0135, .0048]], 32, SATIN, at(CLX, 0, 0).multiply(AX)); b.lathe([[.0085, -.0052], [.0148, -.0052], [.0160, -.0042], [.0160, 0], [.0085, 0]], 28, DARK, at(CLX, 0, 0).multiply(AX));
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; b.box(.002, .0036, .005, .0005, STEEL, orient(wp(CLX - .0052, .0118, a), wp(0, 1, a), X)); } }

// ───────────────────────────── 体素 AO（建模时一次性烘焙到 aMat.w）
function bakeAO(list, occl) {
  const c = .005, ox = -.32, oy = -.03, oz = -.33, nx = 128, ny = 180, nz = 296, G = new Uint8Array(nx * ny * nz), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0);
  const mark = (x, y, z) => { const i = (x - ox) / c | 0, j = (y - oy) / c | 0, k = (z - oz) / c | 0; if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) G[(k * ny + j) * nx + i] = 1; };
  for (const g of occl) { const P = g.attributes.position.array, I = g.index.array, o = g.userData.offset; for (let t = 0; t < I.length; t += 3) {
    const v = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], D = (p, q) => (P[p] - P[q]) ** 2 + (P[p + 1] - P[q + 1]) ** 2 + (P[p + 2] - P[q + 2]) ** 2, e0 = D(v[1], v[2]), e1 = D(v[0], v[2]), e2 = D(v[0], v[1]); const m = e0 <= e1 && e0 <= e2 ? 0 : e1 <= e2 ? 1 : 2, A = v[m], B = v[(m + 1) % 3], C = v[(m + 2) % 3];
    a.set(P[A], P[A + 1], P[A + 2]).add(o); b.set(P[B], P[B + 1], P[B + 2]).add(o); d.set(P[C], P[C + 1], P[C + 2]).add(o); const nb = Math.ceil(b.distanceTo(d) / c), nl = Math.ceil(a.distanceTo(b) / c);
    for (let i = 0; i <= nb; i++) { const f = nb ? i / nb : 0, x = b.x + (d.x - b.x) * f, y = b.y + (d.y - b.y) * f, z = b.z + (d.z - b.z) * f; for (let j = 0; j <= nl; j++) { const h = nl ? j / nl : 0; mark(a.x + (x - a.x) * h, a.y + (y - a.y) * h, a.z + (z - a.z) * h); } } } }
  const dirs = []; for (let i = 0; i < 26; i++) { const y = 1 - (i + .5) / 13, r = Math.sqrt(Math.max(0, 1 - y * y)), f = i * 2.39996; dirs.push([r * Math.cos(f), y, r * Math.sin(f)]); } const st = [1.0, 2.0, 3.2, 5, 7.5, 11];
  for (const g of list) { const P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.aMat.array, o = g.userData.offset; for (let v = 0, n = P.length / 3; v < n; v++) {
    const X0 = N[v * 3], Y0 = N[v * 3 + 1], Z0 = N[v * 3 + 2], px = (P[v * 3] + o.x - ox) / c + X0 * 1.5, py = (P[v * 3 + 1] + o.y - oy) / c + Y0 * 1.5, pz = (P[v * 3 + 2] + o.z - oz) / c + Z0 * 1.5; let s = 0, w = 0;
    for (const e of dirs) { const nd = e[0] * X0 + e[1] * Y0 + e[2] * Z0; if (nd < .2) continue; w += nd; for (let q = 0; q < 6; q++) { const i = px + e[0] * st[q] | 0, j = py + e[1] * st[q] | 0, k = pz + e[2] * st[q] | 0; if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) break; if (G[(k * ny + j) * nx + i]) { s += nd * (1 - q * .13); break; } } }
    A[v * 4 + 3] = .16 + .84 * Math.pow(1 - .92 * s / w, 1.1); } }
}

// ───────────────────────────── 贴花（画布生成）
function decalTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), g = '#ffd98a';
  x.fillStyle = g; x.strokeStyle = g; x.textBaseline = 'middle'; x.textAlign = 'center'; x.lineJoin = 'round';
  x.font = 'italic 700 150px Georgia, "Times New Roman", serif'; x.fillText('Pélican', 512, 96, 760); x.lineWidth = 7; x.beginPath(); x.moveTo(250, 176); x.bezierCurveTo(420, 196, 600, 150, 800, 176); x.stroke();
  x.font = '600 40px Georgia, "Times New Roman", serif'; x.letterSpacing = '9px'; x.fillText('RANDONNEUSE  SUR  MESURE', 512, 236, 940); x.letterSpacing = '0px';
  // 头标
  x.save(); x.translate(128, 390); x.fillStyle = '#ffd27a'; x.beginPath(); x.ellipse(0, 0, 92, 116, 0, 0, TAU); x.fill(); x.fillStyle = '#7d1710'; x.beginPath(); x.ellipse(0, 0, 80, 104, 0, 0, TAU); x.fill(); x.strokeStyle = x.fillStyle = '#ffe2a0';
  x.lineWidth = 3; for (let i = 0; i < 9; i++) { const a = -PI * (i + .5) / 9; x.beginPath(); x.moveTo(Math.cos(a) * 50, -4 + Math.sin(a) * 50); x.lineTo(Math.cos(a) * 72, -4 + Math.sin(a) * 88); x.stroke(); }
  x.beginPath(); x.ellipse(-6, 40, 40, 25, -.25, 0, TAU); x.fill(); x.lineWidth = 15; x.lineCap = 'round'; x.beginPath(); x.moveTo(20, 34); x.bezierCurveTo(52, 10, -6, -6, 10, -34); x.stroke(); x.beginPath(); x.arc(12, -38, 14, 0, TAU); x.fill();
  x.beginPath(); x.moveTo(16, -48); x.lineTo(74, -22); x.quadraticCurveTo(40, 6, 20, -26); x.fill(); x.fillStyle = '#7d1710'; x.beginPath(); x.arc(14, -41, 3.4, 0, TAU); x.fill(); x.restore();
  // 座管饰带
  x.fillStyle = g; for (const [y, h] of [[300, 10], [322, 34], [368, 10]]) x.fillRect(300, y, 700, h); x.fillStyle = '#7d1710'; for (let i = 0; i < 20; i++) { x.beginPath(); x.moveTo(318 + i * 35, 339); x.lineTo(332 + i * 35, 328); x.lineTo(332 + i * 35, 350); x.fill(); x.beginPath(); x.ellipse(337 + i * 35, 339, 12, 6, 0, 0, TAU); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function labelTexture() { const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 64); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.font = 'italic 700 50px Georgia, serif'; x.fillText('Pélican', 40, 34); x.font = '600 30px Georgia, serif'; x.letterSpacing = '5px'; x.fillText('GRAND LARGE  ·  500 × 38  ·  TUBE  RUBAN  ·  4,5 BAR', 270, 34); x.fillRect(1400, 30, 600, 4); x.fillRect(1400, 38, 600, 2); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
function buildDecals() {
  const b = new Builder(), W = M(0xffffff, .25, .8);
  const patch = (o, dir, r, a, w, l0, l1, uv, flip) => { // 圆柱贴片：a = 绕管角度（0 = +X，向上为正）
    const mx = orient(o, dir, X), d = surf((s, t, q) => { const f = a + (t - .5) * w; q.set(Math.cos(f) * r, l0 + (l1 - l0) * s, Math.sin(f) * r); }, 12, 12, { uv: (s, t) => { const S0 = flip ? 1 - s : s, T0 = flip ? 1 - t : t; return [uv[0] + (uv[2] - uv[0]) * S0, uv[1] + (uv[3] - uv[1]) * T0]; } });
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const k = (i * 13 + j) * 3, f = a + (j / 12 - .5) * w; d.n[k] = Math.cos(f); d.n[k + 1] = 0; d.n[k + 2] = Math.sin(f); } b.add(d, W, mx); };
  const dt = DTH.clone().sub(BB), dl = dt.length(); dt.normalize();
  // 左侧（+X）：从左看车头朝左 → 文字从车头读向五通；右侧相反
  patch(BB, dt, .01475, 0, 1.75, dl * .5 - .108, dl * .5 + .108, [0, .60, 1, 1], true); patch(BB, dt, .01475, PI, 1.75, dl * .5 - .108, dl * .5 + .108, [0, .60, 1, 1], false);
  patch(BB, dt, .01475, 0, .55, .075, .125, [0, .50, 1, .575], true); patch(BB, dt, .01475, PI, .55, .075, .125, [0, .50, 1, .575], false);
  patch(HT, SD, .0174 + .0006, PI * .5 * (orient(HT, SD, X).elements[10] > 0 ? 1 : -1), 1.55, .0555, .1015, [0, 0, 0, 0], false); // 头标：下面改 uv
  { const n = 169, k0 = b.u.length / 2 - n; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const k = k0 + i * 13 + j; const x = b.p[k * 3]; const u = .5 - x / (.0180 * Math.sin(.775)) * .5; b.u[k * 2] = .035 + u * .18; b.u[k * 2 + 1] = 1 - (274 + (506 - 274) * i / 12) / 512; } }
  patch(BB, SEATD, .01345, PI / 2, TAU, .150, .190, [.3, 1 - 380 / 512, .97, 1 - 298 / 512], false); { const n = 169, k0 = b.u.length / 2 - n; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const k = k0 + i * 13 + j; b.u[k * 2] = .30 + .65 * j / 12; b.u[k * 2 + 1] = 1 - (380 - 82 * i / 12) / 512; } }
  return b.build();
}

// ───────────────────────────── 着色器
const VERT_PARS = `
attribute vec4 aMat; attribute vec4 aMv; varying vec4 vMat; varying vec2 vMUv; varying vec3 vOP; uniform float uBrake, uBell, uSteer;
#ifdef SPOKE
attribute vec3 aCen; uniform float uThin;
#endif`;
const VERT_MAIN = `
vMat = aMat; vMUv = uv; vOP = position;
#ifdef SPOKE
transformed = aCen + (transformed - aCen) * uThin;
#endif
if (aMv.w < .5) transformed += aMv.xyz * uBrake; else if (aMv.w < 1.5) transformed += aMv.xyz * uBell;
else { vec3 o = vec3(${HT.toArray().map(v => v.toFixed(5))}), k = vec3(${SD.toArray().map(v => v.toFixed(6))}), v = transformed - o; float a = uSteer * aMv.x, c = cos(a), s = sin(a); transformed = o + v*c + cross(k, v)*s + k*dot(k, v)*(1.-c); }`;
const FRAG_PARS = `
varying vec4 vMat; varying vec2 vMUv; varying vec3 vOP; uniform float uSpin; uniform sampler2D uLabel;
mat2x3 cotan(vec3 N){ vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition); vec2 a = dFdx(vMUv), b = dFdy(vMUv); vec3 q2 = cross(p2, N), q1 = cross(N, p1);
  vec3 T = q2*a.x + q1*b.x, B = q2*a.y + q1*b.y; return mat2x3(T/max(length(T),1e-12), B/max(length(B),1e-12)); }
vec4 cells(vec2 p){ // xy: 到最近点向量(平滑) z: 边缘距离 w: id
  vec2 i = floor(p), f = p - i; float d1 = 9., d2 = 9., id = 0.; vec2 g = vec2(0.); float ws = 0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o = vec2(x,y), r = o + .5 + (h22(i+o)-.5)*.72 - f; float d = dot(r,r), w = exp(-d*14.); g -= r*w; ws += w; if(d<d1){ d2=d1; d1=d; id=h21(i+o+3.7);} else if(d<d2) d2=d; }
  return vec4(g/ws, sqrt(d2)-sqrt(d1), id); }
float grain(vec2 p){ return vnoise(p)*.6 + vnoise(p*2.3+5.1)*.4; }
float groove(float x, float w){ x = abs(fract(x)-.5)*2.; return smoothstep(w, w+.28, 1.-x); }`;
const FRAG_MAIN = `
{ float k = floor(vMat.z + .5); vec2 q = vMUv; float fw = max(length(dFdx(q)), length(dFdy(q))) + 1e-7; mat2x3 TB = cotan(normal); vec2 g = vec2(0.); vec3 col = diffuseColor.rgb; float rg = vMat.x, mt = vMat.y;
#define FADE(s) (1. - smoothstep((s)*.22, (s)*.75, fw))
  if (k < .5) { rg += (vnoise(vOP.xy*140.+vOP.z*90.)-.45)*.07; rg += (vnoise(q*vec2(2600.,300.))-.5)*.08*FADE(.0006); }
  else if (k < 1.5) { float L = .0062, a = FADE(L), e = smoothstep(.0245, .0215, abs(q.y)) * smoothstep(.0012,.0030,abs(q.y)); vec4 c = cells(q/L); g = c.xy * .24 * a * e; col *= 1. - .07*a*e*(1.-smoothstep(0.,.14,c.z)); rg += .05*vnoise(vOP.yz*60.) + .16*(1.-a)*e; }
  else if (k < 2.5) { float a = FADE(.0014); vec4 c = cells(q/.0015); float cr = 1.-smoothstep(0.,.22,c.z); g = c.xy*.28*a; col *= (.80+.4*fbm(q*160.)) * (1.-.35*cr*a); rg += .18*cr*a; }
  else if (k < 3.5) { float L = .0021; vec4 c = cells(q/L + vec2(fbm(q*900.),fbm(q*900.+4.))*.6), c2 = cells(q/L*2.7+9.); float a = FADE(L), pit = step(.84, c2.w)*(1.-smoothstep(.05,.4,length(c2.xy)))*FADE(.0012); g = c.xy*.14*a + c2.xy*.12*FADE(.0012); g -= c2.xy*pit*1.2; col *= mix(1., .80+.38*c.w, a) * (1.-.22*(1.-smoothstep(0.,.12,c.z))*a); col = mix(col, vec3(.10,.045,.02), pit*.8); col *= .86+.28*fbm(q*45.); }
  else if (k < 4.5) { // 胎面：中央纵向锉纹 + 两侧人字
    float v = q.y, av = abs(v), tr = 1. - uSpin, a = FADE(.0022), ctr = smoothstep(.0062,.0054,av), edge = smoothstep(.0188,.0172,av);
    float e = .00022, r0, r1; 
    #define RIBC(V) groove((V)/.0018, .22)
    #define CHEV(U,V) groove(((U) + abs(V)*1.15)/.0052, .16)
    #define LINE(V) (smoothstep(.0002,.0007,abs(abs(V)-.0062))*smoothstep(.0002,.0008,abs(abs(V)-.0118)))
    float h0 = mix(CHEV(q.x,v)*tr + (1.-tr), RIBC(v), ctr)*LINE(v), hu = mix(CHEV(q.x+e,v)*tr + (1.-tr), RIBC(v), ctr)*LINE(v), hv = mix(CHEV(q.x,v+e)*tr + (1.-tr), RIBC(v+e), ctr)*LINE(v+e);
    g = vec2(hu-h0, hv-h0)*1.7*a*edge; col *= mix(.8, mix(.32, 1.12, h0), a*edge); float wr = smoothstep(.007,.001,av)*(.5+.5*vnoise(q*vec2(30.,300.))); col = mix(col, vec3(.085,.078,.070), wr*.55); col = mix(col, vec3(.21,.175,.13), .20*fbm(q*vec2(24.,90.))*(1.-h0*a)); rg = .80 + .12*(1.-h0) - .10*wr; }
  else if (k < 5.5) { // 棉织胎侧
    float av = abs(q.y), a = FADE(.0009); vec2 w = mat2(.707,.707,-.707,.707)*q/.00085; float wv = sin(w.x*6.283)*.5+.5, wu = sin(w.y*6.283)*.5+.5; g = vec2(cos(w.x*6.283)+cos(w.y*6.283), cos(w.x*6.283)-cos(w.y*6.283))*.10*a; col *= 1. - .16*a*(1.-max(wv,wu));
    col *= .90 + .18*fbm(q*vec2(40.,160.)); float dr = smoothstep(.0225,.0194,av); col = mix(col, vec3(.045,.038,.032), smoothstep(.0208,.0196,av)*.96); col = mix(col, vec3(.20,.15,.10), .30*dr*fbm(q*vec2(60.,300.)+3.)); col *= 1. - .35*smoothstep(.042,.047,av);
    float U1 = q.x/${(TAU * .25).toFixed(5)}*2., lv = (av - .0262)/.0070; float lb = 0.; if(lv>0. && lv<1.) lb = texture2D(uLabel, vec2(q.y>0. ? -U1 : U1, 1. - lv)).r; col = mix(col, vec3(.08,.04,.022), lb*.88); }
  else if (k < 7.5) { bool tail = k > 6.5; float n = uNight, a, r = length(q); if(!tail){ a = FADE(.0040); float fl = q.x/.0042; g.x = cos(fl*6.283)*.42*a*step(abs(q.y),.0105); float rr = r/.0032; g += normalize(q+1e-6)*(fract(rr)-.5)*.5*FADE(.0032)*(1.-step(abs(q.y),.0105)); 
        vec3 V = normalize(vViewPosition), N = normalize(normal - TB*g); float f = pow(1.-abs(dot(N,V)),2.); vec3 R = reflect(-V, N); float bulb = exp(-dot(q+N.xy*.006,q+N.xy*.006)/2.2e-5); col = mix(vec3(.55,.56,.57), vec3(.16), f) * (.80 + .35*N.y); mt = .55; rg = .06; col = mix(col, vec3(.9,.86,.75), bulb*.6);
        totalEmissiveRadiance += vec3(1.,.80,.52) * n * (3.2 + 26.*exp(-r*r/7.e-5)) * (.75+.35*cos(fl*6.283)); }
      else { a = FADE(.0026); vec2 c = fract(mat2(.707,.707,-.707,.707)*q/.0024)-.5; g = c*1.5*a; col *= .55 + .9*(1.-length(c)*a); totalEmissiveRadiance += vec3(1.,.016,.004) * (n * (1.2 + 5.*exp(-r*r/2.4e-5)) + .02); } }
  else if (k < 8.5) { float a = FADE(.0022); vec2 c = fract(q/.0022)-.5; g = sign(c)*min(abs(c.x),abs(c.y))*1.6*a; col *= .5+1.1*(1.-2.*max(abs(c.x),abs(c.y))*a*.7); totalEmissiveRadiance += col*(.05 + .25*uNight); }
  else if (k < 9.5) { float a = FADE(.0005); rg += .10*(vnoise(vec2(vOP.x*9000., 1.))-.4)*a + .10*(1.-a)*.5; float rr = length(vOP.yz), tk = smoothstep(.2065,.2072,rr)*smoothstep(.2150,.2143,rr); rg += .13*tk; col *= 1.-.10*tk*vnoise(vec2(rr*7000., 3.)); g.y = (vnoise(vec2(rr*8000.,2.))-.5)*.16*a*tk; col *= 1. - .5*smoothstep(.0008,.0,abs(rr-.2062)); }
  else if (k < 10.5) { float a = FADE(.0008); g = (vec2(vnoise(q*2600.), vnoise(q*2600.+9.))-.5)*1.3*a; float s = step(.93, h21(floor(q*2200.)))*a; col += s*.10; rg -= .45*s; }
  else if (k < 11.5) { float a = FADE(.0012); vec2 w = vec2(q.x/.0016 + q.y/.0021, -q.x/.0016 + q.y/.0021); float c1 = sin(w.x*6.283), c2 = sin(w.y*6.283); g = vec2(cos(w.x*6.283)-cos(w.y*6.283), cos(w.x*6.283)+cos(w.y*6.283))*.18*a; float t = step(c2, c1); col *= mix(1., .62+.42*t, a); }
  else if (k < 12.5) { // 鞍座：坐骨处磨亮，边缘压线，细皱
    float a = FADE(.0012); vec4 c = cells(q/.0014); float cr = 1.-smoothstep(0.,.20,c.z); vec2 z = (vec2(abs(q.x), q.y) - vec2(.026,-.050))/vec2(.026,.034); float wr = exp(-dot(z,z)) + .55*exp(-pow(q.x/.013,2.)-pow((q.y-.035)/.05,2.)); wr = clamp(wr*(.75+.5*fbm(q*70.)),0.,1.);
    g = c.xy*.20*a*(1.-.8*wr); col *= .72+.55*fbm(q*95.); col *= 1.-.32*cr*a*(1.-.7*wr); col = mix(col, vec3(.24,.082,.022), wr*.55); col *= mix(.42, 1., smoothstep(.080,.056,abs(q.x))); rg = mix(.50, .24, wr) + .14*cr*a*(1.-wr);
     }
  else { float o = fbm(vOP.yz*420. + vOP.x*300.); col *= .45 + .75*o; rg += .22*(1.-o); }
  normal = normalize(normal - TB*g); diffuseColor.rgb = col; roughnessFactor = clamp(rg, .04, 1.); metalnessFactor = mt; }`;
const AO_FRAG = `{ float ao = vMat.w; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(1., ao, .92); reflectedLight.directSpecular *= mix(1., smoothstep(0.,.6,ao), .6);
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect *= mix(1., ao, .92);
#endif
}`;
const PAINT_MAIN = `
{ float fw = max(length(dFdx(vOP)), length(dFdy(vOP))), c = .00030, a = 1. - smoothstep(c*.5, c*2.2, fw); vec3 p = vOP/c, i = floor(p); vec3 h = fract(sin(vec3(dot(i,vec3(127.1,311.7,74.7)), dot(i,vec3(269.5,183.3,246.1)), dot(i,vec3(113.5,271.9,124.6))))*43758.5453);
  normal = normalize(normal + (h-.5)*mix(.04, .22, step(.86, h.x))*a); float fl = step(.86,h.x)*a; vec3 V = normalize(vViewPosition); float nv = saturate(dot(nonPerturbedNormal, V));
  diffuseColor.rgb = mix(diffuseColor.rgb*vec3(.55,.36,.30), diffuseColor.rgb, smoothstep(0.,.75,nv)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.,.40,.24), fl*.24); metalnessFactor = mix(.28, .45, fl); roughnessFactor = mix(.40, .24, fl); }`;

export function createBike({ quality = 1 } = {}) {
  const hi = quality > 0, group = new THREE.Group(), steer = new THREE.Group(), front = new THREE.Group(), rear = new THREE.Group(), crank = new THREE.Group(), cog = new THREE.Group(), pedL = new THREE.Group(), pedR = new THREE.Group();
  group.name = 'bike'; steer.position.copy(HT); front.position.copy(FA).sub(HT); rear.position.copy(RA); crank.position.copy(BB); cog.position.copy(RA); steer.add(front); group.add(steer, rear, crank, cog, pedL, pedR);
  const path = chainPath();

  // 共享 uniform
  const uf = { uBrake: { value: 0 }, uBell: { value: 0 }, uSteer: { value: 0 }, uSpin: { value: 0 }, uLabel: { value: labelTexture() } };
  const hook = (main, extra) => s => { Object.assign(s.uniforms, uf, extra);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_MAIN);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + FRAG_PARS).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + main).replace('#include <aomap_fragment>', AO_FRAG); };
  const parts = atmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 }), hook(FRAG_MAIN), 'bike-parts');
  const paint = atmosphere(new THREE.MeshPhysicalMaterial({ color: 0xc62b15, metalness: .35, roughness: .38, clearcoat: 1, clearcoatRoughness: .035 }), hook(PAINT_MAIN), 'bike-paint');
  const mkSpoke = () => { const th = { value: 1 }, m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1 }); m.defines = { ...m.defines, SPOKE: 1 }; atmosphere(m, hook(FRAG_MAIN, { uThin: th }), 'bike-spoke'); return [m, th]; };
  // 解析运动模糊盘：对 4 族切向辐条做角向快门积分
  const pd = HUBF * RIMIN * Math.sin(XR) / Math.sqrt(HUBF ** 2 + RIMIN ** 2 - 2 * HUBF * RIMIN * Math.cos(XR));
  const mkDisc = () => { const sm = { value: .1 }, op = { value: 0 }; const m = atmosphere(new THREE.MeshStandardMaterial({ color: 0xd4d6da, metalness: .85, roughness: .42, transparent: true, depthWrite: false, side: THREE.DoubleSide }), s => { s.uniforms.uSmear = sm; s.uniforms.uOp = op;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
      varying vec3 vOP; uniform float uSmear, uOp;
      float cnt(float x, float e){ return floor(x) + smoothstep(1.-e, 1., fract(x)); }
      float fam(float psi, float P, float dl){ float e = clamp(dl/P*.45, .03, .5); return cnt((psi+dl*.5)/P + e*.5, e) - cnt((psi-dl*.5)/P + e*.5, e); }`)
      .replace('#include <color_fragment>', `{ float r = length(vOP.yz), psi = atan(-vOP.y, vOP.z), P = ${(TAU / 7).toFixed(6)}, b = acos(clamp(${pd.toFixed(6)}/r,0.,1.)) - ${Math.acos(pd / HUBF).toFixed(6)}, h0 = vOP.x > 0. ? 0. : ${(TAU / 28).toFixed(6)}, dl = max(uSmear, .004);
        float w = 0.0031 / (r * max(sqrt(1.-pow(${pd.toFixed(6)}/r, 2.)), .3)); float cv = w/max(dl,w) * (fam(psi - h0 - b, P, dl) + fam(psi - h0 - ${(TAU / 14).toFixed(6)} + b, P, dl));
        cv *= smoothstep(.0205,.024,r); diffuseColor.a = clamp(cv, 0., .6) * uOp; }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        `); }, 'bike-disc'); return [m, sm, op]; };

  // 建模
  const bF = [new Builder(), new Builder()], bS = [new Builder(), new Builder()], bWR = new Builder(), bWF = new Builder(), sR = new SpokeB(), sF = new SpokeB(), bC = new Builder(), bG = new Builder(), bPL = new Builder(), bPR = new Builder();
  buildFrame(bF[0], bF[1], hi); buildSteer(bS[0], bS[1], hi); buildWheel(bWR, sR, true, hi); buildWheel(bWF, sF, false, hi); buildCrank(bC, path, hi); buildCog(bG, path); buildPedal(bPL, 1, hi); buildPedal(bPR, -1, hi);
  const O0 = V(0, 0, 0), g = { fp: bF[0].build(O0), fm: bF[1].build(O0), sp: bS[0].build(O0), sm: bS[1].build(O0), wr: bWR.build(RA), wf: bWF.build(FA), kr: sR.build(RA), kf: sF.build(FA), cr: bC.build(BB), cg: bG.build(RA), pl: bPL.build(V(9, 0, 0)), pr: bPR.build(V(9, 0, 0)) };
  const tA = performance.now(); bakeAO([g.fp, g.fm, g.sp, g.sm], [g.fp, g.fm, g.sp, g.sm, g.wr, g.wf, g.cr, g.cg]); // 转动件只受自身遮蔽，否则暗斑会跟着转
  bakeAO([g.wr], [g.wr]); bakeAO([g.wf], [g.wf]); bakeAO([g.cr], [g.cr]); bakeAO([g.cg], [g.cg]); const tB = performance.now();
  g.sp.translate(-HT.x, -HT.y, -HT.z); g.sm.translate(-HT.x, -HT.y, -HT.z);
  // 前组内的移动量（刹车/铃）是位移，不受平移影响；走线权重只用于车架组
  const mesh = (geo, mat, par) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
  mesh(g.fp, paint, group); mesh(g.fm, parts, group); mesh(g.sp, paint, steer); mesh(g.sm, parts, steer); mesh(g.wr, parts, rear); mesh(g.wf, parts, front); mesh(g.cr, parts, crank); mesh(g.cg, parts, cog); mesh(g.pl, parts, pedL); mesh(g.pr, parts, pedR);
  const cone = new Builder(); for (const s of [1, -1]) cone.add(surf((a, t, q) => { const r = HUBF + (RIMIN - HUBF) * a; q.copy(wp(s * (FLX + (.0035 - FLX) * a), r, t * TAU)); }, 10, 72), STEELS); for (let i = 0, h = cone.n.length / 2; i < cone.n.length; i += 3) if ((i < h ? 1 : -1) * cone.n[i] < 0) { cone.n[i] *= -1; cone.n[i + 1] *= -1; cone.n[i + 2] *= -1; }
  const cg = cone.build(); const wheels = [[rear, g.kr], [front, g.kf]].map(([par, geo]) => { const [m, thin] = mkSpoke(), [d, smear, op] = mkDisc(), k = mesh(geo, m, par), c = new THREE.Mesh(cg, d); c.receiveShadow = true; c.renderOrder = 2; par.add(c); return { k, c, thin, smear, op, w: 0, prev: null }; });
  const dt = decalTexture(), dm = atmosphere(new THREE.MeshPhysicalMaterial({ map: dt, transparent: true, metalness: .75, roughness: .3, clearcoat: 1, clearcoatRoughness: .04, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }), null, 'bike-decal'), dc = new THREE.Mesh(buildDecals(), dm); dc.receiveShadow = true; dc.renderOrder = 1; group.add(dc);

  // 链条实例
  const links = [0, 1, 2].map(t => { const b = new Builder(); buildLink(b, t, hi); const m = new THREE.InstancedMesh(b.build(), parts, t === 2 ? 1 : 38); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); return m; });
  const pin = new Float32Array((path.N + 1) * 2), o2 = [0, 0];
  function setChain(a) {
    const q = (a / (TAU / BIKE.chainring)) % path.N; for (let i = 0; i <= path.N; i++) { path.at(i + q, o2); pin[i * 2] = o2[0]; pin[i * 2 + 1] = o2[1]; }
    for (let i = 0; i < path.N; i++) { const y = pin[i * 2], z = pin[i * 2 + 1], dy = pin[i * 2 + 2] - y, dz = pin[i * 2 + 3] - z, l = Math.hypot(dy, dz) || 1, s = dy / l, c = dz / l, t = i === 76 ? 2 : i & 1, M4 = links[t].instanceMatrix.array, k = (t === 2 ? 0 : i >> 1) * 16;
      M4[k] = 1; M4[k + 1] = M4[k + 2] = M4[k + 3] = M4[k + 4] = M4[k + 7] = M4[k + 8] = M4[k + 11] = 0; M4[k + 5] = c; M4[k + 6] = -s; M4[k + 9] = s; M4[k + 10] = c; M4[k + 12] = CLX; M4[k + 13] = y; M4[k + 14] = z; M4[k + 15] = 1; }
    for (const m of links) m.instanceMatrix.needsUpdate = true;
  }

  // 前灯
  const spot = new THREE.SpotLight(0xffd6a0, 0, 26, .40, .85, 1.7); spot.castShadow = false; const lampC = V(0, .5385, .966).sub(HT); spot.position.copy(lampC).add(V(0, 0, .014)); spot.target.position.copy(spot.position).add(V(0, -.12, 1)); steer.add(spot, spot.target);

  // 锚点
  const A = (par, p) => { const o = new THREE.Object3D(); o.position.copy(p); par.add(o); return o; };
  const anchors = { saddle: A(group, V(...BIKE.saddle)), headlight: A(steer, lampC.clone().add(V(0, -.001, .012))), frontHub: A(steer, front.position), basket: A(steer, V(0, RK.y + .003, (RK.z0 + RK.z1) / 2).sub(HT)), pedalL: A(pedL, V(0, PEDH, 0)), pedalR: A(pedR, V(0, PEDH, 0)) };
  for (const s of [1, -1]) { const l = leverPt(s), o = A(steer, l.G.clone().sub(HT)); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(l.e, Y, l.e.clone().cross(Y))); anchors[s > 0 ? 'gripL' : 'gripR'] = o; }

  let lastC = NaN, bellT = 0; const C = BIKE.crank;
  function update(st, dt = 0) {
    const a = st.crankAngle || 0, ca = Math.cos(a) * C, sa = Math.sin(a) * C, w0 = (st.speed || 0) / BIKE.wheelR;
    rear.rotation.x = (st.rearAngle || 0) % TAU; front.rotation.x = (st.frontAngle || 0) % TAU; steer.quaternion.setFromAxisAngle(SD, st.steer || 0); uf.uSteer.value = st.steer || 0;
    crank.rotation.x = a % TAU; pedL.position.set(BIKE.pedalX, BB.y - sa, BB.z + ca); pedR.position.set(-BIKE.pedalX, BB.y + sa, BB.z - ca); pedL.rotation.x = st.pedalTiltL || 0; pedR.rotation.x = st.pedalTiltR || 0;
    if (a !== lastC) { cog.rotation.x = (a * BIKE.chainring / BIKE.cog) % TAU; setChain(a); lastC = a; }
    uf.uBrake.value = clamp(st.brake || 0, 0, 1); bellT += dt; const be = st.bell || 0; uf.uBell.value = be * (.6 + .4 * Math.sin(bellT * 190));
    for (let i = 0; i < 2; i++) { const W = wheels[i], an = (i ? st.frontAngle : st.rearAngle) || 0; let w = w0;
      if (dt > 0 && W.prev !== null) { let d = (an - W.prev) % TAU; if (d > PI) d -= TAU; else if (d < -PI) d += TAU; w = Math.abs(d / dt); } W.prev = an; W.w = dt > 0 ? W.w + (w - W.w) * (1 - Math.exp(-14 * dt)) : w;
      const f = smooth(2.5, 11, W.w); W.thin.value = 1 - f; W.k.visible = f < .985; W.k.castShadow = f < .55; W.smear.value = W.w * .0125; W.op.value = smooth(1.5, 8, W.w); W.c.visible = W.op.value > .01; if (!i) uf.uSpin.value = smooth(3, 14, W.w); }
    spot.intensity = 60 * U.uNight.value;
  }
  update({}, 0);
  const all = Object.values(g); const stats = { tris: Math.round((all.reduce((s, q) => s + q.index.count, 0) + links.reduce((s, m) => s + m.geometry.index.count * m.count, 0)) / 3), verts: all.reduce((s, q) => s + q.attributes.position.count, 0), sag: path.sag, aoMs: Math.round(tB - tA), parts: Object.fromEntries(Object.entries(g).map(([k, q]) => [k, q.index.count / 3 | 0]).concat(links.map((m, i) => ['link' + i, m.geometry.index.count / 3]))) };
  return { group, update, anchors, spot, stats };
}
