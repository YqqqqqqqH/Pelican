/* S02「龙脊」 9 秒 —— 航拍：400m 正俯视龙脊母构图 → 顺时针螺旋缓降、逐渐抬头 → 40m 平视第九层 */
SHOT({
  id: '_wA', name: '龙脊', dur: 9,
  camera: t => ljCam(t / 9),
  params: t => [LJ.S02_TRAIN(t), 0, 0, 0],
  post: t => ({ rain: [.8, .05, 1.2, .5], lensRain: .25, streak: .5, bloom: .8, aperture: 0, tint: [1, .98, 1.02] }),
  frag: `
vec2 map(vec3 p){
  vec2 r=wCityMap(p);
  vec2 l=ljMap(p); if(l.x<r.x) r=l;
  vec2 t=wTrainMap(p); if(t.x<r.x) r=t;
  return r;
}
float mapD(vec3 p){ return map(p).x; }
CALC_NORMAL(mapD)
vec2 march(vec3 ro,vec3 rd,float tmax,int N){
  float t=0.;
  if(ro.y>WC_HMAX+4.&&rd.y<0.) t=(ro.y-WC_HMAX-4.)/-rd.y;
  for(int i=ZERO;i<120;i++){
    if(i>=N) break;
    vec2 h=map(ro+rd*t); if(abs(h.x)<W_PIX*t*.6+.01) return vec2(t,h.y);
    t+=h.x*.9; if(t>tmax) break;
  }
  return vec2(tmax,-1.);
}
void mainImage(out vec4 O,vec2 fc){
  wSetup(iTime,0.,-1.,1.);
  W_TRAIN=iP[0].x;
  vec3 ro0=iCamPos, rd0=engineRay(fc);
  vec3 ro=ro0, rd=rd0, col=vec3(0), thr=vec3(1);
  float depth=1e3;
  for(int b=ZERO;b<2;b++){
    vec2 h=march(ro,rd,b==0?2600.:900.,b==0?110:40);
    if(b==0) depth=h.y<0.?1e3:h.x;
    if(h.y<0.){ col+=thr*wEnv(ro,rd); break; }
    vec3 p=ro+rd*h.x, n=calcNormal(p);
    WSurf S; S.col=n*.5+.5; S.refl=0.; S.rn=n;
    vec4 at=wAtmos(ro,rd,h.x);
    col+=thr*(S.col*at.a+at.rgb);
    if(S.refl<.05) break;
    thr*=S.refl*at.a;
    ro=p+n*.05; rd=reflect(rd,S.rn);
  }
  ro=ro0; rd=rd0;
  col+=wEye(ro,rd,depth)+wAd(ro,rd,depth)+wBeams(ro,rd,depth)+wTrainGlow(ro,rd,depth);
  col=wMist(col,ro,rd,depth);
  O=vec4(col,depth);
}
`
});
