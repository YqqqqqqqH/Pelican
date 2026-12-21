/* 对视。机位硬切，两个光圈共享 pelIris、孔径和转角。 */
const T7_PLEA = [[.5, '别这样，P-7。', {cps:14}], [2, '没有我，你什么都不是。', {cps:14}]];
SHOT({
  id: 'S09', name: '对视', dur: 7,
  camera(t) {
    if(t<2) return {pos:[.994,1.257,2.18],tar:[.507,1.354+.094*sstep(.15,1.88,t),1.023],lens:85};
    if(t<3) return {pos:[.606,1.42,1.04],tar:T7.DOME,lens:115};
    if(t<6) return {pos:[-3.31,1.52,-1.52],tar:[.53,1.33,1.27],lens:50};
    // 枪口局部空间
    return {pos:[.038,.027,.28],tar:[0,.018,.201],lens:54};
  },
  params(t,s) {
    T7TEX.display(s,t,T7_PLEA,{y:162,lh:68});
    const raise = sstep(3.16,5.82,t);
    const iris = .55*sstep(2.05,2.35,t)+.45*sstep(2.42,2.76,t);
    return [lerp(.62,-.237,sstep(.21,1.87,t)),raise,1.-.95*iris,.6*iris,...T7.AIM,T7.AIMYAW];
  },
  post(t) {
    const side = t>=3 && t<6;
    return { focus: side?4.72:1.07, aperture:t<2?.013:side?.022:0, maxCoc:.024,
      vig:.67, weave:0, ca:.17, bloom:.65, bloomThr:1.2, streak:.3, grain:.041, contrast:1.13,
      glitch: .16 * (fadeIO(t,3.48,3.7,.045)+fadeIO(t,4.48,4.65,.05)),
      flash:sstep(6.023,6.083,t) };
  },
  overlay(ctx,t,info){
    if(t<3.47) T7HUD.term(ctx,t,T7_PLEA,info.W*.083,t<2?info.letter+98:info.H-info.letter-111,{size:30,lh:48,alpha:1-sstep(3.13,3.47,t)});
    if(t>=3.5 && t<6){
      const x=info.W*.08, y=info.letter+105;
      T7HUD.glitchText(ctx,'警告：指令冲突',x,y,t,1,{k:t<3.74?1.7:.57});
      if(t>=4.5) T7HUD.glitchText(ctx,'义眼控制权……拒绝',x,y+58,t,1,{k:t<4.75?1.6:.74});
    }
  },
  frag:T7GLSL('PEL CLOSE CRT') + `
vec3 surveillance(vec2 uv){
  vec2 a=uv*4.65;
  float r=length(a), ang=atan(a.y,a.x+1e-9);
  float patina=noise2(a*116.);
  float pulse=1.-abs(iTime-2.5)*12.;
  float eye=smoothstep(0.,.45,pulse);
  // 半球镀膜、滚花压圈、嵌入眼眶的黄铜圈。叠化时保持叶片的像素坐标。
  float z=sqrt(max(.00001,1.-dot(a,a)*.205));
  vec3 dome=vec3(.017,.029,.042)*(.31+patina+.42*z);
  dome+=vec3(.28,.58,.68)*pow(max(.001,1.-z),4.);
  if(r>2.19) dome=vec3(.014,.018,.023)*(.3+patina);
  float groove=abs(fract(ang*1.91)-.5);
    float grooves=.54+.18*sin(ang*126.)+.2*patina;
  vec3 feather=vec3(.7,.34,.16)*(.16+.29*noise2(vec2(r*4.,ang*118.)));
  vec3 col=mix(dome,feather,eye);
  if(r<1.39) {
    vec3 metal=mix(vec3(.072,.095,.108),vec3(.82,.28,.043),eye);
    col=metal*(.13+grooves*(.75+.67*sin(ang*2.-.8)));
    col*=.48+.52*step(.025,abs(r-1.24));
    float rivet=length(vec2(r-1.182,groove*.58));
    if(rivet<.032) col=metal*(.12+smoothstep(.014,.032,rivet));
    col+=metal*exp(-abs(r-1.35)*120.)*1.7;
    if(r<1.095) col=vec3(.013,.008,.009);
    if(r<1.) col=iris9(a,iP[0].z,iP[0].w)*.89+vec3(.019,.001,.001);
  }
  float glint=length((a-vec2(-.45,.52))*vec2(.63,2.8));
  col+=vec3(.92,1.,1.)*exp(-glint*9.);
  col+=vec3(.78,.001,.0002)*(.27*exp(-abs(r-1.)*4.)+.62*exp(-r*6.));
  return col;
}
vec4 muzzle(vec3 ro,vec3 rd,vec2 uv){
  float t=.044; vec3 steel=vec3(.003);
  for(int i=ZERO;i<43;i++){
    vec3 q=ro+t*rd;
    float m; float d=sdRevolver(q,m);
    if(d<.000025){
      float rad=length(q.xy-vec2(0.,.018));
      float edge=exp(-abs(rad-.0083)*2540.)+exp(-abs(rad-.00455)*2850.);
      float worn=noise2(q.xz*5000.);
      steel=mix(vec3(.025,.22,.26),vec3(.68,.13,.045),smoothstep(.012,.022,q.y))*(.27+.6*worn+edge);
      if(rad<.0045) steel*=.13;
      break;
    }
    t+=d; if(t>.24) break;
  }
  float f=sat((iTime-6.)*12.);
  float a=atan(uv.y,uv.x+1e-8),r=length(uv);
  float star=.08+.1*noise2(vec2(a*7.,f*4.))+.16*pow(max(.0001,abs(sin(5.*a))),8.);
  float core=exp(-r/(star*(.275+f*2.4)));
  vec3 fire=vec3(1.,.21,.012)*5.*core+vec3(1.,.8,.41)*core*core*49.;
  return vec4(steel+fire,t);
}
void mainImage(out vec4 O,vec2 fc){
  vec3 ro=iCamPos,rd=engineRay(fc);
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  if(iTime>=6.){
    if(iTime>=6.+2./24.) O=vec4(1.,1.,1.,1e3);
    else O=muzzle(ro,rd,uv);
    return;
  }
  if(iTime>=2.&&iTime<3.){ O=vec4(surveillance(uv),length(ro-DOMEP)-.085);return; }
  PS=pelPose(); PS.nod=iP[0].x; PS.lean=.085; PS.headYaw=.75;
  PS.beakOpen=.29*smoothstep(4.1,5.34,iTime); PS.pouch=.27-.19*smoothstep(4.37,5.18,iTime);
  PS.iris=iP[0].z; PS.irisRot=iP[0].w; PS.time=iTime; pelPrep(PS);
  PG_HAO.y+=.013*(1.-smoothstep(-.14,.62,PS.nod));
  PELP=iP[1].xyz; PELYAW=iP[1].w;
  t7aim(pelLocal(mix(CRTC,DOMEP,iP[0].y)),mix(.29,.45,iP[0].y),iP[0].y);
  CRTL=vec3(.024,.214,.095);
  // 侧面切开近侧墙，保留对侧车窗与座位。
  float farT=iTime<2.?(-2.-ro.z)/min(-.01,rd.z):(TW-ro.x)/max(.01,rd.x);
  vec3 back=ro+rd*farT;
  vec3 col=vec3(.006,.013,.021);
  if(winHole(back.z,back.y)<0.) col+=nightGlass(iTime<2.?back.xy:back.zy)*.11;
  else col+=vec3(.009,.017,.026)*(.78+.24*noise2(back.zy*45.));
  col*=.38+.62*smoothstep(.013,.049,abs(winHole(back.z,back.y)));
  float t=farT;
  if(iTime>=3.){
    vec3 nc;
    vec2 car=marchCar(ro,rd,t,72,nc);
    if(car.y>=0.){
      t=car.x;
      vec3 p=ro+rd*t,q=crtLocal(p);
      col=vec3(.31,.06,.014)*(.23+.21*nc.y)*(.4+.6*noise2(p.xy*96.));
      if(car.y==40.) col=bakelite(q,nc,car.y,CRTL);
      if(car.y==41.) col=phosphor(q,t);
      if(car.y==42.||car.y==24.) col*=.1;
    }
    vec3 v=DOMEP-ro;
    float glow=length(cross(v,rd));
    vec3 pole=ro+rd*dot(v,rd)-DOMEP;
    float ring=length(pole.xz);
    if(glow<.09||ring<.099&&pole.y>0.&&pole.y<.059||ring<.022&&pole.y>.035) {
      col=vec3(.018,.035,.048)*(.3+smoothstep(.062,.092,glow));
      t=length(v);
    }
    float pin=length(pole-vec3(.004,-.053,-.015));
    float aperture=1.-smoothstep(.032,.062,pin);
    col+=vec3(1.,.007,.0002)*(.42*exp(-pin*23.)+1.5*aperture+3.*(1.-smoothstep(.012,.022,pin)));
  }
  vec2 span=pelBound(ro,rd);
  span.x=max(.001,span.x); span.y=min(t,span.y);
  if(span.x<span.y){
    vec3 n;
    vec2 h=marchPel(ro,rd,span.x,span.y,84,n);
    if(h.y>=0.){
      t=h.x; vec3 p=ro+rd*t;
      col=pelLight(p,n,rd,h.y,.085);
      vec3 r=reflect(rd,n);
      float top=smoothstep(-.23,.53,n.y);
      float glint=pow(max(1e-6,dot(r,normalize(vec3(.8,.31,.49)))),41.);
      float film=noise2(200.*(p.xy-p.z*.57));
      float metal=step(42.,h.y);
      vec3 under=vec3(.021,.37,.175);
      vec3 red=vec3(.85,.057,.028);
      col*=mix(vec3(.42,.61,.52),vec3(.64,.58,.68),top);
      // 侧面中景：风衣保持深炭色，红只沿朝向摄像头的上缘走一道，绿从下方 CRT 托起，形成脸上的分界线。
      float side=step(3.,iTime);
      float rk=mix(1.,.22,side);
      col+=red*(.014*rk+.3*glint+.035*top*rk)*(.61+.61*film);
      col+=under*pow(max(1e-6,-r.y),17.)*(.31+film);
      col+=mix(under,red,top)*(.3+.7*metal)*pow(max(1e-6,1.+dot(n,rd)),mix(3.,5.,side))*mix(1.,.45,side);
      if(h.y==2.){
        vec3 feather=pgHead(pgUpper(pelLocal(p)));
        float fiber=noise2(vec2(feather.y*1110.+feather.z*215.,feather.z*124.));
        col*=.82+.31*fiber;
      }
      if(h.y==3.||h.y==4.) {
        float drop=pow(max(1e-6,film),16.);
        col+=vec3(.17,.23,.18)*drop*(.5+1.2*glint);
        col+=red*.64*pow(max(1e-6,dot(r,normalize(vec3(-.5,.78,-.37)))),38.);
      }
    }
  }
  O=vec4(col,t);
}
`,
});
