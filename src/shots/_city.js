/* 城市/车流/轿车 组件测试（不进成片） */
SHOT({
  id: '_city', name: '城市测试', dur: 4,
  camera: t => t < 2 ? { pos: [10 + t * 8, 70, -30], tar: [30 + t * 8, 20, 60], lens: 30 } : { pos: [-3, 1.2, -8], tar: [2, 1, 6], lens: 35 },
  post: t => ({ rain: [.9, .15, 1, .6], streak: .5, aperture: t < 2 ? 0 : .01, focus: 7 }),
  frag: `
vec2 map(vec3 p){
  vec3 info; float d=sdCity(p,40.,14.,12.,90.,info);
  vec2 r=vec2(d,20.);
  r=opU(r,vec2(p.y,21.));
  float cm; vec3 cp=p-vec3(1.8,0.,3.); float cd=sdCar(cp,cm);
  if(cd<r.x) r=vec2(cd,30.+cm);
  return r;
}
float mapD(vec3 p){ return map(p).x; }
CALC_NORMAL(mapD)
void mainImage(out vec4 O,vec2 fc){
  vec3 ro=iCamPos, rd=engineRay(fc);
  float t=0.; vec2 h=vec2(0,-1);
  for(int i=0;i<120;i++){ h=map(ro+rd*t); if(abs(h.x)<.001*t) break; t+=h.x; if(t>600.){ h.y=-1.; break; } }
  vec3 fogC=vec3(.09,.04,.1);
  vec3 col=nightSky(rd,iTime,0.);
  float depth=1e3;
  if(h.y>=0.){
    depth=t; vec3 p=ro+rd*t, n=calcNormal(p);
    if(h.y==20.){ vec3 info; sdCity(p,40.,14.,12.,90.,info); col=vec3(.02,.02,.03)*(.5+.5*n.y)+cityWindows(p,n,info,iTime); }
    else if(h.y==21.){ col=vec3(.01)+vec3(.3,.1,.2)*.05; }
    else { float cm=h.y-30.; col=cm==3.?vec3(4.):cm==4.?vec3(4.,.2,.1):vec3(.05,.05,.06)*(.3+.7*sat(n.y))+fresnel(n,rd,.05)*vec3(.3,.2,.4); }
    col=fogMix(col,t,ro,rd,fogC,.012,.02);
  }
  // 车流：沿 x 方向的街道（z = 40k ± 车道），沿 z 方向的街道
  for(int k=-2;k<=3;k++){
    float zz=float(k)*40.;
    col+=laneLights(ro,rd,depth,vec3(-200.,.7,zz+1.8),vec3(1,0,0),600.,9.,14.,iTime,vec3(4.,3.6,3.),float(k),3.,1.5);
    col+=laneLights(ro,rd,depth,vec3(400.,.7,zz-1.8),vec3(-1,0,0),600.,8.,12.,iTime,vec3(4.,.25,.12),float(k)+7.,3.,1.5);
  }
  O=vec4(col,depth);
}`
});
