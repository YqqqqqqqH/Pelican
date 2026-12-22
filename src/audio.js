// 全合成声音与配乐（WebAudio，无外部素材）。createAudio({ctx, music=true, sfx=true, out}?)
// start() 之前的一切调用都安全无副作用。ctx 可传 OfflineAudioContext 做离线自检。
// 事件：bell squawk gulp scoop splash land hop takeoff surface feather
import { clamp, lerp, smooth, rng } from './common.js';

const TAU = Math.PI * 2, m2f = m => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio(opts = {}) {
  let ctx = opts.ctx || null, live = false, muted = false, B = null, N = null, SR = 44100, T0 = 0;
  const R = rng(4021), rnd = (a, b) => a + (b - a) * R();
  const S = { speed: 0, cadence: 0, pedalling: 0, airborne: 0, wing: 0, flap: 0, altitude: 10, seaDist: 60, brake: 0, lean: 0, night: 0, liftRatio: 0 };

  // ───────── 缓冲合成 ─────────
  const buf = (sec, f, ch = 1) => { const n = Math.max(1, Math.floor(sec * SR)), b = ctx.createBuffer(ch, n, SR); for (let c = 0; c < ch; c++) f(b.getChannelData(c), n, c); return b; };
  // 双二阶带通（离线滤 JS 数组用）
  function bp(d, f, q, g = 1, add = null) { const w = TAU * f / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = add || new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] += y * g; } return o; }
  const norm = (d, p = .9) => { let m = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } if (m > 0) { const k = p / m; for (let i = 0; i < d.length; i++) d[i] *= k; } return d; };
  // 首尾交叉淡化的循环噪声
  function noiseLoop(sec, kind) { return buf(sec, (d, n) => { const x = Math.floor(SR * .25), t = new Float32Array(n + x); let b0 = 0, b1 = 0, b2 = 0, br = 0;
    for (let i = 0; i < n + x; i++) { const w = R() * 2 - 1; if (kind === 'white') t[i] = w * .5; else if (kind === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; t[i] = (b0 + b1 + b2 + w * .1848) * .16; } else { br = br * .996 + w * .06; t[i] = br * 1.4; } }
    for (let i = 0; i < n; i++) d[i] = t[i]; for (let i = 0; i < x; i++) { const k = i / x; d[i] = t[i] * Math.sqrt(k) + t[n + i] * Math.sqrt(1 - k); } }); }
  // 离散"咔嗒"按固定速率铺成循环；不同速率各做一份，播放时在相邻两份间交叉淡化，音色不随速度跑调
  function clickLoop(rate, per, voice) { const sec = per / rate; return buf(sec, (d, n) => { for (let k = 0; k < per; k++) voice(d, n, Math.floor(k / per * n + rnd(-.02, .02) * n / per), k); norm(d, .8); }); }
  // 阻尼正弦（二阶递推，省掉逐样本 sin/exp）
  function ringy(d, o, f, dec, a, ph = 0) { const w = TAU * f / SR, k = Math.exp(-1 / (dec * SR)), c = 2 * k * Math.cos(w), k2 = k * k, e = Math.min(d.length, o + Math.floor(dec * 9 * SR)); let y1 = a * Math.sin(ph), y2 = a / k * Math.sin(ph - w); for (let i = o; i < e; i++) { d[i] += y1; const y = c * y1 - k2 * y2; y2 = y1; y1 = y; } }
  const addHit = (d, n, at, len, f) => { for (let i = 0; i < len; i++) { const j = (at + i + n) % n; d[j] += f(i / SR, i); } };

  function* buildBuffers() {
    yield; B.white = noiseLoop(3.1, 'white'); yield; B.pinkA = noiseLoop(5.3, 'pink'); yield; B.pinkB = noiseLoop(4.7, 'pink'); yield; B.brown = noiseLoop(6.1, 'brown');
    const click = (f1, f2, dec, g2, nz) => { const p = rnd(0, 6), a = rnd(.65, 1), df = rnd(.97, 1.03); return (t) => a * Math.exp(-t / dec) * (Math.sin(TAU * f1 * df * t + p) + g2 * Math.sin(TAU * f2 * df * t) + nz * (R() * 2 - 1)); };
    // 棘轮：两组棘爪先后落齿 → 每齿一重一轻
    yield; B.ratchet = []; for (const r of [18, 40, 85, 180]) { yield; B.ratchet.push({ r, b: clickLoop(r, 48, (d, n, at, k) => { const L = Math.floor(SR * .012); addHit(d, n, at, L, click(3150, 5480, .0011, .7, .5)); addHit(d, n, at + Math.floor(SR * .0021), L, (t => { const c = click(1980, 4210, .0016, .5, .25); return x => .45 * c(x); })()); }) }); }
    // 链条过齿：柔和密集的金属细响，每圈略有起伏
    yield; B.chain = []; for (const r of [14, 30, 60, 120]) { yield; B.chain.push({ r, b: clickLoop(r, 68, (d, n, at, k) => { const c = click(rnd(2300, 3300), rnd(5200, 6800), .0022, .4, .9), a = .7 + .3 * Math.sin(k / 34 * TAU * 2); addHit(d, n, at, Math.floor(SR * .014), t => a * c(t)); }) }); }
    // 木板：每块板音高、松紧各不同
    yield; B.plank = []; for (const r of [12, 28, 62, 130]) { yield; B.plank.push({ r, b: clickLoop(r, 24, (d, n, at) => { const f = rnd(105, 190), g = rnd(320, 560), a = rnd(.6, 1), dc = rnd(.014, .030), sq = R() < .2 ? .25 : 0; addHit(d, n, at, Math.floor(SR * .075), t => a * (Math.exp(-t / dc) * Math.sin(TAU * f * t) + .5 * Math.exp(-t / .008) * Math.sin(TAU * g * t) + .35 * Math.exp(-t / .002) * (R() * 2 - 1) + sq * Math.exp(-t / .02) * Math.sin(TAU * 910 * t))); }) }); }

    // 铜铃：敲两下（拇指拨片来回）。真实小钟的非谐泛音，每个分音带拍频
    yield; B.bell = buf(3.2, (d, n, c) => { const part = [[1, 1, 1.5], [2.02, .62, 1.05], [2.74, .5, .8], [3.76, .30, .55], [5.13, .26, .34], [6.9, .15, .2], [8.4, .09, .12]]; for (const [t0, g, k] of [[0, .75, 1], [.128, 1, 1.003]]) { const o = Math.floor(t0 * SR); for (const [r, a, q] of part) { const f = 1975 * r * k, bt = 1.2 + r * .8, ph = c * .7 + r; ringy(d, o, f, q * .62, g * a, ph); ringy(d, o, f + bt, q * .62, g * a * .15, ph + c * 1.6); ringy(d, o, f - bt, q * .62, g * a * .15, ph - c * 1.6); }
        for (let i = 0; i < SR * .006; i++) d[o + i] += g * .9 * (R() * 2 - 1) * Math.exp(-i / SR / .0012); } for (let i = 0; i < 40; i++) d[i] *= i / 40; const f0 = Math.floor(n * .8); for (let i = f0; i < n; i++) d[i] *= 1 - (i - f0) / (n - f0); norm(d, .8); }, 2);

    // 水：大量随机起始、音高上滑的气泡 + 分频噪声包络
    const bubbles = (d, n, cnt, t0, t1, fa, fb, g) => { for (let k = 0; k < cnt; k++) { const u = R(), at = Math.floor((t0 + (t1 - t0) * u * u) * SR), f = fa * Math.pow(fb / fa, R()), dc = 12 / f + .004, a = g * rnd(.3, 1) * Math.pow(fa / f, .35) * (1 - .6 * u), up = rnd(.5, 3); let ph = 0; for (let i = 0, L = Math.min(n - at, Math.floor(dc * 7 * SR)); i < L; i++) { const t = i / SR; ph += TAU * f * (1 + up * t) / SR; d[at + i] += a * Math.min(i / 30, 1) * Math.exp(-t / dc) * Math.sin(ph); } } };
    yield; B.splash = buf(1.9, (d, n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * (Math.min(t / .008, 1) * Math.exp(-t / .13) + .45 * smooth(.04, .16, t) * Math.exp(-(t - .04) / .42)); } bp(w, 420, .5, 1.6, d); bp(w, 1500, .5, 1.0, d); bp(w, 5200, .5, .7, d); for (let i = 0; i < n; i++) { const t = i / SR; d[i] += .8 * Math.sin(TAU * (95 - 60 * Math.min(t, .3)) * t) * Math.exp(-t / .07); } bubbles(d, n, 90, .03, 1.3, 320, 2600, .16); norm(d); fadeEnd(d, .2); }, 2);
    // 喙入水：先是一声"嗤"的切入，随后撕绸缎般的水声，尾音是滴落
    yield; B.scoop = buf(2.1, (d, n) => { const w = new Float32Array(n); let am = 1; for (let i = 0; i < n; i++) { const t = i / SR; if (i % 180 === 0) am = .45 + .75 * R(); w[i] = (R() * 2 - 1) * am * (.9 * Math.exp(-t / .03) + smooth(0, .09, t) * (1 - smooth(.95, 1.45, t)) * (.75 + .25 * Math.sin(t * 31 + Math.sin(t * 13) * 2))); }
      const lo = new Float32Array(n), hi = new Float32Array(n); bp(w, 750, .7, 1.2, lo); bp(w, 2700, .8, 1.0, hi); bp(w, 6800, .7, .75, hi); for (let i = 0; i < n; i++) { const t = i / SR; d[i] = lo[i] * (1 - .4 * t) + hi[i] * (.6 + .5 * smooth(0, .8, t)); } bubbles(d, n, 60, .05, 1.9, 260, 1900, .15); norm(d, .85); fadeEnd(d, .15); }, 2);
    yield; B.land = buf(1.3, (d, n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * Math.exp(-t / .035); } bp(w, 260, .7, 1.3, d); bp(w, 900, .7, .5, d);
      for (const [t0, g] of [[0, 1], [.062, .7]]) { const o = Math.floor(t0 * SR); let ph = 0; for (let i = o; i < n; i++) { const t = (i - o) / SR; ph += TAU * (52 + 62 * Math.exp(-t / .03)) / SR; d[i] += g * 1.5 * Math.sin(ph) * Math.exp(-t / .085) * Math.min(t / .002, 1); } } // 两轮先后着地
      const rat = [[.03, 1], [.075, .8], [.118, .62], [.17, .5], [.215, .3], [.28, .22], [.36, .12]]; for (const [t0, g] of rat) { const o = Math.floor((t0 + rnd(-.008, .008)) * SR); for (const [f, a, q] of [[612, .5, .022], [1340, .42, .03], [2210, .32, .022], [3480, .25, .014], [4890, .2, .009]]) { const ff = f * rnd(.94, 1.06), p = rnd(0, 6); for (let i = o, e = Math.min(n, o + SR * .16); i < e; i++) { const t = (i - o) / SR; d[i] += .42 * g * a * Math.exp(-t / q) * Math.sin(TAU * ff * t + p); } } for (let i = o, e = o + SR * .004; i < e; i++) d[i] += .25 * g * (R() * 2 - 1); }
      norm(d, .95); fadeEnd(d, .2); });
    yield; B.hop = buf(.5, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (70 + 50 * Math.exp(-t / .02)) / SR; d[i] = Math.sin(ph) * Math.exp(-t / .05) * Math.min(t / .002, 1); } for (const [t0, g] of [[.012, .5], [.05, .4], [.1, .22]]) { const o = Math.floor(t0 * SR); for (const f of [1420, 2380, 3900]) for (let i = o; i < Math.min(n, o + SR * .08); i++) { const t = (i - o) / SR; d[i] += g * .3 * Math.exp(-t / .012) * Math.sin(TAU * f * t * (1 + g * .03)); } } norm(d, .8); fadeEnd(d, .1); });
    // 起飞：车轮离地后一口向上卷起的气
    yield; B.lift = buf(2.4, (d, n, c) => { const w = new Float32Array(n); let y1 = 0, y2 = 0, x1 = 0, x2 = 0; for (let i = 0; i < n; i++) { const t = i / SR, e = Math.pow(smooth(0, .75, t), 1.6) * (1 - smooth(.8, 2.35, t)), f = 170 + 620 * smooth(0, 1.1, t) - 330 * smooth(1.1, 2.4, t), om = TAU * f / SR, al = Math.sin(om) / 1.7, a0 = 1 + al, x = R() * 2 - 1, y = (al * (x - x2) + 2 * Math.cos(om) * y1 - (1 - al) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y * e; } norm(d, .8); }, 2);

    // 源-滤波发声：带抖动的声门脉冲 → 共振峰
    const voice = (sec, f0, env, forms, { breath = .1, jit = .01, rough = 0, drive = 1.5, open = .4 } = {}) => buf(sec, (d, n) => { const src = new Float32Array(n); let ph = 0, j = 0, sub = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = t / sec; j = j * .995 + (R() * 2 - 1) * .1; const f = f0(u, t) * (1 + jit * j); ph += f / SR; if (ph >= 1) { ph -= 1; sub ^= 1; } const g = ph < open ? .5 - .5 * Math.cos(TAU * ph / open) : 0; src[i] = (g - open * .5) * (1 - rough * sub) * env(u, t) + (R() * 2 - 1) * breath * env(u, t) * (.4 + g); }
      for (const [f, q, a] of forms) bp(src, f, q, a, d); for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * drive); norm(d, .8); fadeEnd(d, .02); });
    // 海鸥：急起高扬、末段下滑的"kyow"，长鸣由一串组成，先拖长后转急
    const KY = new Float32Array(2049); for (let i = 0; i < 2049; i++) for (let h = 1; h < 11; h++) KY[i] += Math.sin(TAU * i / 2048 * h + h * h * .4) * Math.pow(h, -.55);
    const kyow = (d, n, at, len, f, a) => { const m = Math.floor(len * SR); let ph = 0, j = 0; const s = new Float32Array(m); for (let i = 0; i < m; i++) { const u = i / m; j = j * .99 + (R() * 2 - 1) * .1; const k = f * (.66 + .46 * smooth(0, .16, u) - .10 * smooth(.2, .6, u) - .34 * smooth(.55, 1, u)) * (1 + .004 * j + .006 * Math.sin(u * len * TAU * 24)); ph += k / SR; const e = smooth(0, .07, u) * Math.pow(1 - smooth(.55, 1, u), 1.2); s[i] = KY[Math.floor((ph % 1) * 2048)] * e * (.88 + .12 * (R() * 2 - 1)); }
      const o = new Float32Array(m); bp(s, 1450, 1.6, .9, o); bp(s, 2750, 3, .9, o); bp(s, 4300, 3, .35, o); for (let i = 0; i < m && at + i < n; i++) d[at + i] += o[i] * a; };
    yield; B.gull = [];
      yield; B.gull.push(buf(1.5, (d, n) => { kyow(d, n, 0, .42, 860, 1); kyow(d, n, Math.floor(.62 * SR), .36, 820, .8); norm(d, .8); }));
      yield; B.gull.push(buf(3.4, (d, n) => { let t = 0; for (let i = 0; i < 9; i++) { const L = i < 2 ? .5 - i * .08 : .21 + .012 * i; kyow(d, n, Math.floor(t * SR), L, 780 + (i < 5 ? i * 34 : 170 - (i - 5) * 42), i < 2 ? .8 : 1 - i * .06); t += L + (i < 2 ? .13 : .07 + .008 * i); } norm(d, .8); }));
      yield; B.gull.push(buf(1.1, (d, n) => { kyow(d, n, 0, .75, 940, 1); norm(d, .8); })); yield; B.gull.push(buf(1.3, (d, n) => { for (let i = 0; i < 3; i++) kyow(d, n, Math.floor(i * .24 * SR), .14, 560 - i * 12, 1 - i * .2); norm(d, .7); }));
    // 鹈鹕：低沉、粗砺的喉音咕噜，周期减半的颤裂
    yield; B.squawk = [voice(.85, (u, t) => 92 + 34 * Math.sin(Math.min(u * 1.5, 1) * 3.14) - 22 * u, (u, t) => smooth(0, .06, u) * (1 - smooth(.7, 1, u)) * (.62 + .38 * Math.sin(TAU * 21 * t)), [[330, 3, 1.2], [720, 4, .9], [1350, 5, .45], [2500, 4, .18]], { rough: .5, jit: .05, breath: .16, drive: 2.4 }),
      voice(.55, (u, t) => 118 - 40 * u, (u, t) => smooth(0, .08, u) * (1 - smooth(.6, 1, u)) * (.6 + .4 * Math.sin(TAU * 26 * t)), [[380, 3, 1.2], [860, 4, .8], [1500, 5, .4]], { rough: .6, jit: .06, breath: .2, drive: 2.6 })];
    yield; B.gulp = buf(.9, (d, n) => { for (const [t0, fa, fb, g, L] of [[.02, 250, 105, 1, .16], [.27, 150, 330, .8, .10], [.40, 118, 72, .75, .22]]) { const o = Math.floor(t0 * SR), m = Math.floor(L * SR); let ph = 0; for (let i = 0; i < m; i++) { const u = i / m; ph += TAU * fa * Math.pow(fb / fa, u) / SR; d[o + i] += g * Math.sin(Math.PI * Math.pow(u, .6)) * (Math.sin(ph) + .35 * Math.sin(ph * 2 + .4) + .12 * Math.sin(ph * 3)); } } const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * (Math.exp(-Math.pow((t - .05) / .04, 2)) + .7 * Math.exp(-Math.pow((t - .3) / .03, 2))); } bp(w, 900, 2, .7, d); bubbles(d, n, 9, .05, .6, 240, 700, .25); norm(d, .8); fadeEnd(d, .1); });
    // 夜虫：油葫芦式三连颤 + 另一只较高的持续细颤
    yield; B.cricket = buf(4, (d, n, c) => { const rate = c ? .92 : 1, f0 = c ? 4650 : 4180; for (let i = 0; i < n; i++) { const t = i / SR, p = (t * rate * 1.75) % 1, tri = p < .42 ? Math.pow(Math.max(0, Math.sin(p / .42 * Math.PI * 3)), 2) * (1 - p) : 0, trill = Math.pow(.5 + .5 * Math.sin(TAU * 38 * t + c), 3) * (.5 + .5 * Math.sin(TAU * .25 * t + c * 2)); d[i] = .7 * tri * Math.sin(TAU * f0 * t) + .16 * trill * Math.sin(TAU * (5600 + c * 250) * t); } const x = Math.floor(.05 * SR); for (let i = 0; i < x; i++) { d[i] *= i / x; d[n - 1 - i] *= i / x; } norm(d, .5); }, 2);

    // 打击：沙锤、刷子、软底鼓、木箱、落地镲
    yield; B.shaker = buf(.16, (d, n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * (smooth(0, .018, t) * Math.exp(-t / .032)); } bp(w, 7200, .8, 1, d); norm(d, .6); fadeEnd(d, .02); });
    yield; B.brush = buf(.34, (d, n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * (Math.exp(-t / .012) + .35 * Math.exp(-t / .09)); d[i] = .5 * Math.sin(TAU * 196 * t) * Math.exp(-t / .035); } bp(w, 2100, .5, 1, d); bp(w, 5200, .6, .6, d); norm(d, .7); fadeEnd(d, .05); });
    yield; B.kick = buf(.42, (d, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (47 + 70 * Math.exp(-t / .022)) / SR; d[i] = Math.sin(ph) * Math.exp(-t / .11) * Math.min(t / .0015, 1) + .05 * (R() * 2 - 1) * Math.exp(-t / .004); } norm(d, .9); fadeEnd(d, .08); });
    yield; B.cym = buf(3.2, (d, n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; w[i] = (R() * 2 - 1) * Math.exp(-t / .7) * Math.min(t / .004, 1); } bp(w, 8200, .7, 1, d); bp(w, 4300, 1.2, .5, d); for (const f of [2130, 3170, 4410, 5230, 6890]) ringy(d, 0, f, .55, .012, f); norm(d, .6); fadeEnd(d, .5); }, 2);
    // 小岛般开阔、柔暗的混响：早期反射 + 高频衰减更快的尾巴
    yield; B.ir = buf(2.5, (d, n, c) => { let lp = 0; for (let i = 0; i < n; i++) { const t = i / SR, k = .22 + .6 * Math.exp(-t / .5); lp += (R() * 2 - 1 - lp) * k; d[i] = lp * Math.exp(-t / .52) * smooth(.008, .05, t); } for (const [t, g] of [[.011, .5], [.019, .42], [.031, .35], [.043, .28], [.061, .2]]) d[Math.floor((t + c * .0037) * SR)] += g * (c ? -1 : 1) * 1.6; let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= g; fadeEnd(d, .3); }, 2);
    if (opts.music !== false) for (const k in CH) { yield; for (const m of [CH[k][0], ...CH[k][1]]) { ks(m, false); ks(m, true); yield; } } // 预烤拨弦，演奏时不卡顿
  }
  function fadeEnd(d, s) { const m = Math.min(d.length, Math.floor(s * SR)), n = d.length; for (let i = 0; i < m; i++) d[n - 1 - i] *= i / m; }

  // ───────── 节点图 ─────────
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; to && g.connect(to); return g; };
  const filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; to && b.connect(to); return b; };
  const pan = (p, to) => { const n = ctx.createStereoPanner(); n.pan.value = p; to && n.connect(to); return n; };
  const loop = (b, to, off = 0) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(to); s.start(ctx.currentTime, off % b.duration); return s; };
  const set = (p, v, tau = .06) => p.setTargetAtTime(v, ctx.currentTime, tau);
  // 多速率循环器：rate = 每秒咔嗒数
  function looper(bank, to) { const L = bank.map(({ r, b }) => { const g = gain(0, to), s = loop(b, g, rnd(0, b.duration)); return { r, g, s }; });
    return (rate, vol, tau = .04) => { const lr = Math.log2(Math.max(rate, 1)); for (const l of L) { const x = lr - Math.log2(l.r), hw = 1.13; let w = Math.max(0, 1 - Math.abs(x) / hw); if (l === L[0] && x < 0) w = 1; if (l === L[L.length - 1] && x > 0) w = 1; set(l.g.gain, rate < .4 ? 0 : vol * Math.sin(w * Math.PI / 2), tau); set(l.s.playbackRate, clamp(rate / l.r, .05, 3), tau); } }; }

  function build() {
    N = {}; T0 = ctx.currentTime;
    // 总线：→ 压缩限幅 → 软削波（保证 |x|<1）→ 输出
    N.out = gain(muted ? 0 : 1, opts.out || ctx.destination);
    const clip = ctx.createWaveShaper(), cv = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); cv[i] = Math.sign(x) * (a < .6 ? a : .6 + .34 * Math.tanh((a - .6) / .34)); } clip.curve = cv; clip.connect(N.out);
    const half = gain(.5 * .62, clip), lim = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .18; lim.connect(half); // 曲线定义域放宽到 ±2
    N.master = gain(.72, lim); N.sfx = gain(opts.sfx === false ? 0 : 1, N.master); N.mus = gain(opts.music === false ? 0 : 1, N.master);
    const rv = ctx.createConvolver(); rv.normalize = false; rv.buffer = B.ir; rv.connect(gain(.5, N.master)); N.rev = gain(1, filt('highpass', 180, .5, rv));
    N.sfxRev = gain(.10, N.rev); N.sfx.connect(N.sfxRev); N.duck = gain(1, N.sfx);

    // 风：左右各一条独立粉噪；低频呼啸 + 共振哨音
    N.wind = [B.pinkA, B.pinkB].map((b, i) => { const p = pan(i ? .75 : -.75, N.sfx), g = gain(0, p), lp = filt('lowpass', 500, .4, g), pk = filt('peaking', 420, 1.1, lp); pk.gain.value = 7; const w = gain(0, p), wb = filt('bandpass', 900, 7, w), s = loop(b, pk, i * 1.7); s.connect(wb); return { g, lp, pk, w, wb }; });
    N.rumG = gain(0, N.sfx); loop(B.brown, filt('lowpass', 95, .6, N.rumG));
    N.whG = gain(0, N.sfx); N.whF = filt('bandpass', 240, .9, N.whG); loop(B.pinkB, N.whF, 2); N.whH = gain(0, N.sfx); loop(B.white, filt('bandpass', 2600, .5, N.whH), 1);  // 扇翅
    // 轮胎
    N.tyG = gain(0, N.duck); N.tyF = filt('bandpass', 620, .55, N.tyG); loop(B.pinkA, N.tyF, 3); N.tyH = gain(0, N.duck); loop(B.white, filt('bandpass', 3400, .6, N.tyH)); N.tyL = gain(0, N.duck); loop(B.brown, filt('bandpass', 130, .8, N.tyL), 2);
    N.plank = looper(B.plank, gain(1, N.duck)); N.ratchet = looper(B.ratchet, gain(1, pan(.08, N.duck))); N.chain = looper(B.chain, filt('highshelf', 5000, .5, gain(1, pan(.12, N.duck))));
    N.brG = gain(0, N.duck); N.brF = filt('bandpass', 2350, 9, N.brG); loop(B.white, N.brF, .5); N.brH = gain(0, N.duck); loop(B.pinkB, filt('bandpass', 1500, .7, N.brH));
    // 海：两组错拍的浪（左右），低涌 + 碎浪嘶声
    N.sea = [[B.pinkB, B.brown], [B.pinkA, B.brown]].map(([a, b], i) => { const p = pan(i ? .6 : -.6, N.sfx), lo = gain(0, p), hi = gain(0, p), lf = filt('lowpass', 420, .3, lo), hf = filt('bandpass', 2600, .35, hi); loop(a, lf, 1 + i); loop(b, lf, 3 * i); loop(i ? B.white : B.pinkA, hf, 2.2 - i); return { lo, hi, hf }; });
    N.crk = gain(0, N.sfx); loop(B.cricket, N.crk);
    N.far = filt('lowpass', 3600, .4, gain(1, N.sfx)); N.farRev = gain(.8, N.rev); N.far.connect(N.farRev);
    buildMusic();
  }

  const shot = (b, g = 1, { to = N.sfx, p = 0, rate = 1, at = ctx.currentTime, rev = 0 } = {}) => { const s = ctx.createBufferSource(), v = gain(g); s.buffer = b; s.playbackRate.value = rate; s.connect(v); let e = v; if (p) { e = pan(p); v.connect(e); } e.connect(to); if (rev) { const r = gain(rev, N.rev); e.connect(r); } s.start(at); return s; };

  // ───────── 配乐 ─────────
  // G 大调，92bpm，摇摆八分。32 小节的歌：A 主题 – A' – B 望海 – C 怀旧（借用 Cm6）– 回 A；另有起飞时的自由长旋律。
  const BPM = 92, SPB = 60 / BPM, SW = .56; // 摇摆比例
  // 和弦：[低音, 分解和弦音 4 个（吉他把位，低→高）, 铺底 3 音]
  const CH = {
    G: [43, [50, 55, 59, 62], [59, 62, 67]], 'G/B': [47, [50, 55, 62, 67], [59, 62, 67]], Em: [40, [52, 55, 59, 66], [59, 64, 66]], C: [48, [52, 55, 59, 64], [60, 64, 67]], C9: [48, [52, 55, 62, 64], [59, 62, 64]],
    D: [50, [54, 57, 62, 66], [57, 62, 66]], Dsus: [50, [55, 57, 62, 67], [57, 62, 67]], 'D/F#': [42, [50, 57, 62, 66], [57, 62, 66]], Am: [45, [52, 57, 60, 67], [60, 64, 67]], Bm: [47, [54, 57, 62, 66], [59, 62, 66]], Cm: [48, [51, 57, 60, 67], [60, 63, 67]], A7: [45, [52, 55, 61, 64], [61, 64, 67]] };
  const SONG = 'G Em C Dsus G/B C Am D | G Em C Dsus G/B C D G | Em C G D/F# Em C Am D | C9 Bm Am G Cm G/B A7 Dsus'.split(/[ |]+/);
  // 旋律：每小节一串 [拍, 音, 时值(拍)]
  const MEL = [
    [[0, 71, 1], [1, 74, .5], [1.5, 79, 1.5], [3, 78, 1]], [[0, 76, 1.5], [1.5, 74, .5], [2, 71, 2]], [[0, 72, 1], [1, 74, .5], [1.5, 76, 1.5], [3, 74, .5], [3.5, 72, .5]], [[0, 74, 3]],
    [[0, 71, 1], [1, 74, .5], [1.5, 79, 1.5], [3, 81, 1]], [[0, 83, 1.5], [1.5, 81, .5], [2, 79, 1], [3, 76, 1]], [[0, 79, 1], [1, 76, .5], [1.5, 74, 1], [2.5, 72, 1.5]], [[0, 71, 1], [1, 69, 2.5]],
    [[.5, 71, .5], [1, 74, .5], [1.5, 79, 1.5], [3, 78, 1]], [[0, 76, 1], [1, 78, .5], [1.5, 79, .5], [2, 83, 2]], [[0, 81, .5], [.5, 79, 1], [1.5, 76, 1.5], [3, 79, 1]], [[0, 78, 1], [1, 79, .5], [1.5, 81, 2]],
    [[0, 83, 1.5], [1.5, 81, .5], [2, 79, 1], [3, 74, 1]], [[0, 76, 1], [1, 79, .5], [1.5, 76, .5], [2, 74, 1], [3, 72, 1]], [[0, 71, 1.5], [1.5, 69, .5], [2, 74, 1], [3, 66, 1]], [[0, 67, 3]],
    [[0, 83, 2], [2, 81, .5], [2.5, 79, 1.5]], [[0, 79, .5], [.5, 76, 2.5]], [[1, 74, .5], [1.5, 76, .5], [2, 79, 1], [3, 81, 1]], [[0, 81, 1.5], [1.5, 78, .5], [2, 74, 2]],
    [[0, 83, 2], [2, 86, .5], [2.5, 83, 1.5]], [[0, 84, 1], [1, 83, .5], [1.5, 79, 2.5]], [[0, 76, 1], [1, 79, .5], [1.5, 81, 1], [2.5, 84, 1.5]], [[0, 83, 1], [1, 81, 1], [2, 78, 1], [3, 81, 1]],
    [[0, 83, 3], [3, 79, 1]], [[0, 81, 2.5], [2.5, 78, 1.5]], [[0, 79, 2], [2, 76, 1], [3, 72, 1]], [[0, 74, 3.5]], [[0, 75, 1.5], [1.5, 74, .5], [2, 72, 1], [3, 67, 1]], [[0, 74, 2], [2, 79, 2]], [[0, 76, 1], [1, 78, .5], [1.5, 79, 1], [2.5, 81, 1.5]], [[0, 79, 2], [2, 78, 2]]];
  // 副旋律（长音，落在和弦的三/七音上），第二遍才出现
  const CNT = [59, 55, 64, 62, 62, 64, 60, 66, 59, 64, 64, 62, 67, 64, 66, 62, 67, 64, 62, 66, 67, 64, 72, 69, 64, 66, 64, 62, 63, 62, 61, 60];
  // 分解和弦的几种指型：每格是和弦音序号（-1 休止，8 低音）
  const PICK = [[8, 1, 2, 3, 0, 2, 3, 2], [8, 0, 2, 1, 3, 2, 0, 1], [8, 2, 3, 1, 8, 2, 3, 2], [8, 1, 3, 2, 0, 3, 2, 1]];
  // 起飞旋律：自由、悠长；[拍(慢速), 音, 时值]，铺底和弦每 4 拍
  const FLY = [[0, 74, 3], [3, 79, 5], [8, 81, 2], [10, 83, 5.5], [16, 86, 4], [20, 83, 2], [22, 81, 2], [24, 79, 6], [31, 76, 1], [32, 78, 3], [35, 81, 4.5]], FLYCH = ['G', 'C9', 'Em', 'D', 'C9', 'G/B', 'Am', 'Dsus', 'D'], FSPB = .60;

  const M = { on: false, step: 0, next: 0, inten: 0, bar0: 0, fly: null, loops: 0, hold: 0, voices: [], ks: new Map(), padG: null };
  // 拨弦：Karplus–Strong，拨点梳状 + 分数延迟调音，力度决定激励亮度；立体声略微错开
  function ks(m, bright) { const key = m * 2 + (bright ? 1 : 0); let b = M.ks.get(key); if (b) return b; const f = m2f(m);
    b = buf(m < 50 ? 2.6 : 2.1, (d, n) => { const P = SR / f - (bright ? .34 : .5), L = Math.floor(P), fr = P - L, dl = new Float32Array(L + 2); let lp = 0; const kb = bright ? .62 : .34; for (let i = 0; i <= L; i++) { lp += ((R() * 2 - 1) - lp) * kb; dl[i] = lp; } const pk = Math.max(1, Math.floor(L * .17)), ex = dl.slice(); for (let i = 0; i <= L; i++) dl[i] = ex[i] - ex[(i - pk + L + 1) % (L + 1)]; let mean = 0; for (let i = 0; i <= L; i++) mean += dl[i]; mean /= L + 1; for (let i = 0; i <= L; i++) dl[i] -= mean;
      const dec = Math.pow(.001, 1 / (f * lerp(3.6, 1.5, clamp((m - 40) / 45, 0, 1)))), br = .5 + .16 * (bright ? 1 : 0); let w = 0, pv = 0; const sz = L + 2, rb = new Float32Array(sz); rb.set(dl); // 环形缓冲，读 L 与 L+1 之间插值
      const hist = new Float32Array(n + sz); hist.set(dl.subarray(0, L + 1)); for (let i = 0; i < n; i++) { const a = hist[i + 1], c = hist[i], y = a * (1 - fr) + c * fr, o = dec * (y * br + pv * (1 - br)); pv = y; hist[i + L + 1] = o; d[i] = o; } norm(d, .8); for (let i = 0; i < 24; i++) d[i] *= i / 24; fadeEnd(d, .25); });
    M.ks.set(key, b); return b; }
  function buildMusic() {
    // 吉他箱体：三个共鸣峰 + 去尖
    N.gtr = gain(1); const b1 = filt('peaking', 108, 2.2), b2 = filt('peaking', 215, 2), b3 = filt('peaking', 2600, .8), b4 = filt('lowpass', 6200, .4); b1.gain.value = 5; b2.gain.value = 4; b3.gain.value = 2.5; N.gtrG = gain(.0, N.mus); N.gtr.connect(b1).connect(b2).connect(b3).connect(b4).connect(N.gtrG); N.gtrG.connect(gain(.22, N.rev));
    N.bass = gain(0, N.mus); N.bassF = filt('lowpass', 620, .5, N.bass); N.drm = gain(0, N.mus); N.drm.connect(gain(.12, N.rev));
    N.acc = gain(0, N.mus); N.acc.connect(gain(.30, N.rev)); N.cnt = gain(0, N.mus); N.cnt.connect(gain(.35, N.rev)); N.pad = gain(0, N.mus); N.pad.connect(gain(.4, N.rev)); N.solo = gain(0, N.mus); N.solo.connect(gain(.75, N.rev));
    // 手风琴簧片波形：奇偶都有、中高频平缓；独奏口风琴/口哨之间的柔波
    const W = (n, f) => { const r = new Float32Array(n), i = new Float32Array(n); for (let k = 1; k < n; k++) i[k] = f(k); return ctx.createPeriodicWave(r, i); }; N.reed = W(18, k => Math.pow(k, -.85) * (k % 2 ? 1 : .8) * (k > 9 ? .5 : 1) * (k % 3 ? 1 : .7)); N.soft = W(8, k => [0, 1, .34, .20, .07, .05, .02, .01][k]); N.warm = W(12, k => Math.pow(k, -1.5) * (k % 2 ? 1 : .55));
    M.on = true; M.step = 0; M.next = ctx.currentTime + .35;
  }
  // 持续音：两片微失谐（musette 颤音）+ 风箱包络 + 延后揉音
  function sustain(m, at, len, g, to, wave, { det = 5, cut = 2600, atk = .05, rel = .12, vib = 0, swell = .25, from = 0 } = {}) { const f = m2f(m), v = gain(0), lp = filt('lowpass', cut, .4, v); v.connect(to); const e = v.gain; e.setValueAtTime(0, at); e.linearRampToValueAtTime(g * (1 - swell), at + atk); e.linearRampToValueAtTime(g, at + Math.max(atk + .01, len * .55)); e.setTargetAtTime(0, at + Math.max(len, atk + .02), rel);
    let lg = null, lfo = null; const end = at + Math.max(len, atk + .02) + rel * 7; if (vib) { lfo = ctx.createOscillator(); lfo.frequency.value = 5.1 + R() * .4; lg = gain(0); lg.gain.setValueAtTime(0, at + .25); lg.gain.linearRampToValueAtTime(vib, at + .9); lfo.connect(lg); lfo.start(at); lfo.stop(end); }
    for (const s of det ? [-1, 1] : [0]) { const o = ctx.createOscillator(); o.setPeriodicWave(wave); if (from) { o.frequency.setValueAtTime(m2f(from), at); o.frequency.exponentialRampToValueAtTime(f, at + .11); } else o.frequency.value = f; o.detune.value = s * det; lg && lg.connect(o.detune); o.connect(lp); o.start(at); o.stop(end); } return v; }
  const pluck = (m, at, g, br, p) => shot(ks(m, br), g, { to: N.gtr, at, p, rate: 1 + rnd(-.0008, .0008) });
  function strum(ch, at, g, up = false) { const [b, a] = CH[ch], n = [b, ...a]; (up ? n.slice(2).reverse() : n).forEach((m, i) => pluck(m, at + i * .013 + rnd(0, .003), g * (1 - i * .06), true, (i - 2) * .07)); }

  // 安排一格（八分音符）
  function schedule(step, at) { const bar = Math.floor(step / 8) % 32, e = step % 8, lp = Math.floor(step / 256), c = CH[SONG[bar]], sec = bar >> 3, I = M.inten, t = at + rnd(-.004, .006), dry = I < .12;
    // 吉他：低音 + 指弹；每 8 小节换指型，句尾留白；高强度时叠扫弦
    const pat = PICK[(sec + lp) % 4], x = pat[e], tail = bar % 8 === 7 && e > 5; if (!(dry && (e % 2) && bar % 2) && !tail) pluck(x === 8 ? (e ? c[1][0] : c[0]) : c[1][x], t, (e === 0 ? .55 : e === 4 ? .42 : .32 + .05 * R()) * (.8 + .3 * I), e === 0 || I > .6, x === 8 ? -.12 : (x - 1.5) * .12);
    if (e === 0 && sec === 3 && I > .2) pluck(c[1][3] + 12, t + .01, .14, false, .25); if (I > .62 && (e === 2 || e === 6 || (e === 5 && bar % 2))) strum(SONG[bar], t, .15 * smooth(.6, 1, I) + .04, e === 5);
    // 贝斯
    if (e === 0 || (e === 3 && bar % 2 === 0) || e === 4 || (e === 7 && bar % 4 === 3)) { const nx = CH[SONG[(bar + 1) % 32]][0], b = e === 7 ? nx + (nx > c[0] ? -1 : 2) : e === 4 ? c[0] + (c[0] < 45 ? 7 : -5) : c[0], L = e === 0 ? 1.3 : e === 4 ? 1.1 : .4; sustain(b - (b > 47 ? 12 : 0), t, L * SPB, e === 0 ? .5 : .36, N.bassF, N.warm, { det: 0, cut: 900, atk: .012, rel: .07, swell: -.35 }); }
    // 打击
    const sh = [.30, .10, .22, .13, .28, .10, .24, .15][e]; shot(B.shaker, sh * rnd(.8, 1.1), { to: N.drm, at: t + .004, p: .3, rate: rnd(.95, 1.06) }); if (I > .5) { if (e === 0 || (e === 5 && bar % 2) || (e === 3 && bar % 4 === 2)) shot(B.kick, e ? .42 : .62, { to: N.drm, at: t }); if (e === 2 || e === 6) shot(B.brush, .30 * rnd(.85, 1.05), { to: N.drm, at: t, p: -.12 }); if (bar % 8 === 7 && e === 7) shot(B.brush, .2, { to: N.drm, at: t + SPB * .25, p: -.1 }); }
    if (e === 0) {
      c[2].forEach((m, i) => sustain(m - (i === 2 ? 12 : 0), at, 3.9 * SPB, .085, N.pad, N.warm, { det: 7, cut: 950, atk: .5, rel: .35, swell: .2 }));
      // 主旋律：手风琴；第二轮 A 段换高八度叠句、B 段加三度
      if (!(lp === 0 && bar < 4 && I < .3)) { let pv = 0; for (const [b, m, d] of MEL[bar]) { const q = Math.floor(b), fr = b - q, bt = at + (q + (fr > .4 ? SW : 0)) * SPB + rnd(0, .012); sustain(m, bt, d * SPB * .93, (.13 + (b === 0 ? .02 : 0)), N.acc, N.reed, { det: 6.5, cut: 1900 + 900 * I, atk: .045, rel: .07, vib: d >= 1.5 ? 7 : 0, from: pv && Math.abs(pv - m) <= 2 && d >= 1.5 ? pv : 0 }); if (I > .72 && sec === 2 && d >= 1) sustain(m - (m % 12 === 11 || m % 12 === 4 || m % 12 === 9 ? 3 : 4), bt, d * SPB * .9, .06, N.acc, N.reed, { det: 5, cut: 1700 }); pv = m; } }
      if ((lp + sec) % 2) sustain(CNT[bar], at + .02, 3.7 * SPB, .10, N.cnt, N.soft, { det: 3, cut: 1500, atk: .35, rel: .3, vib: 9 }); } }
  function startFly(at) { M.fly = { t: at, i: 0, c: 0 }; }
  function tickMusic(dt) {
    const now = ctx.currentTime, air = S.airborne > .5, tgt = clamp(S.liftRatio, 0, 1.1); M.inten += (tgt - M.inten) * (1 - Math.exp(-dt * (tgt > M.inten ? .9 : .45))); const I = M.inten, r = M.fly ? .14 : .35, nt = 1 - .35 * S.night;
    const v = (n, x, tau = r) => set(n.gain, x, tau), hush = M.fly ? 0 : 1;
    v(N.gtrG, hush * (.50 + .16 * I)); v(N.pad, M.fly ? (now > M.fly.t - .1 ? .8 : 0) : .42 + .35 * I, M.fly && now < M.fly.t ? .05 : .5); v(N.acc, hush * nt * (.30 + .34 * smooth(.05, .5, I))); v(N.bass, hush * smooth(.10, .38, I) * .44); v(N.drm, hush * nt * (smooth(.22, .55, I) * .55)); v(N.cnt, hush * smooth(.45, .85, I) * .6); v(N.solo, M.fly ? .95 : 0, M.fly ? .05 : .5);
    if (M.fly) { const F = M.fly, W = 42 * FSPB; if (!air && now > F.t + .6) { M.fly = null; M.next = now + .08; M.step = M.loops * 0; return; }
      while (F.t + FLYCH.length * 4 * FSPB > 0 && F.t + F.c * 4 * FSPB < now + .3) { const at = Math.max(F.t + F.c * 4 * FSPB, now + .01), c = CH[FLYCH[F.c % FLYCH.length]]; c[2].forEach((m, i) => sustain(m, at, 4.3 * FSPB, .06, N.pad, N.warm, { det: 8, cut: 1100, atk: .9, rel: .7 })); if (F.c) sustain(c[0], at, 3.8 * FSPB, .09, N.solo, N.warm, { det: 0, cut: 400, atk: .6, rel: .5 }); F.c++; }
      for (;;) { const k = F.i % FLY.length, l = Math.floor(F.i / FLY.length), [b, m, d] = FLY[k], at = F.t + b * FSPB + l * W; if (at > now + .3) break; const pm = k ? FLY[k - 1][1] : 0; sustain(m, Math.max(at, now + .01), d * FSPB * .97, .21, N.solo, N.soft, { det: 2.5, cut: 3000, atk: .14, rel: .22, vib: 13, swell: .35, from: pm && Math.abs(pm - m) < 6 ? pm : 0 }); sustain(m - 12, Math.max(at, now + .01), d * FSPB * .95, .035, N.solo, N.reed, { det: 6, cut: 1300, atk: .3, rel: .3 }); F.i++; }
      return; }
    if (M.next < now - .2) { M.next = now + .05; }
    while (M.next < now + .22) { schedule(M.step, M.next); const odd = M.step & 1; M.next += SPB * (odd ? 1 - SW : SW); M.step++; } }

  // ───────── 每帧 ─────────
  let flown = false, surf = 'asphalt', gullT = 3, gt = 0, wasAir = false, airT = 0, hush = 0, squeal = 0, lastRat = 0;
  const gn = (x) => Math.sin(x) * .5 + Math.sin(x * 2.17 + 1.3) * .3 + Math.sin(x * 4.73 + .4) * .2;
  function update(st, dt = 1 / 60) {
    if (st) for (const k in S) { const v = +st[k]; if (Number.isFinite(v)) S[k] = v; }
    if (!live) return; dt = clamp(+dt || .016, .001, .2); const now = ctx.currentTime - T0, air = S.airborne > .5, v = Math.max(S.speed, 0), vn = v / 18;
    if (air && !wasAir) { airT = 0; flown = false; set(N.duck.gain, 0, .012); } wasAir = air; airT += dt; if (air && airT > .6 && !flown) { flown = true; if (!M.fly) { const t = airT; event('takeoff'); airT = t; } } // 小跳不换音乐 gt += dt * (.35 + vn * .5); hush = Math.max(0, hush - dt);
    // 风：速度²律；离地后更开阔（低频更厚、共振更低），起飞头 0.45s 近乎静默再涌上来
    const swell = air ? .16 + .84 * smooth(.25, 1.5, airT) : 1;
    N.wind.forEach((w, i) => { const g = 1 + .32 * gn(gt * 1.3 + i * 2.1), am = (.05 + .62 * Math.pow(clamp(vn, 0, 1.5), 1.55)) * g * swell * (1 + .25 * S.wing) * (1 + (i ? 1 : -1) * clamp(S.lean, -1, 1) * .2); set(w.g.gain, am * .36, .09); set(w.lp.frequency, 380 + 1500 * Math.pow(clamp(vn, 0, 1.4), 1.2) * (air ? .8 : 1) * (1 + .2 * g), .12); set(w.pk.frequency, 330 + 260 * vn + 70 * gn(gt + i), .15); set(w.wb.frequency, 780 + 520 * vn + 150 * gn(gt * .8 + 3 * i), .2); set(w.w.gain, (.05 * vn * vn + .16 * S.wing * vn) * g * swell, .15); });
    set(N.rumG.gain, (.05 * vn + (air ? .13 * swell : 0)) * (1 + .3 * gn(gt * 2)), .15);
    const fl = clamp(S.flap, 0, 1); const fq = air ? .25 + .75 * smooth(.3, 1, airT) : 1; set(N.whG.gain, .75 * fl * fl * fq, .025); set(N.whF.frequency, 170 + 420 * fl, .03); set(N.whH.gain, .05 * fl * fl * fl, .025);
    // 滚动声（离地 20ms 内骤停）
    const gd = air ? 0 : 1, wood = surf === 'wood' ? 1 : 0, tau = air ? .012 : .06, roll = gd * Math.pow(clamp(vn, 0, 1.5), .8); set(N.duck.gain, air ? 0 : 1, air ? .015 : .01);
    set(N.tyG.gain, roll * (wood ? .06 : .14), tau); set(N.tyF.frequency, 420 + 520 * vn, .1); set(N.tyH.gain, roll * roll * (wood ? .008 : .028), tau); set(N.tyL.gain, roll * (wood ? .20 : .10), tau); N.plank(v / .14, gd * wood * (.25 + .30 * clamp(vn, 0, 1)), tau);
    const rev = v / 1.571, ped = clamp(S.pedalling, 0, 1), coast = gd * (1 - smooth(.05, .5, ped)) * smooth(.3, 1.2, v); N.ratchet(rev * 24, coast * .085 * (1 - .25 * vn), tau); N.chain(Math.max(S.cadence, 0) * 34, gd * ped * smooth(.05, .5, S.cadence) * (.045 + .03 * vn), tau);
    const br = gd * clamp(S.brake, 0, 1) * smooth(.3, 2, v); squeal = 2250 + 260 * gn(gt * 6) - 120 * vn; set(N.brF.frequency, squeal, .05); set(N.brG.gain, br * .22 * (1 - .6 * clamp(vn, 0, 1)), .05); set(N.brH.gain, br * .22, .05);
    // 海
    const near = clamp(1 - S.seaDist / 140, 0, 1), al = Math.exp(-Math.max(S.altitude, 0) / 14), sea = (.055 + .17 * near) * (.35 + .75 * al) * (1 - .35 * clamp(vn, 0, 1)); N.sea.forEach((q, i) => { const T = 7.6 + i * 1.9, ph = (now / T + i * .43) % 1, up = Math.pow(smooth(0, .42, ph) * (1 - smooth(.46, .92, ph)), 1.3), hs = smooth(.34, .48, ph) * (1 - smooth(.5, 1, ph)); set(q.lo.gain, sea * (.45 + 1.1 * up), .25); set(q.hi.gain, sea * (.05 + .55 * hs) * (.35 + .65 * al), .2); set(q.hf.frequency, 1500 + 2100 * hs, .25); });
    set(N.crk.gain, .12 * smooth(.45, .95, S.night) * (air ? .3 : 1), .6);
    // 海鸥：稀疏、随机方位远近；夜里基本不叫
    if ((gullT -= dt) < 0) { gullT = rnd(5, 15) / (1 + near); if (S.night < .5) { const k = Math.floor(R() * 4), d = rnd(.25, 1); shot(B.gull[k], .11 * d, { to: N.far, p: rnd(-.85, .85), rate: rnd(.92, 1.08) }); if (R() < .35) shot(B.gull[(k + 2) % 4], .06 * d, { to: N.far, p: rnd(-.9, .9), rate: rnd(.95, 1.12), at: ctx.currentTime + rnd(.7, 1.6) }); } }
    if (opts.music !== false && M.on) tickMusic(dt);
  }

  function event(name, p = {}) {
    p = p || {}; if (name === 'surface') { surf = p.type === 'wood' ? 'wood' : 'asphalt'; return; } if (!live) return; const k = clamp(p.strength === undefined ? 1 : +p.strength || 0, 0, 1.6), now = ctx.currentTime;
    switch (name) {
      case 'bell': shot(B.bell, .30, { p: .12, rev: .25, rate: rnd(.997, 1.003) }); break;
      case 'splash': shot(B.splash, .28 + .42 * k, { rate: rnd(.92, 1.08) * (1.15 - .2 * k), p: rnd(-.15, .15), rev: .12 }); break;
      case 'scoop': shot(B.scoop, .62, { rate: rnd(.97, 1.04), rev: .1 }); break;
      case 'gulp': shot(B.gulp, .55, { rate: rnd(.94, 1.05) }); break;
      case 'squawk': shot(B.squawk[R() < .6 ? 0 : 1], .48, { rate: rnd(.92, 1.06), rev: .2 }); break;
      case 'hop': shot(B.hop, .42, { rate: rnd(.94, 1.06) }); break;
      case 'feather': break;
      case 'takeoff': airT = 0; wasAir = true; flown = true; S.airborne = 1; N.duck.gain.cancelScheduledValues(now); N.duck.gain.setTargetAtTime(0, now, .012); shot(B.lift, .16, { at: now + .28, rev: .15 });
        if (opts.music !== false && !M.fly) { pluck(CH.G[0], now + .01, .5, true, 0); for (const g of [N.gtrG, N.bass, N.drm, N.acc, N.cnt]) set(g.gain, 0, g === N.gtrG ? .10 : .03); N.pad.gain.cancelScheduledValues(now); set(N.pad.gain, 0, .05); startFly(now + 1.05); } break;
      case 'land': wasAir = false; S.airborne = 0; shot(B.land, .35 + .45 * k, { rate: rnd(.96, 1.04), rev: .06 }); set(N.duck.gain, 1, .008);
        if (M.fly && !p.long) M.fly = null; if (opts.music !== false && M.fly) { M.fly = null; M.inten = Math.max(M.inten, .92); M.loops++; const b = [0, 16][M.loops % 2]; M.step = 256 * M.loops + b * 8; M.next = now + .07; // 乐队回到强拍
          strum(SONG[b], now + .06, .42); shot(B.kick, .8, { to: N.drm, at: now + .07 }); shot(B.cym, .30, { to: N.mus, at: now + .07, p: .15, rev: .15 }); set(N.solo.gain, 0, .18); for (const [g, x] of [[N.gtrG, .66], [N.bass, .44], [N.drm, .55], [N.acc, .6]]) set(g.gain, x, .02); } break;
    }
  }
  let loading = false;
  function start() {
    if (live || loading) { if (ctx.state === 'suspended' && ctx.resume && !opts.ctx) ctx.resume(); return; }
    if (!ctx) { const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return; ctx = new AC({ latencyHint: 'interactive' }); }
    SR = ctx.sampleRate; B = {}; const it = buildBuffers();
    if (opts.ctx) { while (!it.next().done); ready(); return; }
    // 实时：手势内先建好并恢复上下文，再把合成切成小片，不阻塞画面（约 1s 后声音淡入）
    if (ctx.resume) { const p = ctx.resume(); p && p.catch && p.catch(() => {}); }
    loading = true; const slice = () => { const t = performance.now(); while (performance.now() - t < 6) if (it.next().done) { loading = false; ready(); return; } setTimeout(slice, 4); }; setTimeout(slice, 0);
  }
  function ready() {
    build(); live = true;
    N.master.gain.value = 0; N.master.gain.setValueAtTime(0, ctx.currentTime); N.master.gain.linearRampToValueAtTime(.72, ctx.currentTime + .8);
  }
  function setMuted(b) { muted = !!b; if (live) set(N.out.gain, muted ? 0 : 1, .05); }
  return { start, setMuted, update, event, get context() { return ctx; }, get muted() { return muted; } };
}
