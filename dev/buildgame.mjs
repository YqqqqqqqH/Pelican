// 《喙湾》单文件：dist/game.html
import { build } from 'esbuild'; import fs from 'node:fs';
const o = await build({ entryPoints: ['src/game/main.js'], bundle: true, format: 'iife', write: false, target: 'es2022', charset: 'utf8', minify: true, legalComments: 'none' });
const js = o.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--'); let h = fs.readFileSync('game.html', 'utf8').replace(/<script type="importmap">.*?<\/script>\n?/s, ''); const tag = '<script type="module" src="./src/game/main.js"></script>'; if (!h.includes(tag)) throw new Error('入口标签变了');
h = h.replace(tag, () => '<script>\n' + js + '\n</script>'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/game.html', h); console.log((h.length / 1e6).toFixed(2) + ' MB');
