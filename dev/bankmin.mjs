// 压缩打包后 bank 仍须自包含（要 toString 进 Worker）：打包 → 取源码 → 在空作用域里重跑
import { build } from 'esbuild'; const o = await build({ stdin: { contents: "import{bank}from'./src/game/sound_bank.js';import*as S from'./src/game/sound.js';globalThis.__b=bank;globalThis.__s=S.createSound", resolveDir: '.' }, bundle: true, minify: true, format: 'iife', write: false, target: 'es2022' });
(0, eval)(o.outputFiles[0].text); const src = globalThis.__b.toString(), g = new Function('return (' + src + ')()')(); let n = 0; for (const v of g) n++; console.log('OK', n, '个素材，源码', src.length, '字');
