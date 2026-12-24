// 拍车助手：V.car(型号, {a 角度, d 距离, h 机位高, ty 看点高, hour, boat, ...spawn})
const G = window.G, base = { x: -2300, z: -1500 }; let cur = null, cu = G.cam.update;
const tick = () => new Promise(r => setTimeout(r, 6));
window.V = {
  async at(x, z, h = 10) { base.x = x; base.z = z; await G.look(x, z, 0, { h }); G.player.body.group.visible = false; G.player.god = true; },
  async car(t, o = {}) { if (!V.ok) { await V.at(base.x, base.z, o.hour ?? 10); V.ok = 1; } if (o.hour !== undefined) G.hour = o.hour; if (cur) G.garage.remove(cur); const g = G.garage; g.fleet.now(t, o.lod ?? 0); const y = o.y ?? G.world.ground(base.x, 4000, base.z + 14, 1).y; cur = g.spawn(t, base.x, y, base.z + 14, 0, { seed: 5, ...o }); Object.assign(cur, { fixed: true, keep: true, manned: !o.empty, pax: o.pax ?? .85, cob: 1, cargo: o.cargo ?? true, lit: 1, noTake: true, steer: o.steer ?? 0 }, o.set); return V.view(cur, o); },
  async view(v, o = {}) { const L = v.spec.size[2], d = o.d ?? L * 1.05 + 1.2, a = o.a ?? .7; G.cam.update = () => { const c = G.camera; c.position.set(v.x + Math.sin(v.yaw + a) * d + (o.ox || 0), v.y + (o.h ?? 1.6), v.z + Math.cos(v.yaw + a) * d); c.lookAt(v.x + Math.sin(v.yaw) * (o.oz || 0), v.y + (o.ty ?? v.spec.size[1] * .45), v.z + Math.cos(v.yaw) * (o.oz || 0)); c.updateMatrixWorld(); G.cam.focus = d; }; for (let i = 0; i < (o.n || 14); i++) { G.frame(1 / 60); await tick(); } return v.type; },
  async free(px, py, pz, tx, ty, tz, n = 14) { G.cam.update = () => { const c = G.camera; c.position.set(px, py, pz); c.lookAt(tx, ty, tz); c.updateMatrixWorld(); G.cam.focus = Math.hypot(px - tx, pz - tz); }; for (let i = 0; i < n; i++) { G.frame(1 / 60); await tick(); } }, back() { G.cam.update = cu; }, get cur() { return cur; }
};
// 找一辆在跑的车跟拍；V.ov：街角俯拍；V.sum：交通摘要
V.near = (t, f) => G.vehicles.filter(v => (!t || t.split('|').includes(v.type)) && (!f || f(v))).sort((a, b) => Math.hypot(a.x - G.player.pos.x, a.z - G.player.pos.z) - Math.hypot(b.x - G.player.pos.x, b.z - G.player.pos.z))[0];
V.go = async (x, z, h, s = 6, yaw = 0) => { V.back(); await G.look(x, z, yaw, { h }); G.player.god = true; G.run(s); G.player.body.group.visible = false; return V.sum(); };
V.follow = async (t, o = {}) => { const v = V.near(t, o.f || (v => v.ai && v.speed > 1)); if (!v) return 'none'; G.garage.fleet.now(v.type, 0); await V.view(v, o); return v.type + ' ' + v.speed.toFixed(1); };
V.ov = async (d = 40, h = 25, a = .6) => { const e = G.world.nearestEdge(G.player.pos.x, G.player.pos.z), p = G.player.pos; await V.free(p.x + Math.sin(a) * d, p.y + h, p.z + Math.cos(a) * d, p.x, p.y, p.z); return V.sum(); };
V.sum = () => { const c = {}; for (const a of G.traffic?.agents || []) c[a.v.type] = (c[a.v.type] || 0) + 1; return JSON.stringify([G.world.districtAt(G.player.pos.x, G.player.pos.z), c, 'park ' + G.vehicles.filter(v => v.slot).length, 'boat ' + G.vehicles.filter(v => v.def.boat).length]); };
