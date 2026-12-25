// 验收一：打包版，从标题玩起，真实键鼠
const ST = `const P=G.player,s=G.survive;return {m:P.mode,at:P.pos.toArray().map(v=>+v.toFixed(1)),hp:Math.round(P.hp),food:+s.food.toFixed(1),water:+s.water.toFixed(1),bag:G.items.bag.map(b=>b.t).join(),d:G.day,h:+G.hour.toFixed(2),sl:s.sleeping,pa:G.paused,st:G.ui.stack.length,lock:G.I.locked,drag:G.I.drag,hints:G.modHints().map(h=>h.k+h.t).join('/'),msg:[...document.querySelectorAll('#msg p')].map(e=>e.textContent).join('|')}`;
export default async ({ open, log }) => {
  const p = await open(); const k = p.keyboard, W = ms => p.waitForTimeout(ms), S = async n => log(n, await p.ev(ST)); const hold = async (c, ms) => { await k.down(c); await W(ms); await k.up(c); };
  log('载入', await p.go('dist/peru.html')); await p.shot('ac-title'); await p.btn('怎么动'); await W(300); await p.shot('ac-keys'); await p.btn('合上'); await p.btn('睁开眼'); await W(1500); await p.shot('ac-start'); await S('开局'); await p.mouse.move(640, 360); await p.mouse.move(700, 380); await S('鼠标后');
  await hold('KeyW', 2500); await S('走'); await k.press('Space'); await W(250); log('空中', await p.ev('return [G.player.onGround,G.player.vel.y]')); await k.press('Space'); await W(200); await p.shot('ac-flut'); await W(900); await S('半空空格');
  // 找海：镜头朝最近的深水
  log('朝海', await p.ev(`const P=G.player;let b=null;for(let r=5;r<140&&!b;r+=5)for(let a=0;a<6.28;a+=.2){const x=P.pos.x+Math.sin(a)*r,z=P.pos.z+Math.cos(a)*r;if(G.world.deep(x,z)>1.4){b=[a,r];break}}G.cam.yaw=b[0];return b`)); await k.down('ShiftLeft'); await hold('KeyW', 9000); await k.up('ShiftLeft'); await S('进海'); await p.shot('ac-swim');
  await k.down('KeyC'); await W(2200); await S('潜'); await p.shot('ac-dive'); await k.up('KeyC'); await W(2500);
  await k.down('KeyW'); await k.down('KeyQ'); for (let i = 0; i < 6; i++) { await W(4000); } await k.up('KeyQ'); await k.up('KeyW'); await S('捕鱼'); await p.shot('ac-fish'); await k.press('KeyE'); await W(900); await S('吃');
  await k.press('KeyK'); await W(1500); await p.shot('ac-snap'); await S('截图后'); log('拍过', await p.ev('return G.snap.list.map(q=>[q.w,q.x,q.z,!!q.img])'));
  await k.press('Escape'); await W(500); await p.shot('ac-pause'); await S('停'); await p.btn('设置'); await W(300); await p.shot('ac-set'); await p.btn('合上'); await W(200); await p.btn('继续'); await W(500); await S('继续');
  await k.press('KeyJ'); await W(700); await p.shot('ac-map'); await k.press('Escape'); await W(400);
  log('外链', p.reqs.filter(u => !u.startsWith('http://127.0.0.1:5178/dist/peru.html') && !/^(blob|data):/.test(u)), '请求数', p.reqs.length); log('err', await p.ev('return G.err&&G.err.stack')); };
