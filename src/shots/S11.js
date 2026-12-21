/* S11「熄灭」  以 S02 的龙脊母构图入场，逆向绕行并退到 30°。
   车道时钟、模拟电源半径和列车位置分别计算，任意跳转也能重建断电进度。 */
(() => {
  const lift=t=>114*sstep(.45,2.11,t);
  function camera(t) {
    if(t<=0)return ljCam(0);
    const u=sstep(0,5,t);
    const r0=(LJ_CAM.alt0-LJ_CAM.tarY)/sin(85*PI/180);
    const cam=ljCamOrbit(LJ_CAM.phi0-1.37*u,85-55*u,lerp(r0,620,u),26+32*u,14+10*u);
    const follow=sstep(.55,2.35,t)*(1-sstep(3.69,5,t));
    cam.tar=vlerp(cam.tar,vadd(LJ.EYE_C,[0,lift(t),0]),.7*follow);
    return cam;
  }
  function lightning(t) {
    if(t<4)return 0;
    return 1.6*exp(-6.8*(t-4))+.43*exp(-abs(t-4.19)*42);
  }
  function params(t) {
    const out=keyf([[0,-1],[1.12,270],[2,1600]],t);
    const c=min(t,.36);
    const crt=keyf([[3,0],[3.49,.55],[3.65,.85],[3.79,1]],t);
    const tear=keyf([[2,0],[2.46,.81],[2.55,.13],[2.87,1],[3.29,0]],t);
    const eye=[1-.82*sstep(2.18,3.28,t),tear,crt,1+.68*sstep(.7,2.25,t)];
    // 沿用 S02 车速，出廊后制动。积分 smoothstep，断电后留 23 m/s 的惯性。
    const brake=clamp((t-4.72)/.48);
    const slow=.48*brake**3*(1-brake*.5)+max(0,t-5.2);
    const head=LJ.S02_TRAIN(0)+(56*t-33*slow)/LJ.TRACK_R;
    return [head,lightning(t),out,c-c*c/.72, ...eye, sstep(4.88,5.15,t),lift(t)];
  }
  function post(t) {
    const cold=sstep(.45,2.15,t), f=lightning(t);
    return {
      rain:[.18+.4*cold+.42*f,.08*cold,1.15,.3+.23*cold], lensRain:0,
      streak:.35+.48*fadeIO(t,3.28,3.81,.14),streakThr:1.65,streakCol:[.19,.43,1],
      bloom:.68,bloomThr:1.1,expo:1+f*.17,flash:max(0,f-1)*.14,flashCol:[.85,.9,1],
      sat:1.02,contrast:1.1,tint:[.93,.98,1.08],lift:[.003,.008,.018],gain:[1.03,1,.96],
      ca:.1,distort:.06,grain:.04, vig:.53, weave:1-sstep(4,5,t)
    };
  }
  SHOT({id:'S11',name:'熄灭',dur:7,camera,post,params,frag:`
// 断电后全息眼升到楼顶上空，保持投影座的水平坐标，转向镜头。
vec3 screen11(vec3 ro,vec3 rd,float depth){
  float turn=smoothstep(.32,2.24,W_T);
  vec3 axis=ro-W_EYE_C-vec3(0,iP[2].y,0);
  vec3 n=turn==0.?W_EYE_N:normalize(mix(W_EYE_N,normalize(axis),turn));
  vec3 right=mix(vec3(W_EYE_N.z,0.,-W_EYE_N.x),camMat(ro,iCamTar,0.)[0],turn);
  right=normalize(right-n*dot(n,right));
  vec3 up=cross(n,right);
  float view=-dot(n,rd);
  if(view<.0001||W_T>3.81)return vec3(0);
  float d=dot(n,axis)/view;
  if(d>depth||d<0.)return vec3(0);
  vec3 hit=ro+rd*d-(W_EYE_C+vec3(0,iP[2].y,0));
  vec2 uv=vec2(dot(hit,right),turn==0.?hit.y:dot(hit,up))/W_EYE_RAD;
  if(abs(uv.x)>1.3||abs(uv.y+.275)>1.375)return vec3(0);
  vec3 c=wEyeTex(uv,W_EYE,W_T);
  vec2 tp=(uv-vec2(-.99,-1.285))/.22;
  vec2 g=wTxt(tp,vec2(T_W_SLOGAN));
  c+=vec3(1.,.16,.09)*(g.x*3.+g.y*.8)*W_EYE.w*(1.-smoothstep(2.,2.7,W_T))*(.85+.15*sin(tp.y*20.+W_T*9.));
  // CRT 余辉比一个像素还窄时按投影视角补能量。
  float crt=W_EYE.z;
  float beam=smoothstep(.27,.54,crt)*(1.-smoothstep(.87,.99,crt));
  vec2 q=uv/vec2(.97-.942*smoothstep(.55,.85,crt),.011+W_PIX*d*.017);
  c+=vec3(1.,.27,.086)*beam*7.*exp(-q.y*q.y)*exp(-2.*q.x*q.x);
  return c*wFogT(ro,rd,d)*sat(view*3.);
}
// 车内应急灯从一节传到下一节。在车顶轮廓内按像素足迹展宽，前景遮挡时不画。
vec3 emergency(vec3 ro,vec3 rd,float depth){
  float lights=0.;
  for(int k=ZERO;k<8;k++){
    float j=float(k);
    vec3 loc=ljPolar(W_TRAIN-(j+.5)*LJ_CAR_P/LJ_TRACK_R,LJ_TRACK_R,LJ_TRACK_Y+4.1);
    vec3 delta=loc-ro;
    float t=dot(delta,rd);
    if(t<=0.||t>depth+3.)continue;
    vec3 q=delta-rd*t;
    float d2=dot(q,q), width=.69+.63*W_PIX*t;
    float spot=width*width/(width*width+d2);
    lights+=smoothstep(4.9+j*.029,5.08+j*.029,W_T)*spot*(spot*(7.5-.34*j)+.42);
  }
  return vec3(1.,.326,.036)*lights;
}
void mainImage(out vec4 O,vec2 fc){
  float lb=(iResolution.y-iResolution.x/2.39)*.5-iResolution.y*.03;
  if(fc.y<lb||fc.y>iResolution.y-lb){O=vec4(0.,0.,0.,1e3);return;}
  wSetup(iTime,iP[0].y,iP[0].z,.36);
  W_TRAIN=iP[0].x; W_CART=iP[0].w;
  W_EYE=iP[1]; W_EMERG=iP[2].x;
  vec3 ro=iCamPos, rd=engineRay(fc);
  WHit h=wTrace(ro,rd,2000.,80);
  float depth=h.m<0.?1e3:h.t;
  W_FOG=1.-.55*smoothstep(1.28,3.25,iTime);
  vec3 p=ro+rd*depth;
  float r=length(p.xz);
  float off=smoothstep(0.,42.,W_OUTR-r);
  float cold=smoothstep(.46,2.,iTime);
  vec3 col;
  if(h.m<0.)col=vec3(.005,.012,.03);
  else{
    vec4 fog=wAtmos(ro,rd,h.t);
    vec3 c=wAerialShade(p,h.n,rd,h.m,W_PIX*h.t);
    // 车流停下时先收掉湿路面的光轨。两次断续与音轨里的霓虹声同拍。
    if(h.m==20.||h.m==21.){
      float pin=smoothstep(.06,.34,iTime)*(1.-off);
      c*=mix(1.,smoothstep(.065,.54,max(c.r,c.b)),pin);
    }
    float flick=max(0.,1.-abs(iTime-.6)*14.)+max(0.,1.-abs(iTime-.85)*14.);
    if(h.m==31.)c*=1.-.96*flick;
    if(h.m>=40.)c*=1.-off;
    col=c*fog.a+fog.rgb;
  }
  // 残余天空光只留冷蓝。全息眼有独立电源，最后才熄灭。
  float luma=dot(col,vec3(.25,.61,.14));
  vec3 moon=vec3(.23,.52,1.06)*luma*(.68+.21*sat(W_FLASH));
  moon+=vec3(.012,.024,.048)*(.18+.82*sat(dot(h.n,W_LDIR)))*exp(-depth*.0027);
  // 闪电的冷光在城市外围散射，弱化楼群远端的截面。近处窗框只留下反光。
  float farFog=h.m<0.?1.:smoothstep(660.,1240.,r);
  float cloud=noise2(rd.xz*13.+3.)+.5*noise2(rd.xy*31.);
  float storm=.26+1.33*exp(-dot(rd.xz-vec2(-.38,-.89),rd.xz-vec2(-.38,-.89))*16.);
  vec3 air=vec3(.153,.28,.53)*(.011+W_FLASH*(.27+.52*cloud)*storm);
  if(h.m==31.&&h.n.y<.5){
    vec2 panes=fract(vec2(dot(h.n.zx*vec2(-1,1),p.xz)/2.36,p.y/3.45));
    float glass=mix(step(.17,panes.x)*step(.18,panes.y),.71,smoothstep(.38,1.42,depth*W_PIX));
    moon*=1.-.24*glass;
    moon+=vec3(.033,.073,.138)*W_FLASH*glass*cloud*sat(h.n.z+.28);
  }
  moon+=vec3(.12,.23,.39)*storm*W_FLASH*smoothstep(360.,860.,depth)*(.16+.31*cloud);
  moon=mix(moon,air,farFog);
  col=mix(col,moon,max(off,cold));
  vec3 head=wTrainGlow(ro,rd,depth)*(1.-smoothstep(.54,.95,iTime));
  col+=screen11(ro,rd,depth)+wAd(ro,rd,depth)+wBeams(ro,rd,depth)+head+wLampGlow(ro,rd,depth);
  col=mix(wMist(col,ro,rd,depth),col,cold);
  if(iTime>4.9)col+=emergency(ro,rd,depth);
  O=vec4(max(col,0.),depth);
}
`});
})();
