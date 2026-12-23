// 喙湾市的数据层：路网、街区、建筑、地点、道具、碰撞体。纯数据、确定性、不依赖 three，可在 node 里跑。
// 单位米，+X 东，+Z 南，Y 上，海面 0。原来的海岛（离地速度）在西边 x∈[-250,320]，本市 x∈[500,1440]。
// 朝向约定：yaw = 绕 Y 的弧度，前进方向 = (sin yaw, cos yaw)（与单车 +Z 前进一致）。
import { clamp, lerp, smooth, rng } from '../common.js';

export const BASE = 2.2, CURB = .15, SEA_FLOOR = -9;
export const DIST = { // 街区类型 → 中文名
  downtown: '金喙中心区', arts: '涂鸦仓库区', market: '旧鱼市', suburb: '芦花里', port: '喙湾港', beach: '羽滩', prison: '鸟笼监狱', park: '潮汐公园', wetland: '苇荡', mansion: '星鱼岛', island: '盐风岛', sea: '外海', bay: '喙湾', bridge: '跨海大桥', airport: '浮岛机场' };

const sdBox = (x, z, cx, cz, hx, hz, r) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(z - cz) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
const nse = (x, z) => Math.sin(x * .061 + 1.3) * Math.cos(z * .047 - .7) + .5 * Math.sin(x * .13 - z * .11 + 2.1) + .25 * Math.sin(x * .31 + z * .27);

export function createMap() {
  const R = rng(20261222), rr = (a, b) => a + (b - a) * R(), pick = a => a[(R() * a.length) | 0];
  // ───────── 陆地形状（负 = 陆内）─────────
  const sdMain = (x, z) => { let d = sdBox(x, z, 795, 5, 295, 475, 46); const wet = smooth(660, 600, x) * smooth(-270, -330, z); return d + wet * (nse(x, z) * 9 + 6); }; // 西北角湿地岸线破碎
  const sdBeach = (x, z) => sdBox(x, z, 1318, -10, 114, 456, 70);
  const sdMansion = (x, z) => Math.hypot((x - 1150) / 1.0, (z - 20) / 1.55) - 34;
  const landSD = (x, z) => Math.min(sdMain(x, z), sdBeach(x, z), sdMansion(x, z));
  const plat = (x, z) => { const o = (a, b) => Math.hypot(Math.max(a - x, 0), Math.max(b - z, 0)); return 1 - smooth(.5, 9, Math.min(o(534, -307), o(543, -417), Math.hypot(Math.max(-292 - z, 0), Math.max(534 - x, 0)), Math.hypot(Math.max(648 - x, 0), Math.max(-480 - z, 0)))); };
  function heightAt(x, z) { const y = height0(x, z); if (x > 668 || z > -262 || y >= BASE - .001) return y; const k = plat(x, z); return k > 0 ? lerp(y, BASE, k) : y; } // 湿地混合会压塌监狱一带的平台，这里托回来
  function height0(x, z) { // 只含自然地面/填海平台，不含桥、路缘、屋顶
    if (x < 470 || x > 1700 || z < -720 || z > 740) return SEA_FLOOR;
    const dB = sdBeach(x, z);
    if (x > 1384 && dB < 90) { // 沙滩：缓坡入海
      const e = x - 1384, n = nse(x, z) * .10; const y = BASE + .25 * smooth(0, 6, e) * (1 - smooth(10, 26, e)) - 2.45 * smooth(10, 48, e) - .085 * Math.max(0, e - 44); const side = smooth(0, 60, Math.max(z - 380, -400 - z)); return Math.max(SEA_FLOOR, y + n * smooth(3, 12, e) - side * Math.max(0, dB + 30) * .10); }
    const wet = smooth(665, 600, x) * smooth(-270, -330, z), d = landSD(x, z);
    if (wet > 0) { const y = lerp(BASE, .32 + nse(x * 1.7, z * 1.7) * .34 - smooth(-26, 12, d) * 1.5, wet); return Math.max(SEA_FLOOR, y - Math.max(0, d) * .22); }
    if (d <= 0) return BASE; return Math.max(SEA_FLOOR, d < .6 ? lerp(BASE, -3.6, d / .6) : -3.6 - (d - .6) * .10); }

  // ───────── 路网 ─────────
  const nodes = [], edges = [], key = new Map();
  const node = (x, z, y = BASE) => { const k = Math.round(x) + ',' + Math.round(z); if (key.has(k)) return key.get(k); const n = { id: nodes.length, x, y, z, edges: [], signal: false, half: 0 }; nodes.push(n); key.set(k, n); return n; };
  const NAMES = { x540: '芦花路', x640: '苇叶路', x740: '白羽大道', x850: '金喙街', x960: '鱼币街', x1060: '湾滨大道', x1240: '椰影大道', x1310: '蓝鹭街', x1375: '海羽大道', 'z-420': '北苇街', 'z-300': '画墙街', 'z-160': '北跨湾路', 'z-50': '潮汐北街', z70: '潮汐南街', z180: '南跨湾路', z300: '鱼市街', z410: '码头路' };
  const link = (a, b, half, kind, name, lanes = half > 6 ? 2 : 1) => { const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), e = { id: edges.length, a: a.id, b: b.id, half, lanes, laneW: half > 6 ? 3.4 : 3.3, kind, name, len, dx: dx / len, dz: dz / len, yaw: Math.atan2(dx, dz), y0: a.y, y1: b.y }; edges.push(e); a.edges.push(e.id); b.edges.push(e.id); a.half = Math.max(a.half, half); b.half = Math.max(b.half, half); return e; };
  const AX = [[540, 5], [640, 5], [740, 8], [850, 5], [960, 5], [1060, 8]], AZ = [[-420, 5], [-300, 5], [-160, 8], [-50, 5], [70, 5], [180, 8], [300, 5], [410, 5]];
  const BX = [[1240, 8], [1310, 5], [1375, 5]], BZ = [[-420, 5], [-320, 5], [-240, 5], [-160, 8], [-60, 5], [60, 5], [180, 8], [290, 5], [400, 5]];
  const skip = new Set(['540,-420', '640,-420|540,-420']); // 湿地角
  const grid = (X, Z) => { for (const [x, hx] of X) for (let j = 0; j < Z.length - 1; j++) { const z0 = Z[j][0], z1 = Z[j + 1][0]; if (x === 850 && z0 === -50) { /* 公园西侧路照修 */ } if (x === 540 && z0 === -420) continue; link(node(x, z0), node(x, z1), hx, hx > 6 ? 'ave' : 'st', NAMES['x' + x]); }
    for (const [z, hz] of Z) for (let i = 0; i < X.length - 1; i++) { const x0 = X[i][0], x1 = X[i + 1][0]; if (z === -420 && x0 === 540) continue; link(node(x0, z), node(x1, z), hz, hz > 6 ? 'ave' : 'st', NAMES['z' + z] || ({ '-320': '贝壳街', '-240': '珊瑚街', '-60': '海星街', 60: '海螺街', 290: '浮木街', 400: '灯塔街' })[z]); } };
  grid(AX, AZ); grid(BX, BZ);
  // 跨湾桥：桥面拱起
  const bridge = (pts, half, name, kind = 'bridge') => { for (let i = 0; i < pts.length - 1; i++) link(node(pts[i][0], pts[i][2], pts[i][1]), node(pts[i + 1][0], pts[i + 1][2], pts[i + 1][1]), half, kind, name); };
  bridge([[1060, BASE, -160], [1092, 3.0, -160], [1125, 7.5, -160], [1175, 7.5, -160], [1208, 3.0, -160], [1240, BASE, -160]], 8, '北跨湾桥');
  bridge([[1060, BASE, 180], [1092, 2.8, 180], [1150, 4.2, 180], [1208, 2.8, 180], [1240, BASE, 180]], 8, '南跨湾桥');
  bridge([[1150, 4.2, 180], [1150, 2.8, 80], [1150, BASE, 52], [1150, BASE, 10]], 4, '星鱼岛桥');
  bridge([[540, BASE, 70], [506, 2.9, 69], [470, 6.4, 66], [410, 9.6, 60], [350, 9.0, 54], [318, 8.0, 50], [291.5, 7.25, 48]], 5, '跨海大桥');
  for (const n of nodes) n.signal = n.edges.length >= 3 && n.edges.some(e => edges[e].half > 6) && n.edges.every(e => edges[e].kind !== 'bridge' || true) && n.x !== 1150 && n.x > 535;

  // ───────── 街区 ─────────
  const SW = 3.4, blocks = []; // SW 人行道宽
  const distOf = (cx, cz) => cx > 1200 ? 'beach' : cz < -300 && cx < 640 ? 'prison' : cz < -300 ? (cx < 740 ? 'suburb' : 'arts') : cx < 740 ? (cz > 70 ? 'market' : 'suburb') : cz > 300 ? 'port' : cz > 180 ? (cx < 850 ? 'market' : 'port') : (cx > 850 && cx < 960 && cz > -50 && cz < 70) ? 'park' : 'downtown';
  const mkBlocks = (X, Z) => { for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) { const x0 = X[i][0] + X[i][1], x1 = X[i + 1][0] - X[i + 1][1], z0 = Z[j][0] + Z[j][1], z1 = Z[j + 1][0] - Z[j + 1][1]; blocks.push({ id: blocks.length, x0, x1, z0, z1, district: distOf((x0 + x1) / 2, (z0 + z1) / 2), sw: SW }); } };
  mkBlocks(AX, AZ); mkBlocks(BX, BZ);
  // 边缘条带（路外侧到岸边）
  const strip = (x0, x1, z0, z1, district) => blocks.push({ id: blocks.length, x0, x1, z0, z1, district, sw: SW, strip: true });
  strip(502, 535, -290, 62, 'suburb'); strip(502, 535, 78, 440, 'market'); strip(1068, 1088, -440, -170, 'arts'); strip(1068, 1088, -150, 170, 'downtown'); strip(1068, 1088, 190, 440, 'port'); strip(560, 1050, 415, 478, 'port'); strip(650, 1050, -466, -425, 'arts'); strip(1206, 1232, -420, -170, 'beach'); strip(1206, 1232, -150, 170, 'beach'); strip(1206, 1232, 190, 400, 'beach');

  // ───────── 建筑与道具 ─────────
  const buildings = [], props = [], parking = [], moorings = [], colliders = [], sites = {};
  const addCol = (x, z, hx, hz, rot, y0, y1, kind, ref) => { const c = { id: colliders.length, x, z, hx, hz, rot, y0, y1, kind, ref, c: Math.cos(rot), s: Math.sin(rot) }; colliders.push(c); return c; };
  const prop = (type, x, z, rot = 0, s = 1, extra) => { const p = { type, x, z, y: 0, rot, s, ...extra }; p.y = extra?.y ?? groundY(x, z); props.push(p); return p; };
  // 建筑：w 沿局部 X，d 沿局部 Z；正门在局部 +Z 面（朝 yaw=rot 方向）
  const build = (x, z, w, d, h, rot, style, district, extra) => { const b = { id: buildings.length, x, z, w, d, h, rot, style, district, seed: (R() * 1e9) | 0, floors: Math.max(1, Math.round(h / 3.4)), y: BASE + CURB, name: '', ...extra }; buildings.push(b); b.col = addCol(x, z, w / 2, d / 2, rot, b.y - 2, b.y + h, 'building', b.id).id; return b; };
  const site = (id, name, x, z, rot, extra) => sites[id] = { id, name, x, z, y: groundY(x, z), rot, ...extra };
  const inBlockGround = (x, z) => { for (const b of blocks) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return b; return null; };
  function groundY(x, z) { const h = heightAt(x, z); if (h < BASE - .02) return h; return inBlockGround(x, z) ? BASE + CURB : h; }

  const SPECIAL = { // 街区中心 → 专用布局
    '795,-105': 'cityhall', '905,-105': 'bank', '905,10': 'park', '1010,-105': 'police', '1010,125': 'hospital', '795,125': 'mall', '590,-360': 'prison', '690,355': 'fishmarket', '690,240': 'plaza', '1010,355': 'yard', '905,355': 'yard', '795,355': 'warehouse', '1010,240': 'yard2', '690,-360': 'pondpark', '1342.5,-110': 'grandhotel', '590,240': 'home' };
  for (const b of blocks) {
    if (b.strip) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; let sp = null; for (const k in SPECIAL) { const [x, z] = k.split(',').map(Number); if (Math.abs(x - cx) < 6 && Math.abs(z - cz) < 6) sp = SPECIAL[k]; }
    b.special = sp; const X0 = b.x0 + SW, X1 = b.x1 - SW, Z0 = b.z0 + SW, Z1 = b.z1 - SW, W = X1 - X0, D = Z1 - Z0;
    if (sp === 'park') { site('park', '潮汐公园', cx, cz + 34, 0); b.lake = { x: cx, z: cz, rx: 24, rz: 17 }; for (let i = 0; i < 46; i++) { const a = R() * 6.28, q = rr(1.25, 2.0), x = cx + Math.cos(a) * 24 * q, z = cz + Math.sin(a) * 19 * q; if (x > X0 + 2 && x < X1 - 2 && z > Z0 + 2 && z < Z1 - 2) prop(R() < .5 ? 'palm' : 'tree', x, z, R() * 6.28, rr(.8, 1.25)); } for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; prop('bench', cx + Math.cos(a) * 29, cz + Math.sin(a) * 22, Math.atan2(-Math.cos(a), -Math.sin(a))); } prop('statue', cx - 36, cz - 34, .7, 1.6); continue; }
    if (sp === 'prison') { site('prison', '鸟笼监狱', b.x1 - 6, cz, Math.PI / 2); build(cx - 6, cz - 20, 46, 18, 13, 0, 'prison', 'prison', { name: '鸟笼监狱' }); build(cx - 22, cz + 16, 14, 34, 10, 0, 'prison', 'prison'); for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) build(x + Math.sign(cx - x) * 3, z + Math.sign(cz - z) * 3, 4.5, 4.5, 14, 0, 'watchtower', 'prison');
      for (const [x, z, hx, hz] of [[cx, Z0, W / 2, .25], [cx, Z1, W / 2, .25], [X0, cz, .25, D / 2], [X1, cz - 25, .25, D / 2 - 25 - 3], [X1, cz + 28, .25, D / 2 - 28]]) { addCol(x, z, hx, hz, 0, BASE, BASE + 5, 'fence'); props.push({ type: 'prisonwall', x, z, y: BASE + CURB, rot: 0, s: 1, hx, hz, h: 4.8 }); } continue; }
    if (sp === 'police') { site('police', '大鹅警察局', cx, b.z1 - 4, 0); build(cx, cz - 14, 58, 44, 26, 0, 'police', 'downtown', { name: '大鹅警察局', helipad: true }); for (let i = 0; i < 7; i++) parking.push({ x: cx - 30 + i * 10, z: cz + 26, y: BASE + CURB, rot: Math.PI, police: true }); continue; }
    if (sp === 'bank') { site('bank', '鱼储银行', cx, b.z1 - 5, 0); build(cx, cz - 6, 56, 50, 30, 0, 'bank', 'downtown', { name: '鱼储银行' }); for (const s of [-1, 1]) prop('statue', cx + s * 20, b.z1 - 9, 0, 1.2); for (let i = -3; i <= 3; i++) if (i) prop('bollard', cx + i * 7, b.z1 - 2, 0); continue; }
    if (sp === 'cityhall') { site('cityhall', '市政厅', cx, b.z1 - 5, 0); build(cx, cz - 12, 62, 34, 22, 0, 'cityhall', 'downtown', { name: '喙湾市政厅' }); for (let i = -4; i <= 4; i++) if (Math.abs(i) > 1) prop('palm', cx + i * 9, cz + 24, 0, 1.15); prop('fountain', cx, cz + 24, 0, 1); addCol(cx, cz + 24, 4, 4, 0, BASE, BASE + 1.1, 'prop'); continue; }
    if (sp === 'hospital') { site('hospital', '白鹭医院', cx - 10, b.z0 + 6, Math.PI); build(cx + 8, cz + 6, 56, 46, 34, Math.PI, 'hospital', 'downtown', { name: '白鹭医院' }); for (let i = 0; i < 5; i++) parking.push({ x: cx - 38, z: cz - 24 + i * 9, y: BASE + CURB, rot: Math.PI / 2 }); continue; }
    if (sp === 'mall') { site('clothes', '换羽时装', b.x0 + 5, cz - 10, -Math.PI / 2); build(cx, cz, 74, 66, 19, -Math.PI / 2, 'mall', 'downtown', { name: '大喙百货' }); continue; }
    if (sp === 'home') { site('safehouse', '贝利的家', cx - 12, b.z1 - 1.6, 0); site('garage', '老柴修车铺', cx + 26, b.z1 - 1.6, 0); }
    if (sp === 'plaza') { site('plaza', '旧鱼市广场', cx + 9, cz + 9, 0); prop('fountain', cx, cz, 0, 1.2); addCol(cx, cz, 4.6, 4.6, 0, BASE, BASE + 1.1, 'prop'); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283 + .2, q = 20; prop('stall', cx + Math.cos(a) * q, cz + Math.sin(a) * q * .95, Math.atan2(-Math.cos(a), -Math.sin(a)), 1, { v: i }); addCol(cx + Math.cos(a) * q, cz + Math.sin(a) * q * .95, 1.5, 1.1, Math.atan2(-Math.cos(a), -Math.sin(a)), BASE, BASE + 2.6, 'prop'); } rowOf(b, 'z0', 'market'); rowOf(b, 'x1', 'market'); continue; }
    if (sp === 'fishmarket') { site('fishshop', '湿脚鱼铺', cx, b.z0 + 5, Math.PI); build(cx, cz, 66, 52, 11, Math.PI, 'fishhall', 'market', { name: '旧鱼市大棚' }); for (let i = 0; i < 9; i++) prop('stall', cx - 34 + i * 8.5, Z0 + 4, Math.PI, 1, { v: i + 3 }); continue; }
    if (sp === 'pondpark') { site('lake', '苇塘', cx, cz, 0); b.lake = { x: cx, z: cz, rx: 30, rz: 32 }; for (let i = 0; i < 40; i++) { const a = R() * 6.28, q = rr(1.2, 1.5); prop(R() < .3 ? 'palm' : 'tree', clamp(cx + Math.cos(a) * 32 * q, X0 + 2, X1 - 2), clamp(cz + Math.sin(a) * 33 * q, Z0 + 2, Z1 - 2), R() * 6.28, rr(.8, 1.3)); } continue; }
    if (sp === 'warehouse') { for (const s of [-1, 1]) build(cx + s * 22, cz, 36, 78, 12, 0, 'warehouse', 'port', { name: s < 0 ? '三号冷库' : '' }); site('coldstore', '三号冷库', cx - 22, Z1 + 1, 0); continue; }
    if (sp === 'yard' || sp === 'yard2') { b.yard = true; const nx = 3, nz = Math.floor(D / 9); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if ((j % 4) === 3) continue; const x = X0 + 14 + i * (W - 28) / (nx - 1), z = Z0 + 5 + j * 9, n = 1 + (R() * 3.6 | 0); for (let k = 0; k < n; k++) prop('container', x + rr(-.15, .15), z, Math.PI / 2, 1, { y: BASE + CURB + k * 2.6, v: (R() * 8) | 0 }); addCol(x, z, 6.05, 1.22, 0, BASE, BASE + CURB + n * 2.6, 'container'); } if (sp === 'yard') site('port' + (cx > 950 ? '' : '2'), '集装箱堆场', cx, b.z1 - 3, 0); continue; }
    if (sp === 'grandhotel') { site('hotel', '火烈鸟大饭店', b.x1 - 4, cz, Math.PI / 2); build(cx - 4, cz, 60, 34, 46, Math.PI / 2, 'grandhotel', 'beach', { name: '火烈鸟大饭店' }); prop('pool', cx + 19, cz - 26, 0); for (let i = -4; i < 5; i++) prop('palm', b.x1 - 6, cz + i * 9, 0, 1.2); continue; }
    fill(b);
  }
  // 沿一条边排一排房子
  function rowOf(b, side, dist) { const alongX = side[0] === 'z', a0 = (alongX ? b.x0 : b.z0) + SW, a1 = (alongX ? b.x1 : b.z1) - SW; const P = { market: [9, 15, 11, 14, 6, 13], beach: [16, 26, 17, 21, 10, 27], arts: [20, 34, 18, 24, 6, 10], port: [22, 34, 20, 26, 7, 12] }[dist]; let p = a0;
    while (p < a1 - 6) { let w = rr(P[0], P[1]); if (a1 - p - w < P[0]) w = a1 - p; const d = rr(P[2], P[3]), h = Math.round(rr(P[4], P[5]) / 3.4) * 3.4 + .8, m = p + w / 2; const [x, z, rot] = side === 'z0' ? [m, b.z0 + SW + d / 2, Math.PI] : side === 'z1' ? [m, b.z1 - SW - d / 2, 0] : side === 'x0' ? [b.x0 + SW + d / 2, m, -Math.PI / 2] : [b.x1 - SW - d / 2, m, Math.PI / 2];
      build(x, z, w - .3, d, h, rot, dist === 'beach' ? 'deco' : dist === 'arts' ? 'loft' : dist === 'port' ? 'warehouse' : 'rowhouse', b.district); p += w; } }
  function fill(b) { const X0 = b.x0 + SW, X1 = b.x1 - SW, Z0 = b.z0 + SW, Z1 = b.z1 - SW, W = X1 - X0, D = Z1 - Z0, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
    if (b.district === 'downtown') { const nx = W > 70 ? 2 : 1, nz = D > 70 ? 2 : 1, core = 1 - clamp(Math.hypot(cx - 905, cz + 60) / 260, 0, 1); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const w = W / nx - 5, d = D / nz - 5, x = X0 + W * (i + .5) / nx, z = Z0 + D * (j + .5) / nz; const h = 28 + core * 120 * rr(.45, 1.25) + rr(0, 22); const f = Math.abs(z - Z0) < Math.abs(z - Z1) ? Math.PI : 0; if (R() < .1) { prop('billboard', x, z, f, 1); for (let k = 0; k < 5; k++) parking.push({ x: x - w / 2 + 5 + k * 6, z, y: BASE + CURB, rot: 0 }); continue; } const s = Math.min(rr(.72, 1), 1); build(x, z, (w * s), (d * rr(.75, 1)), h, f, pick(['glass', 'glass', 'tower', 'tower', 'office']), 'downtown'); } return; }
    if (b.district === 'suburb') { for (const side of ['x0', 'x1']) { const n = Math.floor(D / 21); for (let i = 0; i < n; i++) { const z = Z0 + D * (i + .5) / n, s = side === 'x0' ? 1 : -1, x = (side === 'x0' ? X0 : X1) + s * 13, w = rr(11, 15), d = rr(8.5, 11); build(x, z, w, d, rr(4.2, 7.2), side === 'x0' ? -Math.PI / 2 : Math.PI / 2, 'house', 'suburb'); parking.push({ x: x - s * 9, z: z + D / n / 2 - 3, y: BASE + CURB, rot: s > 0 ? -Math.PI / 2 : Math.PI / 2 }); if (R() < .4) prop('pool', x + s * 12, z, 0, .8); prop(R() < .5 ? 'palm' : 'tree', x + s * rr(8, 11), z + rr(-7, 7), R() * 6, rr(.8, 1.2)); prop('mailbox', x - s * 11.5, z - 3, 0); } } return; }
    if (b.district === 'beach') { const thin = W < 58; if (thin) { rowOf(b, 'x1', 'beach'); if (W > 40) rowOf(b, 'x0', 'beach'); } else { rowOf(b, 'x0', 'beach'); rowOf(b, 'x1', 'beach'); } return; }
    if (b.district === 'arts') { rowOf(b, 'z0', 'arts'); rowOf(b, 'z1', 'arts'); for (let i = 0; i < 5; i++) parking.push({ x: X0 + 12 + i * 14, z: cz, y: BASE + CURB, rot: 0 }); return; }
    if (b.district === 'port') { rowOf(b, 'z0', 'port'); rowOf(b, 'z1', 'port'); return; }
    if (D > 60) { rowOf(b, 'z0', 'market'); rowOf(b, 'z1', 'market'); if (W > 60) for (const s of ['x0', 'x1']) { const bb = { ...b, z0: b.z0 + 15.5, z1: b.z1 - 15.5 }; rowOf(bb, s, 'market'); } } else rowOf(b, 'z0', 'market'); }

  // 星鱼岛豪宅
  site('mansion', '伯劳公馆', 1150, 2, 0); build(1150, -14, 30, 18, 9.5, 0, 'mansion', 'mansion', { name: '伯劳公馆', y: BASE }); prop('pool', 1150, -36, 0, 1.1); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; prop('palm', 1150 + Math.cos(a) * 30, 20 + Math.sin(a) * 47, 0, rr(.9, 1.2)); }
  // 沙滩与栈桥
  site('pier', '羽滩栈桥', 1400, 0, Math.PI / 2); site('beach', '羽滩', 1400, 90, Math.PI / 2); site('wheel', '摩天轮', 1520, 0, Math.PI / 2);
  for (let i = 0; i < 90; i++) { const x = rr(1396, 1420), z = rr(-400, 380); if (Math.abs(z) < 14) continue; prop('umbrella', x, z, R() * 6, 1, { v: (R() * 6) | 0 }); prop('lounger', x + 1.2, z + rr(-1.2, 1.2), Math.PI / 2 + rr(-.2, .2), 1, { v: (R() * 6) | 0 }); }
  for (let i = 0; i < 7; i++) { const z = -360 + i * 118; if (Math.abs(z) < 20) continue; prop('lifeguard', 1412, z, Math.PI / 2, 1, { v: i }); addCol(1412, z, 1.7, 1.7, 0, 0, 5, 'prop'); }
  for (let z = -410; z < 390; z += 13) { prop('palm', 1386 + rr(-1, 1), z + rr(-2, 2), R() * 6, rr(.95, 1.35)); }
  for (let i = 0; i < 3; i++) prop('volleyball', 1407, -230 + i * 190, 0);
  // 港口：岸吊、货轮、码头
  for (const x of [820, 900, 985]) { prop('crane', x, 462, 0, 1); for (const [a, c] of [[-8, -6], [8, -6], [-8, 6], [8, 6]]) addCol(x + a, 462 + c, .7, .7, 0, 0, 34, 'prop'); }
  prop('ship', 905, 502, Math.PI / 2, 1, { y: 0 }); const shipCol = addCol(905, 502, 62, 10, 0, -5, 7.5, 'ship');
  site('dock', '五号码头', 760, 468, 0); site('marina', '湾滨游艇码头', 1090, 70, Math.PI / 2); site('airport', '浮岛机场', 1030, 588, 0); site('heliport', '金喙塔停机坪', 1010, -119, 0, {});
  for (let i = 0; i < 6; i++) { moorings.push({ x: 1104, z: 22 + i * 16, rot: Math.PI / 2 }); } moorings.push({ x: 760, z: 492, rot: Math.PI / 2 }, { x: 1470, z: 24, rot: 0 }, { x: 488, z: -100, rot: 0 }, ...[['gullwing', 984, 603, Math.PI, 2.5, 0xf4f1e8], ['gullwing', 1004, 604, Math.PI + .06, 2.5, 0xe9b44c], ['swiftjet', 1076, 600, Math.PI, 2.5, 0xf5f5f2], ['billduck', 1178, 604.3, Math.PI / 2, 0, 0xf6c12f], ['balloon', 1396, -88, .6, 2.2], ['balloon', 968, 578, 2, 2.5], ['jetski', 1168, 603.4, Math.PI / 2, 0], ['jetski', 1106, 34, Math.PI / 2, 0], ['jetski', 1441, 16, 0, 0], ['jetski', 1446, 16, .1, 0]].map(([type, x, z, rot, y, color]) => ({ type, x, z, rot, y, color, far: 700 })));
  // 甲板类：水平平台（栈桥、码头、游艇泊位）
  const decks = [ { x: 1452, z: 0, hx: 58, hz: 5, y: 3.2, kind: 'wood', name: 'pier' }, { x: 1393.4, z: 0, hx: .6, hz: 5, y: 2.85, kind: 'step', name: 'step' }, { x: 1522, z: 0, hx: 18, hz: 20, y: 3.2, kind: 'wood', name: 'pierhead' }, { x: 1096, z: 62, hx: 8, hz: 1.4, y: 1.5, kind: 'wood', name: 'marina' }, { x: 1096, z: 94, hx: 8, hz: 1.4, y: 1.5, kind: 'wood', name: 'marina' }, { x: 1096, z: 30, hx: 8, hz: 1.4, y: 1.5, kind: 'wood', name: 'marina' },
    { x: 900, z: 640, hx: 262, hz: 18, y: 2.5, kind: 'apt', name: 'runway' }, { x: 1057, z: 593, hx: 103, hz: 29.2, y: 2.5, kind: 'apt', name: 'apron' }, { x: 1030, z: 520.5, hx: 5, hz: 44, y: 2.5, kind: 'apt', name: 'causeway' }, { x: 1161.2, z: 600, hx: 1.4, hz: 1.6, y: 2, kind: 'apt', name: 'seastep' }, { x: 1173, z: 600, hx: 11, hz: 1.6, y: 1.5, kind: 'wood', name: 'seadock' } ];
  prop('wheel', 1526, 0, 0, 1, { y: 3.2 }); addCol(1526, 0, 2.2, 5, 0, 0, 12, 'prop'); for (let i = 0; i < 5; i++) { prop('stall', 1420 + i * 18, 3.4, Math.PI, 1, { y: 3.2, v: i + 5 }); }
  // 街灯、行道树、红绿灯、街道家具
  for (const e of edges) { const A = nodes[e.a], B = nodes[e.b], rx = -e.dz, rz = e.dx, br = e.kind === 'bridge'; const m = br ? 3 : 14, step = br ? 24 : e.half > 6 ? 26 : 30; if (e.name === '跨海大桥' && B.x < 300) continue;
    for (let t = m, k = 0; t < e.len - m + 1; t += step, k++) for (const s of [-1, 1]) { if (!br && e.half < 6 && ((k + (s > 0)) & 1)) continue; const o = br ? e.half + .15 : e.half + .7, x = A.x + e.dx * t + rx * s * o, z = A.z + e.dz * t + rz * s * o; prop('lamp', x, z, Math.atan2(-rx * s, -rz * s), 1, br ? { y: lerp(e.y0, e.y1, t / e.len), bridge: true } : undefined); }
    if (br) continue; for (let t = 19; t < e.len - 14; t += rr(9, 15)) for (const s of [-1, 1]) { const o = e.half + 1.0, x = A.x + e.dx * t + rx * s * o, z = A.z + e.dz * t + rz * s * o, u = R(); if (heightAt(x, z) < BASE - .05) continue; const d = districtAt(x + rx * s * 6, z + rz * s * 6); const P = { beach: .75, downtown: .45, suburb: .4, market: .2, arts: .2 }[d] || .05;
      if (u < P) prop(d === 'suburb' && R() < .6 ? 'tree' : 'palm', x, z, R() * 6, rr(.75, 1.15)); else if (u < P + .16) prop(pick(['bin', 'hydrant', 'bench', 'newsbox', 'mailbox', 'busstop', 'bin']), x + rx * s * .3, z + rz * s * .3, Math.atan2(-rx * s, -rz * s)); } }
  for (const n of nodes) if (n.signal) for (const ei of n.edges) { const e = edges[ei], sg = e.a === n.id ? 1 : -1, dx = e.dx * sg, dz = e.dz * sg, o = n.half + 1.2; // 灯杆立在来车右前侧
    prop('signal', n.x + dx * o - dz * -(e.half + .8), n.z + dz * o + dx * -(e.half + .8), Math.atan2(dx, dz), 1, { node: n.id, axis: Math.abs(dx) > Math.abs(dz) ? 0 : 1 }); }
  // 沿街停车
  for (const e of edges) if (e.kind === 'st' && e.len > 60) { const A = nodes[e.a]; for (let t = 20; t < e.len - 18; t += 7.5) if (R() < .20) { const s = R() < .5 ? -1 : 1, o = e.half - 1.1; parking.push({ x: A.x + e.dx * t - e.dz * s * o, z: A.z + e.dz * t + e.dx * s * o, y: BASE, rot: s > 0 ? e.yaw : e.yaw + Math.PI, curb: true }); } }
  // 小道具碰撞（可撞飞的 breakable 由玩法处理，树/灯杆挡车）
  // 桥头的灯杆、树会落进相交道路的车道：剔除
  { const inRoad = p => edges.some(e => { const A = nodes[e.a], X = p.x - A.x, Z = p.z - A.z, t = X * e.dx + Z * e.dz; return t > -2 && t < e.len + 2 && Math.abs(-X * e.dz + Z * e.dx) < e.half - .2; }), T = new Set(['palm', 'tree', 'lamp', 'bin', 'hydrant', 'bench', 'newsbox', 'mailbox', 'busstop']); for (let i = props.length - 1; i >= 0; i--) if (T.has(props[i].type) && inRoad(props[i])) props.splice(i, 1); }
  for (const p of props) { const r = { palm: .22, tree: .28, lamp: .13, signal: .15, statue: .9, busstop: 0 }[p.type]; if (r) p.col = addCol(p.x, p.z, r, r, 0, p.y - 1, p.y + ({ palm: 7, tree: 4, statue: 4 }[p.type] || 6), 'pole', props.indexOf(p)).id; }
  // 桥栏
  for (const e of edges) if (e.kind === 'bridge') { const A = nodes[e.a], B = nodes[e.b]; for (const s of [-1, 1]) { // 护栏两端要让开相交的路，否则会横在大道中间
      const cut = n => { let m = .05; for (const q of edges) if (q !== e && (q.a === n || q.b === n) && Math.abs(q.dx * e.dz - q.dz * e.dx) > .5) m = Math.max(m, q.half + .3); return m; }, ca = cut(e.a), cb = cut(e.b), mid = (e.len + ca - cb) / 2, hl = (e.len - ca - cb) / 2; if (hl < .3) continue;
      const cx = A.x + e.dx * mid - e.dz * s * (e.half + .1), cz = A.z + e.dz * mid + e.dx * s * (e.half + .1); addCol(cx, cz, .12, hl, e.yaw, Math.min(e.y0, e.y1) - .4, Math.max(e.y0, e.y1) + .85, 'rail'); } }

  // ───────── 查询 ─────────
  function districtAt(x, z) { if (z > 482 && z < 662 && deckAt(x, z) !== null) return 'airport'; if (x < 330 && x > -330 && Math.abs(z) < 330) return 'island'; const d = landSD(x, z); if (d > 3) { if (x > 300 && x < 520 && Math.abs(z - 60) < 14) return 'bridge'; return x > 1080 && x < 1215 && Math.abs(z) < 460 ? 'bay' : 'sea'; } if (sdMansion(x, z) < 3) return 'mansion'; if (x > 1200) return 'beach'; if (x < 640 && z < -300) return z < -300 && x > 548 && z > -412 ? 'prison' : 'wetland'; return distOf(x, z); }
  const GC = 24, cg = new Map(), ck = (i, j) => i * 4096 + j; // 碰撞格
  for (const c of colliders) { const ex = Math.abs(c.c) * c.hx + Math.abs(c.s) * c.hz, ez = Math.abs(c.s) * c.hx + Math.abs(c.c) * c.hz; for (let i = Math.floor((c.x - ex) / GC); i <= Math.floor((c.x + ex) / GC); i++) for (let j = Math.floor((c.z - ez) / GC); j <= Math.floor((c.z + ez) / GC); j++) { const k = ck(i + 100, j + 100); (cg.get(k) || cg.set(k, []).get(k)).push(c); } }
  const seen = new Uint32Array(colliders.length + 4096); let stamp = 0;
  const hitL = { x: 0, z: 0 }, hitO = []; // 精确判断：圆里有没有碰撞体（near 只到格子）
  function hits(x, z, r) { for (const c of near(x, z, r, hitO)) { toLocal(c, x, z, hitL); const a = Math.max(0, Math.abs(hitL.x) - c.hx), b = Math.max(0, Math.abs(hitL.z) - c.hz); if (a * a + b * b < r * r) return true; } return false; }
  function near(x, z, rad, out = []) { out.length = 0; stamp++; for (let i = Math.floor((x - rad) / GC); i <= Math.floor((x + rad) / GC); i++) for (let j = Math.floor((z - rad) / GC); j <= Math.floor((z + rad) / GC); j++) { const l = cg.get(ck(i + 100, j + 100)); if (l) for (const c of l) if (!c.off && seen[c.id] !== stamp) { seen[c.id] = stamp; out.push(c); } } return out; }
  function addCollider(x, z, hx, hz, rot, y0, y1, kind, ref) { const c = addCol(x, z, hx, hz, rot, y0, y1, kind, ref), r = Math.hypot(hx, hz); for (let i = Math.floor((x - r) / GC); i <= Math.floor((x + r) / GC); i++) for (let j = Math.floor((z - r) / GC); j <= Math.floor((z + r) / GC); j++) { const k = ck(i + 100, j + 100); (cg.get(k) || cg.set(k, []).get(k)).push(c); } return c; }
  // 局部坐标：c 的 +X/+Z 轴。lx = 沿局部 X
  const toLocal = (c, x, z, o) => { const dx = x - c.x, dz = z - c.z; o.x = dx * c.c - dz * c.s; o.z = dx * c.s + dz * c.c; return o; };
  const lo = { x: 0, z: 0 }, tmp = [];
  // 桥面高度；不在桥上返回 null
  function deckAt(x, z) { let best = null; for (const e of brEdges) { const A = nodes[e.a], dx = x - A.x, dz = z - A.z, t = dx * e.dx + dz * e.dz; if (t < -.6 || t > e.len + .6) continue; if (Math.abs(-dx * e.dz + dz * e.dx) > e.half + .3) continue; const y = lerp(e.y0, e.y1, clamp(t / e.len, 0, 1)); if (best === null || y > best) best = y; } for (const d of decks) if (Math.abs(x - d.x) <= d.hx && Math.abs(z - d.z) <= d.hz && (best === null || d.y > best)) best = d.y; return best; }
  const brEdges = edges.filter(e => e.kind === 'bridge');
  // 站立面：不高于 y+step 的最高面。返回 { y, kind, col }
  const sf = { y: 0, kind: 'sea', col: null };
  function surfaceAt(x, y, z, step = .5, ext = null) { sf.y = groundY(x, z); sf.kind = sf.y < BASE - .3 ? 'sand' : inBlockGround(x, z) ? 'walk' : 'road'; sf.col = null; if (ext) { const h = ext(x, z); if (h > sf.y) { sf.y = h; sf.kind = 'dirt'; } }
    const dk = deckAt(x, z); if (dk !== null && dk <= y + step && dk > sf.y) { sf.y = dk; sf.kind = x > 1380 || x > 1086 && x < 1106 && z < 100 && z > 20 ? 'wood' : 'road'; }
    for (const c of near(x, z, .1, tmp)) { if (c.y1 > y + step || c.y1 <= sf.y) continue; toLocal(c, x, z, lo); if (Math.abs(lo.x) <= c.hx && Math.abs(lo.z) <= c.hz) { sf.y = c.y1; sf.kind = 'roof'; sf.col = c; } } return sf; }
  // 射线打静态盒：返回距离或 max。命中信息写入 hit
  const hit = { t: 0, nx: 0, ny: 0, nz: 0, col: null }, tr = [];
  function raycast(ox, oy, oz, dx, dy, dz, max) { hit.t = max; hit.col = null; const n = Math.max(1, Math.ceil(max / 20)); const done = new Set(); for (let k = 0; k <= n; k++) { const px = ox + dx * max * k / n, pz = oz + dz * max * k / n; if (Math.hypot(px - ox, pz - oz) > hit.t + 22) break; for (const c of near(px, pz, 12, tr)) { if (done.has(c.id)) continue; done.add(c.id); toLocal(c, ox, oz, lo); const lx = lo.x, lz = lo.z, ddx = dx * c.c - dz * c.s, ddz = dx * c.s + dz * c.c; let t0 = 0, t1 = hit.t, ax = -1, sg = 0; const slab = (o, d, a, b, i) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let q = (a - o) / d, w = (b - o) / d, s = -1; if (q > w) { const z = q; q = w; w = z; s = 1; } if (q > t0) { t0 = q; ax = i; sg = s; } t1 = Math.min(t1, w); return t0 <= t1; };
        if (slab(lx, ddx, -c.hx, c.hx, 0) && slab(oy, dy, c.y0, c.y1, 1) && slab(lz, ddz, -c.hz, c.hz, 2) && ax >= 0 && t0 < hit.t) { hit.t = t0; hit.col = c; const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0; hit.nx = nx * c.c + nz * c.s; hit.nz = -nx * c.s + nz * c.c; hit.ny = ax === 1 ? sg : 0; } } }
    if (dy < 0) { const t = (BASE - oy) / dy; if (t > 0 && t < hit.t && heightAt(ox + dx * t, oz + dz * t) >= BASE - .05) { hit.t = t; hit.col = null; hit.nx = hit.nz = 0; hit.ny = 1; } } return hit; }
  // 最近道路：{ e, t(沿 a→b 距离), side(右为正的横距), dist }
  const ne = { e: null, t: 0, side: 0, dist: 1e9 };
  function nearestEdge(x, z, noBridge) { ne.e = null; ne.dist = 1e9; for (const e of edges) { if (noBridge && e.kind === 'bridge') continue; const A = nodes[e.a], dx = x - A.x, dz = z - A.z, t = clamp(dx * e.dx + dz * e.dz, 0, e.len), d = Math.hypot(dx - e.dx * t, dz - e.dz * t); if (d < ne.dist) { ne.dist = d; ne.e = e; ne.t = t; ne.side = -dx * e.dz + dz * e.dx; } } return ne; }
  function path(from, to) { const D = new Float64Array(nodes.length).fill(1e18), P = new Int32Array(nodes.length).fill(-1), O = new Set([from]); D[from] = 0; while (O.size) { let u = -1, b = 1e18; for (const i of O) { const f = D[i] + Math.hypot(nodes[i].x - nodes[to].x, nodes[i].z - nodes[to].z); if (f < b) { b = f; u = i; } } if (u === to) break; O.delete(u); for (const ei of nodes[u].edges) { const e = edges[ei], v = e.a === u ? e.b : e.a, d = D[u] + e.len; if (d < D[v]) { D[v] = d; P[v] = u; O.add(v); } } } const r = []; for (let c = to; c !== -1; c = P[c]) r.push(c); return r.reverse(); }
  const nearestNode = (x, z) => { let b = 0, bd = 1e18; for (const n of nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = n.id; } } return b; };
  // 红绿灯：axis 0 = 东西向，1 = 南北向。返回 'g' | 'y' | 'r'
  const CYC = 22; const signal = (nodeId, axis, t) => { const p = (t + nodeId * 3.7) % CYC, q = axis ? p : (p + CYC / 2) % CYC; return q < CYC / 2 - 3 ? 'g' : q < CYC / 2 - .8 ? 'y' : 'r'; };
  for (const k in sites) { sites[k].y = Math.max(sites[k].y, deckAt(sites[k].x, sites[k].z) ?? -99); } sites.heliport.y = BASE + CURB + 26;
  return { nodes, edges, blocks, buildings, props, parking, moorings, colliders, decks, sites, BASE, CURB, SW, landSD, heightAt, groundY, districtAt, deckAt, surfaceAt, raycast, near, hits, addCollider, toLocal, nearestEdge, nearestNode, path, signal, shipCol, bounds: { x0: -480, x1: 1568, z0: -760, z1: 760 } };
}
