// 天空、日月、云与环境光。
// 大气：Hillaire 2020 —— 透射 LUT + 多次散射 LUT，按时间重算一张世界方位的天空辐亮度图。
// 积云：真正的体积步进，烘焙进一张方位×仰角的全景图；每帧只算一条，算完一整圈再与上一圈按风速对齐后交叉淡化，
//       所以步数可以开得很足（没有抖动噪点），每帧成本恒定。R=受光 G=环境光 B=透射率 A=被霾替换的部分，颜色在合成时乘，昼夜变化立即生效。
// 卷云：8.5km 的薄层，全分辨率在天幕着色器里算。星星：一次绘制的点集。
import * as THREE from 'three';
import { U, clamp, lerp, smooth, rng } from './common.js';

const PI = Math.PI, DEG = PI / 180;
const E0 = 9.2;                      // 大气层外太阳辐照度（场景单位）
const WIND = new THREE.Vector2(0.011, 0.005); // 云层风速 km/s

// 供 ocean.js 使用的共享 uniform
export const SKY = {
  uPano:     { value: null },   // 天空全景（含云、不含日月盘），带 mip。映射见 SKY_MAP_GLSL
  uSkyMap:   { value: null },   // 无云晴空辐亮度
  uAmb:      { value: new THREE.Color(.3, .4, .6) },  // 天空半球平均辐亮度（照度/π）
  uNoise3:   { value: null },
};

export const SKY_MAP_GLSL = /* glsl */`
vec2 skyUV(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, sqrt(asin(clamp(d.y, 0., 1.)) * .63661977)); }
vec3 skyDir(vec2 uv){ float a = (uv.x - .5) * 6.2831853, e = uv.y * uv.y * 1.5707963; return vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a)); }
`;

const ATMO = /* glsl */`
#define PI 3.14159265
const float RG = 6360., RT = 6460.;
const vec3 RAY = vec3(5.802, 13.558, 33.1) * 1e-3, OZO = vec3(.650, 1.881, .085) * 1e-3;
const float MIES = 3.0e-3, MIEE = 3.4e-3, G = .78;
vec3 dens(float h){ return vec3(exp(-h / 8.), exp(-h / 1.2), max(0., 1. - abs(h - 25.) / 15.)); }
vec3 ext(vec3 d){ return RAY * d.x + MIEE * d.y + OZO * d.z; }
float raySph(vec3 o, vec3 d, float r){ float b = dot(o, d), c = dot(o, o) - r * r, q = b * b - c; if (q < 0.) return -1.; q = sqrt(q); return -b - q > 0. ? -b - q : (-b + q > 0. ? -b + q : -1.); }
vec2 tUV(float r, float mu){ float H = sqrt(RT*RT - RG*RG), rho = sqrt(max(0., r*r - RG*RG));
  float d = max(0., -r * mu + sqrt(max(0., r*r*(mu*mu - 1.) + RT*RT))); float a = RT - r, b = rho + H; return vec2((d - a) / (b - a), rho / H); }
`;
const ATMO_LUT = /* glsl */`
uniform sampler2D tT, tM; uniform float uZero; // 恒 0，只为阻止编译器对常量方向做折叠（会刷精度警告）
vec3 trans(float r, float mu){ // 含日面被地平线遮挡的比例
  float muh = -sqrt(max(0., 1. - (RG/r)*(RG/r)));
  return textureLod(tT, tUV(r, mu), 0.).rgb * smoothstep(-.0065, .0065, mu - muh); }
vec3 multi(float r, float mu){ return textureLod(tM, vec2(mu * .5 + .5, (r - RG) / (RT - RG)), 0.).rgb; }
float phR(float m){ return .0596831 * (1. + m*m); }
float phM(float m){ return .1193662 * (1. - G*G) * (1. + m*m) / ((2. + G*G) * pow(max(1e-4, 1. + G*G - 2.*G*m), 1.5)); }
vec3 skyRad(vec3 v, vec3 s, int N){ // 单位太阳辐照度下的天空辐亮度
  vec3 o = vec3(0., RG + .03 + uZero, 0.); v.y = max(v.y, .0); v = normalize(v);
  float tm = raySph(o, v, RT), m = dot(v, s); vec3 L = vec3(0.), T = vec3(1.); float pr = phR(m), pm = phM(m), t0 = 0.;
  for (int i = 0; i < N; i++) { float f = (float(i) + 1.) / float(N); float t1 = tm * f * f, dt = t1 - t0, t = t0 + dt * .4; t0 = t1;
    vec3 p = o + v * t; float r = length(p); vec3 d = dens(r - RG), e = ext(d); float mu = dot(p, s) / r;
    vec3 S = (RAY * d.x * pr + MIES * d.y * pm) * trans(r, mu) + (RAY * d.x + MIES * d.y) * multi(r, mu);
    vec3 st = exp(-e * dt); L += T * (S - S * st) / max(e, 1e-7); T *= st; }
  return L * mix(vec3(1.), vec3(.80, .95, 1.24), smoothstep(.06, .32, s.y) * exp(-v.y * 5.)); } // 白天的地平线略偏冷，压掉厚气层的黄绿
`;

const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

// 全屏 pass 小工具
class Pass {
  constructor(r) { this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false; this.pre = new THREE.Scene(); this.pre.add(this.pm = new THREE.Mesh(g)); }
  // 建材质时就让驱动开始编译，等真正用到时多半已经编好
  mat(frag, uniforms, defines = {}, extra = {}) { const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, ...extra }); this.pm.material = m; this.r.compile(this.pre, this.cam); return m; }
  run(mat, rt, layer = 0) { const r = this.r, prt = r.getRenderTarget(), pf = r.getActiveCubeFace(), pm = r.getActiveMipmapLevel(), ac = r.autoClear, xr = r.xr.enabled, au = r.shadowMap.autoUpdate;
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    this.mesh.material = mat; r.setRenderTarget(rt, layer); r.render(this.scene, this.cam);
    r.setRenderTarget(prt, pf, pm); r.autoClear = ac; r.xr.enabled = xr; r.shadowMap.autoUpdate = au; }
}
export { Pass };

const rtOpt = (o = {}) => ({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

const NOISE3_FRAG = /* glsl */`
varying vec2 vUv; uniform float uZ;
vec3 h33(vec3 p){ uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u); q = (q.x ^ q.y ^ q.z) * uvec3(1597334673u, 3812015801u, 2798796415u); return vec3(q) * (1. / 4294967295.); }
float worley(vec3 p, float f){ p *= f; vec3 i = floor(p), u = fract(p); float d = 1e3;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) { vec3 o = vec3(x,y,z), c = mod(i + o, f); vec3 r = o + h33(c + f * 17.) - u; d = min(d, dot(r, r)); }
  return clamp(1. - d, 0., 1.); }
float grad(vec3 p, float f){ p *= f; vec3 i = floor(p), u = fract(p), w = u*u*u*(u*(u*6.-15.)+10.); float r = 0.;
  for (int k=0;k<8;k++) { vec3 o = vec3(k&1, (k>>1)&1, k>>2); vec3 g = h33(mod(i + o, f) + f * 31.) * 2. - 1.; vec3 a = mix(1. - w, w, o); r += dot(g, u - o) * a.x * a.y * a.z; }
  return r; }
void main(){ vec3 p = vec3(vUv, uZ);
  float pf = 0., a = 1., f = 4.; for (int i=0;i<6;i++){ pf += a * grad(p, f); f *= 2.; a *= .55; }
  float per = clamp(pf * .72 + .5, 0., 1.);
  float w1 = worley(p, 4.)*.625 + worley(p, 8.)*.25 + worley(p, 16.)*.125;
  float w2 = worley(p, 8.)*.625 + worley(p, 16.)*.25 + worley(p, 32.)*.125;
  float w3 = worley(p, 16.)*.6 + worley(p, 32.)*.4;
  float pw = clamp((per - (w1 - 1.)) / (2. - w1) , 0., 1.); // remap(per, w1-1, 1, 0, 1)
  gl_FragColor = vec4(clamp((pw - .3) / .62, 0., 1.), w2, w3, per); }`;

// 可平铺的卷云纹理：R=纤维密度 G=低频团块
const CIRRUS_FRAG = /* glsl */`
varying vec2 vUv;
vec2 h2(vec2 p){ uvec2 q = uvec2(ivec2(p) + 4096) * uvec2(1597334673u, 3812015801u); q = (q.x ^ q.y) * uvec2(1597334673u, 3812015801u); return vec2(q) * (1./4294967295.) * 2. - 1.; }
float gn(vec2 p, vec2 f){ p *= f; vec2 i = floor(p), u = fract(p), w = u*u*u*(u*(u*6.-15.)+10.);
  #define C(o) dot(h2(mod(i + o, f) + f * 3.), u - o)
  return mix(mix(C(vec2(0,0)), C(vec2(1,0)), w.x), mix(C(vec2(0,1)), C(vec2(1,1)), w.x), w.y); }
float f5(vec2 p, vec2 f){ float s = 0., a = 1.; for (int i=0;i<6;i++){ s += a * gn(p, f); f *= 2.; a *= .55; } return s; }
void main(){ vec2 p = vUv;
  vec2 w = vec2(f5(p + .13, vec2(3.)), f5(p + .57, vec2(3.)));
  vec2 q = p + w * vec2(.05, .028);
  float fib = 0., a = 1.; vec2 f = vec2(2., 15.);
  for (int i=0;i<7;i++){ float n = gn(q + float(i) * .37 + w * .006 * float(i), f); fib += a * (1. - abs(n) * 2.2); f *= vec2(1.75, 1.85); f = floor(f + .5); a *= .62; }
  fib = clamp(fib / 2.55, 0., 1.);
  float blob = f5(p + w * .06 + .31, vec2(3., 4.)) * .8 + .5;
  float m = smoothstep(.45, 1.05, blob + (fib - .5) * .3);
  gl_FragColor = vec4(m * pow(fib, 3.2) * 1.15, blob, fib, 1.); }`;

const CLOUD_FRAG = /* glsl */`
precision highp sampler3D;
varying vec2 vUv; uniform sampler3D tN; uniform vec3 uL; uniform vec2 uOff; uniform float uSeed;
#define PI 3.14159265
const float R0 = 6360., H0 = .95, H1 = 3.3;
${SKY_MAP_GLSL}
float rm(float x, float a, float b){ return clamp((x - a) / (b - a), 0., 1.); }
float hg(float m, float g){ return .0795775 * (1. - g*g) / pow(1. + g*g - 2.*g*m, 1.5); }
// 天气：覆盖率与云顶高度
uniform float uOver;
vec2 weather(vec2 p){ vec2 q = p - uOff;
  float a = textureLod(tN, vec3(q / 46., uSeed), 0.).a, b = textureLod(tN, vec3(q / 15.5 + .37, uSeed + .41), 0.).a;
  float r = length(p);
  float c = a * .62 + b * .5 - .06;
  float raw = c; c = smoothstep(.45, .74, c);
  c *= smoothstep(5.5, 13., r) * mix(1., .62, smoothstep(24., 55., r));
  float az = atan(p.x, p.y) - .40; c *= 1. - .85 * exp(-az * az / .035); c = mix(c, .35 + .65 * smoothstep(.22, .55, raw), uOver);        // 落日方向留一道窗
          // 头顶放晴，远处成带
  return vec2(c, rm(b * .75 + a * .4, .35, .8)); }
float density(vec3 p, float alt, bool fine, float lod){ // lod：像素足迹（km）的 log2
  float h = (alt - H0) / (H1 - H0); if (h < 0. || h > 1.) return 0.;
  vec2 w = weather(p.xz); if (w.x < .02) return 0.;
  float top = mix(.28, 1., w.y * w.y); h /= top; if (h > 1.) return 0.;
  vec3 q = vec3(p.x - uOff.x, alt, p.z - uOff.y);
  float n = textureLod(tN, q / 5.2, max(0., lod + 4.62)).r;
  float n2 = textureLod(tN, q / 1.9 + .33, max(0., lod + 6.07)).r;
  n = n * .72 + n2 * .28;
  float prof = smoothstep(0., .07, h) * pow(max(0., 1. - h * h), .55);
  float d = rm(n * mix(.72, 1., prof), 1. - w.x * mix(.72, .5, h) * prof, 1.) ;
  if (d <= 0.) return 0.;
  if (fine) { vec3 e = textureLod(tN, q / .92 + d * .05, max(0., lod + 7.12)).rgb; float er = e.g * .6 + e.b * .4;
    float e2 = textureLod(tN, q / .33, max(0., lod + 8.6)).b; er = er * .72 + e2 * .28;
    er = mix(1. - er, er, clamp(h * 5., 0., 1.));
    d = rm(d, (1. - er) * .42, 1.); } else d *= .8;
  d = max(0., d - .055); return min(d * 2.6, 1.) * mix(.5, 1., h); }
void main(){
  vec3 d = skyDir(vUv); vec3 o = vec3(0., R0 + .02, 0.);
  float b = dot(o, d), c0 = dot(o,o);
  float t0 = -b + sqrt(b*b - c0 + (R0+H0)*(R0+H0)), t1 = -b + sqrt(b*b - c0 + (R0+H1)*(R0+H1));
  t1 = min(t1, 75.); if (t0 > 75.) { gl_FragColor = vec4(0., 0., 1., 0.); return; }
  float mu = dot(d, uL);
  vec3 ph = vec3(mix(hg(mu, .84), hg(mu, -.18), .32), mix(hg(mu, .5), hg(mu, -.12), .4), .0795775);
  float T = 1., Rs = 0., Ga = 0., Hz = 0., t = t0; const float SIG = 34.;
  bool fine = false; int empty = 0;
  for (int i = 0; i < STEPS; i++) {
    float st = clamp(t * STEPK, .035, .42); st *= fine ? .2 : .55;
    float lod = log2(t * PIXA); vec3 p = o + d * (t + st * .5); float r = length(p), alt = r - R0;
    float den = density(p, alt, true, lod);
    if (den > .001) {
      if (!fine) { fine = true; empty = 0; t = max(t0, t - st * .5); continue; } empty = 0;
      float od = 0., s = .05, tl = 0.;
      for (int j = 0; j < 6; j++) { vec3 lp = p + uL * (tl + s * .5); od += density(lp, length(lp) - R0, j < 2, max(lod, log2(s * .4))) * s; tl += s; s *= 1.85; }
      od *= SIG;
      float h = clamp((alt - H0) / 1.8, 0., 1.);
      float powder = 1. - .55 * exp(-den * 9.) * (1. - .7 * smoothstep(.2, .95, mu));
      float Ls = ph.x * exp(-od) + ph.y * .75 * exp(-od * .32) + ph.z * 2.2 * exp(-od * .11);
      Ls *= 2.55 * powder;
      float am = mix(.24, 1., pow(h, .8)) * mix(1., .62, den);
      float a = 1. - exp(-den * SIG * st), hz = exp(-t * .026);
      Rs += T * a * Ls * hz; Ga += T * a * am * hz; Hz += T * a * (1. - hz);
      T *= 1. - a; if (T < .012) { break; }
      t += st;
    } else { t += st; if (fine && ++empty > 9) fine = false; }
    if (t > t1) break;
  }
  // 最远处并入霾
  gl_FragColor = vec4(Rs, Ga, T, Hz); }`;

// 晴空 + 卷云 + 积云（不含日月星）
const SKYALL = /* glsl */`
uniform sampler2D tSky, tCA, tCB, tCir; uniform float uBlend, uAgeA, uAgeB, uCirT, uCirAmt; uniform vec2 uCW;
uniform vec3 uCloudSun, uCloudAmb, uCirSun, uCirAmb, uLight, uDeckCol; uniform float uDeck, uDeckFlash; uniform vec4 uVeil; uniform float uVeilUp; // uVeil：沙、雾、雪把天也吃掉，rgb 辐亮度 + 不透明度（uVeilUp 是天顶处的比例），默认 0； uDeck：满天层云的不透明度，默认 0
${SKY_MAP_GLSL}
vec4 cloudAt(sampler2D m, vec3 d, float age){ vec2 p = d.xz * (1.7 / (max(d.y, 0.) + .035)) - uCW * age; float k = (max(d.y, 0.) + .035) / 1.7; return textureLod(m, skyUV(normalize(vec3(p.x * k, max(d.y, 0.), p.y * k))), 0.); }
float hgc(float m, float g){ return .0795775 * (1. - g*g) / pow(1. + g*g - 2.*g*m, 1.5); }
vec3 skyAll(vec3 d, out float Tr){
  vec3 sky = textureLod(tSky, skyUV(d), 0.).rgb, sky0 = sky;
  float y = max(d.y, 0.);
  // 卷云层
  float t = 8.5 / (y + .07); vec2 cp = d.xz * t + vec2(uCirT, uCirT * .3); cp = mat2(.89, .45, -.45, .89) * cp;
  vec2 cu = cp / vec2(64., 46.); 
  float g1 = max(.004, .0011 * t / 40.);
  float c = textureLod(tCir, cu, log2(max(1., g1 * 60.))).r;
  float c2 = textureLod(tCir, cu * 2.7 + .37, log2(max(1., g1 * 160.))).b;
  float od = c * mix(.55, 1.25, c2) * uCirAmt * smoothstep(.01, .16, y);
  float ca = 1. - exp(-od * 1.1), mu = dot(d, uLight);
  float hz = exp(-t * .012);
  vec3 cl = uCirSun * (hgc(mu, .72) * .55 + .0795775 * 1.9) * 1.5 + uCirAmb * .8;
  sky = mix(sky, mix(sky, cl, hz), ca);
  vec4 A = cloudAt(tCA, d, uAgeA), B = cloudAt(tCB, d, uAgeB), C = mix(A, B, uBlend);
  Tr = C.b * (1. - ca * .6);
  vec3 res = sky * C.b + sky0 * C.a + C.r * uCloudSun + C.g * uCloudAmb;
  if (uDeck > 0.) { float q = 1.5 / (y + .11); vec2 p = d.xz * q + vec2(uCirT * .10, uCirT * .04); float n1 = textureLod(tCir, p * .062, 2.5).g, n2 = textureLod(tCir, p * .19 + .3, 2.5).g, n3 = textureLod(tCir, p * .47 + .7, 3.).g; // 压低的层云：大团块 + 撕碎的云底
    float f = clamp(.5 + (n1 - .5) * 1.25 + (n2 - .5) * .75 + (n3 - .5) * .35, 0., 1.); f = mix(.55, f, smoothstep(.015, .20, y)); f = f * f * (3. - 2. * f);
    vec3 dk = uDeckCol * (mix(.42, 1.28, f) * mix(1.12, .92, smoothstep(0., .5, y))); dk *= mix(vec3(.90, .97, 1.08), vec3(1.03, 1., .97), f); dk += uDeckFlash * vec3(.62, .72, 1.) * (.35 + f); res = mix(res, dk, uDeck); Tr *= 1. - uDeck; }
  if (uVeil.a > 0.) { float k = uVeil.a * mix(1., uVeilUp, smoothstep(.04, .9, y)), m = max(dot(d, uLight), 0.); res = mix(res, uVeil.rgb * (mix(1., .84, y) + .375 * pow(m, 6.)), k); Tr *= 1. - k; }
  return res; }
`;

// stagger：平稳时云条与全景图错开帧、隔帧做（默认关，和从前一样）；shadowSize：阴影图边长，默认随档位
export function createSky({ renderer, scene, quality = 2, stagger = false, shadowSize = 0 }) {
  const pass = new Pass(renderer), group = new THREE.Group(); group.name = 'sky';
  // ---------- 静态 LUT ----------
  const rtT = new THREE.WebGLRenderTarget(256, 64, rtOpt()), rtM = new THREE.WebGLRenderTarget(32, 32, rtOpt());
  { const m = pass.mat(ATMO + /* glsl */`varying vec2 vUv; void main(){
      float H = sqrt(RT*RT - RG*RG), rho = H * vUv.y, r = sqrt(rho*rho + RG*RG), a = RT - r, b = rho + H, d = a + vUv.x * (b - a);
      float mu = d < 1e-4 ? 1. : clamp((H*H - rho*rho - d*d) / (2.*r*d), -1., 1.); vec3 o = vec3(0., r, 0.), v = vec3(sqrt(1.-mu*mu), mu, 0.);
      vec3 s = vec3(0.); for (int i=0;i<64;i++) s += ext(dens(length(o + v * d * (float(i)+.5)/64.) - RG)); gl_FragColor = vec4(exp(-s * d / 64.), 1.); }`, {});
    pass.run(m, rtT); m.dispose(); }
  { const m = pass.mat(ATMO + ATMO_LUT.replace(', tM', '').replace(/vec3 multi[^\n]*\n/, '').replace(/vec3 skyRad[\s\S]*$/, '') + /* glsl */`varying vec2 vUv; void main(){
      float mu = vUv.x * 2. - 1.; vec3 s = vec3(sqrt(1.-mu*mu), mu, 0.), o = vec3(0., RG + .02 + vUv.y * (RT-RG-.04), 0.), L2 = vec3(0.), F = vec3(0.);
      for (int i=0;i<8;i++) for (int j=0;j<8;j++) { float th = PI * 2. * (float(i)+.5)/8., c = 1. - 2.*(float(j)+.5)/8., sn = sqrt(1.-c*c); vec3 v = vec3(cos(th)*sn, c, sin(th)*sn);
        float tg = raySph(o, v, RG), tm = tg > 0. ? tg : raySph(o, v, RT), dt = tm / 20.; vec3 T = vec3(1.);
        for (int k=0;k<20;k++) { vec3 p = o + v * dt * (float(k)+.5); float r = length(p); vec3 d = dens(r-RG), e = ext(d), sc = RAY*d.x + MIES*d.y, st = exp(-e*dt); vec3 w = T * (1. - st) / max(e, 1e-7);
          L2 += w * sc * trans(r, dot(p, s)/r) * .0795775; F += w * sc; T *= st; }
        if (tg > 0.) { vec3 p = o + v * tg; float r = RG + .01; L2 += T * trans(r, dot(p, s)/length(p)) * max(0., dot(normalize(p), s)) * .12 / PI; } }
      gl_FragColor = vec4(L2 / 64. / (1. - F / 64.), 1.); }`, { tT: { value: rtT.texture } });
    pass.run(m, rtM); m.dispose(); }
  // ---------- 仰角表：一次渲染一次读回，之后 setTime 全在 CPU 查表 ----------
  const TW = 14, TH = 256, table = new Float32Array(TW * TH * 4);
  { const rt = new THREE.WebGLRenderTarget(TW, TH, rtOpt({ type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    const m = pass.mat(ATMO + ATMO_LUT + /* glsl */`varying vec2 vUv; vec3 dv(float az, float el){ return vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az)); }
      void main(){ int c = int(gl_FragCoord.x); float q = (gl_FragCoord.y - .5) / 255. * 1.5 - .5, el = sign(q) * q * q * PI * .5; vec3 s = dv(0., el), o = vec3(0.);
      if (c == 0) o = skyRad(dv(1.6, 1.4), s, 48);
      else if (c < 6) { float az[5] = float[5](0., .6, 1.2, 2.1, 3.14); o = skyRad(dv(az[c-1], .012), s, 64); }
      else if (c == 6) o = trans(RG + .03, s.y); else if (c == 7) o = trans(RG + 2., s.y); else if (c == 8) o = trans(RG + 8.5, s.y);
      else if (c == 9) o = skyRad(dv(1.57, .5), s, 48); else if (c == 10) o = skyRad(dv(.3, .4), s, 48);
      else if (c == 11) { for (int i=0;i<8;i++) for (int j=0;j<12;j++) { float r2 = (float(i)+.5)/8., a = (float(j)+.5)/12.*6.2831; o += skyRad(vec3(sqrt(r2)*cos(a), sqrt(1.-r2), sqrt(r2)*sin(a)), s, 20); } o /= 96.; }
      else o = skyRad(dv(3.0, .3), s, 48);
      gl_FragColor = vec4(o, 1.); }`, { tT: { value: rtT.texture }, tM: { value: rtM.texture } });
    pass.run(m, rt); renderer.readRenderTargetPixels(rt, 0, 0, TW, TH, table); rt.dispose(); m.dispose(); }
  const look = (col, el, out) => { const q = Math.sign(el) * Math.sqrt(Math.abs(el) / 90); const f = clamp((q + .5) / 1.5, 0, 1) * (TH - 1), i = Math.min(TH - 2, f | 0), u = f - i, a = (i * TW + col) * 4, b = a + TW * 4;
    return out.setRGB(lerp(table[a], table[b], u), lerp(table[a + 1], table[b + 1], u), lerp(table[a + 2], table[b + 2], u)); };

  // ---------- 噪声与卷云 ----------
  const N3 = quality > 0 ? 128 : 64;
  const rtN = new THREE.WebGL3DRenderTarget(N3, N3, N3, rtOpt({ type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })); rtN.texture.wrapS = rtN.texture.wrapT = rtN.texture.wrapR = THREE.RepeatWrapping;
  { const m = pass.mat(NOISE3_FRAG, { uZ: { value: 0 } }); for (let i = 0; i < N3; i++) { m.uniforms.uZ.value = (i + .5) / N3; pass.run(m, rtN, i); } m.dispose(); }
  SKY.uNoise3.value = rtN.texture;
  const rtCir = new THREE.WebGLRenderTarget(1024, 1024, rtOpt({ type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }));
  { const m = pass.mat(CIRRUS_FRAG, {}); pass.run(m, rtCir); m.dispose(); }

  // ---------- 动态贴图 ----------
  const rtSky = new THREE.WebGLRenderTarget(256, 160, rtOpt({ wrapS: THREE.RepeatWrapping }));
  const uE = { sun: { value: new THREE.Color() }, moon: { value: new THREE.Color() }, sd: { value: new THREE.Vector3() }, md: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() } };
  const skyMat = pass.mat(ATMO + ATMO_LUT + SKY_MAP_GLSL + /* glsl */`varying vec2 vUv; uniform vec3 uSunE, uMoonE, uSD, uMD, uAir;
    void main(){ vec3 d = skyDir(vUv); d.y = max(d.y, .008); d = normalize(d); vec3 c = uAir * (1. + 1.5 * exp(-d.y * 5.)); if (uSunE.g > 0.) c += skyRad(d, uSD, 40) * uSunE; if (uMoonE.g > 0.) c += skyRad(d, uMD, 28) * uMoonE; gl_FragColor = vec4(c, 1.); }`,
    { tT: { value: rtT.texture }, tM: { value: rtM.texture }, uSunE: uE.sun, uMoonE: uE.moon, uSD: uE.sd, uMD: uE.md, uAir: uE.glow });
  const CW = [2048, 3072, 4096][quality] || 4096, CH = CW / 4, STRIPS = 64;
  const mk = () => new THREE.WebGLRenderTarget(CW, CH, rtOpt({ wrapS: THREE.RepeatWrapping }));
  let cA = mk(), cB = mk(), cC = mk(), tA = 0, tB = 0, tC = 0, strip = 0, fast = 1;
  const bakedL = new THREE.Vector3(9, 9, 9), buildL = new THREE.Vector3(), lastSD = new THREE.Vector3(0, 1, 0);
  const cloudMat = pass.mat(CLOUD_FRAG, { tN: { value: rtN.texture }, uL: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector2() }, uSeed: { value: .27 }, uOver: { value: 0 } },
    { STEPS: [260, 400, 620][quality] || 620, PIXA: (6.2832 / CW * 1.1).toFixed(6), STEPK: ['.017', '.011', '.0078'][quality] || '.0078' });
  const su = { tSky: { value: rtSky.texture }, tCA: { value: null }, tCB: { value: null }, tCir: { value: rtCir.texture }, uBlend: { value: 0 }, uAgeA: { value: 0 }, uAgeB: { value: 0 }, uCirT: { value: 0 }, uCirAmt: { value: .55 },
    uCW: { value: WIND }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() }, uCirSun: { value: new THREE.Color() }, uCirAmb: { value: new THREE.Color() }, uLight: U.uSunDir, uDeck: { value: 0 }, uDeckFlash: { value: 0 }, uDeckCol: { value: new THREE.Color() }, uVeil: { value: new THREE.Vector4() }, uVeilUp: { value: 1 } };
  const PW = quality > 0 ? 1024 : 512;
  const rtPano = new THREE.WebGLRenderTarget(PW, PW / 4, rtOpt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping }));
  SKY.uPano.value = rtPano.texture; SKY.uSkyMap.value = rtSky.texture;
  const panoMat = pass.mat(SKYALL + /* glsl */`varying vec2 vUv; void main(){ float T; vec3 c = skyAll(skyDir(vUv), T); gl_FragColor = vec4(c, T); }`, su);
  const EW = quality > 0 ? 1024 : 512, rtEnv = new THREE.WebGLRenderTarget(EW, EW / 2, rtOpt({ wrapS: THREE.RepeatWrapping }));
  rtEnv.texture.mapping = THREE.EquirectangularReflectionMapping;
  const envMat = pass.mat(SKY_MAP_GLSL + /* glsl */`varying vec2 vUv; uniform sampler2D tP; uniform vec3 uGround, uSea, uFill, uToSun; uniform float uTwi;
    void main(){ float a = (vUv.x - .5) * 6.2831853, e = (vUv.y - .5) * 3.14159265; vec3 d = vec3(cos(e)*cos(a), sin(e), cos(e)*sin(a));
      vec3 s = textureLod(tP, skyUV(vec3(d.x, max(d.y, .004), d.z)), 0.).rgb;
      vec3 g = mix(uSea, uGround, smoothstep(.0, -.35, d.y)); vec3 c = mix(g, s, smoothstep(-.012, .004, d.y)); if (uTwi > 0.) { float l = dot(c, vec3(.2126, .7152, .0722)), w = uTwi * (1. - .75 * pow(max(dot(d, uToSun), 0.), 3.)); c = mix(c, l * vec3(.86, .97, 1.36), w); } gl_FragColor = vec4(c + uFill, 1.); }`,
    { tP: { value: rtPano.texture }, uGround: { value: new THREE.Color() }, uSea: { value: new THREE.Color() }, uFill: { value: new THREE.Color(0, 0, 0) }, uTwi: { value: 0 }, uToSun: uE.sd });
  const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envEl = 1e9, envAge = 1e9, envWant = true, skyDirty = true, panoAge = 99, first = true;

  // ---------- 天幕 ----------
  const rev = () => renderer.capabilities.reversedDepthBuffer === true;
  const domeU = { ...su, uSunDisc: { value: new THREE.Color() }, uMoonDisc: { value: new THREE.Color() }, uSD: uE.sd, uMD: uE.md, uNight: U.uNight, uStarRot: { value: new THREE.Matrix3() }, tN: { value: rtN.texture }, uStar: { value: 0 }, uAureole: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(pass.mesh.geometry, new THREE.ShaderMaterial({ depthWrite: false, depthTest: true, uniforms: domeU, defines: { FARZ: rev() ? '0.' : '1.' },
    vertexShader: /* glsl */`varying vec3 vD; void main(){ vec4 v = inverse(projectionMatrix) * vec4(position.xy, FARZ < .5 ? 1. : -1., 1.); vD = transpose(mat3(viewMatrix)) * (v.xyz / v.w); gl_Position = vec4(position.xy, FARZ, 1.); }`,
    fragmentShader: /* glsl */`precision highp sampler3D; varying vec3 vD; uniform vec3 uSunDisc, uMoonDisc, uSD, uMD, uAureole; uniform float uNight, uStar; uniform mat3 uStarRot; uniform sampler3D tN;
    ${SKYALL}
    vec3 moon(vec3 d, vec3 m, out float a){ vec3 r = normalize(cross(vec3(0.,1.,0.), m)), u = cross(m, r); vec2 p = vec2(dot(d, r), dot(d, u)) / .0098; float q = dot(p, p); a = 0.; if (dot(d, m) < 0. || q > 1.1) return vec3(0.);
      a = smoothstep(1.02, .97, sqrt(q)); float z = sqrt(max(0., 1. - q)); vec3 n = vec3(p, z);
      float ph = smoothstep(-.06, .5, dot(n, normalize(vec3(.62, .22, .75))));          // 盈凸月
      vec3 s = n * .21 + .4; float mar = textureLod(tN, s, 0.).a * .7 + textureLod(tN, s * 2.3, 0.).a * .3; mar = smoothstep(.62, .42, mar + p.x * .1 - p.y * .06);
      float cr = textureLod(tN, n * .55 + .7, 0.).b; float al = mix(1., .5, mar) * mix(.8, 1.12, cr);
      vec2 ty = p - vec2(.1, -.68); float ray = exp(-dot(ty, ty) * 9.) * .35; float at = atan(ty.y, ty.x); ray += exp(-length(ty) * 2.2) * .22 * pow(abs(sin(at * 4.5 + sin(at * 3.) * 1.7)), 6.);
      return vec3(1., .97, .9) * (al + ray) * ph; }
    void main(){ vec3 d = normalize(vD); float T; vec3 h = d; h.y = max(h.y, 0.); h = normalize(h);
      vec3 c = skyAll(h, T);
      float vis = smoothstep(-.002, .001, d.y);
      float ms = dot(d, uSD);
      if (uSunDisc.r > 0.) { float a = acos(min(ms, 1.)); float r = a / .0062; float ld = sqrt(max(0., 1. - r * r));
        c += (uSunDisc * smoothstep(1., .9, r) * (.35 + .65 * ld) + uAureole * (.05 * exp(-a * 9.) + .16 * exp(-a * 34.) + .9 * exp(-a * 130.))) * T * T * vis; }
      if (uStar > 0.) {
        vec3 g = uStarRot * d; // 银河坐标：g.y=0 为银道面
        float lat = g.y, lon = atan(g.z, g.x);
        vec3 q = g * .9; float n1 = textureLod(tN, q * .55 + .2, 0.).a, n2 = textureLod(tN, q * 1.7 + .5, 0.).a, n3 = textureLod(tN, q * 5.1, 0.).a, n4 = textureLod(tN, q * 13., 0.).a;
        float fb = n1 * .45 + n2 * .28 + n3 * .17 + n4 * .1;
        float core = exp(-pow(abs(lon - .35), 2.) * 1.6), w = mix(.13, .2, core);
        float band = exp(-lat * lat / (w * w)) * (.45 + 1.5 * core) * smoothstep(.2, .75, fb + .12);
        float rift = smoothstep(.055 + .05 * fb, .0, abs(lat + (n2 - .5) * .16 + .012)) * smoothstep(.36, .62, n1 * .4 + n2 * .35 + n3 * .25 + core * .12);
        band *= 1. - .82 * rift; band += .25 * core * exp(-lat * lat / .06);
        float ex = exp(-.16 / (max(d.y, 0.) + .06));
        c += mix(vec3(.62, .72, 1.), vec3(1., .82, .62), core * .75 + rift * .25) * band * .034 * uStar * ex * T * vis;
        float ma; vec3 mc = moon(d, uMD, ma); float a = acos(min(dot(d, uMD), 1.));
        c = mix(c, mc * uMoonDisc, ma * T * vis * step(1e-5, uMoonDisc.g)); c += uMoonDisc * (.0065 * exp(-a * 30.) + .0014 * exp(-a * 7.)) * T * vis; }
      gl_FragColor = vec4(c, 1.); }` }));
  dome.frustumCulled = false; dome.renderOrder = 1000; dome.matrixAutoUpdate = false; group.add(dome);

  // ---------- 星 ----------
  const starRot = domeU.uStarRot.value;
  let stars; {
    const n = [3500, 7000, 11000][quality] || 11000, R = rng(77), pos = new Float32Array(n * 3), col = new Float32Array(n * 4), c = new THREE.Color();
    for (let i = 0; i < n; i++) { let x, y, z; const gal = R() < .42;                                   // 银道面附近更密
      if (gal) { const lo = R() * 2 * PI; y = clamp((R() + R() + R() - 1.5) * .33, -1, 1); x = Math.cos(lo) * Math.sqrt(1 - y * y); z = Math.sin(lo) * Math.sqrt(1 - y * y); }
      else { y = R() * 2 - 1; const lo = R() * 2 * PI, s = Math.sqrt(1 - y * y); x = Math.cos(lo) * s; z = Math.sin(lo) * s; }
      pos.set([x, y, z], i * 3);
      const mag = Math.max(-1.3, 6.9 + Math.log10(R() + 1e-7) / .51); // N(<m) ∝ 10^(0.51m)
      const bv = R(), k = bv < .22 ? [.68, .79, 1] : bv < .55 ? [.88, .93, 1] : bv < .78 ? [1, .96, .88] : bv < .93 ? [1, .84, .64] : [1, .7, .45];
      c.setRGB(...k); const f = Math.pow(10, -.4 * mag); col.set([c.r, c.g, c.b, f], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
    stars = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...su, uStarRot: domeU.uStarRot, uStar: domeU.uStar, uTime: U.uTime, uPx: { value: 1 }, uMD: uE.md }, defines: { FARZ: rev() ? '0.00000001' : '.9999999' },
      vertexShader: /* glsl */`attribute vec4 aCol; varying vec3 vC; uniform float uStar, uTime, uPx; uniform mat3 uStarRot; uniform vec3 uMD; uniform sampler2D tCA, tCB; uniform float uBlend, uAgeA, uAgeB; uniform vec2 uCW; ${SKY_MAP_GLSL}
        void main(){ vec3 d = transpose(uStarRot) * position; vec4 v = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.); gl_Position = vec4(v.xy, v.w * FARZ, v.w);
          if (d.y < .003) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vC = vec3(0.); return; }
          float X = 1. / (d.y + .05); vec3 ex = exp(-vec3(.09, .14, .24) * X);
          float T = mix(textureLod(tCA, skyUV(d), 0.).b, textureLod(tCB, skyUV(d), 0.).b, uBlend);
          float ph = dot(position, vec3(713.1, 391.7, 937.3)); float tw = 1. + (.12 + .5 * smoothstep(.5, .0, d.y)) * (sin(uTime * 9.1 + ph) * .5 + sin(uTime * 15.7 + ph * 1.7) * .35 + sin(uTime * 4.3 + ph * 2.3) * .3);
          float f = aCol.a * uStar, s = clamp(1.35 + .42 * log2(1. + f * 90.), 1.7, 5.5);
          gl_PointSize = s * uPx * 1.35; vC = aCol.rgb * ex * T * T * max(tw, .1) * min(f * 150. / (s * s), 24.) ; vC += vec3(tw - 1.) * vec3(.3, 0., -.3) * vC; }`,
      fragmentShader: /* glsl */`varying vec3 vC; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; gl_FragColor = vec4(max(vC, 0.) * (exp(-r * 5.) - .0067), 0.); }` }));
    stars.frustumCulled = false; stars.renderOrder = -100; stars.visible = false; group.add(stars);
  }

  // ---------- 主光 ----------
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true;
  const SM = shadowSize || [1024, 2048, 4096][quality] || 4096, EXT0 = 16; let EXT = EXT0; sun.shadow.mapSize.set(SM, SM);
  Object.assign(sun.shadow.camera, { left: -EXT, right: EXT, top: EXT, bottom: -EXT, near: 1, far: 220 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00012; sun.shadow.normalBias = .014; sun.shadow.radius = quality > 1 ? 2.2 : 1.4;
  group.add(sun, sun.target); scene.add(group);

  // ---------- 时间 ----------
  // 日轨：过 6 时与 18.6 时地平线的大圆，仰角在 16.8 时约 21.7°
  const azS = 22.15 * DEG, inc = 58.5 * DEG, S0 = new THREE.Vector3(Math.sin(azS), 0, Math.cos(azS)), Np = new THREE.Vector3(Math.cos(azS), 0, -Math.sin(azS));
  const azM = -95 * DEG, incM = 43 * DEG, M0 = new THREE.Vector3(Math.sin(azM), 0, Math.cos(azM)), Mp = new THREE.Vector3(Math.cos(azM), 0, -Math.sin(azM));
  const sd = uE.sd.value, md = uE.md.value, c0 = new THREE.Color(), c1 = new THREE.Color(), c2 = new THREE.Color(), H = new THREE.Color(), GL = new THREE.Color(), amb = SKY.uAmb.value;
  let solo = true, envCool = 99;
  let time = 16.8, sunEl = 0, moonEl = 0; const lum = c => c.r * .2126 + c.g * .7152 + c.b * .0722;
  const MOONC = new THREE.Color(.70, .84, 1.12);
  function skyCols(el, E, outH, outG, outZ, outA, add) { // 累加一个光源的地平线/光晕/天顶/环境
    look(3, el, c0); look(4, el, c1); look(5, el, c2); c0.add(c1).add(c2).multiplyScalar(1 / 3).multiply(E); add(outH, c0);
    look(1, el, c1).multiply(E); const w = .75 * Math.pow(Math.max(.0, Math.cos(el * DEG)), 6);
    c1.sub(c0).multiplyScalar(1 / Math.max(w, .3)).multiplyScalar(.8).add(c0); c1.r = Math.max(0, c1.r); c1.g = Math.max(0, c1.g); c1.b = Math.max(0, c1.b); add(outG, c1);
    look(0, el, c1).multiply(E); add(outZ, c1); look(11, el, c1).multiply(E); add(outA, c1); }
  const plus = (a, b) => a.add(b);
  let over = 0; let overE = 0, overT = 0, gale = 0; const setOvercast = (k, s = 0) => { over = k; gale = s; cloudMat.uniforms.uOver.value = k; }; // s：雷暴程度 0..1
  // 天气的帷幕：沙暴、海雾、大雪。c 颜色倾向，b 亮度，k 浓度，sun 直射光剩多少，up 天顶的浓度比例，add 城里灯火映在雾上的橙光
  const veil = { r: 1, g: 1, b: 1, lum: 1, k: 0, sun: 1, up: 1, add: 0 }; let veilE = 0; const setVeil = v => { Object.assign(veil, v); if (Math.abs(veil.k - veilE) > .06) { veilE = veil.k; envWant = true; } };
  let nightCloud = 1; const setNightCloud = v => { nightCloud = v; }; // 夜里云的亮度倍率，默认 1
  let city = false; const useCityMood = v => { city = v; }; // 喙湾的光线分级：暮色去洋红、路灯早亮、夜间环境光下限。默认关闭，《离地速度》不用
  const tone = (c, r, g, b, k) => { const l = lum(c); c.r = lerp(c.r, l * r, k); c.g = lerp(c.g, l * g, k); c.b = lerp(c.b, l * b, k); };
  function setTime(h) {
    time = ((h % 24) + 24) % 24;
    const a = PI * (18.6 - time) / 12.6; // 距日落的弧
    sd.copy(S0).multiplyScalar(Math.cos(a)).addScaledVector(Np, Math.sin(a) * Math.cos(inc)); sd.y = Math.sin(a) * Math.sin(inc); 
    // 夜间弧长略长，保持连续
    if (time > 18.6 || time < 6) { const n = time > 18.6 ? time - 18.6 : time + 5.4, b = PI * n / 11.4; sd.copy(S0).multiplyScalar(Math.cos(b)).addScaledVector(Np, -Math.sin(b) * Math.cos(inc)); sd.y = -Math.sin(b) * Math.sin(inc); }
    sd.normalize(); sunEl = Math.asin(sd.y) / DEG;
    const hm = (time - 18.0 + 24) % 24, am = PI * hm / 12.4; md.copy(M0).multiplyScalar(Math.cos(am)).addScaledVector(Mp, Math.sin(am) * Math.cos(incM)); md.y = Math.sin(am) * Math.sin(incM); md.normalize(); moonEl = Math.asin(clamp(md.y, -1, 1)) / DEG;
    // 眼睛的适应：白天 1，日落后逐渐开大
    const Y = Math.max(1e-7, lum(look(6, sunEl, c0)) * (.35 + .65 * Math.max(0, sd.y)) + lum(look(11, sunEl, c1)) * PI), expo = clamp(Math.pow(.4 / Y, .42), .84, 40) * (1 + 1.6 * smooth(0, -5, sunEl) + 5 * smooth(-4, -9, sunEl));
    const sunE = E0 * expo * smooth(-17, -10, sunEl), night = smooth(-1.5, -11, sunEl);
    uE.sun.value.setRGB(sunE, sunE * .985, sunE * .96);
    const mE = .68 * smooth(-6.5, -10.5, sunEl) * smooth(-1, 6, moonEl);
    uE.moon.value.copy(MOONC).multiplyScalar(mE * .8);
    uE.glow.value.setRGB(.0011, .0019, .0034).multiplyScalar(night);
    const useMoon = sunEl < -6.5;
    U.uSunDir.value.copy(useMoon ? md : sd); U.uNight.value = night;
    // 直射光
    if (useMoon) { look(6, moonEl, c0); U.uSunColor.value.copy(MOONC).multiplyScalar(mE).multiply(c0); } else look(6, sunEl, U.uSunColor.value).multiply(uE.sun.value);
    const uc = U.uSunColor.value, mx = Math.max(uc.r, uc.g, uc.b); sun.intensity = mx; if (mx > 0) sun.color.copy(uc).multiplyScalar(1 / mx); else sun.color.setRGB(1, 1, 1); sun.visible = true;
    // 天空色
    const Z = U.uSkyZenith.value; H.setRGB(0, 0, 0); GL.setRGB(0, 0, 0); Z.setRGB(0, 0, 0); amb.setRGB(0, 0, 0);
    skyCols(sunEl, uE.sun.value, H, GL, Z, amb, plus);
    const Gs = GL.clone(), Hs = H.clone(); 
    skyCols(moonEl, uE.moon.value, H, GL, Z, amb, plus);
    const ag = uE.glow.value; H.r += ag.r * 2.5; H.g += ag.g * 2.5; H.b += ag.b * 2.5; Z.add(ag); amb.add(ag);
    U.uSkyHorizon.value.copy(H);
    // 光晕：切换日月时先收拢到地平线色
    if (useMoon) { const k = smooth(-6.5, -11, sunEl); GL.sub(Gs).add(Hs); U.uSunGlow.value.copy(H).lerp(GL, k); } else { const k = smooth(-6.5, -3, sunEl); U.uSunGlow.value.copy(H).lerp(Gs, k); }
    // 云受光
    if (useMoon) { uc.multiplyScalar(.62); su.uCloudSun.value.copy(uc); su.uCirSun.value.copy(uc); } else { look(7, sunEl, su.uCloudSun.value).lerp(look(6, sunEl, c1), .4 * smooth(-1, 2, sunEl)).multiply(uE.sun.value); look(8, sunEl, su.uCirSun.value).multiply(uE.sun.value); }
    look(9, sunEl, c0).multiply(uE.sun.value); look(9, moonEl, c1).multiply(uE.moon.value); c0.add(c1).add(ag); 
    su.uCloudAmb.value.copy(amb).lerp(c0, .35).multiplyScalar(.92); su.uCloudAmb.value.r += uc.r * .012 * Math.max(0, U.uSunDir.value.y); su.uCloudAmb.value.g += uc.g * .013 * Math.max(0, U.uSunDir.value.y); su.uCloudAmb.value.b += uc.b * .012 * Math.max(0, U.uSunDir.value.y);
    if (city) { // 直射光由血红改橙粉，散射与雾由洋红改蓝紫；天幕本身不动
      const tw = smooth(11, 3.5, sunEl) * smooth(-11, -6.5, sunEl), l0 = lum(uc), k1 = useMoon ? 0 : .62 * tw; if (k1 > 0) { tone(uc, 1.72, .86, .48, k1); const m = Math.max(uc.r, uc.g, uc.b); if (l0 > 0 && m > 0) { sun.intensity = m; sun.color.copy(uc).multiplyScalar(1 / m); } }
      tone(U.uSkyHorizon.value, 1.05, .95, 1.17, .58 * tw); tone(U.uSunGlow.value, 1.5, .9, .7, .35 * tw); tone(Z, .86, .97, 1.36, .5 * tw); tone(amb, .88, .97, 1.32, .62 * tw); envMat.uniforms.uTwi.value = .9 * tw;
      const nf = smooth(0, -8, sunEl); envMat.uniforms.uFill.value.setRGB(.0088 * nf, .0155 * nf, .029 * nf); amb.r += .003 * nf; amb.g += .005 * nf; amb.b += .009 * nf; U.uNight.value = Math.max(night, .5 * smooth(2.6, -1.4, sunEl)); }
    if (Math.abs(over - overE) > .06) { overE = over; envWant = true; }
    const deck = smooth(.6, .9, over); su.uDeck.value = deck; if (deck > 0) { const L = lum(amb) * lerp(3.4, 2.1, gale) + .0035; su.uDeckCol.value.setRGB(L * .93, L * 1.0, L * 1.10); }
    if (over > 0) { const k = Math.max(.15, 1 - .90 * over) * (1 - .2 * gale), ln = lum(U.uSkyHorizon.value) * (1 - .42 * over), zn = lum(Z) * (1 - .1 * over); uc.multiplyScalar(k); sun.intensity *= k; su.uCloudSun.value.multiplyScalar(1 - .72 * over); su.uCloudAmb.value.multiplyScalar(1 - .35 * over); c1.setRGB(ln * .93, ln, ln * 1.08); U.uSkyHorizon.value.lerp(c1, over * .9); c1.setRGB(zn * .85, zn, zn * 1.15); Z.lerp(c1, over * .8); if (deck > 0) { const D = su.uDeckCol.value; U.uSkyHorizon.value.lerp(c1.copy(D).multiplyScalar(.92), deck); Z.lerp(c1.copy(D).multiplyScalar(.8), deck); amb.lerp(c1.copy(D).multiplyScalar(.85), deck); } U.uSunGlow.value.lerp(U.uSkyHorizon.value, over); }
    su.uCirAmb.value.copy(amb);
    if (nightCloud !== 1) { const q = lerp(1, nightCloud, smooth(-2, -9, sunEl)); su.uCloudSun.value.multiplyScalar(q); su.uCloudAmb.value.multiplyScalar(q); su.uCirSun.value.multiplyScalar(q); su.uCirAmb.value.multiplyScalar(q); }
    { const k = veil.k, V = su.uVeil.value; V.w = k; su.uVeilUp.value = veil.up; if (k > 0) { const L = (lum(uc) / Math.max(.15, 1 - .9 * over) * Math.max(0, U.uSunDir.value.y) / PI + lum(amb)) * veil.lum; V.set(L * veil.r + veil.add, L * veil.g + veil.add * .62, L * veil.b + veil.add * .34, k); c1.setRGB(V.x, V.y, V.z); U.uSkyHorizon.value.lerp(c1, k); U.uSunGlow.value.lerp(c0.copy(c1).multiplyScalar(1.5), k); Z.lerp(c1, k * .8); amb.lerp(c0.copy(c1).multiplyScalar(.9), k * .8); const q = lerp(1, veil.sun, k); sun.intensity *= q; uc.multiplyScalar(q); if (mx > 0) { sun.color.r *= lerp(1, veil.r, k); sun.color.g *= lerp(1, veil.g, k); sun.color.b *= lerp(1, veil.b, k); } } }
    // 日月盘
    if (sunEl > -1.2) { look(6, Math.max(sunEl, .25), domeU.uSunDisc.value); const g = domeU.uSunDisc.value; domeU.uAureole.value.copy(g).multiplyScalar(E0 * expo * smooth(-1.2, .5, sunEl)); g.multiplyScalar(E0 * expo * 15); g.r = Math.min(g.r, 160); g.g = Math.min(g.g, 160); g.b = Math.min(g.b, 160); } else domeU.uSunDisc.value.setRGB(0, 0, 0); if (veil.k > 0) { const D = domeU.uSunDisc.value; D.r *= lerp(1, veil.r, veil.k); D.g *= lerp(1, veil.g * veil.g, veil.k); D.b *= lerp(1, veil.b * veil.b, veil.k); }
    look(6, Math.max(moonEl, .5), domeU.uMoonDisc.value).multiplyScalar(6.5 * smooth(-3, -9, sunEl) * smooth(-1.5, 0, moonEl));
    domeU.uStar.value = smooth(-5, -13, sunEl) * (1 - deck) * (1 - veil.k); stars.visible = domeU.uStar.value > 0;
    // 星空绕天极（朝 -z 仰角 38°）旋转，再倾到银道面
    { const ax = new THREE.Vector3(0, Math.sin(38 * DEG), -Math.cos(38 * DEG)), q = new THREE.Quaternion().setFromAxisAngle(ax, -(time - 22 + (time < 12 ? 24 : 0)) * 15 * DEG);
      const gq = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.12, .45, -.62)); const m4 = new THREE.Matrix4().makeRotationFromQuaternion(gq.multiply(q)); starRot.setFromMatrix4(m4); }
    // 环境图地面
    const gE = c0.copy(uc).multiplyScalar(Math.max(0, U.uSunDir.value.y) / PI).add(amb);
    envMat.uniforms.uGround.value.copy(gE).multiply(c1.setRGB(.085, .10, .075)); envMat.uniforms.uSea.value.copy(gE).multiply(c1.setRGB(.05, .08, .10)).add(c1.copy(H).multiplyScalar(.12));
    scene.environmentIntensity = 1 + 1.1 * smooth(0, -6, sunEl); // 夜里给环境光留一点可读性
    skyDirty = true; if (Math.abs(sunEl - envEl) > .45) envWant = true; if (Math.abs(sunEl - envEl) > 5) envCool = 99;
  }

  // ---------- 云烘焙 ----------
  let clock = 0;
  function bakeStrips(n) {
    for (; n > 0; n--) {
      if (strip === 0) { tC = clock; buildL.copy(U.uSunDir.value); cloudMat.uniforms.uL.value.copy(buildL); cloudMat.uniforms.uOff.value.copy(WIND).multiplyScalar(tC); }
      const w = CW / STRIPS; cC.scissorTest = true; cC.scissor.set(strip * w, 0, w, CH); pass.run(cloudMat, cC); cC.scissorTest = false;
      if (++strip >= STRIPS) { strip = 0; const o = cA; cA = cB; tA = tB; cB = cC; tB = tC; cC = o; bakedL.copy(buildL); envAge += 1000 / 8; return true; }
    }
    return false;
  }
  let texel = 2 * EXT / SM; const lx = new THREE.Vector3(), ly = new THREE.Vector3(), lz = new THREE.Vector3(), fp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), sz = new THREE.Vector2();
  function refreshEnv() { pass.run(envMat, rtEnv); envRT = pmrem.fromEquirectangular(rtEnv.texture, envRT); scene.environment = envRT.texture; envEl = sunEl; envAge = 0; envWant = false; api.envDirty = false; }

  let beat = 0; function update(dt, camera, focus) {
    clock += dt;
    if (skyDirty) { pass.run(skyMat, rtSky); skyDirty = false; panoAge = 99; }
    // 云：光向变化越大补得越快；突变时整圈重算
    const turn = Math.acos(clamp(bakedL.dot(U.uSunDir.value), -1, 1)) / DEG;
    const jump = Math.acos(clamp(lastSD.dot(sd), -1, 1)) / DEG; lastSD.copy(sd);
    if (first || jump > 6) { strip = 0; bakeStrips(STRIPS); solo = true; panoAge = 99; }
    else if (turn > 12) { // 日月交接：此刻直射为 0，几帧内换好光向即可
      if (strip && buildL.dot(U.uSunDir.value) < .98) strip = 0; if (bakeStrips(12)) { solo = true; panoAge = 99; } }
    else { fast = turn > 3 ? 5 : turn > 1 ? 2 : 1; if (!(stagger && fast === 1 && ++beat & 1) && bakeStrips(fast)) solo = false; }
    su.tCA.value = solo ? cB.texture : cA.texture; su.tCB.value = cB.texture; su.uAgeA.value = solo ? clock - tB : clock - tA; su.uAgeB.value = clock - tB;
    su.uBlend.value = solo ? 1 : smooth(0, 1, strip / STRIPS); su.uCirT.value = clock * .016;
    if (++panoAge >= (stagger ? 4 : 3) && !(stagger && fast === 1 && panoAge < 9 && !(beat & 1)) || first) { pass.run(panoMat, rtPano); panoAge = 0; }
    envAge += dt; api.envDirty = envWant; envCool += 1;
    if (first || envWant && envCool > 9 || envAge > 1000) { refreshEnv(); envCool = 0; }
    first = false;
    // 阴影相机按纹素对齐
    lz.copy(U.uSunDir.value); lx.crossVectors(up, lz).normalize(); ly.crossVectors(lz, lx);
    const f = focus || camera.position; const a = Math.round(f.dot(lx) / texel) * texel, b = Math.round(f.dot(ly) / texel) * texel, c = f.dot(lz);
    fp.set(0, 0, 0).addScaledVector(lx, a).addScaledVector(ly, b).addScaledVector(lz, c);
    sun.target.position.copy(fp); sun.position.copy(fp).addScaledVector(lz, 110); sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    if (stars.visible) { const rt = renderer.getRenderTarget(); renderer.getDrawingBufferSize(sz); stars.material.uniforms.uPx.value = (rt ? rt.height : sz.y) / 1080; }
  }
  
  const setExtent = e => { if (e === EXT) return; EXT = e; texel = 2 * EXT / SM; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e }); sun.shadow.camera.updateProjectionMatrix(); const k = e / EXT0; sun.shadow.bias = -.00012 * Math.sqrt(k); sun.shadow.normalBias = .014 * k; sun.shadow.radius = (quality > 1 ? 2.2 : 1.4) / Math.sqrt(k); };
  const api = { group, sun, setExtent, setOvercast, setVeil, setNightCloud, useCityMood, setTime, get time() { return time; }, get sunElevation() { return sunEl; }, update, envDirty: true, uniforms: su, ambient: amb, debug: { table, look, uE } };
  setTime(16.8);
  return api;
}
