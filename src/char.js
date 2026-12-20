/* =====================================================================
   char.js — 鹈鹕杀手的 JS 侧。骨架和光圈参数与 pelican.glsl v3 一致。
   叠加层 HUD 对准义眼、镜头对焦、相机推入义眼时用。
   ---------------------------------------------------------------------
   PEL.pose({nod, headPitch, headYaw, lean, crouch, ride, sit})   只需影响头部位置的字段，其余忽略（默认全 0）
   PEL.SIGNATURE = {nod:1, lean:.12}（标志站姿，对应 GLSL pelSignature）；PEL.LOOKUP = {nod:.1, lean:.08}（pelLookUp）
   PEL.eye(ps) / PEL.beakTip(ps) / PEL.head(ps) / PEL.hat(ps) / PEL.pouch(ps)  → 局部坐标 [x,y,z]（脚底 y=0，面朝 +z）
   PEL.eyeAxis(ps)   义眼朝外的单位方向（局部）；PEL.eyeFrame(ps) → {c, x, y, z}（与 GLSL pelEyeFrame 相同：z 朝外）
   PEL.toWorld(l, pos, yaw)  局部 → 世界（GLSL 侧写法：lp = w - pos; lp.xz *= rot(yaw);）   PEL.dirToWorld(v, yaw)
   PEL.IRIS_SEAM0 = 叶缝 0 相对于 irisRot 的偏角（20°）。孔边起角为 irisRot + PEL.IRIS_SEAM0，见 S03b.js。
   P7Close(t) 返回 S03 两段共用的相机、头部姿态、眼心和距离。t 为整镜内时间 0..12。
   PHRASES.PEL_TAG = 义眼刻度环刻字「司辰·回收单元P-07」（GLSL 宏 T_PEL_TAG）
   ===================================================================== */
Object.assign(PHRASES, { PEL_TAG: '司辰·回收单元P-07' });
const PEL = {
  IRIS_SEAM0: Math.PI / 9,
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

// 两个程序共用同一条轨道。全身在桥下坐标中绕 y 转动，微距继承同一眼心、朝向和焦距。
const P7_YAW = 1.04;
function P7Close(t) {
  const lift = sstep(5, 5.56, t), u = sstep(5.22, 7.5, t), lock = sstep(8.1, 11, t);
  const pose = PEL.pose({ nod: lerp(1, .1, lift) + .012 * sin(3*t) * (1-lift), lean: lerp(.12, .08, lift) });
  const f = PEL.eyeFrame(pose), world = v => PEL.dirToWorld(v, P7_YAW);
  const eye = world(f.c), ex = world(f.x), axis = world(f.z);
  const offset = .08749 * (1-lock);
  const dir = vnorm(vadd(axis, vmul(ex, offset)));
  const wide = [-.68 + .095 * min(t,5.22), .305, 10.42 - .6 * min(t,5.22)];
  const push = sstep(5.23, 6.85, t);
  const d = exp(lerp(log(vlen(vsub(wide,eye))), log(.183), u)) - .016 * lock;
  const pos = vadd(eye, vmul(vnorm(vlerp(vnorm(vsub(wide,eye)), dir, push)), d));
  const aim = vlerp([-.66, .60-.524*sstep(2.55,4.93,t), 0], eye, sstep(5.18,6.08,t));
  const drift = vmul(shake(t,.009,.86),1-push);
  const lens = 50-11*sstep(1,5,t)+61*sstep(5.7,6.94,t);
  // 读委托时向右轻摇，为清晰副本留空间。11 秒回到眼轴并锁死。
  const pan = sstep(7,7.82,t)*(1-sstep(10.74,11,t));
  const cam = { pos:vadd(pos,drift), tar:vadd(vadd(aim,vmul(drift,.36)),vmul(ex,d*.061*pan)), lens,
    roll: atan2(-ex[1], ex[0]) * sstep(6.05,7.45,t) };
  return {cam, pose, eye, d};
}

