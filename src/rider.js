// 骑行与飞行动力学：倒立摆平衡（会自然出现反向转把）、真实坡度/风阻/升力。
import * as THREE from 'three';
import { BIKE, clamp, lerp, smooth, damp } from './common.js';

export const PHYS = { m: 18, g: 9.81, rho: 1.225, S: 1.15, CLmax: 1.42, AR: 8, CdA: .13, CdAspread: .17, Crr: .006, h: .82 };
export const LIFTOFF = Math.sqrt(PHYS.m * PHYS.g / (.5 * PHYS.rho * PHYS.S * PHYS.CLmax)); // m/s
const GEAR = BIKE.cog / BIKE.chainring;

const STEER_SCOOP = .42; // 捞鱼时把车把拨开，给脖子让位
export function createRider(track, ocean) {
  const r = {
    s: 760, d: 0, v: 6, psi: 0, lean: 0, leanV: 0, steer: 0, y: 0, vy: 0, air: false, airT: 0, pitch: 0, pitchV: 0, wheelie: 0, bodyY: 0, bodyV: 0,
    crank: 0, crankV: 0, rear: 0, front: 0, frontV: 0, spread: 0, flapPhase: 0, flapAmp: 0, thrust: 0, CL: 0, lift: 0, liftRatio: 0, crouch: 0, flight: 0,
    scoop: 0, jaw: 0, fill: 0, fishKick: 0, swallow: 0, headYaw: 0, headPitch: 0, brake: 0, wet: 0, pedalling: 0, load: 0, stand: 0, bell: 0, fishState: 0, fishT: 0,
    auto: true, input: { up: 0, down: 0, left: 0, right: 0, space: 0, hop: 0, wheelie: 0 }, events: [], pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), kappa: 0, slope: 0, laps: 0, look: 0, lookT: 3, gapU: -1, best: 0, ax: 0, side: 1, sLast: 0,
  };
  const L = track.length, a = track.sample(0), b = track.sample(0), gapEnd = track.gap.end, X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(), rt = new THREE.Vector3(), fw = new THREE.Vector3(), prev = new THREE.Vector3();
  const inGap = s => { s = track.wrap(s); return s > 0 && s < gapEnd - .5; };
  const toLip = () => L - track.wrap(r.s); // 距起飞唇口

  // 海湾上空的理想高度线
  const PATH = [[0, 14.0, .16], [14, 14.6, -.06], [40, 8.6, -.30], [64, 2.3, -.17], [78, .02, 0], [96, .02, .0], [112, 1.9, .16], [128, 4.6, .10], [141, 3.75, -.13]];
  function path(x) { let i = 0; while (i < PATH.length - 2 && x > PATH[i + 1][0]) i++; const p = PATH[i], n = PATH[i + 1], h = n[0] - p[0], u = clamp((x - p[0]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
    const y = (2 * u3 - 3 * u2 + 1) * p[1] + (u3 - 2 * u2 + u) * h * p[2] + (3 * u2 - 2 * u3) * n[1] + (u3 - u2) * h * n[2];
    const dy = ((6 * u2 - 6 * u) * p[1] + (3 * u2 - 4 * u + 1) * h * p[2] + (6 * u - 6 * u2) * n[1] + (3 * u2 - 2 * u) * h * n[2]) / h;
    const ddy = ((12 * u - 6) * p[1] + (6 * u - 4) * h * p[2] + (6 - 12 * u) * n[1] + (6 * u - 2) * h * n[2]) / (h * h); return [y, dy, ddy]; }

  function autopilot() { // 演示：巡航 → 冲刺 → 展翼 → 飞越 → 捞鱼 → 落地
    const D = toLip(); let vt = 6.6; const o = { drive: 0, brake: 0, spread: 0, flap: 0, tuck: 0, wheelie: 0, dt: 0 };
    if (D < 330 || inGap(r.s)) { vt = 14.3; o.tuck = smooth(330, 250, D); }
    if (D < 104) o.spread = 1; if (D < 90 && r.v < 14.2) o.flap = smooth(90, 60, D);
    if (!r.air) { let k = 0; for (let i = 0; i < 8; i++) k = Math.max(k, Math.abs(track.sample(r.s + i * 4, b).kappa)); vt = Math.min(vt, Math.sqrt(5.2 / Math.max(k, 1e-3))); const land = track.wrap(r.s); if (land < 300 && land > gapEnd) vt = Math.min(vt, lerp(12, 6.6, smooth(gapEnd, 280, land))); }
    o.drive = clamp((vt - r.v) * .9, 0, D < 330 ? lerp(.62, .42, smooth(8, 11, r.v)) : 1); // 冲刺慢慢加上去 o.brake = clamp((r.v - vt - .8) * .35, 0, 1);
    const s = track.wrap(r.s); if (s > 392 && s < 418) o.wheelie = 1; o.dt = Math.sin(r.s * .021) * .55 * smooth(200, 330, D);
    return o;
  }
  function manual() { const i = r.input, o = { drive: i.up, brake: i.down, spread: i.space, flap: 0, tuck: 0, wheelie: i.wheelie, dt: null, turn: i.right - i.left };
    o.tuck = i.up * smooth(8, 11, r.v) * (1 - i.space); if (i.space && i.up) o.flap = 1; if (toLip() < 22 && r.v > 7) o.spread = 1; return o; }

  function step(dt) {
    const P = PHYS, was = r.air, c = r.auto ? autopilot() : manual(), gap = inGap(r.s); track.sample(r.s, a);
    const vv = Math.max(r.v, 3);
    // —— 空气动力
    r.spread = damp(r.spread, r.air && gap ? 1 : c.spread, c.spread > r.spread ? 2.1 : 1.7, dt); const qd = .5 * P.rho * r.v * r.v, sp = smooth(.25, .95, r.spread);
    let CLt = sp * .95, flapWant = c.flap, ayd = 0;
    if (r.air) {
      const x = track.wrap(r.s); r.airT += dt;
      if (gap) { const [y, dy, ddy] = path(x), wave = ocean ? ocean.heightAt(r.pos.x, r.pos.z) * smooth(3, .8, y) : 0; const off = r.auto ? 0 : (r.input.space ? 1.5 : 0) * Math.sin(Math.PI * x / gapEnd);
        ayd = ddy * r.v * r.v + 9 * (y + off + wave - r.y) + 5 * (dy * r.v - r.vy); flapWant = Math.max(flapWant, clamp((15.2 - r.v) * .5 + dy * 2.2, 0, 1)); }
      else { const hgt = r.y - a.pos.y; ayd = r.auto || !c.spread ? -3.0 - r.vy * 2.2 : 6 * (clamp(1.6, 0, 3) - hgt) - 4 * r.vy; if (c.spread && r.v < LIFTOFF) flapWant = Math.max(flapWant, .5); }
      CLt = clamp(P.m * (P.g + ayd) / Math.max(qd * P.S, 1), 0, P.CLmax * (1.12 + .55 * r.flapAmp)) * sp;
    } else if (toLip() < 9 && c.spread) CLt = P.CLmax * sp; else if (!r.auto && c.spread) CLt = P.CLmax * sp;
    r.CL = damp(r.CL, CLt, 9, dt); r.lift = qd * P.S * r.CL; r.maxRatio = qd * P.S * P.CLmax * sp / (P.m * P.g); r.liftRatio = damp(r.liftRatio, r.air ? r.lift / (P.m * P.g) : r.maxRatio, 8, dt);
    r.flapAmp = damp(r.flapAmp, flapWant * sp, 3.2, dt); r.flapPhase += dt * (2 * Math.PI) * lerp(1.5, 2.5, r.flapAmp);
    const beat = Math.max(0, -Math.cos(r.flapPhase)); // 下扑产生推力
    const thrust = r.flapAmp * (r.air ? 92 : 62) * beat * 1.6, drag = qd * (P.CdA * (1 - .25 * c.tuck) + P.CdAspread * .35 * sp + P.S * r.CL * r.CL / (Math.PI * P.AR * .85));
    // —— 传动：脚能跟上才有驱动力，跟不上就飞轮滑行
    const wheelW = r.v / BIKE.wheelR, crankSync = wheelW * GEAR, spinMax = 19.5; let drive = 0;
    const canPedal = c.drive > .02 && !r.air && crankSync < spinMax; r.pedalling = damp(r.pedalling, canPedal || (r.air && gap) ? 1 : 0, 6, dt);
    if (canPedal) { drive = Math.min(c.drive * 420 / Math.max(r.v, 2.5), 78) * (.72 + .56 * Math.pow(Math.sin(r.crank), 2)) * (1 - smooth(spinMax - 2, spinMax, crankSync)); r.crankV = damp(r.crankV, crankSync, 14, dt); }
    else r.crankV = damp(r.crankV, r.air && gap ? 5.4 * (1 - r.scoop) : crankSync < spinMax && !r.air && c.brake < .1 && Math.abs(a.kappa) < .02 && r.v < 9 ? crankSync * .98 : 0, 2.6, dt);
    r.crank += r.crankV * dt;
    const slope = r.air ? 0 : a.slope / Math.hypot(1, a.slope), brk = c.brake * 80; r.brake = damp(r.brake, c.brake, 8, dt);
    const N = Math.max(0, P.m * P.g - r.lift), water = r.air && gap && r.scoop > .5 ? 6 : 0, ax = (drive + thrust - drag - water - (r.air ? 0 : P.Crr * N + P.m * P.g * slope + brk)) / P.m - (r.air ? P.g * clamp(r.vy / Math.max(r.v, 5), -.5, .5) : 0);
    r.ax = damp(r.ax, ax, 10, dt); r.v = clamp(r.v + ax * dt, r.auto ? 1.5 : 0, 21); r.best = Math.max(r.best, r.v);
    // —— 平衡：通过转把让支点去追质心
    track.sample(r.s + r.v * .42, b); let kd = b.kappa; const free = gap || r.air; const dT = c.dt === null ? clamp(r.d + c.turn * 1.9, -1.75, 1.75) : c.dt;
    if (free) { r.psi = damp(r.psi, clamp(((r.auto ? 0 : gap ? c.turn * 5 : clamp(r.d + c.turn * 3, -1.75, 1.75)) - r.d) * .05, -.2, .2), 1.6, dt); r.d += r.v * Math.sin(r.psi) * dt; if (!gap) r.d = clamp(r.d, -2, 2); const target = clamp(-r.psi * 1.2 + a.kappa * r.v * r.v / P.g, -.5, .5) + r.scoop * .30 * -r.side; r.lean = damp(r.lean, target, 3, dt); r.leanV = 0; r.steer = damp(r.steer, r.scoop * STEER_SCOOP * r.side, 5, dt); r.kappa = a.kappa; }
    else {
      kd += clamp((-(c.turn ? 2.6 : 1.0) * clamp(r.d - dT, -1.5, 1.5) - (c.turn ? 2.4 : 1.7) * vv * r.psi) / (vv * vv), -.05, .05); const phid = clamp(Math.atan(vv * vv * kd / P.g), -.72, .72);
      let k = (P.g * Math.tan(r.lean) + P.h * (15 * (r.lean - phid) + 6.4 * r.leanV) / Math.cos(r.lean)) / (vv * vv); k = clamp(k, -.42, .42); r.kappa = k;
      const acc = (P.g * Math.sin(r.lean) - vv * vv * k * Math.cos(r.lean)) / P.h + Math.sin(r.crank) * .9 * r.pedalling * (1 + r.stand); r.leanV += acc * dt; r.lean += r.leanV * dt;
      const oneMinus = 1 - r.d * a.kappa; r.psi += r.v * (k - a.kappa / oneMinus) * dt; r.psi = clamp(r.psi, -.5, .5); r.d += r.v * Math.sin(r.psi) * dt; r.d = clamp(r.d, -2.0, 2.0);
      r.steer = damp(r.steer, Math.atan(BIKE.wheelbase * k / Math.max(.6, Math.cos(r.lean))), 26, dt);
    }
    const sPrev = track.wrap(r.s); r.s += r.v * Math.cos(r.psi) * dt / (free ? 1 : 1 - r.d * a.kappa); const sNow = track.wrap(r.s); if (sNow < sPrev - L / 2) { r.laps++; }
    // —— 竖直方向
    track.sample(r.s, a); const gapNow = inGap(r.s); const ground = gapNow ? -99 : a.pos.y;
    if (!r.air) { const vyRoad = r.v * a.slope; r.lastVy = damp(r.lastVy ?? 0, vyRoad, 30, dt);
      if (gapNow || r.input.hop || (r.liftRatio > 1.0 && c.spread && !r.auto)) { r.air = true; r.airT = 0; r.vy = Math.max(vyRoad, gapNow ? (r.lastVy || 0) : 0) + (r.input.hop ? 2.7 : 0); r.input.hop && r.events.push(['hop']); (gapNow) && r.events.push(['takeoff', { speed: r.v }]); r.input.hop = 0; r.sLip = r.s; }
      else { r.y = ground; r.vy = vyRoad; } }
    if (r.air) { const ay = r.lift / P.m - P.g; r.vy += ay * dt; r.y += r.vy * dt; if (gapNow && ocean) r.y = Math.max(r.y, ocean.heightAt(r.pos.x, r.pos.z) + .03);
      if (r.y <= ground && !gapNow) { const imp = r.v * a.slope - r.vy; r.y = ground; r.air = false; r.events.push(['land', { impact: imp, long: r.airT > 2 }]); r.bodyV -= imp * .55; r.pitchV -= imp * .15; r.airT = 0; } }
    r.load = damp(r.load, r.air ? r.lift / (P.m * P.g) : r.liftRatio * .8 * sp, 7, dt); r.flight = damp(r.flight, r.air && r.spread > .5 ? 1 : 0, 2.6, dt);
    // —— 俯仰
    let pt; if (r.air) pt = clamp(Math.atan2(r.vy, Math.max(r.v, 4)) * .8 + (gapNow ? .03 : 0) + (gapNow ? .22 * smooth(gapEnd - 12, gapEnd - 1, track.wrap(r.s)) : 0), -.42, .34) - .12 * r.scoop; else { track.sample(r.s + BIKE.wheelbase, b); const front = inGap(r.s + BIKE.wheelbase) ? a.slope : (b.pos.y - a.pos.y) / BIKE.wheelbase; pt = Math.atan(front); }
    r.wheelie = damp(r.wheelie, c.wheelie && !r.air ? 1 : 0, c.wheelie ? 2.4 : 4, dt); pt += r.wheelie * (.50 + .05 * Math.sin(r.s * .9));
    const kP = r.air ? 26 : 900; r.pitchV += ((pt - r.pitch) * kP - r.pitchV * 2 * Math.sqrt(kP) * .9) * dt; r.pitch += r.pitchV * dt;
    if (r.air && !gapNow && !inGap(r.s + BIKE.wheelbase)) { track.sample(r.s + BIKE.wheelbase, b); const mn = Math.asin(clamp((b.pos.y - r.y) / BIKE.wheelbase, -1, 1)); if (r.pitch < mn) { r.pitch = mn; r.pitchV = Math.max(r.pitchV, 0); } } // 前轮不许扎进路面
    // —— 身体弹簧（路感）
    const rough = r.air ? 0 : (Math.sin(r.s * 7.3) * .4 + Math.sin(r.s * 17.7 + 1.3) * .35 + Math.sin(r.s * 41.) * .25) * (toLip() < 9 || (track.wrap(r.s) > gapEnd && track.wrap(r.s) < gapEnd + 14) ? 2.4 : .55); r.bodyV += (-r.bodyY * 240 - r.bodyV * 17 + rough * Math.min(r.v, 12) * .32) * dt; r.bodyY = clamp(r.bodyY + r.bodyV * dt, -.055, .05);
    // —— 轮速
    r.rear += (r.air ? (r.rearV = damp(r.rearV || 0, r.pedalling * r.crankV / GEAR, .5, dt)) : (r.rearV = wheelW)) * dt; const fT = r.air || r.wheelie > .15; r.frontV = fT ? damp(r.frontV, 0, .12, dt) : wheelW; r.front += r.frontV * dt;
    // —— 捞鱼
    const x = sNow; if (gapNow && x > 60) { const go = x > 72 && x < 98 ? 1 : 0; r.scoop = damp(r.scoop, go, go ? 4.2 : 3.4, dt); r.jaw = damp(r.jaw, x > 77 && x < 94 ? 1 : 0, x < 94 ? 7 : 5, dt); if (x > 88 && r.fishState === 0) { r.fishState = 1; r.fishT = 0; r.events.push(['scoop']); } if (x > 90) r.fill = damp(r.fill, 1, 3.2, dt); }
    else { r.scoop = damp(r.scoop, 0, 4, dt); if (r.fishState === 0) r.jaw = damp(r.jaw, 0, 5, dt); }
    if (r.fishState) { r.fishT += dt; r.fishKick = r.fishState === 1 ? clamp(r.fishT, 0, 1) * (.55 + .45 * Math.sin(r.fishT * 2.1)) * (1 - smooth(7, 9, r.fishT)) : 0;
      if (r.fishState === 1 && r.fishT > 9.6 && !r.air) { r.fishState = 2; r.fishT = 0; r.events.push(['gulp']); }
      if (r.fishState === 2) { r.swallow = smooth(0, .7, r.fishT) * smooth(3.2, 2.3, r.fishT); r.fill = damp(r.fill, r.fishT > .8 ? 0 : 1, 2.2, dt); r.jaw = damp(r.jaw, r.fishT < 2 ? .16 : 0, 5, dt); if (r.fishT > 3.6) { r.fishState = 3; r.fill = 0; } }
      if (r.fishState === 3 && x > 600) r.fishState = 0; }
    r.wet = r.scoop > .4 ? 1 : damp(r.wet, 0, .12, dt); r.crouch = damp(r.crouch, r.air ? .0 : c.tuck * (1 - r.spread * .5) + r.brake * .2, 2.4, dt); r.stand = damp(r.stand, c.drive > .8 && r.v < 5 && !r.air ? 1 : 0, 3, dt); r.bell = damp(r.bell, 0, 3, dt);
    // —— 目光
    r.lookT -= dt; if (r.lookT < 0) { r.lookT = 1.4 + Math.random() * 3.4; r.look = Math.random() < .45 ? 0 : (Math.random() * 2 - 1) * .55; } const calm = (1 - r.flight) * (1 - r.crouch);
    r.headYaw = damp(r.headYaw, -clamp(b.kappa * 9, -.4, .4) + r.look * calm, 6, dt); r.headPitch = damp(r.headPitch, -r.swallow * .85 + r.flight * (1 - r.scoop) * .02, 7, dt);
    // —— 位姿
    prev.copy(r.pos); track.sample(r.s, a); r.pos.copy(a.pos).addScaledVector(a.right, r.d); r.pos.y = r.y; r.slope = a.slope;
    fw.copy(a.tan).setY(0).normalize(); rt.copy(a.right); const cp = Math.cos(r.psi), spn = Math.sin(r.psi); fw.multiplyScalar(cp).addScaledVector(rt, spn).normalize(); up.set(0, 1, 0); const left = rt.crossVectors(up, fw); m4.makeBasis(left, up, fw); r.quat.setFromRotationMatrix(m4);
    r.yaw = Math.atan2(fw.x, fw.z); q.setFromAxisAngle(X, -r.pitch); r.quat.multiply(q); q.setFromAxisAngle(Z, r.lean); r.quat.multiply(q); // +X 是左；正 lean = 右倾
    r.vel.copy(fw).multiplyScalar(r.v); r.vel.y = r.air ? r.vy : r.v * a.slope; r.gapU = gapNow ? x / gapEnd : -1;
    return r;
  }
  function warp(s, v = 7) { Object.assign(r, { s, v, d: 0, psi: 0, lean: 0, leanV: 0, air: false, vy: 0, spread: 0, fill: 0, fishState: 0, scoop: 0, jaw: 0, flight: 0, pitch: 0, pitchV: 0, swallow: 0, CL: 0, flapAmp: 0 }); step(1 / 120); }
  return { r, step, warp, inGap, toLip };
}
