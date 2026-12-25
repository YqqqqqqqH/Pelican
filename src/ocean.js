// 海。三级 FFT 级联（GPU，Stockham），同一份初始谱在 CPU 上算低频两级供 heightAt 使用；
// 斜率贴图同时存一阶/二阶矩，mip 后得到像素内的斜率方差 → 远处自动变成正确的粗糙度，不闪不摩尔。
// 网格：按世界坐标对齐的嵌套 clipmap，单次绘制。
import * as THREE from 'three';
import { U, GLSL_ATMOS, GLSL_NOISE, clamp, smooth, rng } from './common.js';
import { SKY, SKY_MAP_GLSL, Pass } from './sky.js';

const KB = .95, GR = 9.81, L = [256, 37, 5.3], KC = [1.5, 14, 150], CHOP = [1.15, 1.05, .9];
const REFL_LAYER = 7;

// ---------- 波谱 ----------
function buildSpectrum(N, c, scale, R) {
  const h0 = new Float32Array(N * N * 4), dk = 2 * Math.PI / L[c], kMin = c ? KC[c - 1] : 0, kMax = KC[c];
  const U10 = 5.8, wd = Math.atan2(1.0, 2.2), F = 14000, wp = 22 * Math.pow(GR * GR / (U10 * F), 1 / 3), al = .076 * Math.pow(U10 * U10 / (F * GR), .22);
  const S = (kx, kz) => { const k = Math.hypot(kx, kz); if (k < 1e-6 || k < kMin || k >= kMax) return 0;
    const w = Math.sqrt(GR * k * (1 + k * k / (370 * 370))), dw = GR / (2 * w), th = Math.atan2(kz, kx);
    const sg = w <= wp ? .07 : .09, r = Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp));
    let s = al * GR * GR / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, r);
    // Hasselmann 式方向扩散，高频趋于各向同性
    const p = w <= wp ? 6.97 * (w / wp) ** 4.06 : 9.77 * (w / wp) ** -2.2, sp = Math.max(p, .9), d = Math.abs(Math.cos((th - wd) / 2)) ** (2 * sp);
    const q = Math.sqrt(sp / Math.PI) * .5 * (1 + .125 / sp) ; let e = s * d * q * dw / k;
    // 从外海(+z)来的长涌
    const ks = 2 * Math.PI / 34, dsw = Math.atan2(-1, -.18), dd = Math.atan2(Math.sin(th - dsw), Math.cos(th - dsw));
    e += .00042 * Math.exp(-((k - ks) ** 2) / (2 * .035 ** 2)) / (k * .035 * 2.507) * Math.exp(-dd * dd / .09) / .53;
    return e * (scale + (KB - scale) * smooth(.8, 6, k)); };
  let v = 0, mss = 0; const g = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R());
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, s = S(kx, kz) * dk * dk; const a = Math.sqrt(s / 2) * Math.SQRT1_2, o = (j * N + i) * 4;
    const g1 = g(), g2 = g(); h0[o] = a * g1; h0[o + 1] = a * g2; v += s; mss += s * (kx * kx + kz * kz); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 4, m = (((N - j) % N) * N + (N - i) % N) * 4; h0[o + 2] = h0[m]; h0[o + 3] = -h0[m + 1]; }
  return { h0, v, mss };
}

// CPU 复数二维逆 FFT（radix-2，原地）
class CpuWave {
  constructor(h0, N, n, len, chop) { this.n = n; this.L = len; const m = n * n; this.a = new Float32Array(m * 4); this.kx = new Float32Array(m); this.kz = new Float32Array(m); this.w = new Float32Array(m); this.chop = chop;
    const dk = 2 * Math.PI / len; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = i < n / 2 ? i : i - n, q = j < n / 2 ? j : j - n, s = (((q + N) % N) * N + (p + N) % N) * 4, o = j * n + i;
      const nyq = p === -n / 2 || q === -n / 2; for (let c = 0; c < 4; c++) this.a[o * 4 + c] = nyq ? 0 : h0[s + c]; const k = Math.hypot(p, q) * dk; this.kx[o] = k ? p * dk / k : 0; this.kz[o] = k ? q * dk / k : 0; this.w[o] = Math.sqrt(GR * k * (1 + k * k / 136900)); }
    this.S = [0, 1, 2].map(() => [0, 1, 2, 3].map(() => new Float32Array(m))); // 三份快照：当前区间两端 + 预算中的下一份
    this.cos = new Float32Array(n / 2); this.sin = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos(2 * Math.PI * i / n); this.sin[i] = Math.sin(2 * Math.PI * i / n); }
    const lg = Math.log2(n); this.rev = new Uint16Array(n); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < lg; b++) if (i >> b & 1) r |= 1 << (lg - 1 - b); this.rev[i] = r; }
    this.tr = new Float32Array(n); this.ti = new Float32Array(n); }
  line(re, im, off, st) { const n = this.n, tr = this.tr, ti = this.ti, rev = this.rev, C = this.cos, Sn = this.sin; for (let i = 0; i < n; i++) { const s = off + rev[i] * st; tr[i] = re[s]; ti[i] = im[s]; }
    for (let s = 2; s <= n; s <<= 1) { const hs = s >> 1, step = n / s; for (let i = 0; i < n; i += s) for (let j = 0, k = 0; j < hs; j++, k += step) { const a = i + j, b = a + hs, c = C[k], d = Sn[k], xr = tr[b] * c - ti[b] * d, xi = tr[b] * d + ti[b] * c; tr[b] = tr[a] - xr; ti[b] = ti[a] - xi; tr[a] += xr; ti[a] += xi; } }
    for (let i = 0; i < n; i++) { const s = off + i * st; re[s] = tr[i]; im[s] = ti[i]; } }
  fft(re, im) { const n = this.n; for (let i = 0; i < n; i++) this.line(re, im, i, n); for (let j = 0; j < n; j++) this.line(re, im, j * n, 1); }
  spectrum(t, q3) { const { a, w, kx, kz } = this, [ar, ai, br, bi] = this.S[q3], m = w.length; for (let o = 0; o < m; o++) { const q = o * 4; if (a[q] === 0 && a[q + 2] === 0) { ar[o] = ai[o] = br[o] = bi[o] = 0; continue; } const c = Math.cos(w[o] * t), s = Math.sin(w[o] * t);
      const re = a[q] * c + a[q + 1] * s + a[q + 2] * c - a[q + 3] * s, im = a[q + 1] * c - a[q] * s + a[q + 3] * c + a[q + 2] * s;
      const X = kx[o], Z = kz[o]; // D = i k̂ h；打包 h + i Dx
      ar[o] = re - X * re; ai[o] = im - X * im; br[o] = -Z * im; bi[o] = Z * re; }
  }
  half(q3, h) { const s = this.S[q3]; this.fft(s[h * 2], s[h * 2 + 1]); }
  sample(x, z, q0, q1, f, out) { const n = this.n, u = x / this.L * n, v = z / this.L * n, i0 = Math.floor(u), j0 = Math.floor(v), fx = u - i0, fz = v - j0, M = n - 1, i = i0 & M, j = (j0 & M) * n, i1 = (i0 + 1) & M, j1 = ((j0 + 1) & M) * n;
    const w00 = (1 - fx) * (1 - fz), w10 = fx * (1 - fz), w01 = (1 - fx) * fz, w11 = fx * fz, a = j + i, b = j + i1, c = j1 + i, d = j1 + i1; out.h = out.x = out.z = 0;
    for (let e = 0; e < 2; e++) { const s = this.S[e ? q1 : q0], g = e ? f : 1 - f, A = s[0], B = s[1], D = s[2], gc = g * this.chop; out.h += g * (A[a] * w00 + A[b] * w10 + A[c] * w01 + A[d] * w11); out.x += gc * (B[a] * w00 + B[b] * w10 + B[c] * w01 + B[d] * w11); out.z += gc * (D[a] * w00 + D[b] * w10 + D[c] * w01 + D[d] * w11); } }
}

const SPEC = N => /* glsl */`
precision highp float; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3; layout(location=4) out vec4 o4; layout(location=5) out vec4 o5;
uniform sampler2D tH0, tH1, tH2; uniform float uT;
vec2 I(vec2 a){ return vec2(-a.y, a.x); }
void one(sampler2D t, float len, out vec4 A, out vec4 B){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 h0 = texelFetch(t, p, 0); vec2 n = vec2(p); n -= step(vec2(${N / 2}.), n) * ${N}.;
  vec2 k = n * 6.28318531 / len; float K = max(length(k), 1e-5), w = sqrt(9.81 * K * (1. + K * K / 136900.)), ph = mod(w * uT, 6.28318531), c = cos(ph), s = sin(ph);
  vec2 h = vec2(h0.x * c + h0.y * s, h0.y * c - h0.x * s) + vec2(h0.z * c - h0.w * s, h0.w * c + h0.z * s);
  vec2 q = k / K, ih = I(h); vec2 Dx = ih * q.x, Dz = ih * q.y, Hx = ih * k.x, Hz = ih * k.y, Dxx = -h * k.x * q.x, Dzz = -h * k.y * q.y, Dxz = -h * k.x * q.y;
  A = vec4(h + I(Dx), Dz + I(Dxz)); B = vec4(Hx + I(Hz), Dxx + I(Dzz)); }
void main(){ one(tH0, ${L[0].toFixed(3)}, o0, o1); one(tH1, ${L[1].toFixed(3)}, o2, o3); one(tH2, ${L[2].toFixed(3)}, o4, o5); }`;
const FFT = N => /* glsl */`
precision highp float; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3; layout(location=4) out vec4 o4; layout(location=5) out vec4 o5;
uniform sampler2D t0, t1, t2, t3, t4, t5; uniform int uNs, uV;
vec4 cm(vec2 w, vec4 a){ return vec4(w.x*a.x - w.y*a.y, w.x*a.y + w.y*a.x, w.x*a.z - w.y*a.w, w.x*a.w + w.y*a.z); }
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); int i = uV == 1 ? p.y : p.x, h = uNs / 2, e = (i / uNs) * h + i % h; ivec2 a = uV == 1 ? ivec2(p.x, e) : ivec2(e, p.y), b = a + (uV == 1 ? ivec2(0, ${N / 2}) : ivec2(${N / 2}, 0));
  float an = 6.28318531 * float(i % uNs) / float(uNs); vec2 w = vec2(cos(an), sin(an));
  #define X(o,t) o = texelFetch(t, a, 0) + cm(w, texelFetch(t, b, 0));
  X(o0,t0) X(o1,t1) X(o2,t2) X(o3,t3) X(o4,t4) X(o5,t5) }`;
const FINAL = /* glsl */`
precision highp float; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; layout(location=3) out vec4 o3; layout(location=4) out vec4 o4; layout(location=5) out vec4 o5;
uniform sampler2D t0, t1, t2, t3, t4, t5, p0, p1; uniform float uDt; uniform vec2 uTh; varying vec2 vUv;
void one(sampler2D a, sampler2D b, float ch, out vec4 D, out vec4 S){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 A = texelFetch(a, p, 0), B = texelFetch(b, p, 0);
  D = vec4(A.y * ch, A.x, A.z * ch, (1. + ch * B.z) * (1. + ch * B.w) - ch * ch * A.w * A.w);
  vec2 s = B.xy / max(vec2(.35), 1. + ch * B.zw); S = vec4(s, s * s); }
float foam(sampler2D t, float J, float th){ ivec2 p = ivec2(gl_FragCoord.xy); float o = texelFetch(t, p, 0).w; return clamp(max(o * exp(-uDt * .55) - uDt * .05, smoothstep(th, th - .22, J)), 0., 1.); }
void main(){ one(t0, t1, ${CHOP[0].toFixed(3)}, o0, o1); one(t2, t3, ${CHOP[1].toFixed(3)}, o2, o3); one(t4, t5, ${CHOP[2].toFixed(3)}, o4, o5);
  o0.w = foam(p0, o0.w, uTh.x); o2.w = foam(p1, o2.w, uTh.y); o4.w = 0.; }`;

// 泡沫图案：R=大块蕾丝溶解阈值 G=细气泡 B=低频
const FOAMTEX = /* glsl */`varying vec2 vUv;
vec2 h2(vec2 p){ uvec2 q = uvec2(ivec2(p) + 4096) * uvec2(1597334673u, 3812015801u); q = (q.x ^ q.y) * uvec2(1597334673u, 3812015801u); return vec2(q) * (1./4294967295.); }
vec2 vor(vec2 p, float f){ p *= f; vec2 i = floor(p), u = fract(p); float a = 9., b = 9.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) { vec2 o = vec2(x,y), r = o + h2(mod(i+o, f) + f*7.) - u; float d = dot(r,r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(vec2(a, b)); }
float gn(vec2 p, float f){ p *= f; vec2 i = floor(p), u = fract(p), w = u*u*(3.-2.*u);
  #define C(o) (dot(h2(mod(i + o, f) + f * 3.) * 2. - 1., u - o))
  return mix(mix(C(vec2(0,0)), C(vec2(1,0)), w.x), mix(C(vec2(0,1)), C(vec2(1,1)), w.x), w.y); }
float fb(vec2 p, float f){ float s=0., a=1.; for(int i=0;i<5;i++){ s+=a*gn(p,f); f*=2.; a*=.5; } return s; }
void main(){ vec2 p = vUv, w = vec2(fb(p, 6.), fb(p + .37, 6.)) * .035; float lace = 0., a = .55, f = 9.;
  for (int i=0;i<4;i++){ vec2 v = vor(p + w * (1. - .2 * float(i)) + float(i) * .21, f); lace += a * (1. - smoothstep(0., .42, v.y - v.x)); f = floor(f * 2.1); a *= .62; }
  float low = fb(p + .11, 4.) * .5 + .5, mid = fb(p + .7, 14.) * .5 + .5;
  vec2 b = vor(p + w * .3, 64.), b2 = vor(p, 120.); float bub = max(1. - smoothstep(0., .22, b.y - b.x), .8 * (1. - smoothstep(0., .25, b2.y - b2.x)));
  gl_FragColor = vec4(clamp(lace * .62 + (low - .5) * .75 + (mid - .5) * .5 + .12, 0., 1.), bub, low, mid); }`;

const CAUST = /* glsl */`varying vec2 vUv; uniform float uT; void main(){ vec2 p = mod(vUv * 6.28318531, 6.28318531) - 250.; vec2 i = p; float c = 1.; const float it = .0052;
  for (int n=0;n<5;n++){ float t = uT * .55 * (1. - 3.5 / float(n + 1)); i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + t) / it), p.y / (cos(i.y + t) / it))); }
  c /= 5.; c = 1.17 - pow(c, 1.4); c = pow(abs(c), 8.); gl_FragColor = vec4(c, c, c, 1.); }`;

const RIPPLE = /* glsl */`varying vec2 vUv; uniform sampler2D tR; uniform vec2 uShift; uniform float uN, uDt, uCell; uniform vec4 uS[16]; uniform int uC;
vec4 g(vec2 uv){ vec2 e = step(vec2(0.), uv) * step(uv, vec2(1.)); return textureLod(tR, uv, 0.) * e.x * e.y; }
void main(){ vec2 uv = vUv + uShift, px = vec2(1. / uN, 0.); vec4 c = g(uv); float l = g(uv - px.xy).r, r = g(uv + px.xy).r, d = g(uv - px.yx).r, u = g(uv + px.yx).r;
  float l2 = g(uv - px.xx).r + g(uv + px.xx).r + g(uv + vec2(px.x, -px.x)).r + g(uv + vec2(-px.x, px.x)).r;
  float lap = (l + r + d + u) * .6666667 + l2 * .1666667 - c.r * 3.3333333; float cs = 2.3 * uDt / uCell;
  float v = c.g + cs * cs * lap, h = c.r; v *= .994; h += v; h *= .9985; float f = mix(c.b, (g(uv - px.xy).b + g(uv + px.xy).b + g(uv - px.yx).b + g(uv + px.yx).b) * .25, .10) * exp(-uDt * .5) - uDt * .012; f += clamp(abs(lap) * 1.8 - .10, 0., .04);
  vec2 q = (vUv - .5) * uN * uCell; for (int i = 0; i < uC; i++) { vec2 e = q - uS[i].xy; float k = dot(e, e) / (uS[i].w * uS[i].w); if (k < 9.) { float w = exp(-k * 1.4); v -= uS[i].z * (w - .32 * exp(-k * .5)) * .085; f += abs(uS[i].z) * w * .34; } }
  vec2 b = smoothstep(vec2(.5), vec2(.44), abs(vUv - .5)); float ed = b.x * b.y; gl_FragColor = vec4(clamp(h, -.4, .4) * ed, v * ed, clamp(f, 0., 1.) * ed, 1.); }`;

const SURF_COMMON = /* glsl */`
uniform sampler2D tD0, tD1, tD2, tHM, tRip; uniform vec4 uHR; uniform vec3 uRip; uniform float uHas;
const float L0 = ${L[0].toFixed(3)}, L1 = ${L[1].toFixed(3)}, L2 = ${L[2].toFixed(3)};
vec4 hmap(vec2 p){ vec2 uv = (p - uHR.xy) * uHR.zw, e = smoothstep(vec2(.5), vec2(.46), abs(uv - .5)); float k = e.x * e.y * uHas; vec4 d = vec4(-45., 300., 1., 0.); return k <= 0. ? d : mix(d, textureLod(tHM, uv, 0.), k); }
vec3 amps(float m){ return vec3(m, mix(1., m, .75), mix(1., m, .45)); }
`;
const OVERT = /* glsl */`
${SURF_COMMON}
uniform vec3 uCam; varying vec3 vW; varying vec2 vP; varying float vH;
void main(){ float lv = position.y, s = S0 * exp2(lv); vec2 g = position.xz, base = floor(uCam.xz / (2. * s) + .5) * 2. * s, p = base + g * s;
  vec2 q = abs(p - uCam.xz) / (s * HN); float al = smoothstep(.72, .93, max(q.x, q.y)); if (lv > LAST - .5) al = 0.;
  p -= (g - 2. * floor(g * .5)) * s * al; float se = s * (1. + al);
  vec2 far = step(vec2(HN - .5), abs(g)); bool skirt = lv > LAST - .5 && max(far.x, far.y) > .5;
  if (skirt) p = uCam.xz + normalize(g) * 90000.;
  vP = p; vec3 D = vec3(0.); vec4 hm = hmap(p); vec3 a = amps(hm.b);
  if (!skirt) { D += textureLod(tD0, p / L0 + .5 / NN, log2(max(1., se / (L0 / NN)))).xyz * a.x; if (se < 9.) D += textureLod(tD1, p / L1 + .5 / NN, log2(max(1., se / (L1 / NN)))).xyz * a.y; 
    if (se < .7) D += textureLod(tD2, p / L2 + .5 / NN, log2(max(1., se / (L2 / NN)))).xyz * a.z;
    vec2 r = (p - uRip.xy) * uRip.z + .5; if (uRip.z > 0. && se < 1.1 && max(abs(r.x - .5), abs(r.y - .5)) < .5) D.y += textureLod(tRip, r, 0.).r; }
  vH = D.y; vW = vec3(p.x, 0., p.y) + D; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
  #ifdef REVZ
    gl_Position.z = max(gl_Position.z, gl_Position.w * 1e-7);
  #else
    gl_Position.z = min(gl_Position.z, gl_Position.w * .9999999);
  #endif
}`;
const OFRAG = /* glsl */`
${GLSL_NOISE}${GLSL_ATMOS}${SKY_MAP_GLSL}${SURF_COMMON}
uniform sampler2D tS0, tS1, tS2, tFoam, tCau, uPano, uSkyMap, tRef; uniform vec3 uSunColor, uAmb, uRider; uniform vec2 uWind; uniform float uTime, uRefOn; uniform mat4 uRefM; uniform vec3 uRock; uniform vec4 uOb[4]; uniform float uObT[4]; uniform int uObN; uniform float uUnder, uOvc;
varying vec3 vW; varying vec2 vP; varying float vH;
#define PI 3.14159265
float hOnly(vec2 p){ vec2 uv = (p - uHR.xy) * uHR.zw; return (uv.x < .02 || uv.y < .02 || uv.x > .98 || uv.y > .98) ? -45. : textureLod(tHM, uv, 0.).r; }
void main(){
  vec3 Vv = cameraPosition - vW; float dist = length(Vv); vec3 V = Vv / dist, Ld = uSunDir; vec4 hm = hmap(vP); vec3 a = amps(hm.b);
  // 阵风斑
  float gust = vnoise(vP / 85. - uWind * uTime * .012) * .6 + vnoise(vP / 23. - uWind * uTime * .03 + 7.) * .4; float gk = mix(.62, 1.32, smoothstep(.22, .78, gust)); a.z *= gk; a.y *= mix(.85, 1.1, gust);
  vec4 s0 = texture(tS0, vP / L0 + .5 / NN), s1 = texture(tS1, vP / L1 + .5 / NN), s2 = texture(tS2, vP / L2 + .5 / NN); mat2 rt = mat2(.8, .6, -.6, .8);
  vec4 s3 = texture(tS2, rt * vP / (L2 * .231) + uTime * vec2(.021, .013)); vec2 s3s = (transpose(rt) * s3.xy) * .5; vec2 v3 = max(vec2(0.), s3.zw - s3.xy * s3.xy) * .25;
  vec2 sl = s0.xy * a.x + s1.xy * a.y + s2.xy * a.z + s3s * a.z;
  vec2 var = max(vec2(0.), s0.zw - s0.xy * s0.xy) * a.x * a.x + max(vec2(0.), s1.zw - s1.xy * s1.xy) * a.y * a.y + max(vec2(0.), s2.zw - s2.xy * s2.xy) * a.z * a.z + v3 * a.z * a.z;
  float rf = 0.; vec2 rp = (vP - uRip.xy) * uRip.z + .5; if (uRip.z > 0. && max(abs(rp.x - .5), abs(rp.y - .5)) < .495) { float e = 1. / RN; vec4 rc = textureLod(tRip, rp, 0.); rf = rc.b;
    vec2 rg = vec2(textureLod(tRip, rp + vec2(e, 0.), 0.).r - textureLod(tRip, rp - vec2(e, 0.), 0.).r, textureLod(tRip, rp + vec2(0., e), 0.).r - textureLod(tRip, rp - vec2(0., e), 0.).r) * RN * uRip.z * .5; sl += clamp(rg, -1.2, 1.2) * smoothstep(120., 30., dist); }
  var += .0026 * gk;
  float sg2 = (var.x + var.y) * .5, sg = sqrt(sg2);
  vec3 N = normalize(vec3(-sl.x, 1., -sl.y));
  // 掠射时可见的波面整体朝向观察者
  vec2 vh = V.xz / max(length(V.xz), 1e-4); float tl = min(sg2 / max(V.y, .02), sg * .85); vec3 Nr = normalize(N + vec3(vh.x, 0., vh.y) * tl);
  if (uUnder > .5) { // 镜头在水下：仰望水面，斯涅尔窗内是折射的天，窗外是全反射的水色（默认关闭）
    vec3 n = normalize(vec3(sl.x * 1.15, -1., sl.y * 1.15)); float ci = max(dot(V, n), .02); vec3 t = refract(-V, n, 1.333); float ins = dot(t, t) > .01 ? 1. : 0., Fi = ins > .5 ? .02 + .98 * pow(1. - clamp(-dot(t, n), 0., 1.), 5.) : 1.; vec3 E = uSunColor * max(Ld.y, 0.) + uAmb * PI;
    vec3 wat = mix(vec3(.010, .105, .125), vec3(.030, .20, .195), smoothstep(-.35, .35, dot(sl, vec2(.8, .6)))) * E / PI, col = wat; if (ins > .5) { t.y = max(t.y, .02); t = normalize(t); vec3 sk = textureLod(uPano, skyUV(t), 1.5).rgb * vec3(.66, .92, .96); float m = max(dot(t, Ld), 0.); sk += uSunColor * (pow(m, 900.) * 14. + pow(m, 60.) * .55 + pow(m, 8.) * .10); col = mix(sk, wat, Fi); }
    gl_FragColor = vec4(col, 1.); return; }
  float NVr = dot(Nr, V); if (NVr < .04) { Nr = normalize(Nr + V * (.04 - NVr)); NVr = .04; }
  float F = .02 + .98 * pow(1. - NVr, 5. * exp(-2.69 * sg)) / (1. + 22.7 * sg2 / max(sqrt(sg), 1e-3));
  vec3 R = reflect(-V, Nr); R.y = abs(R.y) + .006; R = normalize(R);
  vec3 refl = textureLod(uPano, skyUV(R), clamp(log2(sg * 260.), 0., 4.6)).rgb;
  // 岸壁：在高度图里追反射光线和日光
  float shade = 1.; vec3 Es = uSunColor * max(Ld.y, 0.), Ea = uAmb * PI;
  if (uHas > 0. && hm.g < 110.) { // 用低频法线追，避免逐像素乱跳
    vec3 Nl = normalize(vec3(-(s0.x * a.x + s1.x * a.y * .8), 1., -(s0.y * a.x + s1.y * a.y * .8)) + vec3(vh.x, 0., vh.y) * tl); vec3 Rl = reflect(-V, Nl); Rl.y = max(Rl.y, .015);
    vec2 rh = normalize(Rl.xz + 1e-5); float ry = Rl.y / max(length(Rl.xz), .05); float t = 1.2, occ = 0.; vec2 hp = vP;
    for (int i = 0; i < 14; i++) { float h = hOnly(vP + rh * t); float k = smoothstep(-.25, .25, (h - ry * t) / (.4 + t * (.05 + sg * .6))) * smoothstep(-.4, .4, h) * smoothstep(120., 45., t); if (k > occ) { occ = k; hp = vP + rh * t; } if (occ > .98) break; t *= 1.42; }
    if (occ > .01) { float e = 2.5, hx = hOnly(hp + vec2(e, 0.)) - hOnly(hp - vec2(e, 0.)), hz = hOnly(hp + vec2(0., e)) - hOnly(hp - vec2(0., e)); vec3 n = normalize(vec3(-hx, 2. * e, -hz));
      vec3 rk = mix(uRock, vec3(.13, .15, .07), smoothstep(.55, .85, n.y)); refl = mix(refl, rk * (uSunColor * max(dot(n, Ld), 0.) / PI + uAmb * (.35 + .4 * n.y)), occ); }
    vec2 lh = normalize(Ld.xz + 1e-5); float ly = Ld.y / max(length(Ld.xz), .05); t = 1.; float so = 0.; for (int i = 0; i < 14; i++) { float h = hOnly(vP + lh * t); so = max(so, smoothstep(-.2, .3, (h - ly * t) / (.5 + t * .03)) * smoothstep(-.4, .3, h)); t *= 1.42; } shade = 1. - so; }
  // 桥墩等直立物：反射线与盒求交（软边）+ 日影
  float obd = 1e3; for (int i = 0; i < uObN; i++) { vec2 c = vP - uOb[i].xy, hb = uOb[i].zw, q = abs(c) - hb; obd = min(obd, length(max(q, 0.)) + min(max(q.x, q.y), 0.)); if (dot(c, c) > 3600.) continue; float top = uObT[i];
    vec3 Nl = normalize(vec3(-(s0.x * a.x + s1.x * a.y), 1., -(s0.y * a.x + s1.y * a.y)) + vec3(vh.x, 0., vh.y) * tl); vec3 Rl = reflect(-V, Nl); Rl.y = max(Rl.y, .02);
    for (int k = 0; k < 2; k++) { vec3 D = k == 0 ? Rl : Ld; vec2 dd = D.xz + vec2(1e-4); float tc = max(-dot(c, dd) / dot(dd, dd), 0.); vec2 e = abs(c + dd * tc) - hb; float w = .12 + tc * (k == 0 ? .05 + sg * .5 : .02), o = smoothstep(w, -w * .6, max(e.x, e.y)) * smoothstep(-.3, .3, (top - D.y * tc) / (.2 + w)) * step(.001, tc);
      if (k == 0) { vec2 te = (-sign(dd) * hb - c) / dd; vec2 fn = te.x > te.y ? vec2(-sign(dd.x), 0.) : vec2(0., -sign(dd.y)); refl = mix(refl, vec3(.36, .33, .28) * (uSunColor * max(dot(fn, Ld.xz), 0.) / PI + uAmb * .9), o); } else shade *= 1. - o * .9; } }
  // 骑手的平面倒影
  if (uRefOn > 0.) { float dr = clamp(distance(uRider, vW), .3, 60.); vec4 q = uRefM * vec4(vW + reflect(-V, normalize(N + vec3(vh.x, 0., vh.y) * tl * .4)) * vec3(1., 1., 1.) * dr, 1.); if (q.w > 0.) { vec2 u = q.xy / q.w * .5 + .5; if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) { vec4 r = textureLod(tRef, u, clamp(log2(sg * 420. * dr / max(distance(cameraPosition, uRider), 1.)), 0., 5.)); refl = refl * (1. - r.a) + r.rgb; } } }
  // 太阳镜面：斜率空间的各向异性 GGX
  vec3 Hv = normalize(V + Ld); vec2 al2 = 2. * var + .0005; vec2 dl = -Hv.xz / max(Hv.y, .02) - sl; float qd = 1. + dl.x * dl.x / al2.x + dl.y * dl.y / al2.y;
  float Dg = 1. / (PI * sqrt(al2.x * al2.y) * qd * qd * pow(max(Hv.y, .05), 4.)); float am = sqrt((al2.x + al2.y) * .5), nv = max(V.y, .015), nl = max(Ld.y, .005);
  float lv = .5 * (sqrt(1. + am * am * (1. - nv*nv) / (nv*nv)) - 1.), ll = .5 * (sqrt(1. + am * am * (1. - nl*nl) / (nl*nl)) - 1.); float Fh = .02 + .98 * pow(1. - max(dot(V, Hv), 0.), 5.);
  float spec = Dg * Fh / (4. * max(nv, .06) * (1. + lv + ll));
  // 碎金：未分辨的小波面以离散闪点出现（均值为 1）
  { float fp = max(length(dFdx(vP)), length(dFdy(vP))); fp = max(fp, .004); float lf = log2(fp * 1.6), l0 = floor(lf), w = lf - l0; float gl = 0.;
    for (int i = 0; i < 2; i++) { float cs = exp2(l0 + float(i)) * 1.05; vec2 q = vP / cs, id = floor(q), f = fract(q) - .5; float r = h21(id + float(i) * 17. + mod(l0, 13.) * 31.), tt = uTime * (1.4 + r * 2.2) + r * 40., n = floor(tt), u = fract(tt); float z = h21(id * 1.31 + mod(n, 97.) * 5.7);
      float b = exp(-dot(f, f) * 9.) * sin(u * PI); gl += (i == 0 ? 1. - w : w) * step(.80, z) * b * 26.; }
    float un = smoothstep(.0005, .009, sg2 - .0026 * gk) ; spec *= mix(1., .45 + gl * .55, un * smoothstep(1200., 300., dist) * .85); }
  vec3 sun = uSunColor * min(spec, 60.) * shade;
  // 水体
  vec3 E = Es * shade * .94 + Ea; const vec3 KD = vec3(.38, .075, .045); vec3 deep = vec3(.0045, .030, .066) * 1.15; float dep = max(vW.y - hm.r, 0.);
  vec3 body = deep * E / PI;
  float cr = max(vH * 1.7 + .12 + dot(sl, vh) * .25, 0.); float fw = pow(max(dot(normalize(Ld.xz + 1e-5), -vh), 0.), 2.); body += vec3(.010, .115, .105) * (uSunColor * shade * (.10 + .9 * fw) * .30 * smoothstep(-.02, .25, Ld.y) + uAmb * .25) * cr * (1. - .5 * V.y);
  if (dep < 26.) { vec3 rr = refract(-V, N, .75); float ry = max(-rr.y, .35); vec2 bp = vP + rr.xz / ry * min(dep, 7.); float hb = hOnly(bp); float d2 = mix(dep, max(vW.y - hb, 0.), step(-30., hb) * .8), path = d2 / ry;
    vec4 nb = texture(tFoam, bp / 61.), nc = texture(tFoam, rt * bp / 13.); float n1 = clamp(.5 + (nb.b - .5) * 1.5, 0., 1.), n2 = clamp(.5 + (nc.b - .5) * 1.4, 0., 1.), n3 = texture(tFoam, bp / 2.3).a; vec3 bed = mix(vec3(.60, .52, .385), vec3(.70, .63, .50), n2) * (.86 + .22 * n3); // 沙
    vec3 rock = vec3(.20, .18, .13) * (.6 + .8 * n2) * (.75 + .5 * n3); float rk = smoothstep(.56, .74, n1 + n2 * .2 + hm.a * .5 - .02); bed = mix(bed, rock, rk);
    float pos = smoothstep(3., 7., d2) * smoothstep(.46, .66, nb.a * .6 + n1 * .4 + (n2 - .5) * .25); bed = mix(bed, vec3(.045, .065, .032) * (.7 + .6 * n3), pos * .6);
    float cl = log2(1. + d2 * .8) + max(0., log2(dist * .02)); vec2 cu = bp + Ld.xz / max(Ld.y, .3) * d2 * .5; float ca = min(textureLod(tCau, cu / 3.7, cl).r, textureLod(tCau, rt * cu / 5.3 + .4, cl).r); ca = mix(1., .55 + ca * 3.1, smoothstep(.08, .5, d2) * exp(-d2 * .13) * smoothstep(90., 30., dist));
    vec3 Lb = bed / PI * (Es * shade * exp(-KD * d2 * 1.15) * ca + Ea * exp(-KD * d2 * 1.3)); vec3 Tp = exp(-KD * path);
    vec3 mid = vec3(.010, .085, .092) * E / PI; vec3 wc = mix(mid, body, smoothstep(1., 14., d2)); body = mix(Lb * Tp + wc * (1. - exp(-path * vec3(.30, .22, .20))), body, smoothstep(14., 26., d2)); }
  if (uOvc > 0.) body = mix(body, dot(body, vec3(.21, .72, .07)) * vec3(.62, .95, 1.02), uOvc * .62);
  sun = uSunColor * min(spec, 60.) * shade;
  vec3 col = mix(body, refl, F) + sun;
  // 泡沫
  vec4 fA = texture(tFoam, vP / 7.3 + s0.xy * .02), fB = texture(tFoam, rt * vP / 2.1 + .3); float pat = fA.r * .66 + fB.r * .34;
  float open = smoothstep(.6, 1., hm.b); float cov = (texture(tD0, vP / L0 + .5 / NN).w * a.x + texture(tD1, vP / L1 + .5 / NN).w * a.y * .55) * open * smoothstep(.45, .7, gust); float df = smoothstep(500., 60., dist); cov *= .85;
  if (uHas > 0. && hm.g < 40.) { float sd = hm.g + (fbm(vP * .16) - .5) * 5. + (vnoise(vP * .9) - .5) * .9, cliff = hm.a; float wt = uTime * .13, ph = sd / 6.5 + wt + vnoise(vP * .045) * 1.7; float f = fract(ph), id = floor(ph);
    float line = smoothstep(.0, .06, f) * exp(-f * 3.4) * (.55 + .6 * h21(vec2(id, 3.))); float env = exp(-max(sd, 0.) / mix(8., 5., cliff)); float surge = .5 + .5 * sin(uTime * .85 + vnoise(vP * .06) * 9.);
    float sh = line * env * 1.35 + exp(-max(sd, 0.) / (1.1 + 1.5 * surge)) * (.6 + .35 * surge) + cliff * exp(-max(sd, 0.) / 3.6) * (.22 + .4 * surge * vnoise(vP * .21 + uTime * .1)); cov = max(cov, clamp(sh, 0., 1.)); }
  if (obd < 4.) { float su = .5 + .5 * sin(uTime * 1.3 + vP.x * .7 + vP.y * .5); cov = max(cov, exp(-max(obd, 0.) / (.16 + .22 * su)) * .9 + exp(-max(obd, 0.) / 1.1) * .34 * vnoise(vP * 1.3 + uTime * .2)); }
  cov = clamp(max(cov, rf), 0., 1.);
  float fo = smoothstep(1.02 - cov * 1.02, 1.30 - cov * .98, pat + .12) ; fo = mix(cov * cov * .55, fo, mix(.35, 1., df)); fo *= smoothstep(0., .06, cov);
  float thick = smoothstep(.35, 1., fo * cov); float bub = mix(.72 + .28 * fB.g, 1., thick); vec3 fc = vec3(.86, .88, .88) * bub * (uSunColor * shade * (max(dot(normalize(vec3(-sl.x, 1.6, -sl.y)), Ld), 0.) * .85 + .10) / PI + uAmb * .95);
  body = mix(body, vec3(.03, .20, .20) * E / PI, clamp(cov, 0., 1.) * .35); col = mix(col, fc, fo * mix(.62, .97, thick));
  // 空气透视；足够远时取天空图本身的地平线颜色，海天无缝
  vec3 a0 = applyAtmos(vec3(0.), vW, cameraPosition); float T = applyAtmos(vec3(1.), vW, cameraPosition).g - a0.g; vec3 hz = textureLod(uSkyMap, skyUV(normalize(vec3(-V.x, .004, -V.z))), 0.).rgb; if (uOvc > 0.) hz = mix(hz, uSkyHorizon, uOvc);
  col = col * T + mix(a0, hz * (1. - T), smoothstep(.75, .05, T));
  float al = uHas > 0. ? max(smoothstep(.0, .22, dep), fo * smoothstep(-.02, .05, dep)) : 1.;
  gl_FragColor = vec4(col, al);
}`;

export function createOcean({ renderer, scene, track, terrain = null, quality = 2, world = null }) {
  const N = quality > 0 ? 256 : 128, LG = Math.log2(N), pass = new Pass(renderer), group = new THREE.Group(); group.name = 'ocean';
  // ---------- 谱：归一到开阔处有义波高 0.36m ----------
  const Hs = .36; let v = 0; for (let c = 0; c < 3; c++) v += buildSpectrum(N, c, 1, rng(5 + c)).v; const sc = (Hs / 4) ** 2 / v; const specs = L.map((_, c) => buildSpectrum(N, c, sc, rng(5 + c)));
  const mss0 = sc;
  const h0T = specs.map(s => { const t = new THREE.DataTexture(s.h0, N, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; });
  const cpu = [new CpuWave(specs[0].h0, N, 128, L[0], CHOP[0]), new CpuWave(specs[1].h0, N, 64, L[1], CHOP[1])];
  const mrt = o => new THREE.WebGLRenderTarget(N, N, { count: 6, format: THREE.RGBAFormat, depthBuffer: false, ...o });
  const ping = [0, 1].map(() => mrt({ type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
  const fin = [0, 1].map(() => mrt({ type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, anisotropy: quality > 1 ? 8 : quality ? 4 : 2 }));
  const G3 = { glslVersion: THREE.GLSL3 }, vals = n => { const o = {}; for (const k of n) o[k] = { value: null }; return o; };
  const mSpec = pass.mat(SPEC(N), { tH0: { value: h0T[0] }, tH1: { value: h0T[1] }, tH2: { value: h0T[2] }, uT: { value: 0 } }, {}, G3);
  const mFFT = pass.mat(FFT(N), { ...vals(['t0', 't1', 't2', 't3', 't4', 't5']), uNs: { value: 2 }, uV: { value: 0 } }, {}, G3);
  const mFin = pass.mat(FINAL, { ...vals(['t0', 't1', 't2', 't3', 't4', 't5', 'p0', 'p1']), uDt: { value: 0 }, uTh: { value: new THREE.Vector2(.62, .60) } }, {}, G3);
  const bind = (m, rt) => { for (let i = 0; i < 6; i++) m.uniforms['t' + i].value = rt.textures[i]; };
  let fi = 0, time = 100;
  function runFFT(dt) { mSpec.uniforms.uT.value = time; let a = ping[0], b = ping[1]; pass.run(mSpec, a);
    for (let d = 0; d < 2; d++) for (let s = 1; s <= LG; s++) { bind(mFFT, a); mFFT.uniforms.uNs.value = 1 << s; mFFT.uniforms.uV.value = d; mFFT.uniformsNeedUpdate = true; pass.run(mFFT, b); const t = a; a = b; b = t; }
    bind(mFin, a); const p = fin[fi]; fi ^= 1; mFin.uniforms.p0.value = p.textures[0]; mFin.uniforms.p1.value = p.textures[2]; mFin.uniforms.uDt.value = dt; pass.run(mFin, fin[fi]);
    const u = mat.uniforms, t = fin[fi].textures; u.tD0.value = t[0]; u.tS0.value = t[1]; u.tD1.value = t[2]; u.tS1.value = t[3]; u.tD2.value = t[4]; u.tS2.value = t[5]; }

  // ---------- 静态/小贴图 ----------
  const FS = quality > 0 ? 1024 : 512, rtFoam = new THREE.WebGLRenderTarget(FS, FS, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  { const m = pass.mat(FOAMTEX, {}); pass.run(m, rtFoam); m.dispose(); }
  const rtCau = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const mCau = pass.mat(CAUST, { uT: { value: 0 } });

  // ---------- 涟漪 ----------
  const RN = quality > 0 ? 512 : 256, RS = 64, cell = RS / RN; const rip = [0, 1].map(() => new THREE.WebGLRenderTarget(RN, RN, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
  const splat = Array.from({ length: 16 }, () => new THREE.Vector4()); const queue = []; for (let i = 0; i < 64; i++) queue.push({ x: 0, z: 0, s: 0, r: 0 }); let qn = 0;
  const mRip = pass.mat(RIPPLE, { tR: { value: null }, uShift: { value: new THREE.Vector2() }, uN: { value: RN }, uDt: { value: 1 / 60 }, uCell: { value: cell }, uS: { value: splat }, uC: { value: 0 } });
  let ri = 0, rx = 0, rz = 0, ripLife = 0, ripAcc = 0;
  function disturb(x, z, strength = .5, radius = .25) { if (qn < 64) { const q = queue[qn++]; q.x = x; q.z = z; q.s = strength; q.r = Math.max(radius, cell * 1.3); } }
  function clearRip() { const p = renderer.getRenderTarget(), c = new THREE.Color(), a = renderer.getClearAlpha(); renderer.getClearColor(c); renderer.setClearColor(0, 0); for (const r of rip) { renderer.setRenderTarget(r); renderer.clear(true, false, false); } renderer.setRenderTarget(p); renderer.setClearColor(c, a); }
  function stepRip(dt, rider) {
    const u = mat.uniforms; if (qn) { if (ripLife <= 0) { clearRip(); rx = Math.round(rider.x / cell) * cell; rz = Math.round(rider.z / cell) * cell; } ripLife = 14; }
    if (ripLife <= 0) { u.uRip.value.z = 0; return; } ripLife -= dt; ripAcc = Math.min(ripAcc + dt, 3 / 60);
    while (ripAcc >= 1 / 60 - 1e-6) { ripAcc -= 1 / 60; const nx = Math.round(rider.x / cell) * cell, nz = Math.round(rider.z / cell) * cell; mRip.uniforms.uShift.value.set((nx - rx) / RS, (nz - rz) / RS); rx = nx; rz = nz;
      const k = Math.min(16, qn); for (let i = 0; i < k; i++) { const q = queue[--qn]; splat[i].set(q.x - rx, q.z - rz, q.s, q.r); } mRip.uniforms.uC.value = k; mRip.uniforms.tR.value = rip[ri].texture; ri ^= 1; pass.run(mRip, rip[ri]); }
    u.tRip.value = rip[ri].texture; u.uRip.value.set(rx, rz, 1 / RS); }

  // ---------- 地形深度图 ----------
  const { n: HM = 1024, size: HS = 1024, x0: hx0 = -480, z0: hz0 = -430 } = world || {}; let hmData = null; const hmTex = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); hmTex.minFilter = hmTex.magFilter = THREE.LinearFilter;
  function setTerrain(t) {
    terrain = t; if (!t) { mat.uniforms.uHas.value = 0; hmData = null; return; }
    const n = HM, st = HS / n, H = new Float32Array(n * n), C = 4, m = n / C + 1, co = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) co[j * m + i] = t.heightAt(hx0 + i * C * st, hz0 + j * C * st);
    // 只在近岸细采，其余双线性
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = co[j * m + i], b = co[j * m + i + 1], c = co[j * m + m + i], d = co[j * m + m + i + 1], lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d), fine = lo < 6 && hi > -9;
      for (let q = 0; q < C; q++) for (let p = 0; p < C; p++) { const u = p / C, w = q / C; H[(j * C + q) * n + i * C + p] = fine ? t.heightAt(hx0 + (i * C + p) * st, hz0 + (j * C + q) * st) : (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w; } }
    // 到岸线的距离：两遍 chamfer，亚像素由高度零点估计
    const D = new Float32Array(n * n).fill(1e6), Q = Math.SQRT2; for (let o = 0; o < n * n; o++) if (H[o] >= 0) D[o] = 0;
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const o = j * n + i; if (H[o] < 0) for (const s of [1, -1, n, -n]) if (H[o + s] >= 0) D[o] = Math.min(D[o], H[o] / (H[o] - H[o + s] - 1e-6)); }
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const o = j * n + i; D[o] = Math.min(D[o], D[o - 1] + 1, D[o - n] + 1, D[o - n - 1] + Q, D[o - n + 1] + Q); }
    for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const o = j * n + i; D[o] = Math.min(D[o], D[o + 1] + 1, D[o + n] + 1, D[o + n + 1] + Q, D[o + n - 1] + Q); }
    // 遮蔽度：各方向开阔距离，越向外海权重越高
    const M = 128, sh = new Float32Array(M * M), stp = HS / M; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = (i + .5) * stp, z = (j + .5) * stp; let s = 0, w = 0; for (let k = 0; k < 20; k++) { const an = k / 20 * 2 * Math.PI, cx = Math.cos(an), cz = Math.sin(an), wt = .55 + .45 * Math.max(0, cz * .8 - cx * .6); let d = 6; for (; d < 260; d *= 1.28) { const a = (x + cx * d) | 0, b = (z + cz * d) | 0; if (a < 0 || b < 0 || a >= n || b >= n) { d = 260; break; } if (H[b * n + a] > 0) break; } s += wt * Math.min(1, d / 230); w += wt; } sh[j * M + i] = s / w; }
    hmData = new Float32Array(n * n); const out = new Uint16Array(n * n * 4), hf = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, u = clamp((i + .5) / n * M - .5, 0, M - 1.001), w = clamp((j + .5) / n * M - .5, 0, M - 1.001), iu = u | 0, iw = w | 0, fu = u - iu, fw = w - iw, p = iw * M + iu;
      const s = (sh[p] * (1 - fu) + sh[p + 1] * fu) * (1 - fw) + (sh[p + M] * (1 - fu) + sh[p + M + 1] * fu) * fw; const k = (.40 + .60 * smooth(.38, .86, s)) * (.12 + .88 * smooth(-.1, 2.6, -H[o])); hmData[o] = k;
      const r = 5, i1 = Math.min(n - 1, i + r), i0 = Math.max(0, i - r), j1 = Math.min(n - 1, j + r), j0 = Math.max(0, j - r); const gr = D[o] < 24 ? Math.hypot(H[j * n + i1] - H[j * n + i0], H[j1 * n + i] - H[j0 * n + i]) / (2 * r) : 0;
      out[o * 4] = hf(clamp(H[o], -100, 200)); out[o * 4 + 1] = hf(Math.min(D[o] * st, 400)); out[o * 4 + 2] = hf(k); out[o * 4 + 3] = hf(smooth(.35, 1.3, gr)); }
    hmTex.dispose(); hmTex.image = { data: out, width: n, height: n }; hmTex.onUpdate = () => { hmTex.image = { data: null, width: n, height: n }; hmTex.onUpdate = null; }; /* 进了显存就不留底 */ hmTex.needsUpdate = true; mat.uniforms.uHas.value = 1; }
  function maskAt(x, z) { if (!hmData) return 1; const u = (x - hx0) * HM / HS, w = (z - hz0) * HM / HS; if (u < 0 || w < 0 || u >= HM - 1 || w >= HM - 1) return 1; const i = u | 0, j = w | 0, fu = u - i, fw = w - j, o = j * HM + i; const e = smooth(.5, .46, Math.abs(u / HM - .5)) * smooth(.5, .46, Math.abs(w / HM - .5));
    const k = (hmData[o] * (1 - fu) + hmData[o + 1] * fu) * (1 - fw) + (hmData[o + HM] * (1 - fu) + hmData[o + HM + 1] * fu) * fw; return 1 + (k - 1) * e; }

  // ---------- 网格 ----------
  const S0 = [.25, .16, .125][quality] || .125, CELLS = [64, 96, 128][quality] || 128, HN = CELLS / 2, LAST = [9, 9, 9][quality] || 9; let geo; {
    const pos = [], idx = []; for (let l = 0; l <= LAST; l++) { const b = pos.length / 3, W = CELLS + 1, hole = l ? HN / 2 - 1 : 0; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) pos.push(i - HN, l, j - HN);
      for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const x = i - HN, z = j - HN; if (l && x >= -hole && x < hole && z >= -hole && z < hole) continue; const o = b + j * W + i; if ((i + j) & 1) idx.push(o, o + W, o + 1, o + 1, o + W, o + W + 1); else idx.push(o, o + W, o + W + 1, o, o + W + 1, o + 1); } }
    geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); }
  const mat = new THREE.ShaderMaterial({ vertexShader: OVERT, fragmentShader: OFRAG, transparent: true, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true,
    defines: { S0: S0.toFixed(4), HN: HN.toFixed(1), NN: N.toFixed(1), RN: RN.toFixed(1), LAST: LAST.toFixed(1), ...(renderer.capabilities.reversedDepthBuffer ? { REVZ: 1 } : {}) },
    uniforms: { ...U, ...SKY, ...vals(['tD0', 'tD1', 'tD2', 'tS0', 'tS1', 'tS2', 'tRip', 'tRef']), tHM: { value: hmTex }, uHR: { value: new THREE.Vector4(hx0 - .5, hz0 - .5, 1 / HS, 1 / HS) }, uRip: { value: new THREE.Vector3() }, uHas: { value: 0 }, uCam: { value: new THREE.Vector3() },
      tFoam: { value: rtFoam.texture }, tCau: { value: rtCau.texture }, uRider: { value: new THREE.Vector3() }, uRefOn: { value: 0 }, uRefM: { value: new THREE.Matrix4() }, uOb: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uObT: { value: [0, 0, 0, 0] }, uObN: { value: 0 }, uRock: { value: new THREE.Color(.21, .185, .15) }, uUnder: { value: 0 }, uOvc: { value: 0 } } });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.matrixAutoUpdate = false; group.add(mesh); scene.add(group);

  // ---------- 骑手倒影（可选） ----------
  let refObj = null, refRT = null; const mc = new THREE.PerspectiveCamera(), cc = new THREE.Color();
  function setReflected(obj) { refObj = obj; if (!obj) { mat.uniforms.uRefOn.value = 0; return; } const w = [384, 640, 960][quality] || 960; refRT ??= new THREE.WebGLRenderTarget(w, Math.round(w * 9 / 16), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 0 }); mat.uniforms.tRef.value = refRT.texture; }
  function renderRef(camera, rider) {
    const on = refObj && refObj.visible && rider.y < 24 && maskAt(rider.x, rider.z) > .1 && camera.position.y > .05 && camera.position.distanceTo(rider) < 90; mat.uniforms.uRefOn.value = on ? 1 : 0; if (!on) return;
    refObj.traverse(o => o.layers.enable(REFL_LAYER)); scene.traverseVisible(o => { if (o.isLight) o.layers.enable(REFL_LAYER); });
    // 镜像相机：绕水面翻转位置与朝向，图像上下相反（由矩阵吸收）
    camera.updateMatrixWorld(); const e = mc.matrixWorld.copy(camera.matrixWorld).elements; e[1] *= -1; e[5] *= -1; e[9] *= -1; e[13] *= -1; for (let i = 4; i < 7; i++) e[i] *= -1; // y 轴翻回，保持右手系
    mc.matrixAutoUpdate = mc.matrixWorldAutoUpdate = false; mc.matrixWorldInverse.copy(mc.matrixWorld).invert(); mc.projectionMatrix.copy(camera.projectionMatrix); mc.projectionMatrixInverse.copy(camera.projectionMatrixInverse); mc.layers.set(REFL_LAYER);
    mat.uniforms.uRefM.value.multiplyMatrices(mc.projectionMatrix, mc.matrixWorldInverse);
    const p = renderer.getRenderTarget(), al = renderer.getClearAlpha(), au = renderer.shadowMap.autoUpdate, bg = scene.background, ac = renderer.autoClear; renderer.getClearColor(cc); renderer.setClearColor(0, 0); renderer.shadowMap.autoUpdate = false; scene.background = null; renderer.autoClear = true;
    renderer.setRenderTarget(refRT); renderer.render(scene, mc); renderer.setRenderTarget(p); renderer.setClearColor(cc, al); renderer.shadowMap.autoUpdate = au; scene.background = bg; renderer.autoClear = ac; }

  // ---------- CPU 采样 ----------
  // 快照间隔 KD 秒、线性插值；下一份快照分 4 步摊到各帧，避免单帧尖峰
  const KD = .08; let qa = 0, qb = 1, qc = 2, ta = -1e9, task = 0, idle = 1e9, cf = 0;
  const doTask = () => { const t2 = ta + 2 * KD; if (task === 0) cpu[0].spectrum(t2, qc); else if (task === 1) cpu[0].half(qc, 0); else if (task === 2) cpu[0].half(qc, 1); else { cpu[1].spectrum(t2, qc); cpu[1].half(qc, 0); cpu[1].half(qc, 1); } task++; };
  const full = (t, q) => { for (const c of cpu) { c.spectrum(t, q); c.half(q, 0); c.half(q, 1); } };
  function ensure() { idle = 0; if (time > ta + KD && time <= ta + 2 * KD) { while (task < 4) doTask(); const o = qa; qa = qb; qb = qc; qc = o; ta += KD; task = 0; } else if (time < ta || time > ta + KD) { ta = time; full(ta, qa); full(ta + KD, qb); task = 0; } cf = (time - ta) / KD; }
  let cpuT = -1; const o0 = { h: 0, x: 0, z: 0 }, o1 = { h: 0, x: 0, z: 0 };
  function heightAt(x, z) { if (cpuT !== time) { ensure(); cpuT = time; } let px = x, pz = z, h = 0; for (let i = 0; i < 3; i++) { const m = maskAt(px, pz), m1 = 1 + (m - 1) * .75; cpu[0].sample(px, pz, qa, qb, cf, o0); cpu[1].sample(px, pz, qa, qb, cf, o1); h = o0.h * m + o1.h * m1; if (i < 2) { px = x - o0.x * m - o1.x * m1; pz = z - o0.z * m - o1.z * m1; } } return h; }
  function normalAt(x, z, out = new THREE.Vector3()) { const e = .25; return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); }

  let warm = 0;
  let owe = 0, skip = 0; // api.lazy(camera) 为真（镜头离海远）时每三帧算一次，欠下的时间一起补
  function update(dt, camera, riderPos) {
    if (warm && api.lazy?.(camera)) { owe += dt; if (++skip % 3) return; dt = owe; } owe = 0;
    const rp = riderPos || camera.position; dt = Math.min(dt, .1);
    if (!warm) { warm = 1; for (let i = 0; i < 40; i++) { time += .1; runFFT(.1); } }
    time += dt; if (dt > 0) runFFT(dt); if (idle++ < 30 && task < 4) doTask();
    mCau.uniforms.uT.value = time; if (mat.uniforms.uHas.value) pass.run(mCau, rtCau);
    stepRip(dt, rp); camera.getWorldPosition(mat.uniforms.uCam.value); mat.uniforms.uRider.value.copy(rp); renderRef(camera, rp);
  }
  // 立在水里的盒状物 [x, z, 半宽x, 半宽z, 顶高]，最多 4 个：给出接触泡沫、倒影与日影
  function setObstacles(list) { list.slice(0, 4).forEach((o, i) => { mat.uniforms.uOb.value[i].set(o[0], o[1], o[2], o[3]); mat.uniforms.uObT.value[i] = o[4]; }); mat.uniforms.uObN.value = Math.min(4, list.length); }
  if (terrain) setTerrain(terrain); if (terrain?.piers) setObstacles(terrain.piers);
  const api = { group, mesh, material: mat, caustics: rtCau.texture, heightAt, normalAt, update, disturb, setTerrain, setReflected, setObstacles, get time() { return time; }, stats: { sc: mss0, mss: specs.map(s => s.mss), std: specs.map(s => Math.sqrt(s.v)), tris: geo.index.count / 3, verts: geo.attributes.position.count } }; return api;
}
