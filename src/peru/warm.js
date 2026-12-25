// 启动预热与画面档位：着色器边建模块边交给驱动编、分帧传送、按 GPU 实测时间升降分辨率。
import * as THREE from 'three';
// 显卡名 → 档位。核显和软件渲染不给最高档
export const guessQ = (gpu, mobile) => mobile || /SwiftShader|Basic Render|llvmpipe/i.test(gpu) ? 0 : /Intel.*(HD|UHD|Iris)/i.test(gpu) || /Intel.*Arc(?!.*\b[AB]\d{3}M?\b)/i.test(gpu) || /Radeon(\(TM\))?\s+((RX )?Vega \d{1,2}\s+|\d{3}M\s+)?Graphics/i.test(gpu) || /Mali|Adreno|PowerVR/i.test(gpu) ? 1 : 2;

// ── 着色器预编 ──
const SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
export function createKick({ renderer, scene, camera, target }) {
  const seen = new Set(), DM = {}, tri = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) tri.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), n)); tri.setIndex([0, 1, 2]); tri.boundingSphere = new THREE.Sphere();
  const sig = (o, m) => m.uuid + (o.isInstancedMesh ? 'i' + !!o.instanceColor : o.isBatchedMesh ? 'b' : o.isSkinnedMesh ? 's' : '') + (o.isPoints ? 'p' : ''), run = l => { if (!l.length) return; const rt = renderer.getRenderTarget(); renderer.setRenderTarget(target); try { renderer.compile({ traverse: f => l.forEach(f), traverseVisible() { } }, camera, scene); } finally { renderer.setRenderTarget(rt); } };
  // 把场景里还没编过的材质（连同投影用的深度材质）一次交出去，不等结果
  function kick(extra = []) {
    const main = [], dep = []; const see = o => { if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; for (const m of [].concat(o.material)) { const k = sig(o, m); if (!seen.has(k)) { seen.add(k); main.push(o); } if (o.castShadow && o.isMesh && !Array.isArray(o.material)) { const c = o.customDepthMaterial, side = m.shadowSide ?? SIDE[m.side], at = m.alphaToCoverage ? .5 : m.alphaTest, cut = (m.map || m.alphaMap) && at > 0; const d = c || (DM[side + (cut ? m.uuid : '')] ??= new THREE.MeshDepthMaterial({ side })), q = 'd' + side + at + !!m.map + !!m.alphaMap + sig(o, d); if (!seen.has(q)) { seen.add(q); dep.push([o, d, { side, alphaTest: at, map: m.map ?? null, alphaMap: m.alphaMap ?? null }]); } } } };
    scene.traverse(see); extra.forEach(see); run(main); for (const [o, d, v] of dep) { const m = o.material; Object.assign(d, v); o.material = d; /* 和 three 画阴影时一样抄过去，编出来的变体才对得上 */ try { run([o]); } finally { o.material = m; } } }
  return { kick, mesh: (mat, cast) => { const m = new THREE.Mesh(tri, mat); m.castShadow = !!cast; return m; },
    // 编得最慢又不急着露面的（室内、人）：不等它们，编好之前先藏着。返回的函数每帧问一次，true 表示都好了；传 true 就不等了
    late(re) { const P = renderer.info.programs.filter(p => re.test(p.cacheKey.slice(-60)) && !p.isReady()); if (!P.length) return null; const O = []; scene.traverse(o => { if (o.material?.customProgramCacheKey && re.test(o.material.customProgramCacheKey()) && !o.userData.lateMask) { o.userData.lateMask = o.layers.mask; o.layers.mask = 0; O.push(o); } }); return now => { if (!now && !P.every(p => p.isReady())) return false; for (const o of O) { o.layers.mask = o.userData.lateMask; delete o.userData.lateMask; } for (const p of P) p.getUniforms(); return true; }; },
    // 首次使用要在主线程读回编译结果和变量表，大的一个近 200 ms：趁还在加载先读掉
    use(skip = null) { for (const p of renderer.info.programs) if (!skip?.test(p.cacheKey.slice(-60))) p.getUniforms(); },
    // 等全部编完（skip 里的除外）；on(完成比例)
    async wait(on, skip = null, max = 40000) { const t = performance.now(); for (;;) { const P = renderer.info.programs.filter(p => !skip?.test(p.cacheKey.slice(-60))); let n = 0; for (const p of P) if (p.isReady()) n++; on?.(n / P.length); if (n === P.length || performance.now() - t > max) return; await new Promise(r => setTimeout(r, 40)); } } };
}

// 空着的批次（没有一个实例露面）是不会真画的，首次绘制的代价就留到了半路上：预热时借一个实例出来画一笔
export function wake(o, undo) {
  if (o.isBatchedMesh) { const I = o._instanceInfo, i = I.findIndex(q => q.active); if (i < 0 || I.some(q => q.active && q.visible)) return; const a = o.perObjectFrustumCulled, s = o.sortObjects; o.perObjectFrustumCulled = o.sortObjects = false; o.setVisibleAt(i, true); undo.push(() => { o.setVisibleAt(i, false); o.perObjectFrustumCulled = a; o.sortObjects = s; }); }
  else if (o.isInstancedMesh && !o.count) { o.count = 1; undo.push(() => { o.count = 0; }); }
  else if (o.geometry?.isInstancedBufferGeometry && !o.geometry.instanceCount) { const q = o.geometry; q.instanceCount = 1; undo.push(() => { q.instanceCount = 0; }); }
}

// ── 自动分辨率 ──
// 只有显卡自己忙不过来（GPU 计时超过 13.5 ms，或没有计时器时扣掉 CPU 还慢）才降；降一级看一秒，没用就退回并歇一阵。
export function createScaler({ renderer, set }) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), STEP = [[4, 1], [2, .85], [2, .72], [2, .61]], Q = []; let lv = 0, cur = null, k = 0, gpu = 0, seenG = false;
  let T = 0, N = 0, C = 0, trial = null, block = 0, good = 0, need = 4, calm = 0, settle = 0; const S = { get gpu() { return seenG ? gpu : -1; }, get level() { return lv; }, log: [] };
  const go = n => { lv = n; set(...STEP[n]); settle = .5; T = N = C = 0; S.log.push([Math.round(performance.now() / 100) / 10, n]); };
  // 每 6 帧量一次，量的是整帧
  S.begin = () => { if (!ext || k++ % 6 || cur || Q.length > 3) return; cur = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, cur); };
  S.end = () => { if (cur) { gl.endQuery(ext.TIME_ELAPSED_EXT); Q.push(cur); cur = null; } while (Q.length && gl.getQueryParameter(Q[0], gl.QUERY_RESULT_AVAILABLE)) { const q = Q.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; if (v > 0 && v < 400) { gpu = seenG ? gpu + (v - gpu) * .2 : v; seenG = true; } } gl.deleteQuery(q); } };
  S.reset = () => { T = N = C = 0; settle = 1; trial = null; };
  // ms：帧间隔；cpu：本帧主线程用时
  S.tick = (ms, cpu) => { const dt = ms / 1000; if ((settle -= dt) > 0) return; if (block > 0) block -= dt; T += ms; C += cpu; N++; if (T < 1000) return; const ft = T / N, c = C / N; T = N = C = 0;
    if (trial) { const t = trial; trial = null; if (Math.min(ft / t.ft, seenG ? gpu / t.gpu : 1) > .95) { block = 60; go(t.from); return; } }
    const slow = ft > 20.5, bound = seenG ? gpu > 13.5 : c < ft * .6;
    if (slow && bound) { good = 0; calm = 0; if (lv < STEP.length - 1 && block <= 0) { trial = { ft, gpu, from: lv }; if (S.last === 'up') need = Math.min(10, need * 2); S.last = 'down'; go(lv + 1); } return; }
    if (++calm > 30) need = 4; if (lv && (seenG ? gpu < 10.5 : ft < 17.6)) { if (++good >= need) { good = 0; S.last = 'up'; go(lv - 1); } } else good = 0; };
  return S;
}
