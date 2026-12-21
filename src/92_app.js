/* =====================================================================
   92_app.js — 播放控制、启动页、自适应画质、音频钩子、调试模式入口
   ===================================================================== */
const $ = id => document.getElementById(id);
let T = 0, playing = false, started = false, lastNow = 0, ended = false, dirty = true, lastR = null;
const ui = $('ui'), fillEl = $('fill'), chapEl = $('chap'), timeEl = $('time'), fpsEl = $('fps'), bar = $('bar'), pp = $('pp'), snd = $('snd'), startEl = $('start'), goBtn = $('go'), loadEl = $('load');
let soundOn = true;

function boot() {
  initGL();
  if (STILL) { startEl.style.display = 'none'; ui.style.display = 'none'; }
  if (QS.has('bench')) { waitCompile(() => { finishAll(); runBench(); }); return; }
  if (QS.has('sheet')) { waitCompile(() => { finishAll(); runSheet(); }); return; }
  if (QS.has('still')) {
    waitCompile(() => { finishAll(); fitCanvas(+(QS.get('w') || 1280), +(QS.get('h') || 720)); glCanvas.style.width = glCanvas.width + 'px'; glCanvas.style.height = glCanvas.height + 'px'; startEl.style.display = 'none'; pixBudget = +(QS.get('px') || glCanvas.width * glCanvas.height); renderFrame(parseTime(QS.get('still'))); gl.finish(); document.title = 'STILL_DONE'; });
    return;
  }
  fitWindow(); addEventListener('resize', () => { fitWindow(); dirty = true; });
  SHOTS.forEach(s => { if (s.t0 > 0) { const m = document.createElement('div'); m.className = 'mk'; m.style.left = (s.t0 / TOTAL * 100) + '%'; bar.appendChild(m); } });
  const early = SHOTS.filter(s => s.t0 < 16 || s.index < 2);   // 开头约 16 秒的镜头编译好即可开播
  waitCompile(() => {
    const e = checkPost(); if (e) showErr(e);
    early.forEach(finishOne);
    loadEl.textContent = '';
    goBtn.disabled = false;
    const bg = () => { const n = SHOTS.filter(s => s.P.ok !== null || progReady(s.P)).length; if (n < SHOTS.length) { if (!started) loadEl.textContent = `后台编译中 ${n}/${SHOTS.length}`; setTimeout(bg, 200); } else { loadEl.textContent = ''; finishAll(); } };
    bg();
    if (QS.has('t')) { T = parseTime(QS.get('t')); }
    if (QS.has('autoplay')) start(false);
    renderFrame(T);
    requestAnimationFrame(loop);
  }, (n, m) => loadEl.textContent = `正在编译着色器 ${n}/${m}`, early);
}
function waitCompile(done, prog, only) {
  const all = [...(only || SHOTS).map(s => s.P), ...Object.values(PP)];
  if (!PCOMP || STILL) { done(); return; }
  const tick = () => {
    const n = all.filter(progReady).length;
    if (prog) prog(n, all.length);
    if (n === all.length) done(); else setTimeout(tick, 50);
  };
  tick();
}
function start(withSound = true) {
  started = true; playing = true; ended = false; startEl.classList.add('gone');
  soundOn = withSound;
  if (window.AUDIO && soundOn) { AUDIO.init(); AUDIO.seek(T); AUDIO.setOn(true); }
  snd.textContent = soundOn ? '♪ 声音：开' : '♪ 声音：关';
  lastNow = performance.now(); poke();
}
goBtn.onclick = () => { if (ended) { T = 0; } start(true); };

/* ---------- 自适应画质 ---------- */
let dtAvg = 1 / 60, goodFor = 0, fixedQ = QS.has('px');
function adapt(dt) {
  if (fixedQ || !playing) return;
  dtAvg = lerp(dtAvg, dt, .08);
  const maxPix = glCanvas.width * glCanvas.height;
  if (dtAvg > 1 / 40) { pixBudget = max(160 * 90 * 4, pixBudget * .9); dtAvg = 1 / 50; goodFor = 0; }
  else if (dtAvg < 1 / 57) { goodFor += dt; if (goodFor > 1.5) { pixBudget = min(maxPix, pixBudget * 1.1); goodFor = 0; } }
  else goodFor = 0;
}

/* ---------- 主循环 ---------- */
let fpsAcc = 0, fpsN = 0;
function loop(now) {
  const dt = min(.1, (now - lastNow) / 1000); lastNow = now;
  if (playing) {
    T += dt;
    if (T >= TOTAL) { T = TOTAL - 1e-3; playing = false; ended = true; onEnd(); }
  }
  if (playing || dirty || !lastR) { lastR = renderFrame(T); dirty = false; }
  warmNext();
  const r = lastR;
  if (window.AUDIO && soundOn && started) AUDIO.update(T, playing, r.s, r.lt);
  adapt(dt);
  fpsAcc += dt; fpsN++;
  if (fpsAcc > .5) { fpsEl.textContent = `${(fpsN / fpsAcc).toFixed(0)} fps · ${RT.w}×${RT.h}`; fpsAcc = fpsN = 0; }
  updateUI(r.s);
  requestAnimationFrame(loop);
}
function onEnd() {
  if (window.AUDIO) AUDIO.setOn(false);
  setTimeout(() => { if (!ended) return; goBtn.textContent = '↺ 重新放映'; startEl.classList.remove('gone'); }, 1500);
}
const fmt = x => `${floor(x / 60)}:${String(floor(x % 60)).padStart(2, '0')}`;
function updateUI(s) {
  fillEl.style.width = (T / TOTAL * 100) + '%';
  const n = `${s.id} · ${s.name || ''}`; if (chapEl.textContent !== n) chapEl.textContent = n;
  timeEl.textContent = fmt(T) + ' / ' + fmt(TOTAL);
}
let uiTimer = 0;
function poke() { ui.classList.add('on'); glCanvas.classList.add('cur'); clearTimeout(uiTimer); uiTimer = setTimeout(() => { ui.classList.remove('on'); glCanvas.classList.remove('cur'); }, 2400); }
addEventListener('mousemove', poke); addEventListener('touchstart', poke, { passive: true });
// 数字键按分镜镜头号跳转：子镜头（S03a/S03b…）归入同一组，1–9 对应 S01–S09。
const GROUPS = SHOTS.filter((s, i) => i === 0 || s.id.slice(0, 3) !== SHOTS[i - 1].id.slice(0, 3));
function seek(t) { T = clamp(t, 0, TOTAL - .01); ended = false; dirty = true; if (window.AUDIO && soundOn && started) AUDIO.seek(T); poke(); }
function togglePlay() {
  if (!started) { start(true); return; }
  if (ended) { T = 0; ended = false; startEl.classList.add('gone'); }
  playing = !playing; pp.textContent = playing ? '❚❚ 暂停' : '▶ 播放';
  if (window.AUDIO && soundOn) AUDIO.setOn(playing);
  if (playing && window.AUDIO && soundOn) AUDIO.seek(T);
  poke();
}
function toggleSound() {
  soundOn = !soundOn; snd.textContent = soundOn ? '♪ 声音：开' : '♪ 声音：关';
  if (window.AUDIO) { if (soundOn) { AUDIO.init(); AUDIO.seek(T); } AUDIO.setOn(soundOn && playing); }
  poke();
}
bar.addEventListener('click', e => { const r = bar.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * TOTAL); });
pp.onclick = () => { togglePlay(); pp.blur(); };
snd.onclick = () => { toggleSound(); snd.blur(); };
glCanvas.addEventListener('click', () => { if (started) togglePlay(); });
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowRight') seek(T + 5); else if (e.key === 'ArrowLeft') seek(T - 5);
  else if (e.key === 'm' || e.key === 'M') toggleSound();
  else if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => { }); }
  else if (e.key === ',' && !playing) seek(T - 1 / 24); else if (e.key === '.' && !playing) seek(T + 1 / 24);
  else if (/^[1-9]$/.test(e.key) && GROUPS[+e.key - 1]) seek(GROUPS[+e.key - 1].t0 + .001);
});
try { boot(); } catch (e) { showErr('启动失败：' + (e.stack || e)); }
