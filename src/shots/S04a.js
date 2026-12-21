/* S04「逆行」五小节，--only S04 按 a…e 打包；配乐按前三位 ID 计时。
   A 用龙脊世界的正俯视。B/C/E 共用骑行渲染器，D 复用其中的胶囊车几何。 */
const CHASE = (() => {
  const bar = 2.4, speed = 212 / 3.6, beat = .6;
  const clock = ['00:26', '00:21', '00:15', '', '00:09'];
  function hud(k, t, ctx, { W, H, letter }) {
    const x = W * .046, y = letter + 65, right = W - x, base = H - letter - 49;
    const pulse = exp(-((t + .0001) % beat) * 9);
    const num = 212 + Math.round(1.25 * sin(floor(t * 9) * 4.7) * fadeIO(t, 0, bar, .24));
    ctx.save();
    ctx.shadowColor = '#020815'; ctx.shadowBlur = 8;
    const line = (a,b,c,d,alpha) => HUD.line(ctx,a,b,c,d,{color:HUD.cyan,alpha,width:2,glow:0});
    const txt = (s, a, b, size, color, align = 'left', alpha = 1) =>
      HUD.text(ctx,s,a,b,{size,color,align,alpha,weight:600,glow:0});
    const dim = (a,b) => {
      const g=ctx.createRadialGradient(a,b,8,a,b,202);
      g.addColorStop(0,'rgba(0,6,16,.76)'); g.addColorStop(1,'rgba(0,6,16,0)');
      ctx.fillStyle=g; ctx.fillRect(a-204,b-204,408,408);
    };
    dim(x+117,y-10); dim(right-118,base-8);
    line(x,y-30,x,y+3,.73+.27*pulse);
    txt('拦截窗口',x+16,y,25,HUD.cyan);
    txt(clock[k],x+139,y+1,37,k===4?'#ff855f':HUD.white);
    txt('时速',right-181,base,24,HUD.cyan,'right');
    txt(String(num),right-75,base+1,50,HUD.white,'right');
    txt('km/h',right,base,25,HUD.cyan,'right');
    for(let i=0;i<24;i++){
      const px=right-230+i*10;
      line(px,base+11,px,base+((i%5)?16:20),i<19+num-212?.66+.26*pulse:.18);
    }
    ctx.restore();
  }
  // 眼部外圈的红线在 720p 半径约 209px。正俯视时不能用平行于光轴的世界 up。
  const lens = (209/720)*24*(300-LJ.H8)/LJ.R8;
  const camA = t => ({ pos:[0,300+63*t/bar,0], tar:[0,0,0], lens });
  function top(t) {
    const r=LJ.rampR(12+speed*t), a=LJ.rampA(2,r)-2.1*hypot(1,LJ.RAMP_K*r)/r;
    return LJ.polar(a,r,LJ.rampH(r)+1.2);
  }
  function spin(t) {
    const q=t/beat;
    return PI/18*(q-.27*sin(TAU*q)/TAU)/4;
  }
  return { bar, beat, speed, hud, camA, top, spin };
})();

SHOT({
  id:'S04a', name:'逆行 · 龙脊', dur:CHASE.bar, camera:CHASE.camA,
  params:t=>[...CHASE.top(t),CHASE.spin(t), ...CHASE.top(max(t-.18,0))],
  overlay:(c,t,info)=>CHASE.hud(0,t,c,info),
  post:t=>({rain:[.25,.11,1.1,.52],bloom:.64,bloomThr:1.06,streak:.16,streakThr:2.35,
    ca:.12,grain:.04,distort:0,weave:0,vig:.61,contrast:1.09,lift:[.003,.005,.013],sat:1.08}),
  frag:`
void mainImage(out vec4 O, vec2 fc){
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/iResolution.y/2.39+.012){O=vec4(0,0,0,1e3);return;}
  // +x 在右，-z 在上；反旋视线，使画面顺时针旋转。
  vec3 ro=iCamPos, rd=normalize(vec3(uv.x,-iCamLens/24.,-uv.y));
  rd.xz*=rot(iP[0].w);
  wSetup(iTime+17.,0.,-1.,.36);
  WHit h=wTrace(ro,rd,1900.,80);
  float depth=h.m<0.?1e3:h.t;
  vec3 p=ro+rd*depth;
  vec3 col=vec3(.014,.023,.049);
  if(h.m>=0.){
    vec4 fog=wAtmos(ro,rd,depth);
    col=wAerialShade(p,h.n,rd,h.m,W_PIX*depth)*fog.a+fog.rgb;
    float r=length(p.xz);
    if(r>31.&&r<195.&&h.m<24.){
      vec4 lane=ljRampLocal(r,ljAz(p));
      float glow=exp(-abs(lane.x-2.1)*.95);
      float white=exp(-abs(lane.x+2.1)*.91);
      float flow=lane.y*.06+iTime;
      float gap=.22+.78*smoothstep(.23,.6,noise2(vec2(flow*.76,lane.z*9.)));
      white*=gap;
      col+=vec3(1.,.027,.009)*glow*(.21+.82*fract(lane.y*.059-iTime));
      col+=vec3(.65,.83,1.)*white*(.28+1.6*fract(flow));
    }
  }
  vec3 dotPos=iP[0].xyz;
  float core=pointGlow(ro,rd,depth+5.,dotPos,2.1);
  float tail=segGlow(ro,rd,depth+5.,dotPos,iP[1].xyz,1.56);
  col*=1.-.96*exp(-length(p.xz-dotPos.xz)*.085);
  col+=vec3(.003,1.,.98)*(core*core*18.+tail*3.+core*2.4);
  O=vec4(col,depth);
}
`
});
