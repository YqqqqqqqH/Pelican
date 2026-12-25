// 马拉斯盐田总图：山沟收口处的一面凹坡，盐泉在坡顶，池子顺等高线一排排往下。以沟底为心的极坐标 (r 排的位置, a 方位角)；地形补丁与池子共用。
import { smooth } from '../common.js';
const S = Math.sin;
export const FAN = { x: 715, z: -215, a0: -1.42, a1: .72, sx: 770, sz: -238, sr: 6.6, gaps: [[-.396, .85], [.33, .7]] };
const sc = a => 1 - .36 * smooth(-.3, -1.2, a) - .14 * smooth(.15, .7, a); // 北坡陡，排挤得密
export const fanW = (r, a) => (3.8 * S(a * 4.3 + r * .034) + 1.7 * S(a * 10.3 - r * .055 + 1)) * smooth(8, 40, r);
export const fanR = (r, a) => r * sc(a) + fanW(r, a), rowY = r => 399.2 + .15 * r + .0009 * r * r;
// 到盐田边缘还有几米（负=在外面）
export const fanEdge = (r, a) => { const w = 4 * S(r * .11) + 2.4 * S(r * .27 + 1), R = r * sc(a); return Math.min(103 + 9 * S(a * 5) + 5 * S(a * 11 + 2) - r, (a - FAN.a0) * R + w, (FAN.a1 - a) * R + w * .8, r - 17 - 3 * S(a * 6)); };
export const siteR = 59.3, siteY = rowY(siteR) - .1;
export function fanY(x, z) { const dx = x - FAN.x, dz = z - FAN.z, d = Math.hypot(dx, dz), a = Math.atan2(dz, dx), ca = Math.min(1.3, Math.max(-1.9, a)); let r = d / sc(ca); r = (d - fanW(r, ca)) / sc(ca); const e = fanEdge(r, ca), w = a > 1.6 || a < -2.3 ? 0 : smooth(-24, 0, e); let y = rowY(Math.min(122, r)) - 1.05; const q = Math.hypot(x - FAN.sx, z - FAN.sz); y += (siteY - .5 - y) * (1 - smooth(FAN.sr + 1, FAN.sr + 6, q)); return [y, w]; }
