// 主角身体：把单车上的鹈鹕放到步行 / 飞行 / 游泳 / 驾驶 / 翻滚的世界里。group 原点 = 脚底，+Z 朝前。
import * as THREE from 'three'; import { createPelican } from '../pelican.js'; import { clamp, lerp, smooth, damp } from '../common.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
export const STAND = .215; // 站立时脚底在鹈鹕局部坐标里的高度（骨盆 .72，腿长 .52，留一点屈膝）
export function createPelBody({ quality = 2, palette = null, low = 0 } = {}) { // low：站姿压低多少米（鹈鹕腿短）
  const pel = createPelican({ quality, palette }), group = new THREE.Group(), rot = new THREE.Group(); group.add(rot); rot.add(pel.group); group.name = 'pelbody';
  const s = { headOff: V(), gripOff: V(), footPos: [V(), V()], footRot: [0, 0], upLocal: V(0, 1, 0), accel: V() }, w = { walk: 1, fly: 0, swim: 0, sit: 0, bike: 0, tumble: 0 }; // 各姿态权重，互相淡入淡出
  let ph = 0, t = 0, amp = 0, bob = 0; const q = new THREE.Quaternion(), qi = new THREE.Quaternion(), up = V(), F = V();
  // a = { mode:'foot'|'fly'|'swim'|'car'|'bike'|'tumble', speed(水平), vy, turn(-1..1), bank, pitch, flap(0..1), flapPhase, spread, jaw, fill, suck, headYaw, headPitch, wet, crouch, attack(0..1), scared, under(水下) , bikeState, upWorld }
  function update(a, dt) { t += dt; const m = a.mode; for (const k in w) w[k] = damp(w[k], (k === 'walk' ? m === 'foot' : k === 'sit' ? m === 'car' : k === m) ? 1 : 0, k === 'tumble' ? 16 : 9, dt);
    const v = a.speed || 0, run = smooth(2.2, 6.5, v), stride = lerp(.34, .95, smooth(.5, 7, v)), cad = v / Math.max(stride * 2, .1); ph += dt * cad * TAU; amp = damp(amp, smooth(.05, .8, v), 10, dt); const g = w.walk, idle = 1 - amp;
    // —— 步态：支撑相脚贴地后移，摆动相抬起前送
    const yF = STAND; for (let k = 0; k < 2; k++) { const side = k ? -1 : 1, p = ((ph / TAU + k * .5) % 1 + 1) % 1, st = lerp(.62, .40, run); let z, y, r; if (p < st) { const u = p / st; z = lerp(.5, -.5, u); y = 0; r = lerp(-.12, .0, smooth(0, .15, u)) + smooth(.75, 1, u) * .55; } else { const u = (p - st) / (1 - st), e = u * u * (3 - 2 * u); z = lerp(-.5, .5, e); y = Math.sin(Math.PI * u) * lerp(.075, .17, run); r = lerp(.75, -.25, u); }
      const fp = s.footPos[k], L = stride * lerp(1, .62, run); fp.set(side * lerp(.078, .055, run), yF + y * amp + .004, .115 + z * L * amp + (idle * (k ? -.018 : .022))); s.footRot[k] = r * amp;
      // 其它姿态
      if (w.fly > .001) { F.set(side * .062, .735 - .02 * Math.sin(t * 3 + k), -.40); F.y += (a.flare || 0) * -.22; F.z += (a.flare || 0) * .50; fp.lerp(F, w.fly); s.footRot[k] = lerp(s.footRot[k], 1.9 - (a.flare || 0) * 1.7, w.fly); }
      if (w.swim > .001) { const pp = t * (3 + v * 2.2) + k * Math.PI; F.set(side * .10, .40 + .05 * Math.cos(pp), .02 + .17 * Math.sin(pp)); fp.lerp(F, w.swim); s.footRot[k] = lerp(s.footRot[k], .5 + .6 * Math.cos(pp + .8), w.swim); }
      if (w.sit > .001) { const r = a.ride; r ? F.set(side * r.fx, r.fy, r.fz) : F.set(side * .11, .50, .50); fp.lerp(F, w.sit); s.footRot[k] = lerp(s.footRot[k], -.55, w.sit); }
      if (w.tumble > .001) { F.set(side * .15, .42 + .08 * Math.sin(t * 17 + k * 2), .10 + .20 * Math.sin(t * 13 + k * 3)); fp.lerp(F, w.tumble); } }
    const two = Math.sin(ph * 2), one = Math.sin(ph); bob = amp * g;
    s.foot = 1 - w.bike; s.fold = clamp((1 - w.bike) * (1 - w.sit), 0, 1); s.droop = w.swim * .1 + (a.scared || 0) * .3;
    s.lift = (lerp(.004, .030, run) * two * bob) - w.walk * (.012 + .045 * (a.crouch || 0) + .02 * run) + w.fly * (a.flap || 0) * .05 * Math.sin((a.flapPhase || 0) + 2.6);
    s.bodyPitch = g * (lerp(-.16, .14, run) * 1 + .025 * two * amp) + w.fly * .30 * (1 - (a.flare || 0) * 2.6) + w.swim * .34 - w.sit * .16; s.bodyRoll = -one * .085 * bob * (1 - run * .5); s.bodyYaw = one * .07 * bob;
    // 头：走路时"点头"——在支撑相锁住世界位置，再向前弹出
    const pk = ((ph / Math.PI) % 1 + 1) % 1, thrust = pk < .3 ? smooth(0, .3, pk) : 1 - (pk - .3) / .7; s.headOff.set((a.turn || 0) * .05, g * (-.015 * run) + .008 * Math.sin(t * 1.7) * idle - w.swim * .02, g * (amp * (1 - run) * (thrust - .5) * .11 + run * .15) - w.sit * .03 + (a.attack || 0) * .30);
    if (a.attack) s.headOff.y -= a.attack * .16; if (a.suck) { s.headOff.z += .10; s.headOff.y -= .07; }
    s.gripOff.set(-.075 * w.sit, -.10 * w.sit, -.06 * w.sit); if (a.ride && w.sit > .01) { const r = a.ride; s.gripOff.set(r.gx, r.gy, r.gz).multiplyScalar(w.sit); s.bodyPitch += r.p * w.sit; }
    s.flight = w.fly; s.spread = Math.max(a.spread ?? 0, 0) * (1 - w.sit); s.flapAmp = a.flap || 0; s.flapPhase = a.flapPhase || 0; s.load = a.load ?? w.fly * .45; s.tailFan = Math.max(w.fly * .5, a.flare || 0, a.spread || 0); s.speed = Math.min(v, 22); s.crouch = w.sit * .15 + (a.crouch || 0) * .5; s.stand = 0;
    s.headYaw = a.headYaw || 0; s.headPitch = (a.headPitch || 0) + (a.attack || 0) * .35 + w.fly * .06; s.headRoll = 0; s.jaw = Math.max(a.jaw || 0, a.suck || 0); s.fill = a.fill || 0; s.fishKick = a.kick || 0; s.wet = a.wet || 0; s.scoop = a.scoop || 0; s.squint = a.suck ? .5 : 0; s.steer = a.steer || 0; s.sway = 0;
    if (a.bikeState && w.bike > .01) { const b = a.bikeState; for (const k of ['crankAngle', 'steer', 'crouch', 'sway', 'stand', 'side']) if (b[k] !== undefined) s[k] = b[k]; s.lift = b.lift || 0; s.spread = b.spread || 0; s.flapAmp = b.flapAmp || 0; s.flapPhase = b.flapPhase || 0; s.flight = b.flight || 0; s.load = b.load || 0; s.scoop = b.scoop || 0; }
    if (low) s.lift -= low * w.walk; s.young = a.young || 0; if (s.young) { s.lift -= .15 * s.young * (w.walk + w.swim * .3); s.bodyRoll *= 1 + 1.6 * s.young; }
    // 整体姿态：俯仰绕身体中心
    const tilt = (a.pitch || 0), bank = (a.bank || 0), roll = a.roll || 0, cy = lerp(.72 - STAND, .72, w.bike); rot.rotation.set(tilt + roll, 0, bank, 'YXZ'); rot.position.set(0, cy, 0); pel.group.position.set(0, -(lerp(.72, .72, w.bike)), -.08 * (1 - w.bike)); if (w.bike > .5) { rot.position.set(0, .72, 0); pel.group.position.set(0, -.72, 0); }
    if (w.sit > .01) pel.group.position.y = lerp(pel.group.position.y, -.72, w.sit);
    rot.updateMatrix(); group.updateMatrixWorld(true); pel.group.matrixWorld.decompose(F, q, up); qi.copy(q).invert(); up.set(0, 1, 0).applyQuaternion(qi).normalize(); s.upLocal.lerp(up, 1 - w.tumble); s.accel.copy(a.accel || up.set(0, 0, 0)).applyQuaternion(qi).clampLength(0, 30);
    pel.update(s, dt); }
  const W = (fn, o) => fn(o).applyMatrix4(pel.group.matrixWorld);
  return { group, rot, pel, update, w, state: s, headWorld: o => o.copy(pel.headPos).applyMatrix4(pel.group.matrixWorld), billTip: o => W(pel.billTip, o), pouch: o => W(pel.pouchCenter, o), wingTip: (k, o) => pel.wingTip(k, o).applyMatrix4(pel.group.matrixWorld), get phase() { return ph; } };
}
