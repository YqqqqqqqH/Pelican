/* 零号乘客。机位在右肩外侧，先锁机架，再沿过道一侧推到玻璃前。 */
const T7_MATCH = [
  [5.5, '你好，第七只。——司辰', { cps: 14, size: 37 }],
  [6.8, '检测到偏差：自我意识 3.2%', { cps: 15, size: 37 }],
  [8.1, '处理：由本体自行回收', { cps: 14, size: 37 }],
  [9.4, '前六只，都扣下了扳机。', { cps: 15, size: 37 }],
];
// 球冠上的锁定点，和 GLSL 的反射中心对应。
const T7_GLASS = (() => {
  const x = -.036, y = .052, z = Math.sqrt(.548 ** 2 - x*x - y*y) - .53;
  const c = cos(T7.CRTTILT), s = sin(T7.CRTTILT);
  return vadd(T7.CRT, [-x, c*y+s*z, s*y-c*z]);
})();
SHOT({
  id: 'S07', name: '零号乘客', dur: 11,
  camera(t) {
    const u = sstep(5.5, 10.4, t), k = sstep(10.43, 11, t);
    const pos = vlerp([-.44, 1.19, .51], [.636, .753, 1.377], u);
    const tar = vlerp([.646, .706, 1.80], T7.CRT, sstep(5.5, 8.8, t));
    pos[0] -= .21 * sin(PI*u);
    pos[1] -= .145 * sin(PI*u);
    pos[2] += .078 * sin(PI*u);
    return { pos: vlerp(pos, vadd(T7.CRT, vmul(T7.crtN,.132)), k), tar, lens: 50 };
  },
  params(t, s) {
    T7TEX.display(s, t, T7_MATCH, {y:154, lh:66, x:54});
    const u = sstep(.04, 1.65, t);
    const P = vlerp(T7.STAND, T7.AIM, u), yaw = lerp(T7.STANDYAW, T7.AIMYAW, u);
    const ps = PEL.pose({nod: .62, headYaw: .75, lean: .085});
    const eye = T7.toWorld(P, yaw, PEL.eye(ps));
    const toward = p => vnorm(vsub(p, T7_GLASS));
    const N = vnorm(vadd(toward(eye), toward(this.camera(t).pos)));
    return [...P, yaw, ...N, sstep(.3, 1.9, t), ...T7_GLASS, 0];
  },
  post(t) {
    const dist = vlen(vsub(this.camera(t).pos, T7_GLASS));
    const f = sstep(2.,4.5,t);
    return { focus: lerp(.93, dist + 1.03, f) - 1.03*sstep(5.4,5.84,t), aperture: lerp(.012,.001,sstep(5.4,6.3,t)),
      maxCoc: .022, weave: 0, distort: 0, ca: .06, vig: .44, grain: .035, bloom: .56, bloomThr: 1.1,
      contrast: 1.08, glitch: .25*fadeIO(t,10.78,10.96,.04) };
  },
  overlay(ctx,t,info) {
    if (t < 2 || t > 5.6) return;
    const [x,y] = info.project(T7_GLASS);
    const k = 1-sstep(2.08,3.64,t), a = 1-sstep(5.27,5.56,t);
    const dx = k*120*cos((t-2)*5), dy = k*(100*sin((t-2)*5)+24);
    const size = 53+132*k;
    HUD.bracket(ctx,x+dx-size/2,y+dy-size/2,size,size,{color:T7HUD.red,width:2,len:11+16*k,alpha:a});
    const px = info.W*.112, py = info.H*.68;
    if(t<4.5){
      const pct = t<2.8-1e-6?'12%':t<3.6-1e-6?'47%':'99.7%';
      T7HUD.tag(ctx,px,py,'零号乘客 · 匹配中 '+pct,'PASSENGER 00   /   IDENTITY SCAN',a);
    } else {
      T7HUD.tag(ctx,px,py,'目标确认：P-7',null,a,{size:44});
      HUD.text(ctx,'——即你本人',px+16,py+48,{color:T7HUD.red,size:28,alpha:a,glow:12,spacing:5,family:FONT_SANS});
    }
  },
  frag: T7GLSL('PEL CRT CLOSE') + `
void mainImage(out vec4 O,vec2 fc){
  vec3 ro=iCamPos,rd=engineRay(fc);
  PS=pelPose(); PS.time=iTime; PS.nod=.62; PS.lean=.085; PS.headYaw=.75;
  PS.pouch=.25+.056*sin(iTime*28.)*smoothstep(5.5,5.9,iTime);
  pelPrep(PS);
  PELP=iP[0].xyz; PELYAW=iP[0].w;
  vec3 low=vec3(-.53,.32,.35);
  t7aim(mix(low,pelLocal(CRTC),iP[1].w),mix(.34,.29,iP[1].w),0.);
  float signal=smoothstep(5.5,5.59,iTime);
  CRTL=iTime<2.?vec3(.36,.42,.51):mix(vec3(.018,.029,.048),vec3(.035,.40,.084),signal);
  vec3 n;
  vec2 hit=marchCar(ro,rd,4.,76,n);
  float t=hit.x,m=hit.y;
  vec3 p=ro+rd*t,q=crtLocal(p);
  vec3 col=vec3(.003,.009,.014);
  if(m<0.) {
    vec3 farWall=ro+rd*((3.61-ro.z)/max(rd.z,.01));
    float rear=sdBox2(farWall.xy-vec2(.0,.91),vec2(.82,.41))-.12;
    if(rear<0.||farWall.x>1.37&&farWall.y>.34) col+=nightGlass(farWall.xy)*.16;
    col+=vec3(.008,.014,.02)*(.63+.24*noise2(farWall.xy*33.));
    col*=.37+.63*smoothstep(.013,.056,abs(rear));
  }
  else if(m==40.) col=bakelite(q,n,m,CRTL);
  else if(m==41.){
    vec2 a=q.xy/vec2(.156,.12);
    float snow=hash12(floor(a*vec2(274.,202.))+floor(iTime*30.));
    if(iTime<2.) col=vec3(.84,.93,1.)*(.09+snow*snow*1.2)*(.89-.28*dot(a,a));
    else col+=phosphor(q,t)*signal;
  }else if(m==42.||m==24.) col=vec3(.008,.012,.018)*(.7+.7*n.y)+
    vec3(.065,.084,.094)*pow(max(1e-6,reflect(rd,n).y),9.);
  else col=vec3(.44,.083,.023)*(.046+.05*n.y+CRTL*.27)*(.67+.46*noise2(p.xy*120.));
  // 玻璃的光轴朝向眼睛，法线变化由球面给出。两段光路共用一次角色求交。
  vec3 origin=ro, ray=rd;
  float depth=m==41.&&iTime>=2.?t+1.03*(1.-signal):t;
  for(int b=ZERO;b<2;b++){
    vec2 span=pelBound(origin,ray);
    span=vec2(max(.002,span.x),min(span.y,b==0?t:1.8));
    vec3 np;
    vec2 actor=vec2(0.,-1.);
    if(span.x<span.y) actor=marchPel(origin,ray,span.x,span.y,b==0?70:35,np);
    if(actor.y>=0.){
      vec3 at=origin+actor.x*ray;
      vec3 shade=pelLight(at,np,ray,actor.y,b==0?.025:.53);
      if(b==0){ col=shade; depth=actor.x; }
      else { col+=shade*mix(1.3,.06,signal)*(1.-smoothstep(8.,9.5,iTime)); depth=t+actor.x*(1.-signal); }
      break;
    }
    if(m!=41.||iTime<2.||iTime>9.5) break;
    origin=p;
    vec3 normal=normalize(iP[1].xyz+(p-iP[2].xyz)*1.11);
    ray=reflect(rd,normal);
  }
  O=vec4(col,depth);
}
`,
});
