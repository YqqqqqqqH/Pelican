// 后期：MSAA HDR → 环境遮蔽 + 运动模糊 → 景深 → 泛光 → AgX 合成
import * as THREE from 'three';
import { U } from './common.js';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// quality 不给就和从前一样：4 倍 MSAA。0 档不用 MSAA，改在最后做一次 FXAA；1 档 2 倍
export function createPost(renderer, camera, { quality = 2 } = {}) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sc = new THREE.Scene(); quad.frustumCulled = false; sc.add(quad);
  const HF = THREE.HalfFloatType, rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
  const main = rt({ depthBuffer: true, samples: [0, 2, 4][quality] ?? 4 }); main.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
  const ao = rt({ format: THREE.RedFormat, type: THREE.UnsignedByteType }), a = rt(), b = rt(), N = 6, down = [], upR = []; for (let i = 0; i < N; i++) { down.push(rt()); upR.push(rt()); }
  const shared = { tD: { value: main.depthTexture }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uNear: { value: .1 }, uFar: { value: 1 }, uRes: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() },
    uRiderInv: { value: new THREE.Matrix4() }, uRiderDelta: { value: new THREE.Matrix4() }, uFrame: { value: 0 }, uAOk: { value: 1 }, uOwn: { value: new THREE.Vector4(0, .82, .4, 3.4) } };
  const COMMON = `varying vec2 vUv; uniform sampler2D tD; uniform mat4 uInvVP, uPrevVP, uRiderInv, uRiderDelta; uniform vec4 uOwn; uniform float uNear, uFar, uFrame; uniform vec2 uRes, uProj;
    float linZ(vec2 u){ float d = texture2D(tD, u).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
  const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }); // 建好就让驱动开始编
  const precompile = l => { for (const m of l) { quad.material = m; renderer.compile(sc, cam); } };
  const mAO = M(COMMON + `
    vec3 vp(vec2 u){ float z = linZ(u); return vec3((u * 2. - 1.) * uProj * z, z); }
    void main(){ vec3 p = vp(vUv); if (p.z > 45.) { gl_FragColor = vec4(1.); return; } vec2 e = 1.5 / uRes; vec3 r = vp(vUv + vec2(e.x,0.)), l = vp(vUv - vec2(e.x,0.)), t = vp(vUv + vec2(0.,e.y)), d = vp(vUv - vec2(0.,e.y));
      bool xl = vUv.x - e.x < 0., xr = vUv.x + e.x > 1., yb = vUv.y - e.y < 0., yt = vUv.y + e.y > 1.; vec3 dx = xl || !xr && abs(r.z - p.z) < abs(l.z - p.z) ? r - p : p - l, dy = yb || !yt && abs(t.z - p.z) < abs(d.z - p.z) ? t - p : p - d; vec3 n = normalize(cross(dx, dy)); if (n.z > 0.) n = -n;
      float occ = 0., rad = .30, a0 = ign(gl_FragCoord.xy + uFrame * 0.) * 6.283; for (int i = 0; i < 14; i++) { float f = (float(i) + .5) / 14., an = a0 + float(i) * 2.39996; vec2 o = vec2(cos(an), sin(an)) * f * rad / (uProj * 2. * p.z); vec2 su = vUv + o; if (su.x < 0. || su.y < 0. || su.x > 1. || su.y > 1.) continue; vec3 s = vp(su) - p; float d2 = dot(s, s); occ += max(dot(n, s) - .008 - .0015 * p.z, 0.) / (d2 + .004) * smoothstep(rad * rad * 2.2, 0., d2) * .06; }
      float k = 1. - clamp(occ * 1.35, 0., .82); gl_FragColor = vec4(mix(k, 1., smoothstep(22., 45., p.z))); }`, { ...shared });
  const mMB = M(COMMON + `uniform sampler2D tC, tA; uniform float uShutter, uAOk;
    void main(){ float d = texture2D(tD, vUv).x; float z = linZ(vUv); vec4 w = uInvVP * vec4(vec3(vUv, d) * 2. - 1., 1.); w /= w.w;
      vec4 lr = uRiderInv * w; vec3 q = (lr.xyz - uOwn.xyz); bool own = dot(q, q) < uOwn.w && lr.y > .012; vec4 pw = own ? uRiderDelta * w : w; vec4 pc = uPrevVP * pw; vec2 v = (vUv - (pc.xy / pc.w * .5 + .5)) * uShutter; float L = length(v * uRes); v *= min(1., 42. / max(L, 1e-3));
      vec3 c = texture2D(tC, vUv).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.); float n = 1.; L = min(L, 42.);
      if (L > 1.2) { float j = ign(gl_FragCoord.xy) - .5; for (int i = 0; i < 11; i++) { float f = (float(i) + .5 + j) / 11. - .5; vec2 u = vUv + v * f; float zz = linZ(u); vec4 ww = uInvVP * vec4(vec3(u, texture2D(tD, u).x) * 2. - 1., 1.); ww /= ww.w; vec4 l2 = uRiderInv * ww; vec3 q2 = l2.xyz - uOwn.xyz; bool o2 = dot(q2, q2) < uOwn.w && l2.y > .012; float k = o2 == own ? 1. : 0.; c += min(texture2D(tC, u).rgb, vec3(60.)) * k; n += k; } }
      c /= n; vec2 e = 1. / uRes; float s = 0., wt = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 u = vUv + (vec2(x, y) + .5) * e * 2.; float k = 1. / (.02 * z + abs(linZ(u) - z)); s += texture2D(tA, u).x * k; wt += k; }
      gl_FragColor = vec4(c * mix(1., s / wt, uAOk), 1.); }`, { ...shared, tC: { value: main.texture }, tA: { value: ao.texture }, uShutter: { value: .5 } });
  const mDOF = M(COMMON + `uniform sampler2D tC; uniform float uFocus, uAper; float coc(float z){ return clamp(uAper * (z - uFocus) / z, -1., 1.) * uRes.y * .016; }
    void main(){ float z = linZ(vUv), c0 = coc(z); vec3 c = texture2D(tC, vUv).rgb; float n = 1.; float R = uRes.y * .016 * min(1., uAper * 1.2); float a0 = ign(gl_FragCoord.xy) * 6.283;
      if (R > .8) for (int i = 0; i < 60; i++) { float r = sqrt((float(i) + .5) / 60.) * R, an = a0 + float(i) * 2.39996; vec2 u = vUv + vec2(cos(an), sin(an)) * r / uRes; float zz = linZ(u), cc = coc(zz); float lim = zz > z ? min(abs(cc), abs(c0) * 1.6) : abs(cc); float k = smoothstep(r - 1., r + 1., lim); vec3 q = min(texture2D(tC, u).rgb, vec3(12.)); c += q * k; n += k; }
      gl_FragColor = vec4(c / n, 1.); }`, { ...shared, tC: { value: a.texture }, uFocus: { value: 4 }, uAper: { value: 0 } });
  const mDn = M(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst; vec3 s(vec2 o){ vec3 c = texture2D(tC, vUv + o * uPx).rgb; if (uFirst > .5) { c = min(c, vec3(80.)); float l = max(c.r, max(c.g, c.b)); c /= 1. + l * .035; } return c; }
    void main(){ vec3 c = s(vec2(0.)) * .125 + (s(vec2(-2,2)) + s(vec2(2,2)) + s(vec2(-2,-2)) + s(vec2(2,-2))) * .03125 + (s(vec2(0,2)) + s(vec2(-2,0)) + s(vec2(2,0)) + s(vec2(0,-2))) * .0625 + (s(vec2(-1,1)) + s(vec2(1,1)) + s(vec2(-1,-1)) + s(vec2(1,-1))) * .125; gl_FragColor = vec4(max(c, 0.), 1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const mUp = M(`varying vec2 vUv; uniform sampler2D tC, tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tC, vUv + vec2(x, y) * uPx).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.; gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, c, uK), 1.); }`, { tC: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: .62 } });
  const mOut = M(COMMON + `uniform sampler2D tC, tB; uniform float uExp, uTimeS, uFade, uBloom; uniform vec2 uSun; uniform vec3 uSunC; uniform float uNightP;
    #include <tonemapping_pars_fragment>
    void main(){ vec2 c0 = vUv - .5; float r2 = dot(c0, c0); vec2 ca = c0 * r2 * .0045; vec3 c = vec3(texture2D(tC, vUv + ca).r, texture2D(tC, vUv).g, texture2D(tC, vUv - ca).b);
      vec3 bl = texture2D(tB, vUv).rgb; c = mix(c, bl, uBloom);
      if (uSunC.x + uSunC.y > 0.) { float s = 0.; vec2 d = (uSun - vUv) / 28.; vec2 u = vUv + d * ign(gl_FragCoord.xy); for (int i = 0; i < 28; i++) { u += d; s += step(.99999, texture2D(tD, clamp(u, .001, .999)).x) * step(abs(u.x - .5), .5) * step(abs(u.y - .5), .5); } float a = length((uSun - vUv) * vec2(uRes.x / uRes.y, 1.)); c += uSunC * (s / 28.) * exp(-a * 3.4) * .10; }
      c *= uExp * (1. - r2 * .52); c = AgXToneMapping(c); c = max(c, 0.);
      float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, 1.32), 0.); c = pow(c, vec3(1.10)) * 1.06; c = mix(c, c * vec3(1.015, 1., .985), .6);
      c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)); float g = ign(gl_FragCoord.xy + mod(uTimeS * 61., 97.) * 5.588) - .5; c += g * .018; gl_FragColor = vec4(c * uFade, 1.); }`, { ...shared, tC: { value: null }, tB: { value: upR[0].texture }, uExp: { value: 1 }, toneMappingExposure: { value: 1 }, uTimeS: { value: 0 }, uFade: { value: 1 }, uBloom: { value: .075 }, uSun: { value: new THREE.Vector2() }, uSunC: { value: new THREE.Vector3() }, uNightP: U.uNight });
  const ldr = quality === 0 ? rt({ type: THREE.UnsignedByteType }) : null, mFX = ldr && M(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; float L(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    void main(){ vec3 m = texture2D(tC, vUv).rgb; float a = L(texture2D(tC, vUv + vec2(-.5, -.5) * uPx).rgb), b = L(texture2D(tC, vUv + vec2(.5, -.5) * uPx).rgb), c = L(texture2D(tC, vUv + vec2(-.5, .5) * uPx).rgb), d = L(texture2D(tC, vUv + vec2(.5, .5) * uPx).rgb), l = L(m), lo = min(l, min(min(a, b), min(c, d))), hi = max(l, max(max(a, b), max(c, d)));
      if (hi - lo < max(.04, hi * .12)) { gl_FragColor = vec4(m, 1.); return; } vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * .03, .008)), -8., 8.) * uPx;
      vec3 p = .5 * (texture2D(tC, vUv - g / 6.).rgb + texture2D(tC, vUv + g / 6.).rgb), q = p * .5 + .25 * (texture2D(tC, vUv - g * .5).rgb + texture2D(tC, vUv + g * .5).rgb); float k = L(q); gl_FragColor = vec4(k < lo || k > hi ? p : q, 1.); }`, { tC: { value: ldr.texture }, uPx: { value: new THREE.Vector2() } });
  precompile([mAO, mMB, mDOF, mDn, mUp, mOut, ...(mFX ? [mFX] : [])]);
  const pass = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(sc, cam); };
  let W = 4, H = 4; const vpM = new THREE.Matrix4(), prevVP = new THREE.Matrix4(), rPrev = new THREE.Matrix4(), v = new THREE.Vector3(); let has = false;
  return { target: main, hook: null, shafts: 1, shared, COMMON, makeMat: M, own: shared.uOwn.value, opts: { ao: true, mb: true, dof: true }, exposure: 1, fade: 1, aperture: 0, focus: 4, shutter: .5,
    setSize(w, h) { W = w; H = h; for (const t of ldr ? [main, a, b, ldr] : [main, a, b]) t.setSize(w, h); ao.setSize(w >> 1, h >> 1); for (let i = 0; i < N; i++) { const x = Math.max(2, w >> (i + 1)), y = Math.max(2, h >> (i + 1)); down[i].setSize(x, y); upR[i].setSize(x, y); } },
    cut() { has = false; }, setSamples(n) { n = Math.min(n, [0, 2, 4][quality] ?? 4); if (n !== main.samples) { main.samples = n; main.dispose(); } }, // 只会往下减
    render(scene, riderMat, dt, dtRef) {
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
      vpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); if (!has) { prevVP.copy(vpM); rPrev.copy(riderMat); has = true; }
      shared.uInvVP.value.copy(vpM).invert(); shared.uPrevVP.value.copy(prevVP); shared.uRiderInv.value.copy(riderMat).invert(); shared.uRiderDelta.value.multiplyMatrices(rPrev, shared.uRiderInv.value); prevVP.copy(vpM); rPrev.copy(riderMat);
      shared.uNear.value = camera.near; shared.uFar.value = camera.far; shared.uRes.value.set(W, H); shared.uProj.value.set(camera.projectionMatrixInverse.elements[0], camera.projectionMatrixInverse.elements[5]);
      if (this.opts.ao) pass(mAO, ao); else { renderer.setRenderTarget(ao); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.setClearColor(0, 1); }
      mMB.uniforms.uShutter.value = this.opts.mb ? this.shutter * Math.min(2, (1 / 60) / Math.max(dt, 1e-3)) : 0; pass(mMB, a); let cur = a;
      if (this.opts.dof && this.aperture > .02) { mDOF.uniforms.uFocus.value = this.focus; mDOF.uniforms.uAper.value = this.aperture; pass(mDOF, b); cur = b; }
      if (this.hook) { const t = cur === a ? b : a; this.hook.uniforms.tC.value = cur.texture; pass(this.hook, t); cur = t; } // 可选的全屏介质（水下）
      let src = cur; for (let i = 0; i < N; i++) { mDn.uniforms.tC.value = src.texture; mDn.uniforms.uPx.value.set(1 / src.width, 1 / src.height); mDn.uniforms.uFirst.value = i ? 0 : 1; pass(mDn, down[i]); src = down[i]; }
      let up = down[N - 1]; for (let i = N - 2; i >= 0; i--) { mUp.uniforms.tC.value = up.texture; mUp.uniforms.tB.value = down[i].texture; mUp.uniforms.uPx.value.set(1 / up.width, 1 / up.height); pass(mUp, upR[i]); up = upR[i]; }
      const o = mOut.uniforms; o.tC.value = cur.texture; o.uExp.value = this.exposure; o.uFade.value = this.fade; o.uTimeS.value = (o.uTimeS.value + .0167) % 100;
      v.copy(U.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera); const facing = v.z < 1 && Math.abs(v.x) < 1.6 && Math.abs(v.y) < 1.6; o.uSun.value.set(v.x * .5 + .5, v.y * .5 + .5); const g = U.uSunGlow.value, k = facing ? (1 - U.uNight.value) * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(v.x), Math.abs(v.y)) - 1) / .6) * this.shafts : 0; o.uSunC.value.set(g.r * k, g.g * k, g.b * k);
      if (mFX) { pass(mOut, ldr); mFX.uniforms.uPx.value.set(1 / W, 1 / H); pass(mFX, null); } else pass(mOut, null);
    } };
}
