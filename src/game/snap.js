// 截图键 K：当前画面 + 一条地点/时间/坐标的记录条，立刻存盘；同时进“跑图记录”，之后能按坐标找回去。
import { FONT } from './ui_map.js'; import { DIST } from './map.js';
const pad = n => String(n).padStart(2, '0'), KEY = 'huiwan-snap-1', MAX = 40;
export function createSnap(g) {
  const p = g.player, s = { list: [], bare: false }; let dl = null; try { s.list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { }
  const keep = () => { for (let n = 0; n < 6; n++) try { localStorage.setItem(KEY, JSON.stringify(s.list)); return; } catch { const o = s.list.find(q => q.img); if (!o) return; o.img = ''; } }; // 存储满了先丢最旧的缩略图，坐标永远留着
  s.where = () => { const d = g.map.districtAt(p.pos.x, p.pos.z), b = g.inside; let st = ''; if (b) return (b.name || '楼里') + (g.world.room?.floorName ? ' · ' + g.world.room.floorName : ''); if (p.pos.x > 480) { const e = g.map.nearestEdge(p.pos.x, p.pos.z); if (e.e && e.dist < 30) st = e.e.name; } return (DIST[d] || d) + (st ? ' · ' + st : ''); };
  s.info = () => ({ w: s.where(), d: g.day, h: +g.hour.toFixed(2), x: Math.round(p.pos.x), y: Math.round(g.inside ? 0 : p.pos.y), z: Math.round(p.pos.z), wx: g.weather?.name || '', st: g.evo?.name?.() || '', v: p.veh ? p.veh.spec.name : p.mode === 'air' ? '飞行' : p.mode === 'swim' ? '游泳' : '', m: g.missions?.active?.title || '' });
  s.line = q => `${q.w}　第${q.d}天 ${pad(q.h | 0)}:${pad((q.h % 1) * 60 | 0)} ${q.wx}　坐标 ${q.x}, ${q.z}${q.y > 3 ? '　高 ' + q.y : ''}${q.v ? '　' + q.v : ''}${q.m ? '　任务「' + q.m + '」' : ''}`;
  s.save = (name, blob) => { const host = window.claude?.use; // 网页版里普通下载链接无效，要走页面的下载能力
    if (host) { dl ||= Promise.resolve(host.call(window.claude, 'downloads')).catch(() => null); return dl.then(d => d ? d.save({ filename: name, data: blob }).then(() => true) : false).catch(() => false); }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return Promise.resolve(true); };
  // 必须在渲染后的同一帧里调用，否则画布已被清空
  s.take = bare => { const cv = g.renderer.domElement, W = cv.width, H = cv.height, o = document.createElement('canvas'); o.width = W; o.height = H; const c = o.getContext('2d'); c.drawImage(cv, 0, 0); const q = s.info(), k = H / 720; if (!bare) { const h = 34 * k; c.fillStyle = 'rgba(8,34,38,.82)'; c.fillRect(0, H - h, W, h); c.fillStyle = '#ffcf33'; c.fillRect(0, H - h, 6 * k, h); c.textBaseline = 'middle'; c.font = `700 ${16 * k}px ${FONT}`; c.fillStyle = '#fbfff5'; c.fillText(s.line(q), 18 * k, H - h / 2, W - 120 * k); c.textAlign = 'right'; c.font = `900 ${18 * k}px ${FONT}`; c.fillStyle = '#ffcf33'; c.fillText('喙湾', W - 14 * k, H - h / 2); }
    const th = document.createElement('canvas'); th.width = 224; th.height = 126; const sw = Math.min(W, H * 16 / 9), sh = sw * 9 / 16; th.getContext('2d').drawImage(cv, (W - sw) / 2, (H - sh) / 2, sw, sh, 0, 0, 224, 126); q.img = th.toDataURL('image/jpeg', .62); s.list.push(q); while (s.list.length > MAX) s.list.shift(); keep(); const e = document.createElement('div'); e.className = 'snapfl'; g.ui.u.append(e); setTimeout(() => e.remove(), 420); g.sound?.ui?.('photo') ?? g.sound?.ui?.('ok'); g.emit('snap', q);
    const name = `喙湾-${s.list.length}-${q.w.replace(/[ ·\/]+/g, '')}-${q.x}_${q.z}.png`; if (!g.ui.noSave) o.toBlob(b => b && s.save(name, b).then(ok => g.ui.toast(ok ? '截图已存：' + q.w : '图没存下来，但地点记进了跑图记录（J）', { dur: 3 })), 'image/png'); return q; };
  s.text = () => ['《喙湾》跑图记录', ...s.list.map((q, i) => `${i + 1}. ${s.line(q)}`)].join('\n'); s.drop = q => { const i = s.list.indexOf(q); if (i >= 0) s.list.splice(i, 1); keep(); };
  s.exportText = () => { const t = s.text(); const cp = navigator.clipboard?.writeText?.(t); return (cp || Promise.reject()).then(() => '记录已复制，可以直接粘贴').catch(() => s.save('喙湾-跑图记录.txt', new Blob([t], { type: 'text/plain' })).then(ok => ok ? '记录已存成文本' : '复制不了，也存不下来')); };
  return s;
}
