// 海岸建筑共用材质：一个 Standard 着色器吃掉全部墙材、玻璃室内视差、图集招牌；另有一份半透明贴花版。
import * as THREE from 'three'; import { atmosphere } from '../common.js'; import { TT, AT, M } from './urban_tex.js';
// aM.x：0..31 墙材层；240 玻璃窗；241 店铺货架；242 无玻璃门厅；243 整面玻璃幕；244 未完工黑洞；250 图集；251 灯
const v4 = r => `vec4(${r.map(v => v.toFixed(5)).join(',')})`;
export function createMats(tex, atlas) {
  const uni = { tUA: { value: tex.A }, tUN: { value: tex.N }, tAt: { value: atlas }, uLit: { value: 0 }, uOcc: { value: new THREE.Vector2(.5, 1) } };
  const mk = (decal) => { const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, transparent: decal, depthWrite: !decal, polygonOffset: decal, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); return atmosphere(m, s => { Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC, aM, aX; varying vec4 vC, vX; varying vec2 vU; flat varying vec4 vM;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vC = aC; vX = aX * .01; vU = uv; vM = aM; if (aM.x > 239.) { float dd = distance((modelMatrix * vec4(position, 1.)).xyz, cameraPosition); transformed += normal * dd * ${decal ? '.0002' : '.00016'}; }`);
    let f = s.fragmentShader.replace('exp(-max(p.y - 4., 0.) / 7.)', 'exp(-max(vX.x - 4., 0.) / 7.)').replace('varying vec3 vAtmosPos;', 'varying vec3 vAtmosPos; varying vec4 vC, vX; varying vec2 vU; flat varying vec4 vM; uniform highp sampler2DArray tUA, tUN; uniform sampler2D tAt; uniform float uLit; uniform vec2 uOcc;');
    f = f.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
      const float TS = ${tex.S.toFixed(1)}; const float TL[${TT.length}] = float[](${TT.map(v => v.toFixed(3)).join(',')}); const vec4 SH[${AT.shelf.length}] = vec4[](${AT.shelf.map(v4).join(',')});
      float bh(float a, float b){ return h21(vec2(a * 1.37 + .5, b * 2.11 + 3.7)); }
      vec3 gR; float gAO, gRough, gGloss; vec3 gN2;
      // 假室内：p 墙面坐标(米)，d 入射方向（z<0 朝里），H 层高
      vec3 room(vec2 p, vec3 d, float H, float s, bool hall, out vec3 lit){ float W = hall ? 2.6 : 3.4, D = hall ? 7. : 3. + 2.5 * bh(s, 4.), cx = floor(p.x / W), id = bh(cx, s); vec3 o = vec3(p.x - cx * W, clamp(p.y, .02, H - .02), 0.);
        vec3 k = vec3((d.x > 0. ? W - o.x : o.x) / max(abs(d.x), 1e-4), (d.y > 0. ? H - o.y : o.y) / max(abs(d.y), 1e-4), D / max(-d.z, 1e-3)); float t = min(k.x, min(k.y, k.z)); vec3 q = o + d * t; float dp = -q.z / D;
        vec3 wl = id < .25 ? vec3(.55, .50, .40) : id < .45 ? vec3(.30, .46, .44) : id < .6 ? vec3(.58, .38, .30) : id < .8 ? vec3(.60, .57, .52) : vec3(.36, .42, .55); vec3 c;
        if (t == k.y) { if (d.y > 0.) c = vec3(.62, .60, .56); else { vec2 g = floor(q.xz * 3.3); c = hall ? mix(vec3(.13, .10, .09), vec3(.45, .40, .34), mod(g.x + g.y, 2.)) : mix(vec3(.24, .13, .08), vec3(.36, .22, .14), bh(floor(q.x * 8.), s)); } }
        else { c = wl; if (q.y < .95 && id > .5) c *= .62; if (t == k.z) { vec2 a = q.xy - vec2(W * (.3 + .4 * id), 0.); if (abs(a.x) < .45 && a.y < 2.05) c = vec3(.16, .10, .07) * (hall ? .3 : 1.); vec2 b = q.xy - vec2(W * fract(id * 7.3), 1.65); if (!hall && abs(b.x) < .34 && abs(b.y) < .25) c = mix(vec3(.5, .2, .12), vec3(.15, .32, .4), step(b.y + b.x * .4, 0.)); } }
        // 家具剪影
        if (!hall) { float zf = D * (.45 + .3 * fract(id * 3.1)), tf = zf / max(-d.z, 1e-3); if (tf < t) { vec2 a = (o + d * tf).xy; float m = W * fract(id * 5.7), wd = .5 + .5 * fract(id * 11.); float hh = abs(a.x - m) < wd ? .5 + .38 * step(.62, abs(a.x - m) / wd) : 0.; if (abs(a.x - m + 1.1) < .22) hh = max(hh, .9 + .7 * fract(id * 17.)); if (a.y < hh) { c = mix(vec3(.30, .10, .08), vec3(.12, .17, .20), fract(id * 23.)); dp = zf / D; q.y = a.y; } } }
        lit = vec3(.35 + .65 * smoothstep(0., H, q.y)) * (1. - .45 * dp); return c; }`);
    f = f.replace('#include <map_fragment>', /* glsl */`
      { vec3 Ng = normalize(vNormal), px = dFdx(vViewPosition), py = dFdy(vViewPosition); vec2 ux = dFdx(vU), uy = dFdy(vU); vec3 V = normalize(vViewPosition); gR = vec3(0.); gAO = 1.; gGloss = 0.; gN2 = Ng; gRough = .9; float sd = vM.w; int L = int(vM.x + .5);
        float dist = length(vViewPosition), aow = 1.;
        // 切线标架（vViewPosition = -视空间位置）
        vec3 r1 = cross(py, Ng), r2 = cross(Ng, px); vec3 T = -(r1 * ux.x + r2 * uy.x), B = -(r1 * ux.y + r2 * uy.y); float im = 1. / sqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); T *= im; B *= im; if (!gl_FrontFacing) { }
        vec3 wn = inverseTransformDirection(Ng, viewMatrix); vec3 tint = vC.rgb * vC.rgb; vec3 col = tint;
        #ifndef DECAL
        if (L < 32) { float tl = TL[L]; vec2 of = vec2(fract(sd * .618), fract(sd * .317)) * vec2(7., 3.), su = vU + of; vec4 a = textureGrad(tUA, vec3(su / tl, vM.x), ux / tl, uy / tl), n = vec4(.5, .5, .5, .9);
          float lz = log2(max(length(ux), length(uy)) * TS + 1e-6); bool nr = dist < 120.; if (nr) n = textureLod(tUN, vec3(su / tl, vM.x), lz - log2(tl) - .6); vec4 z1 = textureLod(tUA, vec3(su / 9., 20.), lz - 3.17), z2 = nr ? textureLod(tUA, vec3(su.yx / 2.3 + .37, 20.), lz - 1.2) : z1.gbra; float hb = vX.x > 60. ? vX.x - 100. : vX.x, w = vC.a; col = a.rgb * a.rgb * tint; gRough = a.a; vec2 nm = n.xy * 2. - 1.; gAO = n.a; float vert = 1. - abs(wn.y), big = z1.b * .6 + z1.r * .4;
          if (L == 11) { float k = smoothstep(.1, .7, w); col = mix(tint * .78, col, k); gRough = mix(.42, gRough, k); } col *= .84 + .32 * z1.b; // 日晒深浅
          if (vM.y < 254.) { // 剥落：漆 → 旧漆/白灰 → 底材
            float m = z1.r * .46 + z2.r * .30 + z2.g * .16 + z1.a * .08; float lo = textureLod(tUA, vec3(vU.yx / 33. + sd * .13, 20.), max(lz - 5., 0.)).b; w *= smoothstep(.12, .75, lo + (vC.a - .5) * .5); float base = exp(-max(hb, 0.) / .5); float th = .98 - w * .40 - base * .42 * w; float d1 = smoothstep(th - .045 - .05 * z2.a, th - .035 - .05 * z2.a, m), d2 = smoothstep(th, th + .012, m);
            vec3 old = mix(vec3(.52, .47, .39), mix(vec3(dot(tint, vec3(.33))), tint, .4) * 1.1 + .08, .45); col = mix(col, old * a.rgb * a.rgb * (.85 + .3 * z2.g), d1); 
            if (d2 > .01) { float ul = TL[int(vM.y + .5)]; vec4 c2 = textureGrad(tUA, vec3(su / ul, vM.y), ux / ul, uy / ul), n2 = nr ? textureLod(tUN, vec3(su / ul, vM.y), lz - log2(ul) - .6) : n; col = mix(col, c2.rgb * c2.rgb, d2); nm = mix(nm, n2.xy * 2. - 1., d2); gRough = mix(gRough, c2.a, d2); gAO = mix(gAO, n2.a * .92, d2); }
            float lip = smoothstep(th - .018, th, m) * (1. - smoothstep(th + .012, th + .035, m)); col *= 1. - .5 * lip * vert; // 掉灰边缘的厚度阴影
            float salt = base * smoothstep(.45, .75, z2.b + z1.g * .4) * w; col = mix(col, vec3(.60, .56, .49), salt * .4 * vert); }
          // 灰尘：水平面厚，墙根溅土，檐下留净
          vec3 dust = vec3(.40, .325, .235) * (.85 + .3 * z2.g); float up = smoothstep(.35, .9, wn.y); float du = up * (.12 + .5 * z1.r) * (L == 8 || L >= 12 && L <= 13 ? .35 : 1.) + vert * (.34 * exp(-max(hb, 0.) / .28) + .16 * smoothstep(.45, .8, z1.b) * w + .05); if (L == 10) du *= .4; if (L == 19) du *= .5; col = mix(col, dust, clamp(du, 0., .8)); gRough = mix(gRough, .95, clamp(du * 1.3, 0., 1.));
          if (vert > .5) { float run = z1.g * smoothstep(1.2, 0., vX.y); col *= 1. - .22 * run * w; }
          col = mix(vec3(dot(col, vec3(.3, .6, .1))), col, .84); float fd = smoothstep(260., 60., dist); gN2 = normalize(T * nm.x * 1.25 * fd + B * nm.y * 1.25 * fd + Ng * sqrt(max(.05, 1. - dot(nm, nm))));
          aow = vM.z / 255.; if (vert > .5) aow *= mix(.62, 1., smoothstep(0., 1.1, hb)) * mix(.62, 1., smoothstep(-.02, .7, vX.y)) * mix(.74, 1., smoothstep(0., 13., hb)); gAO *= aow; col *= mix(1., gAO, .35); }
        else if (L < 249) { // 玻璃与室内
          vec2 hs = vM.yz / 40., lp = vX.zw; vec3 r = vec3(dot(-V, T), dot(-V, B), dot(-V, Ng)); r.z = min(r.z, -.04); r = normalize(r); int pt = int(vC.a * 255. + .5); bool far = pt >= 128, gri = (pt & 64) > 0; pt &= 63; /* 64 位：铁栅压暗 */ vec2 p = vU, q = lp; vec3 refl = vec3(0.); float rev = 0.;
          float px1 = fwidth(lp.x) + fwidth(lp.y);
          if (far) { vec2 o = r.xy / -r.z * .16; q += o; p += o; vec2 e = abs(q) - hs; rev = step(0., max(e.x, e.y)); }
          float s = sd, top = vU.y - lp.y + hs.y, H = max(2.65, top + .3); float rm = bh(floor(p.x / 3.4) + s * 3.1, s);
          float bar = 0.; vec2 aq = abs(q); { vec2 e = hs - aq; float fw = pt == 0 ? 0. : .05; bar = 1. - smoothstep(fw - px1 * .5, fw + px1 * .5, min(e.x, e.y)); float ln = 9.;
            if (pt == 1) ln = min(abs(q.x), abs(q.y - hs.y * .42)) - .01; else if (pt == 2) ln = abs(fract(q.x / max(.7, hs.x * .667) + .5) - .5) * max(.7, hs.x * .667) - .008; else if (pt == 3) { vec2 g = abs(fract((q + hs) / vec2(.42, .36)) - .5) * vec2(.42, .36); ln = min(.21 - g.x, .18 - g.y); } else if (pt == 4) { ln = min(abs(q.x), min(abs(fract((q.y + hs.y) / .55) - .5) * .55, 9.)); } else if (pt == 5) ln = min(abs(fract(q.x / 1.35) - .5) * 1.35, abs(q.y + hs.y * .55)); else if (pt == 6) { vec2 g = abs(fract(vec2(q.x + q.y, q.x - q.y) / .085) - .5) * .085; ln = min(g.x, g.y) - .006; }
            float lw = pt == 6 ? .004 : pt == 1 || pt == 4 ? .032 : .018; bar = max(bar, (1. - smoothstep(lw - px1 * .5, lw + px1 * .5, ln)) * min(1., lw * 2.4 / max(px1, .001) + .35)); if (pt == 0) bar = 0.; }
          vec3 lit; bool hall = L == 242; vec3 c; float ev = uLit; float on = step(bh(rm * 91., s + 7.), uOcc.x * (.45 + 1.1 * bh(vC.g * 91., 3.))) * ev;
          if (L == 241) { float z = .9; vec2 o = p + r.xy / -r.z * z; vec4 rc = SH[int(mod(floor(o.x / 2.2) + s, ${AT.shelf.length}.))]; vec2 t = vec2(fract(o.x / 2.2), clamp(o.y / 2.3, 0.01, .99)); vec2 at = mix(rc.xy, rc.zw, t); c = o.y > 2.3 ? vec3(.36, .35, .32) : textureLod(tAt, at, clamp(log2(px1 * 130.), 0., 6.)).rgb; lit = vec3(1.); on = step(bh(s, 5.), uOcc.y) * ev; gR = c * (uSkyHorizon * .16 * (1. - .4 * step(2.3, o.y)) + vec3(1., .86, .62) * .55 * on); gRough = .9; col = vec3(.02); }
          else if (L == 243) { float cw = 1.45, fh = 3.; vec2 g = vec2(abs(fract(p.x / cw) - .5) * cw, fract(p.y / fh) * fh); vec2 id = vec2(floor(p.x / cw), floor(p.y / fh)); float mu = 1. - smoothstep(.028, .028 + px1, cw * .5 - g.x); mu = max(mu, 1. - smoothstep(.03, .03 + px1, g.y)); float sp = step(g.y, .75); on = step(bh(id.x * .31 + s, id.y + s), uOcc.x * .8) * ev; c = room(vec2(p.x, g.y), r, 2.9, s + id.y, false, lit); gR = mix(c * lit, vec3(.05, .06, .07), sp) * (uSkyHorizon * .07 + vec3(1.1, .95, .75) * .5 * on * (1. - sp)) * (1. - mu); col = mix(tint * .10, vec3(.32), mu); gRough = mix(.04 + .02 * bh(id.x, id.y), .5, mu); gGloss = (1. - mu); gN2 = normalize(Ng + (T * (bh(id.x, id.y + s) - .5) + B * (bh(id.y, id.x) - .5)) * .022 * (1. - mu)); }
          else { c = room(vec2(p.x, clamp(p.y, .03, H - .03)), r, H, s, hall, lit); if (L == 244) { c *= .55; on = 0.; } vec3 lc = rm < .5 ? vec3(1.25, .80, .42) : rm < .8 ? vec3(1.05, 1., .86) : rm < .93 ? vec3(.75, .95, 1.2) : vec3(.55, .65, 1.4) * (.7 + .3 * sin(uTime * (3. + 5. * rm)));
            float cu = 0.; if (L == 240) { float ch = bh(rm, s + 2.), op = ch < .28 ? .0 : ch < .7 ? .55 : 1.1; float ax = abs(q.x) / hs.x; cu = smoothstep(op, op + .02, ax); vec3 cc = ch < .5 ? vec3(.62, .58, .50) : bh(s, 9.) < .5 ? vec3(.48, .20, .16) : vec3(.25, .36, .42); cc *= .72 + .28 * sin(q.x * 38. + sin(q.y * 2.) * 1.2); c = mix(c, cc, cu); lit = mix(lit, vec3(.75), cu); }
            vec3 day = uSkyHorizon * mix(hall ? .10 : .13, .30, cu); gR = c * lit * (day + lc * on * mix(.62, .42, cu)); col = vec3(.02); gRough = L == 240 ? .05 + .10 * z2dust(vU) : .9; gGloss = L == 240 ? 1. : 0.; if (L == 240) { float di = z2dust(vU * 1.3) * .10 + .10 * smoothstep(-hs.y + .25, -hs.y, q.y); col += vec3(.5, .42, .32) * di; } }
          if (rev > .5) { col = vec3(.34, .31, .27) * (r.y > 0. && q.y > hs.y ? .3 : .6); gR = vec3(0.); gRough = .9; gGloss = 0.; }
          if (gri) { float gb = 1. - smoothstep(.009 - px1 * .5, .009 + px1 * .5, abs(fract(q.x / .115) - .5) * .115); gb = max(gb, .16); col = mix(col, vec3(.02), gb); gR *= 1. - gb; gGloss *= 1. - gb; } if (bar > 0.) { col = mix(col, tint * .8, bar); gR *= 1. - bar; gRough = mix(gRough, .6, bar); gGloss *= 1. - bar; }
          if (far) { float k = smoothstep(500., 2200., dist); gR *= 1. - .3 * k; } aow = mix(.75, 1., smoothstep(0., 12., vX.x)); gAO = aow; if (far && L == 240) { gAO *= .5; gGloss *= .15; gRough = max(gRough, .16); } }
        else if (L == 250) { vec4 a = texture2D(tAt, vU); col = a.rgb * tint * .86; gRough = .55; gR = a.rgb * vC.a * uLit * mix(.12, .85, uOcc.y); }
        else { gR = tint * uLit * 3.2; col = vec3(.5); gRough = .4; }
        #else
        { vec4 a = texture2D(tAt, vU); col = a.rgb * tint; diffuseColor.a = a.a * vC.a; gRough = .92; if (diffuseColor.a < .004) discard; }
        #endif
        diffuseColor.rgb = col; }`);
    f = f.replace('vec3 gR;', 'float z2dust(vec2 p){ return vnoise(p * 3.1) * .6 + vnoise(p * 11.) * .4; } vec3 gR;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', 'normal = gN2;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gR;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= mix(gAO, 1., gGloss) * mix(smoothstep(.1, .9, gAO), 1., gGloss);');
    s.fragmentShader = decal ? '#define DECAL\n' + f : f; }, decal ? 'urban-decal' : 'urban'); };
  return { wall: mk(false), decal: mk(true), uni };
}
