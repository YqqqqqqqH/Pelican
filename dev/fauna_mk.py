# 从 src/game/fauna_mat.js 分出 src/peru/fauna_mat.js（一次性脚本）
import re
s = open('src/game/fauna_mat.js', encoding='utf8').read()
s = s.replace("import { NB } from './fauna_geo.js';", "import { NB } from './fauna_kit.js';").replace("// 野生动物的一份超级材质：皮毛/毛簇/羽片/鳞甲/湿皮/眼/壳/角/口腔/蛇鳞。骨骼与个体参数取自 tFa（每只一行）。", "// 动物的一份超级材质（自 src/game/fauna_mat.js 分出）：皮毛/毛簇/羽片/鳞甲/湿皮/眼/壳/角/口腔/蛇鳞/裸皮。骨骼与个体参数取自 tFa（每只一行）。\n// 个体参数：A rgb 染色 a 白粪；B 种子 眨眼 湿 油；D 花斑量 斑色(1 白 0 黑) 身长 虹彩")
# 皮毛花纹
a = s.index("    if (pat == 1 || pat == 2) {"); b = s.index("    if (kind == 0) {")
fur = """    if (pat == 1 || pat == 2) { float z = fR.z * 92. + sin(fR.y * 60. + fB.x * 9.) * 1.1 + vnoise(fR.zy * 40.) * 1.6; float st = smoothstep(.05, .6, sin(pat == 1 ? z : fR.x * 260.) + (vnoise(fR.xz * 120.) - .5) * .8); st *= pat == 1 ? smoothstep(.05, .12, fR.y) : smoothstep(.30, .33, fR.y); c *= mix(1., .38, st * fD.x); }
    else if (pat == 3) { vec2 q = vec2(atan(fR.x, fR.y - .40) * .30, fR.z) / .098; vec2 i = floor(q), f = fract(q); float a1 = 9.; vec2 rr = vec2(0.); vec2 ii = i; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) { vec2 o = vec2(x, y), r = o + .28 + .44 * h22(i + o + 3.) - f; float d = dot(r, r); if (d < a1) { a1 = d; rr = r; ii = i + o; } }
      float d = sqrt(a1) + (vnoise(fR.zy * 55. + fR.x * 37.) - .5) * .16, an = atan(rr.y, rr.x), leg = smoothstep(.42, .30, fR.y), hd = smoothstep(.52, .60, fR.z), sm = max(leg, hd); float ring = smoothstep(.20, .25, d) * smoothstep(.44, .38, d) * smoothstep(-.55, -.2, sin(an * 4. + h21(ii) * 20.)); float sp = smoothstep(.09, .05, d - .02) * step(.45, h21(ii + 5.)); vec2 q2 = fR.zy * 42. + fR.x * 25.; float id, sd = cellD(q2, id); float dots = smoothstep(.62, .50, length(fract(q2) - .5) + (id - .5) * .3 + .22); float k = clamp(1.6 - px * 26., 0., 1.); float m = mix(max(ring, sp), dots * .9, sm); c = mix(c, c * .82, (1. - sm) * smoothstep(.40, .3, d) * .6); c = mix(c, vec3(.012, .009, .007), m * mix(.4, .94, k)); }
    else if (pat == 4) { vec3 w = fR / max(fD.z, .05); float n = vnoise(w.zy * 3.4 + fB.x * 57.) * .6 + vnoise(w.zx * 4.1 + w.y * 2. + fB.x * 91.) * .4, m = smoothstep(-.02, .02, fD.x - n); c = mix(c, fD.y > .5 ? vec3(.74, .70, .62) : vec3(.018, .014, .012), m * .95); }
    else if (pat == 5) { float n = vnoise(fU * 34.) * .55 + vnoise(fU * 91. + 3.) * .45, k = clamp(1.4 - px * 34., 0., 1.); c *= mix(1., .58 + .72 * n, k); fH += n * .012 * k; }
"""
s = s[:a] + fur + s[b:]
s = s.replace("float s = vnoise(vec2(fU.x * 420., fU.y * 70.)) * .6 + vnoise(vec2(fU.x * 900., fU.y * 130.)) * .4, k = clamp(1.3 - px * 260., 0., 1.); c *= mix(1., .62 + .72 * s, k); fH = s * .0011 * k;", "float s = vnoise(vec2(fU.x * 420., fU.y * 70.)) * .6 + vnoise(vec2(fU.x * 900., fU.y * 130.)) * .4, k = clamp(1.3 - px * 260., 0., 1.); c *= mix(1., .62 + .72 * s, k); fH += s * .0011 * k; float cl = vnoise(vec2(fU.x * 46., fU.y * 15.)); c *= mix(1., .82 + .36 * cl, clamp(1.3 - px * 30., 0., 1.));")
# 羽毛：横斑、虹彩
s = s.replace("if (pat == 1) c = mix(c, min(c * 1.7 + .015, vec3(.9)), smoothstep(.30, .05, e) * .4); }", "if (pat == 1) c = mix(c, min(c * 1.7 + .015, vec3(.9)), smoothstep(.30, .05, e) * .4); if (pat == 3) c = mix(c, vec3(.52, .44, .32), smoothstep(.1, .5, sin(z * 26.)) * .75); }")
s = s.replace("c *= 1. - .25 * wet; }\n  else if (kind == 3)", "if (fD.w > .01) { float ir = pow(1. - ndv, 1.5); c = mix(c * .75, c * 1.7 + vec3(.0, .03, .05) * ir, smoothstep(.2, .9, vnoise(vec2(ndv * 5., fB.x * 9.)))); fRough = .32; fSpec = 1.3; fSMax = 3.; } else if (pat == 7) { float n = vnoise(fU * vec2(220., 90.)); c *= mix(1., .80 + .36 * n, clamp(1.2 - px * 60., 0., 1.)); } c *= 1. - .25 * wet; }\n  else if (kind == 3)", 1)
# 去掉道具类 10–13，换成裸皮 10；蛇鳞加水蚺斑
a = s.index("  else if (kind == 10) {"); b = s.index("  else { vec2 g = fU * vec2(330., 210.) * fD.y;")
skin = """  else if (kind == 10) { float n = vnoise(fU * 420.) * .5 + vnoise(fU * 170.) * .5, k = clamp(1.3 - px * 120., 0., 1.); fRough = .52; fWrap = .25; fTrans = .22; c *= mix(1., .74 + .5 * n, k); fH = n * .0006 * k; if (pat == 1) { float r = smoothstep(.35, .5, abs(fract(fU.y * 130.) - .5)); c *= 1. - .28 * r * k; fH -= r * .0005 * k; fRough = .45; } if (pat == 2) { fRough = .38; fTrans = .7; fH = vnoise(vec2(fU.x * 60., fU.y * 12.)) * .003 * k; } if (pat == 3) { float w = vnoise(fU * vec2(60., 260.)); c *= .7 + .5 * w; fH = w * .002 * k; } c *= 1. - .2 * wet; fRough = mix(fRough, .2, wet); }
"""
s = s[:a] + skin + s[b:]
s = s.replace("vec2 g = fU * vec2(330., 210.) * fD.y;", "vec2 g = fU * vec2(330., 210.);").replace("if (pat == 1) g = fU * vec2(110., 62.);", "if (pat == 2) g = fU * vec2(95., 60.);")
a = s.index("if (pat == 1) { float s = fU.y * 5.4"); b = s.index("c *= mix(.9, mix(.55, 1.1, l), k); fH = l")
s = s[:a] + "if (pat == 2) { float s = fU.y * 5.2, u = fract(fU.x / .49); vec2 q = vec2((abs(u - .5) - .14) * 7., fract(s) - .5), q2 = vec2((u - .5) * 11. - sign(fract(s * .5) - .5) * .55, fract(s) - .5); float m = smoothstep(.42, .36, length(q2) + (vnoise(fU * 60.) - .5) * .12), o2 = length(vec2((abs(u - .5) - .24) * 9., fract(s + .5) - .5)); m = max(m, smoothstep(.34, .28, o2)); c = mix(c, vec3(.018, .016, .010), m * .95); c = mix(c, vec3(.42, .33, .10), smoothstep(.16, .11, o2) * .9); } " + s[b:]
# 顶点里去掉旗帜的飘动
a = s.index(" if (aB.w == 12.) {"); b = s.index("`).replace('#include <begin_vertex>', 'vec3 transformed = fP;')")
s = s[:a] + s[b:]
s = s.replace("(aB.w > .5 && aB.w < 1.5 || aB.w == 11.)", "(aB.w > .5 && aB.w < 1.5)").replace("if (aB.w > .5 && aB.w < 1.5 || aB.w == 11.)", "if (aB.w > .5 && aB.w < 1.5)")
s = s.replace("}, 'fauna');", "}, 'pfauna');").replace("'faunaDepth'", "'pfaunaDepth'").replace("max(fB.z, uWet * .7)", "max(fB.z, uWet * .6)")
open('src/peru/fauna_mat.js', 'w', encoding='utf8', newline='\n').write(s)
