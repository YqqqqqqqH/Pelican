/* 轮胎、侧追、倒车三个机位共用随车坐标。路面切平面为 y=0，车头为 +z。
   S04c/S04e 复用本文件的骑行渲染器。D 直接共享下面的车队位置与着色。 */
const RIDE4 = (() => {
  const speed=CHASE.speed, radius=LJ.R8, period=TAU*radius;
  function pose(t) {
    const tuck=sstep(9.7,11.8,t);
    return PEL.pose({ride:1,lean:-.052+.013*sin(t*15.7)+.179*tuck,
      nod:-.56+.022*sin(8*t)-.054*tuck, headPitch:.25, headYaw:.045+.035*sin(t*2.8)});
  }
  function camera(k,s) {
    const u=s/CHASE.bar, t=s+k*CHASE.bar;
    if(k===1){
      const pos=vadd([1.535+.11*cos(u*PI),.15,.06+1.16*u],shake(t,.009,6.7,5));
      return {pos,tar:[0,.254+.008*sin(u*PI),.40+.17*u],lens:40,roll:-.063+.044*u};
    }
    if(k===2){
      const pos=vadd([13.37-.79*sin(PI*u),1.09+.51*cos(PI*u),-4.76+8.96*u],shake(t,.032,2.6,41));
      return {pos,tar:[0,.693,.21-.16*u],lens:135,roll:.079*sin(TAU*u+.4)};
    }
    // 摄影车收速。用 v3 的喙尖挂点定位最后一帧，摇移和抖动也随剩余间隙衰减。
    const tip=PEL.beakTip(pose(t)), approach=sstep(.23,1,u), lock=sstep(.61,1,u);
    const gap=.036+(1-u)*(2.43+1.27*u+1.19*u*u)*(1-.64*sstep(.85,1,u));
    const pos=vadd(vadd(tip,[gap*(.418-.357*lock-.18*sin(PI*u)),-.87*(1-approach)-.005,gap]),shake(t,.009*(1-lock),4,14));
    const tar=vlerp([.02,.665+.24*approach,.25],tip,lock);
    return {pos,tar,lens:24,roll:.04*(1-lock)*sin(8*u)};
  }
  // 灯位沿用 world.js 的车道哈希、占用率和弧长公式。D 的每一辆车均从这里投影。
  function fleet(t) {
    const out=[], rider=LJ.B10_A0*radius+(t-12)*speed;
    for(let l=0;l<2;l++){
      const seed=32+l, v=14+8*wHash(seed,77);
      const x=l===0?-1.75:1.75;
      for(const s of wLaneCars(period,-1,v,seed,t,0,period)){
        const a=(s-rider)/radius;
        if(cos(a)<.932) continue;
        out.push([(radius+x)*cos(a)-radius,(radius+x)*sin(a),sin(a),cos(a)]);
      }
    }
    return out.sort((a,b)=>abs(a[1])-abs(b[1])).slice(0,10);
  }
  // 近景按现有多普勒音效排车。侧追的双车相隔两帧，骑手从车道间 1.72 m 的空隙穿过。
  const passes=[[2.7,1],[3.25,-1],[3.85,1],[4.4,-1],[5.15,-1],[5.95,-1],[6.55-2/24,-1],[6.55,1],[7.16,-1],
    [9.9,-1],[10.55,1],[11.2,-1],[11.92,1]];
  function pack(k,s) {
    const t=s+k*CHASE.bar, ps=pose(t);
    // 贴地摄影机位于右侧车道边缘，留足整辆胶囊车的包围盒。
    const cars=passes.map(([time,side])=>[k===1&&side>0?2.91:side*1.76,(time-t)*(speed+17)+2.1]);
    cars.sort((a,b)=>abs(a[1])-abs(b[1]));
    return [t,ps.lean,ps.nod,ps.headYaw,...cars.slice(0,6).flat()];
  }
  function post(k,s){
    const close=k===1, chase=k===4, u=s/CHASE.bar;
    const cam=camera(k,s);
    const splash=close ? max(...[.55,1.15,1.85].map(a=>exp(-abs(s-a)*6))):0;
    const focus=chase ? vlen(vsub(cam.pos,PEL.beakTip(pose(s+9.6)))):vlen(vsub(cam.pos,cam.tar));
    return {rain:[close ? .49 : .66,close ? 1.28 : chase ? .12 : 1.39,1.25,.49],
      lensRain:close ? .22+.56*splash : chase ? .19*(1-u) : .075,
      aperture:close ? .013 : chase ? .009 : .0072,focus,maxCoc:.018,
      grain:.04,streak:.42,streakThr:2.6,streakCol:[.22,.53,1],bloom:close ? .39 : .47,bloomThr:1.25,
      ca:.24,distort:chase ? .05 : .023,contrast:1.09,vig:.62,lift:[.003,.004,.012],weave:.2};
  }

  const traffic=`
const vec3 ICE=vec3(.035,.86,1.), AMBER=vec3(1.,.34,.078);
const vec3 HEAD=vec3(.69,.84,1.), TAIL=vec3(1.,.017,.008);
float sq4(float x){return x*x;}
float soft4(float x){return 1./(1.+x*x);}
vec2 boxSpan(vec3 o,vec3 d,vec3 b){
  vec3 invD=1./mix(vec3(1e-6),d,greaterThan(abs(d),vec3(1e-6)));
  vec3 a=(-b-o)*invD, c=(b-o)*invD;
  vec3 lo=min(a,c), hi=max(a,c);
  return vec2(max(0.,max(lo.x,max(lo.y,lo.z))),min(hi.x,min(hi.y,hi.z)));
}
// 低矮的胶囊出租，朝 -z 行驶。灯罩、舷窗和轮毂均按曲面坐标着色。
float pod4(vec3 p) {
  float body=sdRoundBox(p-vec3(0,.56,0),vec3(.90,.365,2.19),.268);
  vec3 q=p-vec3(0,.883,.13); q.z*=.56;
  float cabin=sdEllipsoid(q,vec3(.787,.41,.831))*.88;
  vec3 a=abs(p);
  float tire=sdCylY(vec3(a.y-.313,a.x-.79,a.z-1.34),.114,.312);
  return min(smin(body,cabin,.16),tire);
}
void podHit(vec3 ro,vec3 rd,vec4 car,inout float depth,inout vec3 col){
  vec3 o=ro; o.xz-=car.xy;
  mat2 axes=mat2(car.w,-car.z,car.z,car.w);
  o.xz=axes*o.xz;
  vec3 d=rd; d.xz=axes*d.xz;
  vec2 span=boxSpan(o-vec3(0,.66,0),d,vec3(.94,.67,2.23));
  if(span.x>=min(depth,span.y))return;
  float t=span.x; int ph=-1; vec3 n=vec3(0);
  for(int j=ZERO;j<24;j++){
    vec3 e=.5773*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
    float h=pod4(o+d*t+(ph>=0?e*.004:vec3(0)));
    if(ph>=0){n+=h*e; ph++; if(ph==4)break; continue;}
    if(h<.002+t*.0007){ph=0;continue;}
    t+=h; if(t>=min(depth,span.y)||j>=19)return;
  }
  if(ph<4)return;
  depth=t; n/=max(length(n),1e-6);
  vec3 p=o+t*d, a=abs(p);
  vec3 f=reflect(d,n);
  float glass=smoothstep(.91,.963,p.y)*(1.-smoothstep(1.225,1.28,p.y));
  float belt=soft4((p.y-.716)*100.);
  float tire=step(.79,a.x)*step(length(vec2(a.z-1.34,p.y-.313)),.32);
  vec3 paint=mix(vec3(.021,.032,.069),vec3(.139,.077,.064),smoothstep(-.8,.8,car.x));
  float pillar=soft4((p.z-.23+.53*(p.y-.91))*27.);
  glass*=1.-.92*pillar;
  col=mix(paint,vec3(.008,.031,.042),glass)*(.38+.6*n.y)+vec3(.019,.027,.039);
  float split=smoothstep(-.24,.24,f.z);
  col+=mix(AMBER,ICE,split)*(.052+.86*soft4((f.y-.22)*25.))*(.55+.45*sin(f.z*5.+car.y));
  col*=1.-.47*pillar*smoothstep(.59,.79,a.x);
  col+=HEAD*(.24*soft4((p.y-.91)*120.)+.071*soft4((p.y-.34)*48.));
  col+=vec3(.21,.38,.57)*soft4(f.y*13.)*glass;
  col+=belt*vec3(.45,.17,.075);
  float edge=smoothstep(1.74,2.08,a.z);
  float lights=soft4((p.y-.59)*56.)*smoothstep(.26,.48,a.x);
  col+=edge*(p.z<0.?HEAD:TAIL)*(lights*12.+.24*soft4((p.y-.59)*14.));
  col+=edge*soft4((p.y-.39)*112.)*vec3(.22,.41,.61);
  float ring=length(vec2(a.z-1.34,p.y-.313));
  col=mix(col,vec3(.012,.014,.018)+HEAD*(.19*soft4((ring-.21)*75.)+.06*soft4((ring-.115)*39.)),tire);
}
`;

  const backdrop=`
vec3 city4(vec3 ro,vec3 d,float t) {
  float az=atan(d.x,d.z+1e-7);
  float y=d.y/max(length(d.xz),.008);
  vec3 c=mix(vec3(.093,.15,.227),vec3(.006,.011,.03),smoothstep(-.08,.75,y));
  float flow=t*58.889;
  // 不同纵深的街区、天台、水塔和灯箱。沿路的视差随距离衰减。
  for(int j=ZERO;j<2;j++){
    float i=float(j), range=mix(310.,96.,i);
    float u=az*range+flow*(.12+.7*i)*d.x;
    float cell=21.+i*4.;
    float id=floor(u/cell), x=fract(u/cell)-.5;
    vec3 h=hash32(vec2(id,2.3+i));
    float H=24.+102.*h.x*h.x;
    float v=y*range+ro.y;
    float cut=H-v-step(.26,abs(x))*h.z*12.;
    if(cut<0.||abs(x)>.44+.045*h.z)continue;
    float bands=smoothstep(.08,.18,abs(fract(v/3.47)-.5));
    vec2 g=vec2(u/1.72,v/3.47), q=fract(g)-.5;
    float lit=hash12(floor(g)+h.z);
    float pane=(1.-smoothstep(.27,.46,abs(q.x)))*(1.-smoothstep(.19,.34,abs(q.y)))*step(.46+.34*h.y,lit);
    vec3 col=mix(vec3(.014,.032,.064),vec3(.064,.105,.177),1.-i);
    col+=mix(vec3(.19,.45,.8),vec3(.77,.47,.26),h.z)*(.35+.85*i)*pane*lit;
    col*=.71+.29*bands;
    col+=vec3(.12,.19,.32)*soft4((abs(x)-.398)*84.);
    float side=(x-.19)*cell;
    vec3 neon=mix(vec3(1.,.025,.31),ICE,step(.55,h.x));
    if(h.y>.25){
      vec2 ad=vec2(side/2.65+.5,(v-3.-h.z*7.)/2.96);
      vec2 glyphs=h.z>.5?txtV(ad,T_W_LONGJI):txtV(ad,T_W_DAYA);
      col+=neon*(.14+3.5*glyphs.x+.65*glyphs.y)*(1.-smoothstep(1.4,2.,abs(side)))*(1.-smoothstep(1.,1.36,abs(ad.y-1.)));
    }
    col+=neon*soft4((v-1.-h.z*15.)*3.)*1.9;
    col+=neon*.32*soft4(side*.48)*soft4((v-7.-h.z*7.)*.16);
    c=mix(c,col,.73+.19*i);
  }
  // 远处平行高架的来车和尾灯只保留曝光形成的光条。
  for(int j=ZERO;j<3;j++){
    float k=float(j);
    float h=.011+.043*k+.041*d.z+.03*d.x;
    float a=az*19.+flow*(.19+.056*k);
    float mask=smoothstep(-.042,-.036,y-h)*(1.-smoothstep(.001,.006,y-h));
    c=mix(c,vec3(.011,.02,.042),mask*.76);
    vec3 color=j==1?TAIL:HEAD;
    float stripe=soft4((y-h)*450.);
    c+=color*(.21+2.2*step(.46,hash11(floor(a)+k*12.))*(1.-smoothstep(.04,.5,abs(fract(a)-.5))))*stripe;
    c+=AMBER*.24*soft4((y-h+.014)*520.);
  }
#ifndef WHEEL
  // 第九层外侧轨道上，八节银河线从斜后方驶近。车窗与车厢的节距取自世界库。
  float z=40.-(t-9.6)*5.4;
  float dist=z/max(-d.z,.02);
  vec2 rail=ro.xy+d.xy*dist;
  float lead=11.2-(t-9.6)*9.7;
  float along=rail.x-lead;
  float ry=rail.y-2.52-.056*rail.x;
  if(t>=9.6&&d.z<-.23&&along>=0.&&along<LJ_CAR_P*8.){
    float bay=mod(along,LJ_CAR_P);
    float steel=(1.-smoothstep(1.96,2.16,abs(ry))) * (1.-smoothstep(LJ_CAR_L,LJ_CAR_L+.48,bay));
    vec2 w=vec2(fract(bay/1.72)-.5,ry-.31);
    float pane=(1.-smoothstep(.34,.41,abs(w.x)))*(1.-smoothstep(.56,.67,abs(w.y)))*step(.7,bay);
    vec3 carriage=vec3(.031,.06,.075)+AMBER*(.14+1.75*pane+.38*soft4((ry+.75)*12.));
    c=mix(c,carriage,steel);
    c+=HEAD*5.*soft4(length(vec2(along-.52,ry+.57))*3.);
    c+=vec3(.55,.73,1.)*.28*soft4((ry-2.06)*9.);
  }
#endif
  return c;
}
float bend4(float z){ return z*z/(2.*LJ_R8); }
float lamp4(float z){return mod(z+17.66667,35.33334)-17.66667;}
vec3 asphalt4(vec3 p,vec3 rd,float t,float depth) {
  float x=p.x+bend4(p.z), s=p.z+t*58.88889;
  vec2 uv=vec2(x,s);
  float grain=noise2(uv*vec2(72.,6.)), tar=noise2(uv*vec2(3.,.34));
  grain=mix(grain,.52,smoothstep(4.,28.,depth)*.65);
  float wet=smoothstep(.26,.81,tar*.66+grain*.34);
  float lane=abs(abs(x)-.054);
  float markings=step(lane,.067)*step(mod(s+3.,7.),3.5)+step(abs(abs(x)-4.24),.067);
  float joint=soft4((mod(s,11.75)-5.875)*124.);
  vec3 c=vec3(.016,.022,.034)*(.4+grain+tar);
  c+=mix(vec3(.24,.28,.35),AMBER,step(3.,abs(x)))*markings*(.11+.27*grain);
  float w=.035+.09*tar+.16*wet;
  // 窄水洼的虚像加上接触区散射，轮圈下的拖尾随湿度伸缩。
  vec3 mirror=reflect(rd,normalize(vec3(.021*(grain-.5),1.,.014*(tar-.5))));
  if(abs(mirror.x)>.001){
    float travel=-p.x/mirror.x;
    if(travel>0.&&travel<4.){
      vec2 hit=p.yz+mirror.yz*travel;
      float rim=length(vec2(hit.x-.302,abs(hit.y-.01)-.51));
      float spot=soft4((rim-.253)/(.012+.014*travel));
      c+=ICE*spot*(.53+wet*1.92)*smoothstep(0.,.032,hit.x);
    }
  }
  float swath=soft4((x+mirror.x*.35)/(.08+w));
  float tire=soft4((abs(p.z)-.5)*3.)+exp(-max(0.,-p.z)*.43)*step(p.z,.52)*.52;
  c+=ICE*swath*tire*(.064+wet*.64);
  c+=ICE*.86*soft4((x+.08*mirror.x)*22.)*(1.-smoothstep(-.06,.62,p.z))*exp(min(p.z*.6,0.));
  float lamp=lamp4(s-2.);
  c+=AMBER*(.05+.7*wet)*soft4(lamp*.53)*soft4((abs(x)-3.7)*1.25);
  c+=vec3(.057,.128,.207)*(.25+wet)*(1.-smoothstep(.02,.65,abs(rd.y)))*(.38+.62*grain);
  c*=1.-.75*joint;
  c*=1.-.58*exp(-sq4(p.x*4.)-sq4(p.z*.91));
  return c;
}
`;

  const rider=`
PelPose ps4;
// 自行车压低 3 mm 后胎面恰好接地。按脚踏中心计算踝位，两腿错开半圈。
void pedal4(){
  for(int j=ZERO;j<2;j++){
    float side=j==0?1.:-1.;
    vec3 foot=pelFootTarget(ps4,side,PG_ROOT);
    // 最大伸展约 49.2 cm，v3 默认的 46 cm 会在最低点截断足端轨迹。
    vec3 k,a;
    pelIK(PG_HIP[j],foot,.222,.283,normalize(vec3(side*.15,.1,1.)),k,a);
    PG_K[j]=k; PG_A[j]=a;
  }
}
vec2 legs4(vec3 p){
  vec2 hit=vec2(100.,0.);
  for(int j=ZERO;j<2;j++){
    vec3 a=PG_A[j],k=PG_K[j];
    float shin=sdTaper(p,a,k,.031,.042);
    float leg=min(shin,sdCapsule(p,PG_HIP[j],k,.044));
    float cuff=sdRoundBox(p-a-vec3(0,-.004,0),vec3(.037,.027,.041),.015);
    hit=opU(hit,vec2(min(leg,cuff),15.));
    float foot=sdEllipsoid(p-a-vec3(0,-.029,.03),vec3(.047,.016,.068));
    hit=opU(hit,vec2(foot,9.));
  }
  return hit;
}
#ifndef WHEEL
// 只保留骑行中景可见的衣身和四肢。头、喙、眼及双腿 IK 仍用 v3。
// 双臂同时握把，局部 x 对称。左右脚的相位差单独保留。
float courier4(vec3 p,out float mat){
  vec3 q=pgUpper(p), side=vec3(abs(q.x),q.yz);
  vec3 tq=q; tq.x*=.84;
  float d=sdTaper(tq,vec3(0,.52,0),vec3(0,.86,0),.188,.177);
  d=smin(d,sdEllipsoid(q-vec3(0,.915,-.022),vec3(.248,.08,.145)),.063);
  float collar=sdTaper(q,vec3(0,.92,-.03),vec3(0,1.15,-.06),.15,.115);
  d=smin(d,max(abs(collar)-.01,q.y-1.15+q.z*.3-side.x*.15),.019);
  d=min(d,length(vec2(length(tq.xz)-.192,q.y-.62))-.013);
  // 后摆单独沿行驶反方向展开，折痕与下摆的风波速度不同。
  vec3 skirt=p-PG_ROOT-vec3(0,.58,0);
  float back=dot(skirt,PG_SAX),u=sat(back/PG_SL);
  vec2 crossS=vec2(skirt.x*.89,dot(skirt,PG_SFW));
  float ang=atan(crossS.x,crossS.y+1e-7);
  float edge=.054*sin(ang*4.+ps4.time*19.)+.021*sin(ang*9.-ps4.time*29.);
  float hem=length(crossS)-.19-u*(.081+.029*sin(ang*6.-ps4.time*18.));
  // 纵向褶裥随下摆展开加深；断面用圆角相交，避免衣摆像切开的平板。
  hem+=(.004+.014*u)*sin(ang*11.+back*9.-ps4.time*7.);
  d=smin(d,.79*smax(hem,smax(back-PG_SL-edge*u,-back-.12,.045),.035),.05);
  float arm=sdTaper(side,PG_S[0],PG_E[0],.071,.06);
  float sleeve=sdTaper(side,PG_E[0],PG_H[0],.06,.049);
  d=min(d,smin(arm,sleeve,.027)); mat=1.;
  float hand=sdCapsule(side,PG_H[0],PG_H[0]+PG_FD[0]*.062,.026);
  if(hand<d){d=hand;mat=10.;}
  if(p.y>.84){
    float neck=min(sdTaper(q,PG_N0,PG_N2,.061,.055),sdTaper(q,PG_N2,PG_N3,.055,.05));
    neck=min(neck,sdTaper(q,PG_N3,PG_N4,.05,.045));
    if(neck<d)mat=2.;
    d=smin(d,neck,.027);
    float part; float hd=pgHeadSDF(pgHead(q),part);
    if(hd<d)mat=part;
    d=part<2.5?smin(d,hd,.028):min(d,hd);
    vec3 hh=(q-PG_HAO)*PG_HAB; hh.yz*=rot(.2);
    float hat=sdFedora(hh,part);
    if(hat<d){d=hat;mat=part;}
  }
  return d;
}
#endif
vec2 map(vec3 p){
  vec2 res=legs4(p);
  float m;
#ifndef WHEEL
  if(p.y>.19&&p.z>-.85){
    // 衣摆越靠后风压越强，固定车座和膝关节，尾端沿布料传播两列波。
    vec3 cloth=p;
    float tail=smoothstep(.24,.66,-p.z);
    float wave=.033*sin(p.z*20.+ps4.time*29.+p.x*7.)
              +.012*sin(p.z*39.+ps4.time*43.-p.x*18.);
    cloth.y+=tail*((p.y-.858)*.92-.105-wave);
    cloth.x+=tail*.024*sin(p.z*15.+ps4.time*26.);
    float bp=courier4(cloth,m)/(1.+tail*1.47);
    res=opU(res,vec2(bp,m));
  }else res.x=min(res.x,max(.19-p.y,-.85-p.z)+.022);
#endif
  if(p.y<.93&&p.z<1.03){
    float bike=sdCyberBike(p+vec3(0,.003,0),ps4,m);
    if(bike<res.x)res=vec2(bike,m);
  }else res.x=min(res.x,max(p.y-.93,p.z-1.03)+.061);
  return res;
}
void rider4(vec3 ro,vec3 rd,inout float depth,inout vec3 col,vec3 headlights[2]){
  vec2 span=boxSpan(ro-vec3(0,.773,.175),rd,vec3(.36,.782,1.015));
  if(span.x>=min(span.y,depth))return;
  vec3 n=vec3(0); float t=span.x, m=-1.; int ph=-1;
  for(int j=ZERO;j<90;j++){
    vec3 e=.57735*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
    vec2 h=map(ro+rd*t+(ph>=0?e*.00048:vec3(0)));
    if(ph>=0){n+=h.x*e;ph++;if(ph==4)break;continue;}
    if(h.x<.00015+.00019*t){m=h.y;ph=0;continue;}
    t+=h.x*.975;
    if(t>min(depth,span.y)||j>=85)return;
  }
  if(ph!=4)return;
  n/=max(length(n),1e-7); depth=t;
  vec3 p=ro+rd*t;
  int id=clamp(int(m),0,19);
  vec3 base=PM_ALB[id];
  float rough=PM_RS[id].x*.62;
  vec3 grain=p;
  if(id<15)grain=pgHead(pgUpper(p));
  float g=noise3(grain*vec3(180.,152.,64.));
  vec3 emi=vec3(0.);
  if(id==1){
    vec3 a=pgUpper(p);
    float lapel=abs(abs(a.x)-.11+.31*(a.y-.87));
    float seam=soft4((lapel-.038)*280.)*step(.63,a.y)*step(.09,a.z);
    float fold=.5+.5*sin(a.x*83.+a.y*20.+4.*noise3(a*8.));
    base*=1.4+1.25*fold;
    emi=vec3(.055,.08,.11)*seam;
    rough=.15+.32*fold;
  }
  if(id==2||id==14)base*=.55+.48*g;
  if(id==3){
    // 喙尖的角质细纹。掠过的灯也应保留橘色，避免最后一拍烧白。
    float line=sin(963.*grain.z+22.*g+107.*grain.x);
    base*=.56+.18*g+.037*line;
    rough=.34+.08*g;
  }
  if(id==4)emi=vec3(.126,.034,.022);
  if(id==7||id==13)base=vec3(.013,.014,.016);
  if(id==8)emi=TAIL*9.;
  if(id==18)base*=1.66+.58*g;
  if(id==19)emi=ICE*2.85;
  vec3 key=normalize(vec3(.65,.67,.33)), edge=normalize(vec3(-.5,.56,-1.));
  float wet=1.-clamp(rough,0.,1.);
  float fres=fresnel(n,rd,.04);
  vec3 lit=vec3(.082,.14,.29)*(.65+.35*n.y);
  float lamp=lamp4(iP[0].x*58.88889+p.z);
  vec3 sodium=normalize(vec3(3.6,5.4,-lamp));
  float gain=soft4(lamp*.29);
  lit+=HEAD*sat(dot(n,key))*.38+AMBER*sat(dot(n,sodium))*gain*2.8;
  lit+=ICE*.83*sat(dot(n,edge))+.24*ICE*sat(-n.y)*(1.-smoothstep(.36,1.05,p.y));
  vec3 rf=reflect(rd,n);
  vec3 spec=vec3(.18,.46,.82)*soft4((rf.y-.13)*7.);
  spec+=AMBER*gain*3.4*pow(max(dot(rf,sodium),1e-6),27.);
  spec+=ICE*1.7*pow(max(dot(rf,edge),1e-6),29.);
  for(int j=ZERO;j<2;j++){
    vec3 ray=headlights[j]-p;
    float power=15./(1.8+dot(ray,ray)); vec3 l=normalize(ray);
    lit+=HEAD*sat(dot(n,l))*power;
    spec+=HEAD*pow(max(dot(rf,l),1e-6),42.)*power*2.;
  }
  col=base*lit+emi+spec*(.04+.9*fres)*wet*(.63+.74*g);
  col+=fres*wet*(ICE*.62*sat(-n.x)+vec3(.77,.036,.216)*sat(n.x))*sat(.52+n.y);
#ifdef WHEEL
  // 无轴轮胎的细沟、湿胎侧和转动的反光编号。
  vec2 w=p.yz-vec2(.302,.52);
  float r=length(w), a=atan(w.y,w.x+1e-7)+iP[0].x*58.88889/.302;
  if(id==18&&r>.257&&r<.31){
    float tread=sin(a*66.+abs(p.x)*323.);
    col*=.79+.24*tread;
    col+=ICE*.4*soft4((r-.268)*350.)*(.33+.67*smoothstep(.37,.72,sin(8.*a)));
    col+=vec3(.085,.12,.16)*(.25+.75*g)*soft4((r-.285)*160.);
  }
#endif
}
`;

  const image=`
vec4 pass4(int i){
  vec4 v=iP[1+i/2];
  vec2 xz=i%2==0?v.xy:v.zw;
  float a=xz.y/LJ_R8;
  return vec4(xz.x-bend4(xz.y),xz.y,sin(a),cos(a));
}
void mainImage(out vec4 O,vec2 fc){
  float t=iP[0].x;
  float bar=(iResolution.y-iResolution.x/2.39)*.5-5.;
  if(fc.y<bar||fc.y>iResolution.y-bar){O=vec4(0,0,0,1e3);return;}
  ps4=pelPose(); pelRidePose(ps4,-t*11.8); ps4.time=t;
  ps4.lean=iP[0].y; ps4.nod=iP[0].z; ps4.headYaw=iP[0].w;
  pelPrep(ps4);
  pedal4();
#ifndef WHEEL
  // 风向贴近水平，颈部压紧，头和帽的挂点与 JS 投影一致。
  PG_SAX=normalize(vec3(0.,-.49,-.87));
  PG_SFW=normalize(cross(PG_SAX,vec3(1,0,0)));
  PG_SL=.374;
  PG_N2+=vec3(0.,-.034,.031);
  PG_N3+=vec3(0.,.023,-.012);
#endif
  vec3 ro=iCamPos,rd=engineRay(fc);
  float depth=1e3;
  vec3 col=city4(ro,rd,t);
  float tp=rd.y<-.0001?-ro.y/rd.y:1e3;
  vec3 p=ro+rd*tp;
  bool road=tp<92.&&abs(p.x+bend4(p.z))<5.12;
  if(road){depth=tp;col=asphalt4(p,rd,t,depth);}
  // 护墙、排水缝和逐拍掠过的钠灯。相邻车道的侧追机位在近侧护栏上方。
  bool sideRay=rd.x<0.;
  float signX=sideRay?-1.:1.;
  float rail=(signX*5.04-ro.x)/(abs(rd.x)<.001 ? .001:rd.x);
  vec3 wall=ro+rd*rail; float wz=wall.z+t*58.88889;
  float post=lamp4(wz);
  if(rail>0.&&rail<min(80.,depth)&&wall.y>0.){
    float slot=abs(fract(wz*.34)-.5);
    if(wall.y<.48||abs(wall.y-.68)<.034||(wall.y<.68&&slot<.026)){
      float lamps=step(.422,wall.y)*step(wall.y,.459);
      float gap=step(.472,slot);
      float dirt=noise2(vec2(wz*.93,wall.y*4.));
      col=vec3(.031,.048,.085)*(.68+dirt)*(1.-gap*.81);
      col+=AMBER*.29*soft4(post*.64)*dirt;
      col+=mix(TAIL,ICE,step(0.,signX))*(.31+2.7*gap)*lamps;
      col+=HEAD*.23*soft4((wall.y-.701)*103.);
      depth=rail;
    }
    if(wall.y<6.25&&abs(post)<.093){col=vec3(.019,.035,.064)+AMBER*.29*soft4((post-.041)*67.);depth=rail;}
  }
  vec3 nearest[2];
  vec3 wash=vec3(0);
  float shadow=1.;
  for(int j=ZERO;j<6;j++){
    vec4 car=pass4(j);
    vec3 head=vec3(car.x+car.z*2.1,.61,car.y-car.w*2.1);
    if(j<2)nearest[j]=head;
    if(abs(car.y)>64.)continue;
    podHit(ro,rd,car,depth,col);
    if(road){
      float dx=p.x-head.x,dz=p.z-head.z;
      shadow*=1.-.84*exp(-sq4((p.x-car.x)*.94)-sq4((p.z-car.y)*.46));
      float lobe=soft4(dx*1.4)*soft4(dz*.34);
      vec3 to=normalize(head-p);
      float spec=soft4((reflect(rd,vec3(0,1,0)).x-to.x)*8.);
      wash+=HEAD*lobe*(.38+1.1*spec);
    }
  }
  if(road&&depth==tp)col=shadow*(col+wash*(.42+.85*noise2(vec2(p.x*38.,(p.z+t*58.889)*8.))));
  rider4(ro,rd,depth,col,nearest);
  float fog=exp(-min(depth,83.)*.0085);
  col=mix(vec3(.027,.058,.122),col,fog);
  // 近景实物挡住远处灯晕。极近特写下避免灯晕在喙尖形成硬切线。
  vec3 surface=col;
  for(int j=ZERO;j<4;j++){
    vec4 car=pass4(j);
    if(abs(car.y)>61.)continue;
    for(int k=ZERO;k<2;k++){
      float x=k==0?-.58:.58;
      vec3 a=vec3(car.x+car.z*2.16+x,.59,car.y-car.w*2.16);
      float beam=pointGlow(ro,rd,depth+.36,a,.14);
      float light=clamp(dot(a-ro,rd)*.56,0.,1.);
      col+=HEAD*light*(1.46*beam+.076*pointGlow(ro,rd,depth+.42,a,.48));
      col+=HEAD*light*segGlow(ro,rd,depth+.16,a,a+vec3(0,0,2.84),.062)*.54;
      vec3 rear=a+vec3(-car.z*4.3,.02,car.w*4.3);
      col+=TAIL*segGlow(ro,rd,depth+.17,rear,rear+vec3(0,0,3.4),.074)*1.44;
    }
  }
  for(int j=ZERO;j<5;j++){
    float z=lamp4(-t*58.88889)+float(j-2)*35.33334;
    float x=(mod(floor((z+t*58.88889)/35.33334+.5),2.)-.5)*9.6-bend4(z);
    vec3 lamp=vec3(x,6.2,z);
    col+=AMBER*(pointGlow(ro,rd,depth+.44,lamp,.23)*7.+pointGlow(ro,rd,depth+.44,lamp,1.8)*.33);
  }
#ifdef WHEEL
  // 轮圈下半部的汽雾和贴镜水花，在三次轮胎噪声上加强。
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  float kick=min(abs(iTime-.55),min(abs(iTime-1.15),abs(iTime-1.85)));
  float amount=.27+1.47*exp(-kick*9.);
  for(int j=ZERO;j<3;j++){
    float a=float(j);
    vec2 st=uv+vec2(.04,.31);
    st.y-=max(st.x,0.)*(.46+.08*a);
    st.y+=.021*sin(st.x*26.+t*17.+a*3.);
    st=st*vec2(39.,76.)/(1.+a*.94)-vec2(51.,7.+16.*a)*t;
    vec3 h=hash32(floor(st)+a);
    st.y+=h.x*.09-.045;
    vec2 q=fract(st)-(.25+.5*h.xy);
    q.y+=q.x*(h.z-.5)*.68;
    q*=vec2(4.,8.)*(.8+h.x);
    float spray=exp(-dot(q,q))*smoothstep(.43,.92,h.z);
    float plume=(1.-smoothstep(-.31,.11,uv.y))*smoothstep(-.17,.21,uv.x);
    col+=mix(ICE,HEAD,h.y)*spray*amount*plume*(.81+a*.35);
  }
#else
  vec3 eye=pelEyePos(ps4);
  col+=TAIL*pointGlow(ro,rd,depth+.055,eye,.027)*2.6;
#endif
  col=mix(surface,col,smoothstep(.16,.58,depth));
  O=vec4(max(col,0.),depth);
}
`;
  function make(k,id,name) {
    return {id,name,dur:CHASE.bar,camera:s=>camera(k,s),params:s=>pack(k,s),post:s=>post(k,s),
      overlay:(c,s,info)=>CHASE.hud(k,s,c,info),
      // C/E 使用完全相同的着色器，列车只在最后一个小节入画。
      frag:(k===1?'#define WHEEL\n':'')+traffic+backdrop+rider+image};
  }
  return { pose, camera, fleet, make, traffic };
})();
SHOT(RIDE4.make(1,'S04b','逆行 · 轮胎位'));
