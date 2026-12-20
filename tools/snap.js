#!/usr/bin/env node
/* 无头截图（Chrome + SwiftShader 软件 WebGL2）。
   用法：
     node tools/snap.js <html> "sheet=S03@1,S03@4,S04@2" <out.png> [--cw 640 --ch 360 --cols 3]
     node tools/snap.js <html> "still=S03@2.5" <out.png> [--w 1280 --h 720]
   控制台中的着色器编译错误会打印到 stdout。截图本身也会显示红色错误面板。 */
const { execFile } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const [, , html, query, outPng, ...rest] = process.argv;
if (!html || !query || !outPng) { console.log('用法见文件头注释'); process.exit(1); }
const opt = {}; for (let i = 0; i < rest.length; i++) if (rest[i] !== '--gpu') { opt[rest[i].replace(/^--/, '')] = rest[i + 1]; i++; }
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
let W, H, q = query;
if (query.startsWith('sheet=')) {
  const n = query.slice(6).split(',').filter(Boolean).length;
  const cw = +(opt.cw || 640), ch = +(opt.ch || 360), cols = +(opt.cols || Math.min(n, 3));
  W = cols * cw; H = Math.ceil(n / cols) * (ch + 22);
  q += `&cw=${cw}&ch=${ch}&cols=${cols}`;
} else { W = +(opt.w || 1280); H = +(opt.h || 720); q += `&w=${W}&h=${H}`; }
if (opt.px) q += `&px=${opt.px}`;
const url = 'file:///' + path.resolve(html).replace(/\\/g, '/') + '?' + q;
const TMPROOT = path.resolve(__dirname, '..', 'out', '.chrome-tmp'); fs.mkdirSync(TMPROOT, { recursive: true });   // 放在项目内：沙箱环境（如 Codex workspace-write）只允许写工作区
const udd = fs.mkdtempSync(path.join(TMPROOT, 'snap-'));
const GPU = rest.includes('--gpu');   // --gpu：用本机真实显卡（Intel 核显，ANGLE D3D11）——测真实性能和编译时间
const flags = ['--headless=new', '--disable-gpu-sandbox', ...(GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--hide-scrollbars', '--no-first-run',
  '--enable-logging=stderr', '--v=0', `--user-data-dir=${udd}`, `--window-size=${W},${H}`, '--virtual-time-budget=4000', `--screenshot=${path.resolve(outPng)}`, url];
const t0 = Date.now();
execFile(CHROME, flags, { timeout: +(opt.timeout || 300000), maxBuffer: 64 << 20 }, (err, stdout, stderr) => {
  const lines = (stderr || '').split(/\r?\n/).filter(l => /CONSOLE/.test(l) && !/DevTools|Autofill|GPU stall/.test(l));
  for (const l of lines) console.log(l.replace(/^.*?CONSOLE[^\]]*\]\s*/, '[console] ').slice(0, 2000));
  try { fs.rmSync(udd, { recursive: true, force: true }); } catch (e) { }
  if (err && !fs.existsSync(outPng)) { console.log('截图失败：' + err.message); process.exit(1); }
  console.log(`截图完成 ${outPng}  (${W}×${H}, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
});
