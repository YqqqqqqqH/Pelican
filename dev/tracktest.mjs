import {createTrack} from '../src/track.js';
const t=createTrack();let m=0,ms=0;for(let i=0;i<t.N;i++){m=Math.max(m,Math.abs(t.kappa[i]))}
console.log('len',t.length,'gapEnd',t.gap.end,'minR',1/m);
for(let s=0;s<t.length;s+=60){const q=t.sample(s);console.log(s,q.pos.toArray().map(v=>v.toFixed(1)).join(' '),'R',(1/q.kappa).toFixed(0),'slope',q.slope.toFixed(3))}
for (const d of [20,9,5,1]){const q=t.sample(t.length-d);console.log(-d,q.pos.y.toFixed(2),q.slope.toFixed(3))}
