// 马丘比丘总图：中轴线 x=AX(z)，u=到中轴的东西距离，v=z。台带由若干条南北向的线分开，按段给标高；地形补丁和建筑共用这一份。
import { clamp, lerp, smooth } from '../common.js';
export const AX = v => 3214 + 7 * Math.sin((v + 700) / 62), AXD = v => 7 / 62 * Math.cos((v + 700) / 62), H = 2.5;
// 线的基准位置与台带标高（相对本段底标高）：西坡四层台、中央广场、东区大台、东坡四层窄台
export const LN = [-77.5, -73.8, -70, -54, -40, -27, -15, 15, 43, 55, 66, 72, 77.5], LV = [5.2, 8.2, 11, 8.2, 5.5, 2.7, 0, 2.3, -.5, -3.2, -6, -8.5];
export const lineU = (i, v) => LN[i] + (i > 4 && i < 9 ? .5 : 1.1) * Math.sin(v / 17 + i * 2.1) * (i === 0 || i === 12 ? 1.4 : 1);
// 每条带的南北起止（北端逐层收进去）
const VR = [[-768, -648], [-776, -648], [-786, -648], [-797, -648], [-801, -648], [-803, -648], [-803, -648], [-801, -648], [-792, -648], [-780, -648], [-770, -648], [-760, -648]];
const BASE = [[-803, 482.4], [-745, 484.2], [-698, 486]];
export const baseY = v => { let b = 482.4; for (const [a, y] of BASE) if (v >= a) b = y; return b; };
export const level = (i, v) => i < 0 || i > 11 || v < VR[i][0] || v > VR[i][1] ? null : baseY(v) + LV[i];
// 横贯台带的石阶：[v0, v1, 起线, 止线]，每过一条线就在上层台里切一道连续踏步
export const STAIRS = [[-650.6, -648, 2, 12], [-741, -738.6, 2, 6], [-772, -769.8, 3, 6], [-706, -703.8, 7, 11]];
export const cuts = () => { const s = new Set([-648]); for (const r of VR) s.add(r[0]); for (const b of BASE) s.add(b[0]); for (const t of STAIRS) { s.add(t[0]); s.add(t[1]); } return [...s].sort((a, b) => a - b); };
// 某段的线与标高：[{u:(v)=>u}], Y[k] 为第 k 条带
export function section(v0, v1) { const m = (v0 + v1) / 2, st = STAIRS.find(t => m > t[0] && m < t[1]), U = [], Y = []; for (let i = 0; i <= 12; i++) { const a = level(i - 1, m), b = level(i, m); if (a === null && b === null) continue; const f = v => lineU(i, v); if (st && i >= st[2] && i <= st[3] && a !== null && b !== null && Math.abs(a - b) > .4) { const n = Math.round(Math.abs(b - a) / .225), up = b > a ? 1 : -1; const run = .3; /* 踏步切进高的一侧 */ if (up > 0) for (let k = 0; k < n; k++) { U.push(v => f(v) + k * run); Y.push([a + (b - a) * (k + 1) / n, k < n - 1 ? 1 : 0, i]); } else { for (let k = n - 1; k >= 0; k--) { U.push(v => f(v) - k * run); Y.push([b + (a - b) * k / n, k ? 1 : 0, i]); } } } else { U.push(f); if (b !== null) Y.push([b, 0, i]); else Y.push([null, 0, i]); } } if (Y.length === U.length) Y.pop(); return { U, Y, st, m }; }
export const cityY = (u, v) => { if (v < -803 || v > -648) return null; for (let i = 0; i < 12; i++) if (u >= lineU(i, v) && u < lineU(i + 1, v)) return level(i, v); return null; };
// 农业梯田：北缘接城的断面，往南展开成一面坡
const PN = [[-80, 500], [-72, 498.5], [-62, 496], [-47, 493.4], [-33, 490.8], [-21, 488.4], [0, 486.6], [30, 486.4], [48, 484.6], [60, 482], [72, 478.5], [84, 475]], PS = [[-80, 552], [-40, 530], [0, 507], [40, 487], [84, 466]];
const pw = (P, u) => { if (u <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (u < P[i][0]) return lerp(P[i - 1][1], P[i][1], (u - P[i - 1][0]) / (P[i][0] - P[i - 1][0])); return P.at(-1)[1]; };
export const AG = { v0: -643.4, v1: -524 };
export const agField = (x, z) => { const u = x - AX(Math.min(z, -600)), t = clamp((z - AG.v0) / (AG.v1 - AG.v0), 0, 1), k = Math.pow(t, .85); return lerp(pw(PN, u), pw(PS, u), k) + 1.1 * Math.sin(z / 13 + u / 26) * smooth(0, .25, t) + .5 * Math.sin(u / 9 + z / 21) * smooth(0, .2, t); };
export const agMask = (x, z) => { const u = x - AX(Math.min(z, -600)), w = 3 * Math.sin(z / 11) + 2 * Math.sin(z / 5 + 2), q = 4 * Math.sin(u / 13) + 2 * Math.sin(u / 5); return Math.min(u + 74 + w, 82 - u + w, z - AG.v0 + .01, AG.v1 + q - z) / 10; };
export const agSurf = (x, z) => (Math.floor(agField(x, z) / H) + 1) * H;
