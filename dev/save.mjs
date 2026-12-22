// node dev/save.mjs "说明" 文件...   只提交给定文件并推送到 origin/pelican-game；多人并行时用锁排队
import { execFileSync as X } from 'node:child_process'; import fs from 'node:fs';
const [, , msg, ...files] = process.argv; if (!msg || !files.length) { console.log('用法: node dev/save.mjs "说明" 文件...'); process.exit(1); }
const L = '.git/save.lock', g = (...a) => X('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 }); const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
for (let i = 0; ; i++) { try { fs.writeFileSync(L, String(process.pid), { flag: 'wx' }); break; } catch { if (Date.now() - fs.statSync(L).mtimeMs > 120000) fs.rmSync(L, { force: true }); if (i > 200) { console.log('锁超时'); process.exit(1); } sleep(500); } }
try { g('add', '--', ...files); try { g('commit', '-m', msg + '\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>', '--', ...files); console.log('已提交', g('log', '-1', '--format=%h %s').trim()); } catch (e) { console.log('没有变化或提交失败:', String(e.stdout || e.stderr).slice(0, 200)); }
  try { g('push', 'origin', 'HEAD:pelican-game'); console.log('已推送'); } catch (e) { console.log('推送失败（本地已提交）:', String(e.stderr).slice(0, 200)); } } finally { fs.rmSync(L, { force: true }); }
