import { chromium } from 'playwright-core'; import fs from 'fs';
const [, , pre, jf] = process.argv; const jobs = JSON.parse(fs.readFileSync(jf));
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_high_performance_gpu'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.text().slice(0, 600)));
await p.goto('http://127.0.0.1:5178/index.html?test=1'); await p.waitForFunction('window.__ready===true', null, { timeout: 60000 }); await p.addStyleTag({ content: '#load{display:none!important}' });
await p.evaluate(() => { document.body.className = 'ready clean'; const S = __sim; window.S = S; window.L = (...a) => { S.look(...a); S.look(...a); S.look(...a); }; window.D = (n, u) => { S.shot(n, u); return S.frame(3); };
 window.fly = T => { S.go(1440, 11, 0); let g = 0; while (!(S.track.wrap(S.r.s) < 700 && S.track.wrap(S.r.s) >= T) && g++ < 4000) S.run(1 / 60); return [S.r.y, S.r.v]; };
 // 颈部中线到把套线段的最近距离
 window.gripGap = () => { const m = S.pel._materials[1], d = (S.pel.__fd ||= S.pel.frameData); const B = S.pel.BIKE, st = S.r.steer, ca = Math.cos(st), sa = Math.sin(st), out = []; for (const sd of [1, -1]) { let best = 9; for (let q = -5; q <= 5; q++) { const g = S.pel.gripPoint(sd, q * .01); for (let i = S.pel.NB; i < S.pel.NB + S.pel.NN; i++) { best = Math.min(best, Math.hypot(d[i * 16] - g.x, d[i * 16 + 1] - g.y, d[i * 16 + 2] - g.z)); } } out.push(+best.toFixed(3)); } return out; }; });
for (const [n, e] of jobs) { try { const v = await p.evaluate(`(async()=>{${e}})()`); if (v != null) console.log(n, JSON.stringify(v)); } catch (x) { console.log(n, 'EVAL', x.message.slice(0, 300)); } if (n[0] !== '_') await p.screenshot({ path: `shots/${pre}-${n}.jpg`, type: 'jpeg', quality: 92 }); }
await b.close();
