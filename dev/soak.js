(async()=>{const o={};const T=G.traffic.rail.T;o.railT=[T.length,typeof T[0],JSON.stringify(T[0]).slice(0,80)];
const errs=[];const ce=console.error;console.error=(...a)=>{errs.push(a.map(x=>x?.stack||x).join(' ').slice(0,300));ce(...a)};
G.started=true;G.paused=false;const P=[[-1950,-520],[-2520,560],[-2690,600],[-1400,-650],[-3150,-2400],[-1560,2060],[1040,-420],[1180,2060],[1905,-1330],[3205,-700],[3950,-470],[4300,700]];
for(const [x,z] of P){G.player.hp=100;await G.look(x,z,Math.random()*6,{h:Math.random()*24,n:4});const t=performance.now();await G.run(14);const p=G.player;o[x+','+z]=[p.mode,+p.hp.toFixed(0),[p.pos.x,p.pos.y,p.pos.z].every(isFinite),((performance.now()-t)/14/60).toFixed(2)+'ms/步'].join(' ')}
o.mem=(performance.memory?.usedJSHeapSize/1e6)|0;o.errs=errs.slice(0,8);return o})()
