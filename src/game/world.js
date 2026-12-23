// 统一的世界查询：海岛（离地速度的地形与公路）+ 喙湾市（map）+ 海。站立面、碰撞、海面、射线。
import { clamp, lerp, smooth } from '../common.js';
export function createWorld({ map, terrain, track, ocean }) {
  if (terrain) { for (const [x, z, r] of terrain.trees) { const y = terrain.heightAt(x, z); map.addCollider(x, z, Math.min(r, .3), Math.min(r, .3), 0, y - 1, y + 6, 'pole', -1); }
    for (const [x, z, yaw, w, d, h] of terrain.solids || []) { const y = terrain.heightAt(x, z); map.addCollider(x, z, w / 2, d / 2, yaw, y - 3, y + h, 'building', -1); } }
  const isle = (x, z) => { let h = terrain ? terrain.heightAt(x, z) : -20; const n = track && track.nearest(x, z, 14); isle.road = false; if (n && n.dist < 4.2 && !track.isGap(n.s) && Math.abs(n.d) < 3.6) { const k = smooth(3.6, 2.5, Math.abs(n.d)); if (n.y > h - 1.5) { h = lerp(h, Math.max(n.y, h - .3), k); isle.road = k > .5; } } return h; };
  const lakes = map.blocks.filter(b => b.lake).map(b => b.lake), inLake = (x, z) => { for (const l of lakes) { const a = (x - l.x) / l.rx, b = (z - l.z) / l.rz, q = a * a + b * b; if (q < 1) return q; } return 2; };
  const ext = x => x < 345 && terrain ? isle : null;
  const out = { y: 0, kind: 'sea', col: null };
  const IN = y => y > 500 && api.room;
  function ground(x, y, z, step = .5) { if (IN(y)) { out.col = null; out.kind = 'floor'; api.room.ground(x, y, z, step, out); return out; } const s = map.surfaceAt(x, y, z, step, ext(x)); out.y = s.y; out.kind = s.kind === 'dirt' && isle.road ? 'road' : s.kind; out.col = s.col; if (y < 4) { const q = inLake(x, z); if (q < 1) { out.y = 2.3 - 1.5 * smooth(1, .55, q); out.kind = 'dirt'; } } return out; }
  const base = (x, z) => inLake(x, z) < 1 ? 2.3 - 1.5 * smooth(1, .55, inLake(x, z)) : x < 345 ? Math.max(isle(x, z), map.deckAt(x, z) ?? -99) : Math.max(map.groundY(x, z), map.deckAt(x, z) ?? -99);
  const sea = (x, z) => inLake(x, z) < 1 ? 2.28 : ocean ? ocean.heightAt(x, z) : 0;
  const normal = (x, y, z, o) => { const e = .35, a = ground(x + e, y, z, .8).y, b = ground(x - e, y, z, .8).y, c = ground(x, y, z + e, .8).y, d = ground(x, y, z - e, .8).y; return o.set(b - a, 2 * e, d - c).normalize(); };
  // 圆柱（半径 r，高 h）对静态盒：把 p 推出去，返回命中的法线（累加）
  const L = { x: 0, z: 0 }, list = [], res = { hit: false, nx: 0, nz: 0, col: null };
  function collide(p, r, h, step = .4) { res.hit = false; res.nx = res.nz = 0; res.col = null; if (IN(p.y)) { api.room.collide(p, r, h, step, res); return res; } for (const c of map.near(p.x, p.z, r + .3, list)) { if (c.y1 <= p.y + step || c.y0 >= p.y + h) continue; map.toLocal(c, p.x, p.z, L); const qx = clamp(L.x, -c.hx, c.hx), qz = clamp(L.z, -c.hz, c.hz); let dx = L.x - qx, dz = L.z - qz, d2 = dx * dx + dz * dz; if (d2 > r * r) continue; let nx, nz, dep;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; dep = r - d; } else { const ex = c.hx - Math.abs(L.x), ez = c.hz - Math.abs(L.z); if (ex < ez) { nx = Math.sign(L.x) || 1; nz = 0; dep = ex + r; } else { nx = 0; nz = Math.sign(L.z) || 1; dep = ez + r; } }
      const wx = nx * c.c + nz * c.s, wz = -nx * c.s + nz * c.c; p.x += wx * dep; p.z += wz * dep; res.hit = true; res.nx += wx; res.nz += wz; res.col = c; } if (res.hit) { const l = Math.hypot(res.nx, res.nz) || 1; res.nx /= l; res.nz /= l; } return res; }
  // 射线：静态盒 + 地形（步进）
  function ray(ox, oy, oz, dx, dy, dz, max) { if (IN(oy)) return api.room.ray(ox, oy, oz, dx, dy, dz, max); const h = map.raycast(ox, oy, oz, dx, dy, dz, max); if (ox < 360 || ox + dx * max < 345) { for (let t = .5; t < h.t; t += Math.max(.6, t * .06)) { const x = ox + dx * t, z = oz + dz * t; if (x < 345 && oy + dy * t < isle(x, z)) { h.t = t; h.col = null; h.nx = h.nz = 0; h.ny = 1; break; } } } return h; }
  // y≈600 是室内口袋（见 docs/EVOLUTION.md）；baseAt/seaAt 知道高度，室内外都能用
  const api = { room: null, baseAt: (x, z, y) => IN(y) ? api.room.y : base(x, z), seaAt: (x, z, y) => y > 500 ? -99 : sea(x, z), map, terrain, track, ocean, ground, base, sea, normal, collide, ray, isle, district: map.districtAt, deep: (x, z) => sea(x, z) - base(x, z) }; return api;
}
