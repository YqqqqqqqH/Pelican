import * as THREE from 'three';
import { U, clamp, lerp, smooth, damp } from './common.js';
import { createTrack } from './track.js'; import { createTerrain } from './terrain.js'; import { createSky } from './sky.js'; import { createOcean } from './ocean.js';
import { createBike } from './bike.js'; import { createPelican } from './pelican.js'; import { createFX } from './fx.js'; import { createAudio } from './audio.js';
import { createRider, PHYS, LIFTOFF } from './rider.js'; import { createDirector, MODES } from './camera.js'; import { createPost } from './post.js';

const $ = id => document.getElementById(id), tick = () => new Promise(r => setTimeout(r, 16));
const q = new URLSearchParams(location.search), TEST = q.has('test');
async function boot() {
  const say = async (t, p) => { $('ltext').textContent = t; $('lbar').style.width = p + '%'; await tick(); };
  await say('铺路', 5);
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: TEST }); renderer.autoClear = false; renderer.info.autoReset = false;
  if (!renderer.capabilities.isWebGL2) throw new Error('需要 WebGL2');
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; $('stage').append(renderer.domElement);
  const ext = renderer.getContext().getExtension('WEBGL_debug_renderer_info'), gpu = ext ? renderer.getContext().getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''; const mobile = matchMedia('(pointer:coarse)').matches;
  const quality = q.has('q') ? +q.get('q') : mobile || /SwiftShader|Basic Render/i.test(gpu) ? 0 : /Intel.*(HD|UHD|Iris)/i.test(gpu) ? 1 : 2;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, .08, 16000), track = createTrack();
  await say('堆起海岛', 12); const terrain = createTerrain({ track, quality, renderer }); scene.add(terrain.group);
  await say('点亮天空', 45); const sky = createSky({ renderer, scene, quality }); if (!sky.group.parent) scene.add(sky.group); sky.setTime(16.8);
  await say('放水', 58); const ocean = createOcean({ renderer, scene, track, terrain, quality }); if (!ocean.group.parent) scene.add(ocean.group);
  await say('组装单车', 68); const bike = createBike({ quality });
  await say('插上一万根羽毛', 76); const pel = createPelican({ quality });
  const rig = new THREE.Group(); rig.add(bike.group, pel.group); scene.add(rig);
  ocean.setReflected?.(rig); ocean.setObstacles?.([[-30, 210.5, .8, 1.75, 6.4], [8, 210.8, .8, 1.75, 4.2], [46, 210.5, .8, 1.75, 2.9]]);
  await say('放飞海鸥', 88); const fx = createFX({ scene, track, ocean, terrain, quality }); if (!fx.group.parent) scene.add(fx.group); const fish = fx.fish; if (fish && !fish.object.parent) scene.add(fish.object); if (fish) fish.object.visible = false;
  const audio = createAudio(), rider = createRider(track, ocean), r = rider.r, post = createPost(renderer, camera);
  const roadY = (x, z) => { const n = track.nearest(x, z, 60); let g = terrain.heightAt(x, z); if (n && n.dist < 3 && !track.isGap(n.s)) g = Math.max(g, n.y); return Math.max(g, 0); };
  const dir = createDirector(camera, rider, track, roadY, terrain.trees); dir.st.reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let hour = 16.8, hourT = 16.8, scale = 1, W = 0, H = 0, started = false, muted = true, paused = false, simT = 0, last = performance.now(), lost = false, stuck = 0, tipT = 0;
  const tip_ = (t, sec = 3) => { const e = $('tip'); e.textContent = t; e.classList.add('on'); clearTimeout(tipT); if (sec) tipT = setTimeout(() => e.classList.remove('on'), sec * 1000); };
  renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; if (started) audio.setMuted(true); tip_('显卡断开了，正在恢复画面', 0); });
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload()); // 天空、海浪、地形都是一次性烘焙的，重载最稳
  function resize() { const pr = Math.min(devicePixelRatio || 1, quality === 2 ? 2 : 1.25), maxPx = quality === 2 ? 2560 * 1440 : 1600 * 900; let k = pr * scale; const px = innerWidth * innerHeight * k * k; if (px > maxPx) k *= Math.sqrt(maxPx / px); W = Math.max(16, Math.round(innerWidth * k)); H = Math.max(16, Math.round(innerHeight * k)); renderer.setPixelRatio(1); renderer.setSize(W, H, false); post.setSize(W, H); camera.aspect = innerWidth / innerHeight; camera.fov += .02; camera.updateProjectionMatrix(); post.cut(); }
  addEventListener('resize', resize); resize();
  if (quality < 2) { post.opts.ao = quality > 0; post.opts.dof = quality > 0; post.opts.mb = quality > 0; }

  // —— 每帧
  const inv = new THREE.Quaternion(), up = new THREE.Vector3(), acc = new THREE.Vector3(), vPrev = new THREE.Vector3(), tip = new THREE.Vector3(), tipW = new THREE.Vector3(), tv = new THREE.Vector3(), tw = new THREE.Vector3(), pc = new THREE.Vector3(), tipV = new THREE.Vector3(), tipP = new THREE.Vector3(); let accum = 0, dripT = 0, featherT = 4;
  const pstate = {}, bstate = { rearAngle: 0, frontAngle: 0, crankAngle: 0, pedalTiltL: 0, pedalTiltR: 0, steer: 0, speed: 0, brake: 0, bell: 0 }, astate = {}, fxr = { pos: r.pos, vel: r.vel, airborne: false, s: 0 };
  function sim(dt) { accum += dt; const h = 1 / 240; let n = 0; while (accum >= h && n++ < 40) { rider.step(h); accum -= h; } if (n >= 40) accum = 0; }
  function pose(dt) {
    rig.position.copy(r.pos); rig.quaternion.copy(r.quat); rig.updateMatrixWorld(); inv.copy(r.quat).invert(); up.set(0, 1, 0).applyQuaternion(inv);
    if (dt > 0) { acc.lerp(tv.copy(r.vel).sub(vPrev).divideScalar(dt).clampLength(0, 30), 1 - Math.exp(-20 * dt)); vPrev.copy(r.vel); } tv.copy(acc).applyQuaternion(inv);
    Object.assign(pstate, { crankAngle: r.crank, steer: r.steer, speed: r.v, spread: smooth(0, 1, r.spread), flapPhase: r.flapPhase, flapAmp: r.flapAmp, crouch: r.crouch, flight: r.flight, scoop: r.scoop, headYaw: r.headYaw, headPitch: r.headPitch, jaw: r.jaw, fill: r.fill, fishKick: r.fishKick, lift: r.bodyY + r.flight * .02 + r.flapAmp * r.flight * .035 * Math.sin(r.flapPhase + 2.6), sway: r.pedalling * (1 - r.flight), stand: r.stand, load: r.load, wet: r.wet, tailFan: r.spread, side: r.side, upLocal: up, accel: tv, squint: r.crouch * .25 });
    pel.update(pstate, dt);
    Object.assign(bstate, { rearAngle: r.rear, frontAngle: r.front, crankAngle: r.crank, pedalTiltL: pel.state.tiltL, pedalTiltR: pel.state.tiltR, steer: r.steer, speed: r.air ? 0 : r.v, brake: r.brake, bell: r.bell }); bike.update(bstate, dt); rig.updateMatrixWorld(true);
  }
  function effects(dt) {
    U.uRiderPos.value.copy(r.pos); tipP.copy(tipW); pel.billTip(tip); tipW.copy(tip).applyMatrix4(rig.matrixWorld); if (dt > 0) tipV.copy(tipW).sub(tipP).divideScalar(dt).clampLength(0, 25); const gap = track.isGap(r.s);
    if (gap) { const wy = ocean.heightAt(tipW.x, tipW.z), dep = wy - tipW.y; if (dep > -.03 && r.scoop > .3) { const k = clamp(.4 + dep * 6, .2, 1); tw.copy(tipW); tw.y = wy; for (let j = 0; j < 3; j++) { tv.copy(tipP).lerp(tipW, j / 3); ocean.disturb(tv.x, tv.z, .55 * k, .28); } fx.spray(tw, r.vel, Math.round(9 * k * Math.min(1, dt * 60) + Math.random()), { sheet: k }); }
      const fy = r.pos.y + Math.sin(r.pitch) * .86; if (fy < .06 && r.scoop > .3) { tw.set(0, 0, .86).applyMatrix4(rig.matrixWorld); tw.y = Math.max(tw.y, 0) + .02; ocean.disturb(tw.x, tw.z, .3, .2); fx.spray(tw, r.vel, Math.random() < .6 ? 2 : 1, { sheet: .25 }); } if (r.pos.y < .42) { tw.copy(r.pos); ocean.disturb(tw.x, tw.z, .10, .35); } }
    if (r.wet > .15) { dripT -= dt * r.wet; if (dripT < 0) { dripT = .02 + Math.random() * .05; pel.pouchCenter(tv).applyMatrix4(rig.matrixWorld); tv.y -= .08; fx.drip(tv, r.vel); } }
    if (!r.air && r.v > 5 && Math.random() < dt * (r.v - 4) * (effects.wood ? .5 : .05)) { tw.copy(r.pos); tw.y += .02; fx.dust(tw, r.vel, 1); }
    featherT -= dt * (r.flapAmp * 2.5 + .08); if (featherT < 0) { featherT = 1.6 + Math.random() * 2.5; pel.wingTip(Math.random() < .5 ? 0 : 1, tv).applyMatrix4(rig.matrixWorld); fx.feather(tv, r.vel); }
    if (fish) { const f = fish.object, x = track.wrap(r.s), show = r.fishState === 1 && r.fishT < 1.5 || (gap && x > 80 && r.fishState === 0); f.visible = show; if (show) { pel.pouchCenter(pc).applyMatrix4(rig.matrixWorld); if (r.fishState === 0) { const u = smooth(80, 88, x); tv.copy(tipW).addScaledVector(r.vel, .02 * (1 - u)); tv.y = lerp(-.45, tipW.y + .06, u); f.position.copy(tv).lerp(pc, u * .25); f.lookAt(tw.copy(f.position).sub(r.vel)); } else { f.position.lerpVectors(tipW, pc, .25 + .75 * smooth(0, .55, r.fishT)); f.position.y += .02 * (1 - smooth(0, .8, r.fishT)); f.quaternion.copy(r.quat); f.rotateY(Math.PI + Math.sin(r.fishT * 9) * .5); f.rotateX(-.5); } fish.setFlop(1); } fish.update(dt); }
    for (const [n, p] of r.events) { audio.event(n, p || {}); if (n === 'land') { fx.dust(tw.copy(r.pos), r.vel, 26); } if (n === 'takeoff') audio.event('squawk', {}); } r.events.length = 0;
    const onWood = rider.toLip() < 9.5 || (track.wrap(r.s) > track.gap.end && track.wrap(r.s) < track.gap.end + 14); if (onWood !== effects.wood) { effects.wood = onWood; audio.event('surface', { type: onWood ? 'wood' : 'asphalt' }); }
    Object.assign(astate, { speed: r.v, cadence: r.crankV / (2 * Math.PI), pedalling: r.pedalling, airborne: r.air ? 1 : 0, wing: r.spread, flap: r.flapAmp * Math.max(0, -Math.cos(r.flapPhase)), altitude: r.pos.y, seaDist: 30, brake: r.brake, lean: r.lean, night: U.uNight.value, liftRatio: r.liftRatio }); audio.update(astate, dt);
  }
  function frame(rdt, forced) {
    const slow = forced ? 1 : dir.st.slow; frame.slow = damp(frame.slow ?? 1, slow, 7, rdt); const dt = paused ? 0 : rdt * frame.slow; simT += dt; U.uTime.value += dt;
    if (dt > 0) sim(dt); pose(dt); effects(dt);
    if (Math.abs(hourT - hour) > .002) { let d = hourT - hour; if (d < -12) d += 24; hour += clamp(d, -rdt * 1.6, rdt * 1.6); hour = (hour + 24) % 24; sky.setTime(hour); }
    dir.st.focusAt = tw.copy(pel.headPos).lerp(tv.set(0, .8, .3), dir.st.shot === 'drive' ? 1 : .25).applyMatrix4(rig.matrixWorld).clone(); const cut = dir.update(Math.max(dt, 1e-4), rdt); if (cut) post.cut();
    fxr.airborne = r.air; fxr.s = r.s; terrain.update(dt, camera, r.pos); sky.update(dt, camera, tv.copy(r.pos).setY(r.pos.y + .8)); ocean.update(dt, camera, r.pos); fx.update(dt, camera, fxr);
    post.focus = dir.st.focus; post.aperture = dir.st.aperture; post.exposure = lerp(1.18 + .32 * smooth(.42, .1, U.uSunDir.value.y) * (1 - U.uNight.value), 1.8, U.uNight.value); renderer.info.reset(); post.render(scene, rig.matrixWorld, dt || .016); hud(rdt);
  }
  // —— 仪表与操作
  let hudT = 0, wasFly = false; function hud(dt) { hudT += dt; if (hudT < .066) return; hudT = 0; const W0 = PHYS.m * PHYS.g, ratio = r.air ? r.lift / W0 : r.liftRatio; $('kmh').textContent = Math.round(r.v * 3.6); $('fill').style.transform = `scaleX(${clamp(ratio / 1.4, 0, 1)})`; $('newton').textContent = Math.round(ratio * W0); const fly = r.air && r.airT > .12; if (fly !== wasFly) { wasFly = fly; $('gauge').classList.toggle('fly', fly); $('state').textContent = fly ? '已离地' : '升力'; } }
  let settleT = 0; const toggleAuto = v => { r.auto = v; $('bAuto').textContent = v ? '我来骑' : '自动骑行'; document.body.classList.toggle('manual', !v); if (!v) { document.body.classList.remove('settled'); clearTimeout(settleT); settleT = setTimeout(() => document.body.classList.add('settled'), 9000); stuck = 0; } if (!v && dir.st.mode === 0) { dir.setMode(1); $('bCam').textContent = '镜头：' + MODES[1]; } if (v) { dir.setMode(0); $('bCam').textContent = '镜头：' + MODES[0]; } };
  const TIMES = [[6.6, '清晨'], [10.5, '上午'], [16.8, '傍晚前'], [18.35, '日落'], [22, '星夜']]; let ti = 2; const nextTime = () => { ti = (ti + 1) % TIMES.length; hourT = TIMES[ti][0]; $('bTime').textContent = '时间：' + TIMES[ti][1]; };
  const nextCam = () => { const m = (dir.st.mode + 1) % 4; dir.setMode(m); $('bCam').textContent = '镜头：' + MODES[m]; };
  const sound = () => { if (!started) { audio.start(); started = true; } muted = !muted; audio.setMuted(muted); $('bSnd').textContent = muted ? '开声音' : '静音'; $('bSnd').setAttribute('aria-pressed', !muted); };
  const ring = () => { r.bell = 1; audio.event('bell', {}); };
  $('bAuto').onclick = () => toggleAuto(!r.auto); $('bTime').onclick = nextTime; $('bCam').onclick = nextCam; $('bSnd').onclick = sound; $('bBell').onclick = ring;
  const I = r.input, KEY = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'space', KeyQ: 'wheelie' };
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Space' && e.target.tagName === 'BUTTON' && e.target.matches(':focus-visible')) return; const k = KEY[e.code]; if (k) { if (e.code === 'Space' && e.target.tagName === 'BUTTON') e.target.blur(); I[k] = 1; if (r.auto) toggleAuto(false); e.preventDefault(); } if (e.repeat) return; if (e.code === 'KeyX' && !r.air) { if (r.auto) toggleAuto(false); I.hop = 1; } if (e.code === 'KeyC') nextCam(); if (e.code === 'KeyT') nextTime(); if (e.code === 'KeyM') sound(); if (e.code === 'KeyE') ring(); if (e.code === 'KeyP') toggleAuto(!r.auto); if (e.code === 'KeyH') tip_(document.body.classList.toggle('clean') ? '再按 H 显示界面' : '', 2.5); if (e.code === 'KeyF') toCliff(); });
  addEventListener('keyup', e => { const k = KEY[e.code]; if (k) I[k] = 0; }); addEventListener('blur', () => { for (const k in I) I[k] = 0; });
  for (const b of document.querySelectorAll('[data-k]')) { const k = b.dataset.k, on = e => { e.preventDefault(); I[k] = 1; if (r.auto) toggleAuto(false); }, off = () => I[k] = 0; b.addEventListener('pointerdown', on); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, off); }
  const toCliff = () => { rider.warp(track.length - (r.auto ? 104 : 190), r.auto ? 12.4 : 11); dir.st.shot = null; dir.st.cut = true; }; // 看的人几秒后就离地，自己骑的留出助跑
  $('bFly').onclick = () => { if (!r.auto) toggleAuto(true); toCliff(); };
  for (const b of document.querySelectorAll('nav button')) b.addEventListener('pointerup', () => setTimeout(() => b.blur(), 0));
  const cv = renderer.domElement, pts = new Map(); let pd = 0; cv.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) dir.zoom(pd / d); pd = d; } else if (Math.abs(dx) + Math.abs(dy) > 0) dir.drag(dx, dy); $('bCam').textContent = '镜头：' + MODES[dir.st.mode]; });
  const un = e => { pts.delete(e.pointerId); pd = 0; }; cv.addEventListener('pointerup', un); cv.addEventListener('pointercancel', un); cv.addEventListener('wheel', e => { e.preventDefault(); dir.zoom(Math.exp(e.deltaY * .001)); $('bCam').textContent = '镜头：' + MODES[dir.st.mode]; }, { passive: false });
  document.addEventListener('visibilitychange', () => { paused = document.hidden; if (started) audio.setMuted(document.hidden || muted); last = performance.now(); });

  $('lbar').style.transition = 'width 5s cubic-bezier(.2,.7,.3,1)'; await say('预热', 97); rider.warp(1296, 8.6); for (let i = 0; i < 40; i++) { sim(1 / 60); pose(1 / 60); } dir.update(1 / 60, 1 / 60); for (let i = 0; i < 4 && !scene.environment; i++) sky.update(1 / 60, camera, r.pos); renderer.setRenderTarget(post.target); // 先有环境贴图再编译，否则每个材质编译两遍
  if (renderer.compileAsync) { try { await Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, 12000))]); } catch { } } frame(1 / 60, true); await tick();
  last = performance.now(); let slowN = 0, fastN = 0, need = 240, warm = 0, ft = 16, base = 17;
  window.__sim = { r, rider, dir, track, post, sky, ocean, terrain, fx, pel, bike, renderer, scene, camera, U, audio,
    run(sec, step = 1 / 60) { for (let t = 0; t < sec; t += step) { sim(step); pose(step); effects(step); U.uTime.value += step; if (t > sec - 1.2) { ocean.update(step, camera, r.pos); fx.update(step, camera, fxr); } } },
    go(s, v, sec = 0) { rider.warp(s, v); dir.st.cut = true; this.run(sec); }, frame: (n = 2) => { for (let i = 0; i < n; i++) frame(1 / 60, true); return [renderer.info.render.calls, renderer.info.render.triangles]; }, time(h) { hour = hourT = h; sky.setTime(h); }, shot(n, u = .5) { const s = dir.st; s.mode = 0; s.shot = n; s.t = dir.shots[n].d * u; s.cut = true; },
    look(x, y, z, tx, ty, tz, f = 35, ap = 0) { const o = dir.shots; o._l = { d: 1, f: () => { const c = Math.cos(r.yaw), s = Math.sin(r.yaw), P = r.pos; const T = (a, b, d, v) => v.set(P.x - a * c + d * s, P.y + b, P.z + a * s + d * c); T(x, y, z, camera.position); T(tx, ty, tz, tw); camera.lookAt(tw); camera.fov = f; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); } }; o._l.f(); post.cut(); terrain.update(0, camera, r.pos); sky.update(1 / 60, camera, tv.copy(r.pos).setY(r.pos.y + .8)); ocean.update(1 / 60, camera, r.pos); fx.update(1 / 60, camera, fxr); post.focus = camera.position.distanceTo(tw); post.aperture = ap; post.render(scene, rig.matrixWorld, 1 / 60); } };
  $('load').classList.add('gone'); setTimeout(() => $('load').remove(), 1200); document.body.classList.add('ready'); setTimeout(() => document.body.classList.add('settled'), 7000);
  if (TEST) { window.__ready = true; return; }
  function loop(now) { requestAnimationFrame(loop); const rdt = Math.min(.05, (now - last) / 1000); last = now; if (document.hidden || lost) return; frame(rdt || .016); if (!r.auto && !r.air && r.v < .3 && !I.up) { if ((stuck += rdt) > 3) { stuck = -12; tip_(matchMedia('(pointer:coarse)').matches ? '按住「蹬」继续' : '按住 W 继续', 4); } } else stuck = stuck < 0 ? stuck + rdt : 0; ft = lerp(ft, rdt * 1000, .04);
    if ((warm += rdt) < 4) { ft = 16; return; } // 启动编译期不计入
    base = rdt > .003 && rdt * 1000 < base ? lerp(base, rdt * 1000, .1) : base + (17 - base) * .0004; // 屏幕刷新间隔的估计
    const fit = () => { post.opts.dof = quality > 0 && scale >= .72; post.opts.ao = quality > 0 && scale >= .6; resize(); };
    if (ft > 23) { fastN = 0; if (++slowN > 90 && scale > .5) { scale *= .84; slowN = 0; ft = 16; need = Math.min(need * 1.8, 6000); fit(); } }
    else { slowN = 0; if (ft < Math.max(base * 1.18, 12) && scale < 1) { if (++fastN > need) { scale = Math.min(1, scale / .84); fastN = 0; fit(); } } else fastN = 0; } }
  requestAnimationFrame(loop); window.__ready = true; window.__fps = () => 1000 / ft;
}
boot().catch(e => { console.error(e); $('ltext').textContent = '无法启动：' + e.message; });
