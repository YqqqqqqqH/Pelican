import { vn } from './lib.mjs';
export const lakeQ = (l, x, z) => { const c = Math.cos(l.rot), s = Math.sin(l.rot), a = ((x - l.x) * c + (z - l.z) * s) / l.rx, b = (-(x - l.x) * s + (z - l.z) * c) / l.rz, w = 1 + .16 * vn(Math.atan2(b, a) * 1.6 + 9, l.x * .01, 3) + .07 * vn(x / 46, z / 46, 8); return Math.hypot(a, b) / w; };
