/* 角色转台测试（不进成片）：每秒一个机位/姿态 */
SHOT({
  id: '_pelican', name: '角色转台', dur: 8,
  camera: t => {
    const k = floor(t);
    const C = [
      { pos: [0, 1.25, 3.2], tar: [0, .95, 0], lens: 40 },          // 正面
      { pos: [2.3, 1.35, 2.3], tar: [0, .95, 0], lens: 40 },        // 3/4
      { pos: [3.2, 1.3, 0], tar: [0, .95, 0], lens: 40 },           // 侧面
      { pos: [-1.8, 1.4, -2.6], tar: [0, .95, 0], lens: 40 },       // 背面
      { pos: [.55, 1.55, .85], tar: [0, 1.48, .25], lens: 50 },     // 头部特写
      { pos: [0, 1.4, 4.6], tar: [0, 1.0, 0], lens: 35 },           // 展翅正面
      { pos: [3.6, 2.2, 1.5], tar: [0, 1.0, 0], lens: 35 },         // 展翅侧上
      { pos: [-.8, 1.62, .9], tar: [0, 1.5, .2], lens: 60 },        // 另一侧头部
    ];
    return C[min(k, 7)];
  },
  params: t => { const k = floor(t); return [k >= 5 && k <= 6 ? 1 : 0, k === 4 ? .3 : 0, k === 6 ? .6 : 0, 0]; },
  post: t => ({ letter: 0, grain: .03, streak: .2, ca: .2 }),
  frag: `
PelPose PS;
vec2 map(vec3 p){ float m; vec2 r=vec2(sdPelican(p,PS,m),m); r=opU(r,vec2(p.y,20.)); return r; }
float mapD(vec3 p){ return map(p).x; }
CALC_NORMAL(mapD)
void mainImage(out vec4 O,vec2 fc){
  PS=pelPose(); PS.wing=iP[0].x; PS.headYaw=iP[0].y; PS.coat=iP[0].z; PS.flap=1.2;
  vec3 ro=iCamPos, rd=engineRay(fc);
  float t=0.; vec2 h=vec2(0,-1);
  for(int i=0;i<140;i++){ h=map(ro+rd*t); if(abs(h.x)<.0004*t+.0003) break; t+=h.x*.9; if(t>20.){ h.y=-1.; break; } }
  vec3 col=vec3(.03,.03,.04)+vec3(.02,.0,.03)*rd.y;
  if(h.y>=0.){
    vec3 p=ro+rd*t, n=calcNormal(p);
    vec3 alb=vec3(.08); float rough=.8; vec3 emi=vec3(0);
    if(h.y<15.){ PelMat pm=pelMaterial(h.y,p,n,PS); alb=pm.alb; rough=pm.rough; emi=pm.emi; }
    col=alb*(pointLight(p,n,rd,vec3(2.,3.,3.),vec3(1.,.9,.8)*14.,rough)+pointLight(p,n,rd,vec3(-3.,2.,-1.),vec3(.3,.6,1.)*10.,rough)+pointLight(p,n,rd,vec3(0.,2.5,-3.),vec3(1.,.2,.6)*12.,rough)+.04)+emi;
  } else t=1e3;
  O=vec4(col,t);
}`
});
