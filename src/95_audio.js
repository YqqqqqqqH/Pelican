/* =====================================================================
   95_audio.js — 《第七只鹈鹕》全片配乐 + 音效（纯 WebAudio 实时合成，无任何外部音频文件）
   ---------------------------------------------------------------------
   对外接口（92_app.js 使用 window.AUDIO）：
     AUDIO.init()  AUDIO.setOn(on)  AUDIO.seek(gt)  AUDIO.update(gt, playing, shot, lt)
   设计要点：
   · 时间轴：全部事件写成「镜头组内时间」（S05a/S05b 归入 S05），布局时按 SHOTS 的 t0 换算成全片时间；
     update() 用 0.14s lookahead 把事件精确排到 AudioContext 时间轴上，并自动校正帧时钟与音频时钟的漂移。
   · 持续音床（雨幕、城市嗡鸣、车流、轨道、CRT…）是常驻的循环噪声 + 滤波器，音量/滤波频率由「关键帧曲线」驱动；
     seek 时曲线按目标时间立即复位，事件重新排程，长音（pad、钟声）按已流逝时间从中途恢复。
   · 所有一次性声音都是「声部（voice）」：用完 stop + disconnect，节点数不会增长；声部总数有上限。
   · 噪声缓冲、雨滴/键盘/轨缝/玻璃等采样、混响冲激响应全部在 init 时用 JS 程序生成一次。
   · 总线：mus(配乐) / sfx / amb(环境) 经「世界」滤波链（低通=眼球内、高通=抽空、电视喇叭路径），
     int(心跳、HUD、耳鸣)绕过世界滤波；最后是 cut(绝对静默) → 压缩器 → 限幅器 → 软削波 → master。
   ===================================================================== */
const AUDIO = (() => {
  'use strict';
  const M = Math, TAU = M.PI * 2;
  const LOOK = 0.14;            // lookahead（秒）
  const PRE = 0.06;             // 画面时间 → 音频时间的预留量（秒）
  const MASTER = 0.9;
  const MAXLIVE = 120;          // 声部上限（低优先级事件超限即丢弃）
  const ORDER = ['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10', 'S11', 'S12', 'S13'];
  const NOMINAL = { S01: 6, S02: 9, S03: 12, S04: 12, S05: 11, S06: 7, S07: 11, S08: 6, S09: 7, S10: 7, S11: 7, S12: 10, S13: 8 };

  /* ------------------------------ 工具 ------------------------------ */
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const mtof = m => 440 * M.pow(2, (m - 69) / 12);
  const fin = (x, d) => (typeof x === 'number' && isFinite(x)) ? x : (d || 0);
  function rng32(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = M.imul(t ^ (t >>> 15), t | 1); t ^= t + M.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function keyAt(keys, t) {          // 分段线性取值
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (t <= b[0]) return b[0] === a[0] ? b[1] : lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0]));
    }
    return keys[keys.length - 1][1];
  }
  const V = (root, ints) => ints.map(i => root + i);

  /* ------------------------------ 状态 ------------------------------ */
  let ctx = null, offline = false, ready = false, wantOn = false, ending = false, sr = 48000;
  let master, dip, cutG, mixPre, retG, world, wLP, wHP, wVol, tvDry, tvOut;
  const BUS = {}, R = {}, CP = {}, BUF = { drops: {} };
  const live = new Set();
  const stats = { created: 0, freed: 0, peakLive: 0, fired: 0, errors: 0 };
  let GS = {}, GD = {}, TOTALD = 0, EV = [], ei = 0, layoutSig = '';
  let ct0 = 0, gt0 = 0, lastGt = 0, haveAnchor = false, needSeek = true, suspendTimer = 0;
  const trace = [];
  let debug = false;
  let curTrim = 1;
  const MIX = {};   // 混音台：事件名 → dB 修正
  const TEST = { skipCurves: null, evFilter: null };   // 仅测试：按类别独奏

  /* ------------------------------ 节点工厂 ------------------------------ */
  const G0 = v => { const n = ctx.createGain(); n.gain.value = v === undefined ? 1 : v; return n; };
  const BQ = (type, f, q, gn) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; if (gn) n.gain.value = gn; return n; };
  function lfo(param, hz, depth, type) {
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.value = hz;
    const g = G0(depth); o.connect(g); g.connect(param); o.start(0); return o;
  }

  /* ------------------------------ 声部基础设施 ------------------------------ */
  function nv() { const v = { n: [], s: [], dead: false }; live.add(v); stats.created++; if (live.size > stats.peakLive) stats.peakLive = live.size; return v; }
  function free(v) {
    if (v.dead) return; v.dead = true;
    for (const n of v.n) { try { n.disconnect(); } catch (e) { } }
    live.delete(v); stats.freed++;
  }
  const G = (v, x) => { const n = G0(x); v.n.push(n); return n; };
  const F = (v, t, f, q, gn) => { const n = BQ(t, f, q, gn); v.n.push(n); return n; };
  function go(v, s, T0, T1, off) {
    v.n.push(s); v.s.push(s);
    s.onended = () => { const i = v.s.indexOf(s); if (i >= 0) v.s.splice(i, 1); if (!v.s.length) free(v); };
    s.start(T0, off || 0); if (T1 != null) s.stop(T1);
    return s;
  }
  function OSC(v, type, f, T0, T1) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return go(v, o, T0, T1); }
  function NS(v, name, T0, T1, rate, off) {     // 循环噪声源
    const s = ctx.createBufferSource(); s.buffer = BUF[name]; s.loop = true; s.playbackRate.value = rate || 1;
    return go(v, s, T0, T1, off == null ? M.random() * 4 : off);
  }
  function out(v, n, o) {
    o = o || {}; let src = n;
    if (curTrim !== 1) { const t = G(v, curTrim); src.connect(t); src = t; }
    if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); v.n.push(p); src.connect(p); src = p; }
    src.connect(BUS[o.bus || 'sfx']);
    if (o.hall) send(v, src, R.hall, o.hall);
    if (o.room) send(v, src, R.room, o.room);
    if (o.gate) send(v, src, R.gate, o.gate);
  }
  function send(v, src, r, amt) { const s = G(v, amt); src.connect(s); s.connect(r.inp); }
  function shape(p, T, dur, lv, kind, a) {      // 振幅包络形状
    a = a || .004; p.setValueAtTime(0, T);
    if (kind === 'swell') { p.linearRampToValueAtTime(lv, T + dur * .96); p.linearRampToValueAtTime(0, T + dur); }
    else if (kind === 'bump') { p.linearRampToValueAtTime(lv, T + dur * .35); p.linearRampToValueAtTime(0, T + dur); }
    else if (kind === 'gate') { p.linearRampToValueAtTime(lv, T + a); p.setValueAtTime(lv, T + dur - .012); p.linearRampToValueAtTime(0, T + dur); }
    else { p.linearRampToValueAtTime(lv, T + a); p.setTargetAtTime(0, T + a, dur / 6); }   // decay
  }

  /* ------------------------------ 缓冲生成（init 时一次） ------------------------------ */
  function mkBuf(sec, fn, ch) {
    const n = M.max(8, (sec * sr) | 0), b = ctx.createBuffer(ch || 1, n, sr);
    for (let c = 0; c < (ch || 1); c++) fn(b.getChannelData(c), n, c);
    return b;
  }
  function normRMS(d, target) {
    let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const k = target / M.sqrt(s / d.length + 1e-12); for (let i = 0; i < d.length; i++) d[i] *= k;
  }
  function loopify(d, L) {            // 首尾等功率交叉，避免循环接缝
    const n = d.length - L;
    for (let i = 0; i < L; i++) { const w = i / L, a = M.sin(w * M.PI / 2), b = M.cos(w * M.PI / 2); d[i] = d[i] * a + d[n + i] * b; }
    return d.subarray(0, n);
  }
  function noiseBuf(kind, seed) {
    const r = rng32(seed), L = (sr * .25) | 0;
    const total = ((sr * 6) | 0) + L, tmp = new Float32Array(total);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, y = 0;
    for (let i = 0; i < total; i++) {
      const w = r() * 2 - 1;
      if (kind === 'white') tmp[i] = w;
      else if (kind === 'pink') {
        b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856;
        b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; tmp[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362; b6 = w * .115926;
      } else { y = (y + .02 * w) / 1.02; tmp[i] = y * 3.5; }
    }
    const d = loopify(tmp, L); normRMS(d, .3);
    const b = ctx.createBuffer(1, d.length, sr); b.getChannelData(0).set(d); return b;
  }
  function genBuffers() {
    BUF.white = noiseBuf('white', 11); BUF.pink = noiseBuf('pink', 22); BUF.brown = noiseBuf('brown', 33);
    const r = rng32(777), e = x => M.exp(x);
    /* —— 雨滴落点（按材质） —— */
    const D = BUF.drops, mk = (name, n, sec, fn) => { D[name] = []; for (let k = 0; k < n; k++) D[name].push(mkBuf(sec, (d, N) => fn(d, N, r))); };
    mk('conc', 6, .06, (d, N, r) => { const f = 160 + r() * 120; let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .35 * (w - lp); d[i] = (w - lp) * e(-t / .0035) * .9 + M.sin(TAU * f * t) * e(-t / .009) * .25; } });
    mk('coat', 6, .09, (d, N, r) => { let lp = 0; const f = 90 + r() * 50; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .1 * (w - lp); d[i] = lp * 3.2 * M.min(1, t / .002) * e(-t / .018) + M.sin(TAU * f * t) * e(-t / .02) * .35; } });
    mk('tin', 8, .22, (d, N, r) => { const f = 1900 + r() * 2600; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; d[i] = w * e(-t / .0018) * .45 + M.sin(TAU * f * t) * e(-t / .03) * .55 + M.sin(TAU * f * 2.76 * t) * e(-t / .012) * .25 + M.sin(TAU * f * 5.4 * t) * e(-t / .006) * .1; } });
    mk('win', 6, .05, (d, N, r) => { let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .6 * (w - lp); d[i] = (w - lp * .6) * e(-t / .0022) * .8 + M.sin(TAU * 420 * t) * e(-t / .01) * .22; } });
    mk('pud', 6, .09, (d, N, r) => { const f0 = 520 + r() * 500; let ph = 0; for (let i = 0; i < N; i++) { const t = i / sr, f = f0 * (1 + 1.5 * M.min(1, t / .045)); ph += TAU * f / sr; d[i] = M.sin(ph) * e(-t / .02) * .6 + (r() * 2 - 1) * e(-t / .002) * .25; } });
    mk('hat', 6, .07, (d, N, r) => { let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .22 * (w - lp); d[i] = lp * 2.2 * e(-t / .007) + M.sin(TAU * 850 * t) * e(-t / .016) * .3 + M.sin(TAU * 1500 * t) * e(-t / .008) * .15; } });
    mk('head', 5, .09, (d, N, r) => { let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .09 * (w - lp); d[i] = lp * 3 * e(-t / .013) + M.sin(TAU * (200 + r() * 0) * t) * e(-t / .02) * .4; } });
    mk('sp', 5, .03, (d, N, r) => { let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .7 * (w - lp); d[i] = (w - lp) * e(-t / .0012) * .9; } });
    /* —— 打字声 —— */
    mk('key', 6, .07, (d, N, r) => { const f = 110 + r() * 40; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; d[i] = w * e(-t / .0011) * .75 + M.sin(TAU * 2400 * t) * e(-t / .0016) * .22 + M.sin(TAU * f * t) * e(-t / .011) * .7; } });
    mk('crt', 6, .06, (d, N, r) => { let lp = 0; for (let i = 0; i < N; i++) { const t = i / sr, w = r() * 2 - 1; lp += .3 * (w - lp); d[i] = lp * 2 * e(-t / .002) + M.sin(TAU * 190 * t) * e(-t / .01) * .45; } });
    /* —— 轨缝「哐当」（双击：前后转向架），外部明亮 / 车厢内闷 —— */
    for (const [name, damp, ring] of [['clackE', .55, .22], ['clackI', .1, .05]]) {
      BUF[name] = mkBuf(.6, (d, N) => {
        let lp = 0;
        for (const [t0, a] of [[0, 1], [.118, .72]]) for (let i = (t0 * sr) | 0; i < N; i++) {
          const t = i / sr - t0, w = r() * 2 - 1; lp += damp * (w - lp);
          d[i] += a * (lp * e(-t / .013) * 1.4 + M.sin(TAU * 82 * t) * e(-t / .05) * .95 + M.sin(TAU * 1250 * t) * e(-t / .02) * ring * .8 + M.sin(TAU * 610 * t) * e(-t / .07) * ring);
          if (t > .4) break;
        }
      });
    }
    /* —— 故障撕裂（降采样 + 位压缩 + 断续） —— */
    BUF.tear = mkBuf(.5, (d, N) => {
      let i = 0;
      while (i < N) {
        const len = 80 + ((r() * 1000) | 0), mode = r(), hold = 3 + ((r() * 26) | 0), amp = .3 + r() * .7;
        let h = 0;
        for (let k = 0; k < len && i < N; k++, i++) {
          if (k % hold === 0) h = mode < .25 ? 0 : mode < .7 ? (r() * 2 - 1) : (M.sin(TAU * (700 + (mode * 3000 | 0)) * i / sr) > 0 ? 1 : -1);
          d[i] = M.round(h * amp * 6) / 6 * .8;
        }
      }
    });
    /* —— 玻璃碎裂 / 电弧噼啪 / 电容爆音 —— */
    BUF.shatter = mkBuf(1.8, (d, N) => {
      for (let i = 0; i < N; i++) { const t = i / sr; d[i] = (r() * 2 - 1) * e(-t / .018) * .7; }
      for (let k = 0; k < 160; k++) {
        const t0 = M.pow(r(), 1.8) * 1.1, f = 2200 + r() * 7500, tau = .006 + r() * .03, a = .1 + r() * .35, s0 = (t0 * sr) | 0;
        for (let i = s0; i < N && i < s0 + tau * sr * 7; i++) { const t = (i - s0) / sr; d[i] += M.sin(TAU * f * t) * e(-t / tau) * a; }
      }
      normRMS(d, .16);
    });
    BUF.crackle = [0, 1, 2].map(() => mkBuf(.5, (d, N) => {
      for (let k = 0; k < 70; k++) {
        const t0 = M.pow(r(), 1.5) * .42, s0 = (t0 * sr) | 0, a = (r() < .5 ? -1 : 1) * (.3 + r() * .7), tau = .0006 + r() * .002;
        for (let i = s0; i < N && i < s0 + tau * sr * 8; i++) { const t = (i - s0) / sr; d[i] += a * e(-t / tau) * (r() * 1.4 - .4); }
      }
    }));
    BUF.pop = [0, 1, 2].map(() => mkBuf(.12, (d, N) => { const f = 120 + r() * 160; for (let i = 0; i < N; i++) { const t = i / sr; d[i] = (r() * 2 - 1) * e(-t / .0012) * .9 + M.sin(TAU * f * t) * e(-t / .02) * .8; } }));
    /* —— 音乐盒：司辰三音 A4 E5 C5，降采样 + 5 位量化 —— */
    BUF.box = {};
    for (const [nm, f] of [['A', 440], ['E', 659.26], ['C', 523.25]]) {
      BUF.box[nm] = mkBuf(1.5, (d, N) => {
        let h = 0;
        for (let i = 0; i < N; i++) {
          const t = i / sr;
          if (i % 5 === 0) {
            h = M.sin(TAU * f * t) * e(-t / .5) * .6 + M.sin(TAU * f * 2.76 * t) * e(-t / .13) * .28 + M.sin(TAU * f * 5.4 * t) * e(-t / .05) * .12 + M.sin(TAU * f * 4 * t) * e(-t / .2) * .1;
            h = M.round(h * 16) / 16;
          }
          d[i] = h * M.min(1, t / .002);
        }
      });
    }
  }

  /* —— 混响冲激响应 —— */
  function makeIR(sec, rt60, pre, a0, a1, seed, gated) {
    const r = rng32(seed), n = (sec * sr) | 0, b = ctx.createBuffer(2, n, sr), k = -6.9078 / rt60;
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let y = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; if (t < pre) continue;
        let env = M.exp(k * (t - pre)); if (gated) { const g = t < .30 ? 1 - .35 * t / .3 : M.max(0, 1 - (t - .3) / .09); env = g; }
        const a = lerp(a0, a1, M.min(1, t / (gated ? .35 : rt60))); y += a * ((r() * 2 - 1) - y);
        d[i] = y * env;
      }
      if (!gated) for (let q = 0; q < 9; q++) { const ti = ((pre + .012 + q * .0071 + r() * .01) * sr) | 0; if (ti < n) d[ti] += (r() * 2 - 1) * (.9 - q * .07); }   // 早期反射
    }
    return b;
  }
  function mkRev(buf, ret) {
    const inp = G0(1), conv = ctx.createConvolver(); conv.buffer = buf; const o = G0(ret);
    inp.connect(conv); conv.connect(o); o.connect(retG); return { inp, conv, out: o, buf };
  }
  function flushRev() {
    for (const k of ['hall', 'gate', 'room']) {
      const r = R[k], nc = ctx.createConvolver(); nc.buffer = r.buf; r.inp.connect(nc); nc.connect(r.out);
      try { r.inp.disconnect(r.conv); r.conv.disconnect(); } catch (e) { } r.conv = nc;
    }
  }

  /* ------------------------------ 曲线（可自动化参数） ------------------------------ */
  function reg(name, param, o) { CP[name] = { p: param, exp: !!(o && o.exp), def: (o && o.def != null) ? o.def : param.value, keys: [], i: 0, pt: 0 }; }

  /* ------------------------------ 总线与持续音床 ------------------------------ */
  function build() {
    mixPre = G0(.6); cutG = G0();   // 常规电平整体留出 ~4.4dB 动态余量：重击（枪声/撞击/起爆/落地/雷裂）走 hero 总线，绕过这层衰减
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 2.6; comp.attack.value = .006; comp.release.value = .22;
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .0012; lim.release.value = .07;
    const sh = ctx.createWaveShaper(), cv = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = M.abs(x); cv[i] = (a < .8 ? x : M.sign(x) * (.8 + .2 * M.tanh((a - .8) / .2))); }
    sh.curve = cv;
    dip = G0(1); master = G0(0);
    mixPre.connect(cutG); cutG.connect(comp); comp.connect(lim); lim.connect(sh); sh.connect(dip); dip.connect(master); master.connect(ctx.destination);
    reg('cut', cutG.gain, { def: 1 });

    /* 世界链：低通（眼球内）→ 高通（抽空）→ 音量 → [直通 | 老电视单声道喇叭 + 磁带抖晃] */
    world = G0(); wLP = BQ('lowpass', 19000, .5); wHP = BQ('highpass', 10, .5); wVol = G0();
    world.connect(wLP); wLP.connect(wHP); wHP.connect(wVol);
    tvDry = G0(); wVol.connect(tvDry); tvDry.connect(mixPre);
    const tvIn = G0(); tvIn.channelCount = 1; tvIn.channelCountMode = 'explicit';
    const tvHP = BQ('highpass', 330, .8), tvLP = BQ('lowpass', 3500, .9), tvPk = BQ('peaking', 1500, 1.2, 5);
    const wow = ctx.createDelay(.05); wow.delayTime.value = .014; tvOut = G0(0);
    wVol.connect(tvIn); tvIn.connect(tvHP); tvHP.connect(tvLP); tvLP.connect(tvPk); tvPk.connect(wow); wow.connect(tvOut); tvOut.connect(mixPre);
    lfo(wow.delayTime, .8, .0011); lfo(wow.delayTime, 6.3, .0003); lfo(wow.delayTime, 2.3, .0006);
    reg('wLP', wLP.frequency, { exp: true, def: 19000 }); reg('wHP', wHP.frequency, { exp: true, def: 10 }); reg('wVol', wVol.gain, { def: 1 });
    reg('tvDry', tvDry.gain, { def: 1 }); reg('tvWet', tvOut.gain, { def: 0 });

    /* 总线 */
    BUS.int = G0(); BUS.int.connect(mixPre);
    BUS.hero = G0(1); BUS.hero.connect(cutG);
    BUS.sfx = G0(); BUS.sfx.connect(world); BUS.amb = G0(); BUS.amb.connect(world);
    BUS.bed = G0(); const ambTrim = G0(1); BUS.bed.connect(ambTrim); ambTrim.connect(world); reg('ambLevel', ambTrim.gain, { def: 1 });   // 持续床（雨/城市/车流/海）的分镜电平修整
    retG = G0(); retG.connect(world); reg('revRet', retG.gain, { def: 1 });
    /* 配乐总线：立体声 / 单声道+磁带抖晃（S04 监控段）→ 对白压低 → 电平 */
    BUS.mus = G0(); const mSt = G0(), mIn = G0(); mIn.channelCount = 1; mIn.channelCountMode = 'explicit';
    const fl = ctx.createDelay(.03); fl.delayTime.value = .008; lfo(fl.delayTime, 5.7, .0005); lfo(fl.delayTime, .9, .0006);
    const mMono = G0(0), mOut = G0(), duck = G0(), lvl = G0();
    BUS.mus.connect(mSt); mSt.connect(mOut); BUS.mus.connect(mIn); mIn.connect(fl); fl.connect(mMono); mMono.connect(mOut); mOut.connect(duck); duck.connect(lvl); lvl.connect(world);
    reg('musSt', mSt.gain, { def: 1 }); reg('musMono', mMono.gain, { def: 0 }); reg('musDuck', duck.gain, { def: 1 }); reg('musLevel', lvl.gain, { def: 1 });

    /* 混响：长厅 / 门控 / 小房间 */
    R.hall = mkRev(makeIR(4.0, 3.5, .022, .6, .07, 101), .85);
    R.gate = mkRev(makeIR(.5, .4, .004, .7, .35, 202, true), .9);
    R.room = mkRev(makeIR(1.1, .55, .006, .55, .12, 303), .8);
  }

  const BEDK = {};   // 床的校准微调：曲线值 1.0 ≈ -20dBFS(A 计权 RMS)
  function bedOut(g, name, bus) { const k = G0(BEDK[name] != null ? BEDK[name] : 1); g.connect(k); k.connect(bus === BUS.amb ? BUS.bed : bus); }
  function bedNoise(name, rate) {
    const s = ctx.createBufferSource(); s.buffer = BUF[name]; s.loop = true; s.playbackRate.value = rate || 1; s.start(0, M.random() * 4); return s;
  }
  function pannedChain(src, nodes, pan, dest) {
    let n = src; for (const x of nodes) { n.connect(x); n = x; }
    const p = ctx.createStereoPanner(); p.pan.value = pan; n.connect(p); p.connect(dest);
  }
  function buildBeds() {
    /* 雨：高频雨幕 + 低频雨体 + 铁皮棚高频共鸣 */
    const gW = G0(0); bedOut(gW, 'rainWash', BUS.amb); reg('rainWash', gW.gain);
    for (const pan of [-.6, .6]) pannedChain(bedNoise('pink'), [BQ('highpass', 1100, .6), BQ('lowpass', 9500, .5)], pan, gW);
    const gB = G0(0); bedOut(gB, 'rainBody', BUS.amb); reg('rainBody', gB.gain);
    pannedChain(bedNoise('pink', .8), [BQ('bandpass', 420, .55)], -.3, gB); pannedChain(bedNoise('brown'), [BQ('bandpass', 260, .5)], .3, gB);
    const gT = G0(0); bedOut(gT, 'rainTin', BUS.amb); reg('rainTin', gT.gain);
    for (const pan of [-.5, .5]) pannedChain(bedNoise('white'), [BQ('bandpass', 3300, 1.1), BQ('peaking', 5400, 4, 8)], pan, gT);
    /* 城市低频嗡鸣：41/55/82Hz + 棕噪 */
    const gC = G0(0); bedOut(gC, 'city', BUS.amb); reg('city', gC.gain);
    for (const [f, a] of [[41.2, .3], [55, .26], [82.4, .2], [110.3, .1]]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = G0(a); o.connect(g); g.connect(gC); o.start(0); lfo(g.gain, .07 + f / 900, a * .3); }
    pannedChain(bedNoise('brown'), [BQ('lowpass', 170, .7)], 0, gC);
    /* 远处车流：带通噪声 + 慢调制 */
    const gTr = G0(0); bedOut(gTr, 'traffic', BUS.amb); reg('traffic', gTr.gain);
    const trm = G0(1); trm.connect(gTr); lfo(trm.gain, .11, .3); lfo(trm.gain, .031, .2);
    pannedChain(bedNoise('pink'), [BQ('bandpass', 330, .6), BQ('lowpass', 1500, .5)], -.4, trm); pannedChain(bedNoise('pink', 1.1), [BQ('bandpass', 560, .7), BQ('lowpass', 1800, .5)], .4, trm);
    /* 霓虹/日光灯镇流器：100Hz 嗡 + 谐波 + 闪烁 */
    const gN = G0(0); bedOut(gN, 'neon', BUS.sfx); reg('neon', gN.gain);
    { const f1 = BQ('lowpass', 1900, .8), n1 = G0(1); f1.connect(n1); n1.connect(gN); lfo(n1.gain, 9.3, .1); lfo(n1.gain, 2.1, .18);
      for (const [t, f, a] of [['sawtooth', 100, .5], ['sawtooth', 200.4, .22], ['sine', 50, .5], ['square', 300.5, .06]]) { const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const g = G0(a); o.connect(g); g.connect(f1); o.start(0); } }
    /* 轨道：褐噪低隆（滤波频率可曲线控制）+ 轮轨沙沙 */
    const gR = G0(0); bedOut(gR, 'rail', BUS.amb); reg('rail', gR.gain);
    { const lp = BQ('lowpass', 150, .8); reg('railLP', lp.frequency, { exp: true, def: 150 }); bedNoise('brown').connect(lp); lp.connect(gR);
      const g2 = G0(.28); pannedChain(bedNoise('pink', 1.2), [BQ('bandpass', 900, .8)], 0, g2); g2.connect(gR); lfo(g2.gain, 3.1, .08); }
    /* CRT：15.7kHz 行扫描啸叫 + 50Hz 电源嗡声 + 雪花 */
    const gCW = G0(0); bedOut(gCW, 'crtWhine', BUS.sfx); reg('crtWhine', gCW.gain);
    { const o = ctx.createOscillator(); o.frequency.value = 15700; const g = G0(.1); o.connect(g); g.connect(gCW); o.start(0); const o2 = ctx.createOscillator(); o2.frequency.value = 7850; const g2 = G0(.012); o2.connect(g2); g2.connect(gCW); o2.start(0); }
    const gCH = G0(0); bedOut(gCH, 'crtHum', BUS.sfx); reg('crtHum', gCH.gain);
    for (const [f, a] of [[50, .5], [100, .35], [150, .15], [250, .05]]) { const o = ctx.createOscillator(); o.frequency.value = f; const g = G0(a); o.connect(g); g.connect(gCH); o.start(0); }
    const gCS = G0(0); bedOut(gCS, 'crtStatic', BUS.sfx); reg('crtStatic', gCS.gain); pannedChain(bedNoise('white'), [BQ('highpass', 1800, .5)], 0, gCS);
    /* 海浪（慢调制低通噪声）与风 */
    const gS = G0(0); bedOut(gS, 'sea', BUS.amb); reg('sea', gS.gain);
    { const m = G0(1); m.connect(gS); lfo(m.gain, .118, .5); lfo(m.gain, .047, .25);
      pannedChain(bedNoise('pink', .7), [BQ('lowpass', 700, .5), BQ('highpass', 70, .5)], -.35, m); pannedChain(bedNoise('pink', .75), [BQ('lowpass', 520, .5), BQ('highpass', 60, .5)], .35, m); }
    const gWi = G0(0); bedOut(gWi, 'wind', BUS.amb); reg('wind', gWi.gain);
    { const bp = BQ('bandpass', 700, .45); lfo(bp.frequency, .13, 220); bedNoise('pink', .9).connect(bp); bp.connect(gWi); }
    /* 城市「上电」低频嗡鸣（S12） */
    const gP = G0(0); bedOut(gP, 'powerHum', BUS.sfx); reg('powerHum', gP.gain);
    for (const [t, f, a] of [['sine', 50, .6], ['sine', 100, .4], ['sine', 33.3, .5], ['sawtooth', 150, .06], ['sine', 200, .1]]) { const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const g = G0(a); if (t === 'sawtooth') { const lp = BQ('lowpass', 400, .5); o.connect(lp); lp.connect(g); } else o.connect(g); g.connect(gP); o.start(0); }
    /* 耳鸣（int 总线，不受世界滤波影响） */
    const gTi = G0(0); bedOut(gTi, 'tinn', BUS.int); reg('tinn', gTi.gain);
    for (const [f, a] of [[6480, .5], [6540, .4], [8210, .15]]) { const o = ctx.createOscillator(); o.frequency.value = f; const g = G0(a); o.connect(g); g.connect(gTi); o.start(0); }
    /* 骑行：轮胎水嘶 + 电机啸 */
    const gTi2 = G0(0); bedOut(gTi2, 'tire', BUS.sfx); reg('tire', gTi2.gain);
    pannedChain(bedNoise('pink', 1.4), [BQ('bandpass', 2300, .9), BQ('highpass', 900, .5)], 0, gTi2);
    const gWh = G0(0); bedOut(gWh, 'whine', BUS.sfx); reg('whine', gWh.gain);
    { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 610; lfo(o.frequency, 5.3, 14); lfo(o.frequency, .6, 40); const g = G0(.5); o.connect(g); g.connect(gWh); o.start(0); const o2 = ctx.createOscillator(); o2.frequency.value = 1233; const g2 = G0(.12); o2.connect(g2); g2.connect(gWh); o2.start(0); }
  }

  /* ====================================================================
     乐器 / 音效声部
     ==================================================================== */
  /* 心跳：55Hz 正弦 + 110Hz 谐波（小喇叭也听得到）+ 点击瞬态 */
  function thump(T, lv, bus) {
    const v = nv(), o = OSC(v, 'sine', 60, T, T + .6), g = G(v, 0);
    o.frequency.setValueAtTime(64, T); o.frequency.exponentialRampToValueAtTime(46, T + .15);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .006); g.gain.setTargetAtTime(0, T + .006, .075);
    const o2 = OSC(v, 'sine', 120, T, T + .5), g2 = G(v, 0);
    o2.frequency.setValueAtTime(128, T); o2.frequency.exponentialRampToValueAtTime(92, T + .12);
    g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(lv * .32, T + .005); g2.gain.setTargetAtTime(0, T + .005, .045);
    const n = NS(v, 'brown', T, T + .08), f = F(v, 'lowpass', 200, .7), g3 = G(v, 0);
    g3.gain.setValueAtTime(lv * .5, T); g3.gain.setTargetAtTime(0, T, .012);
    o.connect(g); o2.connect(g2); n.connect(f); f.connect(g3);
    for (const x of [g, g2, g3]) out(v, x, { bus: bus || 'int' });
  }
  function heart(T, lv, gap, bus) { thump(T, lv, bus); thump(T + (gap || .3), lv * .62, bus); }

  /* CS-80 式铜管 pad：双锯齿 ±det 音分失谐，慢起音，低通包络，5.5Hz 颤音，大混响 */
  function pad(T, notes, dur, o) {
    o = o || {}; const off = o.off || 0;
    const att = M.max(.09, (o.att || 1.6) - off * .9), d2 = dur - off; if (d2 < .08 || live.size > MAXLIVE + 20) return;
    const rel = o.rel || .9, tau = rel / 3, tEnd = T + d2, det = o.det == null ? 7 : o.det;
    const lv = (o.lv || .1) / M.sqrt(notes.length);
    const v = nv(), cg = G(v, 0);
    cg.gain.setValueAtTime(0, T); cg.gain.linearRampToValueAtTime(lv, T + att); cg.gain.setTargetAtTime(0, tEnd, tau);
    const fa = F(v, 'lowpass', o.c0 || 500, o.q || 2.2), fb = F(v, 'lowpass', o.c0 || 500, o.q || 2.2);
    for (const f of [fa, fb]) {
      const c0 = o.c0 || 500, c1 = o.c1 || 2600, c2 = o.c2 || 1500;
      f.frequency.setValueAtTime(c0, T); f.frequency.exponentialRampToValueAtTime(c1, T + att * 1.05); f.frequency.setTargetAtTime(c2, T + att * 1.05, 1.3); f.frequency.setTargetAtTime(c0 * .8, tEnd, tau);
    }
    const pa = ctx.createStereoPanner(), pb = ctx.createStereoPanner(); pa.pan.value = -.45; pb.pan.value = .45; v.n.push(pa, pb);
    fa.connect(pa); fb.connect(pb); pa.connect(cg); pb.connect(cg);
    const stop = tEnd + rel * 2.4;
    const vg = G(v, 0); vg.gain.setValueAtTime(0, T); vg.gain.linearRampToValueAtTime(o.vib == null ? 7 : o.vib, T + M.max(1, att * .8));
    const lf = OSC(v, 'sine', 5.5, T, stop); lf.connect(vg);
    notes.forEach((m, i) => {
      const f = mtof(m);
      for (const [dd, dest] of [[det, fa], [-det, fb]]) {
        const os = OSC(v, o.wave || 'sawtooth', f, T, stop); os.detune.value = dd + (o.spread ? (i % 3 - 1) * o.spread : 0); vg.connect(os.detune); os.connect(dest);
      }
    });
    out(v, cg, { bus: 'mus', hall: o.hall == null ? .55 : o.hall, pan: o.pan });
  }

  /* 冷 FM 钟：载波:调制 = 1:3.5，调制指数快速衰减 */
  function bell(T, f, dur, lv, o) {
    o = o || {}; const off = o.off || 0; if (dur - off < .05 || live.size > MAXLIVE + 20) return;
    const tau = o.tau || dur / 3.4, v = nv(), stop = T + (dur - off) + .1;
    const car = OSC(v, 'sine', f, T, stop), mod = OSC(v, 'sine', f * (o.ratio || 3.5), T, stop), mg = G(v, 0), idx = (o.idx || 3.2) * f;
    mg.gain.setValueAtTime(idx * M.exp(-off / .35), T); mg.gain.setTargetAtTime(idx * .1, T, .32); mod.connect(mg); mg.connect(car.frequency);
    const g = G(v, 0), a0 = lv * M.exp(-off / tau);
    if (off > 0) g.gain.setValueAtTime(a0, T); else { g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .004); }
    g.gain.setTargetAtTime(0, T + (off > 0 ? 0 : .004), tau);
    car.connect(g);
    const p2 = OSC(v, 'sine', f * 2.757, T, stop), g2 = G(v, 0);   // 金属泛音
    g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(lv * .13 * M.exp(-off / (tau * .3)), T + .003); g2.gain.setTargetAtTime(0, T + .003, tau * .3); p2.connect(g2);
    out(v, g, { bus: o.bus || 'mus', hall: o.hall == null ? .6 : o.hall, pan: o.pan }); out(v, g2, { bus: o.bus || 'mus', hall: o.hall == null ? .6 : o.hall, pan: o.pan });
  }

  /* 列车鸣笛（A–E 两音，司辰动机的前两个音） */
  function horn(T, f, dur, lv, pan) {
    const v = nv(), stop = T + dur + .5, g = G(v, 0), lp = F(v, 'lowpass', 2300, 1.2), bp = F(v, 'peaking', 1050, 1.3, 6);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .05); g.gain.setValueAtTime(lv, T + dur); g.gain.setTargetAtTime(0, T + dur, .12);
    for (const [t, m, a] of [['sawtooth', 1, 1], ['sawtooth', 1.0045, .8], ['square', .5, .5], ['sawtooth', 2.003, .3]]) {
      const o = OSC(v, t, f * m, T, stop), og = G(v, a * .4); o.connect(og); og.connect(lp);
    }
    const n = NS(v, 'pink', T, stop), nf = F(v, 'bandpass', 1800, .8), ng = G(v, .05); n.connect(nf); nf.connect(ng); ng.connect(lp);
    lp.connect(bp); bp.connect(g); out(v, g, { bus: 'hero', hall: .5, pan });
  }

  /* 追逐贝斯 */
  function bassNote(T, midi, dur, lv, bright) {
    const f = mtof(midi), v = nv(), stop = T + dur + .06, lp = F(v, 'lowpass', 300, 5), g = G(v, 0);
    lp.frequency.setValueAtTime(500 + bright * 3200, T); lp.frequency.exponentialRampToValueAtTime(190, T + dur * .9);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .004); g.gain.setValueAtTime(lv * .85, T + dur * .7); g.gain.linearRampToValueAtTime(0, T + dur);
    const a = OSC(v, 'sawtooth', f, T, stop), b = OSC(v, 'square', f * 1.004, T, stop), c = OSC(v, 'sine', f, T, stop), bg = G(v, .6), cg = G(v, .9);
    a.connect(lp); b.connect(bg); bg.connect(lp); c.connect(cg); lp.connect(g); cg.connect(g); out(v, g, { bus: 'mus', hall: .06 });
  }
  function kick(T, lv, bus) {
    const v = nv(), o = OSC(v, 'sine', 150, T, T + .5), g = G(v, 0);
    o.frequency.setValueAtTime(165, T); o.frequency.exponentialRampToValueAtTime(46, T + .13);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .003); g.gain.setTargetAtTime(0, T + .003, .09);
    const n = NS(v, 'white', T, T + .03), f = F(v, 'highpass', 1500, .6), ng = G(v, lv * .22); ng.gain.setValueAtTime(lv * .22, T); ng.gain.setTargetAtTime(0, T, .004);
    o.connect(g); n.connect(f); f.connect(ng); out(v, g, { bus: bus || 'mus' }); out(v, ng, { bus: bus || 'mus' });
  }
  /* 门控混响军鼓 */
  function snare(T, lv, o) {
    o = o || {}; const v = nv(), bus = o.bus || 'mus';
    const n = NS(v, 'white', T, T + .4), bp = F(v, 'bandpass', 1900, .55), hp = F(v, 'highpass', 280, .6), g = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .0015); g.gain.setTargetAtTime(0, T + .0015, .075);
    n.connect(bp); bp.connect(hp); hp.connect(g);
    const t = OSC(v, 'triangle', 200, T, T + .3), tg = G(v, 0); t.frequency.setValueAtTime(260, T); t.frequency.exponentialRampToValueAtTime(150, T + .08);
    tg.gain.setValueAtTime(0, T); tg.gain.linearRampToValueAtTime(lv * .75, T + .002); tg.gain.setTargetAtTime(0, T + .002, .05); t.connect(tg);
    out(v, g, { bus, gate: o.gate == null ? 1.1 : o.gate, hall: o.hall || .1 }); out(v, tg, { bus, gate: o.gate == null ? .6 : o.gate * .5 });
  }
  function hat(T, lv, open) {
    const v = nv(), n = NS(v, 'white', T, T + (open ? .35 : .08)), hp = F(v, 'highpass', 7200, .7), g = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .001); g.gain.setTargetAtTime(0, T + .001, open ? .06 : .012);
    n.connect(hp); hp.connect(g); out(v, g, { bus: 'mus', pan: (M.random() - .5) * .5 });
  }
  /* HUD：8ms 方波短鸣；ping：稍长的方波提示音 */
  function blip(T, f, lv, d) {
    d = d || .008; const v = nv(), o = OSC(v, 'square', f, T, T + d + .02), lp = F(v, 'lowpass', 6500, .5), g = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .0006); g.gain.setValueAtTime(lv, T + d); g.gain.linearRampToValueAtTime(0, T + d + .004);
    o.connect(lp); lp.connect(g); out(v, g, { bus: 'int', room: .1 });
  }
  function ping(T, f, lv, d, o) {
    o = o || {}; d = d || .05; const v = nv(), os = OSC(v, o.type || 'square', f, T, T + d + .25), lp = F(v, 'lowpass', o.lp || 4200, .6), g = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .001); g.gain.setValueAtTime(lv * .9, T + d * .6); g.gain.setTargetAtTime(0, T + d * .6, d * .25);
    os.connect(lp); lp.connect(g); out(v, g, { bus: 'int', room: o.room == null ? .25 : o.room, pan: o.pan });
  }
  /* 通用扫频音 / 扫频噪声 */
  function sweepTone(T, dur, f0, f1, type, lv, o) {
    o = o || {}; const v = nv(), osc = OSC(v, type, f0, T, T + dur + .12);
    osc.frequency.setValueAtTime(f0, T); osc.frequency.exponentialRampToValueAtTime(M.max(f1, 1), T + dur);
    let n = osc; if (o.lp) { const f = F(v, 'lowpass', o.lp, o.q || .7); n.connect(f); n = f; }
    const g = G(v, 0); shape(g.gain, T, dur, lv, o.shape || 'decay', o.a); n.connect(g); out(v, g, o);
  }
  function sweepNoise(T, dur, f0, f1, q, lv, o) {
    o = o || {}; const v = nv(), s = NS(v, o.buf || 'pink', T, T + dur + .15), f = F(v, o.type || 'bandpass', f0, q);
    f.frequency.setValueAtTime(f0, T); f.frequency.exponentialRampToValueAtTime(M.max(f1, 1), T + dur);
    s.connect(f); let n = f; if (o.hp) { const h = F(v, 'highpass', o.hp, .6); n.connect(h); n = h; }
    const g = G(v, 0); shape(g.gain, T, dur, lv, o.shape || 'decay', o.a); n.connect(g); out(v, g, o);
  }
  function playBuf(T, buf, lv, rate, o) {
    if (!buf) return; o = o || {}; const v = nv(), s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate || 1;
    const g = G(v, lv); s.connect(g);
    if (o.rateTo) { s.playbackRate.setValueAtTime(rate || 1, T); s.playbackRate.exponentialRampToValueAtTime(o.rateTo, T + (o.rateDur || .3)); }
    if (o.lp) { const f = F(v, 'lowpass', o.lp, .6); g.connect(f); out(v, f, o); } else out(v, g, o);
    go(v, s, T);
  }
  const pick = a => a[(M.random() * a.length) | 0];
  function drop(kind, T, lv, pan) {
    const arr = BUF.drops[kind]; if (!arr || live.size > MAXLIVE) return;
    const v = nv(), s = ctx.createBufferSource(); s.buffer = pick(arr); s.playbackRate.value = .85 + M.random() * .35;
    const g = G(v, lv); s.connect(g); out(v, g, { bus: 'amb', pan }); go(v, s, T);
  }
  function key(T, kind, lv, pan) {
    const arr = BUF.drops[kind === 'crt' ? 'crt' : 'key']; if (live.size > MAXLIVE) return;
    const v = nv(), s = ctx.createBufferSource(); s.buffer = pick(arr); s.playbackRate.value = .92 + M.random() * .2;
    const g = G(v, lv); s.connect(g); out(v, g, { bus: 'sfx', pan, room: .12 }); go(v, s, T);
  }
  function clack(T, lv, rate, interior, pan) {
    if (live.size > MAXLIVE) return; playBuf(T, BUF[interior ? 'clackI' : 'clackE'], lv, rate || 1, { bus: 'sfx', pan, room: interior ? .05 : .22 });
  }

  /* 雷：爆裂 + 多段滚雷（低通噪声，截止频率下扫）+ 次声 */
  function thunder(T, o) {
    o = o || {}; const dur = o.dur || 5, lv = o.lv || .5, dist = o.dist == null ? .5 : o.dist, rnd = rng32((T * 1000) | 0), v = nv(), stop = T + dur + .6;
    const lp = F(v, 'lowpass', 1000, .7); lp.frequency.setValueAtTime(lerp(2600, 520, dist), T); lp.frequency.exponentialRampToValueAtTime(75, T + dur);
    const g = G(v, 0), n1 = NS(v, 'brown', T, stop), n2 = NS(v, 'pink', T, stop), m2 = G(v, .35);
    n1.connect(lp); n2.connect(m2); m2.connect(lp); lp.connect(g);
    const nb = 5 + ((rnd() * 4) | 0); let tk = T + .04; g.gain.setValueAtTime(0, T);
    for (let k = 0; k < nb; k++) {
      const a = lv * M.pow(.82, k) * (.55 + .45 * rnd());
      g.gain.setTargetAtTime(a, tk, .09 + rnd() * .05); g.gain.setTargetAtTime(a * .3, tk + .22, .4);
      tk += (dur * .8 / nb) * (.55 + .9 * rnd());
    }
    g.gain.setTargetAtTime(0, T + dur * .62, dur * .15);
    out(v, g, { bus: 'amb', pan: o.pan || 0, hall: .35, room: .25 });
    const sub = OSC(v, 'sine', 46, T, stop), sg = G(v, 0); sub.frequency.exponentialRampToValueAtTime(30, T + dur);
    sg.gain.setValueAtTime(0, T); sg.gain.linearRampToValueAtTime(lv * .5, T + .12); sg.gain.setTargetAtTime(0, T + .12, dur * .22); sub.connect(sg); out(v, sg, { bus: 'amb' });
    const crack = o.crack == null ? 1 : o.crack;
    if (crack > 0) {
      const c = NS(v, 'white', T, T + .8), bp = F(v, 'bandpass', 1500, .32), cg = G(v, 0);
      bp.frequency.setValueAtTime(3200, T); bp.frequency.exponentialRampToValueAtTime(380, T + .5);
      cg.gain.setValueAtTime(0, T); cg.gain.linearRampToValueAtTime(lv * 3.4 * crack, T + .003); cg.gain.setTargetAtTime(0, T + .003, .075);
      c.connect(bp); bp.connect(cg); out(v, cg, { bus: 'hero', pan: o.pan || 0, hall: .3, room: .4 });
    }
  }

  /* 车辆掠过：带通噪声 + 电机啸，多普勒扫频，声像 -dir → +dir */
  function carPass(T, o) {
    o = o || {}; if (live.size > MAXLIVE) return;
    const dir = o.dir || 1, near = o.near == null ? .6 : o.near, lv = o.lv || .2, dur = o.dur || (.9 + 1.5 * (1 - near)), fc = o.fc || (480 + M.random() * 240);
    const N = 44, gC = new Float32Array(N), fC = new Float32Array(N), wC = new Float32Array(N), pC = new Float32Array(N), w = .2 + .3 * (1 - near);
    for (let i = 0; i < N; i++) {
      const x = i / (N - 1), u = (x - .5) * 2, edge = M.min(1, x * 10, (1 - x) * 10);
      gC[i] = lv * M.pow(1 / (1 + (u / w) * (u / w)), 1.15) * edge; fC[i] = fc * (1 - .27 * M.tanh(u * (1.6 + near * 2)));
      wC[i] = fC[i] * .78; pC[i] = clamp(dir * M.tanh(u * (1.2 + near * 1.8)) * (o.width || .9), -1, 1);
    }
    const v = nv(), s = NS(v, 'pink', T, T + dur), bp = F(v, 'bandpass', fc, 1.2), g = G(v, 0), p = ctx.createStereoPanner(); v.n.push(p);
    bp.frequency.setValueCurveAtTime(fC, T, dur); g.gain.setValueCurveAtTime(gC, T, dur); p.pan.setValueCurveAtTime(pC, T, dur);
    s.connect(bp); bp.connect(g); g.connect(p);
    const wo = OSC(v, 'triangle', fc * .8, T, T + dur + .02), wg = G(v, 0); wo.frequency.setValueCurveAtTime(wC, T, dur);
    const gC2 = gC.map(x => x * .32); wg.gain.setValueCurveAtTime(gC2, T, dur); wo.connect(wg); wg.connect(p);
    p.connect(BUS[o.bus || 'sfx']); send(v, p, R.room, .1);
  }

  /* 电弧 / 受电弓火花 */
  function arc(T, lv, bus) {
    const v = nv(), cr = BUF.crackle[(M.random() * 3) | 0], s = ctx.createBufferSource(); s.buffer = cr; s.playbackRate.value = .8 + M.random() * .5;
    const g = G(v, lv * .9), hp = F(v, 'highpass', 1400, .5); s.connect(hp); hp.connect(g); go(v, s, T);
    const z = OSC(v, 'sawtooth', 3600, T, T + .22), zf = F(v, 'bandpass', 2400, 2), zg = G(v, 0);
    z.frequency.setValueAtTime(5200, T); z.frequency.exponentialRampToValueAtTime(380, T + .1);
    zg.gain.setValueAtTime(0, T); zg.gain.linearRampToValueAtTime(lv * .35, T + .002); zg.gain.setTargetAtTime(0, T + .002, .03); z.connect(zf); zf.connect(zg);
    const bz = OSC(v, 'sawtooth', 100, T, T + .3), bf = F(v, 'bandpass', 420, 1.5), bg = G(v, 0);
    bg.gain.setValueAtTime(0, T); bg.gain.linearRampToValueAtTime(lv * .5, T + .004); bg.gain.setTargetAtTime(0, T + .004, .05); bz.connect(bf); bf.connect(bg);
    for (const x of [g, zg, bg]) out(v, x, { bus: bus || 'sfx', pan: (M.random() - .5) * .8, room: .3 });
  }
  /* 持续低频嗡 */
  function drone(T, f, dur, lv, att, o) {
    o = o || {}; const off = o.off || 0, v = nv(), stop = T + (dur - off) + 1.2, g = G(v, 0), tEnd = T + (dur - off);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + M.max(.05, (att || .5) - off)); g.gain.setTargetAtTime(0, tEnd, o.rel || .25);
    const a = OSC(v, 'sine', f, T, stop), b = OSC(v, 'sine', f * 2.005, T, stop), bg = G(v, .3); if (o.glide) { a.frequency.setValueAtTime(f, T); a.frequency.exponentialRampToValueAtTime(o.glide, T + dur); b.frequency.setValueAtTime(f * 2.005, T); b.frequency.exponentialRampToValueAtTime(o.glide * 2.005, T + dur); }
    a.connect(g); b.connect(bg); bg.connect(g); out(v, g, { bus: o.bus || 'int', hall: o.hall });
  }
  /* 萨克斯式合成音（S12 他的动机，大调） */
  function sax(T, midi, dur, lv, o) {
    o = o || {}; const off = o.off || 0, d2 = dur - off; if (d2 < .08) return;
    const f = mtof(midi), v = nv(), tEnd = T + d2, stop = tEnd + .5, g = G(v, 0), mix = G(v, 1);
    const lp = F(v, 'lowpass', 2500, .9), f1 = F(v, 'peaking', 900, 1.8, 7), f2 = F(v, 'peaking', 1700, 2, 4);
    const att = off > 0 ? .1 : .075; g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + att); g.gain.setTargetAtTime(lv * .8, T + att, .3); g.gain.setTargetAtTime(0, tEnd, .1);
    const o1 = OSC(v, 'sawtooth', f, T, stop), o2 = OSC(v, 'square', f, T, stop), a1 = G(v, .7), a2 = G(v, .22); o2.detune.value = 4;
    o1.detune.setValueAtTime(-55, T); o1.detune.setTargetAtTime(0, T, .045); o2.detune.setValueAtTime(-55, T); o2.detune.setTargetAtTime(0, T, .045);
    const vib = OSC(v, 'sine', 5.3, T, stop), vg = G(v, 0); vg.gain.setValueAtTime(0, T); vg.gain.setValueAtTime(0, T + (off > 0 ? 0 : .35)); vg.gain.linearRampToValueAtTime(17, T + (off > 0 ? .3 : 1.1)); vib.connect(vg); vg.connect(o1.detune); vg.connect(o2.detune);
    o1.connect(a1); o2.connect(a2); a1.connect(mix); a2.connect(mix);
    const br = NS(v, 'white', T, stop), bf = F(v, 'bandpass', 3000, .8), bg = G(v, 0); bg.gain.setValueAtTime(0, T); bg.gain.linearRampToValueAtTime(.045, T + .02); bg.gain.setTargetAtTime(.012, T + .02, .1); br.connect(bf); bf.connect(bg); bg.connect(mix);
    mix.connect(lp); lp.connect(f1); f1.connect(f2); f2.connect(g); out(v, g, { bus: 'mus', hall: .5, pan: .12 });
  }
  /* 警报式司辰三音（S09）：方波 + 钟 */
  function alarmNote(T, f, dur, lv) {
    const v = nv(), o = OSC(v, 'square', f, T, T + dur + .08), o2 = OSC(v, 'square', f * 1.5, T, T + dur + .08), lp = F(v, 'lowpass', 3400, .8), g = G(v, 0), g2 = G(v, .35);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .002); g.gain.setValueAtTime(lv, T + dur); g.gain.linearRampToValueAtTime(0, T + dur + .03);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); out(v, g, { bus: 'mus', hall: .15, room: .15 });
    bell(T, f, .8, lv * .5, { tau: .22, hall: .2 });
  }
  /* 伺服：咔 + 200→1800Hz 上扫（带 38Hz 齿轮颤动） */
  function servo(T, lv, up, dur) {
    dur = dur || .45; const f0 = up ? 200 : 1800, f1 = up ? 1800 : 200, v = nv(), o = OSC(v, 'sawtooth', f0, T, T + dur + .1), o2 = OSC(v, 'square', f0 / 2, T, T + dur + .1);
    o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(f1, T + dur); o2.frequency.setValueAtTime(f0 / 2, T); o2.frequency.exponentialRampToValueAtTime(f1 / 2, T + dur);
    const bp = F(v, 'bandpass', 900, 3), g = G(v, 0), tr = G(v, .6), t = OSC(v, 'sine', 38, T, T + dur + .1), tg = G(v, .4);
    bp.frequency.setValueAtTime(f0 * 1.2, T); bp.frequency.exponentialRampToValueAtTime(f1 * 1.2, T + dur); t.connect(tg); tg.connect(tr.gain);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .03); g.gain.setValueAtTime(lv, T + dur * .85); g.gain.linearRampToValueAtTime(0, T + dur + .05);
    const o2g = G(v, .4); o.connect(bp); o2.connect(o2g); o2g.connect(bp); bp.connect(tr); tr.connect(g); out(v, g, { bus: 'int', room: .12 });
    const c = nv(), n = NS(c, 'white', T, T + .03), hf = F(c, 'highpass', 2200, .6), cg = G(c, lv * .5); cg.gain.setValueAtTime(lv * .5, T); cg.gain.setTargetAtTime(0, T, .004); n.connect(hf); hf.connect(cg); out(c, cg, { bus: 'int' });
  }
  /* 轻触的机械「咔」：继电器 / 灯管熄灭 / 击锤 */
  function click(T, lv, f, o) {
    o = o || {}; const v = nv(), n = NS(v, 'white', T, T + .04), hp = F(v, 'bandpass', f || 2600, 1.4), g = G(v, 0), s = OSC(v, 'sine', (f || 2600) * .55, T, T + .08), sg = G(v, 0);
    g.gain.setValueAtTime(lv, T); g.gain.setTargetAtTime(0, T, .003); sg.gain.setValueAtTime(lv * .5, T); sg.gain.setTargetAtTime(0, T, .008);
    n.connect(hp); hp.connect(g); s.connect(sg); out(v, g, { bus: o.bus || 'sfx', pan: o.pan, room: .2 }); out(v, sg, { bus: o.bus || 'sfx', pan: o.pan, room: .2 });
  }
  function boots(T, lv, pan, wet) {   // 脚步：湿皮靴落在列车地板
    const v = nv(), o = OSC(v, 'sine', 120, T, T + .2), g = G(v, 0), n = NS(v, 'brown', T, T + .12), lp = F(v, 'lowpass', 520, .8), ng = G(v, 0);
    o.frequency.setValueAtTime(130, T); o.frequency.exponentialRampToValueAtTime(70, T + .09);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .004); g.gain.setTargetAtTime(0, T + .004, .035);
    ng.gain.setValueAtTime(0, T); ng.gain.linearRampToValueAtTime(lv * .9, T + .003); ng.gain.setTargetAtTime(0, T + .003, .02);
    o.connect(g); n.connect(lp); lp.connect(ng); out(v, g, { bus: 'sfx', pan, room: .25 }); out(v, ng, { bus: 'sfx', pan, room: .25 });
    if (wet) drop('pud', T + .02, lv * .16, pan);
  }
  /* 屋顶重击：低频 thud + 金属共鸣 */
  function roofHit(T, lv) {
    const v = nv(), o = OSC(v, 'sine', 100, T, T + .8), g = G(v, 0);
    o.frequency.setValueAtTime(110, T); o.frequency.exponentialRampToValueAtTime(40, T + .25); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .004); g.gain.setTargetAtTime(0, T + .004, .1); o.connect(g); out(v, g, { bus: 'hero', room: .3 });
    [[186, .35, .25], [331, .25, .18], [517, .2, .14], [742, .12, .1], [1180, .07, .06]].forEach(([f, a, tau]) => {
      const q = OSC(v, 'sine', f * (1 + (M.random() - .5) * .02), T, T + tau * 8), qg = G(v, 0); qg.gain.setValueAtTime(0, T); qg.gain.linearRampToValueAtTime(lv * a, T + .002); qg.gain.setTargetAtTime(0, T + .002, tau); q.connect(qg); out(v, qg, { bus: 'hero', room: .35, hall: .15 });
    });
    const n = NS(v, 'white', T, T + .1), lp = F(v, 'lowpass', 3500, .7), ng = G(v, 0); ng.gain.setValueAtTime(lv * .7, T); ng.gain.setTargetAtTime(0, T, .015); n.connect(lp); lp.connect(ng); out(v, ng, { bus: 'hero' });
  }
  /* 枪声：硬削波的宽带爆裂 + 中频「裂」+ 低频炮响（尾音会被 cut 在 ~88ms 处切掉，所以能量全压在前 90ms） */
  let GUNCURVE = null;
  function gun(T) {
    if (!GUNCURVE) { GUNCURVE = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; GUNCURVE[i] = M.tanh(x * 3.2) / M.tanh(3.2); } }
    const v = nv(), sh = ctx.createWaveShaper(); sh.curve = GUNCURVE; v.n.push(sh); const sg = G(v, 1);
    const n = NS(v, 'white', T, T + .5), hp = F(v, 'highpass', 180, .6), g = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(2.2, T + .0007); g.gain.setTargetAtTime(0, T + .0007, .034); n.connect(hp); hp.connect(g); g.connect(sg);
    const n2 = NS(v, 'pink', T, T + .6), bp = F(v, 'bandpass', 1500, .45), g2 = G(v, 0); g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(2.4, T + .001); g2.gain.setTargetAtTime(0, T + .001, .05); n2.connect(bp); bp.connect(g2); g2.connect(sg);
    const o = OSC(v, 'sine', 140, T, T + .8), og = G(v, 0); o.frequency.setValueAtTime(190, T); o.frequency.exponentialRampToValueAtTime(34, T + .2); og.gain.setValueAtTime(0, T); og.gain.linearRampToValueAtTime(1.5, T + .002); og.gain.setTargetAtTime(0, T + .002, .13); o.connect(og); og.connect(sg);
    out(v, sg, { bus: 'hero', hall: .6, room: .5 });
  }
  /* S10 撞击：低频「嗵」+ 玻璃碎裂 + 电容爆音 + 白光啸 */
  function impact(T) {
    const v = nv(), o = OSC(v, 'sine', 80, T, T + 1.6), g = G(v, 0);
    o.frequency.setValueAtTime(90, T); o.frequency.exponentialRampToValueAtTime(26, T + .55); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(1.1, T + .004); g.gain.setTargetAtTime(0, T + .004, .26); o.connect(g);
    const o2 = OSC(v, 'sine', 160, T, T + 1), g2 = G(v, 0); o2.frequency.setValueAtTime(190, T); o2.frequency.exponentialRampToValueAtTime(55, T + .3); g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(.55, T + .003); g2.gain.setTargetAtTime(0, T + .003, .1); o2.connect(g2);
    const n = NS(v, 'white', T, T + .5), lp = F(v, 'lowpass', 4200, .7), ng = G(v, 0); ng.gain.setValueAtTime(1.2, T); ng.gain.setTargetAtTime(0, T, .05); n.connect(lp); lp.connect(ng);
    for (const x of [g, g2, ng]) out(v, x, { bus: 'hero', hall: .25 });
    playBuf(T + .01, BUF.shatter, 2.0, 1, { bus: 'hero', hall: .3 }); playBuf(T + .03, BUF.shatter, 1.0, .7, { bus: 'hero', pan: -.3 });
    for (let k = 0; k < 9; k++) playBuf(T + .02 + k * .045 + M.random() * .03, pick(BUF.pop), .5 * M.pow(.88, k), .8 + M.random() * .6, { bus: 'sfx', pan: (M.random() - .5) * 1.2 });
    const w = nv(), w1 = OSC(w, 'sine', 1900, T + .05, T + 3), w2 = OSC(w, 'sine', 3130, T + .05, T + 3), wg = G(w, 0);
    wg.gain.setValueAtTime(0, T + .05); wg.gain.linearRampToValueAtTime(.09, T + .35); wg.gain.setTargetAtTime(0, T + .35, .65); w1.connect(wg); const wg2 = G(w, .5); w2.connect(wg2); wg2.connect(wg); out(w, wg, { bus: 'int' });
  }
  function glassTing(T, f, lv) {
    const v = nv(), o = OSC(v, 'sine', f, T, T + 1.2), o2 = OSC(v, 'sine', f * 1.51, T, T + 1.2), g = G(v, 0), g2 = G(v, 0);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .002); g.gain.setTargetAtTime(0, T + .002, .12); g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(lv * .4, T + .002); g2.gain.setTargetAtTime(0, T + .002, .06);
    o.connect(g); o2.connect(g2); out(v, g, { bus: 'int', hall: .3, pan: (M.random() - .5) * 1.4 }); out(v, g2, { bus: 'int', hall: .3 });
  }
  /* CRT 关机「啵」/ 上电「啪—嗡」 */
  function crtOff(T, lv) {
    const v = nv(), o = OSC(v, 'sine', 5200, T, T + .6), g = G(v, 0); o.frequency.setValueAtTime(5200, T); o.frequency.exponentialRampToValueAtTime(170, T + .09);
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(lv, T + .002); g.gain.setTargetAtTime(0, T + .002, .035); o.connect(g);
    const h = OSC(v, 'sine', 15200, T, T + .8), hg = G(v, 0); h.frequency.exponentialRampToValueAtTime(7000, T + .5); hg.gain.setValueAtTime(0, T); hg.gain.linearRampToValueAtTime(lv * .22, T + .004); hg.gain.setTargetAtTime(0, T + .004, .1); h.connect(hg);
    const s = OSC(v, 'sine', 60, T, T + .3), sg = G(v, 0); sg.gain.setValueAtTime(0, T); sg.gain.linearRampToValueAtTime(lv * .8, T + .003); sg.gain.setTargetAtTime(0, T + .003, .04); s.connect(sg);
    for (const x of [g, hg, sg]) out(v, x, { bus: 'sfx', room: .2 });
  }
  function crtOn(T, lv) {
    const v = nv(), n = NS(v, 'white', T, T + .08), lp = F(v, 'lowpass', 5000, .6), g = G(v, 0); g.gain.setValueAtTime(lv, T); g.gain.setTargetAtTime(0, T, .008); n.connect(lp); lp.connect(g);
    const o = OSC(v, 'sine', 55, T, T + .9), og = G(v, 0); o.frequency.setValueAtTime(48, T); o.frequency.exponentialRampToValueAtTime(100, T + .35);
    og.gain.setValueAtTime(0, T); og.gain.linearRampToValueAtTime(lv * .9, T + .01); og.gain.setTargetAtTime(0, T + .01, .12); o.connect(og);
    const h = OSC(v, 'sine', 1800, T, T + .8), hg = G(v, 0); h.frequency.setValueAtTime(900, T); h.frequency.exponentialRampToValueAtTime(15700, T + .45); hg.gain.setValueAtTime(0, T); hg.gain.linearRampToValueAtTime(lv * .12, T + .1); hg.gain.setTargetAtTime(0, T + .4, .08); h.connect(hg);
    for (const x of [g, og, hg]) out(v, x, { bus: 'sfx', room: .2 });
  }
  /* 气动嘶声（车门 / 刹车） */
  function hiss(T, dur, lv) { sweepNoise(T, dur, 5200, 2600, .5, lv, { buf: 'white', type: 'highpass', shape: 'decay', bus: 'sfx', room: .2 }); }

  /* ====================================================================
     配乐和弦（MIDI）
     ==================================================================== */
  const CH = {
    Dm9: V(38, [0, 7, 15, 19, 22, 26, 31]), Bbmaj7: V(34, [0, 7, 16, 23, 28, 31, 35]), Gm9: V(31, [0, 7, 15, 22, 26, 31, 34]),
    Dm: V(38, [0, 7, 12, 15, 19, 24, 27]), Bb: V(34, [0, 7, 12, 16, 19, 24, 28]), Gm: V(31, [0, 7, 12, 15, 19, 24, 27]), A: V(33, [0, 7, 12, 16, 19, 24, 28]),
    Dfull: V(26, [0, 7, 12, 19, 24, 27, 31, 36]),
    Dmaj9: V(38, [0, 7, 16, 19, 23, 26, 31]), Gmaj9: V(31, [0, 7, 16, 19, 23, 26, 31]), Bm9: V(35, [0, 7, 15, 19, 22, 26, 31]), Aadd9: V(33, [0, 7, 12, 16, 19, 26, 28]),
    Asus4: V(33, [0, 7, 12, 17, 19, 24, 29, 31]),
    LoDm9: V(26, [0, 7, 15, 19, 22, 26, 31]), LoBbmaj7: V(22, [0, 7, 16, 23, 28, 31, 35]),
  };
  const BASS = {   // 16 分音符锯齿琶音（相对根音的半音数）
    m: [0, 0, 12, 0, 7, 0, 12, 0, 15, 0, 12, 0, 7, 0, 10, 12], M: [0, 0, 12, 0, 7, 0, 12, 0, 16, 0, 12, 0, 7, 0, 11, 12],
  };

  /* ====================================================================
     分镜配乐 / 音效时间表（镜头组内时间）
     X.at(t, fn(T,off), {d,s,n,lo})  X.cv(曲线, 关键帧)  X.rain / X.type / X.clacks ...
     ==================================================================== */
  const SC = {};
  /* 一组日常封装 */
  function mkX(g, t0, dur, ev, ck) {
    const r = rng32(0x9E3779B9 ^ g.charCodeAt(1) * 977 ^ g.charCodeAt(2) * 131);
    const X = {
      g, t0, dur, r,
      at(t, fn, o) { o = o || {}; ev.push({ t: t0 + t, fn, d: o.d || 0, s: !!o.s, n: o.n || '', lo: !!o.lo, g }); },
      cv(name, keys) { (ck[name] || (ck[name] = [])).push([g, keys]); },
      zero(names) { names.forEach(n => X.cv(n, [[0, 0], [dur, 0]])); },
      pad(t, notes, d, o) { X.at(t, (T, off) => pad(T, notes, d, Object.assign({ off }, o)), { d: d + (o && o.rel || .9) * 1.2, s: true, n: 'pad' }); },
      bell(t, f, d, lv, o) { X.at(t, (T, off) => bell(T, f, d, lv, Object.assign({ off }, o)), { d, s: true, n: 'bell' }); },
      sax(t, m, d, lv) { X.at(t, (T, off) => sax(T, m, d, lv, { off }), { d, s: true, n: 'sax' }); },
      drone(t, f, d, lv, att, o) { X.at(t, (T, off) => drone(T, f, d, lv, att, Object.assign({ off }, o)), { d, s: true, n: 'drone' }); },
      heart(t, lv, gap, bus) { X.at(t, T => heart(T, lv, gap, bus), { n: 'heart' }); },
      thump(t, lv) { X.at(t, T => thump(T, lv), { n: 'thump' }); },
      blip(t, f, lv) { X.at(t, T => blip(T, f || 1200, lv || .12), { n: 'hud-chirp' }); },
      ping(t, f, lv, d, o) { X.at(t, T => ping(T, f, lv, d, o), { n: 'hud-ping' }); },
      thunder(t, o) { X.at(t, T => thunder(T, o), { n: 'thunder' }); },
      car(t, o) { X.at(t, T => carPass(T, o), { n: 'car-pass', lo: true }); },
      arc(t, lv, bus) { X.at(t, T => arc(T, lv, bus), { n: 'arc' }); },
      click(t, lv, f, o) { X.at(t, T => click(T, lv, f, o), { n: 'click' }); },
      rain(kind, keys, o) {      // 时变速率的泊松落点（确定性随机）
        o = o || {}; const lam = M.max.apply(null, keys.map(k => k[1])); if (lam <= 0) return;
        let t = keys[0][0]; const te = keys[keys.length - 1][0];
        for (; ;) {
          t += -M.log(1 - r()) / lam; if (t >= te) break;
          if (r() * lam <= keyAt(keys, t)) { const lv = (o.lv || .1) * (.55 + .9 * r()), pan = (r() * 2 - 1) * (o.pan == null ? .7 : o.pan); X.at(t, T => drop(kind, T, lv, pan), { lo: true, n: 'drop-' + kind }); }
        }
      },
      type(t, n, cps, o) {      // 打字声
        o = o || {};
        for (let i = 0; i < n; i++) { const tt = t + i / cps + (r() - .5) * .4 / cps, lv = (o.lv || .3) * (.7 + .5 * r()), pan = o.pan == null ? (r() - .5) * .3 : o.pan; X.at(tt, T => key(T, o.kind, lv, pan), { lo: true, n: 'key-' + (o.kind || 'mech') }); }
      },
      clacks(t0_, t1, period, o) {   // 轨缝「哐当」，period 可为数或关键帧
        o = o || {}; let t = t0_;
        while (t < t1) {
          const rate = o.rate ? keyAt(o.rate, t) : 1, lv = (o.lv || .3) * (o.lvk ? keyAt(o.lvk, t) : 1), pan = o.pan == null ? 0 : (typeof o.pan === 'function' ? o.pan(t) : o.pan), tt = t;
          X.at(tt, T => clack(T, lv, rate, o.int, pan), { n: 'clack' });
          t += (typeof period === 'number' ? period : keyAt(period, t)) * (1 + (r() - .5) * .05);
        }
      },
      sparks(t0_, t1, gapLo, gapHi, lv, bus) {
        let t = t0_ + gapLo * r(); while (t < t1) { const l = lv * (.6 + .6 * r()); X.arc(t, l, bus); t += gapLo + (gapHi - gapLo) * r(); }
      },
    };
    return X;
  }

  /* ---------- S01 一滴雨（6s）：静默起始 / 两下心跳 / 远雷 / 嗒 / 噗 ---------- */
  SC.S01 = X => {
    X.cv('rainWash', [[0, 0], [2.2, 0], [3.4, .08], [6, .22]]); X.cv('rainBody', [[0, 0], [2.4, 0], [6, .12]]);
    X.cv('city', [[0, 0], [2.6, 0], [6, .12]]); X.cv('traffic', [[0, 0], [3, 0], [6, .08]]);
    X.thump(.6, .75); X.thump(1.4, .95);
    X.thunder(2.2, { dur: 5.2, lv: .3, dist: .95, crack: 0, pan: -.2 });
    X.rain('hat', [[2.6, 0], [4, 3], [6, 6]], { lv: .1 }); X.rain('pud', [[3, 0], [4, 2], [6, 4]], { lv: .07 });
    /* 4.0 雨滴砸上帽檐：清脆「嗒」，慢动作里拉长成带混响的鼓点 */
    X.at(4.0, T => {
      playBuf(T, BUF.drops.hat[0], .8, 1, { bus: 'sfx', room: .3 }); ping(T, 1820, .1, .02, { type: 'sine', room: .4 });
      sweepTone(T, .5, 215, 112, 'sine', .34, { bus: 'sfx', gate: .9, hall: .35 });
      sweepNoise(T + .01, .22, 1700, 700, .8, .08, { bus: 'sfx', gate: 1, shape: 'decay' });
    }, { n: 'brim-hit' });
    for (let i = 0; i < 12; i++) X.at(4.03 + i * .035 + X.r() * .04, T => playBuf(T, pick(BUF.drops.sp), .22 * M.pow(.85, i), .8 + M.random() * .8, { bus: 'sfx', pan: (M.random() - .5) * 1.4, room: .2 }), { lo: true, n: 'splash-bit' });
    /* 5.2 子水珠撞在镜头上：闷「噗」 */
    X.at(5.2, T => { sweepTone(T, .18, 135, 62, 'sine', .42, { bus: 'sfx', lp: 320 }); sweepNoise(T, .12, 480, 240, .7, .2, { bus: 'sfx', type: 'lowpass', shape: 'decay', room: .2 }); drop('pud', T + .02, .25, 0); }, { n: 'lens-splat' });
    /* 铜管 pad 在片尾从极弱膨胀：Dm9，卡在 S02 的第一个和弦上 */
    X.pad(5.15, CH.Dm9, 4.5 + .85, { att: 1.5, lv: .12, rel: 2.2, c0: 380, c1: 2300, c2: 1300 });
    X.cv('musLevel', [[0, 1], [6, 1]]);
  };

  /* ---------- S02 龙脊（9s）：pad / 车流 / 雷 / 列车 / 鸣笛 A–E ---------- */
  SC.S02 = X => {
    X.cv('rainWash', [[0, .22], [3.5, .28], [9, .22]]); X.cv('rainBody', [[0, .16], [9, .14]]);
    X.cv('city', [[0, .5], [9, .45]]); X.cv('traffic', [[0, .5], [9, .5]]);
    X.cv('rail', [[0, 0], [5.3, 0], [6.4, .45], [9, .5]]); X.cv('wind', [[0, .1], [9, .12]]);
    X.cv('railLP', [[0, 150], [9, 180]]);
    X.pad(4.2, CH.Bbmaj7, 9 - 4.2 + 5.0, { att: 2.4, lv: .11, rel: 2, c0: 360, c1: 2000, c2: 1200 });
    X.car(1.5, { dir: 1, near: .3, lv: .12, dur: 2 }); X.car(2.8, { dir: -1, near: .35, lv: .13, dur: 1.9 }); X.car(7.4, { dir: 1, near: .5, lv: .17, dur: 1.5 });
    /* 3.5 闪电：静电「嘶」，+0.4s 撕裂的雷 + 滚雷 */
    X.at(3.5, T => sweepNoise(T, .09, 6000, 2500, .7, .05, { buf: 'white', type: 'highpass', bus: 'amb' }), { n: 'lightning-hiss' });
    X.thunder(3.9, { dur: 6.5, lv: .62, dist: .35, crack: 1, pan: .1 });
    X.clacks(5.9, 9, .52, { lv: .2, lvk: [[5.9, .4], [7.2, 1], [9, 1]], pan: t => lerp(.75, -.25, clamp((t - 5.5) / 3.5, 0, 1)) });
    X.at(6.2, T => horn(T, 440, .6, .27, .45), { n: 'horn-A' }); X.at(6.2 + .66, T => horn(T, 659.26, 1.25, .27, .35), { n: 'horn-E' });
  };

  /* ---------- S03 雨帘·义眼（12s） ---------- */
  SC.S03 = X => {
    X.cv('rainWash', [[0, .26], [12, .26]]); X.cv('rainBody', [[0, .18], [12, .18]]);
    X.cv('city', [[0, .4], [12, .4]]); X.cv('traffic', [[0, .55], [5, .5], [8, .25], [12, .2]]); X.cv('neon', [[0, .06], [5, .06], [8, .03], [12, .03]]);
    X.cv('wLP', [[0, 19000], [4.9, 19000], [7.3, 1100], [8.6, 300], [11.2, 300], [11.3, 19000], [12, 19000]]);
    X.cv('rail', [[0, 0], [12, 0]]);
    X.rain('conc', [[0, 18], [12, 18]], { lv: .09 }); X.rain('coat', [[0, 8], [12, 8]], { lv: .1, pan: .3 }); X.rain('pud', [[0, 10], [12, 10]], { lv: .08 });
    [[.8, 1, .5, .19], [2.0, 1, .4, .17], [3.15, 1, 1, .42], [4.3, 1, .6, .22], [5.6, 1, .45, .14]].forEach(([t, d, nr, lv]) => X.car(t, { dir: d, near: nr, lv, dur: nr > .9 ? .85 : 1.7 }));
    /* 5.0 义眼点亮：咔—嗡 200→1800Hz，紧接 HUD A4 */
    X.at(5.0, T => servo(T, .44, true, .5), { n: 'eye-servo' }); X.at(5.58, T => ping(T, 440, .2, .09, { room: .35 }), { n: 'hud-A4' });
    /* 委托字：8ms 1.2kHz 数据啁啾 */
    [7.8, 8.5, 9.2, 9.9, 10.8].forEach(t => X.blip(t, 1200, .16));
    X.at(7.5, T => drone(T, 70, 3.6, .08, 1.2, { bus: 'int' }), { n: 'eye-hum' });
    X.heart(9.9, .55, .3); X.heart(10.7, .6, .3); X.heart(11.5, .66, .28);
    X.at(9.9, T => playBuf(T, BUF.tear, .4, 1, { rateTo: .28, rateDur: .32, bus: 'int', lp: 4500 }), { n: 'tape-glitch' });
    /* 11.3 已接受：叶片「咔—嚓」全开 + 外界声音恢复 + 司辰三音 A4 E5 C5 第一次完整奏出 */
    X.at(11.3, T => { click(T, .5, 3100, { bus: 'int' }); click(T + .045, .4, 1900, { bus: 'int' }); }, { n: 'blades-open' });
    X.bell(11.3, 440, 3.5, .42, { hall: .7 }); X.bell(11.3 + .28, 659.26, 3.5, .4, { hall: .7 }); X.bell(11.3 + .56, 523.25, 3.5, .44, { hall: .7 });
    X.pad(5.0, CH.Gm9, 3.9, { att: 2, lv: .1, rel: 1.5, c0: 360, c1: 1800, c2: 1000 });
    X.pad(8.9, CH.Dm9, 3.3, { att: 1.6, lv: .11, rel: .35, c0: 380, c1: 2100, c2: 1300 });
    X.cv('musDuck', [[0, 1], [.8, 1], [1.0, .6], [3.0, .6], [3.2, 1], [3.1, 1], [3.3, .6], [5.3, .6], [5.55, 1], [12, 1]].sort((a, b) => a[0] - b[0]));
  };

  /* ---------- S04 逆行（12s）：100BPM 追逐 ---------- */
  function chaseBar(X, t0, root, q, b, o) {
    o = o || {}; const ST = .15, n = o.steps || 16, pat = BASS[q];
    for (let s = 0; s < n; s++) {
      const T0 = t0 + s * ST, acc = s % 4 === 0;
      X.at(T0, T => bassNote(T, root + pat[s], ST * .9, acc ? .3 : .22, .35 + .1 * b), { n: 'bass-arp' });
      if (s % 2 === 0 && o.hats !== false) X.at(T0, T => hat(T, s % 4 === 2 ? .08 : .035, s === 14), { n: 'hat' });
    }
    for (const s of [0, 6, 10, ...(b === 2 || b === 4 ? [12] : [])]) if (s < n) X.at(t0 + s * ST, T => kick(T, s === 0 ? .85 : .6), { n: 'kick' });
    for (const s of [0, 8]) if (s < n) X.at(t0 + s * ST, T => snare(T, s === 0 ? .9 : .7), { n: s === 0 ? 'snare-cut' : 'snare' });
    if (n === 16 && (b === 1 || b === 3)) { X.at(t0 + 14 * ST, T => snare(T, .3, { gate: .5 }), { n: 'snare-fill' }); X.at(t0 + 15 * ST, T => snare(T, .42, { gate: .6 }), { n: 'snare-fill' }); }
  }
  SC.S04 = X => {
    const B = 2.4, bars = [[CH.Dm, 38, 'm'], [CH.Bb, 34, 'M'], [CH.Gm, 31, 'm'], [CH.Dm, 38, 'm'], [CH.A, 33, 'M']];
    bars.forEach(([ch, root, q], b) => {
      chaseBar(X, b * B, root, q, b);
      X.pad(b * B, ch, B + .35, { att: .22, lv: .13, rel: .5, c0: 600, c1: 2900, c2: 1700, hall: .35 });
    });
    X.cv('rainWash', [[0, .12], [12, .12]]); X.cv('rainBody', [[0, .08], [12, .08]]); X.cv('city', [[0, .3], [12, .22]]); X.cv('traffic', [[0, .55], [2.4, .35], [12, .3]]);
    X.cv('tire', [[0, 0], [2.3, 0], [2.5, .2], [7.1, .2], [7.3, 0], [9.5, 0], [9.7, .22], [12, .25]]);
    X.cv('whine', [[0, 0], [2.3, 0], [2.5, .07], [7.1, .07], [7.3, 0], [9.5, 0], [9.7, .07], [12, .08]]);
    X.cv('rail', [[0, 0], [9.6, 0], [12, .5]]); X.cv('railLP', [[0, 130], [12, 130]]); X.cv('wind', [[0, .14], [12, .14]]);
    /* D 段（7.2–9.6）：监控 2×2，音乐压成单声道 + 磁带抖晃 + 50Hz 电流嗡 */
    X.cv('musMono', [[0, 0], [7.14, 0], [7.2, 1], [9.55, 1], [9.62, 0], [12, 0]]); X.cv('musSt', [[0, 1], [7.14, 1], [7.2, 0], [9.55, 0], [9.62, 1], [12, 1]]);
    X.cv('crtHum', [[0, 0], [7.15, 0], [7.2, .05], [9.55, .05], [9.62, 0], [12, 0]]);
    X.cv('wLP', [[0, 19000], [7.14, 19000], [7.2, 6500], [9.55, 6500], [9.62, 19000], [12, 19000]]);
    [[2.7, 1, .9, .3], [3.25, -1, .85, .3], [3.85, 1, .9, .32], [4.4, -1, .8, .3], [5.15, -1, .95, .4], [5.95, -1, .95, .4], [6.55, 1, .6, .22], [9.9, -1, .9, .38], [10.55, 1, .9, .4], [11.2, -1, .95, .45]]
      .forEach(([t, d, nr, lv]) => X.car(t, { dir: d, near: nr, lv, dur: nr > .85 ? .85 : 1.3, fc: 520 + X.r() * 300 }));
    for (let t = .5; t < 2.3; t += .4 + X.r() * .3) X.car(t, { dir: X.r() < .5 ? 1 : -1, near: .2, lv: .06, dur: 2 });
    [2.95, 3.55, 4.25].forEach(t => X.at(t, T => sweepNoise(T, .3, 3500, 900, .6, .13, { bus: 'sfx', shape: 'decay', pan: (M.random() - .5) * 1.2 }), { n: 'tire-splash' }));
    /* D：切换四路机位的数字滴答，8.4 标签闪烁处一声极短的「嘀」 */
    [0, .04, .08, .12].forEach((d, i) => X.at(7.2 + d, T => blip(T, 1500 + i * 220, .1, .006), { n: 'cam-tick' }));
    X.blip(8.4, 2400, .13); X.blip(8.46, 1800, .1);
    X.at(5.0, T => sweepNoise(T, .6, 700, 5000, .6, .05, { bus: 'sfx', shape: 'bump' }), { n: 'headlight-whoosh' });
  };

  /* ---------- S05 1997（11s）：子弹时间 / 抽空 / 倒吸 / 落地 / 桥下电弧 ---------- */
  SC.S05 = X => {
    /* 0–1.8 追逐延续（小节第 4 拍起跳处切断） */
    chaseBar(X, 0, 38, 'm', 0, { steps: 12 }); X.pad(0, CH.Dm, 1.9, { att: .2, lv: .13, rel: .3, c0: 600, c1: 2900, c2: 1700, hall: .35 });
    X.cv('rainWash', [[0, .12], [1.7, .12], [2.1, .05], [6.0, .05], [6.4, .24], [7.7, .22], [9.15, .22], [9.3, .05], [10.55, .05], [11, .1]]);
    X.cv('rainBody', [[0, .08], [11, .1]]); X.cv('city', [[0, .2], [1.7, .2], [2.1, 0], [6.0, 0], [6.4, .16], [9, .16], [11, .1]]); X.cv('traffic', [[0, .3], [1.7, .3], [2.1, 0], [6, 0], [6.4, .2], [9, .15], [11, .05]]);
    X.cv('wind', [[0, .14], [1.7, .14], [2.1, 0], [6.0, 0], [6.5, .4], [7.8, .5], [8.0, .35], [9.1, .35], [10.8, .1], [11, .06]]);
    X.cv('tire', [[0, .25], [1.75, .25], [1.85, 0], [11, 0]]); X.cv('whine', [[0, .08], [1.75, .08], [1.85, 0], [11, 0]]);
    X.cv('rail', [[0, .5], [1.7, .5], [1.9, 0], [6.7, 0], [7.75, .55], [7.8, .8], [9.1, .8], [9.3, .4], [10.55, .4], [11, .3]]);
    X.cv('railLP', [[0, 130], [7.7, 130], [7.8, 400], [9.1, 400], [9.25, 120], [11, 120]]);
    /* 起跳 1.8：世界被高通整体抽空，只剩心跳和耳鸣 */
    X.cv('wHP', [[0, 10], [1.72, 10], [2.05, 4200], [6.0, 4200], [6.33, 10], [11, 10]]); X.cv('wVol', [[0, 1], [1.8, 1], [2.1, .6], [6.0, .6], [6.33, 1], [11, 1]]);
    X.cv('tinn', [[0, 0], [1.72, 0], [2.0, .05], [6.0, .06], [6.25, 0], [11, 0]]);
    [2.15, 3.55, 4.95].forEach((t, i) => X.heart(t, .8 + i * .08, .42));
    X.at(1.9, T => sweepTone(T, .3, 90, 38, 'sine', .55, { bus: 'int' }), { n: 'leap-thud' });
    X.at(2.5, T => { sweepNoise(T, 1.2, 160, 420, .6, .55, { bus: 'int', type: 'lowpass', shape: 'bump', buf: 'brown' }); sweepTone(T + .05, 1.2, 52, 40, 'sine', .16, { bus: 'int', shape: 'bump' }); }, { n: 'wing-whoosh' });
    X.drone(3.0, 36, 3.2, .12, 1.4, { bus: 'int' });
    /* 倒吸：反向膨胀的噪声，6.3 爆发 + 铜管全奏 */
    X.at(5.5, T => { sweepNoise(T, .8, 300, 7500, .5, .42, { bus: 'int', shape: 'swell', buf: 'white', type: 'bandpass' }); sweepTone(T, .8, 90, 1600, 'sawtooth', .07, { bus: 'int', shape: 'swell', lp: 1500 }); }, { n: 'reverse-suck' });
    X.pad(6.3, CH.Dfull, 1.5, { att: .035, lv: .38, rel: .16, c0: 900, c1: 4200, c2: 2200, hall: .6, q: 1.4 });
    X.at(6.3, T => { kick(T, 1.4, 'hero'); snare(T, .8, { bus: 'hero' }); sweepNoise(T, 2.2, 7500, 4200, .5, .36, { bus: 'sfx', hall: .5, type: 'highpass', buf: 'white', shape: 'decay' }); sweepTone(T, .9, 70, 30, 'sine', .8, { bus: 'hero' }); }, { n: 'burst' });
    /* 7.8 落地：金属车顶重击 + 列车轰鸣 + 轨缝 */
    X.at(7.8, T => roofHit(T, .85), { n: 'roof-hit' });
    X.clacks(8.05, 9.15, .36, { lv: .5, pan: .0 });
    X.at(8.7, T => sweepNoise(T, 1.4, 500, 1400, .5, .1, { bus: 'amb', shape: 'bump' }), { n: 'wind-gust' });
    X.sparks(7.95, 9.1, .3, .8, .5);
    X.rain('tin', [[7.85, 0], [8, 18], [9.15, 18]], { lv: .09 }); X.rain('coat', [[7.85, 0], [8, 8], [9.15, 8]], { lv: .09 });
    /* 9.2 钻进桥下：低通下压的「嗡」，三次电弧与三下军鼓同步，翼尖撬舱盖 */
    X.cv('wLP', [[0, 19000], [9.1, 19000], [9.22, 420], [10.5, 420], [10.72, 19000], [11, 19000]]);
    X.drone(9.15, 58, 1.5, .22, .08, { bus: 'int', rel: .15 });
    [9.5, 9.92, 10.34].forEach((t, i) => { X.arc(t, .7 + i * .06, 'int'); X.at(t, T => snare(T, .9, { bus: 'int', gate: .5 }), { n: 'snare-arc' }); X.at(t, T => kick(T, .5, 'int'), { n: 'kick-arc' }); });
    X.at(10.36, T => { sweepTone(T, .3, 880, 1500, 'sawtooth', .1, { bus: 'int', lp: 3000, shape: 'bump' }); sweepTone(T + .3, .2, 1500, 700, 'sawtooth', .08, { bus: 'int', lp: 2600, shape: 'decay' }); }, { n: 'hatch-pry' });
    X.at(10.74, T => { click(T, .4, 800, { bus: 'sfx' }); boots(T + .08, .25, 0); }, { n: 'hatch-in' });
  };

  /* ---------- S06 第七节车厢（7s）：音乐全退 ---------- */
  SC.S06 = X => {
    X.cv('rainWash', [[0, .1], [7, .1]]); X.cv('rainBody', [[0, .05], [7, .05]]); X.cv('city', [[0, .1], [7, .06]]); X.cv('traffic', [[0, .06], [7, .03]]); X.cv('wind', [[0, .03], [7, .03]]);
    X.cv('rail', [[0, .3], [7, .3]]); X.cv('railLP', [[0, 140], [7, 140]]); X.cv('wLP', [[0, 19000], [7, 19000]]); X.cv('tire', [[0, 0], [7, 0]]); X.cv('whine', [[0, 0], [7, 0]]);
    X.cv('wHP', [[0, 10], [7, 10]]); X.cv('wVol', [[0, 1], [7, 1]]);
    const out_t = [2.45, 3.15, 3.85, 4.55, 5.25, 5.95];   // 灯管逐根熄灭
    X.cv('neon', [[0, .2], [out_t[0], .2], ...out_t.flatMap((t, i) => [[t, .2 - i * .03], [t + .04, .2 - (i + 1) * .033]]), [7, .02]].sort((a, b) => a[0] - b[0]));
    X.cv('crtWhine', [[0, 0], [5.6, 0], [6.8, .2], [7, .22]]); X.cv('crtStatic', [[0, 0], [5.8, 0], [7, .03]]); X.cv('crtHum', [[0, 0], [7, 0]]);
    X.clacks(.3, 7, .62, { lv: .3, int: true, pan: -.1 });
    X.rain('win', [[0, 15], [7, 15]], { lv: .09, pan: .9 });
    /* 他从舱口落下 */
    X.at(.15, T => { click(T, .4, 700, { bus: 'sfx' }); }, { n: 'hatch-open' }); X.at(.55, T => { boots(T, .5, 0, true); sweepNoise(T, .2, 700, 300, .8, .12, { bus: 'sfx', shape: 'decay', type: 'lowpass' }); }, { n: 'land' });
    for (let t = 1.45, i = 0; t < 6.6; t += .56 + X.r() * .05, i++) { const lv = .17 + .02 * i; X.at(t, T => boots(T, lv, (i % 2 ? .08 : -.08), i % 2), { n: 'step' }); }
    X.blip(1.0, 1200, .1); X.blip(1.6, 1200, .1);
    X.at(1.8, T => servo(T, .09, true, .35), { n: 'cam-whirr' });
    /* 灯管熄灭「咔」+ 坏灯管频闪「滋滋」 */
    out_t.forEach((t, i) => X.click(t, .26, 2200 + i * 160, { pan: lerp(-.3, .3, X.r()) }));
    for (let t = .3; t < 6.2; t += .35 + X.r() * .7) X.at(t, T => { const n = 2 + ((M.random() * 3) | 0); for (let k = 0; k < n; k++) sweepNoise(T + k * .045, .035, 2600, 1600, 2, .07, { buf: 'white', bus: 'sfx', pan: -.5 }); }, { n: 'tube-buzz', lo: true });
    /* 3.5 拔枪：从喉囊滑出 → 扳起击锤「咔哒」 */
    X.at(2.95, T => { sweepNoise(T, .5, 900, 2600, 1.8, .13, { bus: 'sfx', shape: 'bump', buf: 'white', room: .2 }); sweepNoise(T + .05, .4, 220, 420, .7, .09, { bus: 'sfx', shape: 'bump', type: 'lowpass', buf: 'brown' }); }, { n: 'revolver-slide' });
    X.at(3.5, T => { click(T, .55, 2700, { bus: 'sfx' }); click(T + .075, .62, 3600, { bus: 'sfx' }); sweepTone(T + .075, .08, 1900, 900, 'triangle', .06, { bus: 'sfx' }); }, { n: 'hammer-cock' });
    X.cv('musDuck', [[0, .6], [7, .6]]);
  };

  /* ---------- S07 零号乘客（11s）：时间变慢 / 匹配提示音 / 悲剧铜管 / CRT 打字 ---------- */
  SC.S07 = X => {
    X.cv('rainWash', [[0, .08], [11, .06]]); X.cv('rainBody', [[0, .04], [11, .03]]); X.cv('city', [[0, .05], [11, .03]]); X.cv('traffic', [[0, .03], [11, .01]]); X.cv('wind', [[0, 0], [11, 0]]);
    X.cv('rail', [[0, .3], [4.5, .2], [11, .12]]); X.cv('railLP', [[0, 140], [4.5, 55], [11, 45]]);
    X.cv('neon', [[0, .02], [11, .015]]);
    X.cv('crtStatic', [[0, .3], [1.95, .3], [2.0, .015], [5.4, .015], [5.5, .03], [11, .03]]);
    X.cv('crtWhine', [[0, .22], [11, .22]]); X.cv('crtHum', [[0, 0], [5.45, 0], [5.5, .05], [11, .05]]);
    X.cv('tvWet', [[0, 0], [10.82, 0], [10.9, 1], [11, 1]]); X.cv('tvDry', [[0, 1], [10.82, 1], [10.9, 0], [11, 0]]);
    /* 铁轨节律变慢、音高下滑（主观时间变慢） */
    X.clacks(.1, 11, [[0, .62], [2, .86], [4.5, 1.9], [11, 2.6]], { lv: .26, int: true, pan: -.1, rate: [[0, 1], [2, .92], [4.5, .6], [11, .5]], lvk: [[0, 1], [11, .7]] });
    X.rain('win', [[0, 10], [4.5, 6], [11, 3]], { lv: .07, pan: .9 });
    /* 匹配百分比：HUD 提示音越来越急 */
    X.at(2.0, T => ping(T, 784, .2, .06, { room: .3 }), { n: 'match-12' });
    X.at(2.8, T => { ping(T, 988, .21, .05); ping(T + .12, 988, .2, .05); }, { n: 'match-47' });
    X.at(3.6, T => { for (let k = 0; k < 3; k++) ping(T + k * .085, 1319, .22, .04); }, { n: 'match-99.7' });
    X.at(4.5, T => { ping(T, 659.26, .26, .16, { type: 'sawtooth', lp: 2200 }); ping(T + .2, 440, .28, .45, { type: 'sawtooth', lp: 1800, room: .5 }); sweepTone(T, .7, 62, 40, 'sine', .45, { bus: 'int' }); }, { n: 'lock-on' });
    X.pad(3.6, [46, 58, 70], 7.3, { att: .9, lv: .22, rel: .5, c0: 340, c1: 1500, c2: 900, q: 3, vib: 14, hall: .7, det: 9 });
    /* CRT 亮起：消磁「嗡」+ 逐行打字 */
    X.at(5.5, T => crtOn(T, .35), { n: 'crt-on' });
    X.type(5.5, 12, 14, { kind: 'crt', lv: .24 }); X.type(6.8, 16, 15, { kind: 'crt', lv: .24 }); X.type(8.1, 10, 14, { kind: 'crt', lv: .24 }); X.type(9.4, 12, 15, { kind: 'crt', lv: .24 });
    X.at(1.99, T => click(T, .2, 1200, { bus: 'sfx' }), { n: 'snow-off' });
    X.at(10.82, T => playBuf(T, BUF.tear, .45, 1, { bus: 'sfx' }), { n: 'tear-out' });
    X.cv('musDuck', [[0, .6], [11, .6]]);
  };

  /* ---------- S08 第一段记忆（6s）：老电视单声道喇叭 ---------- */
  SC.S08 = X => {
    X.zero(['rainWash', 'rainBody', 'city', 'traffic', 'wind', 'rail', 'neon', 'whine', 'tire']);
    X.cv('tvWet', [[0, 1.7], [6, 1.7]]); X.cv('tvDry', [[0, 0], [6, 0]]);   // 电视喇叭频带窄，补 +4.6dB 让打字声听得清
    X.cv('crtStatic', [[0, .08], [6, .08]]); X.cv('crtWhine', [[0, .3], [6, .3]]); X.cv('crtHum', [[0, .08], [6, .08]]);
    X.cv('wLP', [[0, 19000], [6, 19000]]); X.cv('wHP', [[0, 10], [6, 10]]); X.cv('wVol', [[0, 1], [6, 1]]);
    X.at(0, T => playBuf(T, BUF.tear, .6, 1, { bus: 'sfx' }), { n: 'glitch-in' });
    X.type(.15, 12, 18, { kind: 'mech', lv: .38 }); X.type(1.0, 47, 23, { kind: 'mech', lv: .42 });
    [1.2, 2.4, 3.6, 4.8].forEach(t => X.at(t, T => sweepNoise(T, .32, 1400, 220, .7, .14, { bus: 'sfx', shape: 'bump' }), { n: 'tracking-bar' }));
    [0, .38, .76].forEach((d, i) => X.at(3.0 + d, T => playBuf(T, BUF.box['AEC'[i]], .5, 1, { bus: 'mus', hall: .25 }), { n: 'musicbox-' + 'AEC'[i] }));
    [0, .45, .95].forEach((d, i) => X.at(4.55 + d, T => playBuf(T, BUF.box['AEC'[i]], .33, .93 - i * .05, { bus: 'mus', hall: .3 }), { n: 'musicbox2-' + 'AEC'[i] }));
    [3.2, 3.62, 3.98, 4.25, 4.45].forEach(t => X.at(t, T => ping(T, 1900, .08, .006, { room: 0 }), { n: 'pen' }));
    [4.5, 4.7, 4.9].forEach(t => X.at(t, T => sweepTone(T, .06, 330, 200, 'square', .09, { bus: 'sfx', lp: 1500 }), { n: 'pedal' }));
    X.at(5.15, T => sweepTone(T, .24, 2600, 190, 'square', .22, { bus: 'sfx', lp: 5000, shape: 'decay' }), { n: 'turn-line' });
    X.at(5.47, T => sweepTone(T, .1, 400, 1600, 'square', .12, { bus: 'sfx', lp: 5000 }), { n: 'turn-back' });
    X.cv('musDuck', [[0, 1], [3.45, 1], [3.6, .55], [6, .55]]);
  };

  /* ---------- S09 对视（7s）：心跳加速 / 伺服 / 警报 / 枪声 / 绝对静默 ---------- */
  SC.S09 = X => {
    X.cv('tvWet', [[0, 0], [7, 0]]); X.cv('tvDry', [[0, 1], [7, 1]]);
    X.cv('rainWash', [[0, .06], [6.09, .06], [6.1, 0], [7, 0]]); X.cv('rainBody', [[0, .03], [6.09, .03], [6.1, 0], [7, 0]]); X.cv('city', [[0, .04], [6.09, .04], [6.1, 0], [7, 0]]);
    X.cv('traffic', [[0, 0], [7, 0]]); X.cv('wind', [[0, 0], [7, 0]]); X.cv('neon', [[0, .015], [6.09, .015], [6.1, 0], [7, 0]]);
    X.cv('rail', [[0, .18], [6.09, .18], [6.1, 0], [7, 0]]); X.cv('railLP', [[0, 120], [7, 120]]); X.cv('tire', [[0, 0], [7, 0]]); X.cv('whine', [[0, 0], [7, 0]]);
    X.cv('crtStatic', [[0, .03], [6.09, .03], [6.1, 0], [7, 0]]); X.cv('crtWhine', [[0, .2], [6.09, .2], [6.1, 0], [7, 0]]); X.cv('crtHum', [[0, .06], [6.09, .06], [6.1, 0], [7, 0]]);
    X.cv('wLP', [[0, 19000], [7, 19000]]); X.cv('wHP', [[0, 10], [7, 10]]); X.cv('wVol', [[0, 1], [7, 1]]);
    X.cv('cut', [[0, 1], [6.088, 1], [6.1, 0], [7, 0]]);
    X.cv('revRet', [[0, 1], [6.088, 1], [6.1, 0], [7, 0]]);
    X.clacks(.2, 6, .66, { lv: .2, int: true });
    X.rain('win', [[0, 8], [6, 8]], { lv: .07, pan: .9 });
    /* 心跳加速 */
    for (let t = .1, k = 0; t < 5.95; k++) { const u = clamp(t / 6, 0, 1), iv = lerp(1.0, .4, M.pow(u, 1.2)); X.heart(t, .42 + .3 * u, iv * .3); t += iv; }
    X.type(.5, 9, 14, { kind: 'crt', lv: .22 }); X.type(2.0, 13, 14, { kind: 'crt', lv: .22 });
    /* 摄像头光圈伺服「滋—」，他义眼的叶片以同样的节奏收缩 */
    X.at(2.05, T => servo(T, .3, false, .5), { n: 'cam-iris' }); X.at(2.42, T => servo(T, .24, false, .42), { n: 'eye-iris' });
    X.at(3.5, T => playBuf(T, BUF.tear, .38, 1.1, { bus: 'sfx' }), { n: 'hud-error' }); X.at(4.5, T => playBuf(T, BUF.tear, .5, .9, { bus: 'sfx' }), { n: 'hud-error' });
    /* 司辰三音被急促地反复播放，变成警报 */
    X.at(.9, T => { bell(T, 440, 1.2, .22, { hall: .5 }); bell(T + .4, 659.26, 1.2, .22, { hall: .5 }); bell(T + .8, 523.25, 1.6, .24, { hall: .5 }); }, { n: 'motif-soft' });
    let t = 3.0, gap = .86, c = 0;
    while (t < 5.95) {
      const lv = .085 + c * .02, tr = c >= 5 ? 1.0595 : 1, T1 = t; c++;
      X.at(T1, T => alarmNote(T, 440 * tr, .1, lv), { n: 'alarm-A' }); X.at(T1 + gap * .26, T => alarmNote(T, 659.26 * tr, .1, lv), { n: 'alarm-E' }); X.at(T1 + gap * .52, T => alarmNote(T, 523.25 * tr, .1, lv), { n: 'alarm-C' });
      t += gap; gap = M.max(.3, gap * .84);
    }
    X.cv('musDuck', [[0, 1], [7, 1]]);
    X.at(6.0, T => gun(T), { n: 'GUNSHOT' });
  };

  /* ---------- S10 硅中之城（7s）：电流尖啸 / 失谐低八度和弦 / 撞击 ---------- */
  SC.S10 = X => {
    X.zero(['rainWash', 'rainBody', 'city', 'traffic', 'wind', 'rail', 'neon', 'whine', 'tire', 'crtStatic', 'crtWhine', 'crtHum', 'tinn']);
    X.cv('tvWet', [[0, 0], [7, 0]]); X.cv('tvDry', [[0, 1], [7, 1]]); X.cv('wLP', [[0, 19000], [7, 19000]]); X.cv('wHP', [[0, 10], [7, 10]]); X.cv('wVol', [[0, 1], [7, 1]]);
    X.cv('cut', [[0, 0], [.488, 0], [.5, 1], [7, 1]]); X.cv('revRet', [[0, 0], [2.4, 0], [3.8, 1], [7, 1]]);
    X.cv('musDuck', [[0, 1], [7, 1]]);
    /* 0.5 极高频电流尖啸（带 60Hz 调幅） */
    X.at(.5, T => {
      const v = nv(), o = OSC(v, 'sawtooth', 7400, T, T + 1), o2 = OSC(v, 'square', 9300, T, T + 1), g = G(v, 0), am = G(v, .5), l = OSC(v, 'sine', 60, T, T + 1), lg = G(v, .5), hp = F(v, 'highpass', 4500, .7);
      o.frequency.setValueAtTime(7400, T); o.frequency.exponentialRampToValueAtTime(5200, T + .6); l.connect(lg); lg.connect(am.gain); o.connect(hp); o2.connect(hp); hp.connect(am); am.connect(g);
      g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(.22, T + .01); g.gain.setValueAtTime(.2, T + .4); g.gain.setTargetAtTime(0, T + .42, .1); out(v, g, { bus: 'int', hall: .3 });
    }, { n: 'electric-shriek' });
    /* 0.6–1.2 穿过镜片组：每层一圈彩虹晕 */
    for (let k = 0; k < 6; k++) X.at(.62 + k * .1, T => { glassTing(T, 1900 * M.pow(1.19, k), .09); sweepNoise(T, .16, 900, 5200, .8, .07, { bus: 'int', shape: 'bump' }); }, { n: 'lens-layer' });
    /* 1.0 S02 的同一组和弦降一个八度并失谐 */
    X.pad(1.0, CH.LoDm9, 3.0, { att: 1.8, lv: .2, rel: .8, c0: 260, c1: 1300, c2: 800, det: 30, q: 4, spread: 12, hall: .5, vib: 15 });
    X.pad(3.3, CH.LoBbmaj7, 2.2, { att: 1.3, lv: .22, rel: .08, c0: 260, c1: 1500, c2: 900, det: 32, q: 4, spread: 14, hall: .5, vib: 15 });
    /* 数据脉冲：稀疏高频滴答 */
    for (let t = 1.2; t < 5.4; t += .04 + X.r() * .12) { const f = 2800 + X.r() * 4800, lv = .035 + X.r() * .04, pan = (X.r() * 2 - 1) * .9; X.at(t, T => ping(T, f, lv, .006, { type: 'sine', room: .1, pan }), { lo: true, n: 'data-pulse' }); }
    X.at(4.4, T => { sweepNoise(T, 1.1, 400, 7500, .6, .13, { bus: 'int', shape: 'swell', buf: 'white', type: 'highpass' }); sweepTone(T, 1.1, 180, 1500, 'sawtooth', .035, { bus: 'int', shape: 'swell', lp: 1400 }); }, { n: 'riser' });
    X.at(5.5, T => impact(T), { n: 'IMPACT' });
    X.at(5.8, T => { ping(T, 880, .17, .12, { room: .3 }); ping(T + .17, 659.26, .17, .12); ping(T + .34, 440, .19, .3, { room: .4 }); }, { n: 'hud-disconnect' });
    X.at(6.3, T => playBuf(T, BUF.tear, .3, 1.6, { bus: 'int' }), { n: 'hud-shatter' });
    X.at(5.55, T => { sweepNoise(T, 1.4, 3000, 400, .6, .1, { bus: 'sfx', shape: 'decay', type: 'highpass', buf: 'white' }); }, { n: 'crackle-tail' });
    for (let t = 5.7; t < 6.9; t += .05 + X.r() * .12) X.at(t, T => playBuf(T, pick(BUF.pop), .12 * (7 - t / 1.0) / 7 + .02, 1 + X.r(), { bus: 'sfx', pan: (M.random() - .5) * 1.4 }), { lo: true, n: 'cap-pop' });
  };

  /* ---------- S11 熄灭（7s）：断电下行音 / CRT 关机「啵」/ 雷 / 只剩雨 ---------- */
  SC.S11 = X => {
    X.cv('tvWet', [[0, 0], [7, 0]]); X.cv('tvDry', [[0, 1], [7, 1]]); X.cv('cut', [[0, 1], [7, 1]]); X.cv('revRet', [[0, 1], [7, 1]]);
    X.cv('wLP', [[0, 19000], [7, 19000]]); X.cv('wHP', [[0, 10], [7, 10]]); X.cv('wVol', [[0, 1], [7, 1]]);
    X.cv('rainWash', [[0, .1], [.6, .28], [7, .3]]); X.cv('rainBody', [[0, .06], [.6, .16], [7, .18]]);
    X.cv('city', [[0, .5], [.3, .55], [2.2, 0], [7, 0]]); X.cv('traffic', [[0, .5], [.3, .5], [2.0, 0], [7, 0]]); X.cv('neon', [[0, .05], [.6, .05], [1.0, 0], [7, 0]]);
    X.cv('wind', [[0, 0], [7, .06]]); X.cv('rail', [[0, 0], [4.8, 0], [5.6, .12], [7, .12]]); X.cv('railLP', [[0, 100], [7, 100]]);
    X.cv('tire', [[0, 0], [7, 0]]); X.cv('whine', [[0, 0], [7, 0]]); X.cv('crtStatic', [[0, 0], [7, 0]]); X.cv('crtWhine', [[0, 0], [7, 0]]); X.cv('crtHum', [[0, 0], [7, 0]]); X.cv('tinn', [[0, 0], [7, 0]]);
    X.cv('musDuck', [[0, 1], [7, 1]]);
    /* 城市级断电下行音：120Hz → 20Hz 的巨大正弦 */
    X.at(.05, T => {
      const v = nv(), o = OSC(v, 'sine', 120, T, T + 4.4), g = G(v, 0), o2 = OSC(v, 'sine', 240, T, T + 4.4), g2 = G(v, 0);
      o.frequency.setValueAtTime(120, T); o.frequency.exponentialRampToValueAtTime(20, T + 3.9); o2.frequency.setValueAtTime(240, T); o2.frequency.exponentialRampToValueAtTime(40, T + 3.9);
      g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(.75, T + .25); g.gain.setValueAtTime(.7, T + 2.6); g.gain.linearRampToValueAtTime(0, T + 4.2); o.connect(g);
      g2.gain.setValueAtTime(0, T); g2.gain.linearRampToValueAtTime(.3, T + .25); g2.gain.linearRampToValueAtTime(0, T + 3.4); o2.connect(g2); out(v, g, { bus: 'sfx' }); out(v, g2, { bus: 'sfx' });
      /* 小喇叭听不到 20–60Hz：叠一层带低通同步下扫的锯齿泛音，让「下行」在笔记本上也听得见 */
      const o3 = OSC(v, 'sawtooth', 240, T, T + 4.2), l3 = F(v, 'lowpass', 900, .9), g3 = G(v, 0);
      o3.frequency.setValueAtTime(240, T); o3.frequency.exponentialRampToValueAtTime(40, T + 3.9); l3.frequency.setValueAtTime(1400, T); l3.frequency.exponentialRampToValueAtTime(110, T + 3.8);
      g3.gain.setValueAtTime(0, T); g3.gain.linearRampToValueAtTime(.16, T + .3); g3.gain.linearRampToValueAtTime(0, T + 3.9); o3.connect(l3); l3.connect(g3); out(v, g3, { bus: 'sfx', hall: .3 });
    }, { d: 4.4, n: 'powerdown-glide' });
    X.at(.05, T => sweepNoise(T, 1.6, 4000, 300, .6, .09, { buf: 'white', type: 'highpass', bus: 'sfx', shape: 'decay' }), { n: 'blackout-wave' });
    for (const t of [.3, .55, .62, .9, .97, 1.3, 1.55, 1.9]) X.at(t, T => { arc(T, .09 + M.random() * .08, 'sfx'); }, { n: 'electric-fizz', lo: true });
    X.at(.6, T => { sweepNoise(T, .08, 3800, 1800, 1.4, .1, { buf: 'white', bus: 'sfx' }); }, { n: 'neon-flick' }); X.at(.85, T => { sweepNoise(T, .08, 3800, 1800, 1.4, .1, { buf: 'white', bus: 'sfx' }); }, { n: 'neon-flick' });
    X.at(3.65, T => crtOff(T, .5), { n: 'eye-crt-off' });
    X.at(4.0, T => ping(T, 5200, .015, .01, { type: 'sine', room: 0, lp: 8000 }), { n: 'flash-tick' });
    X.thunder(4.32, { dur: 6.2, lv: .75, dist: .3, crack: 1, pan: -.1 });
    X.thunder(6.1, { dur: 4.5, lv: .22, dist: .98, crack: 0, pan: .3 });
    X.rain('pud', [[.4, 8], [7, 12]], { lv: .07 }); X.rain('conc', [[.4, 6], [7, 8]], { lv: .06 });
    X.clacks(5.0, 7, 1.7, { lv: .12, int: true, rate: [[0, .85], [7, .8]] });
  };

  /* ---------- S12 旧港（10s）：铁皮雨棚 / 海浪 / 大调主旋律 / 上电嗡鸣 / 冷钟 ---------- */
  SC.S12 = X => {
    X.cv('tvWet', [[0, 0], [10, 0]]); X.cv('tvDry', [[0, 1], [10, 1]]); X.cv('cut', [[0, 1], [10, 1]]); X.cv('revRet', [[0, 1], [10, 1]]);
    X.cv('wLP', [[0, 19000], [10, 19000]]); X.cv('wHP', [[0, 10], [10, 10]]); X.cv('wVol', [[0, 1], [10, 1]]);
    X.cv('rainWash', [[0, .1], [10, .1]]); X.cv('rainBody', [[0, .06], [10, .06]]); X.cv('rainTin', [[0, .3], [10, .3]]);
    X.cv('sea', [[0, .22], [10, .24]]); X.cv('wind', [[0, .05], [10, .08]]);
    X.cv('city', [[0, 0], [6, 0], [9.4, .15], [10, .15]]); X.cv('powerHum', [[0, 0], [6.2, 0], [9.4, .42], [10, .45]]); X.cv('traffic', [[0, 0], [8.2, 0], [9.3, .2], [10, .22]]);
    X.cv('neon', [[0, 0], [10, 0]]); X.cv('rail', [[0, 0], [10, 0]]); X.cv('tire', [[0, 0], [10, 0]]); X.cv('whine', [[0, 0], [10, 0]]);
    X.cv('crtStatic', [[0, 0], [10, 0]]); X.cv('crtWhine', [[0, 0], [10, 0]]); X.cv('crtHum', [[0, 0], [10, 0]]); X.cv('tinn', [[0, 0], [10, 0]]);
    X.cv('musDuck', [[0, 1], [1.45, 1], [1.6, .66], [3.0, .66], [3.15, 1], [3.7, 1], [3.9, .66], [6.2, .66], [6.4, 1], [10, 1]]);
    X.rain('tin', [[0, 34], [10, 38]], { lv: .09 }); X.rain('pud', [[0, 8], [10, 8]], { lv: .06 });
    X.rain('hat', [[1.5, 0], [1.9, 7], [4, 7], [10, 5]], { lv: .09, pan: .25 }); X.rain('head', [[1.6, 0], [2.0, 7], [10, 6]], { lv: .09, pan: .2 });
    X.at(.2, T => hiss(T, 1.6, .09), { n: 'door-hiss' }); X.at(.12, T => click(T, .25, 600, { bus: 'sfx' }), { n: 'door-clunk' });
    X.at(1.5, T => { sweepNoise(T, .35, 1300, 500, .8, .13, { bus: 'sfx', shape: 'bump', type: 'lowpass', room: .2 }); drop('hat', T + .3, .3, 0); }, { n: 'hat-off' });
    X.at(4.0, T => servo(T, .15, false, .55), { n: 'eye-off' });
    X.at(4.65, T => { bell(T, 880, 2.0, .035, { ratio: 2, idx: .6, tau: .7, hall: .8 }); bell(T + .02, 1318.5, 1.6, .02, { ratio: 2, idx: .5, tau: .55, hall: .8 }); }, { n: 'right-eye-open' });
    /* 暖色大调：Dmaj9 → Gmaj9 → Bm9 → Aadd9，下垫铜管 pad */
    X.pad(0, CH.Dmaj9, 6.2, { att: 2.4, lv: .12, rel: 1.2, c0: 380, c1: 2000, c2: 1200, q: 1.3, hall: .6, vib: 8 });
    X.pad(5.9, CH.Gmaj9, 2.6, { att: 1.6, lv: .12, rel: 1, c0: 380, c1: 2000, c2: 1200, q: 1.3, hall: .6 });
    X.pad(8.2, CH.Bm9, 1.3, { att: 1.0, lv: .11, rel: .6, c0: 380, c1: 1900, c2: 1100, q: 1.3, hall: .6 });
    X.pad(9.35, CH.Aadd9, .65, { att: .5, lv: .12, rel: .13, c0: 420, c1: 2300, c2: 1400, q: 1.3, hall: .5 });
    X.sax(2.2, 69, 1.0, .2); X.sax(3.2, 76, .85, .21); X.sax(4.05, 73, 1.95, .23);          // A4 → E5 → C♯5
    X.sax(6.15, 71, .9, .17); X.sax(7.05, 69, .8, .16); X.sax(7.85, 66, .95, .15); X.sax(8.75, 64, .5, .12);
    /* 9.4 最后一扇红窗亮起：冷 FM 钟 A4 刺进暖和弦，并延续到下一镜 */
    X.bell(9.4, 440, 6.5, .46, { hall: .85, tau: 1.9, idx: 3.8 });
    X.cv('musLevel', [[0, 1], [10, 1]]);
  };

  /* ---------- S13 第八只（8s）：钟声 L-cut / CRT 上电 / 打字 / 片名 sus4 / A4→E5 ---------- */
  SC.S13 = X => {
    X.cv('tvWet', [[0, 0], [8, 0]]); X.cv('tvDry', [[0, 1], [8, 1]]); X.cv('cut', [[0, 1], [8, 1]]); X.cv('revRet', [[0, 1], [8, 1]]);
    X.cv('wLP', [[0, 19000], [8, 19000]]); X.cv('wHP', [[0, 10], [8, 10]]); X.cv('wVol', [[0, 1], [8, 1]]);
    X.cv('rainWash', [[0, .12], [5.9, .12], [6.7, 0], [8, 0]]); X.cv('rainBody', [[0, .06], [5.9, .06], [6.7, 0], [8, 0]]); X.cv('rainTin', [[0, 0], [8, 0]]); X.cv('sea', [[0, 0], [.05, 0], [8, 0]]);
    X.cv('city', [[0, .03], [5.9, .03], [6.5, 0], [8, 0]]); X.cv('powerHum', [[0, .3], [.3, 0], [8, 0]]); X.cv('traffic', [[0, .12], [.5, 0], [8, 0]]); X.cv('wind', [[0, .04], [5.9, .04], [6.5, 0], [8, 0]]);
    X.cv('neon', [[0, 0], [8, 0]]); X.cv('rail', [[0, 0], [8, 0]]); X.cv('tire', [[0, 0], [8, 0]]); X.cv('whine', [[0, 0], [8, 0]]); X.cv('tinn', [[0, 0], [8, 0]]);
    X.cv('crtHum', [[0, 0], [1.49, 0], [1.5, .1], [5.99, .1], [6.0, 0], [8, 0]]); X.cv('crtWhine', [[0, 0], [1.5, 0], [1.75, .28], [5.99, .28], [6.0, 0], [8, 0]]); X.cv('crtStatic', [[0, 0], [1.5, 0], [1.6, .03], [5.99, .03], [6, 0], [8, 0]]);
    X.cv('musDuck', [[0, 1], [8, 1]]);
    X.rain('win', [[0, 12], [5.95, 14], [6.0, 0]], { lv: .07, pan: .9 });
    X.thunder(.9, { dur: 4, lv: .3, dist: .8, crack: .0, pan: -.3 }); X.thunder(4.7, { dur: 3.6, lv: .22, dist: .85, crack: 0, pan: .3 });
    X.at(1.5, T => crtOn(T, .6), { n: 'crt-on' });
    X.type(1.6, 20, 18, { kind: 'crt', lv: .26 }); X.type(2.6, 16, 18, { kind: 'crt', lv: .26 }); X.type(3.6, 22, 18, { kind: 'crt', lv: .26 }); X.type(4.4, 47, 30, { kind: 'crt', lv: .26 });
    /* 6.0 黑场片名：铜管 sus4 长和弦，悬而不决；蓝色横向光晕 */
    X.pad(6.0, CH.Asus4, 1.9, { att: .35, lv: .36, rel: 1.1, c0: 420, c1: 3000, c2: 1500, q: 1.8, hall: .75, vib: 9 });
    X.at(6.0, T => { sweepNoise(T, .9, 9000, 3000, .6, .08, { buf: 'white', type: 'highpass', bus: 'sfx', hall: .5, shape: 'decay' }); sweepTone(T, 1.2, 110, 55, 'sine', .3, { bus: 'int', shape: 'decay' }); }, { n: 'title-flare' });
    /* 最后 0.5s：A4 → E5，第三个音没有来 */
    X.bell(7.3, 440, 3.2, .36, { hall: .9, tau: 1.3 }); X.bell(7.64, 659.26, 3.4, .36, { hall: .9, tau: 1.5 });
  };

  /* ====================================================================
     布局：把镜头组内时间换算成全片绝对时间，生成事件表与曲线关键帧
     ==================================================================== */
  function shotsSig() {
    if (typeof SHOTS === 'undefined' || !SHOTS.length) return 'nominal';
    return SHOTS.map(s => s.id + ':' + s.dur + ':' + (isFinite(s.t0) ? s.t0 : '?')).join('|');
  }
  function layout(force) {
    const sig = shotsSig(); if (!force && sig === layoutSig && EV.length) return; layoutSig = sig;
    GS = {}; GD = {};
    if (typeof SHOTS !== 'undefined' && SHOTS.length) {
      let acc = 0;
      for (const s of SHOTS) { const g = String(s.id).slice(0, 3), t0 = isFinite(s.t0) ? s.t0 : acc; acc = t0 + s.dur; if (GS[g] == null) { GS[g] = t0; GD[g] = 0; } GD[g] += s.dur; }
    } else { let acc = 0; for (const g of ORDER) { GS[g] = acc; GD[g] = NOMINAL[g]; acc += NOMINAL[g]; } }
    const groups = ORDER.filter(g => GS[g] != null).sort((a, b) => GS[a] - GS[b]);
    TOTALD = 0; groups.forEach(g => { TOTALD = M.max(TOTALD, GS[g] + GD[g]); });
    const ev = [], ck = {};
    const AMBLV = { S02: .8, S03: .8, S04: .85, S12: .9 };   // 持续床的分镜电平修整（默认 1）
    for (const g of groups) { if (SC[g]) { const X = mkX(g, GS[g], GD[g], ev, ck); X.cv('ambLevel', [[0, AMBLV[g] || 1], [GD[g], AMBLV[g] || 1]]); SC[g](X); } }
    ev.sort((a, b) => a.t - b.t); EV = ev;
    /* 曲线：补全每个镜头组的首尾关键帧，没有定义的组保持上一个值 */
    for (const name in CP) {
      const c = CP[name]; const by = {}; (ck[name] || []).forEach(([g, keys]) => { by[g] = keys; });
      const out_ = []; let last = c.def;
      for (const g of groups) {
        const t0 = GS[g], d = GD[g]; let keys = by[g];
        if (!keys || !keys.length) keys = [[0, last], [d, last]];
        else { keys = keys.slice(); if (keys[0][0] > 0) keys.unshift([0, keys[0][1]]); if (keys[keys.length - 1][0] < d) keys.push([d, keys[keys.length - 1][1]]); }
        for (const [t, v] of keys) out_.push([t0 + t, c.exp ? M.max(v, 1e-3) : v]);
        last = keys[keys.length - 1][1];
      }
      c.k = out_;
    }
    for (const n in ck) if (!CP[n] && typeof console !== 'undefined') console.warn('[AUDIO] 未知曲线', n);
  }
  function curveVal(c, gt) {
    const k = c.k; if (!k.length) return c.def; if (gt < k[0][0]) return k[0][1];
    for (let i = 0; i < k.length - 1; i++) {
      const a = k[i], b = k[i + 1];
      if (gt < b[0]) { if (b[0] === a[0]) continue; const u = (gt - a[0]) / (b[0] - a[0]); return c.exp ? a[1] * M.pow(b[1] / a[1], u) : lerp(a[1], b[1], u); }
    }
    return k[k.length - 1][1];
  }

  /* ====================================================================
     调度
     ==================================================================== */
  const T_of = gt => ct0 + (gt - gt0);
  function fire(e, late) {
    try {
      if (TEST.evFilter && !TEST.evFilter(e)) return;
      const now = ctx.currentTime; let T = T_of(e.t), off = 0;
      if (T < now + .003) { off = now + .003 - T; T = now + .003; if (!e.s && off > .25) return; if (e.s && off > e.d) return; }
      curTrim = M.pow(10, (MIX[e.n] || 0) / 20);
      try { e.fn(T, e.s ? off : 0); } finally { curTrim = 1; }
      stats.fired++;
      if (debug) trace.push({ gt: e.t, g: e.g, lt: e.t - GS[e.g], n: e.n });
    } catch (err) { stats.errors++; if (typeof console !== 'undefined' && stats.errors < 6) console.warn('[AUDIO] 事件出错', e.n, err); }
  }
  function advance(upto) {
    while (ei < EV.length && EV[ei].t < upto) fire(EV[ei++]);
    for (const name in CP) {
      const c = CP[name], k = c.k;
      if (TEST.skipCurves && TEST.skipCurves(name)) { c.i = k.length; continue; }
      while (c.i < k.length && c.pt < upto) {
        const key = k[c.i], T = T_of(key[0]), v = fin(key[1], c.def), p = c.p;
        if (key[0] - c.pt < 1e-6) p.setValueAtTime(v, T);
        else if (c.exp) p.exponentialRampToValueAtTime(M.max(v, 1e-3), T); else p.linearRampToValueAtTime(v, T);
        c.pt = key[0]; c.i++;
      }
    }
  }
  function doSeek(gt) {
    layout(); const now = ctx.currentTime;
    /* 先快速压低，杀掉所有声部，再在新时间点复位曲线 */
    dip.gain.cancelScheduledValues(now); dip.gain.setTargetAtTime(0, now, .006);
    const snap = [...live]; for (const v of snap) for (const s of v.s.slice()) { try { s.stop(now + .03); } catch (e) { } }
    if (!offline) setTimeout(() => snap.forEach(free), 160); else snap.forEach(v => { v.s = []; });
    gt0 = gt; ct0 = now + .07; lastGt = gt; haveAnchor = true; needSeek = false;
    flushRev();
    for (const name in CP) {
      const c = CP[name], k = c.k; c.p.cancelScheduledValues(ct0); c.p.setValueAtTime(fin(TEST.skipCurves && TEST.skipCurves(name) ? c.def : curveVal(c, gt), c.def), ct0);
      let i = 0; while (i < k.length && k[i][0] <= gt) i++; c.i = i; c.pt = gt;
    }
    dip.gain.setTargetAtTime(1, ct0 - .004, .012);
    ei = 0; while (ei < EV.length && EV[ei].t < gt) ei++;
    /* 恢复正在发声的长音（pad / 钟 / 单音） */
    for (let j = 0; j < ei; j++) { const e = EV[j]; if (e.s && e.t + e.d > gt + .08) fire(e); }
    advance(gt + LOOK);
  }

  /* ====================================================================
     对外接口
     ==================================================================== */
  const api = {
    init(opts) {
      if (ready) return;
      opts = opts || {};
      try {
        if (opts.ctx) { ctx = opts.ctx; offline = !!opts.offline; }
        else { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC({ latencyHint: 'interactive' }); }
      } catch (e) { console.warn('[AUDIO] 无法创建 AudioContext', e); return; }
      sr = ctx.sampleRate; genBuffers(); build(); buildBeds(); layout(true); ready = true;
    },
    setOn(on) {
      wantOn = !!on; if (!ready) return; const now = ctx.currentTime; clearTimeout(suspendTimer);
      if (on) {
        ending = false; if (!offline && ctx.state !== 'running') ctx.resume().catch(() => { });
        master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(MASTER, now, .06);
      } else {
        const fin_ = ending || (TOTALD > 0 && lastGt >= TOTALD - .35);
        master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(0, now, fin_ ? .75 : .03);
        if (!offline) suspendTimer = setTimeout(() => { if (!wantOn && ctx.state === 'running') ctx.suspend().catch(() => { }); }, fin_ ? 4300 : 240);
      }
    },
    seek(gt) { if (!ready) return; doSeek(fin(gt, 0)); },
    update(gt, playing, shot, lt) {
      if (!ready) return; gt = fin(gt, 0);
      if (!playing || !wantOn) { if (!playing) lastGt = gt; return; }
      if (!offline && ctx.state !== 'running') { ctx.resume().catch(() => { }); needSeek = true; return; }
      if (needSeek || !haveAnchor || gt < lastGt - .02 || gt > lastGt + .7) { doSeek(gt); return; }
      lastGt = gt;
      const lead = T_of(gt) - ctx.currentTime;
      if (lead < .004 || lead > .3) ct0 += PRE - lead;       // 帧时钟 / 音频时钟漂移校正
      advance(gt + LOOK);
    },
    /* 调试 / 测试辅助 */
    get stats() { return Object.assign({ live: live.size }, stats); },
    get trace() { return trace; },
    set debug(b) { debug = !!b; },
    get layoutInfo() { return { GS, GD, total: TOTALD, events: EV.length }; },
    relayout() { layout(true); },
    _reset() {   // 仅供测试：丢弃当前上下文，允许重新 init
      ready = false; wantOn = false; ending = false; live.clear(); clearTimeout(suspendTimer);
      for (const k in CP) delete CP[k]; for (const k in BUS) delete BUS[k]; for (const k in R) delete R[k]; for (const k in BUF) delete BUF[k]; BUF.drops = {};
      haveAnchor = false; needSeek = true; EV = []; layoutSig = ''; ei = 0; trace.length = 0; stats.created = stats.freed = stats.peakLive = stats.fired = stats.errors = 0;
    },
    PRE, _test: TEST, _cp: CP, _mix: MIX, _bedk: BEDK, _events() { return EV; },
  };
  return api;
})();
window.AUDIO = AUDIO;
