/* =====================================================================
   world.js — 澜港共享世界的 JS 侧
   与 world.glsl 数值完全一致的常量、S02 航拍路径、列车放置、车流公式。在所有镜头之前加载。
   ---------------------------------------------------------------------
   速查（单位米，y 向上，地面 y=0，立交圆心在原点；方位角 a = atan2(z, x)；
         俯视且画面上方为 -z 时，a 增大 = 顺时针。列车、S02 相机螺旋都沿 a 增大方向 = 顺时针）
     LJ.R0 LJ.DR LJ.H0 LJ.DH LJ.HW …   常量，与 GLSL 的 LJ_* 同名同值（见 world.glsl 文件头）
     LJ.ringR(i) / LJ.ringH(i)         第 i+1 层（i=0..8）环中心线半径 / 桥面顶高
     LJ.laneU(l, i) / LJ.deckH(i,a,u)  环上车道 l（0..3）的横向偏移 / 方位角 a、偏移 u 处计入匝道缓坡的桥面高度
     LJ.rampA(j, r) / LJ.rampH(r)      匝道 j（0..8）在半径 r 处的中心线方位角 / 桥面顶高
     LJ.polar(a, r, y)                 → [x,y,z]
     LJ.b10C(f)                        第十层断桥中心线 f∈[0,1] → [半径, 桥面顶高]；方位角 LJ.B10_A0 + f*LJ.B10_SPAN；断口 f=1
     LJ.b10Tip                         断口桥面中心点 [x,y,z]（S05 起跳点）
     ljCam(u)                          S02 航拍路径（u∈[0,1] ↔ S02 的 0..9s）→ {pos,tar,lens,roll}
                                       S10 的 1.6 倍速段用 ljCam(段内秒数*1.6/9)，末帧和 S11 首帧都用 ljCam(0)
     ljCamOrbit(az, pitchDeg, dist, tarY, lens)  以立交圆心为目标的轨道相机（pitchDeg<90）
     LJ.trainA(t)                      默认时刻表：车头方位角（弧度）；GLSL 侧 ljTrainA(t) 同公式。各镜头可自定并经 iP 传给 W_TRAIN
     LJ.S02_TRAIN(t)                   S02 用的车头方位角（5.5s 从右侧入画）
     LJ.trainCars(headA)               → 8 节车厢 [{k, a, pos:[x,y,z](车厢中心、轨面高度), dir:[x,0,z](行驶方向单位向量), roof:[x,y,z](车顶中心)}]
                                       k=0 车头 … k=7 车尾；k=6 = 第 7 节（车顶 AI 机柜，LJ.CAB_X 为机柜沿车长偏移）
     LJ.carFrame(headA, k, local)      车厢局部坐标 [x沿行驶方向, y自轨面向上, z向外] → 世界坐标（S05 落点/S06 舱口对齐用）
     LJ.cars(t, filter?)               → 车辆 [{pos, dir, col:'W'|'R', type:'ring'|'ramp', lvl, lane}]，与 GLSL wLane 同一公式
                                       （t = 车流时间 W_CART；pos 为两盏灯中心，离路面 0.7m；filter(pos) 返回 false 的丢弃）
     LJ.power(r, id, outR, t)          断电因子，与 GLSL wPower 同公式（S11 叠加层/音频可用）
     wHash(a, b)                       与 GLSL wHash 逐位一致的整数哈希 → [0,1)
   phrases（招牌文字）在本文件里直接注册进 PHRASES，所以 world.glsl 的 T_W_* 宏在任何构建里都存在。
   ===================================================================== */
Object.assign(PHRASES, {
  W_YITI: '義體維修24H', W_DAYA: '大押', W_RAMEN: 'ラーメン', W_LONGJI: '龍脊', W_PELEX: '鹈鹕快递', W_PELEX2: '喉囊即达',
  W_SHICHEN: '司辰', W_GUARD: '守护每一滴雨', W_B10: '第十层', W_B10B: '1997年停建', W_GINGA: '銀河線', W_DOT: '·', W_SLOGAN: '司辰·守护每一滴雨',
});

function wHU(x) {
  x >>>= 0;
  x = (x ^ (x >>> 16)) >>> 0; x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0; x = Math.imul(x, 0x846ca68b) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0; return x;
}
function wHash(a, b) { return (wHU(((a >>> 0) + wHU(((b >>> 0) + 1013904223) >>> 0)) >>> 0) >>> 8) / 16777216; }

const LJ = {
  R0: 34, DR: 19.5, H0: 8, DH: 4.6, HW: 6.5, R8: 190, H8: 44.8,
  RAMP_HW: 4.5, RAMP_A0: -1.5707963, RAMP_TW: .95,
  TRACK_R: 200.5, TRACK_Y: 44.8, PILLAR_R: 11, PILLAR_H: 96,
  B10_A0: .97, B10_SPAN: .7, B10_RE: 161, B10_Y: 76,
  CAR_L: 17.5, CAR_P: 18.6, CAB_X: -1.5, GAL_A0: 1.25, GAL_A1: 2.67,
  CELL: 44, ST: 11, CITY_R0: 262,
  EYE_C: [135.1, 139.0, 210.4], EYE_N: [-0.5403, 0, -0.8415], EYE_RAD: 52,
  AD_C: [-36.9, 62, -243.2], AD_N: [.1499, 0, .9887], AD_SZ: [38, 20],
  LANE_SP: 16, OCC: .36, LAMP_SP: 32, CITY_HMAX: 240, CITY_RMAX: 1500,
};
LJ.SLOPE = LJ.DH / LJ.DR; LJ.RAMP_K = LJ.RAMP_TW / (LJ.R8 - LJ.R0); LJ.B10_A1 = LJ.B10_A0 + LJ.B10_SPAN;
LJ.ringR = i => LJ.R0 + LJ.DR * i;
LJ.ringH = i => LJ.H0 + LJ.DH * i;
LJ.rampA = (j, r) => LJ.RAMP_A0 + j * TAU / 9 + LJ.RAMP_K * (r - LJ.R0);
LJ.rampH = r => LJ.H0 + (r - LJ.R0) * LJ.SLOPE;
LJ.polar = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
LJ.b10C = f => [lerp(LJ.R8 - 2, LJ.B10_RE, sstep(.15, .9, f)), lerp(LJ.H8, LJ.B10_Y, sstep(0, .8, f))];
LJ.b10Tip = LJ.polar(LJ.B10_A1, LJ.b10C(1)[0], LJ.b10C(1)[1]);
LJ.trainA = t => -2.2 + t * 30 / LJ.TRACK_R;

/* ---------- 列车放置：车头方位角 → 每节车厢 ---------- */
LJ.carFrame = (headA, k, l) => {
  const a = headA - ((k + .5) * LJ.CAR_P - l[0]) / LJ.TRACK_R, r = LJ.TRACK_R + l[2];
  return LJ.polar(a, r, LJ.TRACK_Y + l[1]);
};
LJ.trainCars = headA => {
  const out = [];
  for (let k = 0; k < 8; k++) {
    const a = headA - (k + .5) * LJ.CAR_P / LJ.TRACK_R;
    out.push({ k, a, pos: LJ.polar(a, LJ.TRACK_R, LJ.TRACK_Y), dir: [-Math.sin(a), 0, Math.cos(a)], roof: LJ.polar(a, LJ.TRACK_R, LJ.TRACK_Y + 4.1) });
  }
  return out;
};

/* ---------- 断电（与 GLSL wPower 同公式） ---------- */
LJ.power = (r, id, outR, t) => {
  if (outR < 0) return 1;
  const x = outR - r - id * 40;
  if (x < 0) return 1;
  if (x > 14) return 0;
  const fl = wHash(Math.floor(t * 15) + 100, Math.floor(id * 977)) >= .4 ? 1 : 0;
  return fl * (1 - x / 14);
};

/* ---------- 车流：与 GLSL wLane / wTrafficDeck 同一公式 ---------- */
// 一条车道上的车：返回车灯中心沿车道的弧长列表。C>0 为循环车道周长
function wLaneCars(C, dir, spd, seed, t, sMin, sMax) {
  const N = C > 0 ? Math.max(Math.floor(C / LJ.LANE_SP), 1) : 1, sp = C > 0 ? C / N : LJ.LANE_SP, res = [];
  const off = dir * spd * t;
  // 整环只遍历一个周期。首尾多取一个车位再取模，会在 S04 的 HUD 里生成重叠框。
  const n0 = Math.floor((sMin - off) / sp), n1 = C > 0 ? n0 + N - 1 : Math.floor((sMax - off) / sp);
  for (let n = n0; n <= n1; n++) {
    const nm = C > 0 ? ((n % N) + N) % N : n + 40000;
    const h = wHash(nm, seed);
    if (h < LJ.OCC) continue;
    const pos = sp * (.2 + .6 * fract(h * 13.7));
    let s = n * sp + pos + off;
    if (C > 0) s = ((s % C) + C) % C;
    if (s >= sMin && s <= sMax) res.push(s);
  }
  return res;
}
LJ.laneU = (l, i = 0) => { const u = (l < 2 ? -1 : 1) * (l === 0 || l === 3 ? 4.7 : 1.6); return i > 7.5 ? u * .55 - 2 : u; };   // 环桥面 4 车道横向位置（u=r-R；第 9 层车道挤在内侧）
// 与 ljRing 相同的匝道交汇缓坡，投影车灯也要随坡升降。
LJ.deckH = (i, a, u) => {
  const r = LJ.ringR(i) + u, period = TAU / 9;
  const da = a - LJ.rampA(0, r);
  const rn = (da - Math.round(da / period) * period) * r / hypot(1, LJ.RAMP_K * r);
  const uw = i === 0 ? max(u, 0) : i === 8 ? min(u, 0) : u;
  return LJ.ringH(i) + uw * LJ.SLOPE * (1 - sstep(LJ.RAMP_HW + 1, LJ.RAMP_HW + 16, abs(rn)));
};
LJ.cars = (t, filter) => {
  const out = [];
  for (let i = 0; i < 9; i++) {
    const R = LJ.ringR(i);
    for (let l = 0; l < 4; l++) {
      const lu = LJ.laneU(l, i), dir = l < 2 ? -1 : 1, seed = i * 4 + l, spd = 14 + 8 * wHash(seed, 77);
      const Rl = R + lu, C = TAU * Rl;
      for (const s of wLaneCars(C, dir, spd, seed, t, 0, C)) {
        const a = s / Rl, pos = LJ.polar(a, Rl, LJ.deckH(i, a, lu) + .7);
        if (filter && !filter(pos)) continue;
        out.push({ pos, dir: vmul([-Math.sin(a), 0, Math.cos(a)], dir), col: dir < 0 ? 'W' : 'R', type: 'ring', lvl: i, lane: l });
      }
    }
  }
  const L = LJ.rampLen;
  for (let j = 0; j < 9; j++) for (let l = 0; l < 2; l++) {
    const lu = l === 0 ? -2.1 : 2.1, dir = l === 0 ? -1 : 1, seed = 100 + j * 2 + l, spd = 12 + 6 * wHash(seed, 77);
    for (const s of wLaneCars(0, dir, spd, seed, t, 6, L - 6)) {
      const r = LJ.rampR(s), kr = LJ.RAMP_K * r, cf = 1 / Math.sqrt(1 + kr * kr);
      const a = LJ.rampA(j, r) + lu / (r * cf), pos = LJ.polar(a, r, LJ.rampH(r) + .7);
      if (filter && !filter(pos)) continue;
      const tng = vnorm([Math.cos(a) - kr * Math.sin(a), 0, Math.sin(a) + kr * Math.cos(a)]);
      out.push({ pos, dir: vmul(tng, dir), col: dir < 0 ? 'W' : 'R', type: 'ramp', lvl: j, lane: l });
    }
  }
  return out;
};
// 匝道弧长 s ↔ 半径 r（与 GLSL ljRampLocal 的弧长近似一致）
LJ.rampS = r => { const km = LJ.RAMP_K * (r + LJ.R0) * .5; return (r - LJ.R0) * Math.sqrt(1 + km * km); };
LJ.rampR = s => { let lo = LJ.R0, hi = LJ.R8; for (let it = 0; it < 30; it++) { const r = (lo + hi) / 2; if (LJ.rampS(r) < s) lo = r; else hi = r; } return (lo + hi) / 2; };
LJ.rampLen = LJ.rampS(LJ.R8);

/* ---------- 相机 ---------- */
// 以立交圆心为目标的轨道相机：az 方位角，pitchDeg 俯角（度，<90），dist 到目标距离，tarY 目标高度
function ljCamOrbit(az, pitchDeg, dist, tarY = 20, lens = 14) {
  const p = pitchDeg * PI / 180, tar = [0, tarY, 0];
  const pos = [Math.cos(az) * Math.cos(p) * dist, tarY + Math.sin(p) * dist, Math.sin(az) * Math.cos(p) * dist];
  return { pos, tar, lens, roll: 0 };
}
// S02 航拍：0s 高 400m、俯角 85° 正对立交圆心（龙脊母构图）→ 顺时针螺旋缓降、逐渐抬头 → 9s 高 52m（第 9 层桥面上方 7.2m）、
// 俯角约 10°，沿第 9 层弧线回望（左侧是碗形九层立交与巨柱，右侧是楼群峡谷），银河线列车迎面驶来。
// u∈[0,1]（S02 里 u=t/9）。含 0.3° 级低频无人机漂移（不抖）。u 超出 [0,1] 时夹紧。
// S10 结尾和 S11 开场用 ljCam(0)。单纯倒放整条路径才用 ljCam(1-u)。
const LJ_CAM = { phi0: 2.25, phi1: 3.62, alt0: 400, alt1: 52, rho1: 212.5, look1: -.75, lookR: 110, tarY1: 26, tarY: 26 };
function ljCam(u) {
  u = clamp(u);
  const C = LJ_CAM;
  const fa = u * (1.12 - .12 * u);                            // 下降（对数高度）：前段略快
  const alt = Math.exp(lerp(Math.log(C.alt0), Math.log(C.alt1), fa));
  const phi = C.phi0 + (C.phi1 - C.phi0) * (1 - Math.pow(1 - u, 1.5));   // 顺时针（a 增大），末段减速
  const rho0 = (C.alt0 - C.tarY) / Math.tan(85 * PI / 180);
  const rho = lerp(rho0, C.rho1, 1 - Math.pow(1 - u, 2.4));
  const pos = [Math.cos(phi) * rho, alt, Math.sin(phi) * rho];
  // 目标点：立交圆心 → 第 9 层弧线上相机后方的一点（逐渐转为沿桥回望）
  const k = sstep(.3, 1, u);
  const T1 = LJ.polar(phi + C.look1, C.lookR, C.tarY1);
  const tar0 = vlerp([0, C.tarY, 0], T1, k);
  let d = vsub(tar0, pos); const L = Math.hypot(d[0], d[1], d[2]); d = vmul(d, 1 / L);
  // 低频漂移（约 0.3°）
  const dy = (vnoise(u * 3.2 + 3.1) * .7 + vnoise(u * 8.1 + 8.2) * .3) * .3 * PI / 180;
  const dp = (vnoise(u * 2.7 + 13.7) * .7 + vnoise(u * 7.2 + 1.9) * .3) * .3 * PI / 180;
  const drift = sstep(0, .12, u);   // 首帧严格指向圆心，给 S10/S11 留同一构图
  let yy = Math.atan2(d[2], d[0]) + dy * drift, pp = Math.asin(clamp(-d[1], -1, 1)) + dp * drift;
  const dir = [Math.cos(yy) * Math.cos(pp), -Math.sin(pp), Math.sin(yy) * Math.cos(pp)];
  const roll = -.035 * Math.sin(PI * sstep(.1, .95, u));       // 转弯时轻微侧倾
  return { pos, tar: vadd(pos, vmul(dir, 100)), lens: 14, roll };
}
// S02 列车：车头方位角（前 5.4s 藏在第 9 层外侧的银河线廊道里，5.5s 从画面右侧驶出廊道入画，迎面驶向镜头）
LJ_CAM.trainV = 56;
LJ_CAM.trainA0 = LJ.GAL_A1 - 5.5 * LJ_CAM.trainV / LJ.TRACK_R;
LJ.S02_TRAIN = t => max(LJ.GAL_A0 + 8 * LJ.CAR_P / LJ.TRACK_R, LJ_CAM.trainA0 + t * LJ_CAM.trainV / LJ.TRACK_R);
