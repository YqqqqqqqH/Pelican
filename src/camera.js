// 镜头：自动导演（按路段与事件切镜）、跟随、环绕、特写
import * as THREE from 'three';
import { clamp, lerp, smooth, damp } from './common.js';
export const MODES = ['导演', '跟车', '环绕', '特写'];
export function createDirector(camera, rider, track, groundAt, trees = []) {
  const { r, toLip, inGap } = rider, V = (x, y, z) => new THREE.Vector3(x, y, z);
  const st = { mode: 0, shot: null, t: 0, focus: 4, aperture: .3, slow: 1, cut: true, yaw: 2.35, pit: .12, dist: 4.6, idle: 99, zoomK: 1 };
  const pos = V(0, 0, 0), tgt = V(0, 0, 0), sPos = V(0, 0, 0), base = V(0, 0, 0), tmp = V(0, 0, 0), look = V(0, 0, 0); let yaw = 0, fov = 35, bump = 0;
  // 以骑手为中心、随航向转动的坐标：x 右，y 上，z 前
  const L = (x, y, z, o) => { const c = Math.cos(yaw), s = Math.sin(yaw); return o.set(base.x - x * c + z * s, base.y + y, base.z + x * s + z * c); };
  const S = { // 每个镜头：t 秒, u 归一化进度
    side:    { d: 7, f: (t, u) => { L(4.6 - u * .5, 1.0, lerp(-1.1, 1.0, u), pos); L(0, .80, .42, tgt); fov = 30; st.aperture = .5; } },
    front:   { d: 6.5, f: (t, u) => { L(lerp(1.6, .9, u), lerp(.75, 1.15, u), lerp(4.6, 3.7, u), pos); L(0, .95, .3, tgt); fov = 30; st.aperture = .75; } },
    chase:   { d: 7, f: (t, u) => { L(lerp(-.9, .7, u), 1.75, lerp(-4.4, -3.6, u), pos); L(.1, 1.0, 1.6, tgt); fov = 46; st.aperture = .25; } },
    face:    { d: 6, f: (t, u) => { L(lerp(1.75, 1.45, u), 1.62, lerp(1.5, 1.95, u), pos); L(0, 1.36, .66, tgt); fov = 25; st.aperture = 1.5; } },
    drive:   { d: 5, f: (t, u) => { L(lerp(1.35, 1.2, u), .42, lerp(-.35, .75, u), pos); L(0, .36, .33, tgt); fov = 34; st.aperture = 1.5; } },
    wing:    { d: 5, f: (t, u) => { L(lerp(-1.6, -1.35, u), 1.25, lerp(1.5, 1.2, u), pos); L(0, .92, .42, tgt); fov = 30; st.aperture = 1.2; } },
    drone:   { d: 8, f: (t, u) => { L(lerp(14, 9, u), lerp(8, 4.6, u), lerp(-8, 5, u), pos); L(0, .9, 1, tgt); fov = 32; st.aperture = 0; } },
    pass:    { d: 7, fixed: 20, f: (t, u) => { const q = st.anchor; pos.copy(q.p); tgt.copy(base); tgt.y += .85; fov = clamp(1.5 / pos.distanceTo(tgt) * 100, 11, 40); st.aperture = 1.1; } },
    run1:    { d: 5, f: (t, u) => { L(.55, .62, lerp(6.4, 4.2, u), pos); L(0, .78, 0, tgt); fov = 27; st.aperture = .9; } },
    run2:    { d: 4, f: (t, u) => { L(lerp(2.6, 2.1, u), .55, lerp(-1.6, .4, u), pos); L(0, .82, .6, tgt); fov = 46; st.aperture = .5; } },
    spread:  { d: 3.4, f: (t, u) => { L(lerp(-1.2, -.3, u), lerp(2.0, 2.7, u), lerp(-3.7, -4.3, u), pos); L(0, 1.0, 2.2, tgt); fov = 50; st.aperture = .25; } },
    spreadF: { d: 3, f: (t, u) => { L(-.9, .55, lerp(5.6, 4.9, u), pos); L(0, .95, .2, tgt); fov = 37; st.aperture = .6; } },
    lip:     { d: 2.6, f: (t, u) => { pos.set(-51.5, 13.5, 210.5); tgt.copy(base); tgt.y += .75; fov = clamp(330 / pos.distanceTo(tgt), 18, 46); st.aperture = .3; } },
    glide:   { d: 2.6, f: (t, u) => { L(lerp(-2.6, -.6, u), lerp(1.9, 2.4, u), lerp(-4.6, -5.0, u), pos); L(0, .5, 3.4, tgt); fov = 52; st.aperture = .12; } },
    under:   { d: 2, f: (t, u) => { L(lerp(-3.8, -2.6, u), lerp(-1.1, -.2, u), lerp(3.6, 3.2, u), pos); L(0, .85, .3, tgt); fov = 42; st.aperture = .3; } },
    scoop:   { d: 9, f: (t, u) => { L(lerp(-2.9, -2.3, u), lerp(.55, .42, u), lerp(2.5, 1.9, u), pos); L(-.25, .58, .62, tgt); fov = 40; st.aperture = .75; } },
    climb:   { d: 9, f: (t, u) => { L(lerp(2.4, 3.6, u), lerp(.3, 1.1, u), lerp(3.8, 3.0, u), pos); L(0, .95, .3, tgt); fov = 44; st.aperture = .35; } },
    landing: { d: 2.6, f: (t, u) => { pos.set(88.5, 4.15, 203.1); tgt.copy(base); tgt.y += .85; fov = clamp(235 / pos.distanceTo(tgt), 12, 46); st.aperture = .4; } },
    fishy:   { d: 7, f: (t, u) => { L(-1.55, 1.42, lerp(1.7, 1.45, u), pos); L(0, 1.25 + .16 * r.swallow, .72, tgt); fov = 30 + 9 * r.swallow; st.aperture = 1.3; } },
  };
  const LOOP = ['front', 'side', 'pass', 'face', 'chase', 'drive', 'drone', 'wing', 'front', 'chase', 'pass', 'side']; let li = 0;
  function setShot(n) { if (st.shot === n) return; st.shot = n; st.t = 0; st.cut = true; if (n === 'pass') { const q = track.sample(r.s + Math.max(r.v, 5) * 3.6), side = Math.random() < .6 ? -1 : 1; const p = q.pos.clone().addScaledVector(q.right, side * 3.3); p.y = Math.max(groundAt(p.x, p.z), q.pos.y - 1) + .55; st.anchor = { p }; } }
  // 预演整个镜头：任何时刻视线被树干挡住就换一个
  function blocked(n) {
    if (n === 'pass' || !trees.length) return false; const b0 = base.clone(), y0 = yaw, f0 = fov, a0 = st.aperture; let hit = false;
    for (let i = 0; i <= 8 && !hit; i++) { const u = i / 8, q = track.sample(r.s + r.v * S[n].d * u); base.copy(q.pos); yaw = q.yaw ?? Math.atan2(q.tan.x, q.tan.z); S[n].f(S[n].d * u, u); const dx = tgt.x - pos.x, dz = tgt.z - pos.z, l2 = dx * dx + dz * dz;
      for (const [x, z, w] of trees) { const k = clamp(((x - pos.x) * dx + (z - pos.z) * dz) / l2, 0, 1), ex = pos.x + dx * k - x, ez = pos.z + dz * k - z, m = w + .5; if (ex * ex + ez * ez < m * m || n === 'drone' && (pos.x - x) ** 2 + (pos.z - z) ** 2 < 42) { hit = true; break; } } }
    base.copy(b0); yaw = y0; fov = f0; st.aperture = a0; return hit; }
  function pick() {
    const D = toLip(), x = track.wrap(r.s); let want = null; if (st.shot === 'pass' && st.anchor.p.distanceTo(r.pos) > 70) st.shot = null; // 被传送走了，旧机位作废
    if (inGap(r.s) || (r.air && x > 100 && x < 200)) want = x < 7 ? 'lip' : x < 36 ? 'glide' : x < 58 ? 'under' : x < 103 ? 'scoop' : x < 129 ? 'climb' : 'landing';
    else if (x >= track.gap.end - 1 && x < 158) want = 'landing'; else if (r.fishState === 2 || (r.fishState === 1 && x > 158 && x < 215)) want = 'fishy';
    else if (D < 13) want = 'lip'; else if (D < 46) want = 'spreadF'; else if (D < 110) want = 'spread'; else if (D < 178) want = 'run2'; else if (D < 250) want = 'run1'; else if (x > 380 && x < 425) want = 'side';
    if (want) return setShot(want);
    if (!st.shot || !LOOP.includes(st.shot) || st.t > S[st.shot].d) { st.shot = null; let n = LOOP[li++ % LOOP.length]; for (let k = 0; k < 6 && blocked(n); k++) n = LOOP[li++ % LOOP.length]; setShot(n); }
  }
  function update(dt, rdt) {
    base.lerp(r.pos, 1); if (st.cut || !st.y0) st.y0 = r.pos.y; st.y0 = damp(st.y0, r.pos.y, r.air ? 12 : 9, dt); base.y = st.y0;
    let dy = r.yaw - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); st.idle += rdt; st.t += dt; st.slow = 1;
    if (st.mode === 0) { pick(); yaw = st.cut ? r.yaw : yaw + dy * (1 - Math.exp(-5 * dt)); S[st.shot].f(st.t, clamp(st.t / S[st.shot].d, 0, 1)); const x = track.wrap(r.s); st.slow = (st.shot === 'lip') ? lerp(1, .30, smooth(3, .5, toLip() < 20 ? toLip() : 0)) : x > 73 && x < 97 && inGap(r.s) ? .30 : 1; if (st.reduced) st.slow = 1; }
    else { yaw += dy * (1 - Math.exp(-(st.mode === 1 ? 4 : 2.5) * dt));
      if (st.mode === 1) { if (st.idle > 2.5) { st.yaw = damp(st.yaw, 0, 1.5, rdt); st.pit = damp(st.pit, .2, 1.5, rdt); } const d = (3.5 + r.v * .06) * st.zoomK, ca = Math.cos(st.pit); L(-Math.sin(st.yaw) * d * ca, 1.05 + Math.sin(st.pit) * d, -Math.cos(st.yaw) * d * ca, pos); L(0, 1.0, .9, tgt); fov = 44 + r.v * .7; st.aperture = .15; }
      else if (st.mode === 2) { if (st.idle > 5) st.yaw += rdt * .12; const ca = Math.cos(st.pit); L(-Math.sin(st.yaw) * st.dist * ca, .85 + Math.sin(st.pit) * st.dist, -Math.cos(st.yaw) * st.dist * ca, pos); L(0, .85, .38, tgt); fov = 34; st.aperture = .3; }
      else { S.face.f(0, .5 + .5 * Math.sin(st.t * .15)); fov = clamp(fov * st.zoomK, 12, 60); if (st.idle < 6) { const ca = Math.cos(st.pit); L(-Math.sin(st.yaw) * 2.1 * ca, 1.35 + Math.sin(st.pit) * 2.1, .6 - Math.cos(st.yaw) * 2.1 * ca, pos); } } }
    if (st.mode === 0 && st.shot !== 'scoop' || st.mode) { const g = groundAt(pos.x, pos.z); if (pos.y < g + .28) pos.y = g + .28; } if (pos.y < .32) pos.y = .32;
    if (st.cut) { sPos.copy(pos); look.copy(tgt); } else { sPos.lerp(pos, 1 - Math.exp(-(st.shot === 'pass' && st.mode === 0 ? 30 : 14) * dt)); look.lerp(tgt, 1 - Math.exp(-18 * dt)); }
    // 相对骑手锁定平移，避免高速时滞后
    if (!st.cut && !(st.mode === 0 && (st.shot === 'pass' || st.shot === 'lip' || st.shot === 'landing'))) { sPos.copy(pos); look.copy(tgt); }
    bump += dt; const sh = st.reduced ? 0 : (r.air ? .3 : 1) * clamp(r.v / 13, 0, 1) * .0035 * (st.mode === 0 ? 1 : .4); camera.position.copy(sPos); camera.position.x += Math.sin(bump * 11.3) * sh; camera.position.y += Math.sin(bump * 13.7 + 1) * sh;
    camera.up.set(0, 1, 0); camera.lookAt(look); if (Math.abs(camera.fov - fov) > .01) { camera.fov = camera.aspect < 1 ? Math.min(80, fov * lerp(1.9, 1, clamp((camera.aspect - .45) / .55, 0, 1))) : fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    tmp.copy(r.pos); tmp.y += 1.0; st.focus = damp(st.cut ? camera.position.distanceTo(st.focusAt || tmp) : st.focus, camera.position.distanceTo(st.focusAt || tmp), 45, dt); const c = st.cut; st.cut = false; return c;
  }
  return { st, update, setShot, shots: S, drag(dx, dy) { st.idle = 0; if (st.mode === 0) { st.mode = 2; tmp.copy(camera.position).sub(base); { const c = Math.cos(yaw), sn = Math.sin(yaw); st.yaw = Math.atan2(tmp.x * c - tmp.z * sn, -(tmp.x * sn + tmp.z * c)); } st.dist = clamp(tmp.length(), 2, 12); st.pit = clamp(Math.asin(clamp((tmp.y - .85) / tmp.length(), -1, 1)), -.2, 1.3); } st.yaw -= dx * .006; st.pit = clamp(st.pit + dy * .005, -.25, 1.35); }, zoom(k) { st.idle = 0; if (st.mode === 0) this.drag(0, 0); if (st.mode === 2) st.dist = clamp(st.dist * k, 1.5, 40); else st.zoomK = clamp(st.zoomK * k, .55, 3); }, setMode(m) { st.mode = m; st.zoomK = 1; st.cut = true; st.shot = null; st.t = 0; st.idle = 99; if (m === 1) { st.yaw = 0; st.pit = .2; } if (m === 2) { st.yaw = 2.35; st.pit = .1; st.dist = 4.8; } } };
}
