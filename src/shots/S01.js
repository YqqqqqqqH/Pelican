/* =====================================================================
   S01「一滴雨」 6s  —— D 组第一个镜头
   本文件顶部定义 D 组（S01 / S08 / S12）共享资产，后两个镜头直接引用：
     D_SKY         ：2D 程序化天际线 GLSL（S01 雨滴里的倒置城市、S12 对岸天际线 + 窗灯拼画）
     FLATPEL       ：上一版扁平鹈鹕的图元与笔画顺序（S08 画布逐笔绘制、S12 窗灯遮罩，同一组数据）
     FLATPEL_GLSL  ：由 FLATPEL 生成的 GLSL（flatPelLit：点 → 被点亮的笔画时刻）
     flatPelDraw() ：由 FLATPEL 驱动的 Canvas 2D 逐笔绘制
   构建 S08 / S12 时必须带上 S01（--only S01,S08,S12）。
   ===================================================================== */

/* ---------------------------------------------------------------- 共享：2D 天际线 */
const D_SKY = `
// ---- D 组共享 2D 天际线。q：米（x 水平，y 高度，地平线/海平面 y=0）；fw：一个像素对应的米数（抗锯齿）
const vec2 DS_WIN=vec2(3.2,3.6);                 // 全城统一窗格（S12 用它拼画）
// 一层楼群。L=0 远层（宽、高、雾重）/ L=1 近层。canv=(xmin,xmax,最低楼高,楼顶随机起伏)：该区间强制为高楼（S12 的画布）；canvHi=(xa,xb,最低楼高)：画布里更高的一段
// info=(随机, 楼高 H, 楼中心 xc, 随机)。返回覆盖度（已抗锯齿）
float dsLayer(vec2 q,float L,float fw,vec4 canv,vec3 canvHi,out vec4 info){
  float cw=mix(42.,27.,L);
  float sh=L*.37+7.;
  float x=q.x/cw+sh; float id=floor(x);
  vec3 h=hash32(vec2(id,L*7.13+1.7));
  float xc=(id+.5-sh)*cw;
  float H=mix(24.,105.,h.x*h.x)*mix(1.35,1.,L);
  float inC=step(canv.x,xc)*step(xc,canv.y);
  float cz=xc>canvHi.x&&xc<canvHi.y?canvHi.z:canv.z;      // canvHi：画布中更高的一段（头/喙所在的区间）
  H=mix(H,max(H,cz+h.x*canv.w),inC);                     // canv.w：画布区楼顶高度的随机起伏
  float wf=mix(.62,.94,h.y); wf=mix(wf,1.03,inC);                 // 画布区：楼与楼紧挨着（窗格拼画不被楼缝切断）
  float halfw=wf*.5*cw;
  float set=step(.45,h.z)*step(H*.82,q.y)*(1.-inC*step(q.y,cz));                 // 退台避开拼画，包括高层的头、眼睛和喙
  float dx=abs(q.x-xc)-halfw*mix(1.,.6,set);
  float d=max(dx,q.y-H);
  float ant=max(abs(q.x-xc-halfw*.3)-.6,abs(q.y-H-8.)-8.)+step(h.z,.7)*1e3;   // 天线
  d=min(d,ant);
  info=vec4(h.z,H,xc,hash11(id*3.7+L));
  return smoothstep(fw,-fw,d);
}
// 窗格：返回 (窗框遮罩, 格子 id.x, id.y, 子像素程度 0..1)
vec4 dsWin(vec2 q,float fw){
  vec2 g=q/DS_WIN, id=floor(g), f=fract(g); vec2 a=fw/DS_WIN;
  float m=smoothstep(.16-a.x,.16+a.x,f.x)*smoothstep(.84+a.x,.84-a.x,f.x)*smoothstep(.24-a.y,.24+a.y,f.y)*smoothstep(.86+a.y,.86-a.y,f.y);
  float far=smoothstep(.3,.75,max(a.x,a.y));
  return vec4(mix(m,.42,far),id,far);
}
// 夜空：光污染地平线 + 被城市照亮的低云。warm：0 霓虹紫 / 1 钠灯琥珀
vec3 dsSky(vec2 q,float warm,float t){
  float y=q.y;
  vec3 hor=mix(vec3(.10,.035,.075),vec3(.11,.06,.03),warm), top=vec3(.003,.004,.011);
  vec3 c=mix(hor,top,smoothstep(0.,300.,y));
  float cl=fbm2(q*vec2(.0045,.013)+vec2(t*.012,0.));
  c+=mix(vec3(.045,.017,.04),vec3(.055,.03,.014),warm)*smoothstep(.42,.8,cl)*smoothstep(50.,220.,y)*smoothstep(560.,250.,y);
  return c;
}
`;

/* ---------------------------------------------------------------- 共享：扁平鹈鹕（上一版画风的规则几何） */
// 坐标沿用上一版 drawRetro 的像素坐标：x 向右，y 向下；中轴 BB(0,10)。每个图元：k 类型、w 线宽、笔画顺序即数组顺序。
// 分镜笔画顺序：圆（身体）→ 三角（喙）→ 两根矩形（腿）→ 两个圆（车轮）→ 辐条；颈、头、车架穿插其间让剪影可读。
const FLATPEL = {
  bb: [0, 10], hip: [-22, -112], crankR: 26,
  eye: [50, -258], eyeR: 5,
  prims: [
    { id: 'body',   k: 'circle', c: [-22, -150], r: 54, w: 7, a0: -2.3 },                        // 圆：身体
    { id: 'neck',   k: 'seg',    a: [12, -194], b: [34, -232], w: 15 },                           // 矩形：脖子
    { id: 'head',   k: 'circle', c: [44, -252], r: 21, w: 7, a0: 2.4 },                           // 圆：头
    { id: 'beak',   k: 'poly',   p: [[62, -262], [196, -228], [60, -236], [62, -262]], w: 7 },    // 三角：喙
    { id: 'legB',   k: 'leg',    side: -1, w: 14 },                                               // 矩形：后腿（髋 → 踏板）
    { id: 'legF',   k: 'leg',    side: 1, w: 14 },                                                // 矩形：前腿
    { id: 'frame',  k: 'poly',   p: [[-115, 0], [0, 10], [-36, -92], [-115, 0]], w: 6 },          // 车架三角
    { id: 'frame2', k: 'poly',   p: [[-36, -92], [86, -94], [96, -60], [0, 10]], w: 6 },
    { id: 'fork',   k: 'poly',   p: [[96, -60], [115, 0]], w: 6 },
    { id: 'bar',    k: 'poly',   p: [[86, -94], [82, -122], [60, -124]], w: 6 },                  // 车把
    { id: 'seat',   k: 'poly',   p: [[-36, -92], [-40, -106], [-62, -108], [-16, -108]], w: 6 },  // 车座
    { id: 'wheelB', k: 'circle', c: [-115, 0], r: 68, w: 7, a0: -1.57 },                          // 圆：后轮
    { id: 'wheelF', k: 'circle', c: [115, 0], r: 68, w: 7, a0: -1.57 },                           // 圆：前轮
    { id: 'spokes', k: 'spokes', c: [[-115, 0], [115, 0]], r: 66, n: 8, w: 4 },                   // 辐条（之后转动）
  ],
};
// 每个图元的长度与归一化时间段 [t0,t1]（0..1 覆盖整幅画）。S08 / S12 都用这一份。
(function () {
  const L = p => { let s = 0; for (let i = 1; i < p.length; i++) s += hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
  let tot = 0;
  for (const q of FLATPEL.prims) {
    q.len = q.k === 'circle' ? TAU * q.r : q.k === 'seg' ? hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) : q.k === 'poly' ? L(q.p) : q.k === 'leg' ? 150 : 240;
    q.wt = max(q.len, 120) ** .8; tot += q.wt;
  }
  let acc = 0; for (const q of FLATPEL.prims) { q.t0 = acc / tot; acc += q.wt; q.t1 = acc / tot; }
})();
/* 踏板位置（曲柄角 c） */
function flatPelPedal(c, side) { const B = FLATPEL.bb, r = FLATPEL.crankR; return [B[0] + side * r * cos(c), B[1] + side * r * sin(c)]; }
/* Canvas 2D 逐笔绘制。T：整幅画进度 0..1；crank：曲柄角；spin：辐条角；o.ink/o.fill 颜色；o.fillA 是否填充；输出 o.head = 笔尖位置 */
function flatPelDraw(c, T, crank, spin, o = {}) {
  const ink = o.ink || '#fff', fill = o.fill || 'rgba(255,255,255,.18)';
  c.save(); c.lineCap = 'butt'; c.lineJoin = 'round'; c.strokeStyle = ink;
  o.head = null;
  for (const q of FLATPEL.prims) {
    const u = clamp((T - q.t0) / (q.t1 - q.t0)); if (u <= 0) continue;
    if (u < 1 && q.k === 'circle') o.head = [q.c[0] + q.r * cos(q.a0 + TAU * u), q.c[1] + q.r * sin(q.a0 + TAU * u)];
    c.lineWidth = q.w;
    if (q.k === 'circle') {
      if (u >= 1 && o.fillA && q.id !== 'wheelB' && q.id !== 'wheelF') { c.fillStyle = fill; c.beginPath(); c.arc(q.c[0], q.c[1], q.r, 0, TAU); c.fill(); }
      c.beginPath(); c.arc(q.c[0], q.c[1], q.r, q.a0, q.a0 + TAU * u); c.stroke();
    } else if (q.k === 'seg' || q.k === 'leg') {
      let a = q.a, b = q.b;
      if (q.k === 'leg') { a = FLATPEL.hip; b = flatPelPedal(crank, q.side); }
      const e = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)], ang = atan2(e[1] - a[1], e[0] - a[0]), l = hypot(e[0] - a[0], e[1] - a[1]);
      if (u < 1) o.head = e;
      c.save(); c.translate(a[0], a[1]); c.rotate(ang);
      if (o.fillA) { c.fillStyle = fill; c.fillRect(0, -q.w / 2, l, q.w); }
      c.lineWidth = 3; c.strokeRect(0, -q.w / 2, l, q.w); c.restore();          // 矩形
    } else if (q.k === 'poly') {
      let rem = u * q.len; c.beginPath(); c.moveTo(q.p[0][0], q.p[0][1]);
      for (let i = 1; i < q.p.length && rem > 0; i++) {
        const a = q.p[i - 1], b = q.p[i], l = hypot(b[0] - a[0], b[1] - a[1]), k = min(1, rem / l); rem -= l;
        c.lineTo(lerp(a[0], b[0], k), lerp(a[1], b[1], k));
        if (u < 1) o.head = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      }
      if (u >= 1 && q.id === 'beak' && o.fillA) { c.fillStyle = fill; c.fill(); }
      c.stroke();
    } else if (q.k === 'spokes') {
      c.lineWidth = q.w * .5;
      for (const C of q.c) for (let i = 0; i < q.n; i++) { const a = spin + i * TAU / q.n; c.beginPath(); c.moveTo(C[0], C[1]); c.lineTo(C[0] + cos(a) * q.r * u, C[1] + sin(a) * q.r * u); c.stroke(); }
    }
  }
  if (T >= 1) { c.fillStyle = o.eye || ink; c.beginPath(); c.arc(FLATPEL.eye[0], FLATPEL.eye[1], FLATPEL.eyeR, 0, TAU); c.fill(); }
  c.restore();
}
/* 生成 GLSL：float flatPelLit(vec2 p, float hw, float crank, float spin)
   p：扁平鹈鹕坐标（同 FLATPEL，y 向下）；hw：额外半宽。返回该点被点亮的归一化时刻（0..1），不在笔画上返回 9。
   另有 vec2 FP_EYE 眼睛位置、float FP_EYE_T 眼睛点亮时刻（=1）。 */
function flatPelGLSL() {
  const f = x => (+x).toFixed(3), v = p => `vec2(${f(p[0])},${f(p[1])})`;
  let s = `
const vec2 FP_EYE=${v(FLATPEL.eye)};
float fpSegT(vec2 p,vec2 a,vec2 b,out float s){ vec2 pa=p-a,ba=b-a; s=sat(dot(pa,ba)/dot(ba,ba)); return length(pa-ba*s); }
void fpHit(inout float lt,float d,float w,float s,float t0,float t1){ if(d<w) lt=min(lt,mix(t0,t1,s)); }
float flatPelLit(vec2 p,float hw,float crank,float spin){
  float lt=9.,s,d,a;
  if(p.x<-200.-hw||p.x>215.+hw||p.y<-290.-hw||p.y>85.+hw) return lt;
`;
  for (const q of FLATPEL.prims) {
    const w = f(q.w * .5), t0 = f(q.t0), t1 = f(q.t1);
    if (q.k === 'circle') {
      s += `  d=abs(length(p-${v(q.c)})-${f(q.r)}); if(d<${w}+hw){ a=atan(p.y-(${f(q.c[1])}),p.x-(${f(q.c[0])})); s=fract((a-(${f(q.a0)}))/TAU); fpHit(lt,d,${w}+hw,s,${t0},${t1}); }\n`;
    } else if (q.k === 'seg') {
      s += `  d=fpSegT(p,${v(q.a)},${v(q.b)},s); fpHit(lt,d,${w}+hw,s,${t0},${t1});\n`;
    } else if (q.k === 'leg') {
      s += `  d=fpSegT(p,${v(FLATPEL.hip)},${v(FLATPEL.bb)}+${f(q.side * FLATPEL.crankR)}*vec2(cos(crank),sin(crank)),s); fpHit(lt,d,${w}+hw,s,${t0},${t1});\n`;
    } else if (q.k === 'poly') {
      let acc = 0;
      for (let i = 1; i < q.p.length; i++) {
        const a = q.p[i - 1], b = q.p[i], l = hypot(b[0] - a[0], b[1] - a[1]);
        const u0 = acc / q.len, u1 = (acc + l) / q.len; acc += l;
        s += `  d=fpSegT(p,${v(a)},${v(b)},s); fpHit(lt,d,${w}+hw,mix(${f(u0)},${f(u1)},s),${t0},${t1});\n`;
      }
    } else if (q.k === 'spokes') {
      for (const C of q.c) s += `  { vec2 c=p-${v(C)}; float r=length(c); if(r<${f(q.r)}+hw){ float aa=atan(c.y,c.x)-spin; float k=TAU/${f(q.n)}; aa=mod(aa+k*.5,k)-k*.5; d=abs(sin(aa))*r; fpHit(lt,d,${w}+hw,sat(r/${f(q.r)}),${t0},${t1}); } }\n`;
    }
  }
  s += `  return lt;\n}\n`;
  return s;
}
const FLATPEL_GLSL = flatPelGLSL();
/* JS 版 flatPelLit（与 FLATPEL_GLSL 完全同一逻辑）：点 (x,y)（扁平鹈鹕坐标）被点亮的归一化时刻，不在笔画上返回 9。S12 窗灯拼画用 */
function flatPelLitJS(x, y, hw, crank, spin, prims = FLATPEL.prims) {
  let lt = 9;
  const hit = (d, w, s, q) => { if (d < w) lt = min(lt, lerp(q.t0, q.t1, s)); };
  const segT = (a, b) => { const bx = b[0] - a[0], by = b[1] - a[1], px = x - a[0], py = y - a[1]; const s = clamp((px * bx + py * by) / (bx * bx + by * by)); return [hypot(px - bx * s, py - by * s), s]; };
  if (x < -200 - hw || x > 215 + hw || y < -290 - hw || y > 85 + hw) return lt;
  for (const q of prims) {
    const w = q.w * .5 + hw;
    if (q.k === 'circle') {
      const d = abs(hypot(x - q.c[0], y - q.c[1]) - q.r);
      if (d < w) { const a = atan2(y - q.c[1], x - q.c[0]); hit(d, w, fract((a - q.a0) / TAU), q); }
    } else if (q.k === 'seg') { const [d, s] = segT(q.a, q.b); hit(d, w, s, q); }
    else if (q.k === 'leg') { const [d, s] = segT(FLATPEL.hip, flatPelPedal(crank, q.side)); hit(d, w, s, q); }
    else if (q.k === 'poly') {
      let acc = 0;
      for (let i = 1; i < q.p.length; i++) {
        const a = q.p[i - 1], b = q.p[i], l = hypot(b[0] - a[0], b[1] - a[1]);
        const [d, s] = segT(a, b); hit(d, w, (acc + l * s) / q.len, q); acc += l;
      }
    } else if (q.k === 'spokes') {
      for (const C of q.c) {
        const cx = x - C[0], cy = y - C[1], r = hypot(cx, cy);
        if (r < q.r + hw) { const k = TAU / q.n; let aa = atan2(cy, cx) - spin; aa = ((aa + k * .5) % k + k) % k - k * .5; hit(abs(sin(aa)) * r, w, clamp(r / q.r), q); }
      }
    }
  }
  return lt;
}

/* =====================================================================
   S01 编排（JS）
   世界坐标（米）：I = 雨滴砸中帽檐的点 = 原点。礼帽中心 HC 在 I 的 +z 侧（I 落在后沿内侧约 2cm）。
   最终机位：从帽檐外侧几乎沿帽檐切线方向低角度（仰角 3.5°）看 I，帽冠在画框右侧之外；I 落在右三分线上。
   0–3s 相机以与雨滴相同的速度下坠（俯角很小），雨滴锁在右三分线；3s 刹车并下摇，焦点拉到帽檐。
   ===================================================================== */
const S01 = (() => {
  const I = [0, 0, 0];
  // 帽檐：I 在帽檐上的方位角 PHI（帽子局部：0=+x 侧，-90°=后沿）与到帽心的距离 RI。帽檐造型同 pelican.glsl（两侧上翘、前沿下压）
  const PHI = -90 * PI / 180, RI = .185;
  const curl = (x, z) => x * x * 1.3 - max(z, 0) * z * .7;
  const hI = [cos(PHI) * RI, sin(PHI) * RI];
  const HC = [-hI[0], -(curl(hI[0], hI[1]) + .0032), -hI[1]];   // 帽心（帽檐中面）
  // 机位：从 I 出发的方位 PHI+AZR（-90° = 沿帽檐切线），仰角 EL，距离 DIST
  const AZR = -65 * PI / 180, EL = 3.5 * PI / 180, DIST = .22;
  const OFFX = .299, OFFY = -.213;                                // I 在最终画面里的位置（单位：画幅高；右、上）
  const AZ = PHI + AZR;
  const CF = [cos(AZ) * cos(EL) * DIST, sin(EL) * DIST, sin(AZ) * cos(EL) * DIST];
  const F0 = vnorm(vsub(I, CF)), R0 = vnorm(vcross(F0, [0, 1, 0])), U0 = vcross(R0, F0);
  const kF = DIST * 24 / 100;
  const TF = vsub(vsub(I, vmul(R0, OFFX * kF)), vmul(U0, OFFY * kF));
  const DIRF = vnorm(vsub(TF, CF));                             // 最终视线
  const yawF = atan2(DIRF[0], DIRF[2]);
  const pitA = -6 * PI / 180;
  const DIRA = [sin(yawF) * cos(pitA), sin(pitA), cos(yawF) * cos(pitA)];   // 下坠段视线：同方位、几乎平视
  const H0 = .42, VA = .6;                                     // 3s 时相机比最终机位高 0.42m；之前以 0.6m/s 与雨滴同速下坠
  const DD = .12;                                              // 下坠段雨滴离镜头距离
  const RA = vnorm(vcross(DIRA, [0, 1, 0])), UA = vcross(RA, DIRA);
  const DROP_OFF = vadd(vmul(DIRA, DD), vadd(vmul(RA, DD * .24 * (16 / 9) / 6), vmul(UA, DD * .24 * .06)));   // 右三分线、略高于中线
  function hOff(t) {                                            // t<3 匀速下坠；3..3.74 Hermite 刹车（初速 VA → 0）
    if (t < 3) return H0 + VA * (3 - t);
    const u = min(1, (t - 3) / .74);
    return (2 * u * u * u - 3 * u * u + 1) * H0 + (u * u * u - 2 * u * u + u) * (-VA * .74);
  }
  const warp = t => t < 4 ? t : 4 + (t - 4) * .25;             // 4s 起 25% 慢动作（用于滴水等）
  function state(t) {
    const sh = vadd(shake(t, t < 3 ? .00025 : .00052, .8, 3), shake(t, .00013, 3.1, 7));
    const C0 = vadd(CF, [0, hOff(t), 0]);
    const pc = sstep(4.1, 6, t);                                // 撞击后极缓慢推近、微微下摇跟随溅射
    const pos = vadd(vadd(C0, vmul(F0, .035 * pc)), sh);
    const k = sstep(3.0, 3.74, t);
    let dir = vnorm(vlerp(DIRA, DIRF, k));
    // 刹车时视线短暂追落，黑弧先从右下露出，再回到撞击点。
    const follow = sstep(3.08, 3.39, t) * (1 - sstep(3.39, 3.71, t));
    dir = vnorm(vadd(dir, [0, -.145 * follow - .014 * sstep(4.05, 5.6, t), 0]));
    const cam = { pos, tar: vadd(pos, dir), lens: 100, roll: .012 * sin(t * .6) - .01 };
    let drop = null, dropVis = 0, stretch = 0;
    if (t < 3.5) {                                              // 下坠段锁在镜头前；3s 后相对镜头加速下坠出画
      const d0 = vadd(vadd(CF, [0, hOff(min(t, 3)), 0]), DROP_OFF);
      const dt = max(t - 3, 0);
      drop = vsub(d0, [0, VA * dt + 1.85 * dt * dt, 0]);
      dropVis = 1; stretch = min(1.6, 5 * dt);
    } else if (t >= 3.68 && t < 4.0) {                          // 第二颗（观众眼里是同一颗）从画面上方落向帽檐
      drop = [0, .0052 + .165 * (4 - t), 0]; dropVis = 1; stretch = .55;
    } else if (t >= 4.0 && t < 4.1) {                           // 撞击瞬间压扁
      drop = [0, .0016, 0]; dropVis = 1 - (t - 4) / .1; stretch = -1;
    }
    let fly = null;                                             // 4.55s 从水花边缘飞出，5.2s 撞上镜头
    if (t >= 4.55 && t < 5.2) {
      const u = (t - 4.55) / .65;
      // 子水珠沿弧线飞近，末端从镜头水膜的屏幕坐标反投影，拉近时也不会滑出画框。
      const r = vnorm(vcross(dir, [0, 1, 0])), up = vcross(r, dir);
      const off = vadd(vmul(r, (LENS_UV[0] - .5) * 16 / 9), vmul(up, LENS_UV[1] - .5));
      const end = vadd(pos, vmul(vadd(dir, vmul(off, .24)), .014));
      fly = vadd(vlerp([-.004, .016, .006], end, u), [0, .00145 * sin(u * PI), 0]);
    }
    return { cam, drop, dropVis, stretch, fly, dir, pos };
  }
  const LENS_UV = [.6, .47];                                    // 镜头水珠中心（屏幕 uv）——S02 雨滴擦除转场的起点
  return { I, CF, HC, PHI, state, DD, LENS_UV, warp };
})();

SHOT({
  id: 'S01', name: '一滴雨', dur: 6,
  tin: { type: 'fade', dur: 1.0 },
  camera: t => S01.state(t).cam,
  params: t => {
    const s = S01.state(t), d = s.drop || [0, -9, 0], f = s.fly || [0, -9, 0];
    const lt = t - 5.2, lr = lt >= 0 ? .30 - .042 * exp(-lt * 24) + .026 * sin(lt * 32) * exp(-lt * 7) : 0;           // 镜头水珠：迅速摊开，然后缓慢下滑
    return [d[0], d[1], d[2], s.dropVis, s.stretch, t - 4.0, lr, lt, f[0], f[1], f[2], s.fly ? 1 : 0,
      S01.LENS_UV[0] + max(lt, 0) * .01, S01.LENS_UV[1] - max(lt, 0) ** 1.6 * .07, s.pos[1], S01.warp(t)];
  },
  post: t => {
    const s = S01.state(t), c = s.cam;
    const dBrim = vlen(vsub(c.pos, [0, .004, 0]));
    const k = sstep(3.0, 3.74, t);
    const focus = lerp(S01.DD, dBrim, k);
    const slow = t >= 4.0;
    return {
      aperture: .02, focus, maxCoc: lerp(.029, .014, sstep(4.9, 5.18, t)),
      rain: [.75 * sstep(3.0, 3.6, t), .06, slow ? .28 : .95, slow ? .35 : .55], lensRain: 0,
      bloom: .85, bloomThr: .95, streak: .4, streakThr: 2.2, streakCol: [.35, .5, 1], grain: .049, vig: .61, ca: .4, distort: .042, weave: .12,
      tint: [.96, 1.0, 1.05], lift: [.002, .003, .007], contrast: 1.1, sat: 1.02,
    };
  },
  overlay(ctx, t, info) {
    const a = fadeIO(t, 1.0, 4.5, .48);
    if (a <= 0) return;
    const x = 168, y0 = info.H - info.letter - 128;
    ctx.save();
    ctx.globalAlpha = a * .9; ctx.fillStyle = HUD.amber; ctx.shadowColor = HUD.amber; ctx.shadowBlur = 8;
    ctx.fillRect(x, y0 - 24, 2, 30 + 34 * sstep(2, 2.4, t));
    ctx.restore();
    HUD.text(ctx, '澜港 · 2089', x + 22, y0, { size: 31, color: '#eef2f8', glow: 10, glowColor: 'rgba(120,160,255,.5)', alpha: a, spacing: 7, family: FONT_MONO, weight: 500 });
    const b = fadeIO(t, 2.0, 4.5, .5);
    if (b > 0) HUD.text(ctx, HUD.type('雨季 · 第 311 天', (t - 2) * 1.0, 14), x + 22, y0 + 36, { size: 24, color: '#bed4ee', glow: 6, glowColor: 'rgba(90,140,220,.4)', alpha: b, spacing: 6, family: FONT_MONO });
  },
  frag: D_SKY + `
// ===================================================== S01 一滴雨
// iP[0]: 雨滴中心.xyz, 可见度 | iP[1]: 拉伸(+运动/-压扁), 撞击后时间 s, 镜头水珠半径, 镜头水珠时间
// iP[2]: 飞向镜头的子水珠.xyz, 可见 | iP[3]: 镜头水珠中心 uv, 相机高度(散景漂移), 慢动作时间
const vec3 HC=vec3(${S01.HC.map(x=>x.toFixed(5)).join(',')});   // 礼帽中心（帽檐中面），I(原点) 在帽檐上（由 JS 计算）
const float PHI_I=${S01.PHI.toFixed(4)};
const float BR=.205;                          // 帽檐半径（造型同 pelican.glsl：两侧上翘、前沿下压）
const float RDROP=.0046;
float hatCurl(vec2 h){ return h.x*h.x*1.3-max(h.y,0.)*h.y*.7; }
// 礼帽：薄帽檐 + 包边 + 圆角帽冠（顶部压痕）+ 帽带
vec2 sdHat(vec3 p){
  vec3 h=p-HC;
  float y=h.y-hatCurl(h.xz), r=length(h.xz);
  float d=sdBox2(vec2(r-BR*.5,y),vec2(BR*.5,.0012))-.002;
  d=smin(d,length(vec2(r-BR+.0026,y+.0003))-.0034,.002);        // 包边（罗纹缎带包住帽檐外沿）
  if(r<.125){
    vec3 cp=h; cp.x*=1.12;
    float crown=sdRoundCone(cp,vec3(0,.01,0),vec3(0,.09,0),.098,.084)/1.12;
    crown=smax(crown,h.y-.128,.022);
    crown=smax(crown,-sdEllipsoid(h-vec3(0,.142,-.005),vec3(.022,.03,.075)),.02);
    d=min(d,crown);
  }
  return vec2(d,20.);
}
vec3 brimN(){ vec2 h=-HC.xz; return normalize(vec3(-2.6*h.x,1.,1.4*max(h.y,0.))); }   // I 处帽檐法线
mat3 impFrame(){ vec3 n=brimN(); vec3 t1=normalize(cross(n,vec3(0,0,1))); vec3 t2=cross(t1,n); return mat3(t1,n,t2); }
// 皇冠水花（局部坐标：y 沿帽檐法线）。s = 撞击后秒数（慢动作画面时间）
float sdCrown(vec3 q,float s){
  float rc=.0024+.0105*(1.-exp(-s*2.6));
  float hc=.0118*smoothstep(0.,.42,s)*(1.-.86*smoothstep(.72,1.65,s));
  float r=length(q.xz), th=atan(q.z,q.x+1e-9);
  float yy=sat(q.y/max(hc,1e-4));
  float rr=rc*(1.+.44*yy*yy+.032*sin(5.*th+s*4.)+.05*cos(3.*th-2.)+.024*sin(9.*th+yy*6.+s*8.));
  // 不规则的指状冠：12 根指，各自高度/宽度随机，指尖挂一颗将要脱落的水珠
  const float NF=12.;
  float fa=(th+PI)/TAU*NF; float fk=floor(fa); float ff=fract(fa)-.5;
  float hk=hash11(fk*7.31+3.), hk2=hash11(fk*3.17+9.);
  float lobe=exp(-ff*ff*mix(14.,30.,hk2));
  float rise=smoothstep(.05,.44,s);
  float top=hc*(.62+.25*sin(th*3.+1.)*.5+(.35+.75*hk)*lobe*rise);
  float wall=abs(r-rr)-mix(.00055,.000235,yy);
  wall=smax(wall,q.y-top,.0012); wall=max(wall,-q.y);
  // 指尖水珠
  float ta=(fk+.5)/NF*TAU-PI;
  float ftop=hc*(.62+.25*sin(ta*3.+1.)*.5+(.35+.75*hk)*rise);
  float kt=sat(ftop/max(hc,1e-4));
  float rt=rc*(1.+.44*kt*kt+.032*sin(5.*ta+s*4.)+.05*cos(3.*ta-2.)+.024*sin(9.*ta+kt*6.+s*8.));
  float br=mix(.00045,.0009,hk2)*rise*(1.-.5*smoothstep(1.2,2.,s));
  vec3 tp=vec3(cos(ta)*rt,ftop+br*.6+.0012*smoothstep(.6,1.6,s)*hk,sin(ta)*rt);
  float bead=length(q-tp)-br;
  float film=length(vec2(r-rc*.8,q.y-.0002))-.0005-.0005*(1.-smoothstep(0.,.3,s));
  return min(smin(wall,bead,.0008),film);
}
vec2 map(vec3 p){
  vec2 r=sdHat(p);
  float s=iP[1].y;
  if(s>0.&&s<2.3){
    vec3 q=p*impFrame();
    float bc=length(q-vec3(0,.009,0))-.03;
    if(bc<.006){ float c=sdCrown(q,s); if(c<r.x) r=vec2(c,21.); }
    else r.x=min(r.x,bc+.003);
  }
  return r;
}

// ---------------------------------------------------- 雨滴里的倒置城市：360° 城市环境图（2D 天际线，不步进）
// d：世界方向。天际线在 R0 米外的圆柱面上；地平线以下是湿街面（倒影 + 车灯 + 霓虹溢光）
vec3 envCity(vec3 d){
  float hz=max(length(d.xz),1e-3);
  float e=d.y/hz, ph=atan(d.x,d.z+1e-9);
  const float R0=240.;
  vec2 q=vec2(ph*R0,e*R0);
  float under=step(e,0.);
  if(under>.5){ q.y=-q.y*1.6; q.x+=sin(q.y*.25+iTime*2.)*1.5; }
  float fw=1.6+abs(e)*4.;
  vec3 col=dsSky(q,.4,iTime)*vec3(.5,.72,1.3);        // 偏雨雾钢蓝：水滴里不要大面积品红
  // 司辰之眼（远处高楼外挂的红色全息，倒映在雨滴里是一个小红环）
  vec2 eq=q-vec2(-60.,150.); float er=length(eq*vec2(1.,1.1));
  col+=vec3(1.,.08,.04)*(smoothstep(3.,0.,abs(er-17.))*1.6+smoothstep(6.,0.,er)*2.)*(1.-under*.6);
  vec4 inf; float cov;
  for(int L=0;L<2;L++){
    float fL=float(L);
    cov=dsLayer(q,fL,fw,vec4(0.),vec3(0.),inf);
    if(cov<.003) continue;
    vec3 bc=mix(vec3(.02,.014,.03),vec3(.004,.004,.008),fL);
    vec4 w=dsWin(q+vec2(fL*1.6,0.),fw);
    float lr=mix(.18,.6,inf.w);
    float lit=step(1.-lr,hash12(w.yz*1.7+fL*9.1)); lit=mix(lit,lr,w.w);
    vec3 wc=mix(vec3(1.,.62,.3),vec3(.6,.8,1.),step(.66,hash12(w.yz+3.3)));
    vec3 bcol=bc+wc*w.x*lit*mix(.55,1.5,fL);
    if(L==1&&inf.x>.42){                                  // 霓虹：竖招牌 + 顶部灯箱
      float xs=(q.x-inf.z)/27.;
      float vs=smoothstep(.9,.2,abs(xs*27.+6.)/1.6)*step(abs(q.y-inf.y*.5),inf.y*.24);
      float hb=step(abs(q.y-inf.y*.88),2.)*step(abs(xs),.3);
      vec3 nc=inf.x>.72?vec3(1.,.1,.45):vec3(.12,.95,1.);
      bcol+=nc*(vs*(.65+.35*step(.5,fract(q.y*.12)))*5.+hb*3.5);
    }
    col=mix(col,bcol,cov);
  }
  // 高架上的银河线列车：一串暖色车窗从雨滴里横穿
  float tx=(116.+(iTime-.6)*181.)-q.x;
  float on=step(0.,tx)*step(tx,117.);
  float tr=on*smoothstep(3.2,.6,abs(q.y-17.))*step(.12,fract(tx/18.7))*step(fract(tx/3.6),.54);
  col+=vec3(1.,.48,.13)*tr*4.2*(1.-.85*under);
  col+=vec3(1.,.95,.85)*on*step(tx,3.)*smoothstep(3.,0.,length(vec2(tx-1.5,q.y-16.)))*14.;   // 车头灯
  col+=vec3(.5,.3,.18)*smoothstep(4.,0.,abs(q.y-14.))*on*.3;
  col+=vec3(.05,.045,.05)*smoothstep(1.,0.,abs(q.y-13.));                                       // 高架桥身
  if(under>.5){                                           // 湿街面：倒影暗、偏冷；车流红白光点
    col*=.32; col+=vec3(.01,.012,.024);
    float lane=fract(q.x/9.+iTime*.35); float lane2=fract(q.x/11.-iTime*.25+.3);
    col+=vec3(1.,.08,.03)*smoothstep(.04,0.,abs(lane-.5))*smoothstep(10.,1.,abs(q.y-24.))*1.5;
    col+=vec3(1.,.9,.7)*smoothstep(.04,0.,abs(lane2-.5))*smoothstep(10.,1.,abs(q.y-34.))*1.5;
  }
  return col;
}
// ---------------------------------------------------- 背景：变形宽银幕散景（竖椭圆），按方向生成；相机下坠时缓缓上移
vec3 bokehCol(float h){
  return h<.38?vec3(1.,.5,.17):h<.55?vec3(1.,.82,.6):h<.7?vec3(1.,.13,.48):h<.84?vec3(.12,.78,1.):h<.93?vec3(.45,.5,1.):vec3(1.,.15,.07);
}
vec3 bokeh(vec3 rd,float fall,vec2 suv){
  float yaw=atan(rd.x,rd.z+1e-9), pit=asin(clamp(rd.y,-1.,1.));
  vec2 g=vec2(yaw,pit);
  vec3 acc=vec3(0);
  for(int L=ZERO;L<3;L++){
    float fL=float(L);
    float cs=L==0?.022:(L==1?.04:.075);                   // 远 / 中 / 近（近处更大、更淡）
    vec2 a=vec2(g.x,g.y+fall*(L==0?.04:(L==1?.09:.2)))/cs+vec2(fL*7.3,fL*3.1);
    vec2 ip=floor(a-.5);
    for(int j=0;j<2;j++) for(int i=0;i<2;i++){
      vec2 c=ip+vec2(i,j); vec3 h=hash32(c+fL*17.);
      float clus=smoothstep(.38,.8,noise2(c*cs*vec2(2.2,3.4)+fL*5.));  // 成团分布，留出大片暗部
      if(h.z>mix(.02,.33,clus)*(L==2?.45:1.)) continue;
      vec2 ctr=c+.3+.4*h.xy;
      float rad=L==0?mix(.22,.32,h.x):(L==1?mix(.28,.42,h.y):mix(.35,.48,h.x));
      vec2 dp=(a-ctr)*vec2(1.,.64);                       // 竖椭圆
      float dl=length(dp);
      if(dl>rad) continue;
      float soft=rad*(L==2?.25:.1);
      float m=smoothstep(rad,rad-soft,dl)*smoothstep(rad,rad-soft,length(dp+suv*rad*.55));   // 猫眼
      float rim=.75+.5*smoothstep(rad*.55,rad*.95,dl)+.04*sin(dl/rad*28.);
      float hh=hash12(c*7.7+fL*3.);
      float inten=mix(.05,1.,pow(max(hash12(c*1.9+5.),1e-6),4.))*(L==0?1.5:(L==1?1.:.35));
      vec3 bc=bokehCol(hh);
      bc+=vec3(.25,-.05,.3)*smoothstep(rad*.75,rad,dl)*.3;    // 轴向色差的紫边
      acc+=bc*m*rim*inten;
    }
  }
  float n1=fbm2(g*1.3+vec2(0.,fall*.05));
  vec3 base=vec3(.0010,.0014,.0032)+vec3(.008,.005,.018)*n1*n1;
  base+=vec3(.025,.008,.02)*smoothstep(.15,-.5,pit)*n1;     // 下方街面的暖紫色光雾
  base+=vec3(.0,.012,.02)*smoothstep(.0,.4,g.x)*smoothstep(.2,.5,n1);
  return base+acc;
}
// ---------------------------------------------------- 解析求交
vec2 iEll(vec3 ro,vec3 rd,vec3 c,vec3 r){ vec3 oc=(ro-c)/r, d=rd/r; float a=dot(d,d), b=dot(oc,d), k=dot(oc,oc)-1.; float h=b*b-a*k; if(h<0.) return vec2(-1.); h=sqrt(max(h,0.)); return vec2(-b-h,-b+h)/a; }
vec3 nEll(vec3 p,vec3 c,vec3 r){ return normalize((p-c)/(r*r)); }
// 画外的光源方向（钠灯在帽子后方低处；左侧品红霓虹；右侧青色）——只用于高光
const vec3 LSOD=vec3(.42,.12,.9);
vec3 hiLights(vec3 rf,float sharp){
  vec3 c=vec3(1.,.14,.5)*pow(max(dot(rf,normalize(vec3(-.7,.3,.55))),1e-6),sharp)*5.;
  c+=vec3(.12,.9,1.)*pow(max(dot(rf,normalize(vec3(.8,.35,.3))),1e-6),sharp)*4.;
  c+=vec3(1.,.52,.16)*pow(max(dot(rf,normalize(LSOD)),1e-6),sharp)*8.;
  return c;
}

void mainImage(out vec4 O,vec2 fc){
  vec2 suv=(fc-.5*iResolution.xy)/iResolution.y;
  vec3 ro=iCamPos, rd=engineRay(fc);
  float tm=iTime, tw=iP[3].w;
  // ------------------------------------------------ 镜头上的水珠（5.2s 后）：倒置并放大背后的画面
  float lensR=iP[1].z, lensM=0., lr=9.;
  vec2 lc=(iP[3].xy-.5)*vec2(iResolution.x/iResolution.y,1.);
  if(lensR>0.){
    vec2 dv=suv-lc; float an=atan(dv.y,dv.x+1e-9);
    float rr=lensR*(1.+.035*sin(an*2.+1.)+.025*sin(an*3.+iP[1].w*1.5)+.022*sin(an*5.-1.)+.046*sin(an*9.+.5)*exp(-iP[1].w*8.));
    rr*=1.+.18*smoothstep(-.3,-1.,sin(an))*smoothstep(0.,.8,iP[1].w);        // 下滑时拖出泪滴形
    lr=length(dv*vec2(1.,1.08))/rr;
    lensM=smoothstep(1.,.8,lr);
    for(int i=0;i<6;i++){                                  // 撞击时溅开的卫星小水珠
      vec3 hh=hash33(vec3(float(i),4.,9.)); vec2 o=lc+(hh.xy-.5)*lensR*3.4;
      float r2=length(suv-o)/max(lensR*mix(.05,.13,hh.z)*smoothstep(0.,.08,iP[1].w),1e-6);
      if(r2<1.){ lensM=max(lensM,smoothstep(1.,.8,r2)); lr=min(lr,r2); }
    }
    if(lensM>0.){
      // 水珠是一个贴在镜头上的小透镜：倒置并放大它左上方那片散景（亮、彩色），边缘一圈全反射暗边
      float k=1.25-.5*min(lr,1.)*min(lr,1.);
      vec2 nuv=lc+vec2(-.3,.12)-(suv-lc)*k;
      rd=camRay(nuv*iResolution.y+.5*iResolution.xy,iCamPos,iCamTar,iCamLens,iCamRoll);
    }
  }
  vec3 col=vec3(0); float depth=1e3;
  // ------------------------------------------------ 1. 求交：礼帽/皇冠（步进），雨滴/子水珠/挂水（解析）
  float tHit=1e3, mHit=-1.; vec3 wC=vec3(0), wR=vec3(1); vec3 nAcc=vec3(0);
  vec3 oc=ro-vec3(HC.x,.02,HC.z); float bb=dot(oc,rd), cc=dot(oc,oc)-.26*.26, hh=bb*bb-cc;
  if(hh>0.){
    float t=max(-bb-sqrt(max(hh,0.)),0.), tmax=-bb+sqrt(max(hh,0.));
    // 步进 + 四面体法线在同一个循环里（map() 在源码里只出现一次 → 编译快）
    int ph=-1;
    for(int i=ZERO;i<76;i++){
      vec3 e=.5773*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
      vec2 h=map(ro+rd*t+(ph>=0?e*.0003:vec3(0)));
      if(ph>=0){ nAcc+=e*h.x; ph++; if(ph>3) break; continue; }
      if(h.x<.00016*t+.000024){ tHit=t; mHit=h.y; ph=0; continue; }
      t+=h.x*(h.y==21.?.54:.9); if(t>tmax||i>71) break;
    }
  }
  // 略过切线时步进收敛很慢。补求帽檐后半部抛物面的交点，避免毡面露出背景。
  if(mHit<0.&&tm>3.){
    vec3 oh=ro-HC;
    float a=1.3*rd.x*rd.x, b=1.3*rd.x*oh.x-.5*rd.y;
    float disc=b*b-a*(1.3*oh.x*oh.x-oh.y+.0032);
    if(disc>=0.&&a>.0001){
      float ts=(-b+sqrt(max(0.,disc)))/a;
      vec3 h=oh+rd*ts;
      if(ts>0.&&h.z<0.&&length(h.xz)<BR){
        tHit=ts; mHit=20.; nAcc=vec3(-2.6*h.x,1.,0.);
      }
    }
  }
  float vis=iP[0].w; vec3 dc=iP[0].xyz; float st=iP[1].x;
  if(vis>0.){                                          // 主雨滴：表面张力颤动 + 运动拉伸 / 撞击压扁
    float w=sin(tm*19.)*.035+sin(tm*11.7+1.)*.02;
    vec3 drad=RDROP*vec3(1.+w*.5,.92-w,1.+w*.4);
    if(st>0.) drad.y*=1.+st; else if(st<0.) drad*=vec3(1.8,.3,1.8);
    vec2 h=iEll(ro,rd,dc,drad);
    if(h.x>0.&&h.x<tHit){ tHit=h.x; mHit=30.; wC=dc; wR=drad; }
  }
  // 帽檐边缘不断滴下的一线雨水（挂在包边下的水珠逐渐长大、落下）
  for(int i=ZERO;i<7;i++){
    float fi=float(i); vec3 h3=hash33(vec3(fi,7.,3.));
    float th=PHI_I-.55+fi*.16+h3.x*.06;
    vec2 e2=vec2(cos(th),sin(th))*(BR-.002);
    vec3 ep=HC+vec3(e2.x,hatCurl(e2)-.0045,e2.y);
    float cyc=fract(tw*mix(.35,.6,h3.y)+h3.z);
    float grow=smoothstep(0.,.75,cyc);
    float fall=max(cyc-.75,0.)/.25;
    float rr=mix(.0007,.0021,grow);
    vec3 c=ep-vec3(0.,rr*.9+fall*fall*.12,0.);
    vec3 r3=vec3(rr,rr*(1.15+fall*1.5),rr);
    vec2 hx=iEll(ro,rd,c,r3);
    if(hx.x>0.&&hx.x<tHit){ tHit=hx.x; mHit=32.; wC=c; wR=r3; }
  }
  float s=iP[1].y;
  if(s>.2&&s<2.3){                                     // 皇冠溅出的子水珠
    mat3 F=impFrame();
    for(int i=ZERO;i<16;i++){
      float fi=float(i); vec3 h3=hash33(vec3(fi,3.1,7.7));
      float th=(fi+.5)/16.*TAU+h3.x*.3, s0=.24+.22*h3.y;
      float rc=.0024+.0105*(1.-exp(-s0*2.6));
      vec3 p0=vec3(cos(th)*rc*1.6,.0135*1.4,sin(th)*rc*1.6);
      if(s<=s0-.1) continue;
      float u=max(s-s0,0.);
      vec3 v0=vec3(cos(th)*mix(.005,.015,h3.z),mix(.01,.024,h3.x),sin(th)*mix(.005,.015,h3.z));
      vec3 pl=p0+v0*u+vec3(0,-.012,0)*u*u;
      float rr=max(.000001,mix(.0005,.0011,h3.z)*smoothstep(-.1,.05,s-s0));
      vec3 wr=vec3(rr,rr*(1.+.8*smoothstep(.2,0.,u)),rr);
      vec2 hx=iEll(ro,rd,F*pl,wr);
      if(hx.x>0.&&hx.x<tHit){ tHit=hx.x; mHit=31.; wC=F*pl; wR=wr; }
    }
  }
  if(iP[2].w>0.){                                      // 飞向镜头的那一颗
    vec3 fr=vec3(.0009);
    vec2 hx=iEll(ro,rd,iP[2].xyz,fr);
    if(hx.x>0.&&hx.x<tHit){ tHit=hx.x; mHit=33.; wC=iP[2].xyz; wR=fr; }
  }
  // 帽檐下方、焦外的风衣肩线：暗色湿面 + 琥珀轮廓光
  float tSh=-1.;
  if(mHit<0.){
    vec3 shc=HC+vec3(0.,-.44,-.01); vec3 shr=vec3(.25,.13,.19);
    vec2 hx=iEll(ro,rd,shc,shr);
    if(hx.x>0.){ tSh=hx.x; vec3 p=ro+rd*hx.x, n=nEll(p,shc,shr);
      float rim=pow(max(1.-dot(n,-rd),1e-6),3.);
      col=vec3(.004,.004,.006)+vec3(1.,.5,.15)*rim*.35*sat(dot(n,normalize(LSOD))+.4)+vec3(.6,.1,.4)*.02*sat(-n.x);
      depth=hx.x; mHit=40.; }
  }
  // ------------------------------------------------ 2. 着色
  vec3 L1=normalize(LSOD);                            // 画外的钠灯（琥珀），在帽子后方低处 → 帽檐包边上的轮廓高光
  vec3 LC=vec3(1.,.5,.15);
  vec3 bg=vec3(0);
  // 背景散景只算一次：飞向镜头的近处水珠折射的是画面里的散景（而不是城市环境图）
  vec3 bdir=rd; bool useBg=mHit<0.||(mHit==30.&&vis<1.);
  // 皇冠水膜很薄：透射光几乎不偏折。身后若是帽檐 → 暗毡面；否则 → 背景散景
  float behindBrim=0.;
  if(mHit==21.){
    vec3 pc=ro+rd*tHit; float tp=rd.y<0.?-(pc.y+.001)/rd.y:1e3; vec3 qb=pc+rd*tp;
    behindBrim=smoothstep(BR+.014,BR-.014,length(qb.xz-HC.xz))*smoothstep(.22,.015,tp);
    bdir=normalize(rd+.08*nAcc/max(length(nAcc),1e-9));
    useBg=true;
  }
  if(mHit==33.){ vec3 pp=ro+rd*tHit, nn=nEll(pp,wC,wR); bdir=refract(rd,nn,1./1.33); bdir=normalize(bdir-nn*.9); useBg=true; }
  if(useBg) bg=bokeh(bdir,iP[3].z,suv);
  if(mHit<0.){
    col=bg; depth=1e3;
    if(tm<3.5){                                         // 下坠段：同速下落、几乎静止的焦外雨滴（暗心亮边）
      for(int i=0;i<5;i++){
        vec3 hh=hash33(vec3(float(i),1.,2.));
        vec2 c=vec2(mix(-1.05,1.05,hh.x),mix(-.42,.42,hh.y))-vec2(0.,1.6*max(tm-3.,0.)*max(tm-3.,0.)+.006*tm);
        float r=mix(.04,.13,hh.z), dl=length((suv-c)*vec2(1.,.8))/r;
        if(dl<1.){ float m=smoothstep(1.,.86,dl);
          col=mix(col,col*.55+vec3(.004,.005,.01),m*.7);
          col+=m*(vec3(.25,.22,.4)*smoothstep(.7,.98,dl)*.18+mix(vec3(1.,.35,.6),vec3(.3,.8,1.),hh.x)*.1*smoothstep(.45,0.,length((suv-c)/r-vec2(.25,-.35)))); }
      }
    }
  }else if(mHit<39.){
    vec3 p=ro+rd*tHit; depth=tHit;
    vec3 n, d0=rd, d1=rd; float w0=0., w1=0., ek=1.; vec3 base=vec3(0);
    if(mHit>=30.){
      // 水：进入、离开两次折射 → 查城市环境图（倒置城市）；外表面菲涅尔反射
      n=nEll(p,wC,wR);
      vec3 r1=refract(rd,n,1./1.33);
      vec2 h2=iEll(p+r1*1e-6,r1,wC,wR*1.0001);
      vec3 p2=p+r1*max(h2.y,0.), n2=nEll(p2,wC,wR);
      vec3 r2=refract(r1,-n2,1.33); if(dot(r2,r2)<.5) r2=reflect(r1,-n2);
      float F=fresnel(n,rd,.02);
      d0=reflect(rd,n); w0=F*1.4; d1=r2; w1=(1.-F)*(mHit==30.?1.55:1.1);
      float sharp=mHit==30.?1600.:(mHit==32.?500.:300.);
      base=hiLights(d0,sharp)*(mHit==30.?1.2:2.);
      base+=LC*pow(max(dot(r2,L1),1e-6),60.)*.6;
      if(mHit==33.){ w1=0.; base+=(1.-F)*bg*1.22+vec3(.2,.61,.9)*F*.8; }                         // 透过水珠的钠灯焦散
      if(mHit==32.) base+=LC*pow(max(dot(d0,L1),1e-6),80.)*3.;
    }else if(mHit==21.){
      // 皇冠水花：透明薄水膜（透出暗色帽檐）+ 菲涅尔反射 + 边缘高光
      n=nAcc/max(length(nAcc),1e-9);
      float F=fresnel(n,rd,.02);
      d0=reflect(rd,n); w0=F*.66+.035; d1=refract(rd,n,1./1.33); w1=0.;
      base=hiLights(d0,260.)*1.5+LC*pow(max(dot(d0,L1),1e-6),120.)*5.+vec3(.003,.004,.008);
      float edge=F+.15*smoothstep(.004,.015,p.y);
      base+=mix(vec3(.062,.34,.55),vec3(.56,.09,.27),sat(.5+n.x))*(.046+.55*edge);
      base+=LC*.65*smoothstep(.6,.99,n.y);
      base+=(.18+.82*noise3(p*700.+tw*3.))*vec3(.022,.055,.087)*smoothstep(.0035,0.,p.y);
      base+=(1.-F)*mix(bg*.35,vec3(.006,.009,.012)+LC*.014,behindBrim);          // 透过水膜：背景散景 / 暗帽檐
    }else{
      // 礼帽：湿毛毡（细绒法线 + 绒面光泽）+ 罗纹缎带包边 + 毡面上的小水珠
      n=nAcc/max(length(nAcc),1e-9);
      vec3 n0=n;
      vec3 h=p-HC; float r=length(h.xz);
      vec2 uv=h.xz;
      float ndv=abs(dot(n,rd));
      float fp=tHit*.0012/max(ndv,.06);                               // 像素足迹（含掠射角拉伸）：细节淡出，避免闪烁
      float fz=sat(1.-fp*900.);
      n=normalize(n+.12*fz*vec3(noise3(p*1500.)-.5,0.,noise3(p*1300.+3.)-.5));
      float edge=smoothstep(BR-.0075,BR-.0055,r);
      float rib=sin(atan(h.z,h.x+1e-9)*1500.);
      if(edge>.5) n=normalize(n+.1*rib*sat(1.-fp*3000.)*normalize(vec3(-h.z,0.,h.x)));
      float g=fbm2(uv*55.);
      vec3 alb=vec3(.02,.019,.023)*(.6+.75*g); alb=mix(alb,vec3(.01,.01,.012),edge);
      float wet=smoothstep(.4,.66,fbm2(uv*20.+3.));
      float rough=mix(.6,.3,wet); rough=mix(rough,.42,edge);
      // 毡面上的小水珠（着色级）：暗底 + 尖锐高光
      vec2 bq=uv/.0075; vec2 bi=floor(bq), bf=fract(bq)-.5; vec3 bh=hash32(bi+11.);
      float brr=mix(.1,.28,bh.z)*step(.8,bh.x)*(1.-edge)*step(r,.19)*step(.115,r)*sat(1.-fp*160.);
      vec2 bo=(bh.xy-.5)*.35; float bd=length(bf-bo);
      float bead=brr>.001?smoothstep(brr,brr*.8,bd):0.;
      if(bead>.01){ vec2 o=(bf-bo)/max(brr,1e-3); n=normalize(mix(n,normalize(n+vec3(o.x,0.,o.y)*1.6),bead)); rough=mix(rough,.03,bead); alb*=1.-.6*bead; }
      float dif=sat(dot(n,L1)); vec3 hv=normalize(L1-rd);
      float sp=pow(max(dot(n,hv),1e-6),mix(20.,1400.,1.-rough))*mix(.25,14.,1.-rough);
      float sheen=pow(max(1.-sat(dot(n,-rd)),1e-6),5.)*(1.-wet)*.6;             // 绒面掠射光泽
      base=alb*(LC*dif*.8+vec3(.14,.11,.23))+LC*sp*mix(.7,1.4,bead)+LC*sheen*sat(dot(n,L1)+.6)*.08;
      base+=hiLights(reflect(rd,n),bead>.5?600.:60.)*(bead>.5?.7:.004*(1.-rough));
      // 帽檐包边上的琥珀细高光（画外钠灯的掠射轮廓光）
      float rimL=pow(max(1.-abs(dot(n0,-rd)),1e-6),4.)*sat(dot(n0,L1)*.8+.3);
      float lip=smoothstep(BR-.0026,BR-.0012,r);                      // 只在包边最外缘
      base+=LC*rimL*lip*1.1;
      base+=vec3(.018,.014,.023)*g*(.25+.75*ndv);
      base+=LC*edge*.023*(.75+.25*rib);
      float F=fresnel(n,rd,.04);
      d0=reflect(rd,n); w0=F*mix(.02,.14,1.-rough)*(.6+.4*g); ek=.5;
    }
    // 环境图查询放进同一个循环（城市函数在源码里只展开一次 → 编译快）
    vec3 env=vec3(0);
    for(int k=ZERO;k<2;k++){
      vec3 dd=k==0?d0:d1; float ww=k==0?w0:w1;
      if(ww>.001) env+=ww*envCity(dd);
    }
    col=base+env*ek;
    if(mHit==30.){ col*=st>0.?1./(1.+st*.5):1.; if(vis<1.) col=mix(bg,col,vis); }
  }
  // 远处雨雾里的一层冷色空气（只在背景上，轻微）
  if(depth>1.) col+=vec3(.004,.006,.012);
  // 镜头水珠：暗色弯月边 + 高光
  if(lensM>0.){
    float r=min(lr,1.);
    float shock=exp(-iP[1].w*23.);
    col*=mix(1.,.55+.45*smoothstep(.97,.75,r),lensM);
    col*=mix(1.,1.25,lensM);
    vec2 lq=(suv-lc)/max(lensR,1e-3);
    col+=vec3(.95,.9,1.)*smoothstep(.16,.0,length(lq-vec2(-.34,.42)))*1.6*lensM;
    col+=vec3(.8,.85,1.)*smoothstep(.85,1.,r)*smoothstep(1.02,.97,lr)*.25*lensM*sat(lq.y+.3);
    col=mix(col,vec3(.07,.13,.21)+vec3(.33,.3,.46)*r,shock*lensM*.34);
    col+=vec3(.28,.62,.94)*smoothstep(.83,1.,r)*lensM*.19;
    depth=mix(depth,.19,lensM);      // 镜头水珠：深度设为对焦距离 → 水珠轮廓清晰（背景散景本身已是柔光盘），避免景深采样的点状噪声
  }
  O=vec4(col,depth);
}
`
});
