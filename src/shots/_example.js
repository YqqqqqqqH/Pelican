/* 示例镜头（不会进入成片）：雨夜小巷里的鹈鹕杀手。演示了相机、步进、材质、湿地面反射、霓虹招牌、体积辉光、后期参数。
   构建预览：node tools/build.js --only _example --out dist/example.html
            node tools/snap.js dist/example.html "sheet=_example@0.5,_example@3,_example@5.5" out/example.png */
SHOT({
  id: '_example', name: '示例·小巷', dur: 6,
  // 相机在 JS 里定义（叠加层可以用 info.project 把 3D 点投到屏幕上）
  camera: t => {
    const a = .55 + t * .12, sh = shake(t, .012, .8);
    return { pos: vadd([sin(a) * 2.4, 1.32, cos(a) * 2.4], sh), tar: [0, 1.3, 0], lens: 45 };
  },
  post: t => ({ rain: [1, .1, 1.1, .55], lensRain: .5, aperture: .010, streak: .45, bloom: .9, tint: [1, .97, 1.03] }),
  overlay(ctx, t, info) {
    const p = info.project([0, 1.52, .12]);              // 义眼位置
    if (p && t > 1) { const a = fadeIO(t, 1, 5); HUD.bracket(ctx, p[0] - 40, p[1] - 40, 80, 80, { alpha: a, color: HUD.red }); HUD.text(ctx, 'TARGET 07', p[0] + 50, p[1] - 30, { alpha: a, color: HUD.red, size: 18 }); }
  },
  subs: [[2, 5, '雨一直下。']],
  frag: `
PelPose PS;
vec2 map(vec3 p){
  float m; vec2 r=vec2(sdPelican(p,PS,m),m);
  r=opU(r,vec2(p.y,20.));                       // 地面
  r=opU(r,vec2(p.z+3.,21.));                    // 背后墙面
  r=opU(r,vec2(sdBox(p-vec3(-1.25,2.,-2.9),vec3(.32,1.,.1)),22.)); // 竖招牌底板
  return r;
}
float mapD(vec3 p){ return map(p).x; }
CALC_NORMAL(mapD)

// 步进：循环用 ZERO 起始，防止编译器展开（map 里的鹈鹕很大，展开会让编译慢几十倍）
vec2 march(vec3 ro,vec3 rd,float tmax){
  float t=0.; for(int i=ZERO;i<120;i++){ vec2 h=map(ro+rd*t); if(abs(h.x)<.0006*t+.0004) return vec2(t,h.y); t+=h.x*.9; if(t>tmax) break; }
  return vec2(tmax,-1.);
}
// 场景灯光
const vec3 LP1=vec3(-1.25,2.,-2.6), LC1=vec3(1.,.12,.45)*7.;   // 粉色霓虹招牌
const vec3 LP2=vec3(2.4,1.7,-.6),  LC2=vec3(.2,.75,1.)*5.;    // 青色侧光
const vec3 LP3=vec3(.4,4.2,1.6),   LC3=vec3(1.,.66,.38)*9.;   // 暖色路灯

vec3 lights(vec3 p,vec3 n,vec3 rd,float rough){
  vec3 c=pointLight(p,n,rd,LP1,LC1,rough)+pointLight(p,n,rd,LP2,LC2,rough)+pointLight(p,n,rd,LP3,LC3,rough);
  return c+vec3(.015,.012,.03)*(n.y*.5+.5);
}
vec3 emissive(vec3 p,float m){
  if(m==22.){                                   // 竖排霓虹字
    vec2 q=vec2((p.x+1.25)/.5+.5,(p.y-2.9)/.5);
    vec2 g=txtV(q,T_RAMEN); return vec3(1.,.15,.5)*(g.x*6.+g.y*1.5);
  }
  return vec3(0);
}
vec3 shadeSurf(vec3 p,vec3 n,vec3 rd,float m){
  if(m<15.){
    PelMat pm=pelMaterial(m,p,n,PS);
    vec3 c=pm.alb*lights(p,n,rd,pm.rough)+pm.emi;
    c+=pm.alb*.0+fresnel(n,rd,.04)*vec3(.06,.05,.1)*(1.-pm.rough);
    return c;
  }
  if(m==21.){ float g=fbm2(p.xy*3.); vec3 alb=vec3(.05,.045,.05)*(.6+.8*g); return alb*lights(p,n,rd,.8); }
  if(m==22.){ return vec3(.01)*lights(p,n,rd,.5)+emissive(p,m); }
  return vec3(0);
}
void mainImage(out vec4 O,vec2 fc){
  PS=pelPose(); PS.headYaw=sin(iTime*.6)*.35; PS.coat=.25; PS.flap=iTime*2.5; PS.headPitch=-.1;
  vec3 ro0=iCamPos, rd0=engineRay(fc);
  vec3 ro=ro0, rd=rd0, col=vec3(0), thr=vec3(1);
  vec3 fogC=vec3(.05,.025,.06);
  float depth=1e3;
  // 关键写法：主光线 + 一次反射放在同一个循环里，map()/calcNormal() 在源码里只出现一次 → 编译快
  for(int b=ZERO;b<2;b++){
    vec2 h=march(ro,rd,b==0?30.:20.);
    if(b==0) depth=h.y<0.?1e3:h.x;
    if(h.y<0.){ col+=thr*fogC; break; }
    vec3 p=ro+rd*h.x, n=calcNormal(p);
    float tr=exp(-h.x*.05);                          // 这一段路径的雾透射率
    if(h.y==20.&&b==0){                             // 湿地面：水坑镜面反射 + 雨滴涟漪
      float puddle=smoothstep(.45,.55,fbm2(p.xz*.6));
      vec2 rp=ripples(p.xz*3.,iTime,.5); n=normalize(n+vec3(rp.x,0.,rp.y)*(.3+puddle));
      vec3 alb=vec3(.03,.03,.035)*(.7+.6*noise2(p.xz*8.));
      vec3 c=alb*lights(p,n,rd,mix(.55,.05,puddle));
      col+=thr*mix(fogC,c,tr);
      thr*=fresnel(n,rd,mix(.15,.6,puddle))*tr;
      ro=p+n*.01; rd=reflect(rd,n);
      continue;
    }
    col+=thr*mix(fogC,shadeSurf(p,n,rd,h.y),tr);
    break;
  }
  ro=ro0; rd=rd0;
  // 霓虹与灯的体积辉光
  col+=vec3(1.,.15,.5)*segGlow(ro,rd,depth,vec3(-1.25,1.2,-2.75),vec3(-1.25,2.8,-2.75),.35)*.35;
  col+=vec3(1.,.66,.38)*pointGlow(ro,rd,depth,LP3,.5)*.6;
  O=vec4(col,depth);
}
`
});
