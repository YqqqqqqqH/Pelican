// node dev/shot.mjs <页面路径> <输出前缀> "<js 表达式1>" "<js 表达式2>" ...   可选 --size=1280x720 --wait=ms
// 页面准备好后要设 window.__ready = true。每个表达式在页面里 await 执行后截一张图：<前缀>-0.png, -1.png …
// 表达式若返回非 undefined 值会打印出来。控制台错误会打印。
import { chromium } from 'playwright-core';
const a = process.argv.slice(2), opt = {}; const pos = a.filter(x => { const m = /^--(\w+)=(.*)$/.exec(x); if (m) opt[m[1]] = m[2]; return !m; });
const [page, out, ...ex] = pos, [w, h] = (opt.size || '1280x720').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: w, height: h } });
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' || opt.log) console.log('[' + m.type() + ']', m.text().slice(0, 1500)); });
p.on('pageerror', e => console.log('[pageerror]', e.message, (e.stack || '').split('\n')[1] || ''));
await p.goto('http://127.0.0.1:' + (opt.port || 5178) + '/' + page.replace(/^\//, ''));
try { await p.waitForFunction('window.__ready===true', null, { timeout: +(opt.timeout || 90000) }); } catch { console.log('!! __ready timeout'); }
let i = 0; for (const e of ex.length ? ex : ['undefined']) { try { const v = await p.evaluate(`(async()=>{return (${e})})()`); if (v !== undefined && v !== null) console.log(i, JSON.stringify(v)); } catch (err) { console.log('eval err', err.message.slice(0, 400)); }
  await p.waitForTimeout(+(opt.wait || 150)); await p.screenshot({ path: `${out}-${i}.png` }); i++; }
await b.close();
