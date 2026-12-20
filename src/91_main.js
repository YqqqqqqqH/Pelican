/* =====================================================================
   91_main.js — 时间线、渲染管线、叠加层、自适应分辨率、交互、调试截图模式
   ===================================================================== */
let TOTAL = 0;
SHOTS.forEach((s, i) => { s.index = i; s.t0 = TOTAL; TOTAL += s.dur; s.t1 = TOTAL; });
const POST_DEF = {
  expo: 1, bloom: .9, bloomThr: 1.0, streak: .35, streakThr: 1.5, streakCol: [.35, .55, 1.0], ca: .5, grain: .07, vig: .55,
  letter: 1, flash: 0, flashCol: [1, 1, 1], fade: 0, glitch: 0, lensRain: 0, distort: .12, sat: 1, contrast: 1.04,
  tint: [1, 1, 1], lift: [0, 0, 0], gain: [1, 1, 1], rain: [0, 0, 0, .5], focus: null, aperture: 0, maxCoc: .018, trail: 0, weave: 1, scan: 0,
};
function locate(gt) {
  gt = clamp(gt, 0, TOTAL - 1e-4);
  let i = SHOTS.findIndex(s => gt < s.t1); if (i < 0) i = SHOTS.length - 1;
  return { shot: SHOTS[i], lt: gt - SHOTS[i].t0 };
}
function shotCam(s, lt) { return s.camera ? s.camera(lt, s) : null; }
function postParams(s, lt, cam) {
  const P = Object.assign({}, POST_DEF, s.postStatic || {}, s.post ? s.post(lt, s) : {});
  const tin = s.tin, tout = s.tout;
  if (tin && tin.dur) { const k = 1 - clamp(lt / tin.dur); if (tin.type === 'flash') P.flash = max(P.flash, k * k); else if (tin.type === 'fade') P.fade = max(P.fade, k); else if (tin.type === 'glitch') P.glitch = max(P.glitch, k); }
  if (tout && tout.dur) { const k = clamp((lt - (s.dur - tout.dur)) / tout.dur); if (tout.type === 'flash') P.flash = max(P.flash, k * k); else if (tout.type === 'fade') P.fade = max(P.fade, k); else if (tout.type === 'glitch') P.glitch = max(P.glitch, k); }
  if (P.focus == null) P.focus = cam ? vlen(vsub(cam.tar, cam.pos)) : 10;
  return P;
}

/* ---------- 程序与纹理 ---------- */
let noiseTex, glyphTex, blankTex;
const LIB_FULL = () => SHOT_HEAD + GLYPH_DEFS.join('\n') + '\n' + LIB_SRC + '\n';
function compileShots() {
  const head = LIB_FULL(), off = head.split('\n').length - 1;
  const ct = [];
  for (const s of SHOTS) {
    const t0 = performance.now();
    s.P = startProgram(head + s.frag + '\nvoid main(){ vec4 c=vec4(0.,0.,0.,1e3); mainImage(c,gl_FragCoord.xy); fragColor=c; }\n'); s.lineOff = off;
    if (STILL) { gl.getProgramParameter(s.P.prog, gl.LINK_STATUS); ct.push(`${s.id} ${(performance.now() - t0).toFixed(0)}ms`); }   // 调试模式：逐个同步编译并计时
  }
  if (ct.length) console.log('COMPILE ' + ct.join(' | '));
}
/* 渐进编译：先编译好开头几个镜头就能开播，其余在后台（KHR_parallel_shader_compile）继续编译 */
function finishOne(s) { if (s.P.ok !== null) return; const e = finishProgram(s.P, s.id, s.lineOff); if (e) { s.broken = true; showErr(e); } }
let warmRT = null;
function warmNext() {   // 每帧最多预热一个已编译好的镜头：在 8×8 目标上画一次，避免驱动在首次绘制时卡顿
  const s = SHOTS.find(x => !x.warm && x.P.ok === null ? progReady(x.P) : !x.warm);
  if (!s) return false;
  finishOne(s); s.warm = true;
  if (!s.broken) { if (!warmRT) warmRT = makeRT(8, 8); renderScene(s, s.dur * .5, s.t0 + s.dur * .5, warmRT); }
  return true;
}
function shotsReady() { return SHOTS.every(s => progReady(s.P)) && Object.values(PP).every(progReady); }
function finishAll() {
  let err = checkPost();
  for (const s of SHOTS) { const e = finishProgram(s.P, s.id, s.lineOff); if (e) { s.broken = true; err += e + '\n'; } }
  if (err) showErr(err);
  return err;
}

/* ---------- 渲染目标管理 ---------- */
let RT = null;
function ensureRT(w, h) {
  w = max(64, w & ~3); h = max(36, h & ~3);
  if (RT && RT.w === w && RT.h === h) return;
  if (RT) { [RT.scene, RT.h0, RT.h1, RT.dof, ...RT.down, ...RT.up, RT.s0, RT.s1].forEach(freeRT); }
  RT = { w, h, scene: makeRT(w, h), h0: makeRT(w, h), h1: makeRT(w, h), dof: makeRT(w, h), down: [], up: [], hist: 0 };
  let bw = w >> 1, bh = h >> 1;
  for (let i = 0; i < 6; i++) { RT.down.push(makeRT(bw, bh)); RT.up.push(makeRT(bw, bh)); bw = max(1, bw >> 1); bh = max(1, bh >> 1); }
  RT.s0 = makeRT(w >> 2, h >> 2); RT.s1 = makeRT(w >> 2, h >> 2);
  RT.fresh = true;
}
/* 画布尺寸相关的特效目标：雨丝（半分辨率）、镜头雨滴（1/4 分辨率） */
let FXT = null;
function ensureFX() {
  const w = glCanvas.width >> 1, h = glCanvas.height >> 1;
  if (FXT && FXT.w === w && FXT.h === h) return;
  if (FXT) { freeRT(FXT.rain); freeRT(FXT.drops); }
  FXT = { w, h, rain: makeRT(w, h), drops: makeRT(max(16, w >> 1), max(16, h >> 1), false) };
}

/* ---------- 叠加层 ---------- */
const ovCanvas = document.createElement('canvas'), ovCtx = ovCanvas.getContext('2d');
let ovTex = null, ovDirty = false, ovW = 0, ovH = 0, ovWasOn = false;
// 记录叠加层这一帧是否真的画了东西：没画就不上传纹理（省带宽）
for (const k of ['fillText', 'strokeText', 'fillRect', 'strokeRect', 'fill', 'stroke', 'drawImage', 'putImageData']) { const f = ovCtx[k]; ovCtx[k] = function () { ovDirty = true; return f.apply(this, arguments); }; }
const VH = 1080;
function drawSubs(ctx, s, lt, info) {
  if (!s.subs) return;
  for (const [a, b, txt, o] of s.subs) {
    const al = fadeIO(lt, a, b, .25); if (al <= 0) continue;
    const y = info.H - max(info.letter, 0) - 70;
    ctx.save(); ctx.globalAlpha = al; ctx.textAlign = 'center';
    ctx.font = `500 ${o && o.size || 38}px ${FONT_SANS}`;
    ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 10; ctx.fillStyle = o && o.color || '#f4f1ea';
    ctx.fillText(txt, info.W / 2, y);
    ctx.restore();
  }
}
function renderOverlay(s, lt, cam, P, gt) {
  const W = glCanvas.width, H = glCanvas.height;
  if (ovCanvas.width !== W || ovCanvas.height !== H) { ovCanvas.width = W; ovCanvas.height = H; }
  if (!s.overlay && !s.subs && !s.broken) { ovWasOn = false; return false; }
  const k = H / VH, ctx = ovCtx;
  ctx.setTransform(1, 0, 0, 1, 0, 0); if (ovWasOn) ctx.clearRect(0, 0, W, H);
  ovDirty = false;
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineCap = ctx.lineJoin = 'round';
  const VW = W / k, letter = max(0, (VH - VW / 2.39) / 2) * P.letter;
  const info = { W: VW, H: VH, letter, cam, gt, dur: s.dur, shot: s, project: p => cam ? project(cam, p, VW, VH) : null };
  try { if (s.overlay) s.overlay(ctx, lt, info); } catch (e) { console.error(s.id, e); }
  drawSubs(ctx, s, lt, info);
  if (s.broken) HUD.text(ctx, `镜头 ${s.id} 着色器编译失败`, VW / 2, VH / 2, { align: 'center', color: '#ff6b6b', size: 30 });
  ovWasOn = ovDirty;
  if (!ovDirty) return false;
  if (!ovTex || ovW !== W || ovH !== H) {
    if (ovTex) gl.deleteTexture(ovTex);
    ovTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, ovTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); ovW = W; ovH = H;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.bindTexture(gl.TEXTURE_2D, ovTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, ovCanvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  return true;
}

function renderScene(s, lt, gt, rt) {
  const cam = shotCam(s, lt);
  target(rt);
  if (s.P.ok === null) finishOne(s);   // 还没编译完就同步等待（正常情况下后台早已编译好）
  if (s.broken || !s.P.ok) { gl.clearColor(0, 0, 0, 1000); gl.clear(gl.COLOR_BUFFER_BIT); return; }
  const S = s.P; gl.useProgram(S.prog);
  u3f(S, 'iResolution', [rt.w, rt.h, 1]); u1f(S, 'iTime', lt); u1f(S, 'iDur', s.dur); u1f(S, 'iGTime', gt); u1i(S, 'iFrame', frameNo);
  if (cam) { u3f(S, 'iCamPos', cam.pos); u3f(S, 'iCamTar', cam.tar); u1f(S, 'iCamLens', cam.lens || 35); u1f(S, 'iCamRoll', cam.roll || 0); }
  if (s.params) { const a = s.params(lt, s); const l = U(S, 'iP[0]'); if (l) gl.uniform4fv(l, new Float32Array(16).map((_, i) => a[i] || 0)); }
  if (s.retro) updateRetro(lt);
  bindTex(S, 'iNoise', 0, noiseTex); bindTex(S, 'iGlyph', 1, glyphTex); bindTex(S, 'iRetro', 2, retroTex);
  draw();
}
/* ---------- 一帧 ---------- */
let pixBudget = +(QS.get('px') || 0) || 640 * 360 * 1.6;   // 内部渲染像素预算（自适应）
let frameNo = 0, lastShot = null;
function depthOfField(src, dst, P) {
  target(dst);
  const D = PP.dof;
  gl.useProgram(D.prog); bindTex(D, 'uS', 0, src.tex);
  u2f(D, 'uRes', RT.w, RT.h); u1f(D, 'uFocus', P.focus); u1f(D, 'uAper', P.aperture); u1f(D, 'uMaxCoc', P.maxCoc); draw();
}
function renderFrame(gt) {
  const { shot: s, lt } = locate(gt);
  const cam = shotCam(s, lt);
  const P = postParams(s, lt, cam);
  const cw = glCanvas.width, ch = glCanvas.height;
  const budget = pixBudget / (s.cost || 1);
  const sc = min(1, sqrt(budget / (cw * ch)));
  ensureRT(round4(cw * sc), round4(ch * sc));
  const cut = lastShot !== s || RT.fresh; lastShot = s; RT.fresh = false;
  // 1. 场景（叠化转场时，上一个镜头继续往后渲染并与本镜头混合）
  const dis = s.tin && s.tin.type === 'dissolve' && lt < s.tin.dur && s.index > 0 ? SHOTS[s.index - 1] : null;
  const drop = dis && s.tin.drop && s.tin.drop(dis);
  if (!drop) RT.frozen = null;
  if (dis) {
    if (!drop) renderScene(dis, dis.dur + lt, gt, RT.h1);
    else if (RT.frozen !== dis) {
      // 只在进入转场（含直接跳转、分辨率改变）时取一次带景深的末帧。
      const prev = postParams(dis, dis.dur, shotCam(dis, dis.dur));
      const blur = prev.aperture > 0 && FLOAT;
      renderScene(dis, dis.dur, dis.t1, blur ? RT.scene : RT.h1);
      if (blur) depthOfField(RT.scene, RT.h1, prev);
      RT.frozen = dis;
    }
    renderScene(s, lt, gt, RT.h0); target(RT.scene);
    const M = PP.mix;
    gl.useProgram(M.prog); bindTex(M, 'uA', 0, RT.h1.tex); bindTex(M, 'uB', 1, RT.h0.tex);
    u3f(M, 'uDrop', drop || [0, 0, 0]); u1f(M, 'uK', smooth(lt / s.tin.dur)); draw(); P.trail = 0;
  } else renderScene(s, lt, gt, RT.scene);
  let cur = RT.scene;
  // 2. 光轨残影
  if (P.trail > 0 && !cut) {
    const dst = RT.hist ? RT.h1 : RT.h0, src = RT.hist ? RT.h0 : RT.h1; RT.hist ^= 1;
    target(dst); gl.useProgram(PP.trail.prog); bindTex(PP.trail, 'uA', 0, cur.tex); bindTex(PP.trail, 'uH', 1, src.tex); u1f(PP.trail, 'uTrail', P.trail); draw();
    cur = dst;
  } else if (P.trail > 0) {
    const dst = RT.hist ? RT.h1 : RT.h0; RT.hist ^= 1;
    target(dst); gl.useProgram(PP.trail.prog); bindTex(PP.trail, 'uA', 0, cur.tex); bindTex(PP.trail, 'uH', 1, cur.tex); u1f(PP.trail, 'uTrail', 0); draw(); cur = dst;
  }
  // 3. 景深
  if (P.aperture > 0 && FLOAT) {
    depthOfField(cur, RT.dof, P); cur = RT.dof;
  }
  // 4. 泛光
  const B = RT.down;
  target(B[0]); gl.useProgram(PP.pre.prog); bindTex(PP.pre, 'uS', 0, cur.tex); u2f(PP.pre, 'uPx', 1 / RT.w, 1 / RT.h); u1f(PP.pre, 'uThr', P.bloomThr); draw();
  for (let i = 1; i < B.length; i++) { target(B[i]); gl.useProgram(PP.down.prog); bindTex(PP.down, 'uS', 0, B[i - 1].tex); u2f(PP.down, 'uPx', 1 / B[i - 1].w, 1 / B[i - 1].h); draw(); }
  let upPrev = B[B.length - 1];
  for (let i = B.length - 2; i >= 0; i--) { target(RT.up[i]); gl.useProgram(PP.up.prog); bindTex(PP.up, 'uS', 0, upPrev.tex); bindTex(PP.up, 'uB', 1, B[i].tex); u2f(PP.up, 'uPx', 1 / upPrev.w, 1 / upPrev.h); u1f(PP.up, 'uR', 1); draw(); upPrev = RT.up[i]; }
  // 5. 变形宽银幕横向光晕
  if (P.streak > 0) {
    let a = B[1], steps = [1, 4, 14, 40];
    steps.forEach((st, i) => { const d = i % 2 ? RT.s1 : RT.s0; target(d); gl.useProgram(PP.streak.prog); bindTex(PP.streak, 'uS', 0, a.tex); u2f(PP.streak, 'uPx', 1 / d.w, 1 / d.h); u1f(PP.streak, 'uStep', st); u1f(PP.streak, 'uThr', i === 0 ? P.streakThr : 0); draw(); a = d; });
  }
  // 6. 雨丝 / 镜头雨滴（低分辨率特效层）
  ensureFX();
  const fxOn = P.rain[0] > 0;
  if (fxOn) { target(FXT.rain); const R = PP.rainp; gl.useProgram(R.prog); bindTex(R, 'uScene', 0, cur.tex); bindTex(R, 'uBloom', 1, RT.up[0].tex); u2f(R, 'uRes', FXT.w, FXT.h); u1f(R, 'uT', gt); const l = U(R, 'uRain'); if (l) gl.uniform4f(l, P.rain[0], P.rain[1], P.rain[2], P.rain[3] == null ? .5 : P.rain[3]); draw(); }
  if (P.lensRain > 0) { target(FXT.drops); const Dp = PP.dropsp; gl.useProgram(Dp.prog); u2f(Dp, 'uRes', FXT.drops.w, FXT.drops.h); u1f(Dp, 'uT', gt); draw(); }
  // 7. 叠加层
  const ovOn = renderOverlay(s, lt, cam, P, gt);
  // 7. 合成到屏幕
  target(null); const F = PP.final; gl.useProgram(F.prog);
  bindTex(F, 'uScene', 0, cur.tex); bindTex(F, 'uBloom', 1, RT.up[0].tex); bindTex(F, 'uStreak', 2, RT.s1.tex); bindTex(F, 'uOver', 3, ovOn ? ovTex : blankTex); bindTex(F, 'uNoise', 4, noiseTex);
  bindTex(F, 'uFx', 5, FXT.rain.tex); bindTex(F, 'uDrops', 6, FXT.drops.tex); u1f(F, 'uFxOn', fxOn ? 1 : 0);
  u2f(F, 'uRes', cw, ch); u1f(F, 'uT', gt);
  const fv = { uExpo: P.expo, uBloomK: P.bloom, uStreakK: P.streak, uCA: P.ca, uGrain: P.grain, uVig: P.vig, uLetter: P.letter, uFlash: P.flash, uFade: P.fade, uGlitch: P.glitch, uLens: P.lensRain, uDistort: P.distort, uSat: P.sat, uCon: P.contrast, uWeave: P.weave, uOverOn: ovOn ? 1 : 0, uScan: P.scan };
  for (const k in fv) u1f(F, k, fv[k]);
  u3f(F, 'uTint', P.tint); u3f(F, 'uLift', P.lift); u3f(F, 'uGain', P.gain); u3f(F, 'uStreakCol', P.streakCol); u3f(F, 'uFlashCol', P.flashCol);
  const lr = U(F, 'uRain'); if (lr) gl.uniform4f(lr, P.rain[0], P.rain[1], P.rain[2], P.rain[3] == null ? .5 : P.rain[3]);
  draw();
  frameNo++;
  return { s, lt };
}
function round4(x) { return max(4, round(x / 8) * 8); }
function round(x) { return Math.round(x); }

/* ---------- 画布尺寸 ---------- */
function fitCanvas(w, h) {
  if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h; }
}
function fitWindow() {
  const dpr = min(devicePixelRatio || 1, 2);
  let w = innerWidth * dpr, h = innerHeight * dpr; const m = min(1, 1600 / max(w, h * 16 / 9));
  fitCanvas(round(w * m), round(h * m));
}

/* ---------- 初始化 ---------- */
function initGL() {
  buildGlyphList();
  noiseTex = buildNoiseTex(); glyphTex = buildGlyphTex();
  blankTex = texFromData(1, 1, new Uint8Array(4), false);
  retroTex = texFromData(1, 1, new Uint8Array([200, 230, 250, 255]), false); updateRetro(0);
  initPost(); compileShots();
}

/* ---------- 调试：单帧 / 联系表 ---------- */
function parseTime(spec) {   // "S03@1.5" 或全局秒数
  const m = /^(\w+)@([\d.]+)$/.exec(spec);
  if (m) { const s = SHOTS.find(x => x.id === m[1]); if (!s) throw new Error('无此镜头 ' + m[1]); return s.t0 + min(+m[2], s.dur - 1e-3); }
  return +spec;
}
/* 性能基准：?bench=S03&n=6 —— 在 640×360 下渲染该镜头均匀分布的 n 帧，输出每帧毫秒数（软件渲染下仅作相对比较） */
function runBench() {
  const ids = QS.get('bench').split(','), n = +(QS.get('n') || 6); fitCanvas(640, 360); pixBudget = 640 * 360;
  const res = [];
  for (const id of ids) {
    const s = SHOTS.find(x => x.id === id); if (!s) continue;
    renderFrame(s.t0 + .01); gl.finish();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { renderFrame(s.t0 + s.dur * (i + .5) / n); const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    res.push(`BENCH ${id}: ${((performance.now() - t0) / n).toFixed(0)} ms/帧 @640×360`);
  }
  console.log(res.join(' | ')); errEl.style.display = 'block'; errEl.style.background = '#012'; errEl.style.color = '#9ef'; errEl.textContent = res.join('\n'); document.title = 'BENCH_DONE';
}
function runSheet() {
  const specs = QS.get('sheet').split(',').filter(Boolean);
  const cw = +(QS.get('cw') || 640), chh = +(QS.get('ch') || 360), cols = +(QS.get('cols') || min(specs.length, 3));
  const rows = ceil(specs.length / cols), sheet = document.getElementById('sheet');
  sheet.width = cols * cw; sheet.height = rows * (chh + 22); sheet.style.display = 'block'; glCanvas.style.display = 'none';
  const c = sheet.getContext('2d'); c.fillStyle = '#111'; c.fillRect(0, 0, sheet.width, sheet.height);
  fitCanvas(cw, chh); pixBudget = +(QS.get('px') || cw * chh);
  specs.forEach((sp, i) => {
    let gt; try { gt = parseTime(sp); } catch (e) { showErr(e.message); return; }
    lastShot = null; renderFrame(gt); gl.finish();
    if (FLOAT) {   // 数值检查：场景输出中的 NaN / Inf / 异常大值（会在后期里变成黑点或巨大光斑）
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.scene.fb); const buf = new Float32Array(RT.w * RT.h * 4); gl.readPixels(0, 0, RT.w, RT.h, gl.RGBA, gl.FLOAT, buf);
      let nan = 0, inf = 0, big = 0, mx = 0, first = ''; for (let k = 0; k < RT.w * RT.h; k++) { for (let c = 0; c < 4; c++) { const v = buf[k * 4 + c]; if (Number.isNaN(v)) { if (!nan && !first) first = `NaN@(${k % RT.w},${RT.h - 1 - floor(k / RT.w)})ch${c}`; nan++; break; } if (!isFinite(v)) { if (!first) first = `Inf@(${k % RT.w},${RT.h - 1 - floor(k / RT.w)})ch${c}`; inf++; break; } if (c < 3) { mx = max(mx, v); if (v > 200) big++; } } }
      const msg = `NANCHECK ${sp}: NaN=${nan} Inf=${inf} >200=${big} max=${mx.toFixed(1)} ${first}`;
      if (nan || inf || big) console.warn(msg); else console.log(msg);
    }
    const x = (i % cols) * cw, y = floor(i / cols) * (chh + 22);
    c.drawImage(glCanvas, x, y);
    const { shot, lt } = locate(gt);
    c.fillStyle = '#ddd'; c.font = '13px Consolas,monospace'; c.fillText(`${shot.id} @${lt.toFixed(2)}s  (全局 ${gt.toFixed(2)}s)`, x + 6, y + chh + 16);
  });
  document.title = 'SHEET_DONE';
}
