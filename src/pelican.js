// 白鹈鹕（Pelecanus onocrotalus）。全部羽毛都是真实几何：
//  - 体羽：约一万根，按 (骨架帧, 局部坐标) 烘焙，在顶点着色器里跟随骨架帧纹理变形
//  - 飞羽/覆羽/尾羽：实例化，每帧由翼骨架求出每一根的位置与朝向
//  - 喉囊：带惯性、重力和内容物的弹性曲面
// 坐标系与单车相同：+Z 前进，+X 左手边，原点为后轮接地点。
import * as THREE from 'three';
import { atmosphere, BIKE, clamp, lerp, smooth, damp, rng } from './common.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NB = 24, NN = 39, F_HEAD = 63, F_LEGL = 64, F_LEGR = 65, F_ARM = 66, NF = 72; // 66..71: 左右 肱/前臂/掌  // 身体帧 0..23，颈 24..62，头 63，胫 64/65
const BODY_REST = [V(0, .690, -.215), V(0, .738, -.075), V(0, .812, .115), V(0, .920, .325), V(0, 1.020, .445)];
const PELVIS = V(0, .72, .08);
const NECK_LEN = .62;
const PED_Y = .0065; // 脚掌到踏板轴心
const TIB = .275, TAR = .245;
const HUM = .315, FORE = .40, HAND = .25;

// 身体截面：[t, 半宽, 上高, 下高]
const PROF = [[0, .040, .030, .030], [.08, .066, .050, .054], [.2, .104, .084, .100], [.35, .136, .112, .136], [.52, .154, .130, .152], [.68, .152, .132, .150],
  [.82, .131, .118, .138], [.93, .104, .100, .118], [1, .086, .086, .098]];
const NPROF = [[0, .086, .086, .098], [.08, .076, .077, .087], [.2, .064, .066, .072], [.38, .053, .055, .058], [.6, .046, .048, .050], [.85, .040, .041, .043], [1, .037, .038, .040]];
// 颅骨截面：[z, 半宽, 上高, 下高]
const SKULL = [[-.062, .004, .004, .004], [-.056, .017, .018, .020], [-.044, .027, .028, .031], [-.026, .0335, .0345, .037], [-.004, .0355, .0365, .036], [.020, .034, .034, .031], [.044, .0295, .028, .025], [.066, .0245, .021, .019], [.084, .021, .0155, .015]];
function prof(P, t) { let i = 0; while (i < P.length - 2 && t > P[i + 1][0]) i++; const a = P[i], b = P[i + 1], p = P[Math.max(0, i - 1)], n = P[Math.min(P.length - 1, i + 2)];
  const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), h = b[0] - a[0], o = [];
  for (let k = 1; k < 4; k++) { const m0 = i ? (b[k] - p[k]) / (b[0] - p[0]) * h : b[k] - a[k], m1 = (n[k] - a[k]) / (n[0] - a[0]) * h, u2 = u * u, u3 = u2 * u;
    o.push((2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * m1); } return o; }

const GLSL_FRAME = /* glsl */`
uniform sampler2D uFrames; attribute float aFrame;
void frameAt(float f, out vec3 o, out mat3 m){
  int a = int(floor(f)); int b = f > 62.5 ? a : min(a + 1, 62); float u = fract(f);
  o = mix(texelFetch(uFrames, ivec2(0,a),0).xyz, texelFetch(uFrames, ivec2(0,b),0).xyz, u);
  m = mat3(mix(texelFetch(uFrames, ivec2(1,a),0).xyz, texelFetch(uFrames, ivec2(1,b),0).xyz, u),
           mix(texelFetch(uFrames, ivec2(2,a),0).xyz, texelFetch(uFrames, ivec2(2,b),0).xyz, u),
           mix(texelFetch(uFrames, ivec2(3,a),0).xyz, texelFetch(uFrames, ivec2(3,b),0).xyz, u));
}`;

// 羽片的形状与羽枝，全部解析计算；uv.x∈[-1,1] 横向，uv.y∈[0,1] 由羽根到羽尖
const GLSL_FEATHER = /* glsl */`
float fHash(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float fN(float x, float s){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(fHash(i + s*57.), fHash(i + 1. + s*57.), f); }
// 返回 x: alpha场(>0.5 内部) y: 羽轴 z: 羽枝明暗 w: 边缘
vec4 featherField(vec2 uv, float seed, float kind){
  float z = uv.y, x = uv.x, ax = abs(x), side = x < 0. ? 0. : 1.;
  float h;
  if (kind < .5) { float e = max(z - .52, 0.) / .48; h = smoothstep(-.12, .30, z) * sqrt(max(0., 1. - e*e)); h *= .96; }
  else { float e = max(z - .80, 0.) / .20; float lead = side > .5 ? .40 : .98; h = smoothstep(.0, .10, z) * lead * sqrt(max(0., 1. - pow(e, 1.8))); h *= mix(1., .84, smoothstep(.35,.9,z)); }
  float k = kind < .5 ? 26. : 95.;
  float b = z * k - ax * (kind < .5 ? 7. : 9.);
  float n = fN(b * .55, seed + side), n2 = fN(b * 2.7, seed * 1.7 + side);
  float ragged = (kind < .5 ? .26 : .035) * n2 + (n > .80 ? (kind < .5 ? .25 : .10) * (n - .80) * 5. : 0.);
  float edge = h * (1. - ragged * smoothstep(.2, 1., ax / max(h, .05))) - ax;
  float shaft = 1. - smoothstep(.0, 1., ax / (kind < .5 ? .05 : mix(.055, .018, z)));
  float fw = fwidth(b);
  float barb = mix(.5, .5 + .5 * sin(b * 6.2831 * (kind < .5 ? 1.5 : 1.)), clamp(1.2 - fw * 1.6, 0., 1.));
  return vec4(edge, shaft * smoothstep(1., .75, z), barb, h - ax);
}`;

// 透光与包裹漫反射：羽片很薄，逆光时会亮
function translucent(s, wrap, trans, spec = '.55') {
  s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
    .replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', `float ndl0 = dot( geometryNormal, directLight.direction );
      float dotNL = saturate( (ndl0 + ${wrap.toFixed(3)}) / ${(1 + wrap).toFixed(3)} );
      { float vl = pow(saturate(dot(-geometryViewDir, directLight.direction)), 4.);
        reflectedLight.directDiffuse += directLight.color * material.diffuseColor * (saturate(-ndl0) * .75 + .55 * vl) * vTransCol * ${(trans / Math.PI).toFixed(4)}; }`))
    .replace('#include <common>', '#include <common>\nvec3 vTransCol = vec3(1.,.93,.80);')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${spec}));`);
}

// palette 'brown'：褐鹈鹕（露露）。只在烘焙时改颜色，不改形体
const BROWN = { plume(f, x, y, z, c) { if (f >= 63 && f < 64) { const cr = smooth(.0, .03, y); return [lerp(1.0, 1.02, cr), lerp(.98, .90, cr), lerp(.92, .52, cr)]; }
    if (f >= 23.2 && f < 63) { const u = (f - 23.2) / 39, back = smooth(-.012, .012, y), hi = smooth(.80, .97, u); const a = [lerp(.94, .30, back), lerp(.93, .125, back), lerp(.90, .075, back)], b = [1.0, .93, .66]; return a.map((v, i) => lerp(lerp([.40, .35, .31][i], v, smooth(.02, .16, u)), b[i], hi)); }
    const v = f < 24 ? (y > 0 ? 1.12 : .74) : 1; const st = .82 + .36 * ((Math.sin(x * 310 + z * 90) * .5 + .5)); return [.235 * v * st, .195 * v * st, .165 * v * st]; },
  wing: t => t[0] > .5 ? [t[0] * .27, t[1] * .225, t[2] * .19] : [t[0] * .75, t[1] * .68, t[2] * .6] };
BROWN.pouch = [.34, .15, .07]; BROWN.skin = [.50, .44, .40]; BROWN.leg = [.085, .075, .07]; BROWN.web = [.13, .115, .105];
// palette 'thagus'：秘鲁鹈鹕繁殖羽。深灰褐身体、银白翼板、奶黄头、黑褐后颈带白边、蓝喉囊、红嘴尖、淡灰眼、橄榄脚
const m3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), over = c => c.map((v, i) => v / [.86, .84, .80][i]);
const THAGUS = { plume(f, x, y, z) { const st = .72 + .56 * (Math.sin(x * 260 + z * 70) * .5 + .5);
    if (f >= 63 && f < 64) return over(m3([.80, .74, .56], [.86, .70, .36], smooth(.004, .03, y) * smooth(-.05, .03, z)));
    if (f >= 23.2 && f < 63) { const u = (f - 23.2) / 39, a = Math.atan2(y, Math.abs(x)), dark = [.045, .021, .016], side = [.74, .70, .58]; let c = m3(dark, side, smooth(.62, .30, a) * smooth(-.75, -.45, a)); c = m3(c, [.13, .10, .085], smooth(-.55, -.95, a) * .9); c = m3([.075, .064, .055].map(v => v * st), c, smooth(.03, .22, u)); return over(m3(c, [.82, .74, .50], smooth(.86, .97, u))); }
    if (f < 24) { const low = smooth(.02, -.06, y); return over(m3([.105, .092, .080].map(v => v * st), m3([.060, .052, .046], [.34, .32, .29], smooth(.62, .98, st - .3)), low)); }
    return over([.085 * st, .075 * st, .066 * st]); },
  wing: (t, w) => { const v = t[0] / .85; if (w.tail !== undefined) return [.17 * v, .165 * v, .16 * v]; if (t[0] <= .5) return w.sec ? [.045 * v + .012, .042 * v + .011, .04 * v + .01] : t; if (w.alula !== undefined) return [.10, .09, .08]; if (w.under) return w.c < .3 ? [.13 * v, .115 * v, .10 * v] : [.30 * v, .285 * v, .265 * v]; if (w.kind) return [.52 * v, .51 * v, .47 * v]; return w.c > .9 ? [.40 * v, .395 * v, .375 * v] : w.c > .15 ? [.62 * v, .61 * v, .57 * v] : [.26 * v, .24 * v, .21 * v]; },
  pouch: [.035, .115, .20], skin: [1, 1, 1], leg: [.20, .185, .068], web: [.15, .14, .062], bill: true, key: '-t' };
export function createPelican({ quality = 2, palette = null } = {}) {
  const R = rng(20261), rr = (a, b) => a + (b - a) * R();
  const group = new THREE.Group(); group.name = 'pelican';
  const dens = quality >= 2 ? 1 : quality === 1 ? .72 : .5;

  // ───────────── 骨架帧纹理 ─────────────
  const fdata = new Float32Array(NF * 4 * 4), ftex = new THREE.DataTexture(fdata, 4, NF, THREE.RGBAFormat, THREE.FloatType);
  ftex.minFilter = ftex.magFilter = THREE.NearestFilter; ftex.needsUpdate = true;
  const FR = []; for (let i = 0; i < NF; i++) FR.push({ o: V(), x: V(1), y: V(0, 1), z: V(0, 0, 1) });
  const UP = { uFrames: { value: ftex }, uAir: { value: 0 }, uPhase: { value: 0 }, uWet: { value: 0 }, uYoung: { value: 0 } }; let yg = 0; // yg：1=雏鸟（绒毛、短嘴、小翅膀、大头），0=成鸟
  const local = (f, x, y, z, out) => { const q = FR[f]; return out.set(q.o.x + q.x.x * x + q.y.x * y + q.z.x * z, q.o.y + q.x.y * x + q.y.y * y + q.z.y * z, q.o.z + q.x.z * x + q.y.z * y + q.z.z * z); };
  const dirOf = (f, x, y, z, out) => { const q = FR[f]; return out.set(q.x.x * x + q.y.x * y + q.z.x * z, q.x.y * x + q.y.y * y + q.z.y * z, q.x.z * x + q.y.z * y + q.z.z * z); };

  // ───────────── 皮肤底模 ─────────────
  const sk = { p: [], n: [], f: [], c: [], i: [] };
  const col = new THREE.Color();
  function tube(rings, seg, color) {
    const base = sk.p.length / 3;
    rings.forEach((r, ri) => { for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), h = s > 0 ? r.hu : r.hd;
      sk.p.push(r.w * c, h * s, r.z); const nx = c / r.w, ny = s / h, l = Math.hypot(nx, ny), slope = r.sl || 0; sk.n.push(nx / l, ny / l, -slope); sk.f.push(r.f); color(r.w * c, h * s, r.z, col); sk.c.push(col.r, col.g, col.b);
      if (ri && j < seg) { const q = base + ri * (seg + 1) + j, p = q - seg - 1; sk.i.push(p, p + 1, q, q, p + 1, q + 1); } } });
  }
  const white = (x, y, z, c) => c.setRGB(.70, .67, .62);
  const bareFace = (x, y, z) => { // 眼周到喙基的裸皮：>0 为裸皮
    const dz = (z - .036) / .036, dy = (y - .006 - .10 * (z - .02)) / .021, fore = z > .058 ? (z - .058) * 40 : 0;
    return 1 - Math.sqrt(Math.max(dz, 0) ** 2 * .1 + Math.min(dz, 0) ** 2 + dy * dy) + fore - (y > .018 && z < .07 ? .5 : 0); };
  const rings = [];
  for (let i = 0; i < NB; i++) { const [w, hu, hd] = prof(PROF, i / (NB - 1)); rings.push({ f: i, z: 0, w: w * .925, hu: hu * .925, hd: hd * .925 }); }
  for (let i = 0; i < NN; i++) { const [w, hu, hd] = prof(NPROF, (i + 1) / NN); rings.push({ f: NB + i, z: 0, w: w * .96, hu: hu * .96, hd: hd * .96 }); }
  tube(rings, 36, white);
  tube(Array.from({ length: 33 }, (_, i) => { const z = lerp(-.0619, .084, i / 32), [w, hu, hd] = prof(SKULL, z); return { f: F_HEAD, z, w, hu, hd }; }), 40, (x, y, z, c) => {
    const b = smooth(-.06, .10, bareFace(x, y, z)); c.setRGB(lerp(.80, .92, b), lerp(.77, .52, b), lerp(.72, .37, b)); });
  // 胫（羽毛覆盖的“鸡腿”）：帧原点在膝，-Z 指向踝
  for (const f of [F_LEGL, F_LEGR]) tube([[.132, .001, .001], [.128, .013, .013], [.105, .037, .039], [.07, .051, .054], [.02, .055, .059], [-.03, .057, .062], [-.08, .046, .049], [-.13, .032, .035], [-.17, .021, .023], [-.20, .0135, .0145], [-.225, .011, .012]]
    .map(([z, w, h]) => ({ f, z, w, hu: h, hd: h })), 16, white);
  const ARM = [[HUM, .043, .031], [FORE, .031, .021], [HAND, .022, .007]];
  for (let k = 0; k < 2; k++) ARM.forEach(([L, r0, r1], j) => tube([-.4, -.2, 0, .25, .5, .75, 1, 1.03, 1.05].map(u => { const r = u < 0 ? r0 * Math.sqrt(1 - (u / .42) ** 2) : lerp(r0, r1, Math.min(u, 1)) * (u > 1 ? (1.06 - u) * 16 : 1); return { f: F_ARM + k * 3 + j, z: u < 0 ? u * r0 * 2.4 : u * L, w: r, hu: r * .9, hd: r * .9 }; }), 14, white));
  const skinGeo = new THREE.BufferGeometry();
  if (palette === 'thagus') for (let i = 0; i < sk.f.length; i++) { const f = sk.f[i], x = sk.p[i * 3], y = sk.p[i * 3 + 1], z = sk.p[i * 3 + 2]; let c = [.06, .053, .047]; if (f >= 63 && f < 64) c = m3([.55, .49, .33], [.055, .045, .045], smooth(-.12, -.06, bareFace(x, y, z))); else if (f >= 23.2) { const p = THAGUS.plume(f, x, y, z); c = p.map((v, k) => v * .62 * [.86, .84, .80][k]); } for (let k = 0; k < 3; k++) sk.c[i * 3 + k] = c[k]; }
  skinGeo.setAttribute('position', new THREE.Float32BufferAttribute(sk.p, 3)); skinGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sk.n, 3));
  skinGeo.setAttribute('aFrame', new THREE.Float32BufferAttribute(sk.f, 1)); skinGeo.setAttribute('color', new THREE.Float32BufferAttribute(sk.c, 3)); skinGeo.setIndex(sk.i);
  const FRAME_V = s => { s.uniforms.uFrames = UP.uFrames; s.uniforms.uAir = UP.uAir; s.uniforms.uPhase = UP.uPhase; s.uniforms.uYoung = UP.uYoung;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAir, uPhase, uYoung;\n' + GLSL_FRAME)
      .replace('#include <beginnormal_vertex>', 'vec3 fo; mat3 fm; frameAt(aFrame, fo, fm); vec3 objectNormal = fm * normal;')
      .replace('#include <begin_vertex>', '#ifndef USE_BEGINNORMAL_DONE\n#endif\nvec3 transformed = fo + fm * (position * vec3(1. + .16 * uYoung, 1. + .16 * uYoung, 1.));'); };
  const skinMat = atmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide }), s => { FRAME_V(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= .4; reflectedLight.indirectDiffuse *= .8;').replace('#include <normal_fragment_maps>', `{ vec3 sp = vAtmosPos * 900.; float w = vnoise(sp.xy + sp.z) - .5; normal = normalize(normal + w * .14 * vec3(1.,-1.,0.)); }`); }, 'pskin');
  const depthOf = extra => { const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uFrames = UP.uFrames; s.uniforms.uAir = UP.uAir; s.uniforms.uPhase = UP.uPhase; extra(s); }; m.customProgramCacheKey = () => extra.toString(); return m; };
  const skin = new THREE.Mesh(skinGeo, skinMat); skin.frustumCulled = false; skin.castShadow = skin.receiveShadow = true;
  skin.customDepthMaterial = depthOf(s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL_FRAME).replace('#include <begin_vertex>', 'vec3 fo; mat3 fm; frameAt(aFrame, fo, fm); vec3 transformed = fo + fm * position;'); });
  group.add(skin);

  // ───────────── 体羽 ─────────────
  const pl = { p: [], n: [], uv: [], f: [], d: [], c: [], i: [] };
  const t1 = V(), t2 = V(), t3 = V();
  // 在帧 f 的局部点 p、表面法线 n 处放一根羽毛，朝 flow 方向伸出
  function plume(f, p, n, flow, len, wid, lift, curl, tint, segs = 3, sway = 1) {
    const base = pl.p.length / 3, seed = R(), side = t1.crossVectors(n, flow).normalize().clone(), fl = t2.crossVectors(side, n).normalize().clone();
    const jit = rr(-.16, .16); fl.addScaledVector(side, jit).normalize(); side.crossVectors(n, fl).normalize();
    for (let k = 0; k <= segs; k++) { const u = k / segs, a = lift - curl * u; // 先翘后贴
      const up = len * (Math.sin(lift) * u - curl * u * u * .5), fw = len * u * Math.cos(a);
      for (const sx of [-1, 1]) { const w = wid * .5 * sx, droop = -Math.abs(sx) * wid * .13;
        pl.p.push(p.x + fl.x * fw + side.x * w + n.x * (up + droop), p.y + fl.y * fw + side.y * w + n.y * (up + droop), p.z + fl.z * fw + side.z * w + n.z * (up + droop));
        const nl = t3.copy(n).addScaledVector(side, sx * .34).addScaledVector(fl, Math.sin(a) * -.55).normalize(); pl.n.push(nl.x, nl.y, nl.z);
        pl.uv.push(sx, u); pl.f.push(f); pl.d.push(seed, sway * len * 9); pl.c.push(tint[0], tint[1], tint[2]);
        if (k && sx > 0) { const q = base + k * 2; pl.i.push(q - 2, q - 1, q, q, q - 1, q + 1); } } } }
  const flow = V(0, 0, -1), P0 = V(), N0 = V();
  const ringPt = (w, hu, hd, a) => { const c = Math.cos(a), s = Math.sin(a), h = s > 0 ? hu : hd; P0.set(w * c, h * s, 0); N0.set(c / w, s / h, 0).normalize(); };
  const FL = V(); // 沿体表朝尾端的方向：半径变化也要跟上，否则羽毛会扎进身体
  const surfFlow = (P, t, a, Lz, dt) => { const A = prof(P, clamp(t, 0, 1)), B = prof(P, clamp(t - dt, 0, 1)), s = Math.sin(a), hA = s > 0 ? A[1] : A[2], hB = s > 0 ? B[1] : B[2], real = clamp(t, 0, 1) - clamp(t - dt, 0, 1); if (real < 1e-4) return FL.set(0, 0, -1); FL.set((B[0] - A[0]) * Math.cos(a), (hB - hA) * s, -real * Lz).normalize(); N0.addScaledVector(FL, -N0.dot(FL)).normalize(); return FL; };
  { // 躯干：沿轴向密排，交错
    const rows = Math.round(58 * dens + 12);
    for (let i = 0; i < rows; i++) { const t = i / (rows - 1), [w, hu, hd] = prof(PROF, t), circ = Math.PI * (w + (hu + hd) / 2), big = Math.max(Math.sin(Math.PI * clamp(t * 1.02, 0, 1)), smooth(.5, .7, t) * .8), n = Math.round(circ / lerp(.011, .0165, big) * Math.sqrt(dens));
      for (let j = 0; j < n; j++) { const a = (j + (i % 2) * .5 + rr(-.25, .25)) / n * Math.PI * 2; ringPt(w, hu, hd, a);
        const top = smooth(-.1, .7, Math.sin(a)), breast = smooth(.62, .95, t) * smooth(.3, -.5, Math.sin(a));
        const L = lerp(.034, .062, big) * lerp(1, 1.32, top * smooth(.25, .6, t) * smooth(1, .75, t)), v = rr(.93, 1.03);
        N0.z = 0; surfFlow(PROF, t, a, .76, .05);
        plume(t * (NB - 1), P0, N0, FL, L * rr(.85, 1.15), L * rr(.50, .64), rr(.08, .30), .42, [.86 * v, (.845 - .035 * breast) * v, (.815 - .11 * breast) * v], 3); } } }
  { // 颈：细密的绒状羽，基部逐渐变大
    const rows = Math.round(118 * dens);
    for (let i = 0; i < rows; i++) { const t = (i + .5) / rows, [w, hu, hd] = prof(NPROF, t), circ = Math.PI * (w + (hu + hd) / 2), big = 1 - smooth(0, .35, t), n = Math.round(circ / lerp(.0062, .0125, big) * Math.sqrt(dens));
      for (let j = 0; j < n; j++) { const a = (j + (i % 2) * .5 + rr(-.3, .3)) / n * Math.PI * 2; ringPt(w, hu, hd, a); surfFlow(NPROF, t, a, NECK_LEN, .04); const L = lerp(.0195, .046, big) * rr(.8, 1.25), v = rr(.92, 1.02);
        plume(NB - 1 + t * (NN - .2), P0, N0, FL, L, L * lerp(.36, .54, big), rr(.10, .26), .36, [.86 * v, .84 * v, .80 * v], 2, .8); } } }
  { // 头：极短的绒羽 + 枕后蓬松冠羽
    const n = Math.round(2600 * dens);
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = lerp(-.060, .074, t), [w, hu, hd] = prof(SKULL, z), a = i * 2.39996; ringPt(w, hu, hd, a); P0.z = z; if (bareFace(P0.x, P0.y, z) > -.10) continue;
      const [w2, h2] = prof(SKULL, Math.min(.084, z + .006)), [w1, h1] = prof(SKULL, Math.max(-.062, z - .006)); N0.z = -(w2 + h2 - w1 - h1) / .024; N0.normalize(); const L = rr(.010, .0165), v = rr(.92, 1.02);
      plume(F_HEAD, P0, N0, flow, L, L * .42, rr(.12, .3), .35, [.86 * v, .84 * v, .80 * v], 1, .5); }
    for (let i = 0; i < 74 * dens; i++) { const a = rr(.10, .9) * Math.PI, z = rr(-.054, -.022), [w, hu, hd] = prof(SKULL, z); ringPt(w, hu, hd, a); P0.z = z; N0.z = -.45; N0.normalize();
      const L = rr(.035, .082), v = rr(.92, 1.03); plume(F_HEAD, P0, N0, V(rr(-.25, .25), rr(-.42, .02), -1).normalize(), L, L * .13, rr(.12, .42), rr(.2, .7), [.88 * v, .855 * v, .80 * v], 4, 1.8); } }
  for (const f of [F_LEGL, F_LEGR]) for (let i = 0; i < 1050 * dens; i++) { const t = Math.pow(R(), .8), z = lerp(.128, -.205, 1 - t * .985), a = i * 2.39996; // 胫羽
    const tb = [[.13, .018], [.105, .044], [.07, .060], [.02, .064], [-.03, .067], [-.08, .054], [-.13, .038], [-.17, .025], [-.21, .013]]; let k = 0; while (k < 7 && z < tb[k + 1][0]) k++; const slope = (tb[k][1] - tb[k + 1][1]) / (tb[k][0] - tb[k + 1][0]); const r = lerp(tb[k][1], tb[k + 1][1], (tb[k][0] - z) / (tb[k][0] - tb[k + 1][0]));
    ringPt(r, r * 1.07, r * 1.07, a); P0.z = z; N0.z = -slope; N0.normalize(); const L = lerp(.022, .046, smooth(.01, .06, r)) * rr(.8, 1.2), v = rr(.92, 1.03); plume(f, P0, N0, flow, L, L * .52, rr(.10, .24), .4, [.86 * v, .84 * v, .80 * v], 2, .7); }
  for (let k = 0; k < 2; k++) ARM.forEach(([L, r0, r1], j) => { const n = Math.round([620, 760, 420][j] * dens); for (let i = 0; i < n; i++) { // 翼臂：细密小覆羽裹住前缘
    const u = lerp(j ? -.10 : 0, 1.015, (i + R()) / n), a = i * 2.39996, r = u < 0 ? r0 * Math.sqrt(Math.max(.1, 1 - (u / .105) ** 2)) : lerp(r0, r1, u); P0.set(r * Math.cos(a), r * .9 * Math.sin(a), u * L); N0.set(Math.cos(a), Math.sin(a), 0);
    const ln = lerp(.040, .024, (j + u) / 3) * rr(.85, 1.2), v = rr(.93, 1.03); plume(F_ARM + k * 3 + j, P0, N0, V(.9, rr(-.12, .12), .42).normalize(), ln, ln * .62, rr(.10, .22), .4, [.86 * v, .845 * v, .815 * v], 2, .5); } });
  const PAL = palette === 'brown' ? BROWN : palette === 'thagus' ? THAGUS : null, TH = PAL === THAGUS, KY = TH ? '-t' : ''; if (PAL) for (let i = 0; i < pl.f.length; i++) { const c = PAL.plume(pl.f[i], pl.p[i * 3], pl.p[i * 3 + 1], pl.p[i * 3 + 2]); for (let k = 0; k < 3; k++) pl.c[i * 3 + k] *= c[k]; }
  const plGeo = new THREE.BufferGeometry();
  plGeo.setAttribute('position', new THREE.Float32BufferAttribute(pl.p, 3)); plGeo.setAttribute('normal', new THREE.Float32BufferAttribute(pl.n, 3)); plGeo.setAttribute('fuv', new THREE.Float32BufferAttribute(pl.uv, 2));
  plGeo.setAttribute('aFrame', new THREE.Float32BufferAttribute(pl.f, 1)); plGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(pl.d, 2)); plGeo.setAttribute('color', new THREE.Float32BufferAttribute(pl.c, 3)); plGeo.setIndex(pl.i);
  const PLUME_POS = `vec3 transformed = fo + fm * (position * vec3(1. + .16 * uYoung, 1. + .16 * uYoung, 1.)); transformed += (objN * (.35 + .65 * fract(aSeed.x * 7.3)) + (vec3(fract(aSeed.x * 31.), fract(aSeed.x * 57.), fract(aSeed.x * 91.)) - .5) * .9) * fuv.y * uYoung * min(aSeed.y, .5) * .085; { float a2 = fuv.y * fuv.y, ph = aSeed.x * 6.28;
      float g = sin(uPhase * (1.6 + aSeed.x) + ph + fo.z * 9.) * .5 + sin(uPhase * 2.9 + ph * 2.3) * .3;
      transformed += objN * a2 * aSeed.y * (.0011 + .0052 * uAir) * (g + .55 * uAir); }`;
  const plMat = atmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: THREE.DoubleSide, alphaToCoverage: true, alphaTest: .5 }), s => {
    s.uniforms.uFrames = UP.uFrames; s.uniforms.uAir = UP.uAir; s.uniforms.uPhase = UP.uPhase; s.uniforms.uWet = UP.uWet; s.uniforms.uYoung = UP.uYoung;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAir, uPhase, uYoung; attribute vec2 fuv, aSeed; varying vec2 vF; varying float vSeed;\n' + GLSL_FRAME)
      .replace('#include <beginnormal_vertex>', 'vec3 fo; mat3 fm; frameAt(aFrame, fo, fm); vec3 objN = fm * normal; vec3 objectNormal = objN; vF = fuv; vSeed = aSeed.x;')
      .replace('#include <begin_vertex>', PLUME_POS);
    translucent(s, .32, .42);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; varying float vSeed; uniform float uWet, uYoung;\n' + GLSL_FEATHER)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <alphatest_fragment>', `vec4 ff = featherField(vF, vSeed, 0.);
        float fwA = fwidth(ff.x); diffuseColor.a = clamp(ff.x / max(fwA, 1e-4) + .5 + clamp(fwA * 2.2 - .35, 0., .6), 0., 1.);
        #ifdef ALPHA_TO_COVERAGE
          if (diffuseColor.a < .02) discard;
        #else
          if (diffuseColor.a < .5) discard;
        #endif
        float ao = mix(.74, 1., smoothstep(.0, .72, vF.y)) * mix(.90, 1., smoothstep(.0,.35,ff.w));
        diffuseColor.rgb *= ao * (1. - .05 * ff.y) * mix(.93, 1.02, ff.z) * mix(1., .78, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50, .455, .40) * mix(.62, 1.12, vF.y) * (.86 + .28 * vSeed) * mix(1., .72, uWet), uYoung * .88);`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.7, 1., ao) * 1.4; reflectedLight.indirectSpecular *= .35; reflectedLight.directSpecular *= .6;'); }, 'plume');
  const plumage = new THREE.Mesh(plGeo, plMat); plumage.frustumCulled = false; plumage.receiveShadow = true; plumage.castShadow = false; group.add(plumage);

  // ───────────── 飞羽、覆羽、尾羽 ─────────────
  const WING = []; // {side,t,c,kind,len,wid,...}
  const nSec = 26, nPri = 10, nTer = 11;
  const tE = HUM / (HUM + FORE + HAND), tW = (HUM + FORE) / (HUM + FORE + HAND);
  const add = o => WING.push(o);
  for (const side of [1, -1]) {
    for (let i = 0; i < nTer; i++) { const u = i / (nTer - 1), v = rr(.95, 1.02); add({ side, t: lerp(.10, tE * .98, u), c: 1, kind: 1, len: lerp(.17, .235, u), wid: .092, h: .004 + i * .0009, tint: [.80 * v, .785 * v, .75 * v], bend: .02, tilt: 0 }); }
    for (let i = 0; i < nSec; i++) { const u = i / (nSec - 1), g = lerp(.16, .035, smooth(.0, .55, u)); add({ side, t: lerp(tE, tW * .985, u), c: 1, kind: 1, len: lerp(.270, .285, u) * rr(.98, 1.02), wid: .064, h: -.001 - i * .0006, tint: [g, g * .97, g * .95], bend: .035, tilt: 0, sec: 1 }); }
    for (let i = 0; i < nPri; i++) { const u = i / (nPri - 1), len = [.33, .36, .395, .43, .465, .50, .53, .545, .535, .50][i]; add({ side, t: lerp(tW, .995, u), c: 1, kind: 1, len, wid: lerp(.088, .060, u), h: -.014 - i * .0008, tint: [.028, .026, .026], bend: .075, tilt: 0, pri: u }); }
    // 上下覆羽
    const row = (n, t0, t1_, c, L0, L1, w, h, tilt, tint, under = 0) => { n = Math.round(n * lerp(.7, 1, dens)); for (let i = 0; i < n; i++) { const u = (i + (Math.round(c * 10) % 2) * .5) / n, v = rr(.94, 1.03); const L = lerp(L0, L1, u) * rr(.93, 1.07);
      add({ side, t: lerp(t0, t1_, u), c, kind: 0, len: L, wid: L * w, h: h + rr(0, .0015), tilt, tint: [tint[0] * v, tint[1] * v, tint[2] * v], bend: .01, under }); } };
    const W = [.86, .845, .815], PC = [.10, .096, .094];
    row(34, .06, tW, 1.05, .125, .125, .46, .013, .05, W); row(13, tW, .985, 1.05, .15, .125, .32, .010, .04, PC);
    row(38, .05, tW, .78, .095, .095, .52, .021, .07, W); row(14, tW, .985, .75, .10, .08, .42, .016, .06, W);
    for (const [c, L, n] of [[.56, .074, 44], [.38, .064, 48], [.21, .056, 50], [.07, .050, 50]]) row(n, .03, .99, c, L, L * .72, .58, .024 - Math.abs(c - .4) * .018, .10, W);
    row(34, .06, tW, 1.05, .135, .13, .46, -.020, -.02, W, 1); row(13, tW, .985, 1.05, .14, .11, .32, -.032, -.015, [.42, .41, .40], 1);
    for (const [c, L, n] of [[.72, .095, 36], [.42, .075, 42], [.14, .062, 44]]) row(n, .04, .985, c, L, L * .72, .58, -.018 + Math.abs(c - .4) * .012, -.08, W, 1);
    // 小翼羽：握把时像手指一样扣住把套
    for (let i = 0; i < 4; i++) add({ side, alula: i, t: tW, c: 0, kind: 0, len: .082 - i * .010, wid: .034, h: 0, tilt: 0, tint: [.84, .825, .79], bend: -.045 });
  }
  const nTail = 22; for (let i = 0; i < nTail; i++) { const v = rr(.95, 1.02); add({ tail: (i / (nTail - 1)) * 2 - 1, kind: 1, len: lerp(.215, .165, Math.abs((i / (nTail - 1)) * 2 - 1)), wid: .046, tint: [.84 * v, .825 * v, .79 * v], bend: .012, side: i < nTail / 2 ? 1 : -1 }); }
  const wg = new THREE.BufferGeometry(); { const p = [], n = [], uv = [], ix = [], sx = 4, sz = 9; for (let k = 0; k <= sz; k++) for (let j = 0; j <= sx; j++) { const x = j / sx * 2 - 1, z = k / sz; p.push(x * .5, 0, z); n.push(0, 1, 0); uv.push(x, z); if (k && j) { const q = k * (sx + 1) + j; ix.push(q - sx - 2, q - 1, q - sx - 1, q - sx - 1, q - 1, q); } }
    wg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); wg.setAttribute('fuv', new THREE.Float32BufferAttribute(uv, 2)); wg.setIndex(ix); }
  if (PAL) for (const w of WING) w.tint = PAL.wing(w.tint, w);
  const NW = WING.length, aA = new Float32Array(NW * 4), aT = new Float32Array(NW * 3), aB = new THREE.InstancedBufferAttribute(new Float32Array(NW), 1);
  WING.forEach((w, i) => { w.i = i; aA.set([R(), w.kind, w.side, w.pri !== undefined ? 1 : w.sec ? .6 : .25], i * 4); aT.set(w.tint, i * 3); aB.array[i] = w.bend; });
  wg.setAttribute('aInfo', new THREE.InstancedBufferAttribute(aA, 4)); wg.setAttribute('aTint', new THREE.InstancedBufferAttribute(aT, 3)); wg.setAttribute('aBend', aB); aB.setUsage(THREE.DynamicDrawUsage);
  const WV = `vec3 transformed = position; { float z2 = fuv.y * fuv.y; float L = length(instanceMatrix[2].xyz);
      transformed.y += aBend * z2 - abs(fuv.x) * abs(fuv.x) * .055 * length(instanceMatrix[0].xyz) + aInfo.w * z2 * L * (.004 + .035 * uAir) * sin(uPhase * 3.1 + aInfo.x * 6.28 + fuv.x) * .5; }`;
  const wgMat = atmosphere(new THREE.MeshStandardMaterial({ roughness: .62, side: THREE.DoubleSide, alphaToCoverage: true, alphaTest: .5 }), s => {
    s.uniforms.uAir = UP.uAir; s.uniforms.uPhase = UP.uPhase; s.uniforms.uYoung = UP.uYoung;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAir, uPhase; attribute vec2 fuv; attribute vec4 aInfo; attribute vec3 aTint; attribute float aBend; varying vec2 vF; varying vec4 vI; varying vec3 vT;')
      .replace('#include <beginnormal_vertex>', 'float iw = length(instanceMatrix[0].xyz), il = length(instanceMatrix[2].xyz); vec3 objectNormal = normalize(vec3(fuv.x * .22, 1., -2. * aBend * fuv.y / il)) * vec3(iw, 1., il); vF = vec2(fuv.x * -aInfo.z, fuv.y); vI = aInfo; vT = aTint;')
      .replace('#include <begin_vertex>', WV);
    translucent(s, .18, .85, '.16');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; varying vec4 vI; varying vec3 vT; uniform float uYoung;\n' + GLSL_FEATHER)
      .replace('#include <alphatest_fragment>', `vec4 ff = featherField(vF, vI.x, vI.y);
        float fwA = fwidth(ff.x); diffuseColor.a = clamp(ff.x / max(fwA, 1e-4) + .5 + clamp(fwA * 2.2 - .35, 0., .6), 0., 1.);
        #ifdef ALPHA_TO_COVERAGE
          if (diffuseColor.a < .02) discard;
        #else
          if (diffuseColor.a < .5) discard;
        #endif
        vec3 tint = mix(vT, vec3(.44, .40, .35), uYoung * .9); if (uYoung < .5 && vI.w > .5 && vI.w < .9) tint = mix(tint, vec3(.17,.166,.162), smoothstep(-.1, -.95, vF.x) * .7);
        float ao = mix(.6, 1., smoothstep(0., .6, vF.y));
        diffuseColor.rgb = tint * ao * mix(.90, 1.06, ff.z); diffuseColor.rgb = mix(diffuseColor.rgb, vI.y > .5 ? mix(vec3(.16,.13,.11), vec3(.62,.58,.5), step(.5, vT.r)) : diffuseColor.rgb, ff.y * .75);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .55, vI.y * step(vT.r, .5)) + (ff.z - .5) * .12;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(.7, 1., ao) * (vT.r > .5 ? 1.4 : 1.); reflectedLight.indirectSpecular *= vT.r > .5 ? .4 : .16;'); }, 'wingf');
  const wings = new THREE.InstancedMesh(wg, wgMat, NW); wings.frustumCulled = false; wings.castShadow = wings.receiveShadow = true; wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wings.customDepthMaterial = depthOf(s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAir, uPhase; attribute vec2 fuv; attribute vec4 aInfo; attribute float aBend; varying vec2 vF; varying vec4 vI;').replace('#include <begin_vertex>', WV + ' vF = vec2(fuv.x * -aInfo.z, fuv.y); vI = aInfo;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; varying vec4 vI;\n' + GLSL_FEATHER).replace('#include <alphatest_fragment>', 'if (featherField(vF, vI.x, vI.y).x < 0.) discard;'); });
  group.add(wings);
  // ───────────── 头：眼、上喙、下喙、喉囊 ─────────────
  let HSC = 1.16; const HS = V(1.16, 1.16, 1.16), head = new THREE.Group(); head.matrixAutoUpdate = false; group.add(head);
  let BL = .44; // 喙长（随成长变）
  const horn = (hook) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .45, clearcoatRoughness: .32, side: THREE.DoubleSide });
  const hornHook = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + (vnoise(vBillUv * vec2(60., 14.)) - .5) * .25;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float g = fbm(vBillUv * vec2(9., 60.)); float sp = vnoise(vBillUv * vec2(120., 70.)); diffuseColor.rgb *= .80 + .34 * g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33,.16,.13), smoothstep(.80,.95,sp) * .25); }`)
      .replace('#include <common>', '#include <common>\nvarying vec2 vBillUv;');
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBillUv; attribute vec2 auv;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vBillUv = auv;'); };
  const billW = u => { const base = lerp(.0225, .0132, smooth(0, .5, u)), sp = lerp(0, .0056, smooth(.45, .84, u)); return (base + sp) * (u > .88 ? Math.sqrt(Math.max(0, 1 - ((u - .88) / .122) ** 2)) : 1); };
  const billY = u => .003 - .012 * u - .006 * u * u; // 上喙腹面高度
  const mk = (NU, NVv, fn) => { const p = [], uv = [], c = [], ix = []; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NVv; j++) { const q = fn(i / NU, j / NVv); p.push(q[0], q[1], q[2]); c.push(q[3], q[4], q[5]); uv.push(i / NU, j / NVv); if (i && j) { const k = i * (NVv + 1) + j, m = k - NVv - 1; ix.push(m - 1, k - 1, m, m, k - 1, k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('auv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const upper = new THREE.Mesh(mk(64, 28, (u, v) => { // 上喙：扁平、中脊隆起、末端红色甲钩
    const a = v * Math.PI * 2, w = Math.max(billW(u), .0008), th = lerp(.0165, .0050, Math.pow(u, .75)), ridge = Math.exp(-((Math.cos(a) * w / .0055) ** 2)) * lerp(.0035, .0028, u);
    const s = Math.sin(a), hook = u > .93 ? ((u - .93) / .07) : 0; let y = billY(u) + (s > 0 ? s * th * .75 + ridge * smooth(0, .4, s) : s * .0026) - hook * hook * .013 * (1);
    let c = mix3([.46, .49, .56], [.60, .56, .52], smooth(.1, .7, u)); c = mix3(c, [.74, .33, .27], smooth(.55, .98, Math.abs(Math.cos(a))) * .62); c = mix3(c, [.80, .60, .28], Math.exp(-((Math.cos(a) * w / .006) ** 2)) * .22 * (s > 0 ? 1 : 0));
    c = mix3([.80, .50, .36], c, smooth(0, .13, u)); if (TH) { c = mix3([.72, .63, .42], [.66, .50, .33], smooth(.2, .75, u)); c = mix3(c, [.52, .06, .035], smooth(.50, .86, u + .12 * Math.abs(Math.cos(a))) * .92); c = mix3([.05, .04, .035], mix3([.80, .56, .16], c, smooth(.05, .16, u)), smooth(.005, .045, u)); c = mix3(c, [.75, .52, .16], smooth(.95, .975, u)); } else c = mix3(c, [.72, .10, .05], smooth(.925, .955, u)); return [Math.cos(a) * w, y, .056 + u * (BL + .014), ...c]; }), atmosphere(horn(), hornHook, 'horn'));
  upper.castShadow = upper.receiveShadow = true; head.add(upper);
  // 眼
  const eyeMat = atmosphere(new THREE.MeshPhysicalMaterial({ roughness: .06, clearcoat: 1, clearcoatRoughness: .02, color: 0xffffff }), s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vE = normalize(position);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <color_fragment>', `float er = acos(clamp(vE.x, -1., 1.)); float an = atan(vE.y, vE.z);
      vec3 iris = mix(${TH ? 'vec3(.30,.34,.36), vec3(.52,.55,.54)' : 'vec3(.20,.035,.012), vec3(.42,.12,.03)'}, vnoise(vec2(an * 9., er * 8.))); diffuseColor.rgb = mix(vec3(.004), iris, smoothstep(.50,.56,er)); diffuseColor.rgb *= 1. - smoothstep(.92, 1.12, er) * .95;`); }, 'eye' + KY);
  const eyes = [], lids = []; for (const side of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.0088, 28, 20), eyeMat); e.position.set(side * .0268, .0125, .021); e.rotation.set(0, side > 0 ? -.20 : Math.PI + .20, .12); head.add(e); eyes.push(e);
    const skinM = atmosphere(new THREE.MeshStandardMaterial({ color: TH ? new THREE.Color(.10, .095, .10) : new THREE.Color(.80, .43, .27), roughness: .55 }), null, 'lid');
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.0086, .0019, 10, 28), skinM); ring.position.set(side * .0302, .0125, .0218); ring.rotation.y = Math.PI / 2 - side * .20; head.add(ring);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(.0094, 20, 12, 0, Math.PI * 2, 0, Math.PI * .5), skinM); lid.position.copy(e.position); head.add(lid); lids.push(lid); }
  // 下喙 + 喉囊：下颌组绕颌关节张开
  const JU = 34, JV = 22; const pouchG = new THREE.BufferGeometry(), pp = new Float32Array((JU + 1) * (JV + 1) * 3), pav = new Float32Array((JU + 1) * (JV + 1) * 2);
  { const ix = []; for (let i = 0; i <= JU; i++) for (let j = 0; j <= JV; j++) { const k = i * (JV + 1) + j; pav[k * 2] = i / JU; pav[k * 2 + 1] = j / JV; if (i && j) { const m = k - JV - 1; ix.push(m - 1, m, k - 1, m, k, k - 1); } } pouchG.setIndex(ix); }
  const ppA = new THREE.BufferAttribute(pp, 3); ppA.setUsage(THREE.DynamicDrawUsage); pouchG.setAttribute('position', ppA); pouchG.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pp.length), 3)); pouchG.setAttribute('auv', new THREE.BufferAttribute(pav, 2));
  const pouchMat = atmosphere(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(.93, .53, .075), roughness: .46, clearcoat: .25, clearcoatRoughness: .5, side: THREE.DoubleSide }), s => { s.uniforms.uFillV = UP.uFillV;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPv; attribute vec2 auv;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vPv = auv;'); translucent(s, .12, .85, '.6');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPv; uniform float uFillV;')
      .replace('vec3(1.,.93,.80)', TH ? 'vec3(.30,.55,.72)' : 'vec3(1.,.56,.15)').replace('#include <color_fragment>', `
        float c0 = abs(vPv.y - .5) * 2.; vec2 q = vec2(vPv.x * 5., vPv.y * 2.6); vec2 wq = q + vec2(vnoise(q * 3.), vnoise(q * 3. + 9.)) * .45;
        float r1 = 1. - abs(vnoise(wq * vec2(2.4, 1.5)) * 2. - 1.), r2 = 1. - abs(vnoise(wq * vec2(5.5, 4.) + 17.) * 2. - 1.); float vein = smoothstep(.93, 1., r1) * .7 + smoothstep(.95, 1., r2) * .35; float ve = 0.;
        diffuseColor.rgb = mix(diffuseColor.rgb, ${TH ? 'vec3(.012,.045,.10)' : 'vec3(.86,.27,.09)'}, smoothstep(.45, .0, vPv.x) * .30 + smoothstep(.72,1.,c0) * .30 + (vnoise(q * 1.7 + 3.) - .5) * .22);
        diffuseColor.rgb = mix(diffuseColor.rgb, ${TH ? 'vec3(.015,.03,.07), max(vein * .5, smoothstep(.35, .9, sin(vPv.y * 58. + vnoise(q * 2.) * 3.)) * .42)' : 'vec3(.62,.12,.05), vein * .38'});
        vTransCol *= mix(1. - .45 * smoothstep(.45, 1., c0), mix(.30, 1., smoothstep(.05, .62, c0)) * (1. - .55 * smoothstep(.72, 1., c0)), uFillV); vTransCol.gb *= mix(vec2(1.), mix(vec2(.62, .4), vec2(1.), smoothstep(.0, .6, c0)), uFillV);`)
      .replace('#include <normal_fragment_maps>', `float wr = vnoise(vec2(vPv.x * 16., c0 * 60.)) - .5; normal = normalize(normal + vec3(wr, -wr, 0.) * .16 * (1. - .7 * uFillV));`); }, 'pouch' + KY);
  UP.uFillV = { value: 0 }; if (PAL) { pouchMat.color.setRGB(...PAL.pouch); skinMat.color.setRGB(...PAL.skin); }
  const pouch = new THREE.Mesh(pouchG, pouchMat); pouch.frustumCulled = false; pouch.castShadow = true; head.add(pouch);
  const RU = 40, RV = 8, ramG = new THREE.BufferGeometry(), rp = new Float32Array(2 * (RU + 1) * (RV + 1) * 3), rc = new Float32Array(rp.length), ruv = new Float32Array(2 * (RU + 1) * (RV + 1) * 2);
  { const ix = []; for (let s = 0; s < 2; s++) for (let i = 0; i <= RU; i++) for (let j = 0; j <= RV; j++) { const k = s * (RU + 1) * (RV + 1) + i * (RV + 1) + j, u = i / RU; const c = mix3(mix3([.80, .40, .22], [.50, .36, .33], smooth(.05, .4, u)), [.76, .40, .28], smooth(.6, 1, u)); if (TH) { const q = mix3([.62, .50, .30], [.50, .07, .04], smooth(.4, .9, u)); c[0] = q[0]; c[1] = q[1]; c[2] = q[2]; } rc.set(c, k * 3); ruv.set([u, j / RV], k * 2); if (i && j) { const m = k - RV - 1; s ? ix.push(m - 1, k - 1, m, m, k - 1, k) : ix.push(m - 1, m, k - 1, m, k, k - 1); } } ramG.setIndex(ix); }
  const rpA = new THREE.BufferAttribute(rp, 3); rpA.setUsage(THREE.DynamicDrawUsage); ramG.setAttribute('position', rpA); ramG.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rp.length), 3)); ramG.setAttribute('color', new THREE.BufferAttribute(rc, 3)); ramG.setAttribute('auv', new THREE.BufferAttribute(ruv, 2));
  const ramus = new THREE.Mesh(ramG, upper.material); ramus.frustumCulled = false; ramus.castShadow = ramus.receiveShadow = true; head.add(ramus);
  const HANGN = 9, hang = [], hangV = []; for (let i = 0; i < HANGN; i++) { hang.push(V(0, -.02, 0)); hangV.push(V()); }

  // ───────────── 腿与蹼足 ─────────────
  const legMat = atmosphere(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .22, clearcoatRoughness: .45, side: THREE.DoubleSide }), s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;\nfloat scales(vec3 p){ vec2 q = vec2(atan(p.x, p.z + 1e-5) * 2.2, p.y * 210.); q = p.y * 210. == 0. ? p.xz * 260. : q; q.x += mod(floor(q.y), 2.) * .5; vec2 f = fract(q) - .5; return smoothstep(.5, .33, max(abs(f.x), abs(f.y))); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\n float sc = scales(vL); float scf = clamp(1.4 - fwidth(vL.y) * 260., 0., 1.); diffuseColor.rgb *= mix(1., .84 + .18 * sc, scf);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + vec3(dFdx(sc), dFdy(sc), 0.) * -.18 * scf);'); }, 'leg');
  const LC = PAL ? PAL.leg : [.84, .235, .03];
  const lathe = (pts, seg = 14, c = LC) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const shank = [], tarsus = [], feet = [];
  function footGeo(side) { // 全蹼足：四趾由蹼相连。+Z 向前，原点在踩踏中心
    const toes = [[-.56, .086], [-.12, .108], [.32, .100], [1.42, .052]].map(([a, l]) => [a * side * -1, l]); const heel = [0, .010, -.034];
    const NA = 48, NRr = 14, p = [], c = [], ix = [], a0 = toes[0][0], a1 = toes[3][0]; const lay = (sg) => { const base = p.length / 3; for (let i = 0; i <= NA; i++) { const f = i / NA, a = lerp(a0, a1, f); let k = 0; while (k < 2 && (a - toes[k + 1][0]) * Math.sign(a1 - a0) > 0) k++; const u = clamp((a - toes[k][0]) / (toes[k + 1][0] - toes[k][0]), 0, 1), len = lerp(toes[k][1], toes[k + 1][1], u) * (1 - .17 * Math.sin(Math.PI * u) - (k === 2 ? .2 : 0) * Math.sin(Math.PI * u)); const bone = Math.exp(-Math.pow(Math.min(u, 1 - u) * (toes[k + 1][0] - toes[k][0]) / .075, 2));
        for (let j = 0; j <= NRr; j++) { const r = j / NRr, th = bone * lerp(.0135, .0056, Math.sqrt(r)) * (r > .93 ? .75 : 1) + .0009, kn = 1 + .16 * bone * Math.max(0, Math.sin(r * 15)); const y = sg > 0 ? th * kn + .0015 + (1 - r) ** 3 * .008 : 0; p.push(Math.sin(a) * len * r + heel[0], y, Math.cos(a) * len * r + heel[2]);
          const web = 1 - bone; const claw = bone > .75 && r > .92 ? 1 : 0; let q = mix3(LC, PAL ? PAL.web : [.88, .32, .06], web * .7); q = mix3(q, [.10, .08, .07], claw); c.push(...q); if (i && j) { const m = base + i * (NRr + 1) + j, n = m - NRr - 1; (sg * side < 0) ? ix.push(n - 1, m - 1, n, n, m - 1, m) : ix.push(n - 1, n, m - 1, n, m, m - 1); } } } }; lay(1); lay(-1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
  for (const side of [1, -1]) {
    const a = new THREE.Mesh(lathe([[.0115, 0], [.0105, .04], [.0098, .08], [.0125, .105], [.0155, .118], [.0135, .130], [0, .136]].map(([r, y]) => [r * 1.28, y - .118])), legMat);
    const b = new THREE.Mesh(lathe([[0, -.012], [.008, -.010], [.0125, -.005], [.0142, .002], [.0125, .016], [.0094, .05], [.0088, .12], [.0094, .19], [.0118, .225], [.0145, .245], [0, .256]].map(([r, y]) => [r * 1.28, y])), legMat);
    const f = new THREE.Mesh(footGeo(side), legMat); for (const m of [a, b, f]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); } shank.push(a); tarsus.push(b); feet.push(f);
    const hg = new THREE.SphereGeometry(.0185, 16, 12), hn = hg.attributes.position.count, hc = new Float32Array(hn * 3); for (let i = 0; i < hn; i++) hc.set(LC, i * 3); hg.setAttribute('color', new THREE.BufferAttribute(hc, 3)); const hm = new THREE.Mesh(hg, legMat); hm.scale.set(.95, .85, 1.25); hm.position.set(0, .0135, -.030); hm.castShadow = hm.receiveShadow = true; hm.frustumCulled = false; f.add(hm); } // 跗跖末端的关节

  // ───────────── 求解 ─────────────
  const st = { crankAngle: 0, steer: 0, speed: 0, spread: 0, flapPhase: 0, flapAmp: 0, crouch: 0, flight: 0, scoop: 0, headYaw: 0, headPitch: 0, headRoll: 0, jaw: 0, fill: 0, fishKick: 0, lift: 0, sway: 0, bodyRoll: 0, stand: 0, load: 0, wet: 0, tailFan: 0, side: 1, young: 0,
    upLocal: V(0, 1, 0), accel: V(), hangDir: null, headTarget: null,
    // 以下是离开单车后的姿态（默认值 = 原来的骑行姿态）
    foot: 0, footPos: [V(), V()], footRot: [0, 0], fold: 0, bodyPitch: 0, headOff: V(), gripOff: V(), bodyYaw: 0, droop: 0 };
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
  const bodyPts = BODY_REST.map(p => p.clone()), bodyCurve = new THREE.CatmullRomCurve3(bodyPts, false, 'centripetal');
  const S = [V(), V()], E = [V(), V()], W = [V(), V()], H = [V(), V()], hd = V(), hp = V(), hx = V(1), hy = V(0, 1), hz = V(0, 0, 1), sm = { neckX: 0, headP: V(0, 1.49, .53), init: false, pitch: 0, blinkT: 2, blink: 0, time: 0, head: V() };
  const steerAxis = V(0, -Math.sin(BIKE.headAngle), Math.cos(BIKE.headAngle)), steerO = V(...BIKE.headTop);
  const tmpA = V(), tmpB = V(), tmpC = V(), tmpD = V(), tmpE = V(), tmpF = V(), tmpG = V(), dg = [V(), V(), V()], df = [V(), V(), V()], ds3 = [V(), V(), V()], ng = V(), nf = V();
  function setFrame(i, o, z, leftRef) { const f = FR[i]; f.o.copy(o); f.z.copy(z).normalize(); f.x.copy(leftRef).addScaledVector(f.z, -leftRef.dot(f.z)).normalize(); f.y.crossVectors(f.z, f.x); }
  function ik(a, b, l1, l2, pole, out) { // 两段骨 IK，返回中间关节
    tmpA.subVectors(b, a); let d = clamp(tmpA.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3); tmpA.normalize(); const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    tmpB.copy(pole).addScaledVector(tmpA, -pole.dot(tmpA)).normalize(); return out.copy(a).addScaledVector(tmpA, x).addScaledVector(tmpB, h); }
  const slerpDir = (a, b, t, out) => { const d = clamp(a.dot(b), -1, 1), th = Math.acos(d); if (th < 1e-4) return out.copy(b); const s = Math.sin(th); return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s).normalize(); };
  const orient = (mesh, a, b) => { tmpA.subVectors(b, a); const l = tmpA.length(); mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(Y, tmpA.normalize()); return l; };

  const hB = V(), hH = V(), hT0 = V(), hT1 = V();
  function neckCurve(B, T0, Hh, T1, L) { // Hermite，二分切线模长使弧长恒定
    let lo = .05, hi = 3.2; const f = m => { let s = 0; tmpC.copy(B); for (let i = 1; i <= 16; i++) { hermite(i / 16, m, tmpD); s += tmpD.distanceTo(tmpC); tmpC.copy(tmpD); } return s; };
    hB.copy(B); hH.copy(Hh); hT0.copy(T0); hT1.copy(T1); for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; f(m) < L ? lo = m : hi = m; } return (lo + hi) / 2; }
  const hermite = (u, m, out) => { const u2 = u * u, u3 = u2 * u; return out.set(0, 0, 0).addScaledVector(hB, 2 * u3 - 3 * u2 + 1).addScaledVector(hT0, (u3 - 2 * u2 + u) * m).addScaledVector(hH, 3 * u2 - 2 * u3).addScaledVector(hT1, (u3 - u2) * m); };
  const hermiteD = (u, m, out) => { const u2 = u * u; return out.set(0, 0, 0).addScaledVector(hB, 6 * u2 - 6 * u).addScaledVector(hT0, (3 * u2 - 4 * u + 1) * m).addScaledVector(hH, 6 * u - 6 * u2).addScaledVector(hT1, (3 * u2 - 2 * u) * m); };

  function wingSolve(k, side) {
    const s = st.spread, flapA = st.flapAmp * .62, ph = st.flapPhase, up = Math.sin(ph), dn = Math.cos(ph); // up: 位置；dn>0 为上挥
    const flexUp = st.flapAmp * Math.max(0, dn) * .75;
    const gnd = 1 - st.flight, a0 = .10 + st.load * .05 + gnd * .24 * Math.min(1, st.flapAmp * 2) + flapA * (1 - gnd * .35) * up, a1 = a0 * .8 + flapA * .45 * Math.sin(ph - .55) - .02, a2 = a1 * .7 + flapA * .75 * Math.sin(ph - 1.05) - .05 + st.load * .05;
    // 展翼：骨方向（骑架坐标系）
    const sweep = lerp(.0, .55, flexUp);
    const mkd = (out, ang, z) => { const c = Math.cos(ang), sn = Math.sin(ang); out.set(side * c, sn, z).normalize(); };
    mkd(dg[0], a0, -.26 - sweep); mkd(dg[1], a1, .26 + sweep * .5); mkd(dg[2], a2, -.10 - sweep);
    // 握把：由 IK 求
    const g = tmpG.set(side * BIKE.gripX, BIKE.grip[1] + .022, BIKE.grip[2] - .012).sub(steerO).applyAxisAngle(steerAxis, st.steer).add(steerO);
    g.x += side * st.gripOff.x; g.y += st.gripOff.y; g.z += st.gripOff.z; ik(S[k], g, HUM, FORE, tmpE.set(side * .82, .30, -.52), E[k]); df[0].subVectors(E[k], S[k]).normalize(); df[1].subVectors(g, E[k]).normalize(); df[2].set(side * .40, -.14, -.90).normalize();
    if (st.fold > 0) { const F = st.fold, dr = st.droop; // 收翅贴身：肱骨向后，前臂折回向前，手再向后
      dirOf(14, side * (.07 + dr * .4), -.13 - dr * .5, -.97, tmpE).normalize(); slerpDir(df[0], tmpE, F, df[0]); dirOf(14, side * (.03 + dr * .2), .06 - dr * .5, .98, tmpE).normalize(); slerpDir(df[1], tmpE, F, df[1]); dirOf(10, -side * .13, -.03 - dr * .4, -.98, tmpE).normalize(); slerpDir(df[2], tmpE, F, df[2]); }
    for (let j = 0; j < 3; j++) slerpDir(df[j], dg[j], s, ds3[j]);
    const ws = 1 - .55 * yg; E[k].copy(S[k]).addScaledVector(ds3[0], HUM * ws); W[k].copy(E[k]).addScaledVector(ds3[1], FORE * ws); H[k].copy(W[k]).addScaledVector(ds3[2], HAND * ws * lerp(.62, 1, s));
    if (s < .001 && st.fold < .001) W[k].copy(g);
    return [a0, a1, a2, flexUp];
  }
  const nA = V(), D = V(), N = V(), Xx = V(), Bp = V(), LE = V(), outD = V();
  function placeWing(k, side, ang) {
    const s = st.spread, e = WING.length / 2; const Sx = S[k], Ex = E[k], Wx = W[k], Hx = H[k];
    for (let idx = 0; idx < NW; idx++) { const w = WING[idx]; if (w.side !== side || w.tail !== undefined) continue;
      if (w.alula !== undefined) { // 扣把的小翼羽
        const i = w.alula, fan = (i - 1.5); D.set(side * (.10 + fan * .16), .25, .95).normalize(); N.set(0, .95, -.2); tmpA.copy(ds3w[k]); D.lerp(tmpA, s * .85).normalize(); N.addScaledVector(D, -N.dot(D)).normalize(); Xx.crossVectors(N, D);
        Bp.copy(Wx).addScaledVector(Xx, fan * .013).addScaledVector(N, .013); setInst(w, lerp(-.055, .01, s)); continue; }
      const t = w.t; let segA, ln; // 骨上的点
      if (t < tE) { const u = t / tE; Bp.lerpVectors(Sx, Ex, u); segA = 0; ln = u; } else if (t < tW) { const u = (t - tE) / (tW - tE); Bp.lerpVectors(Ex, Wx, u); segA = 1; ln = u; } else { const u = (t - tW) / (1 - tW); Bp.lerpVectors(Wx, Hx, u); segA = 2; ln = u; }
      const an = segA === 0 ? ang[0] : segA === 1 ? lerp(ang[0] * .5 + ang[1] * .5, ang[1], ln) : lerp(ang[1], ang[2], Math.min(1, ln * 1.6));
      // 展开时：羽向由“向后”旋到“向外”
      const pri = segA === 2 ? ln : 0, alpha = segA === 0 ? lerp(-.08, .04, ln) : segA === 1 ? lerp(.04, .22, ln) : lerp(.26, 1.33, Math.pow(ln, .85)) - ang[3] * .25 * ln;
      const ca = Math.cos(an), sa = Math.sin(an); outD.set(side * ca, sa, 0); const inc = .10 * (1 - pri);
      ng.set(-side * sa, ca, 0); tmpC.set(0, -inc, -1).normalize(); dg0.copy(tmpC).multiplyScalar(Math.cos(alpha)).addScaledVector(outD, Math.sin(alpha)).normalize();
      // 收拢时：袖子般的层叠
      if (segA === 0) df0.set(side * .16, lerp(-.22, -.34, ln), -.93); else if (segA === 1) df0.set(side * lerp(.18, .12, ln), lerp(-.62, -.34, ln), lerp(-.78, -.93, ln)); else df0.set(side * lerp(.18, .30, ln), lerp(-.34, -.14, ln), -.93);
      if (st.fold > 0) { const dr = st.droop; if (segA === 0) dirOf(8, side * .04, -.05 - dr * .3, -.98, fdv); else if (segA === 1) dirOf(8, side * lerp(-.03, -.07, ln), lerp(-.04, -.20, ln) - dr * .4, -.97, fdv); else dirOf(6, side * lerp(-.08, -.15, ln), lerp(-.13, .03, ln) - dr * .3, -1, fdv); df0.lerp(fdv.normalize(), st.fold); }
      df0.normalize();
      nf.set(side * lerp(.70, .92, segA === 0 ? ln : 1), segA === 0 ? lerp(.70, .42, ln) : .40, segA === 1 ? .16 : .02).normalize();
      slerpDir(df0, dg0, s, D); if (w.c === 1 && w.kind) armD[k][segA].copy(D); nA.copy(nf).lerp(ng, smooth(.05, .95, s)).normalize(); N.copy(nA).addScaledVector(D, -nA.dot(D)).normalize();
      // 前缘：翼膜从肩拉到腕
      if (t < tW) { LE.lerpVectors(Sx, Wx, t / tW); LE.lerp(Bp, .26); const bow = Math.sin(Math.PI * t / tW) * .018 * s; LE.z += bow; } else { LE.copy(Bp); LE.addScaledVector(D, -.012); tmpC.copy(outD); LE.z += .012 * s; }
      let c = w.c; const h = w.h * lerp(w.under ? .5 : .85, 1, s);
      if (c <= 1) Bp.lerpVectors(LE, Bp, c); else Bp.addScaledVector(D, (c - 1) * .30);
      Bp.addScaledVector(N, h);
      if (w.tilt) { const ti = -w.tilt * (w.under ? 1 : 1); D.addScaledVector(N, ti).normalize(); N.addScaledVector(D, -N.dot(D)).normalize(); if (c < .15) { Bp.addScaledVector(D, -.012); } }
      if (w.under) { N.negate(); }
      Xx.crossVectors(N, D); const loadB = w.kind ? w.bend * (st.load * 1.5 * s + .15) - (w.pri !== undefined ? .10 : .03) * st.flapAmp * Math.cos(st.flapPhase) * s * w.len * 2.2 : w.bend * .6 + (w.c > .6 ? remexBend(w) : 0);
      // 初级飞羽展开时翼尖分指
      setInst(w, loadB + (w.pri !== undefined ? s * .05 * w.pri * (st.load + .3) : 0)); } }
  // 覆羽跟着它所贴的那根飞羽一起弯，否则扇翅时黑飞羽会顶穿白覆羽
  function remexBend(w) { const p = clamp((w.t - tW) / (1 - tW), 0, 1), isP = w.t > tW, L = w.t < tE ? .20 : isP ? lerp(.33, .54, Math.min(1, p * 1.3)) : .28, b0 = w.t < tE ? .02 : isP ? .075 : .035;
    return (b0 * (st.load * 1.5 * st.spread + .15) - (isP ? .10 : .03) * st.flapAmp * Math.cos(st.flapPhase) * st.spread * L * 2.2) * (w.len / L) ** 2; }
  const armD = [[V(), V(), V()], [V(), V(), V()]], dg0 = V(), df0 = V(), fdv = V(), ds3w = [V(), V()];
  const im = wings.instanceMatrix.array;
  function setInst(w, bend) { const o = w.i * 16, a = w.wid * (1 - .35 * yg), l = w.len * (1 - .66 * yg); im[o] = Xx.x * a; im[o + 1] = Xx.y * a; im[o + 2] = Xx.z * a; im[o + 3] = 0; im[o + 4] = N.x; im[o + 5] = N.y; im[o + 6] = N.z; im[o + 7] = 0; im[o + 8] = D.x * l; im[o + 9] = D.y * l; im[o + 10] = D.z * l; im[o + 11] = 0; im[o + 12] = Bp.x; im[o + 13] = Bp.y; im[o + 14] = Bp.z; im[o + 15] = 1; aB.array[w.i] = w.under ? -bend : bend; }

  const headL = V(), bodyRot = new THREE.Quaternion(), eul = new THREE.Euler();
  function update(state, dt) {
    Object.assign(st, state); dt = Math.min(dt, .05); if (st.young !== yg) { yg = st.young; UP.uYoung.value = yg; const k = 1 - .60 * yg; BL = .44 * k; upper.scale.set(1 + .1 * yg, 1 + .25 * yg, k); upper.position.z = .056 * (1 - k); HSC = 1.16 * (1 + .42 * yg); HS.setScalar(HSC); } sm.time += dt;
    UP.uAir.value = damp(UP.uAir.value, clamp(st.speed / 17, 0, 1), 4, dt); UP.uPhase.value += dt * (4 + st.speed * 1.9); UP.uWet.value = st.wet; UP.uFillV.value = st.fill;
    // 躯干：随踏频轻微起伏，冲刺时下伏
    const ped = st.crankAngle, breath = Math.sin(sm.time * 2.1) * .0022, pitchF = -.16 * st.flight + .20 * st.crouch - .10 * st.stand + st.bodyPitch;
    eul.set(pitchF, st.bodyYaw + st.sway * .10 * Math.sin(ped), st.bodyRoll + Math.sin(ped) * .028 * st.sway); bodyRot.setFromEuler(eul);
    const lift = st.lift + .0035 * st.sway * Math.sin(ped * 2 + .6);
    for (let i = 0; i < 5; i++) { bodyPts[i].copy(BODY_REST[i]).sub(PELVIS).applyQuaternion(bodyRot).add(PELVIS); bodyPts[i].y += lift + (i > 1 ? breath : 0); bodyPts[i].z += st.crouch * .012; }
    const sw = clamp(-st.headPitch / .85, 0, 1); bodyPts[4].y += .050 * sw; bodyPts[4].z -= .035 * sw; bodyPts[3].y += .012 * sw; // 仰头时胸颈一起抬
    hx.set(1, 0, 0).applyQuaternion(bodyRot);
    for (let i = 0; i < NB; i++) { const u = i / (NB - 1); bodyCurve.getPoint(u, tmpA); bodyCurve.getTangent(u, tmpB); tmpC.copy(tmpA); setFrame(i, tmpC, tmpB, hx); }
    const bodyLeft = tmpF.copy(hx);
    // 头：颈部像云台，抵消车身倾斜，保持与世界水平
    const cr = st.crouch, fl = st.flight, sc = st.scoop, B = bodyPts[4];
    headL.set(0, lerp(lerp(.425, .285, cr), .275, fl), lerp(lerp(.085, .375, cr), .145, fl));           // 相对颈根
    headL.multiplyScalar(1 - .42 * yg); if (sc > 0) headL.lerp(tmpA.set(st.side * .33, -.50, .40), sc);
    headL.y += .02 * sw; headL.z += .19 * sw; // 仰头吞咽：脖子向前上方伸直
    headL.x += st.headYaw * .05 * (1 - sc); tmpA.copy(st.upLocal); headL.x += tmpA.x * .34 * (1 - sc); // 朝世界竖直方向补偿
    headL.add(st.headOff); tmpB.copy(B).add(headL); const len = tmpA.copy(headL).length(); const nl = NECK_LEN * (1 + .16 * sc) * (1 - .38 * yg); if (len > nl * .96) tmpB.copy(B).addScaledVector(headL, nl * .96 / len);
    if (!sm.init) { sm.headP.copy(tmpB); sm.init = true; } const rate = 16; sm.headP.x = damp(sm.headP.x, tmpB.x, rate, dt); sm.headP.y = damp(sm.headP.y, tmpB.y, rate, dt); sm.headP.z = damp(sm.headP.z, tmpB.z, rate, dt);
    const hPitch = st.headPitch + lerp(.17, .10, cr) + fl * .05 + sc * .46, hYaw = st.headYaw - st.steer * .5 * (1 - fl);
    hy.copy(st.upLocal).lerp(Y, .15).normalize(); if (st.headRoll) hy.applyAxisAngle(Z, st.headRoll);
    hz.set(0, 0, 1).addScaledVector(hy, -hy.z).normalize(); hz.applyAxisAngle(hy, hYaw); hx.crossVectors(hy, hz).normalize(); hz.applyAxisAngle(hx, hPitch); hy.crossVectors(hz, hx);
    const HF = FR[F_HEAD]; HF.o.copy(sm.headP); HF.x.copy(hx).multiplyScalar(HSC); HF.y.copy(hy).multiplyScalar(HSC); HF.z.copy(hz).multiplyScalar(HSC);
    m4.makeBasis(hx, hy, hz).setPosition(sm.headP); head.matrix.copy(m4).scale(HS); head.matrixWorldNeedsUpdate = true;
    // 颈
    local(F_HEAD, 0, -.012, -.022, tmpE); const T0 = nA.copy(FR[NB - 1].z); if (sw > 0) T0.addScaledVector(Y, .22 * sw).normalize(); const T1 = N.copy(hy).multiplyScalar(lerp(.78, .25, sc)).addScaledVector(hz, lerp(.62, .95, sc)).normalize(); if (sw > 0) T1.lerp(tmpA.set(0, 1, .30), sw * .9).normalize();
    const B2 = Bp.copy(B), m = neckCurve(B2, T0, tmpE, T1, Math.min(NECK_LEN * (1 + .16 * sc) * (1 - .38 * yg), B2.distanceTo(tmpE) * lerp(lerp(1.44, 1.22, Math.max(cr, fl * .75)), 1.10, sw)));
    for (let i = 0; i < NN; i++) { const u = (i + 1) / NN; hermite(u, m, tmpA); hermiteD(u, m, tmpB); tmpC.copy(bodyLeft).lerp(hx, u * u).normalize(); tmpD.copy(tmpA); setFrame(NB + i, tmpD, tmpB, tmpC); }
    // 眼睑
    sm.blinkT -= dt; if (sm.blinkT < 0) { sm.blink = 1; sm.blinkT = 1.6 + R() * 4; } sm.blink = Math.max(0, sm.blink - dt * 7); const bl = Math.max(Math.sin(sm.blink * Math.PI), sc * .5, st.squint || 0);
    for (let i = 0; i < 2; i++) lids[i].rotation.set(0, 0, (i ? 1 : -1) * lerp(-1.25, .75, bl) + (i ? .0 : 0));
    solvePouch(dt);
    // 腿
    for (let k = 0; k < 2; k++) { const side = k ? -1 : 1, a = ped + (k ? Math.PI : 0); const tilt = .16 * Math.sin(a) + .10 * (1 - st.flight);
      const foot = tmpG.set(side * BIKE.pedalX, BIKE.bb[1] - Math.sin(a) * BIKE.crank + PED_Y, BIKE.bb[2] + Math.cos(a) * BIKE.crank); st['tilt' + (k ? 'R' : 'L')] = tilt;
      feet[k].position.copy(foot); feet[k].rotation.set(tilt, side * .10, 0);
      if (st.foot > 0) { foot.lerp(st.footPos[k], st.foot); feet[k].position.copy(foot); feet[k].rotation.set(lerp(tilt, st.footRot[k], st.foot), side * lerp(.10, .16, st.foot), 0); }
      const F = Bp.set(0, .012, -.032).applyEuler(feet[k].rotation).add(foot); // 趾跖关节
      const K = tmpF.set(side * .080, .002, .196).applyQuaternion(bodyRot).add(PELVIS); K.y += lift; K.y -= .015;
      const A = ik(K, F, TIB, TAR, tmpE.set(side * .12, .10, -1), D); 
      const l1 = orient(tarsus[k], F, A) / TAR; tarsus[k].scale.y = l1; orient(shank[k], K, A); shank[k].position.copy(A);
      tmpA.subVectors(K, A).normalize(); tmpB.set(1, 0, 0); tmpC.copy(K); setFrame(k ? F_LEGR : F_LEGL, tmpC, tmpA, tmpB); }
    // 翅
    for (let k = 0; k < 2; k++) { const side = k ? -1 : 1; local(16, side * .120, .062, 0, S[k]); const ang = wingSolve(k, side); ds3w[k].copy(ds3[2]); placeWing(k, side, ang);
      const J = [S[k], E[k], W[k], H[k]];
      for (let j = 0; j < 3; j++) { const f = FR[F_ARM + k * 3 + j]; f.o.copy(J[j]); f.z.subVectors(J[j + 1], J[j]); const l = f.z.length(); f.z.multiplyScalar(1 / l); f.x.copy(armD[k][j]).addScaledVector(f.z, -armD[k][j].dot(f.z)).normalize(); f.y.crossVectors(f.z, f.x).multiplyScalar(side); if (j === 2) f.z.multiplyScalar(l / HAND); else if (yg > 0) f.z.multiplyScalar(l / (j ? FORE : HUM)); } }
    // 尾
    for (let i = NW - nTail; i < NW; i++) { const w = WING[i], a = w.tail * lerp(.55, 1.0, st.tailFan); dirOf(1, Math.sin(a), lerp(.02, .16, st.flight) - .10 * a * a, -Math.cos(a), D).normalize(); dirOf(1, -Math.sin(a) * .25, 1, 0, N); N.addScaledVector(D, -N.dot(D)).normalize(); Xx.crossVectors(N, D); local(1, w.tail * .034, .012 - Math.abs(w.tail) * .008 - Math.abs(i % 2) * .0015, .01, Bp); setInst(w, .012); }
    wings.instanceMatrix.needsUpdate = true; aB.needsUpdate = true;
    for (let i = 0; i < NF; i++) { const f = FR[i], o = i * 16; fdata[o] = f.o.x; fdata[o + 1] = f.o.y; fdata[o + 2] = f.o.z; fdata[o + 4] = f.x.x; fdata[o + 5] = f.x.y; fdata[o + 6] = f.x.z; fdata[o + 8] = f.y.x; fdata[o + 9] = f.y.y; fdata[o + 10] = f.y.z; fdata[o + 12] = f.z.x; fdata[o + 13] = f.z.y; fdata[o + 14] = f.z.z; }
    ftex.needsUpdate = true;
  }

  const gH = V(), aH = V(), jq = new THREE.Quaternion(), pivot = V(0, -.012, .030);
  function solvePouch(dt) {
    const jaw = st.jaw * .32, fill = st.fill, bow = .0 + st.jaw * .030 + fill * .010;
    // 重力与惯性力换到头部坐标
    gH.copy(st.upLocal).multiplyScalar(-1); gH.set(gH.dot(hx), gH.dot(hy), gH.dot(hz)); aH.copy(st.accel); aH.set(aH.dot(hx), aH.dot(hy), aH.dot(hz));
    jq.setFromAxisAngle(X, jaw);
    for (let i = 0; i < HANGN; i++) { const u = i / (HANGN - 1), env = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u * .97 + .03, 0, 1), .72)), .8);
      const depth = env * (.040 + .020 * (1 - u) + fill * .120 + st.jaw * .035), h = hang[i], v = hangV[i];
      const wob = st.speed * .00016 * Math.sin(sm.time * 23 + u * 7) * (1 - fill * .7), kick = st.fishKick * Math.sin(sm.time * 31 + u * 4) * .03 * env;
      tmpA.copy(gH).addScaledVector(aH, -.045); tmpA.z -= st.speed * .010 * (1 - fill * .6); tmpA.multiplyScalar(depth / Math.max(.6, tmpA.length() || 1)); tmpA.x += kick + wob; tmpA.y = Math.min(tmpA.y, -depth * .25) + Math.abs(kick) * .5;
      const K = lerp(420, 190, fill), C = lerp(15, 7.5, fill), n = 3, hs = dt / n; for (let q = 0; q < n; q++) { v.x += ((tmpA.x - h.x) * K - v.x * C) * hs; v.y += ((tmpA.y - h.y) * K - v.y * C) * hs; v.z += ((tmpA.z - h.z) * K - v.z * C) * hs; h.addScaledVector(v, hs); } }
    const edge = (u, side, out) => { const w = lerp(.0265, billW(clamp(u, 0, .985)) + .0016, smooth(-.02, .16, u)) + bow * Math.sin(Math.PI * clamp(u, 0, 1)); out.set(side * w, billY(u) - .0045 - .006 * (1 - u), .070 + u * BL * .985).sub(pivot).applyQuaternion(jq).add(pivot); return out; };
    for (let i = 0; i <= JU; i++) { const uu = i / JU, u = lerp(-.24, .975, uu); // u<0 是连到喉部的部分
      const hu = clamp((u + .24) / 1.215, 0, 1) * (HANGN - 1), hi = Math.min(HANGN - 2, Math.floor(hu)), hf = hu - hi; tmpB.lerpVectors(hang[hi], hang[hi + 1], hf);
      if (u < 0) { const a = -u / .24; edge(0, 1, tmpC); tmpC.x = lerp(tmpC.x, .024, a); tmpC.y = lerp(tmpC.y, -.030, a); tmpC.z = lerp(tmpC.z, -.012, a); } else edge(u, 1, tmpC);
      for (let j = 0; j <= JV; j++) { const v = j / JV * 2 - 1, prof2 = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 2.4)), .72), k = (i * (JV + 1) + j) * 3, belly = 1 + fill * .55 * prof2 * (1 - Math.abs(v)) + fill * .9 * Math.sin(Math.PI * Math.abs(v)) * Math.sin(Math.PI * uu);
        pp[k] = tmpC.x * v * belly + tmpB.x * prof2; pp[k + 1] = tmpC.y + tmpB.y * prof2; pp[k + 2] = tmpC.z + tmpB.z * prof2; } }
    ppA.needsUpdate = true; pouchG.computeVertexNormals();
    for (let s = 0; s < 2; s++) for (let i = 0; i <= RU; i++) { const u = lerp(-.13, .995, i / RU); edge(u, s ? -1 : 1, tmpC); if (u < 0) { tmpC.x *= 1 + u * 1.2; tmpC.y += u * .02; } const r = lerp(.0046, .0027, Math.max(u, 0)) * smooth(-.14, .03, u); for (let j = 0; j <= RV; j++) { const a = j / RV * Math.PI * 2, k = (s * (RU + 1) * (RV + 1) + i * (RV + 1) + j) * 3; rp[k] = tmpC.x + Math.cos(a) * r * .75 * (s ? -1 : 1); rp[k + 1] = tmpC.y + Math.sin(a) * r * 1.15; rp[k + 2] = tmpC.z; } }
    rpA.needsUpdate = true; ramG.computeVertexNormals();
  }
  const pouchCenter = o => { const h = hang[3]; return local(F_HEAD, h.x * .6, h.y * .62 - .01, .070 + BL * .30 + h.z, o); };
  const billTip = o => local(F_HEAD, 0, -.05 - st.jaw * .13, .070 + BL * .95, o);
  const gripPoint = (side, dx = 0) => V(side * BIKE.gripX + dx, BIKE.grip[1], BIKE.grip[2]).sub(steerO).applyAxisAngle(steerAxis, st.steer).add(steerO);
  return { gripPoint, frameData: fdata, NB, NN, group, update, state: st, head, headPos: sm.headP, headDir: hz, pouchCenter, billTip, wingTip: (k, o) => o.copy(H[k]).addScaledVector(ds3w[k], .42), feathers: { body: pl.p.length / 3 / 8 | 0, wing: NW }, _materials: [skinMat, plMat, wgMat, pouchMat, legMat] };
}
