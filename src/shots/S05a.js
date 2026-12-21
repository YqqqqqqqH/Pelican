/* S05「1997」   --only S05 同时打包两段。
   断口为原点，x 径向向外，z 顺行。A/B 使用相同的骨架、湿材质和镜头光学。
   第七节中心到落脚点 2.64 m，到舱口 3.60 m。 */
const LEAP = (() => {
  const jump=1.8, resume=6.3, land=7.8, slow=.05;
  const speed=212/3.6, run=30, foot=2.64, roof=LJ.TRACK_Y+4.1-LJ.B10_Y;
  const flightTime=(resume-jump)*slow, air=flightTime+land-resume;
  const angle=.43, R=LJ.TRACK_R;
  const target=[R*cos(angle)-LJ.B10_RE,roof,R*sin(angle)];
  const clock=t=>min(t-jump,0)+clamp(t-jump,0,resume-jump)*slow+max(0,t-resume);
  const train=t=>angle+((clock(t)-air)*run+6.5*LJ.CAR_P-foot)/R;
  function path(t){
    const dt=clock(t);
    // 前景跟拍只取引桥最后一段，给护栏的铭牌留出阅读时间。
    if(dt<0)return [0,0,dt*(3.36+.77*dt*dt)];
    if(dt<=flightTime)return [0,dt*(7.2-4.9*dt),speed*dt];
    // 以实际车速和屋顶切线结束三次曲线，展翼后先升后俯冲。
    const d=land-resume, u=clamp((t-resume)/d), v=u*(1-u);
    const a=path(resume), out=[0,7.2-9.8*flightTime,speed];
    const end=[-run*sin(angle),-3.1,run*cos(angle)];
    return a.map((x,i)=>lerp(x,target[i],smooth(u))+d*v*((1-u)*out[i]-u*end[i]));
  }
  function flight(t){
    const dt=clock(t), p=path(t);
    const orbit=sstep(jump,resume,t), dive=sstep(resume,land,t);
    const lift=sstep(jump,3.05,t), open=sstep(2.38,3.94,t)*(1-.71*sstep(7.52,7.89,t));
    const yaw=-.48*sstep(5.85,6.99,t)+.91*sstep(6.99,land,t);
    const pitch=.31*sin(PI*dive);
    const bikeFall=clamp((t-jump)/(resume-jump),0,1)+max(0,t-resume)*1.9;
    const bike=[-2.41*bikeFall,p[1]-1.57*bikeFall*bikeFall-.24*lift,p[2]-1.91*bikeFall];
    return {p,dt,orbit,dive,lift,open,yaw,pitch,bike,bikeFall};
  }
  function camera(t){
    const {p,orbit,dive,dt}=flight(t);
    const pull=sstep(resume,7.57,t);
    const az=(178+51*sstep(.43,jump,t)+200*orbit-86*dive)*PI/180;
    const el=keyf([[0,.08],[1.8,.13],[3.45,.81],[4.38,1.03],[5.51,.64],[6.3,-.236],[7.42,.52],[7.8,.39]],t);
    // 翼展在俯拍时横过画幅短边。随环绕放宽视角，转为仰拍时抬高取景中心。
    const high=exp(-(((t-4.66)/.72)**2)), up=exp(-(((t-6.28)/.35)**2));
    const r=4.14+1.07*sin(PI*orbit)**2+.16*up+17.75*pull;
    const tar=vadd(p,[0,.84+.034*sin(orbit*PI)+.074*up-.85*pull,.18+.26*cos(PI*orbit)+1.22*pull]);
    const j=shake(dt,.013,8.2,8);
    const pos=vadd(vadd(tar,[r*cos(az)*cos(el),r*sin(el),r*sin(az)*cos(el)]),j);
    return {pos,tar,lens:35-11.4*high-13*pull,roll:.033*sin(t*2.18)-.084*sin(PI*orbit)+.129*sin(PI*dive)};
  }
  function params(t){
    const {p,dt,lift,open,yaw,pitch,bike,bikeFall}=flight(t);
    return [...p,yaw, dt,lift,open,pitch, ...bike,bikeFall, train(t),sstep(1.77,1.95,t)*(1-sstep(6.23,6.43,t)),sstep(2.12,2.72,t),sstep(7.36,land,t)];
  }
  function post(t){
    const hold=sstep(1.78,1.91,t)*(1-sstep(6.26,6.42,t)), far=sstep(resume,7.44,t);
    const cam=camera(t);
    return {focus:vlen(vsub(cam.pos,cam.tar))-.12,aperture:(.0047+.0033*hold)*(1-far*.93),
      maxCoc:.024,rain:[(1-hold)*.85,1.07-.6*far,1.33,.58],lensRain:.15*(1-hold),
      streak:.36,streakThr:2.26,streakCol:[.13,.54,1],bloom:.41,bloomThr:1.34,
      grain:.039,ca:.26,distort:.042,weave:.12,vig:.53,contrast:1.12,expo:.77,
      flash:.19*exp(-abs(t-6.31)*19)+sstep(7.735,land,t),flashCol:[.82,.94,1.]};
  }
  function hud(c,t,{W,H,letter}){
    const alpha=fadeIO(t,2,6.32,.16);
    if(!alpha)return;
    const x=W*.044,y=letter+65;
    c.save(); c.globalAlpha=alpha;
    c.shadowColor='#030917'; c.shadowBlur=9;
    HUD.line(c,x,y-27,x,y+4,{color:HUD.cyan,width:3,glow:0});
    HUD.text(c,'拦截窗口',x+16,y,{size:25,weight:600,glow:0});
    HUD.text(c,'00:03',x+140,y+1,{size:37,weight:600,color:HUD.white,glow:0});
    HUD.text(c,'时间感知 × 0.05',W-x,H-letter-45,{size:29,weight:600,align:'right',glow:0});
    c.restore();
  }
  const common=`
const vec3 BLUE5=vec3(.095,.48,1.), CY5=vec3(.021,.83,1.);
const vec3 GOLD5=vec3(1.,.34,.064), ROSE5=vec3(1.,.026,.186);
float glow5(float x){return 1./(1.+x*x);}
float band5(float x,float halfW,float aa){return 1.-smoothstep(halfW-aa,halfW+aa,abs(x));}
vec2 slab5(vec3 p,vec3 d,vec3 h){
  vec3 inv=1./mix(vec3(1e-6),d,greaterThan(abs(d),vec3(1e-6)));
  vec3 a=(-p-h)*inv,b=(h-p)*inv,mn=min(a,b),mx=max(a,b);
  return vec2(max(0.,max(mn.x,max(mn.y,mn.z))),min(mx.x,min(mx.y,mx.z)));
}
vec3 city5(vec3 ro,vec3 d,float clock){
  float a=atan(d.x,d.z+1e-7),h=d.y/max(length(d.xz),.001);
  float mist=noise2(vec2(4.*a+clock*.06,7.*h));
  vec3 sky=mix(vec3(.075,.134,.25),vec3(.008,.016,.044),smoothstep(-.18,.93,h))*(.62+.74*mist);
  sky+=vec3(.173,.029,.094)*glow5((h-.07)*3.)*glow5((d.z+.51)*3.);
  for(int k=ZERO;k<3;k++){
    float layer=float(k), dst=385.-layer*119.;
    float u=a*dst+dot(ro.xz,vec2(d.z,-d.x))*.73;
    float v=h*dst+ro.y;
    float pitch=31.-layer*3.;
    float block=floor(u/pitch), x=(fract(u/pitch)-.5)*pitch;
    vec3 seed=hash32(vec2(block,layer+.42));
    float edge=abs(x)-pitch*(.323+.135*seed.y);
    float top=seed.x*seed.x*154.-21.-step(-2.,edge)*10.;
    if(v>top||edge>0.)continue;
    vec2 g=vec2(u*.54,v*.294), w=fract(g)-.5;
    vec3 light=hash32(floor(g)+seed.z);
    float pane=band5(w.x,.328,.074)*band5(w.y,.27,.07);
    float lit=step(.4+seed.z*.35,light.x)*(.24+.76*light.y);
    vec3 b=vec3(.013,.023,.054)*(.44+seed.z);
    b+=mix(vec3(.22,.58,1.),vec3(1.,.49,.21),seed.z)*lit*pane*.62;
    b+=BLUE5*.1*glow5((edge+1.4)*4.)+vec3(.035,.05,.071)*band5(w.y,.44,.046);
    vec3 neon=mix(ROSE5,CY5,step(.52,seed.y));
    float signX=x+pitch*.213,signY=v-top+9.;
    if(seed.y>.21){
      vec2 uv=vec2(signX/4.8+.5,signY/5.);
      vec2 text5=txtV(uv,T_W_GINGA);
      b+=neon*(3.8*text5.x+.8*text5.y+.13)*band5(signX,2.6,.08)*band5(signY+6.4,9.,.2);
      b+=neon*.37*glow5(signX*.24)*glow5((signY+6.)*.09);
    }
    b+=neon*1.65*glow5((v-top+1.6)*4.);
    b+=vec3(1.,.022,.007)*4.*glow5(length(vec2(x,top-v))*2.)*step(.25,sin(clock*5.+seed.z*25.));
    sky=mix(sky,b,.51+.197*layer);
  }
  return sky;
}
// 角色和车各在局部包围盒内求交。跨白闪用同一个几何与湿材质函数。
PelPose ps5;
vec3 actorLocal(vec3 p){
  p-=iP[0].xyz;
  p.xz*=rot(iP[0].w);
  p.y-=.55; p.yz*=rot(iP[1].w); p.y+=.55;
  return p;
}
vec3 actorWorld(vec3 p){
  p.y-=.55; p.yz*=rot(-iP[1].w); p.y+=.55;
  p.xz*=rot(-iP[0].w);
  return p+iP[0].xyz;
}
void prep5(){
  ps5=pelPose();
#ifdef ROOF
  pelRoofPose(ps5);
  ps5.time=iP[1].x; ps5.crouch=iP[1].y;
  ps5.lean=iP[2].x; ps5.nod=iP[2].y;
  ps5.headYaw=iP[2].z; ps5.coat=iP[2].w;
  ps5.handL=vec4(iP[3].xyz,1.);
#else
  float lift=iP[1].y;
  pelGlidePose(ps5,iP[1].z);
  ps5.time=iP[1].x; ps5.ride=1.-lift;
  ps5.pedal=-11.8*(12.+ps5.time);
  ps5.lean=mix(.04,.84,lift)+.09*iP[1].w;
  ps5.nod=mix(-.54,-.38,lift)+.04*sin(3.*iTime);
  ps5.headPitch=.24; ps5.headYaw=.20*sin(iTime*1.36);
  ps5.flap=iTime*1.9+2.1;
  ps5.crouch=.42*iP[3].w;
  ps5.coat=.52+.18*lift;
#endif
  pelPrep(ps5);
#ifndef ROOF
  // 提起双脚，足尖向后收。骑行端沿用 S04 的踏板行程。
  for(int j=ZERO;j<2;j++){
    float side=j==0?1.:-1.;
    vec3 goal=pelFootTarget(ps5,side,PG_ROOT);
    goal=mix(goal,vec3(side*.125,.23,-.342+.066*side),lift*(1.-iP[3].w));
    vec3 knee,foot;
    pelIK(PG_HIP[j],goal,.222,.283,normalize(vec3(side*.15,.1,1.)),knee,foot);
    PG_K[j]=knee; PG_A[j]=foot;
  }
#endif
}
// 以 v3 背缝和展开相位为翼根。镜像一侧，让翼弦随翼展收尖，前缘抬起、后缘下垂。
#ifndef ROOF
float fans5(vec3 q){
  q.x=abs(q.x);
  vec3 v=q-PG_WR[0];
  float len=PG_WL,w=ps5.wing;
  float x=dot(v,PG_WS[0]),z=dot(v,PG_WC[0]),y=dot(v,PG_WN[0]);
  float u=sat(x/len);
  float chord=.265+w*(.372-.33*u-.25*glow5(u*7.));
  float front=-.086-.139*sin(u*PI)+.13*u;
  float blade=sat((z-front)/chord);
  float arc=.072*sin(PI*blade)+w*(.137*sin(u*PI)+.14*u*u);
  // PG_WN 指向翼的上表面。向下弯曲的长覆羽在逆光下显出分层。
  y-=arc-.22*blade;
  float lane=fract((x-.41*z)*14.5)-.5;
  float aft=front+chord+.035*(1.-4.*lane*lane);
  float planar=max(max(-x,x-len*.81),max(front-z,z-aft));
  float feather=max(planar,abs(y)-mix(.048,.014,blade));
  if(x>len*.54){
    for(int j=ZERO;j<5;j++){
      float k=float(j)*.25, a=(-.28+1.06*k)*w;
      vec2 start=vec2(len*.745,.001+k*.227);
      vec2 r=vec2(x,z)-start,axis=vec2(cos(a),sin(a));
      float l=len*(.336-.076*k);
      float s=sat(dot(r,axis)/l);
      float width=mix(.049,.01,s);
      float side=length(r-axis*l*s)-width;
      float vane=max(side,abs(y-.065*s*s*(1.-k))-.011);
      feather=min(feather,vane);
    }
  }
  return feather*.63;
}
#endif
float hero5(vec3 p,out float mat){
  vec3 q=pgUpper(p);
  vec3 a=q; a.x*=.84;
  float d=sdTaper(a,vec3(0,.51,0),vec3(0,.87,0),.184,.177);
  d=smin(d,sdEllipsoid(q-vec3(0,.916,-.02),vec3(.24,.075,.142)),.054);
  float collar=sdTaper(q,vec3(0,.93,-.04),vec3(0,1.13,-.055),.153,.116);
  d=smin(d,max(abs(collar)-.011,q.y-1.15+.29*q.z),.026);
  vec3 cloth=p-PG_ROOT-vec3(0,.56,0);
  float amp=ps5.coat;
#ifdef ROOF
  amp+=.35;
#endif
  vec3 axis=normalize(vec3(0,-1.+amp*.63,-amp*1.16));
  float l=dot(cloth,axis);
  vec2 h=vec2(cloth.x*.87,dot(cloth,cross(axis,vec3(1,0,0))));
  float ang=atan(h.x,h.y+1e-7), u=sat(l/.4);
  float wave=.038*sin(ang*5.-ps5.time*28.)+.025*sin(ang*9.+ps5.time*35.);
  wave*=smoothstep(.018,.155,length(h));
  float hem=length(h)-.17-u*(.093+.5*wave);
  // 纵向褶裥加圆角断面，衣摆读作湿布而不是平板。
  hem+=(.004+.013*u)*sin(ang*11.+l*9.-ps5.time*7.);
  hem=smax(hem,smax(l-.362-amp*.065-wave,-l-.08,.04),.03);
#ifdef ROOF
  hem=max(hem,.105+.05*sin(12.*p.z+ps5.time*9.)-p.y);
#endif
  d=smin(d,.59*hem,.05);
#ifndef ROOF
  float vent=sdBox(vec3(abs(q.x)-.09,q.y-.789,q.z+.179),vec3(.005+.033*iP[3].z,.15,.061));
  d=smax(d,-vent,.005);
#endif
  mat=1.;
  if(abs(p.x)<.42){
    float neck=min(sdTaper(q,PG_N0,PG_N2,.065,.053),sdTaper(q,PG_N2,PG_N4,.053,.045));
    if(neck<d)mat=2.;
    d=smin(d,neck,.028);
    vec3 head=pgHead(q);
    if(length(head-vec3(0,0,.18))<.67){
      // 骑行和远景只画闭合喙，尺寸与 v3 的挂点相同。
      float hd=sdEllipsoid(head,vec3(.068,.076,.104));
      if(hd<d)mat=2.;
      d=smin(d,hd,.028);
      vec3 snout=head; snout.y+=.171*(head.z-.031);
      float upper=sdTaper(snout*vec3(.72,1.,1.),vec3(0,0,.067),vec3(0,0,.5),.028,.011);
      float pouch=sdEllipsoid(snout-vec3(0,-.053,.25),vec3(.034,.055,.204));
      if(upper<d){d=upper;mat=3.;}
      if(pouch<d){d=pouch;mat=4.;}
      float eye=length(head-PEL_EYE_C)-.014;
      if(eye<d){d=eye;mat=8.;}
      vec3 hat=(q-PG_HAO)*PG_HAB; hat.yz*=rot(.035); hat.y-=.009;
      float brim=max(length(hat.xz*vec2(1.,.925))-.159,abs(hat.y-.71*hat.z*hat.z)-.005);
      float crown=max(sdTaper(hat,vec3(0,.01,0),vec3(0,.102,0),.085,.074),abs(hat.y-.051)-.055);
      crown=max(crown,hat.y-.096-.01*sat(abs(hat.x)*17.));
      float felt=min(brim,crown);
      if(felt<d){d=felt;mat=abs(hat.y-.024)<.012?6.:5.;}
    }
  }else d=min(d,abs(p.x)-.28);
  for(int i=ZERO;i<2;i++){
    vec3 e=PG_E[i],k=PG_K[i],f=PG_A[i];
    float arm=smin(sdTaper(q,PG_S[i],e,.07,.059),sdTaper(q,e,PG_H[i],.06,.047),.02);
    if(arm<d){d=arm;mat=1.;}
    float hand=sdCapsule(q,PG_H[i],PG_H[i]+PG_FD[i]*.06,.027);
    if(hand<d){d=hand;mat=10.;}
    float leg=min(sdCapsule(p,PG_HIP[i],k,.044),sdTaper(p,k,f,.037,.03));
    leg=min(leg,length(p-f-vec3(0,-.018,0))-.033);
    if(leg<d){d=leg;mat=15.;}
    float shoe=sdEllipsoid(p-f-vec3(0,-.046,.035),vec3(.048,.022,.074));
    if(shoe<d){d=shoe;mat=9.;}
  }
#ifndef ROOF
  if(ps5.wing>.01){
    float wing=fans5(q);
    if(wing<d){d=wing;mat=10.;}
  }
#endif
  return d;
}
#ifndef ROOF
float cycle5(vec3 p,out float mat){
  vec3 a=p-vec3(0,.302,.01);
  float r=length(vec2(a.y,abs(a.z)-.51));
  float tire=length(vec2(r-.28,a.x))-.022;
  float light=length(vec2(r-.253,a.x))-.01;
  vec3 seat=vec3(0,.68,-.21), fork=vec3(0,.58,.37), crank=vec3(0,.37,-.02);
  float tube=min(sdCapsule(p,seat,fork,.017),sdCapsule(p,seat,crank,.019));
  tube=min(tube,min(sdCapsule(p,crank,fork,.019),sdCapsule(p,seat,vec3(0,.5,-.37),.017)));
  tube=min(tube,sdCapsule(p,fork,vec3(0,.7,.45),.018));
  tube=min(tube,sdCapsule(p,vec3(-.2,.7,.45),vec3(.2,.7,.45),.015));
  tube=min(tube,sdEllipsoid(p-seat,vec3(.055,.032,.133)));
  // 曲柄朝向和脚踝目标共用相位。按车架左右镜像两只踏板。
  vec3 b=p-crank;
  float side=b.x<0.?-1.:1.;
  vec3 end=vec3(side*.057,.115*side*sin(ps5.pedal),.115*side*cos(ps5.pedal));
  tube=min(tube,sdCapsule(b,vec3(side*.057,0,0),end,.012));
  tube=min(tube,sdBox(b-end-vec3(side*.045,-.029,0),vec3(.052,.009,.036)));
  tube=min(tube,max(length(b.yz)-.053,abs(b.x)-.058));
  float body=min(tire,tube);
  mat=light<body?19.:18.;
  return min(body,light);
}
#endif
float map(vec3 p,bool bike,out float mat){
#ifndef ROOF
  if(bike)return cycle5(p,mat);
#endif
  return hero5(p,mat);
}
vec3 surface5(vec3 p,vec3 n,vec3 d,float m){
  int id=clamp(int(m),0,19);
  vec3 albedo=PM_ALB[id];
  float f=fresnel(n,d,.041);
  float gr=noise3(p*vec3(142.,130.,59.));
  if(id==10)gr=mix(.56,gr,.49);
  vec3 r=reflect(d,n);
  float coat=id==1?1.:0.;
  vec3 emi=vec3(0);
  if(id==1){
    vec3 q=pgUpper(p);
    float fold=sin(q.x*69.+q.y*15.+noise3(8.*q)*5.);
    albedo*=1.69+.81*fold;
    float seam=glow5((abs(q.x)-.095+(q.y-.85)*.27)*288.)*step(.11,q.z);
    emi=vec3(.06,.1,.14)*seam;
#ifndef ROOF
    emi+=CY5*glow5((abs(q.x)-.1)*130.)*step(q.z,-.085)*step(.62,q.y)*iP[3].z*(1.-ps5.wing);
#endif
  }
  if(id==10){
    float u=abs(p.x);
    float flute=fract(15.38*u+1.5*p.z);
    albedo*=mix(vec3(.78,.92,1.),vec3(.031,.064,.11),smoothstep(.74,1.43,u));
    float tiers=fract(7.*p.z+u*1.72+.25*flute);
    albedo*=.46+.14*flute+.19*gr+.21*tiers;
    albedo*=1.-.58*smoothstep(1.05,1.31,u);
  }
  if(id==4)emi+=vec3(.16,.037,.015);
  if(id==7||id==13)albedo=vec3(.013);
  if(id==8)emi=vec3(6.,.01,.001);
  if(id==19)emi=CY5*3.2;
  vec3 key=normalize(vec3(.57,.52,.61));
  vec3 light=vec3(.11,.18,.32)+vec3(.74,.86,1.)*sat(dot(n,key));
  light+=GOLD5*(.31+1.37*sat(-n.y))*(.64+.36*gr);
  vec3 rim=CY5*sat(.5-.56*n.z)+ROSE5*sat(-n.x);
  vec3 spec=BLUE5*.53*glow5((r.y-.12)*7.)+GOLD5*.6*glow5((r.z+.62)*9.);
  spec+=vec3(1.2,1.4,1.72)*pow(max(dot(r,key),1e-6),27.);
  vec3 col=albedo*light*(.75+.53*gr)+emi;
  col+=(rim*.51+spec*(.64+.57*coat))*(f+.055)*(.5+gr);
#ifdef ROOF
  if(iP[1].x>=9.2&&iP[1].x<10.6){
    // 桥下只留下前一节电弧照向角色的冷光，压暗背光面的衣料。
    float arc=sat(dot(n,normalize(vec3(-.08,.1,1.))));
    col*=.42+1.72*arc+f*.58;
  }
#endif
  return col;
}
void actors5(vec3 ro,vec3 rd,inout float depth,inout vec3 col){
  prep5();
  for(int pass=ZERO;pass<2;pass++){
    bool bike=pass==1;
    vec3 o=actorLocal(ro),d=rd;
    d.xz*=rot(iP[0].w); d.yz*=rot(iP[1].w);
    vec3 size=vec3(.55+ps5.wing*1.36,.99,1.10);
    vec3 center=vec3(0,.75,.23);
#ifdef ROOF
    if(bike)break;
#else
    if(bike){
      if(iP[2].w>3.12)break;
      o=ro-iP[2].xyz-vec3(0,.38,0); d=rd;
      o.xy*=rot(-iP[2].w*.54);d.xy*=rot(-iP[2].w*.54);
      o.yz*=rot(iP[2].w*4.86);d.yz*=rot(iP[2].w*4.86);
      o.y+=.38; center=vec3(0,.38,0);size=vec3(.235,.405,.868);
    }
#endif
    vec2 span=slab5(o-center,d,size);
    float t=span.x, limit=min(span.y,depth);
    if(t>=limit)continue;
    vec3 n=vec3(0); int ph=-1; float mat=-1.;
    for(int j=ZERO;j<90;j++){
      vec3 e=.57735*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
      float m; float h=map(o+t*d+(ph>=0?e*.00071:vec3(0)),bike,m);
      if(ph>=0){n+=e*h;ph++;if(ph==4)break;continue;}
      if(h<.00034+.00024*t){mat=m;ph=0;continue;}
      t+=h*.88;
      if(j>=85||t>limit)break;
    }
    if(ph<4)continue;
    n/=max(length(n),1e-6);
    depth=t;
    col=surface5(o+d*t,n,d,mat);
  }
  vec3 eye=actorWorld(pelFromUpper(PG_HO+PG_HB*PEL_EYE_C,ps5));
  col+=vec3(1.,.007,.001)*pointGlow(ro,rd,depth+.044,eye,.024)*2.5;
}
`;
  const canyon=`
// 从断桥切平面看龙脊。沿射线依次和九个真实高度的桥面求交，不步进远处灯带。
vec3 gorge5(vec3 o,vec3 d,inout float depth){
  float clock=iP[1].x;
  vec3 col=city5(o,d,clock);
  if(d.y>=-.015)return col;
  for(int i=ZERO;i<10;i++){
    float j=float(i)-1.;
    float y=i==0?-LJ_B10_Y:ljRingH(j)-LJ_B10_Y;
    float t=(y-o.y)/d.y;
    if(t<0.||t>=depth||t>470.)continue;
    vec3 p=o+d*t;
    vec2 xz=p.xz+vec2(LJ_B10_RE,0.);
    float r=length(xz), a=atan(xz.y,xz.x+1e-6);
    float x=r-ljRingR(j);
    float s=a*r;
    vec3 c=vec3(.012,.021,.053);
    if(i==0){
      vec2 q=xz*.047;
      float shop=step(.54,hash12(floor(q*12.)));
      c+=mix(GOLD5,BLUE5,step(.35,noise2(q)))*shop*noise2(q*6.)*.55;
      c*=.18+.82*step(.37,fract(q.x));
    }else{
      float hw=j>7.5?10.5:LJ_HW;
      float edge=hw-abs(x-(j>7.5?4.:0.));
      if(edge<0.)continue;
      float dir=x<0.?-1.:1.;
      float lane=abs(mod(x,3.12)-1.56);
      float run=s-17.*clock*dir, h=fract(run/14.);
      vec3 strip=dir>0.?vec3(1.,.018,.008):vec3(.49,.76,1.);
      float streak=glow5(lane*3.3)*(.073+2.67*glow5((h-.5)*5.9)*step(.24,hash11(floor(run/14.)+j)));
      if(j>7.5&&x>2.5)streak=0.;
      float wet=noise2(vec2(s*.16,x*2.4));
      c+=strip*(streak+wet*.064)+GOLD5*glow5((edge-.41)*3.)*1.3;
      c+=GOLD5*glow5((fract(s/32.)-.5)*13.)*glow5(edge*.27)*2.3;
      c+=vec3(.06,.16,.28)*wet;
    }
    float fog=exp(-t*.0098);
    col=mix(vec3(.036,.079,.143),c,fog);
    depth=t;
  }
  // 九条匝道共享一张斜率固定的圆锥面。先求交，再按圆周最近的匝道裁剪。
  vec2 radial=o.xz+vec2(LJ_B10_RE,0.);
  float top=o.y+LJ_B10_Y-LJ_H0+LJ_SLOPE*LJ_R0;
  float m=LJ_SLOPE*LJ_SLOPE;
  float qa=d.y*d.y-m*dot(d.xz,d.xz);
  float qb=top*d.y-m*dot(radial,d.xz);
  float qc=top*top-m*dot(radial,radial);
  float disc=qb*qb-qa*qc;
  if(disc>0.){
    float t=qc/max(-qb+sqrt(max(disc,0.)),1e-5);
    vec2 p=radial+t*d.xz;
    float r=length(p);
    if(t>0.&&t<depth&&r>LJ_R0&&r<LJ_R8){
      vec4 lane=ljRampLocal(r,atan(p.y,p.x+1e-6)+LJ_B10_A1);
      if(abs(lane.x)<LJ_RAMP_HW){
        float dir=sign(lane.x);
        vec3 hue=dir>0.?vec3(1.,.024,.004):vec3(.54,.8,1.);
        float w=glow5((abs(lane.x)-2.1)*2.8);
        float dash=fract(lane.y/11.-dir*clock*1.53+lane.z);
        vec3 c=vec3(.044,.087,.15)+hue*w*(.61+3.2*dash);
        c+=BLUE5*.7*glow5((abs(lane.x)-4.)*3.);
        depth=t;col=mix(vec3(.036,.079,.143),c,exp(-t*.011));
      }
    }
  }
  return col;
}
void express5(vec3 o,vec3 d,inout float depth,inout vec3 col){
  if(d.y>=-.035)return;
  for(int i=ZERO;i<8;i++){
    float a=iP[3].x-(float(i)+.5)*LJ_CAR_P/LJ_TRACK_R;
    vec3 center=ljPolar(a,LJ_TRACK_R,LJ_TRACK_Y-LJ_B10_Y)-vec3(LJ_B10_RE,0,0);
    vec3 p=o-center,rd=d; p.xz*=rot(a);rd.xz*=rot(a);
    vec2 span=slab5(p-vec3(0,2.18,0),rd,vec3(1.61,1.92,LJ_CAR_L*.5));
    if(span.y<=span.x||span.x>=depth)continue;
    depth=span.x;
    vec3 hit=p+rd*depth;
    float l=hit.z;
    float seam=glow5((abs(l)-8.44)*6.);
    float pane=band5(fract(l/1.64)-.5,.38,.04)*band5(hit.y-2.53,.72,.07);
    vec3 c=vec3(.035,.089,.156)+GOLD5*.68*glow5((hit.y-1.29)*13.);
    c+=vec3(1.,.54,.17)*(pane*2.2+.24*glow5((hit.y-2.6)*1.7));
    if(hit.y>4.098){
      float panel=band5(hit.x,1.07,.01)*band5(l,6.4,.1);
      float hatch=band5(l-3.6,.69,.03)*band5(hit.x,.69,.03);
      c=vec3(.087,.16,.237)*(.54+noise2(hit.xz*2.)-.34*panel);
      c+=BLUE5*glow5((abs(hit.x)-1.29)*17.)*.8;
      c+=GOLD5*.49*glow5((fract(l*.57)-.5)*16.);
      if(i==6){
        c=mix(c,vec3(.43,.55,.59),hatch);
        c=mix(c,vec3(.035,.062,.098),band5(l-LJ_CAB_X,.85,.05)*band5(hit.x,.55,.04));
        c+=vec3(1.,.007,.002)*glow5((l-LJ_CAB_X-.75)*12.)*band5(hit.x,.45,.04);
      }
    }
    col=mix(c*(1.-.7*seam),vec3(.052,.09,.16),smoothstep(2.,166.,depth)*.67);
  }
}
void bridge5(vec3 o,vec3 d,inout float depth,inout vec3 col){
  const float rail=2.42;
  float clock=iP[1].x;
  if(d.y<-.001){
    float t=-o.y/d.y;
    vec3 p=o+t*d;
    float x=p.x, z=p.z;
    float chip=noise2(p.xz*9.);
    if(t>0.&&t<depth&&abs(x)<2.63&&z<.045+.13*(chip-.5)){
      depth=t;
      float tar=noise2(p.xz*vec2(3.,.5));
      float wet=noise2(p.xz*vec2(79.,11.));
      col=vec3(.024,.049,.08)*(.53+tar+wet);
      float wear=step(.2,chip)*(.56+.44*tar);
      col+=GOLD5*(.36*band5(abs(x)-2.,.073,.004)+.37*band5(z+.62,.113,.017))*wear;
      col+=vec3(.16,.29,.47)*glow5((x-1.4)*1.8)*tar;
      col*=1.-.82*glow5((fract(z*.24)-.5)*163.);
      // 粗糙湿面只反射自发光的轮圈、警示灯。
      vec3 m=reflect(d,normalize(vec3(.03*(wet-.5),1.,.061*(chip-.5))));
      if(abs(m.x)>.001){
        float f=-x/m.x;
        vec3 b=p+m*f-iP[2].xyz;
        float rim=length(vec2(b.y-.302,abs(b.z-.01)-.51));
        if(f>0.)col+=CY5*glow5((rim-.253)*32.)*(.5+wet*1.75)*(1.-smoothstep(.1,.56,iP[2].w));
      }
      col+=CY5*glow5(x*3.)*glow5((iP[2].z-z)*1.5)*(.26+wet);
      col+=GOLD5*glow5((z+2.5)*1.1)*(.1+.61*tar);
    }
  }
  if(abs(d.z)>.001){
    float t=-o.z/d.z;
    vec3 p=o+t*d;
    if(t>0.&&t<depth&&p.y<0.&&p.y>-.88&&abs(p.x)<2.63){
      depth=t;col=vec3(.034,.047,.079)*(.43+noise2(p.xy*14.));
      col+=GOLD5*glow5((p.y+.09)*39.)*step(.5,fract(p.x*2.3+p.y));
    }
  }
  if(abs(d.x)>.001){
    float t=(rail-o.x)/d.x;
    vec3 p=o+t*d;
    float z=p.z;
    if(t>0.&&t<depth&&z<0.&&p.y>0.){
      float pillar=abs(fract((z+.22)*.5+.5)-.5);
      if(p.y<.31||abs(p.y-.81)<.044||abs(p.y-.52)<.026||(pillar<.025&&p.y<1.02)){
        depth=t;
        col=vec3(.041,.069,.104)*(.35+noise2(p.zy*8.));
        col+=GOLD5*.81*glow5((p.y-.85)*92.);
        col+=vec3(1.,.048,.01)*4.*step(pillar,.025)*step(.9,p.y);
      }
      vec2 q=vec2(z+2.43,p.y-1.859); q*=rot(.042);
      vec2 b=abs(q);
      if(b.x<1.925&&b.y<.455){
        depth=t-.006;
        float rust=.53*noise2(q*4.5)+.39*noise2(q*16.), speck=noise2(q*145.);
        float inner=min(1.925-b.x,.455-b.y);
        float wear=smoothstep(.47,.66,rust-speck*.11+.16*glow5(inner*9.));
        vec3 iron=mix(vec3(.063,.101,.108),vec3(.29,.057,.013),wear);
        float edge=glow5((inner-.061)*102.);
        vec2 uv=vec2(7.+q.x*4.02,.5+q.y*2.18);
        vec2 letters=txt(uv,T_STOP5);
        float bolt=length(b-vec2(1.804,.342));
        col=iron*(.35+speck)+vec3(1.,.64,.247)*(edge*.62+letters.x*1.35+.24*letters.y)*(1.-.42*wear);
        col+=GOLD5*(.056+glow5((q.x+.91)*1.46)*.12);
        col=mix(col,vec3(.64,.44,.24)*(.48+.42*sin(b.y*121.)),band5(bolt,.031,.004));
      }
      if(abs(b.x-1.65)<.028&&p.y<1.52){depth=t;col=vec3(.088,.122,.18);}
    }
  }
}
// 冻结雨滴在世界坐标中分布。逐格走到下一个轴平面，解析求近球根，不调用主距离场。
void drops5(vec3 o,vec3 d,inout float depth,inout vec3 col){
  float hold=iP[3].y;
  if(hold<.001)return;
  const float cell=.71;
  vec3 grid=floor(o/cell), dir=mix(vec3(-1),vec3(1),greaterThan(d,vec3(0)));
  vec3 stride=cell/max(abs(d),vec3(.00001));
  vec3 farT=(.5+dir*(.5-fract(o/cell)))*stride;
  float start=0.;
  for(int j=ZERO;j<16;j++){
    float next=min(farT.x,min(farT.y,farT.z));
    vec3 seed=hash32(grid.xy+grid.z*vec2(47.3,71.1));
    vec3 center=(grid+.09+seed*.82)*cell;
    vec3 k=center-o;
    float t=dot(k,d),radius=(.007+.021*seed.y*seed.y)*hold;
    vec3 diff=k-d*t;
    float disc=radius*radius-dot(diff,diff);
    if(disc>0.&&t>.54&&t<depth&&t<15.){
      float hit=t-sqrt(max(0.,disc));
      vec3 n=(hit*d-k)/radius;
      vec3 f=reflect(d,n);
      vec3 rim=mix(CY5,ROSE5,step(.54,seed.x));
      float ref=glow5((f.y+.36)*7.)+.64*glow5((f.x-.34)*9.);
      float pearl=glow5(length(f-vec3(.36,.74,.57))*6.);
      col=col*.21+rim*(ref*2.3+.37*fresnel(n,d,.06))+vec3(.6,.91,1.)*4.*pearl+GOLD5*.6*glow5(f.y*12.);
      depth=hit; break;
    }
    vec3 mask=step(farT,vec3(next));
    grid+=dir*mask; farT+=mask*stride;
    start=next;
    if(start>=min(depth,15.))break;
  }
}
void mainImage(out vec4 O,vec2 fc){
  vec2 uv=(fc-iResolution.xy*.5)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/(2.39*iResolution.y)+.013){O=vec4(0,0,0,1e3);return;}
  vec3 o=iCamPos,d=engineRay(fc);
  float depth=1e3;
  vec3 col=gorge5(o,d,depth);
  express5(o,d,depth,col);
  bridge5(o,d,depth,col);
  actors5(o,d,depth,col);
  float glint=exp(-abs(iTime-3.64)*9.)+.52*exp(-abs(iTime-5.21)*9.);
  for(int j=ZERO;j<2;j++){
    vec3 tip=actorWorld(pelFromUpper(PG_WR[j]+PG_WS[j]*PG_WL,ps5));
    col+=BLUE5*glint*pointGlow(o,d,depth+.065,tip,.069)*5.1;
  }
  drops5(o,d,depth,col);
  O=vec4(max(col,0.),depth);
}
`;
  SHOT({id:'S05a',name:'1997 · 悬停',dur:land,camera,params,post,overlay:hud,
    phrases:{STOP5:'第十层 · 1997 年停建'},frag:common+canyon});
  return {common,land,foot,clock,train,path,angle,flight};
})();
