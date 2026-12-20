/* =====================================================================
   char.js — 鹈鹕杀手的 JS 侧（由「角色」代理维护，其他镜头只读）。与 pelican.glsl v3 数值完全一致。
   叠加层 HUD 对准义眼、镜头对焦、相机推入义眼时用。
   ---------------------------------------------------------------------
   PEL.pose({nod, headPitch, headYaw, lean, crouch, ride, sit})   只需影响头部位置的字段，其余忽略（默认全 0）
   PEL.SIGNATURE = {nod:1, lean:.12}（标志站姿，对应 GLSL pelSignature）；PEL.LOOKUP = {nod:.1, lean:.08}（pelLookUp）
   PEL.eye(ps) / PEL.beakTip(ps) / PEL.head(ps) / PEL.hat(ps) / PEL.pouch(ps)  → 局部坐标 [x,y,z]（脚底 y=0，面朝 +z）
   PEL.eyeAxis(ps)   义眼朝外的单位方向（局部）；PEL.eyeFrame(ps) → {c, x, y, z}（与 GLSL pelEyeFrame 相同：z 朝外）
   PEL.toWorld(l, pos, yaw)  局部 → 世界（GLSL 侧写法：lp = w - pos; lp.xz *= rot(yaw);）   PEL.dirToWorld(v, yaw)
   PEL.IRIS_SEAM0 = 叶缝 0 在眼局部 xy 平面的角度 = irisRot + 20°（S03 末帧对齐 S04 匝道用，见 S03b.js）
   PHRASES.PEL_TAG = 义眼刻度环刻字「司辰·回收单元P-07」（GLSL 宏 T_PEL_TAG）
   ===================================================================== */
Object.assign(PHRASES, { PEL_TAG: '司辰·回收单元P-07' });
const PEL = {
  SIGNATURE: { nod: 1, lean: .12 }, LOOKUP: { nod: .1, lean: .08 }, HAT_FOLLOW: .45,
  pose(o = {}) { return Object.assign({ headYaw: 0, headPitch: 0, crouch: 0, nod: 0, lean: 0, ride: 0, sit: 0 }, o); },
  _r(v, i, j, a) { const c = Math.cos(a), s = Math.sin(a), x = v[i], y = v[j]; v[i] = x * c + y * s; v[j] = -x * s + y * c; },   // 等价 GLSL v.ij *= rot(a)
  root(ps) { return [0, -ps.crouch * .18 * (1 - ps.ride) + ps.ride * .3 - (ps.sit || 0) * .03, -ps.ride * .24]; },
  leanA(ps) { return ps.lean + ps.ride * .8; },
  neckTop(ps) { const pt = ps.headPitch; return [0, .38 - Math.max(pt, 0) * .06 - ps.ride * .11, .07 + pt * .07 + ps.ride * .12]; },
  headDirU(ps, v) { v = v.slice(); PEL._r(v, 1, 2, -ps.nod); PEL._r(v, 1, 2, ps.headPitch * .9); PEL._r(v, 0, 2, -ps.headYaw); return v; },
  headToUpper(ps, h) {
    const N = [0, -.03, -.06]; let v = vsub(h, N); PEL._r(v, 1, 2, -ps.nod); v = vadd(v, N);
    PEL._r(v, 1, 2, ps.headPitch * .9); PEL._r(v, 0, 2, -ps.headYaw);
    return vadd(vadd(v, [0, 1.04, .02]), PEL.neckTop(ps));
  },
  fromUpper(ps, q) { const v = vsub(q, [0, .45, 0]); PEL._r(v, 1, 2, -PEL.leanA(ps)); return vadd(vadd(v, [0, .45, 0]), PEL.root(ps)); },
  headToBody(ps, h) { return PEL.fromUpper(ps, PEL.headToUpper(ps, h)); },
  headDir(ps, v) { v = PEL.headDirU(ps, v); PEL._r(v, 1, 2, -PEL.leanA(ps)); return v; },
  EYE_C: [.054, .02, .048],
  eyeBasisH() { const z = vnorm([.86, .1, .5]), x = vnorm(vcross([0, 1, 0], z)); return { x, y: vcross(z, x), z }; },
  eye(ps) { return PEL.headToBody(ps, PEL.EYE_C); },
  eyeAxis(ps) { return vnorm(PEL.headDir(ps, PEL.eyeBasisH().z)); },
  eyeFrame(ps) { const B = PEL.eyeBasisH(); return { c: PEL.eye(ps), x: PEL.headDir(ps, B.x), y: PEL.headDir(ps, B.y), z: PEL.headDir(ps, B.z) }; },
  beakTip(ps) { return PEL.headToBody(ps, [0, -.083, .5]); },
  head(ps) { return PEL.headToBody(ps, [0, 0, 0]); },
  hat(ps) { return PEL.headToBody(Object.assign({}, ps, { nod: ps.nod * PEL.HAT_FOLLOW }), [0, .058, -.012]); },
  pouch(ps) { return PEL.headToBody(ps, [0, -.11, .25]); },
  dirToWorld(v, yaw = 0) { v = v.slice(); PEL._r(v, 0, 2, -yaw); return v; },
  toWorld(l, pos, yaw = 0) { return vadd(pos, PEL.dirToWorld(l, yaw)); },
};

