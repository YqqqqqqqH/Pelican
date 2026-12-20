'use strict';
/* =====================================================================
   00_head.js — 公共工具、镜头注册、相机数学、HUD 绘制助手
   ===================================================================== */
const SHOTS = [];
/** 注册一个镜头。字段见 ENGINE.md */
function SHOT(s) { SHOTS.push(s); return s; }

const { PI, sin, cos, tan, abs, min, max, sqrt, atan2, pow, floor, ceil, exp, hypot, log, sign } = Math, TAU = PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, x) => clamp((x - a) / (b - a));          // 线性反插值并夹紧到 0..1
const smooth = t => t * t * (3 - 2 * t);
const sstep = (a, b, x) => smooth(inv(a, b, x));             // 同 GLSL smoothstep
const easeIO = t => t < .5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2;
const easeOut = t => 1 - pow(1 - t, 3);
const easeIn = t => t * t * t;
const fract = x => x - floor(x);
const hash = n => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };
const fadeIO = (t, a, b, f = .4) => min(inv(a, a + f, t), 1 - inv(b - f, b, t));   // a..b 区间内淡入淡出
const vnoise = x => { const i = floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u) * 2 - 1; };

/* ---------- 三维向量 ---------- */
const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => hypot(a[0], a[1], a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/* Catmull-Rom 样条：pts 为 [[x,y,z],...]，u∈[0,1] 覆盖整条曲线 */
function spline(pts, u) {
  const n = pts.length - 1, s = clamp(u) * n, i = min(floor(s), n - 1), t = s - i;
  const p0 = pts[max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[min(i + 2, n)];
  const t2 = t * t, t3 = t2 * t;
  return [0, 1, 2].map(k => .5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
}
/* 关键帧插值：keys=[[t, value(number|array)], ...]，带 ease（默认 smooth） */
function keyf(keys, t, ease = smooth) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, a] = keys[i], [t1, b] = keys[i + 1];
    if (t <= t1) { const u = ease((t - t0) / (t1 - t0)); return Array.isArray(a) ? a.map((x, k) => lerp(x, b[k], u)) : lerp(a, b, u); }
  }
  return keys[keys.length - 1][1];
}
/* 手持抖动：返回 [dx,dy,dz]，amp 为米，freq 为 Hz */
function shake(t, amp = .02, freq = 1.3, seed = 0) {
  const f = (o) => vnoise(t * freq + o) * .7 + vnoise(t * freq * 2.7 + o * 3.1) * .3;
  return [f(seed + 1.7) * amp, f(seed + 9.2) * amp, f(seed + 23.5) * amp * .5];
}

/* ---------- 相机（与 GLSL 中 camRay() 完全一致） ----------
   cam = {pos:[x,y,z], tar:[x,y,z], lens: 焦距mm(以24mm画幅高为准), roll: 弧度}
   GLSL: uv=(fc-.5*res)/res.y; rd = normalize(uv.x*R + uv.y*U + (lens/24)*F)          */
function camBasis(cam) {
  const F = vnorm(vsub(cam.tar, cam.pos));
  const r = cam.roll || 0, up0 = [sin(r), cos(r), 0];
  const R = vnorm(vcross(F, up0)), U = vcross(R, F);
  return { F, R, U };
}
/* 把世界坐标投影到叠加层坐标（虚拟像素，W×H 与 overlay 的 info.W/info.H 一致）。返回 [x,y,depth] 或 null(在相机后) */
function project(cam, p, W, H) {
  const { F, R, U } = camBasis(cam), d = vsub(p, cam.pos), z = vdot(d, F);
  if (z <= 1e-3) return null;
  const k = (cam.lens || 35) / 24 / z;
  return [W / 2 + vdot(d, R) * k * H, H / 2 - vdot(d, U) * k * H, z];
}

/* ---------- HUD / 叠加层绘制助手（ctx 已缩放为 info.W × info.H 虚拟像素，H=1080） ---------- */
const FONT_MONO = 'Consolas,"SFMono-Regular",Menlo,monospace';
const FONT_SANS = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const FONT_SERIF = '"Songti SC","STSong","SimSun","Noto Serif CJK SC",serif';
const HUD = {
  cyan: '#5ff4ff', pink: '#ff2f8a', amber: '#ffb347', red: '#ff3b3b', white: '#f2f6ff',
  /* 打字机效果：返回已打出的前缀 */
  type(str, t, cps = 24) { const a = [...str]; return a.slice(0, clamp(floor(t * cps), 0, a.length)).join(''); },
  text(ctx, str, x, y, o = {}) {
    ctx.save();
    ctx.font = o.font || `${o.weight || 500} ${o.size || 22}px ${o.family || FONT_MONO}`;
    ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
    ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    if (o.glow !== 0) { ctx.shadowColor = o.glowColor || o.color || HUD.cyan; ctx.shadowBlur = o.glow || 12; }
    ctx.fillStyle = o.color || HUD.cyan;
    if (o.spacing) { HUD.spaced(ctx, str, x, y, o.spacing, o.align || 'left'); } else ctx.fillText(str, x, y);
    ctx.restore();
  },
  spaced(ctx, str, x, y, sp, align) {
    const ch = [...str], ws = ch.map(c => ctx.measureText(c).width), tw = ws.reduce((a, b) => a + b, 0) + sp * (ch.length - 1);
    let cx = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
    const al = ctx.textAlign; ctx.textAlign = 'left';
    ch.forEach((c, i) => { ctx.fillText(c, cx, y); cx += ws[i] + sp; });
    ctx.textAlign = al;
  },
  /* 四角括号式锁定框 */
  bracket(ctx, x, y, w, h, o = {}) {
    const l = o.len || min(w, h) * .25;
    ctx.save(); ctx.strokeStyle = o.color || HUD.cyan; ctx.lineWidth = o.width || 2; ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    ctx.shadowColor = o.color || HUD.cyan; ctx.shadowBlur = o.glow == null ? 10 : o.glow;
    ctx.beginPath();
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const px = x + sx * w, py = y + sy * h, dx = sx ? -l : l, dy = sy ? -l : l;
      ctx.moveTo(px + dx, py); ctx.lineTo(px, py); ctx.lineTo(px, py + dy);
    }
    ctx.stroke(); ctx.restore();
  },
  line(ctx, x1, y1, x2, y2, o = {}) {
    ctx.save(); ctx.strokeStyle = o.color || HUD.cyan; ctx.lineWidth = o.width || 1.5; ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    ctx.shadowColor = o.color || HUD.cyan; ctx.shadowBlur = o.glow == null ? 8 : o.glow;
    if (o.dash) ctx.setLineDash(o.dash);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore();
  },
  /* 扫描网格/噪点等装饰 */
  scan(ctx, W, H, a = .06) { ctx.save(); ctx.fillStyle = `rgba(120,240,255,${a})`; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1); ctx.restore(); },
};

/* 设备/调试参数 */
const QS = new URLSearchParams(location.search);
