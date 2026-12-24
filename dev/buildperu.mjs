// 《喙湾》秘鲁版单文件：dist/peru.html
import { build } from 'esbuild'; import fs from 'node:fs';
const o = await build({ entryPoints: ['src/peru/main.js'], bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', minify: true, legalComments: 'none' });
const js = o.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); let h = fs.readFileSync('peru.html', 'utf8').replace(/<script type="importmap">.*?<\/script>\n?/s, ''); const tag = '<script type="module" src="./src/peru/main.js"></script>'; if (!h.includes(tag)) throw new Error('入口标签变了');
h = h.replace(tag, () => '<script>\n' + js + '\n</script>'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/peru.html', h); console.log((Buffer.byteLength(h) / 1e6).toFixed(2) + ' MB');
