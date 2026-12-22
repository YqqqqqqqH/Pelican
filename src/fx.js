// 粒子特效与海岛生灵。全部程序化；粒子是 CPU 弹道 + 实例化，生灵是合并几何 + 实例化 + 顶点着色器关节。
//
// spray(pos, vel, n, opts)  pos = 喙/轮切开水面的点；vel = 切水物体的速度（水花的抛出速度由它推出）
//    opts = { sheet:0..1 水幕强度, mist:1, size:1 水滴尺度, up:1 抛高, spread:1 横向, inherit:.16 继承前进速度比例 }
//    连续每帧调用时水幕自动连成整片；间断 >0.12s 自动另起一片。
// splash(pos, strength)     附加接口：入水/出水的一次性王冠水花（strength 1 ≈ 高 0.7m）
import * as THREE from 'three';
import { U, GLSL_ATMOS, GLSL_NOISE, atmosphere, clamp, lerp, smooth, damp, rng } from './common.js';

const G = 9.81, TAU = Math.PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ───────────────────────── 几何工具 ─────────────────────────
// 分段三次（单调不过冲）曲线表：tab = [[x,y],...]
function prof(tab, x) {
  const n = tab.length; if (x <= tab[0][0]) return tab[0][1]; if (x >= tab[n - 1][0]) return tab[n - 1][1];
  let i = 0; while (tab[i + 1][0] < x) i++;
  const [x0, y0] = tab[i], [x1, y1] = tab[i + 1], h = x1 - x0, t = (x - x0) / h, d = (y1 - y0) / h;
  const m = k => { if (k === 0 || k === n - 1) return k === 0 ? (tab[1][1] - tab[0][1]) / (tab[1][0] - tab[0][0]) : (tab[n - 1][1] - tab[n - 2][1]) / (tab[n - 1][0] - tab[n - 2][0]);
    const a = (tab[k][1] - tab[k - 1][1]) / (tab[k][0] - tab[k - 1][0]), b = (tab[k + 1][1] - tab[k][1]) / (tab[k + 1][0] - tab[k][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const m0 = m(i), m1 = m(i + 1), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

class Geo { // 顶点累加器：pos, col, uv, aW(4)
  constructor() { this.p = []; this.c = []; this.u = []; this.w = []; this.i = []; }
  get n() { return this.p.length / 3; }
  v(x, y, z, c, u, v, w0 = 0, w1 = 0, w2 = 0, w3 = 0) { this.p.push(x, y, z); this.c.push(c[0], c[1], c[2]); this.u.push(u, v); this.w.push(w0, w1, w2, w3); return this.n - 1; }
  // nu×nv 个顶点的网格；wrap=true 时 u 方向闭合；flip 翻面
  grid(nu, nv, f, { wrap = false, flip = false } = {}) {
    const b = this.n; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) this.v(...f(i / (wrap ? nu : nu - 1), j / (nv - 1), i, j));
    const mu = wrap ? nu : nu - 1;
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < mu; i++) { const i1 = (i + 1) % nu, a = b + j * nu + i, c = b + j * nu + i1, d = a + nu, e = c + nu;
      flip ? this.i.push(a, d, c, c, d, e) : this.i.push(a, c, d, c, e, d); }
  }
  tube(a, b, ra, rb, col, seg = 6, w = [0, 0, 2, 0]) {
    const A = V3(...a), B = V3(...b), d = B.clone().sub(A).normalize(), s = Math.abs(d.y) > .9 ? V3(1, 0, 0) : V3(0, 1, 0), x = s.cross(d).normalize(), y = d.clone().cross(x);
    this.grid(seg, 2, (u, v) => { const t = u * TAU, r = v ? rb : ra, q = v ? B : A, c = Math.cos(t) * r, e = Math.sin(t) * r; return [q.x + x.x * c + y.x * e, q.y + x.y * c + y.y * e, q.z + x.z * c + y.z * e, col, u, v, ...w]; }, { wrap: true });
  }
  build(attr = 'aW') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute(attr, new THREE.Float32BufferAttribute(this.w, 4));
    g.setIndex(this.i); g.computeVertexNormals(); return g;
  }
}

// ───────────────────────── 水的共用着色 ─────────────────────────
const GLSL_WATER = GLSL_NOISE + GLSL_ATMOS + /* glsl */`
uniform vec3 uSunColor, uSkyZenith; uniform float uNight;
vec3 envW(vec3 d){
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(clamp(d.y, 0., 1.), .5));
  float mu = max(dot(d, uSunDir), 0.); sky += uSunGlow * (pow(mu, 10.) * .5);
  float g = 1. - clamp(-d.y, 0., 1.);
  vec3 sea = uSkyZenith * vec3(.10, .24, .27) + uSkyHorizon * (.05 + .75 * g * g * g * g * g);
  return mix(sea, sky, smoothstep(-.05, .05, d.y));
}
// 雾滴前向散射相函数（双瓣）
float mistPhase(float mu){ return .16 + .55 * pow(max(mu, 0.), 3.) + 3.2 * pow(max(mu, 0.), 24.); }`;

const waterUniforms = extra => { const o = {}; for (const k in U) o[k] = U[k]; return Object.assign(o, extra); };
const premul = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

// 紧凑实例池：三个 vec4 实例属性 + 一个仅 CPU 的 vec4；死亡时与末尾交换
class Pool {
  constructor(max, material, order) {
    this.max = max; this.n = 0; this.cur = 0;
    this.P = new Float32Array(max * 4); this.V = new Float32Array(max * 4); this.C = new Float32Array(max * 4); this.X = new Float32Array(max * 4);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = [['aP', this.P], ['aV', this.V], ['aC', this.C]].map(([k, a]) => { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); b.range = { start: 0, count: 0 }; b.updateRanges.push(b.range); b.clearUpdateRanges = () => {}; g.setAttribute(k, b); return b; });
    g.instanceCount = 0; this.g = g; this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
  }
  add() { if (this.n < this.max) return this.n++ * 4; this.cur = (this.cur + 7) % this.max; return this.cur * 4; }
  kill(o) { const e = --this.n * 4; if (e !== o) for (const a of [this.P, this.V, this.C, this.X]) { a[o] = a[e]; a[o + 1] = a[e + 1]; a[o + 2] = a[e + 2]; a[o + 3] = a[e + 3]; } }
  flush() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) for (const b of this.at) { b.range.count = this.n * 4; b.needsUpdate = true; } }
}

// ── 水滴：每颗按"真正的玻璃球"两次折射求出射方向，再查解析天空/海面 —— 倒像、亮边、逆光焦斑都自然出现
function dropMaterial(res) {
  return new THREE.ShaderMaterial({ ...premul, uniforms: waterUniforms({ uCamVel: { value: V3() }, uRes: res }),
    vertexShader: /* glsl */`
    attribute vec4 aP, aV, aC; uniform vec3 uCamVel; uniform vec2 uRes;
    varying vec2 vQ; varying vec4 vC; varying vec3 vWp, vAx, vBx, vZx; varying float vA, vSeed, vPx;
    void main(){
      vec4 mv = viewMatrix * vec4(aP.xyz, 1.); vec3 vv = mat3(viewMatrix) * (aV.xyz - uCamVel);
      float dist = max(-mv.z, .02); vec2 sv = vv.xy + mv.xy / dist * vv.z;       // 屏幕平面上的视速度
      float sp = length(sv); vec2 a = sp > 1e-3 ? sv / sp : vec2(1., 0.), b = vec2(-a.y, a.x);
      float px = 2. * dist / (projectionMatrix[1][1] * uRes.y);                  // 一个像素的世界尺寸
      float r = aP.w, R = max(r, px * .75);
      float lig = aC.z * r * 5.;                                                 // 刚撕下来的液丝
      float L = min(sp * (1. / 900.), r * 5. + px * 4.) * .5 + lig;              // 快门拖影
      vA = aC.x * min(1., (r * r) / (R * R) * 2.6) * mix(1., clamp(R * 1.5 / (R + L), .22, 1.), .85);
      vec2 o = a * position.x * (R + L) + b * position.y * R / (1. + aC.z * .8);
      mv.xy += o; vQ = position.xy; vC = aC; vSeed = aV.w; vPx = R / px;
      vAx = vec3(a, 0.) * mat3(viewMatrix); vBx = vec3(b, 0.) * mat3(viewMatrix); vZx = normalize(-mv.xyz) * mat3(viewMatrix);
      vWp = aP.xyz + vAx * o.x + vBx * o.y;
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: /* glsl */GLSL_WATER + `
    varying vec2 vQ; varying vec4 vC; varying vec3 vWp, vAx, vBx, vZx; varying float vA, vSeed, vPx;
    void main(){
      vec2 q = vQ; float th = atan(q.y, q.x);
      float wob = .10 * sin(th * 2. + vSeed * 40.) + .06 * sin(th * 3. - vSeed * 71.);     // 大水滴的形变
      float rr = length(q) * (1. + wob * min(vPx * .12, 1.) + vC.z * .5 * q.x * sin(vSeed * 60.));
      float fw = max(fwidth(rr), 1e-3), cov = 1. - smoothstep(1. - fw * 1.5, 1., rr); if (cov < .004) discard;
      vec2 e = q * min(1., .995 / max(rr, 1e-3)) ; float z = sqrt(max(1. - dot(e, e), .004));
      vec3 N = normalize(vAx * e.x + vBx * e.y + vZx * z), I = normalize(vWp - cameraPosition);
      vec3 col; float a;
      if (vC.y > .5) {                                                                      // 沙粒
        vec3 alb = mix(vec3(.42, .33, .22), vec3(.62, .54, .42), fract(vSeed * 13.));
        col = alb * (uSunColor * .318 * max(dot(N, uSunDir), 0.) + mix(uSkyHorizon * .3, uSkyZenith, N.y * .5 + .5) * .7); a = cov * vA;
      } else {
        float c = max(dot(-I, N), 0.), F = .02 + .98 * pow(1. - c, 5.);
        vec3 t = refract(I, N, .7519), N2 = N - 2. * dot(N, t) * t; N2 = normalize(N2);
        vec3 o = refract(t, N2, 1.33); if (dot(o, o) < .1) o = reflect(t, N2);
        vec3 R = reflect(I, N);
        float ms = max(dot(o, uSunDir), 0.), mr = max(dot(R, uSunDir), 0.);
        float px = clamp(vPx / 6., 0., 1.);                                                 // 小到看不清形状时，用平均的闪光代替
        col = envW(o) * .92 * (1. - F) + envW(R) * F;
        vec3 sharp = uSunColor * (pow(ms, 90.) * 5. + pow(ms, 9.) * .35 + pow(mr, 600.) * 9.);
        float mu = max(dot(I, uSunDir), 0.); float tw = .35 + 1.3 * pow(.5 + .5 * sin(uTimeF(vSeed)), 4.);
        vec3 avg = (uSkyHorizon * .7 + uSunColor * (.24 + .9 * pow(mu, 3.) + 3.2 * pow(mu, 20.))) * tw;
        col += mix(avg, sharp + avg * .30, px);
        a = cov * vA * mix(.85, clamp(.42 + .62 * pow(rr, 3.) + F, 0., 1.) , px);
      }
      col = applyAtmos(min(col, vec3(14.)), vWp, cameraPosition);
      gl_FragColor = vec4(col * a, a);
    }`.replace('uTimeF(vSeed)', 'vSeed * 80. + vWp.x * 9. + vWp.y * 23.') });
}

// ── 细雾 / 沙尘：带侵蚀噪声的软团，离地/水面越近越淡（廉价软粒子）
function puffMaterial(res) {
  return new THREE.ShaderMaterial({ ...premul, uniforms: waterUniforms({ uRes: res }),
    vertexShader: /* glsl */`
    attribute vec4 aP, aV, aC; varying vec2 vQ; varying vec4 vC, vV; varying vec3 vWp;
    void main(){
      vec4 mv = viewMatrix * vec4(aP.xyz, 1.); vQ = position.xy; vC = aC; vV = aV;
      vec2 o = position.xy * aP.w; o.y *= .82; mv.xy += o; vWp = aP.xyz + vec3(o, 0.) * mat3(viewMatrix);
      vC.x *= smoothstep(.25, 1.1, -mv.z);
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: GLSL_WATER + /* glsl */`
    varying vec2 vQ; varying vec4 vC, vV; varying vec3 vWp;
    void main(){
      float r = length(vQ); if (r > 1.) discard;
      float sd = vV.w * 97., age = vC.z; vec2 q = mat2(cos(sd), sin(sd), -sin(sd), cos(sd)) * vQ;
      float n = fbm(q * (1.5 + vC.y) + sd + vec2(0., age * .7)), n2 = vnoise(q * 9. - sd + age * 2.);
      float body = smoothstep(1., .15, r + (n - .5) * .9);
      float a = vC.x * body * smoothstep(.18 + .35 * age, .75 + .2 * age, n * .8 + n2 * .18 + (1. - r) * .35);
      a *= smoothstep(-.01, .16, vWp.y - vC.w); if (a < .002) discard;
      vec3 I = normalize(vWp - cameraPosition); float mu = dot(I, uSunDir), side = .5 + .5 * dot(normalize(vec3(vQ, .6) * mat3(viewMatrix)), uSunDir);
      vec3 col;
      if (vC.y < .5) col = uSunColor * .34 * mistPhase(mu) * (.6 + .8 * side) + mix(uSkyHorizon, uSkyZenith, .45) * .55;
      else { vec3 alb = mix(vec3(.50, .40, .28), vec3(.62, .53, .41), n2); col = alb * (uSunColor * .318 * (.35 + .75 * side + 1.1 * pow(max(mu, 0.), 6.)) + mix(uSkyHorizon, uSkyZenith, .5) * .65); }
      col = applyAtmos(col, vWp, cameraPosition); gl_FragColor = vec4(col * a, a);
    }` });
}

// ── 水幕：每一"列"记录切水点、诞生时刻、抛射速度；曲面上 (列 t, 抛射比例 λ) 的点走各自的弹道，
//    所以水墙的隆起、外翻、塌落都是解析出来的。片元里做撕裂孔洞、手指状边缘、棱纹与透光。
const COLS_SIDE = 104, COLS_CROWN = 220, COLS = COLS_SIDE * 4 + COLS_CROWN, CS = 12;
function createSheet(T) {
  const data = new Float32Array(COLS * CS); for (let i = 0; i < COLS; i++) data[i * CS + 3] = -1e3;
  const ib = new THREE.InstancedInterleavedBuffer(data, CS); ib.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.InstancedBufferGeometry(), SU = 3, SV = 12, p = [], ix = [];
  for (let j = 0; j <= SV; j++) for (let i = 0; i <= SU; i++) p.push(i / SU, j / SV, 0);
  for (let j = 0; j < SV; j++) for (let i = 0; i < SU; i++) { const a = j * (SU + 1) + i; ix.push(a, a + 1, a + SU + 1, a + 1, a + SU + 2, a + SU + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  [['aO', 0], ['aL', 4], ['aM', 8], ['bO', CS], ['bL', CS + 4], ['bM', CS + 8]].forEach(([k, o]) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, o)));
  g.instanceCount = COLS - 1;
  const mat = new THREE.ShaderMaterial({ ...premul, side: THREE.DoubleSide, uniforms: waterUniforms({ uT: T }),
    vertexShader: /* glsl */GLSL_NOISE + `
    attribute vec4 aO, aL, aM, bO, bL, bM; uniform float uT;
    varying vec3 vWp; varying vec4 vS; varying vec2 vR;   // vS = 路径长, λ, 归一化龄, 强度 ; vR = 行坐标, 种子
    void main(){
      bool ok = abs(aM.w - bM.w) < .5 && bO.w >= aO.w && bO.w - aO.w < .13 && uT - aO.w < 1.6;
      if (!ok) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float u = position.x; vec4 O = mix(aO, bO, u), L = mix(aL, bL, u); float d = mix(aM.x, bM.x, u), sd = aM.z;
      float tau = max(uT - O.w, 0.);
      float f = .80 + .34 * vnoise(vec2(d * 2.3, sd)) + .16 * (vnoise(vec2(d * 8.5, sd + 9.)) - .5);
      vec3 V = L.xyz * f; float lam0 = clamp(.5 * 9.81 * tau / max(V.y, .05), 0., 1.);
      float lam = mix(max(lam0 - .06 - .14 / (V.y * tau + .15), 0.), 1., position.y);
      float k = .9, tr = (1. - exp(-k * tau)) / k;                       // 空气阻力
      vec3 P = O.xyz; P.xz += V.xz * pow(lam, .62) * tr; P.y += V.y * lam * tr - .5 * 9.81 * tau * tau * .92 - .01;
      P.xz += normalize(V.xz + 1e-5) * .035 * (vnoise(vec2(d * 5., lam * 3. - tau * 4.)) - .5) * min(tau * 6., 1.);
      vS = vec4(d, lam, clamp(tau * 9.81 / (2. * max(V.y, .05)), 0., 1.2), L.w * step(lam0, .985)); vR = vec2(position.y, sd); vWp = P;
      gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.);
    }`,
    fragmentShader: GLSL_WATER + /* glsl */`
    varying vec3 vWp; varying vec4 vS; varying vec2 vR; uniform float uT;
    float hgt(vec2 p){ return vnoise(p * vec2(6.5, 2.6)) * .62 + vnoise(p * vec2(17., 6.) + 4.) * .28 + vnoise(p * vec2(44., 13.)) * .10; }
    void main(){
      if (vS.w < .01) discard;
      vec2 p = vec2(vS.x, vS.y * 1.0 + vR.y); float age = vS.z;
      vec2 fp = fwidth(p); float lod = smoothstep(.14, .02, fp.x + fp.y * .5), h = hgt(p), hx = hgt(p + vec2(.008, 0.)) - h, hy = hgt(p + vec2(0., .02)) - h;
      vec3 dx = dFdx(vWp), dy = dFdy(vWp), N = normalize(cross(dx, dy) + vec3(0., 1e-9, 0.)), I = normalize(vWp - cameraPosition);
      if (dot(N, I) > 0.) N = -N;
      vec3 Tg = normalize(cross(N, vec3(0., 1., .01))), B = cross(N, Tg); float gr = smoothstep(.02, .30, age) * lod; hx *= gr; hy *= gr; N = normalize(N + (Tg * hx * 3.6 + B * hy * 2.2)); 
      // 边缘指状撕裂：手指高度随路径变化，越老越深
      float fing = vnoise(vec2(vS.x * 7., vR.y)) * .6 + vnoise(vec2(vS.x * 23., vR.y + 3.)) * .4;
      float edge = 1. - (.04 + (.12 + .55 * age) * fing * fing), top = vR.x - edge, fe = min(fwidth(vR.x) * 1.3 + .012, .25);
      float rim = smoothstep(-.13, -.01, top) * (1. - smoothstep(-fe, fe, top));
      float a = 1. - smoothstep(-fe, fe, top);
      // 孔洞：沿抛射方向拉长
      vec2 hp = p + .07 * vec2(vnoise(p * 6. + 3.), vnoise(p * 6. + 17.)); float hn = vnoise(mat2(.86, .5, -.5, .86) * (hp * vec2(13., 6.)) + 11.) * .54 + mix(.5, vnoise(mat2(.6, -.8, .8, .6) * (hp * vec2(33., 20.)) + 2.), lod) * .30 + vnoise(hp * vec2(70., 38.)) * .16 * lod + .08 * (1. - lod), thr = mix(-.1, .66, smoothstep(.12, .95, age)) + .22 * vR.x * vR.x * smoothstep(0., .3, age);
      float hole = smoothstep(thr - .02 - .12 * (1. - lod), thr + .05 + .12 * (1. - lod), hn), lip = hole * (1. - smoothstep(thr + .04, thr + .10, hn)) * smoothstep(.05, .2, age), bead = smoothstep(.45, .75, vnoise(vec2(vS.x * 38., vR.y + 7.)));
      a *= hole;
      if (a < .004) discard;
      float c = max(dot(-I, N), 0.), F = .02 + .98 * pow(1. - c, 5.); vec3 R = reflect(I, N);
      float mu = dot(I, uSunDir), mr = max(dot(R, uSunDir), 0.);
      vec3 rf = refract(I, N, .82); float mt = max(dot(rf, uSunDir), 0.);
      float bub = smoothstep(.50, .80, vnoise(p * vec2(30., 12.) + 8.) * .45 + vnoise(p * vec2(7., 3.) + 1.) * .55 + age * .16) * gr;
      float foam = clamp(bub * (.24 + .72 * age) + rim * (.25 + .6 * bead) + lip * .5 + .10 + .30 * smoothstep(.16, 0., vR.x) + .22 * h * gr, 0., 1.);
      vec3 sky = mix(uSkyHorizon, uSkyZenith, .4);
      vec3 clear = envW(R) * F + mix(envW(rf), uSkyZenith * vec3(.25, .62, .60), .35) * .55 * (1. - F) + uSunColor * (pow(mr, 260.) * 6. + pow(mt, 40.) * 2.6 + pow(mt, 6.) * .35);
      vec3 white = sky * .9 + uSunColor * .318 * (.80 + .5 * max(dot(N, uSunDir), 0.)) + uSunColor * (.42 * pow(max(mu, 0.), 3.) + .85 * pow(max(mu, 0.), 14.));
      vec3 col = mix(clear, white, foam);
      float al = a * mix(.10 + .7 * F + .22 * h * h + .30 * lip + .5 * clamp(pow(mt, 40.) + pow(mr, 200.), 0., 1.), .9, foam) * clamp(vS.w * 1.4, 0., 1.);
      al *= smoothstep(1.18, .8, age) * smoothstep(-.01, .14, vR.x + 1. - smoothstep(.05, .35, age));
      col = applyAtmos(min(col, vec3(12.)), vWp, cameraPosition); gl_FragColor = vec4(col * al, al);
    }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
  return { mesh, data, ib };
}

// ───────────────────────── 羽毛 ─────────────────────────
function featherGeometry() {
  const g = new Geo(), L = .15, C = [1, 1, 1];
  const bendY = t => .020 * Math.pow(Math.max(t - .1, 0), 2) * 1.2 - .004 * t, cx = t => .010 * Math.sin(t * 2.2) * t; // 主轴的弯
  const wid = (t, s) => { const v = prof([[.13, .1], [.2, .62], [.32, .9], [.55, 1], [.78, .86], [.92, .52], [1, .05]], t); return v * (s < 0 ? .0165 : .0215); };
  for (const s of [-1, 1]) g.grid(9, 44, (u, v) => { const t = .13 + .87 * v, w = u * wid(t, s);
    // 羽枝朝羽尖斜出：外缘的点向羽尖方向推
    return [cx(t) + s * w, bendY(t) - .10 * w - 6 * w * w + .0012 * Math.sin(t * 23 + s) * u * u, (t - .5) * L + w * .75 * (1 - v * .85), C, u, t, s, 0, 0, 0]; }, { flip: s > 0 });
  g.grid(7, 26, (u, v) => { const a = u * TAU, r = lerp(.00115, .00026, Math.pow(v, .8)) * (v < .03 ? .5 : 1), t = v * .985; return [cx(t) + Math.cos(a) * r, bendY(t) + Math.sin(a) * r * .9 + .00016, (t - .5) * L, C, 0, t, 0, 0, 1, 0]; }, { wrap: true, flip: true });
  return g.build('aF');
}
function featherMaterial() {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .62, envMapIntensity: 1, alphaToCoverage: true });
  return atmosphere(m, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aF; varying vec4 vF; varying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF; vB = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vF; varying vec2 vB;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float shaft = vF.z, down = smoothstep(.36, .17, vB.y), sd = vF.x * 7.3;
        float bc = (vB.y - vB.x * .10) * 150.;                                  // 羽枝坐标（一根 = 1）
        float grp = vnoise(vec2(vB.y * 21. - vB.x * 2.2, sd)), jag = vnoise(vec2(bc * .5, sd + 3.));
        bc += (vnoise(vec2(vB.y * 40., vB.x * 3. + sd)) - .5) * (.6 + 5. * down);
        float fw = fwidth(bc), tri = abs(fract(bc) - .5) * 2., vis = clamp(1.2 - fw * 1.4, 0., 1.);
        float barb = mix(.75, smoothstep(.95, .35, tri), vis);
        float split = smoothstep(.76, .80, grp) * smoothstep(.18, .75, vB.x);       // 羽片裂口
        float open = max(max(split, down), smoothstep(.72, 1.02, vB.x + jag * .22));  // 羽小枝脱开处能看到缝
        float al = mix(1., mix(.6, smoothstep(.85, .45, tri), vis), open);
        al *= 1. - smoothstep(.86, .99, vB.x + jag * .13 + down * .25 * vnoise(vec2(vB.y * 90., sd)));
        al *= 1. - split * smoothstep(.80, .88, grp);
        al *= mix(1., .35 + .65 * vnoise(vec2(vB.y * 170., vB.x * 7.)), down);
        diffuseColor.a = shaft > .5 ? 1. : al; if (diffuseColor.a < .08) discard;
        vec3 fc = mix(vec3(.80, .79, .76), vec3(.88, .87, .85), barb) * mix(1., .93, down); fc *= 1. - .10 * smoothstep(.10, 0., vB.x);
        diffuseColor.rgb = shaft > .5 ? mix(vec3(.72, .62, .45), vec3(.86, .82, .72), smoothstep(.1, .7, vB.y)) : fc;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = shaft > .5 ? .32 : .72;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (shaft < .5) { vec3 qx = dFdx(vViewPosition), qy = dFdy(vViewPosition); float hb = tri * .5 * vis; vec3 gr = cross(qy, normal) * dFdx(hb) + cross(normal, qx) * dFdy(hb); normal = normalize(normal + gr * .0012 / max(abs(dot(qx, cross(qy, normal))), 1e-12) * .35); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz); totalEmissiveRadiance += diffuseColor.rgb * uSunColor * .318 * (shaft > .5 ? .15 : .62) * mix(1., .72, barb) * max(dot(-normal, sv), 0.); }`);
  }, 'fx-feather');
}

// ───────────────────────── 鱼（沙丁鱼，全长 0.22m，头朝 +Z）─────────────────────────
const F_UP = [[0, .0006], [.03, .0046], [.08, .0084], [.15, .0123], [.25, .0160], [.4, .0184], [.55, .0170], [.7, .0130], [.85, .0080], [.95, .0056], [1, .0058]];
const F_DN = [[0, .0010], [.03, .0056], [.08, .0098], [.15, .0142], [.25, .0186], [.4, .0216], [.55, .0204], [.7, .0150], [.85, .0084], [.95, .0056], [1, .0058]];
const F_W = [[0, .0008], [.03, .0036], [.08, .0066], [.15, .0094], [.25, .0114], [.4, .0128], [.55, .0118], [.7, .0088], [.85, .0050], [.95, .0026], [1, .0013]];
const F_Z0 = .112, F_LB = .186, fz = u => F_Z0 - u * F_LB;
const gillEdge = v => .235 - .055 * Math.pow(Math.abs(v - .56) * 2, 2.2); // 鳃盖后缘
function fishGeometry(hi) {
  const g = new Geo(), W = [1, 1, 1], nu = hi ? 56 : 18, nv = hi ? 110 : 26;
  g.grid(nu, nv, (uu, t) => {
    const u = Math.pow(t, 1.25), a = uu * TAU, v = 1 - Math.abs(uu * 2 - 1), sx = -Math.sin(a), cy = Math.cos(a); // uu=0 背脊，v:0 背→1 腹
    const vv = v, up = prof(F_UP, u), dn = prof(F_DN, u), w = prof(F_W, u);
    let r = 1; const ge = gillEdge(vv);
    if (hi) {
      r += .040 * smooth(ge - .10, ge - .008, u) * (1 - smooth(ge - .004, ge + .006, u)) * smooth(.12, .3, vv) * (1 - smooth(.92, 1, vv)); // 鳃盖翘起
      r += .02 * Math.exp(-Math.pow((u - .165) / .006, 2)) * smooth(.4, .55, vv) * (1 - smooth(.85, .95, vv));                       // 前鳃盖骨
      const mv = .60 - u * 1.2; r -= .16 * Math.exp(-Math.pow((vv - mv) / .035, 2)) * (1 - smooth(.045, .062, u)) * smooth(0, .012, u); // 口裂
      r -= .05 * Math.exp(-(Math.pow((u - .098) / .030, 2) + Math.pow((vv - .40) / .13, 2)));                                        // 眼窝
    }
    const keel = cy < 0 ? 1 - .20 * Math.pow(-cy, 6) : 1;  // 腹棱收窄
    const e = Math.sign(sx) * Math.pow(Math.abs(sx), .92) * keel;
    return [e * w * r, (cy > 0 ? up : dn) * cy * r + (u < .06 ? -.0012 * (1 - u / .06) : 0), fz(u), W, 0, 0, u, vv, 0, 0];
  }, { wrap: true });
  // 尾鳍：深叉
  const NF = hi ? 34 : 13, NR = hi ? 10 : 5;
  g.grid(NF, NR, (p, q) => { const a = p * 2 - 1, A = Math.abs(a), len = .011 + .033 * Math.pow(A, 1.25), z0 = fz(1) + .003;
    return [.0012 * (1 - q) * Math.sin(p * 9) * .2, a * (.0056 + (.0285 * Math.pow(q, .8)) * (.55 + .45 * A)), z0 - q * len, W, 0, 0, q, p * 26, 1, A]; });
  // 背鳍、臀鳍
  const fin = (u0, u1, sgn, tab, base, sweep, rays, n) => g.grid(n, hi ? 8 : 4, (p, q) => { const u = lerp(u0, u1, p), h = tab(p), y = (sgn > 0 ? prof(F_UP, u) : -prof(F_DN, u)) - sgn * .0008;
    return [.0007 * Math.sin(p * 7) * q, y + sgn * q * h, fz(u) - q * h * sweep, W, 0, 0, q, p * rays, 1, .3]; });
  fin(.40, .54, 1, p => .0200 * Math.pow(1 - p, 1.25) * smooth(-.10, .10, p) + .0045, 0, .75, 15, hi ? 26 : 9);
  fin(.77, .93, -1, p => .0062 * (1 - p * .55) * smooth(-.05, .2, p) + .0012, 0, .6, 16, hi ? 22 : 7);
  // 胸鳍、腹鳍（成对）
  for (const s of [-1, 1]) {
    const pair = (u, vy, xw, len, wd, out, down, rays) => g.grid(hi ? 14 : 5, hi ? 9 : 4, (p, q) => { const f = p - .5, l = len * (1 - .45 * p), y0 = vy, w = prof(F_W, u) * xw;
      return [s * (w - .0008 + q * l * out + .0012 * q * q * Math.sin(p * 6)), y0 - q * l * down + f * wd * -(.30 + 1.1 * Math.sin(q * 2.2)), fz(u) + f * -.002 - q * l * .92, W, 0, 0, q, p * rays, 1, .5]; });
    pair(.262, -.0098, .86, .030, .0075, .30, .28, 13); pair(.53, -.0186, .30, .014, .005, .28, .22, 8);
    // 眼：球冠 + 角膜；u = 归一化半径
    const er = .0062, eu = .098, ec = V3(s * (prof(F_W, eu) * .80), .0028, fz(eu)), nn = V3(s * .955, .16, .22).normalize(), tx = V3(0, 1, 0).cross(nn).normalize(), ty = nn.clone().cross(tx);
    g.grid(hi ? 24 : 8, hi ? 12 : 4, (p, q) => { const a = p * TAU, rr = q * 1.02, th = rr * 1.25, R = er * Math.sin(th) / Math.sin(1.25), H = .0030 * (Math.cos(th) - Math.cos(1.25)) / (1 - Math.cos(1.25)) - .0004;
      const x = Math.cos(a) * R, y = Math.sin(a) * R; return [ec.x + tx.x * x + ty.x * y + nn.x * H, ec.y + tx.y * x + ty.y * y + nn.y * H, ec.z + tx.z * x + ty.z * y + nn.z * H, W, 0, 0, q, p, 2, 0]; }, { wrap: true });
  }
  return g.build('aF');
}
function fishMaterial(uFlop) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: .3, metalness: .6, clearcoat: 1, clearcoatRoughness: .07, alphaToCoverage: true });
  return atmosphere(m, s => {
    s.uniforms.uFlop = uFlop;
    s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
      attribute vec4 aF; varying vec4 vF; varying vec3 vOp; uniform vec3 uFlop;   // x 幅度 y 相位 z C 形弯
      void fishBend(inout vec3 p, inout vec3 n){
        float ph = uFlop.y;
        #ifdef USE_INSTANCING
          ph = uFlop.y * 1.0 + instanceMatrix[3].x * 3.1; 
        #endif
        float s = .06 - p.z, k = 24.;                       // s: 从头后起算，尾为正
        float e = smoothstep(-.06, .17, s), A = uFlop.x * .042 * e * e + .0008 * e, dA = uFlop.x * .042 * 2. * e * 5.;
        float th = k * s - ph, C = uFlop.z * 5.5;
        float x = A * sin(th) + C * (s * s - .002), dx = A * k * cos(th) + dA * sin(th) * .8 + 2. * C * s;
        float c = 1. / sqrt(1. + dx * dx), si = dx * c;      // 切线 (dx/ds) → 旋转截面
        float px = p.x; p.x = x + px * c; p.z += px * si * 1.; p.z += (1. - c) * s * .5;
        n = vec3(n.x * c - n.z * si, n.y, n.x * si + n.z * c);
      }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 fp = position; fishBend(fp, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = fp; vF = aF; vOp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', /* glsl */`#include <clipping_planes_pars_fragment>
      varying vec4 vF; varying vec3 vOp; float fH, fRough, fMet;
      // 覆瓦状圆鳞：返回 (到鳞缘距离, 高度, id)
      vec2 fN; vec4 scale(vec2 p){ vec4 best = vec4(0., -1., 0., 0.);
        for (int j = 0; j < 3; j++) { float row = floor(p.x) - float(j) + 1.; float off = mod(row, 2.) * .5; float cy = floor(p.y - off) + .5 + off;
          vec2 d = vec2((p.x - row) / 1.25, p.y - cy); float r = length(d * vec2(1., 1.16 + .25 * step(0., -d.x)));
          if (d.x > -.75 && r < .80 && best.y < 0.) best = vec4(.80 - r, h21(vec2(row, cy)), d); }
        return best; }`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float u = vF.x, v = vF.y; vec3 Vv = normalize(vViewPosition); fH = 0.; fRough = .3; fMet = 0.; float px = length(fwidth(vOp)); fN = vec2(0.);
        if (vF.z < .5) {
          float ge = .235 - .055 * pow(abs(v - .56) * 2., 2.2), sgx = sign(vOp.x);
          float body = smoothstep(ge - .002, ge + .004, u);
          vec2 sp = vec2(u * 47., v * 13. + .25); vec4 s4 = scale(sp); vec3 sc = vec3(s4.x, 0., max(s4.y, 0.)); float sv = clamp(1.6 - px * 640., 0., 1.);
          float nz = vnoise(vec2(u * 60., v * 14. + sgx * 5.)), fine = vnoise(vec2(u * 420., v * 60.));
          float back = smoothstep(.40, .20, v + (nz - .5) * .06), belly = smoothstep(.70, .95, v);
          vec3 cb = mix(vec3(.012, .045, .070), vec3(.030, .115, .125), nz), cs = vec3(.78, .80, .80), cw = vec3(.86, .85, .82);
          vec3 c = mix(cs, cw, belly); c = mix(c, cb, back);
          // 干涉色：随视角滑动的青—金—粉，集中在背腹交界与侧线
          float nv = clamp(dot(normalize(vNormal) * (gl_FrontFacing ? 1. : -1.), Vv), 0., 1.);
          vec3 ir = .5 + .5 * cos(6.283 * (vec3(0., .33, .67) + nv * 1.15 + v * 1.5 + sc.z * .10 * sv + nz * .15));
          float band = exp(-pow((v - .37) / .075, 2.)), lat = exp(-pow((v - .30) / .022, 2.));
          c = mix(c, c * (.55 + ir * .95), .30 + .45 * band * (1. - back * .5)); c += vec3(.05, .20, .19) * lat * body * .8;
          // 侧斑一列
          float sx = (u - .27) * 17., si = floor(sx); vec2 sd2 = vec2((fract(sx) - .5) * 1.0, (v - .385 - .018 * sin(si * 5.)) * 13.);
          float spot = smoothstep(.36, .16, length(sd2) + (nz - .5) * .25) * step(0., si) * step(si, 8.) * (1. - .09 * si); c = mix(c, vec3(.02, .035, .05), spot * .78);
          c *= mix(1., mix(.62, 1.05, smoothstep(0., .13, sc.x)) * (.86 + .24 * sc.z), body * sv * .85);
          // 头部：鳃盖放射纹、鳃缝、口裂、鼻孔
          float head = 1. - body; vec2 q = vec2((u - .175) * 3.1, v - .28); float ang = atan(q.x, q.y);
          float str = (.5 + .5 * sin(ang * 34.)) * smoothstep(.155, .20, u) * smoothstep(.40, .5, v) * smoothstep(.9, .75, v) * head;
          c *= 1. - .28 * str; c = mix(c, vec3(.66, .60, .42), head * .28 * smoothstep(.3, .45, v) * smoothstep(.8, .5, v));
          float slit = exp(-pow((u - ge - .003) / .0032, 2.)) * smoothstep(.16, .3, v) * smoothstep(.98, .85, v); c = mix(c, vec3(.05, .018, .016), slit * .9);
          float mv = .60 - u * 1.2, mouth = exp(-pow((v - mv) / .022, 2.)) * smoothstep(.060, .050, u); c = mix(c, vec3(.045, .02, .02), mouth * .9);
          float nos = smoothstep(.0011, .0006, length(vec2((u - .042) * .186, (v - .33) * .012))); c = mix(c, vec3(.01), nos);
          c *= .93 + .14 * fine; diffuseColor.rgb = c;
          fH = str * .00007 * sv - slit * .0003; fN = (vec2(.10 + s4.z * .30, s4.w * .42) + (vec2(fract(sc.z * 7.), fract(sc.z * 13.)) - .5) * .20) * body * sv;
          fRough = mix(.20, .36, back) + .10 * (sc.z - .5) * sv + .06 * head; fMet = mix(.92, .35, back) * (1. - spot * .5) * (1. - mouth);
        } else if (vF.z < 1.5) {
          float ray = abs(fract(v + sin(u * 3.) * .08) - .5) * 2., br = 1. - abs(ray * 2. - 1.), vis = clamp(1.5 - fwidth(v) * 2.4, 0., 1.);
          float r1 = mix(.45, max(smoothstep(.62, .95, ray), smoothstep(.72, .95, br) * smoothstep(.35, .8, u)), vis);
          float ed = smoothstep(.96, .90, u + .05 * vnoise(vec2(v * 3., 1.)) * u); 
          diffuseColor.rgb = mix(vec3(.26, .29, .26), vec3(.13, .14, .105), r1) * mix(1., .45, smoothstep(.55, 1., u) * vF.w); diffuseColor.a = mix(.38, 1., max(r1, smoothstep(.25, 0., u))) * ed;
          if (diffuseColor.a < .05) discard; fH = r1 * .00018 * vis; fRough = .32; fMet = .15;
        } else {
          float lim = smoothstep(.93, .97, u); vec3 ir2 = mix(vec3(.80, .74, .52), vec3(.30, .33, .32), smoothstep(.47, .92, u) + .35 * smoothstep(.2, .0, v) * 0.) * (.75 + .35 * vnoise(vec2(v * 60., u * 5.)));
          float pu = smoothstep(.47, .44, u + .02 * sin(v * 6.283)); vec3 c = mix(ir2, vec3(.004), pu); c = mix(c, vec3(.55, .45, .2), smoothstep(.05, 0., abs(u - .485)) * .6); c = mix(c, vec3(.03, .04, .045), lim);
          diffuseColor.rgb = c; fRough = .12; fMet = (1. - pu) * .75 * (1. - lim);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = fMet;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 qx = dFdx(-vViewPosition), qy = dFdy(-vViewPosition), r1 = cross(qy, normal), r2 = cross(normal, qx); float det = dot(qx, r1);
          vec2 dh = vec2(dFdx(fH), dFdy(fH)); dh = clamp(dh, -px * .28, px * .28); vec3 gr = sign(det) * (dh.x * r1 + dh.y * r2); vec3 gu = r1 * dFdx(vF.x) + r2 * dFdy(vF.x), gv = r1 * dFdx(vF.y) + r2 * dFdy(vF.y); vec3 n0 = normal; normal = normalize(abs(det) * normal - gr * 1.3);
          if (vF.z < .5) normal = normalize(normal + sign(det) * (fN.x * gu / max(length(gu), 1e-12) + fN.y * gv / max(length(gv), 1e-12)) * .55); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vF.z > .5 && vF.z < 1.5) { vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz); totalEmissiveRadiance += vec3(.55, .56, .42) * uSunColor * .318 * .6 * max(dot(-normal, sv), 0.) * (1. - vF.x * .4); }`);
  }, 'fx-fish');
}

// ───────────────────────── 鸟 / 蝶 / 帆船 共用材质 ─────────────────────────
// aW = (翼展比例 s 或 头部前伸量, 翼侧 ±1/0, 部件类型, 头部权重)
// iG = (肩 x0, 半翼展 b, 肩高 y, 头部转角 | 蝴蝶色相)，iW = (肩关节扇角, 腕关节弯角, 手部后掠, 扭转)
// 部件：0 羽衣  1 飞羽叶片  2 喙/脚/漆面（光滑）  3 蝶翅  4 帆布  5 夜灯  6 尾流泡沫  7 眼
const GLSL_POSE = /* glsl */`
attribute vec4 aW, iG, iW;
void birdPose(inout vec3 p, inout vec3 n){
  if (aW.y != 0.) {
    float s = aW.x, b = iG.y, ho = max(s - .48, 0.), w = smoothstep(.44, .62, s);
    float d = b * (min(s, .48) + ho * cos(iW.z)), z = p.z - ho * b * sin(iW.z) + .10 * b * sin(iW.z) * smoothstep(0., .48, s);
    float tw = iW.w * s, h = p.y - iG.z - z * tan(tw);
    vec2 q = vec2(0.); float a = 0., ds = d / 6.;
    for (int i = 0; i < 6; i++) { float t = (float(i) + .5) / 6. * s; a = iW.x * smoothstep(-.02, .10, t) * (1. - .16 * t) + iW.y * smoothstep(.36, .62, t); q += vec2(cos(a), sin(a)) * ds; }
    a = iW.x * smoothstep(-.02, .10, s) * (1. - .16 * s) + iW.y * smoothstep(.36, .62, s);
    float c = cos(a), si = sin(a); p = vec3(aW.y * (iG.x + q.x - si * h), iG.z + q.y + c * h, z);
    n = vec3(n.x, n.y, n.z + n.y * tw); float nx = n.x * aW.y; n = normalize(vec3(aW.y * (nx * c - n.y * si), nx * si + n.y * c, n.z));
  } else if (aW.w > 0.) {
    float a = iG.w * aW.w, c = cos(a), si = sin(a), dz = aW.x; float x = p.x; p.x = x * c + dz * si; p.z += dz * (c - 1.) - x * si; n = vec3(n.x * c + n.z * si, n.y, n.z * c - n.x * si);
  }
}`;
function lifeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .7 });
  return atmosphere(m, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL_POSE + '\nvarying vec4 vW, vG; varying vec2 vU; varying vec3 vOp;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 bp = position; birdPose(bp, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = bp; vW = aW; vG = iG; vU = uv; vOp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vW, vG; varying vec2 vU; varying vec3 vOp; float lR, lT, lH;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float K = floor(vW.z + .5); lR = .72; lT = 0.; lH = 0.; float px = length(fwidth(vOp));
        if (K < .5) {                                   // 羽衣：细密的鳞状羽
          float sz = vG.y * .024; vec2 q = vec2(vU.x * 26., vOp.z / sz); if (vW.y != 0.) q = vec2(vOp.x / sz * .8, -vU.y * 20.);
          float row = floor(q.y), off = mod(row, 2.) * .5; vec2 f = vec2(fract(q.x + off) - .5, fract(q.y)); float e = f.y - .55 * (1. - 4. * f.x * f.x);
          float vis = clamp(1.3 - px / sz * 6., 0., 1.); float lum = dot(diffuseColor.rgb, vec3(.333));
          float edge = smoothstep(.10, -.02, abs(e)); diffuseColor.rgb *= 1. + vis * (.20 * edge * smoothstep(.6, .3, lum) - .10 * smoothstep(-.35, 0., e) * step(e, 0.) * smoothstep(.7, .3, lum));
          diffuseColor.rgb *= .95 + .1 * vnoise(q * vec2(1., 9.)) * vis; lH = (e < 0. ? e + .5 : e - .3) * mix(.00045, .00009, smoothstep(.3, .6, lum)) * vis * vG.y / .56; lR = .8; lT = vW.y != 0. ? .12 : 0.;
        } else if (K < 1.5) {                           // 飞羽：羽轴 + 羽枝
          float sh = smoothstep(.10, .03, abs(vU.x)), bz = (vU.y * 60. - abs(vU.x) * 6.), vis = clamp(1.3 - fwidth(bz) * 1.2, 0., 1.);
          float lum = dot(diffuseColor.rgb, vec3(.333)); if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.60, .61, .62), smoothstep(.06, .25, lum) * .75);
          diffuseColor.rgb *= 1. - .22 * smoothstep(.65, 1., abs(vU.x)) - .10 * vis * (abs(fract(bz) - .5) * 2.);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .55 + .03, sh * smoothstep(1., .7, vU.y) * .7); lH = -abs(vU.x) * .0007 * vG.y / .56; lR = .62; lT = .5;
        } else if (K < 2.5) lR = .34;
        else if (K < 3.5) {                             // 蝶翅：vU = (展向, 弦向)，色相由实例给
          float hue = vG.w; vec2 q = vU; vec3 a = hue < 1. ? vec3(.92, .74, .16) : hue < 2. ? vec3(.10, .24, .72) : vec3(.86, .82, .72);
          float vein = abs(fract(atan(q.y - .1, q.x + .05) * 5.) - .5) * 2.; float r = length(q - vec2(-.02, .1)), edge = vW.x;
          float mg = smoothstep(.80, .90, q.x + .06 * sin(q.y * 40.)); vec3 c = a * (.8 + .3 * vnoise(q * 18.));
          c = mix(c, vec3(.015, .012, .01), max(mg, smoothstep(.93, 1., vein) * .75)); float sp = smoothstep(.055, .035, length(vec2(fract(q.y * 7.) - .5, (q.x - .92) * 6.)) * .3); c = mix(c, a * 1.05 + .08, sp * mg);
          if (hue >= 2.) { float bar = smoothstep(.42, .5, abs(fract(q.x * 3.2 - q.y * .5) - .5) * 1.05); c = mix(c, vec3(.02), bar * smoothstep(1.0, .3, q.y + .1)); c = mix(c, vec3(.75, .20, .06), smoothstep(.13, .09, length(q - vec2(.35, .95)))); }
          diffuseColor.rgb = c; lR = .55; lT = .55;
        } else if (K < 4.5) {                           // 帆布：横幅拼缝
          float seam = abs(fract(vU.y * 9.) - .5) * 2.; diffuseColor.rgb *= 1. - .10 * smoothstep(.93, .99, seam) - .05 * vnoise(vU * vec2(14., 40.)); lT = .55; lR = .8;
        } else if (K < 5.5) { totalEmissiveRadianceL = diffuseColor.rgb * uNight * 9.; }
        else if (K < 6.5) { float n = fbm(vec2(vU.x * 9., vU.y * 30. - uTime * .5)); float k = n + abs(vU.x - .5) * abs(vU.x - .5) * -1.4 * (1. - vU.y) - vU.y * .42 - .22 + .18 * smoothstep(.25, .5, abs(vU.x - .5)); if (k + (h21(gl_FragCoord.xy) - .5) * .16 < 0.) discard; lR = .9; }
        else { lR = .08; }`.replace('totalEmissiveRadianceL', 'lEm'))
      .replace('float lR, lT, lH;', 'float lR, lT, lH; vec3 lEm = vec3(0.);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lR;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (lH != 0.) { vec3 qx = dFdx(-vViewPosition), qy = dFdy(-vViewPosition), r1 = cross(qy, normal), r2 = cross(normal, qx); float det = dot(qx, r1);
          vec2 dh = clamp(vec2(dFdx(lH), dFdy(lH)), -px * .5, px * .5); normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += lEm; if (lT > 0.) { vec3 sv = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz); totalEmissiveRadiance += diffuseColor.rgb * uSunColor * .318 * lT * max(dot(-normal, sv), 0.); }`);
  }, 'fx-life');
}
function lifeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL_POSE).replace('#include <begin_vertex>', 'vec3 transformed = position, bn = vec3(0., 1., 0.); birdPose(transformed, bn);'); };
  m.customProgramCacheKey = () => 'fx-life-depth'; return m;
}

// ── 鸟的几何：躯干放样 + 覆羽翼面 + 逐根飞羽 + 扇形尾羽 + 喙/眼/收起的脚。坐标 +Z 前。
const WHITE = [.80, .80, .79], GREY = [.235, .265, .305], BLACK = [.016, .017, .020];
function birdGeometry(o) {
  const g = new Geo(), { b, x0, shY, body, neckZ } = o;
  const hw = z => z > neckZ ? smooth(neckZ, neckZ + o.neckL, z) : 0, V = (x, y, z, c, u, v, k) => [x, y, z, c, u, v, Math.max(z - neckZ, 0), 0, k, hw(z)];
  // 躯干：body = [z, yc, rx, rTop, rBot]
  const zs = body.map(r => r[0]), col = k => body.map(r => [-r[0], r[k]]), cy = col(1), rx = col(2), rt = col(3), rb = col(4), zA = zs[0], zB = zs[zs.length - 1];
  g.grid(o.lo ? 12 : 22, o.lo ? 22 : 36, (u, t) => { const z = lerp(zA, zB, t), a = u * TAU, s = -Math.sin(a), c = Math.cos(a);
    return V(s * prof(rx, -z), prof(cy, -z) + c * (c > 0 ? prof(rt, -z) : prof(rb, -z)), z, o.bodyCol(z, c), Math.abs(u * 2 - 1) , t, 0); }, { wrap: true });
  // 喙
  const B = o.bill; for (const lo of [0, 1]) g.grid(o.lo ? 6 : 12, o.lo ? 6 : 14, (u, t) => { const a = u * TAU, s = -Math.sin(a), c = Math.cos(a), z = lerp(B.z0, B.z1 - (lo ? B.len * .05 : 0), t), k = B.shape(t, lo);
    const y = B.y + B.drop * t + (lo ? -k[1] * .72 : k[1] * .72) + c * k[1]; return V(s * k[0], y - (lo ? 0 : B.hook * Math.pow(t, 6)), z, B.col(t, lo, c), u, t, 2); }, { wrap: true });
  for (const s of [-1, 1]) {
    // 眼
    const E = o.eye, nn = V3(s, .12, .30).normalize(), tx = V3(0, 1, 0).cross(nn).normalize(), ty = nn.clone().cross(tx);
    if (E) g.grid(12, 6, (u, q) => { const a = u * TAU, th = q * 1.45, R = E.r * Math.sin(th), H = E.r * Math.cos(th) * .7, c = q < .5 ? [.004, .004, .005] : q < .85 ? E.iris : E.ring, x = Math.cos(a) * R, y = Math.sin(a) * R, z = E.z + tx.z * x + ty.z * y + nn.z * H;
      return V(s * E.x + tx.x * x + ty.x * y + nn.x * H, E.y + tx.y * x + ty.y * y + nn.y * H, z, c, u, q, 7); }, { wrap: true });
    // 脚：收在尾下
    const L = o.leg; if (L) { const x = s * L.x; g.tube([x, L.y, L.z], [x * .9, L.y + L.r * 1.5, L.z - L.len], L.r, L.r * .8, L.col, 6);
      g.grid(5, 4, (u, t) => [x * .9 + (u - .5) * L.len * .5 * t, L.y + L.r + .002 * Math.cos(u * 12.56) * t, L.z - L.len - t * L.len * .55, L.col, 0, t, 0, 0, 2, 0]); }
    // 翼面（臂 + 手的覆羽，薄翼型闭合壳）
    const S = (sp, y, z, c, u, v, k) => [s * (x0 + sp * b), y, z, c, u, v, sp, s, k, 0], flip = s < 0;
    g.grid(o.lo ? 11 : 21, o.lo ? 9 : 18, (u, t) => { const sp = t * .93, top = u > .5, q = Math.abs(u * 2 - 1), le = prof(o.le, sp), ch = prof(o.ch, sp) * lerp(.66, .40, smooth(.45, .9, sp)), th = prof(o.th, sp);
      const f = 2.6 * (.2969 * Math.sqrt(q) - .126 * q - .3516 * q * q + .2843 * q * q * q - .1036 * q * q * q * q) * 2, cam = .055 * ch * (1 - Math.pow(2 * q - .8, 2));
      return S(sp, shY + cam + (top ? 1 : -.45) * f * th + .0008 * b, le - q * ch, o.covert(sp, q, top), top ? 0 : 1, q, 0); }, { flip });
    // 一根飞羽
    const blade = (s0, z0, s1, z1, w, lift, colf) => { const nx = (s1 - s0) * b, nz = z1 - z0, l = Math.hypot(nx, nz), ax = nx / l, az = nz / l;
      g.grid(o.lo ? 2 : 4, o.lo ? 3 : 7, (u, t) => { const e = u * 2 - 1, tt = Math.pow(t, .8), ww = w * (.55 + .45 * smooth(0, .3, tt)) * Math.sqrt(Math.max(1 - Math.pow(tt, 7), 0.0)) * (e > 0 ? 1.15 : .85) + 1e-5, bow = .035 * l * Math.sin(tt * 3.14) * (o.bow || 1);
        const px = tt * nx - az * e * ww + az * -bow, pz = tt * nz + ax * e * ww + ax * bow;
        return S(s0 + px / b, shY + lift + .0011 * b / .56 * e + .003 * (1 - Math.abs(e)) * b / .56 * .3 - .012 * tt * tt * b * .3, z0 + pz, colf(tt), e, tt, 1); }, { flip }); };
    const NP = 10, NS = o.nSec;
    for (let i = 0; i < NP; i++) { const f = i / (NP - 1), T = o.pTip(f), r0 = lerp(.50, .80, f), z0 = prof(o.le, r0) - prof(o.ch, r0) * .22; blade(r0, z0, T[0], T[1], o.pW * lerp(1.1, .82, f), -.0012 * i * b / .56 + .001, t => o.pCol(f, t, i)); }
    for (let i = 0; i < NS; i++) { const f = i / (NS - 1), r0 = lerp(.02, .49, f), z0 = prof(o.le, r0) - prof(o.ch, r0) * .35, sp = r0 + lerp(-.012, .035, f), z1 = prof(o.le, sp) - prof(o.ch, sp) * (1 + .018 * Math.sin(i * 2.4)); blade(r0, z0, sp, z1, o.sW, -.0006 * i * b / .56 * .3 + .001, t => o.sCol(f, t)); }
  }
  // 尾羽
  const Tl = o.tail; for (let i = 0; i < Tl.n; i++) { const f = i / (Tl.n - 1) * 2 - 1, a = f * Tl.spread, L = Tl.len * (1 - .06 * f * f * Tl.round); g.grid(3, 6, (u, t) => { const e = u * 2 - 1, w = Tl.w * (.6 + .4 * t) * Math.sqrt(1 - Math.pow(t, 8)) + 1e-5, x = Math.sin(a) * t * L + Math.cos(a) * e * w + f * Tl.w * .8, z = -Math.cos(a) * t * L + Math.sin(a) * e * w;
    return [x, Tl.y + .0015 * (1 - Math.abs(f)) * 3 + .0008 * e + t * Tl.rise, Tl.z + z, Tl.col(t), e, t, 0, 0, 1, 0]; }, { flip: true }); }
  return g.build();
}
const gullGeometry = () => { const b = .56; return birdGeometry({ b, x0: .036, shY: .022, neckZ: .085, neckL: .06, bow: 1,
  body: [[.190, .031, .0055, .007, .008], [.186, .032, .012, .013, .013], [.172, .035, .0205, .0195, .0195], [.152, .036, .0245, .022, .023], [.130, .032, .0255, .0225, .0265], [.105, .022, .031, .026, .034], [.07, .010, .043, .031, .045], [.02, .002, .0535, .035, .054], [-.03, .002, .051, .034, .053], [-.08, .005, .042, .028, .045], [-.12, .010, .031, .020, .034], [-.165, .0145, .019, .010, .019], [-.205, .0165, .009, .004, .008], [-.222, .017, .002, .001, .002]],
  bodyCol: (z, c) => { const m = smooth(.30, .62, c) * smooth(.088, .062, z) * smooth(-.128, -.098, z); return mix3(WHITE, GREY, m); },
  bill: { z0: .172, z1: .240, len: .06, y: .0305, drop: -.007, hook: .0055, shape: (t, lo) => { const e = Math.sqrt(Math.max(1 - Math.pow(t, 5), 0)); return [lerp(.0072, .0030, t) * e + .0002, (lo ? lerp(.0040, .0030, t) + .0012 * Math.exp(-Math.pow((t - .68) / .12, 2)) : lerp(.0050, .0036, t)) * e + .0002]; },
    col: (t, lo, c) => lo && t > .58 && t < .80 ? [.62, .05, .02] : mix3([.72, .48, .06], [.80, .58, .14], t) },
  eye: { x: .0205, y: .0415, z: .168, r: .0052, iris: [.74, .62, .22], ring: [.62, .16, .03] },
  leg: { x: .017, y: -.030, z: -.085, len: .055, r: .0026, col: [.70, .48, .10] },
  le: [[0, .060], [.12, .066], [.27, .078], [.42, .108], [.50, .114], [.62, .102], [.78, .066], [.93, .012], [1, -.03]],
  ch: [[0, .165], [.12, .160], [.27, .152], [.42, .146], [.5, .140], [.65, .112], [.8, .08], [.93, .042], [1, .02]],
  th: [[0, .0125], [.25, .0095], [.5, .0070], [.75, .0035], [.93, .0012]],
  covert: (s, q, top) => { if (!top) return mix3(WHITE, [.62, .63, .64], smooth(.3, .8, s) * .6); const c = mix3(GREY, [.20, .23, .27], smooth(.5, .9, q)); return mix3(c, WHITE, smooth(.10, 0, q) * .8 * (1 - smooth(.6, .9, s))); },
  nSec: 17, pW: .0145, sW: .0175,
  pTip: f => [lerp(.53, 1, Math.pow(f, .72)), prof([[0, -.026], [.25, -.044], [.5, -.060], [.75, -.066], [.9, -.062], [1, -.048]], f)],
  pCol: (f, t, i) => { const bl = smooth(lerp(1.05, .28, smooth(.25, 1, f)), lerp(1.12, .38, smooth(.25, 1, f)), t); let c = mix3(GREY, BLACK, bl); if (i >= 8) c = mix3(c, WHITE, smooth(.78, .81, t) * (1 - smooth(.91, .94, t))); return mix3(c, WHITE, smooth(.962, .985, t)); },
  sCol: (f, t) => mix3(GREY, WHITE, smooth(.80, .88, t)),
  tail: { n: 12, spread: .30, len: .115, w: .0125, y: .0165, z: -.135, rise: -.002, round: 1, col: () => WHITE } }); };
const pelicanGeometry = () => { const b = 1.38, W = [.82, .80, .76], K = [.02, .02, .022]; return birdGeometry({ b, x0: .10, shY: .10, neckZ: .30, neckL: .1, lo: true,
  body: [[.52, .16, .012, .015, .015], [.49, .17, .040, .045, .045], [.44, .175, .052, .052, .055], [.38, .165, .055, .05, .09], [.30, .10, .085, .10, .13], [.18, .04, .14, .12, .15], [0, .01, .175, .13, .16], [-.2, .02, .155, .11, .14], [-.38, .04, .09, .07, .085], [-.52, .055, .03, .025, .03], [-.55, .055, .008, .008, .008]],
  bodyCol: () => W, bill: { z0: .50, z1: .90, len: .4, y: .155, drop: -.05, hook: .012, shape: (t, lo) => [lerp(.026, .012, t), lo ? lerp(.030, .006, t) : lerp(.012, .006, t)], col: (t, lo) => lo ? [.75, .42, .12] : [.45, .42, .42] },
  leg: { x: .05, y: -.08, z: -.36, len: .13, r: .009, col: [.62, .36, .22] },
  le: [[0, .16], [.27, .19], [.48, .25], [.62, .23], [.8, .15], [.93, .05], [1, -.02]], ch: [[0, .42], [.27, .40], [.5, .39], [.65, .30], [.8, .22], [.93, .13], [1, .05]], th: [[0, .035], [.3, .026], [.5, .018], [.75, .009], [.93, .003]],
  covert: (s, q, top) => mix3(W, K, top ? smooth(.62, .85, s) : smooth(.7, .9, s) * .4), nSec: 20, pW: .042, sW: .05,
  pTip: f => [lerp(.52, 1, Math.pow(f, .70)), prof([[0, -.14], [.3, -.17], [.6, -.17], [.85, -.13], [1, -.06]], f)], pCol: () => K, sCol: (f, t) => K,
  tail: { n: 10, spread: .5, len: .16, w: .03, y: .05, z: -.46, rise: 0, round: 2, col: () => W } }); };

function butterflyGeometry() {
  const g = new Geo(), K = [.03, .025, .02], C = [1, 1, 1], b = .034;
  for (const s of [-1, 1]) {
    // 前翅与后翅：极坐标外形（角度, 半径）
    const wing = (tab, z0, a0, a1, y, off) => g.grid(6, 19, (r, v) => { const a = lerp(a0, a1, v), R = prof(tab, v) * b * r, x = Math.cos(a) * R; return [s * (.0012 + x), y + .0006 * Math.sin(v * 25) * r, z0 + Math.sin(a) * R, C, r, off + v, Math.min(x / b, 1), s, 3, 0]; }, { flip: s < 0 });
    wing([[0, .62], [.25, 1], [.5, .84], [.8, .72], [1, .5]], .004, 1.02, -.32, .0003, 0); wing([[0, .5], [.3, .70], [.6, .74], [.82, .86], [.9, .62], [1, .4]], -.001, .05, -1.45, -.0002, .25);
    g.tube([s * .0004, .0006, .0115], [s * .0065, .004, .021], .00012, .0001, K, 3); g.tube([s * .0065, .004, .021], [s * .0070, .0042, .0222], .0003, .0002, K, 4);
  }
  g.grid(8, 12, (u, t) => { const a = u * TAU, r = prof([[0, .0003], [.1, .0014], [.2, .0012], [.35, .0021], [.5, .0015], [.8, .0011], [1, .0002]], t); return [-Math.sin(a) * r, Math.cos(a) * r - .0002, .0125 - t * .026, K, u, t, 0, 0, 2, 0]; }, { wrap: true });
  return g.build();
}

function boatGeometry() { // 约 11m 单桅纵帆船，水线 y=0，船头 +Z
  const g = new Geo(), HULL = [.78, .78, .75], NAVY = [.03, .07, .16], TEAK = [.36, .22, .11], ALU = [.62, .63, .64], SAIL = [.86, .84, .78], RED = [.35, .04, .03];
  const beam = t => 1.65 * prof([[0, .62], [.25, .90], [.5, 1], [.75, .72], [.92, .28], [1, .015]], t), sheer = t => .95 + .42 * Math.pow(t, 2) + .08 * (1 - t), Z = t => -5 + t * 10.6;
  g.grid(23, 25, (u, t) => { const q = u * 2 - 1, A = Math.abs(q), y = lerp(-.45, sheer(t), Math.pow(A, 1.7)), rake = t > .8 ? (t - .8) * 3.2 * Math.pow(A, 1.7) - .5 * (t - .8) * 5 * (1 - Math.pow(A, 1.7)) : 0;
    return [Math.sign(q) * beam(t) * Math.pow(A, .55) * (.8 + .2 * A), y, Z(t) + rake, y < .06 ? RED : y > sheer(t) - .16 && A < .98 ? NAVY : HULL, u, t, 0, 0, 2, 0]; });
  g.grid(9, 21, (u, t) => { const q = u * 2 - 1, r = t > .8 ? (t - .8) * 3.2 : 0; return [q * beam(t) * .985, sheer(t) - .03 + .07 * (1 - q * q), Z(t) + r, TEAK, u, t, 0, 0, 2, 0]; }, { flip: true });
  g.grid(9, 2, (u, t) => { const q = u * 2 - 1; return [q * beam(0) * .98, lerp(-.3, sheer(0), t), -5.0 - .25 * (1 - t), HULL, u, t, 0, 0, 2, 0]; });   // 尾板
  g.grid(16, 9, (u, t) => { const a = Math.PI * u, w = .95 * prof([[0, .75], [.3, 1], [.8, .7], [1, .25]], t); return [Math.cos(a) * w, 1.0 + Math.pow(Math.sin(a), .5) * .52 * prof([[0, .7], [.15, 1], [.7, .85], [1, .15]], t), -1.6 + t * 4.2, Math.sin(a) > .45 && Math.sin(a) < .9 && t > .15 && t < .85 && Math.abs(Math.cos(a)) > .3 ? [.02, .03, .04] : HULL, u, t, 0, 0, 2, 0]; });
  g.tube([0, .9, 1.4], [0, 14.2, 1.15], .085, .05, ALU, 8); g.tube([0, 2.25, 1.35], [.55, 2.15, -3.7], .06, .05, ALU, 6);
  // 主帆：弧形鼓肚（受风偏向 +x）；前帆
  g.grid(12, 22, (u, t) => { const ch = 4.75 * (1 - Math.pow(t, 1.25)) * (1 + .14 * Math.sin(t * 3.1)) + .12, y = 2.4 + t * 11.2, a = .11 + .10 * t; return [Math.sin(a) * u * ch + .12 * ch * Math.sin(Math.PI * Math.pow(u, .75)), y - .12 * u * u * (1 - t), 1.33 - .17 * t - Math.cos(a) * u * ch, SAIL, u, t, 0, 0, 4, 0]; });
  g.grid(10, 20, (u, t) => { const lz = lerp(6.0, 1.55, t), ch = 4.7 * (1 - t) + .06, a = .16 + .1 * t; return [Math.sin(a) * u * ch + .13 * ch * Math.sin(Math.PI * Math.pow(u, .7)), 1.65 + t * 10.9 + .25 * u * (1 - t), lz - Math.cos(a) * u * ch, SAIL, u, t, 0, 0, 4, 0]; });
  const W = [[[0, 13.9, 1.15], [0, 1.35, 6.05]], [[0, 14.1, 1.15], [0, 1.0, -5]], [[0, 13.7, 1.15], [1.5, 1.1, .9]], [[0, 13.7, 1.15], [-1.5, 1.1, .9]]]; for (const [a, c] of W) g.tube(a, c, .014, .014, ALU, 3);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = .05 + i * .16, t1 = t + .16, p = [s * beam(t) * .97, sheer(t), Z(t)], q = [s * beam(t1) * .97, sheer(t1), Z(t1)]; g.tube(p, [p[0], p[1] + .6, p[2]], .016, .016, ALU, 4); if (i < 5) g.tube([p[0], p[1] + .6, p[2]], [q[0], q[1] + .6, q[2]], .01, .01, ALU, 3); }
  // 舵手
  g.grid(8, 8, (u, t) => { const a = u * TAU, r = prof([[0, .16], [.35, .20], [.62, .23], [.74, .08], [.80, .10], [.9, .115], [1, .01]], t); return [.35 - Math.sin(a) * r, 1.05 + t * 1.0, -3.9 + Math.cos(a) * r * .8, t > .76 ? [.42, .25, .17] : [.55, .08, .05], u, t, 0, 0, 0, 0]; }, { wrap: true });
  g.grid(8, 5, (u, t) => { const a = u * TAU, r = .11 * Math.sin(Math.PI * (t * .96 + .02)); return [-Math.sin(a) * r, 14.3 + .11 * Math.cos(Math.PI * t), 1.15 + Math.cos(a) * r, [1, .93, .78], u, t, 0, 0, 5, 0]; }, { wrap: true });
  g.grid(7, 26, (u, t) => [(u - .5) * (2.2 + 6 * t), .05 - .1 * t, 5.2 - t * 32, [.8, .84, .86], u, t, 0, 0, 6, 0], { flip: true });
  return g.build();
}

// ───────────────────────── 主体 ─────────────────────────
export function createFX({ scene, track, ocean = null, terrain = null, quality = 1, boatLanes = null, boatOk = null } = {}) {
  const Q = quality, group = new THREE.Group(); group.name = 'fx'; scene && scene.add(group);
  const R = rng(9137), rnd = (a, b) => a + (b - a) * R(), gauss = () => (R() + R() + R() - 1.5) * .8165;
  const T = { value: 0 }, res = { value: new THREE.Vector2(1920, 1080) };
  const seaAt = (x, z) => ocean && ocean.heightAt ? ocean.heightAt(x, z) || 0 : 0;
  const landAt = (x, z) => { const h = terrain && terrain.heightAt ? terrain.heightAt(x, z) : -50; return Number.isFinite(h) ? h : -50; };
  function groundAt(x, y, z) { // 路面 / 地形 / 海面中最高者
    let h = Math.max(landAt(x, z), seaAt(x, z));
    if (track && track.nearest) { const n = track.nearest(x, z, 30); if (n && Math.abs(n.d) < 2.6 && !(n.dist > 3.5) && n.y < y + .5) h = Math.max(h, n.y); } return h; }

  const drops = new Pool(Q >= 1 ? 2600 : 900, dropMaterial(res), 7), puffs = new Pool(Q >= 1 ? 260 : 90, puffMaterial(res), 8), sheet = createSheet(T);
  group.add(sheet.mesh, drops.mesh, puffs.mesh);
  const camVel = drops.mesh.material.uniforms.uCamVel.value;

  // ── 发射 ──
  function drop(x, y, z, vx, vy, vz, r, gy, kind = 0, lig = 0, alpha = 1) {
    const o = drops.add(), { P, V, C, X } = drops; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = r; V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = R();
    C[o] = alpha; C[o + 1] = kind; C[o + 2] = lig; C[o + 3] = 0; X[o] = gy; X[o + 1] = 0; X[o + 2] = .0002 / r * (kind ? .5 : 1); X[o + 3] = kind; }
  function puff(x, y, z, vx, vy, vz, size, alpha, life, kind, gy) {
    const o = puffs.add(), { P, V, C, X } = puffs; P[o] = x; P[o + 1] = y; P[o + 2] = z; P[o + 3] = size; V[o] = vx; V[o + 1] = vy; V[o + 2] = vz; V[o + 3] = R();
    C[o] = 0; C[o + 1] = kind; C[o + 2] = 0; C[o + 3] = gy; X[o] = life; X[o + 1] = alpha; X[o + 2] = size; X[o + 3] = 0; }
  // 水幕环形列
  let strip = 1, sheetTill = -1;
  const ring = [0, 1, 2, 3].map(i => ({ b: COLS_SIDE * i, n: COLS_SIDE, h: 0 })), crown = { b: COLS_SIDE * 4, n: COLS_CROWN, h: 0 };
  // 两个切水点可同时各拖一片水幕（喙、前轮）；按"预测位置最近"认领
  const hists = [0, 1].map(i => ({ i, x: 0, z: 0, t: -9, d: 0, id: 0, k: 0, done: true }));
  function claim(x, z, vel) { let b = null, bd = .81; for (const h of hists) { const e = T.value - h.t; if (e > .12 || e < 1e-7 || h.done) continue; // 同一帧已被另一个切水点用掉的不再认领
      const dx = x - h.x - vel.x * e, dz = z - h.z - vel.z * e, d = dx * dx + dz * dz; if (d < bd) { bd = d; b = h; } }
    if (b) return b; b = hists[0].t <= hists[1].t ? hists[0] : hists[1]; if (b.done || T.value - b.t > .12) { b.id = ++strip; b.d = rnd(0, 40); b.k = 0; b.am = 0; b.done = false; b.x = x; b.z = z; return b; } return null; }
  const put = (i, a, b, c, d, e, f, g, h, k, l, m, n) => { const D = sheet.data, o = i * CS; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; D[o + 4] = e; D[o + 5] = f; D[o + 6] = g; D[o + 7] = h; D[o + 8] = k; D[o + 9] = l; D[o + 10] = m; D[o + 11] = n; };
  function column(rg, x, y, z, vx, vy, vz, amp, d, side, seed, id) {
    let i = rg.h; put(rg.b + i, x, y, z, T.value, vx, vy, vz, amp, d, side, seed, id);
    if (i === rg.n - 1) { rg.h = 0; put(rg.b, x, y, z, T.value, vx, vy, vz, amp, d, side, seed, id); }
    rg.h++; if (rg.h < rg.n) sheet.data[(rg.b + rg.h) * CS + 11] = -1;       // 断开与旧数据的连接
    sheet.ib.needsUpdate = true; sheetTill = Math.max(sheetTill, T.value + 1.5); }

  const OPT = {};
  function spray(pos, vel, n = 12, opts = OPT) {
    const { sheet: sh = 0, mist = 1, size = 1, up = 1, spread = 1, inherit = .16 } = opts, sp = Math.hypot(vel.x, vel.z) + 1e-4, fx = vel.x / sp, fz = vel.z / sp, lx = fz, lz = -fx; // l = 左
    const vu = clamp(1.1 + sp * .165, 1.2, 4.6) * up, vl = clamp(.5 + sp * .125, .6, 3.2) * spread, vf = sp * inherit, gy = seaAt(pos.x, pos.z), y = gy + .01;
    const hist = sh > 0 ? claim(pos.x, pos.z, vel) : null;
    if (hist) {
      const step = Math.hypot(pos.x - hist.x, pos.z - hist.z); hist.d += step;
      if (step > .02 || hist.k === 0) { hist.x = pos.x; hist.z = pos.z; hist.t = T.value; hist.k++; const am = hist.am += (Math.min(1, sh) - hist.am) * .22, g = .15 + .85 * am;
        for (let s = 0; s < 2; s++) { const q = s ? -1 : 1; column(ring[hist.i * 2 + s], pos.x + lx * q * .015, y, pos.z + lz * q * .015, lx * q * vl + fx * vf, vu * g, lz * q * vl + fz * vf, am, hist.d, q, s * 17.3 + 1, hist.id); } } else hist.t = T.value;
    }
    const D = sheet.data, nn = Math.round(n * (Q >= 1 ? 3 : 1.2));
    for (let i = 0; i < nn; i++) {
      const q = R() < .5 ? 1 : -1, big = R(), r = (.0020 + .0085 * Math.pow(big, 9) + .0032 * big * big) * size;
      if (hist && hist.k > 3 && R() < .72) { // 从水幕边缘撕落：挑一条新近的列，取其当前弹道状态
        const rg = ring[hist.i * 2 + (q > 0 ? 0 : 1)], back = 1 + Math.floor(R() * R() * Math.min(26, hist.k - 1)), c = rg.b + ((rg.h - back + rg.n * 2) % rg.n), o = c * CS;
        if (D[o + 11] === hist.id) { const tau = Math.max(T.value - D[o + 3], 0), l = rnd(.72, 1.06), tr = (1 - Math.exp(-.9 * tau)) / .9, py = D[o + 1] + D[o + 5] * l * tr - 4.5 * tau * tau;
          if (py > gy + .02) { const L = Math.pow(l, .62), j = .35; drop(D[o] + D[o + 4] * L * tr, py, D[o + 2] + D[o + 6] * L * tr, D[o + 4] * L + gauss() * j, D[o + 5] * l - G * tau + rnd(0, .9), D[o + 6] * L + gauss() * j, r, gy, 0, R() < .45 ? rnd(.3, 1) : 0); continue; } } }
      const e = R(), l = .25 + .9 * Math.sqrt(e), a = gauss() * .45; // 直接溅出
      drop(pos.x + lx * q * .02, y + .01, pos.z + lz * q * .02, lx * q * vl * l * 1.05 + fx * (vf + a * sp * .1), vu * l * rnd(.7, 1.22), lz * q * vl * l * 1.05 + fz * (vf + a * sp * .1), r, gy, 0, R() < .5 ? rnd(.2, 1) : 0);
    }
    const nm = n * .17 * mist; for (let i = 0, m = Math.floor(nm + R()); i < m; i++) { const q = R() < .5 ? 1 : -1, l = rnd(.3, .9); puff(pos.x - fx * R() * sp * .016, y + rnd(.05, .22) * up, pos.z - fz * R() * sp * .016, lx * q * vl * l + fx * vf * .7, vu * l * .55, lz * q * vl * l + fz * vf * .7, rnd(.12, .26) * (.6 + .4 * size), rnd(.10, .22) * mist, rnd(.5, 1.1), 0, gy); }
  }
  function splash(pos, k = 1, drift = null) {
    const gy = seaAt(pos.x, pos.z), id = ++strip, N = 27, r0 = .05 + .09 * k, vu = 1.5 + 2.2 * Math.sqrt(k), vo = .55 + .85 * k, dx = drift ? drift.x * .15 : 0, dz = drift ? drift.z * .15 : 0, sd = rnd(0, 50);
    if (crown.h + N + 2 >= crown.n) crown.h = 1; const cx = pos.x, cz = pos.z, d0 = rnd(0, 9);
    let f0 = 0; for (let i = 0; i <= N; i++) { const a = i / N * TAU, w = i === N ? f0 : rnd(.72, 1.12); if (!i) f0 = w; column(crown, cx + Math.cos(a) * r0, gy, cz + Math.sin(a) * r0, Math.cos(a) * vo * w + dx, vu * w, Math.sin(a) * vo * w + dz, .9, d0 + i * .11 * (1 + k), 1, sd, id); }
    crown.h++; const n = Math.floor((Q >= 1 ? 90 : 35) * Math.min(k, 2.5) + 12);
    for (let i = 0; i < n; i++) { const a = R() * TAU, l = Math.sqrt(R()), b = R(); drop(cx + Math.cos(a) * r0, gy + .02, cz + Math.sin(a) * r0, Math.cos(a) * vo * rnd(.3, 1.4) + dx, vu * rnd(.45, 1.25) * (1.2 - .4 * l), Math.sin(a) * vo * rnd(.3, 1.4) + dz, (.0022 + .010 * Math.pow(b, 7) + .003 * b) * (.8 + .25 * k), gy, 0, R() < .5 ? rnd(.2, 1) : 0); }
    for (let i = 0; i < 3 + 4 * k; i++) puff(cx + gauss() * .1, gy + .12, cz + gauss() * .1, gauss() * vo * .6 + dx, vu * rnd(.2, .5), gauss() * vo * .6 + dz, rnd(.12, .3) * (.7 + .3 * k), .22, rnd(.5, 1.1), 0, gy);
    ocean && ocean.disturb && ocean.disturb(cx, cz, .5 * k, .35 + .35 * k);
  }
  function dust(pos, vel, n = 4) {
    const gy = groundAt(pos.x, pos.y + .3, pos.z), y = Math.max(gy, Math.min(pos.y, gy + .3)), sp = Math.hypot(vel.x, vel.z);
    for (let i = 0; i < n; i++) { puff(pos.x + gauss() * .05, y + rnd(.02, .07), pos.z + gauss() * .05, vel.x * rnd(.05, .24) + gauss() * .35, rnd(.15, .75), vel.z * rnd(.05, .24) + gauss() * .35, rnd(.07, .15), rnd(.16, .34) * smooth(0, 3, sp + 1), rnd(.7, 1.7), 1, gy);
      for (let j = 0; j < 2; j++) drop(pos.x + gauss() * .03, y + .015, pos.z + gauss() * .03, vel.x * rnd(-.05, .35) + gauss() * .6, rnd(.5, 2.1), vel.z * rnd(-.05, .35) + gauss() * .6, rnd(.0008, .0024), gy, 1); } }
  function drip(pos, vel) { drop(pos.x, pos.y, pos.z, vel ? vel.x * .96 + gauss() * .06 : 0, (vel ? vel.y : 0) - .15, vel ? vel.z * .96 + gauss() * .06 : 0, rnd(.0018, .0036), groundAt(pos.x, pos.y, pos.z), 0, R() < .3 ? .6 : 0); }

  // ── 羽毛 ──
  const NFE = 6, feathers = [], fMesh = new THREE.InstancedMesh(featherGeometry(), featherMaterial(), NFE); fMesh.frustumCulled = false; fMesh.castShadow = false; fMesh.receiveShadow = true; fMesh.visible = false; fMesh.count = 0; group.add(fMesh);
  function feather(pos, vel) { const f = feathers.length < NFE ? (feathers.push({ p: V3(), v: V3() }), feathers[feathers.length - 1]) : feathers.reduce((a, b) => a.t > b.t ? a : b);
    f.p.copy(pos); vel ? f.v.copy(vel).multiplyScalar(.85) : f.v.set(0, 0, 0); f.t = 0; f.ph = rnd(0, TAU); f.yaw = rnd(0, TAU); f.w = rnd(2.2, 3.0); f.sp = rnd(-.7, .7); f.s = rnd(.8, 1.25); f.rest = 0; f.tum = 1; f.gy = -50; f.gt = 0; return f; }
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), eA = new THREE.Euler(), sA = V3(), vA = V3(), vB = V3(), vC = V3(), vD = V3(), ZERO = V3(), UP = V3(0, 1, 0);
  function stepFeathers(dt) {
    let n = 0; for (let i = feathers.length - 1; i >= 0; i--) { const f = feathers[i]; f.t += dt; if (f.t > 40) { feathers.splice(i, 1); continue; }
      const wx = U.uWind.value.x * .45, wz = U.uWind.value.y * .45;
      if ((f.gt -= dt) < 0) { f.gt = .25; f.gy = groundAt(f.p.x, f.p.y + .2, f.p.z); }
      if (!f.rest) { // 落叶式摆荡：横摆角 θ 正弦，侧滑沿翼面方向，摆到两端时失升力下沉
        f.tum *= Math.exp(-dt * 1.1); f.ph += dt * f.w * (1 + f.tum); f.yaw += f.sp * dt * (1 + 5 * f.tum); const th = Math.sin(f.ph), cs = Math.cos(f.yaw), sn = Math.sin(f.yaw), sl = Math.cos(f.ph) * .62, k = 1 - Math.exp(-dt * 3.2);
        f.v.x += (wx + cs * sl - f.v.x) * k; f.v.z += (wz + sn * sl - f.v.z) * k; f.v.y += (-.62 + .42 * Math.abs(Math.cos(f.ph)) + .10 * Math.sin(f.t * 1.3 + f.yaw) - f.v.y) * k; f.p.addScaledVector(f.v, dt);
        f.roll = -th * .55 - f.tum * f.ph * .6; f.pit = .16 * Math.cos(f.ph * .5) + .1; if (f.p.y < f.gy + .008) { f.rest = 1; f.p.y = f.gy + .008; } }
      else { f.roll = damp(f.roll % TAU, .05, 6, dt); f.pit = damp(f.pit, .02, 6, dt); if (f.gy < .8 && landAt(f.p.x, f.p.z) < 0) { f.p.y = seaAt(f.p.x, f.p.z) + .006; f.p.x += wx * .15 * dt; f.p.z += wz * .15 * dt; } }
      const s = f.s * smooth(40, 36, f.t) * smooth(0, .06, f.t); qA.setFromAxisAngle(UP, -f.yaw); eA.set(f.pit, 0, f.roll); qB.setFromEuler(eA); qA.multiply(qB); M.compose(f.p, qA, sA.set(s, s, s)); fMesh.setMatrixAt(n++, M); }
    fMesh.count = n; fMesh.visible = n > 0; if (n) fMesh.instanceMatrix.needsUpdate = true; }

  // ── 鱼 ──
  const flop = { value: V3(0, 0, 0) }, fishObj = new THREE.Mesh(fishGeometry(true), fishMaterial(flop)); fishObj.castShadow = true; fishObj.receiveShadow = true; fishObj.visible = false; fishObj.name = 'fish'; group.add(fishObj);
  let fAmt = 0, fExt = false, fT = 0;
  const fishStep = dt => { fT += dt; const burst = .45 + .55 * Math.pow(.5 + .5 * Math.sin(fT * 5.1 + Math.sin(fT * 2.3) * 2), 2); flop.value.x = damp(flop.value.x, fAmt * burst, 14, dt); flop.value.y += dt * (3 + 30 * fAmt * (.6 + .4 * burst)); flop.value.z = Math.sin(fT * 11.3 + Math.sin(fT * 3.7)) * flop.value.x * .55; };
  const fish = { object: fishObj, setFlop(a) { fAmt = clamp(a, 0, 1.5); }, update(dt) { fExt = true; fishStep(dt); } };
  // 海湾里跃出水面的鱼（乌头鱼，放大 1.9 倍）
  const jFlop = { value: V3(.35, 0, 0) }, NJ = Q >= 1 ? 5 : 3, jumpers = [], jMesh = new THREE.InstancedMesh(fishGeometry(false), fishMaterial(jFlop), NJ); jMesh.frustumCulled = false; jMesh.visible = false; group.add(jMesh);
  const gapA = track ? track.sample(0).pos.clone() : V3(), gapB = track ? track.sample(track.gap.end).pos.clone() : V3(100, 0, 0);
  let jT = 2.5; function stepJumpers(dt, rp, ahead) {
    jFlop.value.y += dt * 26; jT -= dt;
    if (jT < 0 && jumpers.length < NJ) { const mid = clamp(((rp.x - gapA.x) * (gapB.x - gapA.x) + (rp.z - gapA.z) * (gapB.z - gapA.z)) / Math.max(gapA.distanceToSquared(gapB), 1), 0, 1), k = Math.hypot(rp.x - lerp(gapA.x, gapB.x, mid), rp.z - lerp(gapA.z, gapB.z, mid)); jT = rnd(1.6, 6);
      if (k < 220) { const t = clamp(mid + rnd(.02, .30), .08, .92), x = lerp(gapA.x, gapB.x, t) + rnd(-6, 6), z = lerp(gapA.z, gapB.z, t) + (R() < .5 ? -1 : 1) * rnd(3, 16), m = 1 + Math.floor(R() * 2.4), a = rnd(0, TAU);
        for (let i = 0; i < m && jumpers.length < NJ; i++) { const px = x + rnd(-1.2, 1.2), pz = z + rnd(-1.2, 1.2); if (landAt(px, pz) > -.8) continue; const b = a + gauss() * .3, h = rnd(1.6, 2.8); jumpers.push({ p: V3(px, 0, pz), v: V3(Math.cos(b) * h, rnd(3.0, 4.6), Math.sin(b) * h), t: -i * rnd(.15, .4), s: rnd(1.5, 2.3), r: rnd(-1, 1) }); } } }
    let n = 0; for (let i = jumpers.length - 1; i >= 0; i--) { const j = jumpers[i], was = j.t; j.t += dt; if (j.t < 0) continue; if (was <= 0) { j.p.y = seaAt(j.p.x, j.p.z) - .05; splash(j.p, .35, j.v); }
      j.v.y -= G * dt; j.p.addScaledVector(j.v, dt); if (j.v.y < 0 && j.p.y < seaAt(j.p.x, j.p.z)) { splash(j.p, .55, j.v); jumpers.splice(i, 1); continue; }
      vA.copy(j.v).normalize(); qA.setFromUnitVectors(vB.set(0, 0, 1), vA); qB.setFromAxisAngle(vA, j.r + j.t * j.r * 2.5); qB.multiply(qA); M.compose(j.p, qB, sA.setScalar(j.s)); jMesh.setMatrixAt(n++, M); if (R() < dt * 26) drop(j.p.x, j.p.y, j.p.z, j.v.x * .7 + gauss() * .3, j.v.y * .7, j.v.z * .7 + gauss() * .3, rnd(.001, .003), 0); }
    jMesh.count = n; jMesh.visible = n > 0; if (n) jMesh.instanceMatrix.needsUpdate = true; }

  // ── 共用生灵实例 ──
  const lifeMat = lifeMaterial(), lifeDepth = lifeDepthMaterial();
  function flock(geo, n, x0, b, shY) { const m = new THREE.InstancedMesh(geo, lifeMat, n), iG = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), iW = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i < n; i++) iG.setXYZW(i, x0, b, shY, 0); iG.setUsage(THREE.DynamicDrawUsage); iW.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iG', iG); geo.setAttribute('iW', iW);
    m.frustumCulled = false; m.customDepthMaterial = lifeDepth; m.iG = iG; m.iW = iW; group.add(m); return m; }
  // 由前进方向与侧倾角构造姿态矩阵写入实例
  function place(m, i, p, fwd, bank, s) { vA.copy(fwd).normalize(); vB.crossVectors(UP, vA).normalize(); vC.crossVectors(vA, vB); const c = Math.cos(bank), e = Math.sin(bank); // bank>0 = 左翼上抬（向右转）
    vD.copy(vB).multiplyScalar(c).addScaledVector(vC, e); vC.multiplyScalar(c).addScaledVector(vB, -e); M.makeBasis(vD, vC, vA); M.scale(sA.setScalar(s)); M.setPosition(p); m.setMatrixAt(i, M); }

  // ── 海鸥 ──
  const NG = Q >= 1 ? 9 : 7, gMesh = flock(gullGeometry(), NG, .036, .56, .022), gulls = []; gMesh.castShadow = Q >= 1; gMesh.receiveShadow = true;
  const cliff = track ? track.sample(track.length - 24).pos.clone() : V3(); cliff.y += 15;
  const cR = track ? track.sample(track.length - 24).right : V3(0, 0, 1);
  let centerX = 0, centerZ = 0; if (track) { for (let i = 0; i < track.N; i += 16) { centerX += track.pos[i].x; centerZ += track.pos[i].z; } centerX /= track.N / 16; centerZ /= track.N / 16; }
  const outS = Math.sign((cliff.x - centerX) * cR.x + (cliff.z - centerZ) * cR.z) || 1; cliff.addScaledVector(cR, outS * 9);
  for (let i = 0; i < NG; i++) { const a = i / NG * TAU * 1.7; gulls.push({ p: V3(cliff.x + Math.cos(a) * (12 + i * 2), cliff.y + i * 1.3, cliff.z + Math.sin(a) * (12 + i * 2)), v: V3(-Math.sin(a) * 9, 0, Math.cos(a) * 9), acc: V3(), ph: rnd(0, TAU), A: 0, bank: 0, esc: 0, tE: rnd(0, 14), n1: rnd(0, 99), hd: 0, dir: i % 4 === 0 ? -1 : 1, s: rnd(.94, 1.08), flap: 0, slot: V3((4.2 + (i % 3) * 2.7 + rnd(0, 1.5)), 1.4 + (i * 1.37 % 3.6), -7 + i * 2.1), g: 0 }); }
  let gullMode = 0, gullAuto = true, gClock = 0, side = 1; const fwd = V3(0, 0, 1), rt = V3(), tgt = V3(), des = V3(), rVel = V3();
  function stepGulls(dt, r) {
    gClock += dt; const cyc = gClock % 62, want = r.airborne || (cyc > 9 && cyc < 44) ? 1 : 0; if (gullAuto) gullMode = want;
    const sp = Math.hypot(r.vel.x, r.vel.z); if (sp > .5) fwd.set(r.vel.x / sp, 0, r.vel.z / sp); rt.set(-fwd.z, 0, fwd.x);
    side = damp(side, ((r.pos.x - centerX) * rt.x + (r.pos.z - centerZ) * rt.z) >= 0 ? 1 : -1, .8, dt);
    for (let i = 0; i < NG; i++) { const g = gulls[i]; const n = g.n1 + gClock; g.esc = gullMode && gClock * 1.6 % 1e9 > g.tE * .1 ? 1 : 0;
      const far = g.p.distanceTo(r.pos); let esc = g.esc && (i < NG - 2 || r.airborne); if (esc && sp < 3.5) esc = 2; // 骑手太慢：绕着他盘旋
      if (esc === true || esc === 1) { const lx = g.slot.x + 1.6 * Math.sin(n * .31) + 1.1 * Math.sin(n * .73 + 2), ly = g.slot.y + .8 * Math.sin(n * .47) + .5 * Math.sin(n * 1.1), lz = g.slot.z + 3.2 * Math.sin(n * .21 + i) + 1.0 * Math.sin(n * .57);
        tgt.copy(r.pos).addScaledVector(rt, side * lx).addScaledVector(fwd, lz); tgt.y += ly; des.copy(tgt).sub(g.p); const d = des.length(); if (d > 170) { g.p.copy(r.pos).addScaledVector(fwd, -60 - i * 4).addScaledVector(rt, side * (25 + i * 3)); g.p.y += 14 + i; g.v.copy(r.vel).setY(0); des.copy(tgt).sub(g.p); } des.multiplyScalar(d > 30 ? .5 : .75); const dl = des.length(), mx = 13; if (dl > mx) des.multiplyScalar(mx / dl); des.add(r.vel); des.y *= .8; }
      else { const cx = esc === 2 ? r.pos.x + rt.x * side * 9 : cliff.x, cz = esc === 2 ? r.pos.z + rt.z * side * 9 : cliff.z, cy = (esc === 2 ? r.pos.y + 5 : cliff.y) + (i % 5) * 2.1 + 1.5 * Math.sin(n * .13), Rr = 12 + (i * 5.3 % 14) + 3 * Math.sin(n * .11); const dx = g.p.x - cx, dz = g.p.z - cz, d = Math.hypot(dx, dz) + .01, sp0 = 8.6 + (i % 3) * .7, e = clamp((Rr - d) * .12, -1, 1), tx = -dz / d * g.dir, tz = dx / d * g.dir;
        des.set((tx * (1 - Math.abs(e) * .6) + dx / d * e) * sp0, clamp((cy - g.p.y) * .4, -2.2, 1.6), (tz * (1 - Math.abs(e) * .6) + dz / d * e) * sp0); if (far > 260 && esc !== 2 && !r.airborne) { /* 太远看不见，照常盘旋 */ } }
      for (let j = 0; j < NG; j++) if (j !== i) { vA.copy(g.p).sub(gulls[j].p); const d2 = vA.lengthSq(); if (d2 < 6 && d2 > 1e-4) des.addScaledVector(vA, (1.4 / d2)); }
      vA.copy(g.p).sub(r.pos); vA.y -= .8; { const d2 = vA.lengthSq(); if (d2 < 7) des.addScaledVector(vA, 5 / (d2 + .3)); }
      if ((g.g -= dt) < 0) { g.g = .2; g.gy = Math.max(landAt(g.p.x + g.v.x * .4, g.p.z + g.v.z * .4), landAt(g.p.x, g.p.z), 0); } const cl = g.p.y - g.gy; if (cl < 2.2) des.y += (2.2 - cl) * 3; if (cl < .6) g.p.y = Math.max(g.p.y, g.gy + .6);
      // 空速下限 6.5，上限 24
      const dl = des.length(); if (dl < 6.5) { if (dl < .5) des.copy(g.v); des.setLength(6.5); } else if (dl > 27) des.setLength(27);
      vB.copy(des).sub(g.v).multiplyScalar(1.9); const al = vB.length(), am = 11; if (al > am) vB.multiplyScalar(am / al); g.acc.lerp(vB, 1 - Math.exp(-5 * dt)); g.v.addScaledVector(g.acc, dt); g.p.addScaledVector(g.v, dt);
      const hs = Math.hypot(g.v.x, g.v.z) + .01, lat = (g.acc.x * -g.v.z + g.acc.z * g.v.x) / hs, lon = (g.acc.x * g.v.x + g.acc.z * g.v.z) / hs; // lat>0 向右
      g.bank = damp(g.bank, clamp(Math.atan2(lat, G) * 1.15, -1.05, 1.05), 4.5, dt);
      const need = clamp(g.v.y * .34 + lon * .20 + (hs - 12) * .035, 0, 1), beat = smooth(-.25, .35, Math.sin(n * .62 + i * 1.9) + need * 1.7 - .55); g.A = damp(g.A, Math.max(beat * (.55 + .45 * need), need > .5 ? need : 0), 2.6, dt); g.ph += dt * TAU * lerp(2.2, 3.3, g.A);
      const S = Math.sin(g.ph), C = Math.cos(g.ph), wob = .03 * Math.sin(n * 1.7) + .02 * Math.sin(n * 3.1), A = g.A; // C>0 上挥
      g.hd = damp(g.hd, .75 * Math.pow(Math.sin(n * .37 + i), 3) + (esc && far < 16 ? -side * .25 : 0), 4, dt);
      gMesh.iW.setXYZW(i, .17 + wob + A * (.62 * S + .06), lerp(-.30, -.16 + .42 * Math.sin(g.ph - 1.15), A) - wob, lerp(.12 + .16 * smooth(12, 22, hs), .10 + .55 * Math.max(C, 0), A), A * .30 * -C); gMesh.iG.setW(i, g.hd);
      vB.copy(g.v); vB.y = vB.y * .7 + .035 * hs; tgt.copy(g.p); tgt.y -= A * S * .022; place(gMesh, i, tgt, des.copy(vB), g.bank, g.s); }
    gMesh.instanceMatrix.needsUpdate = gMesh.iG.needsUpdate = gMesh.iW.needsUpdate = true; }

  // ── 远处鹈鹕编队：斜线队形，扇翅像波一样从头鸟传到队尾 ──
  const NP = 5, pMesh = flock(pelicanGeometry(), NP, .10, 1.38, .10); let pT = 20;
  function stepPelicans(dt, t) { pT += dt; const L = 1500, v = 11.5, d = (pT * v) % L - L / 2, wob = Math.sin(pT * .05) * 20; pMesh.visible = true;
    for (let i = 0; i < NP; i++) { const a = d - i * 3.3, off = (i % 2 ? 1 : 1) * i * 2.5, tt = pT - i * .42, x = centerX + a * .94 + off * .34, z = centerZ + 420 + a * -.34 + off * .94 + wob, y = 32 + 7 * Math.sin(a * .008) + .5 * Math.sin(tt * .8), g = smooth(-.1, .5, Math.sin(tt * .55)), ph = tt * TAU * 1.05, S = Math.sin(ph), C = Math.cos(ph);
      pMesh.iW.setXYZW(i, .10 + g * (.50 * S), -.16 + g * .34 * Math.sin(ph - 1), .10 + g * .3 * Math.max(C, 0), -g * .2 * C); vD.set(.94, .056 * Math.cos(a * .008), -.34); tgt.set(x, y - g * S * .08, z); des.copy(vD); place(pMesh, i, tgt, des, .05 * Math.sin(tt * .4), 1.1); }
    pMesh.instanceMatrix.needsUpdate = pMesh.iW.needsUpdate = true; }

  // ── 帆船 ──
  const NB = 3, bMesh = flock(boatGeometry(), NB, 1, 1, 0), boats = [{ a: 1.25, r: 330, w: 2.6 }, { a: 2.15, r: 520, w: 2.1 }, { a: .35, r: 640, w: 3.1 }]; const qY = new THREE.Quaternion();
  function stepBoats(dt, t) { for (let i = 0; i < NB; i++) { const b = boats[i]; b.a += dt * b.w / b.r * (i === 1 ? -1 : 1); const N = boatLanes && boatLanes[i], rx = N ? N.rx : b.r * 1.15, rz = N ? N.rz : b.r, dr = i === 1 ? -1 : 1, x = (N ? N.x : centerX) + Math.cos(b.a) * rx, z = (N ? N.z : centerZ) + Math.sin(b.a) * rz, hx = N ? -Math.sin(b.a) * rx * dr : -Math.sin(b.a) * 1.15 * dr, hz = N ? Math.cos(b.a) * rz * dr : Math.cos(b.a) * dr, yaw = Math.atan2(hx, hz), e = 4;
      const hl = Math.hypot(hx, hz), ux = hx / hl, uz = hz / hl, hF = seaAt(x + ux * e, z + uz * e), hB = seaAt(x - ux * e, z - uz * e), hL = seaAt(x + uz * 2, z - ux * 2), hR = seaAt(x - uz * 2, z + ux * 2);
      b.pit = damp(b.pit || 0, Math.atan2(hB - hF, 2 * e) * .8 + .018 * Math.sin(t * .9 + i * 2), 2, dt); b.rol = damp(b.rol || 0, Math.atan2(hL - hR, 4) * .5 - .16 - .035 * Math.sin(t * .63 + i), 1.5, dt); b.y = damp(b.y || 0, (hF + hB + hL + hR) / 4 + .06 * Math.sin(t * .8 + i), 2.5, dt);
      qY.setFromAxisAngle(UP, yaw); eA.set(b.pit, 0, b.rol); qB.setFromEuler(eA); qY.multiply(qB); M.compose(tgt.set(x, b.y, z), qY, sA.setScalar(boatOk && !boatOk(x, z, ux, uz) ? 0 : 1.05)); bMesh.setMatrixAt(i, M); } bMesh.instanceMatrix.needsUpdate = true; }

  // ── 蝴蝶 ──
  const NBf = Q >= 1 ? 8 : 4, fly = [], bfMesh = flock(butterflyGeometry(), NBf, .0012, .034, 0); for (let i = 0; i < NBf; i++) { fly.push({ p: V3(0, -99, 0), v: V3(0, 0, 1), h: V3(), n: rnd(0, 99), ph: 0, on: false, gy: 0, gt: 0, d: V3(0, 0, 1) }); bfMesh.iG.setW(i, i % 3 + .01); }
  const smp = track ? track.sample(0) : null;
  function stepButterflies(dt, r) { const dn = 1 - U.uNight.value; let vis = 0;
    for (let i = 0; i < NBf; i++) { const f = fly[i], n = (f.n += dt); vA.copy(f.h).sub(r.pos); const al = vA.x * fwd.x + vA.z * fwd.z;
      if (track && smp && (!f.on || al < -9 || vA.lengthSq() > 8100)) { const s = track.wrap(r.s !== undefined ? r.s + rnd(14, 60) : rnd(0, track.length)); f.on = false; if (!track.isGap(s)) { track.sample(s, smp); const o = (R() < .5 ? -1 : 1) * rnd(2.7, 5.5); f.h.copy(smp.pos).addScaledVector(smp.right, o); const h = landAt(f.h.x, f.h.z); f.gy = h > -40 ? h : smp.pos.y; if (f.gy > .5) { f.h.y = f.gy; f.p.copy(f.h); f.p.y += .8; f.on = true; } } }
      if (!f.on) { M.makeScale(0, 0, 0); M.setPosition(0, -99, 0); bfMesh.setMatrixAt(i, M); continue; } vis = 1;
      const bob = Math.sin(n * 2.9 + Math.sin(n * 1.7) * 2); des.set(f.h.x + 1.7 * Math.sin(n * .53) + .8 * Math.sin(n * 1.31 + 1), f.h.y + .75 + .35 * Math.sin(n * .7) + .16 * bob, f.h.z + 1.7 * Math.cos(n * .47 + 2) + .8 * Math.sin(n * 1.13)).sub(f.p).multiplyScalar(2.2); if (des.length() > 2.2) des.setLength(2.2);
      des.x += .7 * Math.sin(n * 7.1); des.z += .7 * Math.sin(n * 6.3 + 1); f.v.lerp(des, 1 - Math.exp(-5 * dt)); f.p.addScaledVector(f.v, dt); f.p.y = Math.max(f.p.y, f.gy + .12);
      const gl = smooth(.55, .9, Math.sin(n * 1.3)); f.ph += dt * TAU * lerp(9.5, 2.5, gl); bfMesh.iW.setXYZW(i, .45 + 1.0 * Math.sin(f.ph) * lerp(1, .25, gl), 0, 0, 0); vB.copy(f.v); vB.y = vB.y * .3 + .25; f.d.lerp(vB, 1 - Math.exp(-6 * dt)); if (Math.hypot(f.d.x, f.d.z) < .05) f.d.x += .1; place(bfMesh, i, f.p, des.copy(f.d), .2 * Math.sin(n * 5), 1.25 * smooth(.9, .5, U.uNight.value) + 1e-4); }
    bfMesh.visible = vis > 0 && dn > .1; bfMesh.instanceMatrix.needsUpdate = bfMesh.iW.needsUpdate = true; }

  // ── 粒子积分 ──
  function stepDrops(dt) { const { P, V, C, X } = drops, wx = U.uWind.value.x * .5, wz = U.uWind.value.y * .5; let bud = 5;
    for (let i = drops.n - 1; i >= 0; i--) { const o = i * 4, rx = V[o] - wx, ry = V[o + 1], rz = V[o + 2] - wz, k = Math.min(X[o + 2] * Math.sqrt(rx * rx + ry * ry + rz * rz) * dt, .5);
      V[o] -= rx * k; V[o + 1] -= ry * k + G * dt; V[o + 2] -= rz * k; P[o] += V[o] * dt; P[o + 1] += V[o + 1] * dt; P[o + 2] += V[o + 2] * dt; X[o + 1] += dt; C[o + 2] *= Math.exp(-dt * 9);
      if (P[o + 1] < X[o] && V[o + 1] < 0 || X[o + 1] > 4) { if (!X[o + 3] && X[o] < 1.2 && bud > 0 && P[o + 3] > .0022 && ocean && ocean.disturb && R() < .5) { bud--; ocean.disturb(P[o], P[o + 2], P[o + 3] * 9, .06 + P[o + 3] * 14); } drops.kill(o); } }
    drops.flush(); }
  function stepPuffs(dt) { const { P, V, C, X } = puffs, wx = U.uWind.value.x, wz = U.uWind.value.y;
    for (let i = puffs.n - 1; i >= 0; i--) { const o = i * 4; X[o + 3] += dt; const a = X[o + 3] / X[o]; if (a >= 1) { puffs.kill(o); continue; } const dst = C[o + 1] > .5, k = 1 - Math.exp(-dt * (dst ? 2.6 : 2.2));
      V[o] += (wx * .5 - V[o]) * k; V[o + 1] += ((dst ? .10 : -.35) - V[o + 1]) * k; V[o + 2] += (wz * .5 - V[o + 2]) * k; P[o] += V[o] * dt; P[o + 1] += V[o + 1] * dt; P[o + 2] += V[o + 2] * dt; if (P[o + 1] < C[o + 3] + .02) P[o + 1] = C[o + 3] + .02;
      P[o + 3] = X[o + 2] * (1 + 3.4 * (1 - Math.pow(1 - a, 2)) * (dst ? 1.25 : 1)); C[o] = X[o + 1] * smooth(0, .10, a) * Math.pow(1 - a, 1.4); C[o + 2] = a; }
    puffs.flush(); }

  // 切水结束：把最后几列的高度与强度收成尖尾，避免水幕被一刀切断
  function taper(h) { h.done = true; const D = sheet.data, m = Math.min(7, h.k); for (let s = 0; s < 2; s++) { const rg = ring[h.i * 2 + s]; for (let j = 0; j < m; j++) { const o = (rg.b + (rg.h - 1 - j + rg.n * 2) % rg.n) * CS; if (D[o + 11] === h.id) { const f = (j + .15) / m; D[o + 5] *= f; D[o + 7] *= Math.min(1, f * 1.5); } } } sheet.ib.needsUpdate = true; }

  const lastCam = V3(), dflt = { pos: V3(), vel: V3(), airborne: false, s: 0 }; let first = true;
  function update(dt, camera, rider) {
    dt = Math.min(dt, .05); T.value += dt; const r = rider || dflt;
    if (camera && dt > 1e-5) { vA.setFromMatrixPosition(camera.matrixWorld); vB.copy(vA).sub(lastCam).divideScalar(dt); if (first || vB.lengthSq() > 3600) vB.set(0, 0, 0); camVel.lerp(vB, first ? 1 : 1 - Math.exp(-20 * dt)); lastCam.copy(vA); first = false; }
    if (typeof innerHeight !== 'undefined') res.value.set(innerWidth, innerHeight * Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2));
    for (let i = 0; i < 2; i++) if (!hists[i].done && hists[i].k > 0 && T.value - hists[i].t > .06) taper(hists[i]);
    stepDrops(dt); stepPuffs(dt); sheet.mesh.visible = T.value < sheetTill; stepFeathers(dt); if (!fExt && fishObj.visible) fishStep(dt);
    stepJumpers(dt, r.pos); stepGulls(dt, r); stepPelicans(dt); stepBoats(dt, T.value); stepButterflies(dt, r);
  }
  return { group, spray, splash, dust, drip, feather, update, fish,
    // 调试 / 导演用
    gulls: { list: gulls, mesh: gMesh, setMode(m) { gullAuto = m == null; if (m != null) gullMode = m; } }, boats, _dbg: { feathers, fMesh, jumpers, fly, bfMesh, pMesh, bMesh, drops, puffs, jump() { jT = 0; } } };
}
