/* 角色转台测试（下划线 = 测试，不进成片）。按姿态注册六个程序：
     _turntable   标志站姿 / 抬头点亮 / 喉囊藏枪
     _turntableW  行走 / 坐 / 车顶伏低，_turntableG 举枪 / 喙尖衔枪 / 摘帽
     _turntableR  骑行（赛博自行车），_turntableF 滑翔展翼
     _turntableM  义眼微距（sdPelEyeMacroL + pelMatEye + 角膜折射）
   每秒一个「姿态 × 光型 × 机位」：光型 0 逆光（品红霓虹 + 琥珀钠灯在身后）/ 1 侧光（琥珀主光从 +x）/ 2 底光（红 + 青从脚下）
   构建：node tools/build.js --only _turntable,S03 --out dist/dev-_turntable.html */
{
  const TTA = [      // 标志站姿 / 抬头点亮 / 喉囊藏枪
    [0, 0, { pos: [2.1, .52, 2.55], tar: [0, .80, .08], lens: 40 }],
    [0, 1, { pos: [2.4, 1.0, 1.8], tar: [0, .85, 0], lens: 40 }],
    [0, 2, { pos: [2.4, 1., 1.8], tar: [0, .8, .1], lens: 38 }],
    [1, 0, { pos: [1.21, 1.05, 1.3], tar: [0, 1.23, .23], lens: 46 }],
    [1, 1, { pos: [1.12, 1.25, .7], tar: [.03, 1.36, .37], lens: 50 }],
    [11, 0, { pos: [.97, 1.0, 1.1], tar: [0, 1.16, .25], lens: 39 }],
    [1, 2, { pos: [1.12, 1.25, .7], tar: [.03, 1.36, .37], lens: 50 }],
  ];
  const TTW = [      // 行走 / 坐 / 车顶伏低
    [4, 1, { pos: [2.6, 1.0, 1.4], tar: [0, .8, 0], lens: 40 }],
    [5, 2, { pos: [1.8, .9, 2.2], tar: [0, .83, .1], lens: 35 }],
    [5, 1, { pos: [-2.1, 1.0, 1.7], tar: [0, .83, .1], lens: 35 }],
    [8, 1, { pos: [2.4, 1.2, 1.8], tar: [0, .55, .1], lens: 40 }],
  ];
  const TTG = [      // 举枪 / 喙尖衔枪 / 摘帽
    [6, 0, { pos: [-1.6, 1.3, 2.4], tar: [0, 1.05, .3], lens: 40 }],
    [7, 1, { pos: [1.0, 1.1, 1.3], tar: [0, 1.18, .3], lens: 36 }],
    [9, 1, { pos: [1.2, 1.15, 1.9], tar: [0, 1.0, .1], lens: 45 }],
  ];
  const TTR = [      // 骑行
    [2, 1, { pos: [3.0, .9, .3], tar: [0, .75, .05], lens: 40 }],
    [2, 0, { pos: [1.6, .6, 2.4], tar: [0, .77, .1], lens: 36 }],
  ];
  const TTF = [      // 滑翔展翼
    [3, 0, { pos: [0, 1.4, 4.6], tar: [0, 1.0, 0], lens: 35 }],
    [3, 1, { pos: [2.6, 2.6, 2.2], tar: [0, .95, 0], lens: 32 }],
  ];
  const NAMES = { 0: '标志站姿', 1: '抬头·义眼点亮', 2: '骑行', 3: '滑翔展翼', 4: '行走', 5: '坐姿', 6: '举枪', 7: '喙尖衔枪', 8: '车顶伏低', 9: '摘帽·睁右眼', 10: '义眼微距', 11: '喉囊藏枪' };
  const camOf = (TT, t) => {
    const k = min(floor(t), TT.length - 1), c = TT[k][2], u = t - k;
    const a = (u - .5) * .3, d = vsub(c.pos, c.tar);
    return { pos: vadd(c.tar, [d[0] * cos(a) - d[2] * sin(a), d[1], d[0] * sin(a) + d[2] * cos(a)]), tar: c.tar, lens: c.lens };
  };
  const ovl = TT => (ctx, t, info) => {
    const k = min(floor(t), TT.length - 1);
    HUD.text(ctx, `${NAMES[TT[k][0]]} · ${['逆光', '侧光', '底光'][TT[k][1]]}`, 40, 60, { size: 26, color: HUD.white, glow: 4 });
  };
  // 公共 GLSL：灯光 / 着色 / 步进（步进与法线合并在一个循环里，map() 只出现一次）
  const COMMON = `
vec3 LP0,LP1,LP2,LC0,LC1,LC2;
void setLights(){
  if(LS<.5){ LP0=vec3(-.4,1.7,-2.4); LC0=vec3(1.,.13,.5)*16.; LP1=vec3(1.6,3.2,-1.8); LC1=vec3(1.,.55,.2)*18.; LP2=vec3(.5,1.4,3.5); LC2=vec3(.2,.35,1.)*1.2; }
  else if(LS<1.5){ LP0=vec3(2.6,1.9,.6); LC0=vec3(1.,.6,.28)*14.; LP1=vec3(-2.,2.2,-2.2); LC1=vec3(.25,.7,1.)*9.; LP2=vec3(-1.,1.,2.5); LC2=vec3(1.,.15,.5)*1.5; }
  else { LP0=vec3(.3,.08,1.1); LC0=vec3(1.,.08,.04)*5.; LP1=vec3(-.5,.1,-1.); LC1=vec3(.1,.9,.9)*4.; LP2=vec3(0.,3.,0.); LC2=vec3(.6,.6,.8)*1.; }
}
float marchN(vec3 ro,vec3 rd,float tmax,float eps0,out vec3 nor,out float mat){
  float t=0., hitT=-1., ne=.0006; int k=-1; vec3 n=vec3(0.); mat=-1.;
  // 按姿态裁掉空背景。
  vec3 halfSize=BOUNDS;
  vec3 invD=(2.*step(vec3(0.),rd)-1.)/max(abs(rd),vec3(1e-6));
  vec3 center=(vec3(0.,.86,.06)-ro)*invD, extent=abs(invD)*halfSize;
  vec3 lo=center-extent, hi=center+extent;
  t=max(0.,max(lo.x,max(lo.y,lo.z)));
  tmax=min(tmax,min(hi.x,min(hi.y,hi.z)));
  nor=-rd;
  if(t>=tmax) return -1.;
  for(int i=ZERO;i<116;i++){
    vec3 pp=ro+rd*t, e=vec3(0.);
    if(k>=0){ e=.5773*(2.*vec3(float(((k+3)>>1)&1),float((k>>1)&1),float(k&1))-1.); pp+=e*ne; }
    vec2 h=map(pp);
    if(k>=0){ n+=e*h.x; k++; if(k==4) break; continue; }
    if(i>=112) break;
    if(h.x<eps0+.22*t*24./(iCamLens*iResolution.y)){ hitT=t; mat=h.y; k=0; ne=max(eps0*2.,.4*t*24./(iCamLens*iResolution.y)); continue; }
    t+=h.x*.9; if(t>tmax) break;
  }
  nor=length(n)>1e-9?n/length(n):-rd;
  return hitT;
}
vec3 shade(vec3 p,vec3 n,vec3 rd,float m){
  vec3 col=vec3(0);
  if(m<20.){
    PelMat pm=MATCALL;
    col=pm.emi+pelAmbient(pm,rd,vec3(.044,.062,.11),vec3(.024,.016,.03));
    for(int i=ZERO;i<3;i++){ vec3 lp=i==0?LP0:(i==1?LP1:LP2), lc=i==0?LC0:(i==1?LC1:LC2); col+=pelPointLight(pm,p,rd,lp,lc)*pelHatShadow(p,normalize(lp-p))*.56; }
    return col;
  }
  float g=noise2(p.xz*6.);
  vec3 spill=(LC0/(1.+dot(p-LP0,p-LP0))+LC1/(1.+dot(p-LP1,p-LP1)))*.012;
  return (.5+.75*g)*spill*smoothstep(.06,.47,length(p.xz));
}
vec4 render(vec3 ro,vec3 rd,float eps0){
  vec3 glass=vec3(0.); float transmission=1.;
  GLASS
  float floorT=rd.y<-.0001?-ro.y/rd.y:1e3;
  vec3 n; float m; float t=marchN(ro,rd,min(14.,floorT),eps0,n,m);
  if(t<0.&&floorT<14.){ t=floorT; n=vec3(0,1,0); m=20.; }
  vec3 haze=vec3(.012,.01,.022)+vec3(.05,.012,.04)*exp(-abs(rd.y)*6.)*(LS<.5?1.:.3);
  if(t<0.) return vec4(haze,1e3);
  vec3 color=glass+transmission*shade(ro+rd*t,n,rd,m);
  return vec4(mix(color,haze,smoothstep(3.5,12.,t)),length(ro+rd*t-iCamPos));
}`;
  const mk = (id, TT, mapExtra, pose, opts = {}) => SHOT({
    id, name: '角色转台', dur: TT.length,
    camera: opts.camera || (t => camOf(TT, t)),
    params(t) { const k = min(floor(t), TT.length - 1); return [TT[k][0], TT[k][1], t - k, t]; },
    post(t) {
      const c = this.camera(t);
      return Object.assign({ letter: 0, grain: .04, streak: .3, ca: .25, bloom: .8, rain: [.5, .08, 1, .5], aperture: .006, maxCoc: .01, focus: vlen(vsub(c.pos, c.tar)) }, opts.post ? opts.post(t) : {});
    },
    overlay: ovl(TT),
    frag: `
PelPose PS; float POSE, LS;
float HATH; vec3 HATO; mat3 HATB; vec3 EYEL;
vec2 map(vec3 p){
  float m; float d=${opts.sdf || 'sdPel(p,m)'}; vec2 r=vec2(d,m);
  ${mapExtra}
  return r;
}` + COMMON.replace('MATCALL', opts.mat || 'pelMat(m,p,n)').replace('GLASS', opts.glass || '')
           .replace('BOUNDS', opts.bounds || 'vec3(.53,.9,.89)') + `
void mainImage(out vec4 O,vec2 fc){
  POSE=iP[0].x; LS=iP[0].y; float u=iP[0].z, T=iP[0].w;
  PS=pelPose(); PS.time=T; PS.pouch=.25+.07*sin(T*1.6); PS.flap=T*2.; HATH=0.;
  pelSignature(PS); PS.eyeGlow=.25;
  ${pose}
  setLights(); pelPrep(PS); EYEL=pelEyePos(PS);
  vec3 ro=iCamPos, rd=engineRay(fc);
  vec4 r=render(ro,rd,${opts.eps || '.0003'});
  ${opts.after || ''}
  O=r;
}`
  });

  mk('_turntable', TTA, '', `
  if(POSE==0.) PS.eyeGlow=1.;
  if(POSE==1.){ PS.nod=mix(1.,.1,smoothstep(.1,.6,u)); PS.eyeGlow=smoothstep(.3,.6,u)*1.2; }
  if(POSE==11.){ PS.gun=1.; PS.pouch=.45; }`, {
    sdf:'sdPelStanding(p,m)',
    after: `r.rgb+=vec3(.65,.52,.58)*pelDrips(ro,rd,r.a)*.36;`
  });
  mk('_turntableW', TTW, `
  if(POSE==5.) r=opU(r,vec2(sdRoundBox(p-vec3(0.,.19,-.2),vec3(.45,.2,.25),.01),21.));`, `
  if(POSE==4.){ pelWalkPose(PS,T*6.); }
  if(POSE==5.){ pelSitPose(PS); }
  if(POSE==8.){ pelRoofPose(PS); PS.eyeGlow=1.; }`);
  mk('_turntableG', TTG, `
  if(PG.gun>1.2){ float gm; float gd=sdPelGun(p,gm); if(gd<r.x) r=vec2(gd,gm); }
  if(HATH>.5){ float hm; float hd=sdFedora((p-HATO)*HATB,hm); if(hd<r.x) r=vec2(hd,hm); }`, `
  if(POSE==6.){ pelAimPose(PS); PS.eyeGlow=1.2; }
  if(POSE==7.){ PS.gun=1.+u*1.6; PS.nod=.55; PS.beakOpen=.3; PS.eyeGlow=1.; }
  if(POSE==9.){ PS.hat=0.; PS.bioEye=1.; PS.nod=.3; PS.eyeGlow=0.; PS.handL=vec4(.36,1.0,.3,1.); HATH=1.;
    vec3 hp; mat3 hb; pelHandFrame(PS,1.,hp,hb); HATO=hp+vec3(.03,.01,.06); float a=.9; HATB=mat3(cos(a),sin(a),0.,-sin(a),cos(a),0.,0.,0.,1.); }`);
  mk('_turntableR', TTR, `
  { float bm; float bd=sdCyberBike(p,PG,bm); if(bd<r.x) r=vec2(bd,bm); }`, `
  PS.eyeGlow=1.; pelRidePose(PS,T*9.);`, { bounds:'vec3(.52,1.,1.04)' });
  mk('_turntableF', TTF, `
  { float wm; float wd=sdPelWings(p,wm); if(wd<r.x) r=vec2(wd,wm); }`, `
  PS.eyeGlow=1.; pelGlidePose(PS,smoothstep(0.,.8,u)*.6+.4);`, { bounds:'vec3(2.04,1.15,1.35)' });

  const TTM = [[10, 1, null], [10, 0, null], [10, 1, null]];
  mk('_turntableM', TTM, `
  vec3 hh=(pgUpper(p)-PG_HAO)*PG_HAB; hh.yz*=rot(.2);
  float hm; float hd=sdFedora(hh,hm); if(hd<r.x) r=vec2(hd,hm);
  float eb=length(p-EYEL)-.017; if(eb<r.x){ float em; float ed=sdPelEyeMacroL(p,em); if(ed<r.x) r=vec2(ed,em); }`, `
  PS.nod=.15; PS.lean=.12; PS.eyeGlow=1.; PS.iris=.3+.7*smoothstep(.2,.8,u); PS.irisRot=${-LJ.RAMP_A0-PEL.IRIS_SEAM0}; PS.macro=2.;`, {
    sdf:'pgHeadSDF(pgHead(pgUpper(p)),m)',
    camera(t) {                                   // 沿义眼轴推近，偏 5°
      const u = t - floor(t), ps = PEL.pose({ nod: .15, lean: .12 }), F = PEL.eyeFrame(ps);
      const dist = [.285, .206, .175][min(floor(t), 2)] * (1 - .15 * u);
      const ax = vadd(F.z, vmul(F.x, .087));
      return { pos: vadd(F.c, vmul(vnorm(ax), dist)), tar: F.c, lens: 100 };
    },
    post: t => ({ rain: [0, 0, 1, .5], aperture: .004, bloom: .27, expo: .62, focus: [.285, .206, .175][min(floor(t), 2)] * (1 - .15 * (t - floor(t))) - .01 }),
    mat: 'pelMat(m,p,n); if(m>7.9&&m<8.5) pm=pelMatEye(m,p,n)',
    // 角膜和水珠先解析折射一次，内部结构与头部共用一次步进。
    glass: `mat3 B; vec3 eye; pelEyeFrame(PG,eye,B);
      vec3 o=(ro-eye)*B, d=rd*B;
      vec2 xy=(o+d*((o.z-.0104)/max(-d.z,.1))).xy;
      bool drop=length(xy-pelDropXY())<.00172;
      vec3 center=eye+B*(drop?vec3(pelDropXY(),.0104):vec3(0.,0.,-.004));
      vec3 offset=ro-center; float b=dot(offset,rd), radius=drop?.00172:.0152;
      float disc=b*b-dot(offset,offset)+radius*radius;
      if(disc>0.&&(drop||length(xy)<.0108)){
        ro+=rd*(-b-sqrt(max(disc,0.)));
        vec3 normal=(ro-center)/radius;
        float f=fresnel(normal,rd,.045);
        glass=f*(vec3(1.,.6,.25)*smoothstep(.6,1.,dot(reflect(rd,normal),normalize(LP0-ro)))*4.+vec3(.16,.24,.35));
        transmission=1.-f;
        rd=refract(rd,normal,drop?.75:.93);
      }`,
    eps: '.000004'
  });
}
