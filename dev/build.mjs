// 打成一个可直接双击打开的 index 单文件：dist/index.html
import { build } from 'esbuild'; import fs from 'node:fs';
const o = await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', minify: process.argv.includes('--min'), legalComments: 'none' });
let js = o.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'); let h = fs.readFileSync('index.html', 'utf8').replace(/<script type="importmap">.*?<\/script>\n?/s, '');
h = h.replace('<script type="module" src="/src/main.js"></script>', () => '<script>\n' + js + '\n</script>'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h); console.log((h.length / 1e6).toFixed(2) + ' MB');
