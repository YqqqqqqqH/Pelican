// 全局约定：单位 = 米，Y 向上，海平面 y = 0。
// 车/鸟的局部坐标：+Z 前进，+Y 上，+X 是骑手左手边；原点 = 后轮接地点。
import * as THREE from 'three';

// 所有材质共享的 uniform（同一对象引用，改 .value 即全局生效）
export const U = {
  uTime:      { value: 0 },
  uSunDir:    { value: new THREE.Vector3(0.5, 0.4, 0.6).normalize() }, // 指向太阳（夜里指向月亮）
  uSunColor:  { value: new THREE.Color(3.2, 2.7, 2.1) },   // 线性，直射光颜色*强度
  uSkyZenith: { value: new THREE.Color(0.16, 0.34, 0.72) },// 线性，天顶辐亮度
  uSkyHorizon:{ value: new THREE.Color(0.62, 0.74, 0.86) },// 线性，地平线辐亮度（雾色）
  uSunGlow:   { value: new THREE.Color(1.3, 0.95, 0.6) },  // 朝太阳方向的雾内散射色
  uFogDensity:{ value: 0.00085 },
  uFogHeight: { value: 90 },                                // 雾随高度衰减的尺度
  uWind:      { value: new THREE.Vector2(2.2, 1.0) },       // 世界风速 xz, m/s
  uNight:     { value: 0 },                                 // 0 白天 → 1 夜晚
  uRiderPos:  { value: new THREE.Vector3() },               // 骑手世界坐标（草被压弯等）
  // —— 城市（离地速度里保持默认值，不起作用）
  uWet:       { value: 0 },                                 // 路面湿度 0..1
  uRain:      { value: 0 },                                 // 雨强 0..1
  uCityRect:  { value: new THREE.Vector4(480, -500, 1 / 1100, 1 / 1040) }, // tCity/tShade 覆盖范围 x0,z0,1/w,1/h
  uCityOn:    { value: 0 },
  tCity:      { value: null },                              // 俯视夜间照度（街灯+霓虹），RGB 线性
  tShade:     { value: null },                              // 俯视楼影：R=此处低于该高度即在影中，G=遮挡距离
  tFar:       { value: null },                              // 大地形自遮挡：R=低于该高度在影中，G=遮挡距离
  uFarRect:   { value: new THREE.Vector4(0, 0, 1, 1) },
  uFarOn:     { value: 0 },
  uFogBase:   { value: 0 },                                 // 雾层基准海拔
  uFogAir:    { value: 0 },                                 // 不随高度衰减的空气散射（高山的空气透视）
  uDynN:      { value: 0 },                                 // 动态小灯（车灯、警灯），最多 6 盏
  uDynP:      { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },        // xyz, 半径
  uDynC:      { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },        // 颜色*强度
  uDynD:      { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, -1)) }, // 方向, cos半角；w=-1 为点光
};
{ const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; U.tCity.value = t; U.tShade.value = t; U.tFar.value = t; }

// 楼影 cityShade(p) 与夜间照度 cityLight(p, n)。自写 ShaderMaterial 也可直接拼接使用（需要 U 里的 uniform）
export const GLSL_CITY = /* glsl */`
uniform sampler2D tCity, tShade, tFar; uniform vec4 uCityRect, uFarRect; uniform float uCityOn, uFarOn; uniform int uDynN; uniform vec4 uDynP[6], uDynD[6]; uniform vec3 uDynC[6];
float farShade(vec3 p){ if (uFarOn < .5) return 1.; vec2 u = (p.xz + uSunDir.xz * 3. - uFarRect.xy) * uFarRect.zw; if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) return 1.; vec2 h = textureLod(tFar, u, 0.).rg; float w = 1.2 + h.g * .012; return smoothstep(-w, w, p.y + uSunDir.y * 3. - h.r); }
float cityShade(vec3 p){ float f = farShade(p); if (uCityOn < .5 || f <= 0.) return f; vec2 u = (p.xz + uSunDir.xz * 1.2 - uCityRect.xy) * uCityRect.zw; if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) return f;
  vec2 e = uCityRect.zw * .6; float s = 0.; for (int i = 0; i < 4; i++) { vec2 h = textureLod(tShade, u + vec2(i < 2 ? -e.x : e.x, (i & 1) == 0 ? -e.y : e.y), 0.).rg; float w = .25 + h.g * .012; s += smoothstep(-w, w, p.y + uSunDir.y * 1.2 - h.r); } return s * .25 * f; }
vec3 cityLight(vec3 p, vec3 n){ if (uCityOn < .5) return vec3(0.); vec3 c = vec3(0.); vec2 u = (p.xz + n.xz * 1.5 - uCityRect.xy) * uCityRect.zw;
  if (uNight > .01 && all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) c = textureLod(tCity, u, 0.).rgb * uNight * exp(-max(p.y - 4., 0.) / 7.) * (.62 + .38 * n.y);
  for (int i = 0; i < uDynN; i++) { vec3 d = uDynP[i].xyz - p; float l2 = dot(d, d), r = uDynP[i].w; if (l2 > r * r) continue; float l = sqrt(l2); d /= max(l, .01); float a = 1. - l2 / (r * r); float k = a * a / (1. + l2 * .06) * max(dot(n, d) * .85 + .15, 0.);
    if (uDynD[i].w > -.5) k *= smoothstep(uDynD[i].w, mix(uDynD[i].w, 1., .6), dot(-d, uDynD[i].xyz)); c += uDynC[i] * k; } return c; }`;
const SHADE_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= cityShade(vAtmosPos);');

export const GLSL_ATMOS = /* glsl */`
uniform vec3 uSunDir, uSkyHorizon, uSunGlow; uniform float uFogDensity, uFogHeight, uFogBase, uFogAir;
vec3 applyAtmos(vec3 col, vec3 worldPos, vec3 camPos){
  vec3 d = worldPos - camPos; float dist = length(d); vec3 v = d / max(dist, 1e-4);
  float h0 = max(camPos.y - uFogBase, 0.), h1 = max(worldPos.y - uFogBase, 0.);
  float dh = h1 - h0;
  float k = abs(dh) < .5 ? exp(-h0 / uFogHeight)
          : uFogHeight * (exp(-h0 / uFogHeight) - exp(-h1 / uFogHeight)) / dh;
  float T = exp(-(uFogDensity * k + uFogAir) * dist);
  float mu = max(dot(v, uSunDir), 0.);
  vec3 ins = mix(uSkyHorizon, uSunGlow, pow(mu, 6.) * .75);
  return col * T + ins * (1. - T);
}`;

export const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }`;

// 给任意内置材质（Standard/Physical/Lambert/Basic）接上统一的空气透视和共享 uniform。
// hook(shader) 可继续改写 shader。必须用它，不要用 scene.fog。
export function atmosphere(mat, hook, key = '') {
  mat.onBeforeCompile = (s) => {
    for (const k in U) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAtmosPos;\nuniform float uTime; uniform vec2 uWind; uniform vec3 uRiderPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 awp = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            awp = instanceMatrix * awp;
          #endif
          vAtmosPos = (modelMatrix * awp).xyz; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAtmosPos;\nuniform float uTime, uNight; uniform vec3 uSunColor, uSkyZenith;\n' + GLSL_NOISE + GLSL_ATMOS + GLSL_CITY)
      .replace('#include <lights_fragment_begin>', SHADE_LIGHTS)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse += diffuseColor.rgb * RECIPROCAL_PI * cityLight(vAtmosPos, inverseTransformDirection(normal, viewMatrix));')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        gl_FragColor.rgb = applyAtmos(gl_FragColor.rgb, vAtmosPos, cameraPosition);`);
    hook && hook(s);
  };
  const id = key || (hook ? hook.toString() : 'plain');
  mat.customProgramCacheKey = () => 'atmos|' + id;
  return mat;
}

export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 按鹈鹕身材定做的单车几何（米，局部坐标，[x,y,z]）
export const BIKE = {
  wheelR: 0.25,               // 含轮胎外半径
  tyreR: 0.019,
  wheelbase: 0.86,
  rearAxle: [0, 0.25, 0], frontAxle: [0, 0.25, 0.86],
  bb: [0, 0.245, 0.33],       // 中轴
  crank: 0.085,               // 曲柄长
  pedalX: 0.095,              // 踏板中心横向距离（左 +，右 -）
  headAngle: 71 * Math.PI / 180, // 头管与地面夹角
  headTop: [0, 0.66, 0.655],  // 头管上端；转向轴穿过此点，沿 (0,-sin71,+cos71) 向下
  saddle: [0, 0.655, 0.12],   // 坐垫上表面中心
  gripX: 0.235, grip: [0, 0.80, 0.63], // 直行时把套中心（左 +x，右 -x）
  chainring: 34, cog: 11,     // 齿数；链节距 0.0127
};
