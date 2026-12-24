import { world, net, open, street } from './roads_dup.mjs';
const T = [], tm = (n, f) => { const t = performance.now(); f(); T.push([performance.now() - t, n]); };
tm('malecon', () => open.ensure(-2600, 9000, -2600, 9000)); for (const s of net.spaces) tm('space ' + s.id + ' ' + s.style + ' ' + (s.x | 0) + ',' + (s.z | 0) + ' area ' + (s.area | 0), () => open.design(s));
for (const c of net.chains) { const p = net.at(c, c.len / 2, {}); tm('chain ' + c.name + ' ' + c.kind + ' ' + (p.x | 0) + ',' + (p.z | 0), () => street.ensure(p.x, p.z, p.x, p.z)); }
T.sort((a, b) => b[0] - a[0]); for (const t of T.slice(0, 9)) console.log(t[0].toFixed(1), t[1]); console.log('合计', T.reduce((a, b) => a + b[0], 0).toFixed(0));
