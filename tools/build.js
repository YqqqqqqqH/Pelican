#!/usr/bin/env node
/* 构建：把 src/ 下的所有片段内联成一个独立的 HTML 文件。
   用法：node tools/build.js [--only S01,S02] [--out dist/xxx.html]
   - 镜头文件：src/shots/<ID>.js（文件名即镜头 ID，按 src/order.json 的顺序；没有 order.json 时按文件名排序）
   - --only 只打包指定镜头（并行开发时用，互不干扰） */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SRC = path.join(ROOT, 'src');
const args = process.argv.slice(2); const opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
const rd = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const exists = f => fs.existsSync(path.join(SRC, f));

let order = exists('order.json') ? JSON.parse(rd('order.json')) : fs.readdirSync(path.join(SRC, 'shots')).filter(f => f.endsWith('.js') && !f.startsWith('_')).map(f => f.replace(/\.js$/, '')).sort();
if (opt.only) { const want = opt.only.split(','); order = want; }
// 子镜头：S05 可以拆成 S05a.js、S05b.js…（按字母顺序依次播放）。order.json / --only 里写 S05 即可
const shotFiles = fs.readdirSync(path.join(SRC, 'shots'));
const subs = id => shotFiles.filter(f => new RegExp('^' + id + '[a-z]\\.js$').test(f)).map(f => f.replace(/\.js$/, '')).sort();
const missing = order.filter(id => !exists(`shots/${id}.js`) && !subs(id).length);
order = order.flatMap(id => exists(`shots/${id}.js`) ? [id] : subs(id));
if (missing.length) { console.error('缺少镜头文件：' + missing.join(', ')); process.exit(1); }
const meta = exists('meta.json') ? JSON.parse(rd('meta.json')) : { title: 'Pelican', title_cn: '鹈鹕', title_en: 'PELICAN', tagline: '' };

const lib = (rd('lib.glsl') + '\n' + rd('pelican.glsl') + '\n' + (exists('world.glsl') ? rd('world.glsl') : '')).replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const parts = [
  rd('00_head.js'),
  rd('90_gl.js'),
  'LIB_SRC = `' + lib + '`;',
  exists('world.js') ? rd('world.js') : '',     // 世界代理维护的共享 JS（龙脊常量、相机路径、车流公式）
  exists('char.js') ? rd('char.js') : '',       // 角色代理维护的共享 JS（姿态关键帧等）
  ...order.map(id => `/* ===== shot ${id} ===== */\n` + rd(`shots/${id}.js`)),
  exists('95_audio.js') ? rd('95_audio.js') : '',
  rd('91_main.js'),
  rd('92_app.js'),
];
let script = parts.join('\n;\n').replace(/<\/script/gi, '<\\/script');
let html = rd('template.html')
  .replace('/*TITLE*/', meta.title).replace('/*TITLE_CN*/', meta.title_cn).replace('/*TITLE_EN*/', meta.title_en).replace('/*TAGLINE*/', meta.tagline || '')
  .replace('/*SCRIPT*/', () => script);
const out = path.resolve(ROOT, opt.out || 'dist/index.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
// 语法检查
try { new Function(script); } catch (e) { console.error('JS 语法错误：' + e.message); process.exit(2); }
console.log(`OK ${path.relative(ROOT, out)}  镜头: ${order.join(',')}  ${(html.length / 1024).toFixed(1)} KB`);
