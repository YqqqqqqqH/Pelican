/* S10「硅中之城」  共用龙脊几何与车道参数，芯片中的距离沿用 S02 场景单位。
   枪弹和镜组用独立的米制近景坐标，过最后一片镜片时视角与龙脊俯拍对齐。 */
(() => {
  const hit=5.5, entry=1.2, speed=1.6;
  const clock=t=>clamp(t-entry,0,hit-entry)*speed;
  const focus=[-17,62,-5.7];
  function camera(t) {
    const pull=sstep(5.82,6.79,t);
    const c=ljCam(clock(t)*(1-pull)/9);
    const aim=sstep(4.42,5.24,t)*(1-sstep(5.86,6.45,t));
    // 在同一轨迹上转向晶粒，换长焦读铭文，再沿原轨迹迅速拉回高空。
    if(aim>0){
      const target=vadd(c.pos,vmul(vnorm(vsub(focus,c.pos)),100));
      c.tar=vlerp(c.tar,target,aim);
      c.lens+=53*aim*aim;
      c.roll+=.051*aim;
    }
    return c;
  }
  function params(t){
    const age=t-hit;
    const sc=clock(t);
    const travel=sstep(5.13,hit,t);
    const lens=1-sstep(1.11,entry,t);
    let ring=0;
    for(let i=0;i<6;i++)ring+=exp(-abs(t-(.62+.1*i))*47);
    const tail=1-sstep(1.12,1.79,t);
    // 进近时从铭文左侧切入。尾面略偏离光轴，弹尖在撞击时恰好穿过核心中心。
    const bank=sstep(3.45,4.76,t)*(1-sstep(5.02,5.43,t));
    const z=.05+.039*(1-tail)+.29*travel**3;
    const axis=vnorm([.59+.14*sin(t*2.2),.21+.08*cos(t*3.5),1]);
    const x=lerp(lerp(-.27+.05*sin(t*2.8),-.068,tail)-.17*bank,-.66*.014*axis[0]/z,travel);
    const y=lerp(lerp(-.13+.045*cos(t*2.17),-.035,tail),-.007,sstep(4.51,4.97,t));
    return [sc,3.3+sc*.392,age,sstep(hit,6.96,t),
      x,lerp(y,-.66*.014*axis[1]/z,travel),z,ring, ...focus,lens, ...axis];
  }
  function post(t) {
    const p=params(t), pulse=p[7], lens=p[11], ignition=exp(-abs(t-hit)*19);
    const macro=sstep(5.09,5.43,t)*(1-sstep(5.92,6.46,t));
    return {focus:vlen(vsub(camera(t).pos,focus)),aperture:.0042*macro,maxCoc:.0046,expo:.84,streak:.22+.22*ignition+.26*pulse,streakThr:2.08,streakCol:[.18,.42,1],
      bloom:.23+.057*lens,bloomThr:1.45,ca:.17+lens*.92+4.4*pulse+ignition,
      grain:.041,vig:.59,distort:.06+.29*lens,weave:.17,sat:1.09,contrast:1.11,
      flash:1-sstep(3/24,.5,t)+.063*pulse+.14*ignition+sstep(6.82,7,t)};
  }
  // 同一块字符画布同时供清晰的失联通知和随后散开的像素使用。散开方向由格号决定。
  let label;
  function overlay(c,t,{W,letter}){
    if(t<5.8||t>=6.66)return;
    if(!label){
      label=document.createElement('canvas'); label.width=352; label.height=68;
      const g=label.getContext('2d');
      g.fillStyle='rgba(0,10,16,.78)';g.fillRect(0,0,352,68);
      g.fillStyle='#56f8ff';g.fillRect(0,0,5,68);
      g.font='600 36px '+FONT_MONO;g.fillText('司辰：连接中断',39,47);
    }
    const x=.053*W,y=letter+52;
    if(t<6.3){c.drawImage(label,x,y);return;}
    const u=(t-6.3)/.36;
    c.save();
    for(let i=0;i<label.width;i+=8)for(let j=0;j<label.height;j+=8){
      const r=wHash(i,j),s=wHash(j+4,i);
      const f=sstep(.38*r,.54+.46*r,u);
      c.globalAlpha=1-f;
      c.drawImage(label,i,j,8,8,x+i+f*f*(s*2-1)*360,y+j+f*(r-.5)*156,8,8);
    }
    c.restore();
  }
  const optics=`
const vec3 brass=vec3(1.,.459,.082), cyan=vec3(.035,.85,1.), magenta=vec3(1.,.025,.342);
float glow10(float a){return 1./(1.+a*a);}
float line10(float a,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(a));}
// 镜筒内缘 / 多层镀膜。六片的焦散峰值对准 0.62、0.72 … 1.12 秒的玻璃声。
vec3 glass10(vec2 uv,float t){
  vec2 q=uv-.027*vec2(sin(t*7.),cos(t*4.5));
  float r=length(q),a=atan(q.y,q.x+1e-6);
  float z=1./max(.07,r);
  vec3 col=vec3(.006,.022,.065)*(.52+noise2(vec2(a*6.,z*2.-t*23.)));
  float iris=fract(9.*a/TAU-.24*z+t*1.8);
  col+=vec3(.068,.108,.16)*iris*iris+cyan*.18*glow10((iris-.025)*101.);
  for(int i=ZERO;i<6;i++){
    float k=float(i),dt=t-(.62+.10*k);
    float radius=.102/max(.105,.28-dt*2.64);
    float b=r-radius;
    float caustic=glow10(12.*dt);
    vec3 coat=.5+.5*cos(vec3(0.,2.09,4.18)+b*108.+sin(a)*.68+k*2.);
    float ref=.024+glow10(4.7*sin(a+.59*k+t));
    col+=(.043+coat*coat)*caustic*(.15+ref*1.1)*(3.4*glow10(b*76.)+.26*glow10(b*15.));
    col+=vec3(.56,.72,1.)*ref*glow10((b-.025)*484.)*2.6;
  }
  float dust=noise2(q*92.+12.*t);
  col+=cyan*max(0.,dust-.89)*2.3;
  return col;
}
// 以相机为原点的近景射线。尾面、圆柱和半球弹尖分别求交，近处可见底火和旋转的膛线擦痕。
void projectile(vec2 uv,inout vec3 col,inout float depth){
  vec3 rd=normalize(vec3(uv,.66));
  float t=iTime;
  vec3 tail=vec3(iP[1].xy/.66,1.)*iP[1].z;
  vec3 axis=iP[3].xyz;
  float r=.0058,len=.014;
  vec3 tip=tail+len*axis;
  // 擦过弹头的金色高光和后方的短曳迹，近景与缩尺段用同一个投影中心。
  vec2 track=uv-iP[1].xy;
  vec2 tangent=normalize(axis.xy-iP[1].xy/.66);
  float back=-dot(track,tangent);
  float side=dot(track,vec2(-tangent.y,tangent.x));
  float size=.66*r/tail.z;
  float plume=glow10(side/(size*.51))*glow10(back/(size*2.17));
  float edge=glow10((length(track)-size)*175.);
  col+=brass*(.35*plume*smoothstep(-.25*size,1.05*size,back)+.085*edge);
  float f=dot(rd,axis),x=dot(tail,axis);
  if(f<=.005)return;
  float d=x/f;
  vec3 q=d*rd-tail,n=-axis;
  float rr=length(q)/r;
  bool base=rr<1.;
  if(base){
    float grooves=sin(rr*129.)*.014+.58*glow10((rr-.87)*24.)-.49*glow10((rr-.51)*22.);
    n=normalize(n+q/r*grooves);
  }else{
    vec3 a=rd-axis*f,b=tail-axis*x;
    float A=max(1e-7,dot(a,a)),B=dot(a,b),C=dot(b,b)-r*r;
    float disc=B*B-A*C;
    if(disc<0.)return;
    d=(B-sqrt(max(0.,disc)))/A;
    q=d*rd-tail;
    float along=dot(q,axis);
    if(along<0.)return;
    if(along>len){
      float h=dot(rd,tip),k=h*h-dot(tip,tip)+r*r;
      if(k<0.)return;
      d=h-sqrt(max(k,0.));
      n=(rd*d-tip)/r;
    }else n=(q-axis*along)/r;
  }
  vec3 R=reflect(rd,n);
  float ang=atan(q.y,q.x+1e-7)+16.*t;
  float grain=noise2(vec2(ang*5.,length(q)*2940.));
  float cut=base?line10(rr-.51,.024,.012)+line10(rr-.78,.01,.006):step(.94,fract(ang*1.27+q.z*99.));
  vec3 gold=brass*(.08+1.37*sat(dot(n,vec3(-.72,.61,-.32)))+.29*grain);
  gold+=vec3(1.,.8,.44)*(1.64*glow10((R.y-.32)*21.)+.67*glow10((R.x+.35)*13.));
  gold+=mix(cyan,brass,sat(2.*R.x))*.46*glow10((R.z-.16)*5.);
  if(base)gold*=.27+.48*step(.49,rr)+.35*glow10(rr*3.);
  float rifling=.89+.11*sin(ang*24.+q.z*724.);
  col=gold*(1.-.74*cut)*.56*(base?.88:rifling);
  col+=vec3(1.,.77,.37)*3.8*glow10((R.y+.28)*19.)*glow10((R.z-.83)*8.);
  depth=d;
}
`;
  const silicon=`
// 金属互连层，沿用九环、九匝道的车位种子和时钟。撞击时整个 W_CART 停止。
vec3 tracks10(vec3 p,vec3 n,vec3 rd,float mat,float fp){
  float r=length(p.xz),a=ljAz(p);
  float grain=noise2(p.xz*1.62+p.y*.062);
  float edge=fresnel(n,rd,.032);
  vec3 R=reflect(rd,n);
  float light=glow10((R.x+.32)*5.)+1.2*glow10((R.z-.17)*11.);
  vec3 steel=vec3(.17,.32,.51)*(.14+.56*sat(dot(n,W_LDIR))+.95*light+edge)*(.54+.36*grain);
  float wave=284.*smoothstep(.32,1.,iP[0].w);
  float front=glow10((r-wave)*.078)*step(0.,iP[0].z);
  float burn=smoothstep(r-12.,r+12.,wave)*step(0.,iP[0].z);
  vec3 white=vec3(.72,.9,1.)*(front*1.65+burn*.49);
  if(mat==31.||mat==30.){
    vec2 cell=floor(p.xz/WC_CELL);
    vec3 seed=hash32(cell);
    vec2 q=n.y>.6?p.xz:vec2(dot(p.xz,vec2(-n.z,n.x)),p.y);
    vec2 uv=q*vec2(.24,.068);
    vec2 slot=abs(fract(uv)-.5);
    float rim=max(slot.x,slot.y);
    float lod=smoothstep(.35,1.74,fp);
    float gate=mix(step(.38,rim),.42,lod);
    float via=step(.89,hash12(floor(uv)));
    float copper=gate*step(.69,seed.x)+step(.45,slot.x)*.42;
    vec3 b=steel*(.12+.32*seed.z+.19*gate)+brass*.12*copper*(.32+light);
    b+=via*mix(cyan,magenta,step(.67,seed.x))*.68*glow10(slot.x*11.)*step(slot.y,.42);
    if(mat==30.)b*=.24;
    float sideLight=glow10((R.x-R.z+.38)*6.);
    b+=vec3(.045,.13,.22)*sideLight*seed.z;
    return b*(.53+.47*seed.y)+white*(.28+.29*gate);
  }
  if(mat>=40.){
    vec4 car=wTrainLocal(p);
    float panel=line10(car.x,7.1,.35);
    float bit=step(.44,hash11(floor(car.x*1.2)+car.w*31.));
    vec3 data=mix(cyan,magenta,step(.65,fract(car.w*.61)));
    return steel*.71+data*panel*(.54+2.4*bit+.87*sat(n.y))+white;
  }
  if(mat==23.){
    float slot=fract(9.*a/TAU+.037*r);
    float seal=glow10(min(slot,1.-slot)*19.);
    float rib=step(.8,fract(72.*a/TAU));
    vec3 rim=brass*line10(r-14.,.46,.31)+cyan*.75*seal;
    vec3 post=steel*(.11+.29*rib)+brass*.41*glow10((fract(p.y*.27)-.5)*11.);
    return post+sat(n.y)*rim+white*(.08+.47*rib+.41*sat(n.y));
  }
  if(mat==24.)return steel*.48+white;
  bool ramp=mat==21.;
  float i=clamp(floor((r-LJ_R0)/LJ_DR+.5),0.,8.);
  vec4 rail=ljRampLocal(r,a);
  vec4 li=ramp?vec4(rail.zyx,1.):vec4(i,mod(a,TAU)*ljRingR(i),r-ljRingR(i),0.);
  bool outer=i>7.5&&!ramp;
  float u=li.z;
  float lane=ramp?step(0.,u):clamp(floor((outer?(u+2.)/.55:u)/3.15)+2.,0.,3.);
  float s,du,C,dir,spd,seed;
  wDeckCoords(li,lane,s,du,C,dir,spd,seed);
  float bus=outer&&u>2.5?1.:0.;
  if(bus>.5)du=abs(length(p.xz)-LJ_TRACK_R)-.95;
  float strip=line10(du,.89,.14+fp*.29);
  float etch=line10(abs(du)-1.16,.074,.083+fp*.28);
  float joint=fract(s*.073);
  float worn=.67+.41*noise2(vec2(s*.11,u*2.6));
  vec3 foil=vec3(1.,.31,.079)*(.118+.38*light+.22*edge+.067*grain)*worn;
  foil+=vec3(.62,.8,1.)*glow10((R.x-.27)*14.)*glow10((R.z-.184)*4.5);
  foil*=.7+.3*smoothstep(.01,.072,joint);
  vec3 col=mix(steel*.36,foil,strip+.32*etch);
  vec2 l=wLane(s,du,C,dir,spd,seed,fp);
  float packets=(l.x*.81+l.y*.19)*(1.-bus);
  // 铜箔边缘与信号轨的间隙，打断平行的满屏亮条。
  packets*=.4+.67*smoothstep(.14,.6,l.x);
  vec3 data=wLaneColor(dir)*packets;
  col+=data*(1.-burn);
  col+=glow10((joint-.125)*22.)*glow10(du*4.2)*brass*.56;
  col+=white*(.36+strip*2.+etch*2.);
  return mix(steel*.35+white*.2,col,smoothstep(.28,.9,n.y));
}
// Voronoi 最近和次近种子的距离差，叠加从击点分叉的径向裂缝。
float fissure(vec2 q){
  float d=length(q); // 以弹着点为原点
  vec2 u=q*.19+noise2(q*.86)*.14;
  vec2 g=floor(u),f=fract(u);
  float first=9.,second=9.;
  for(int j=ZERO;j<9;j++){
    vec2 cell=vec2(j%3,j/3)-1.;
    vec2 v=cell+.06+.88*hash32(g+cell).xy-f;
    float b=dot(v,v);
    second=min(second,max(first,b));first=min(first,b);
  }
  float split=(second-first)*1.8;
  float az=atan(q.y,q.x+1e-6);
  float bend=.74*(noise2(q*.47)-.5)+.29*(noise2(q*1.8)-.5);
  float ray=abs(sin(az*6.+bend))*(d+.3)*.137;
  return min(ray,split+.057*noise2(floor(u)*7.));
}
// 晶粒位于中心柱朝向子弹的一侧。蚀刻、划痕、接脚与发光裂纹都用面内坐标。
vec3 die10(vec2 q,float fp){
  float t=iP[0].z,d=length(q);
  vec2 b=abs(q);
  float edge=max(max(b.x-32.,b.y-20.),(b.x+b.y-47.)*.707);
  float grain=noise2(q*23.);
  float brush=noise2(q*vec2(.14,7.));
  float shine=glow10((q.x+q.y*.7+11.-t*9.)*.095);
  vec3 col=vec3(.033,.078,.156)*(.19+.16*grain+.22*brush+.48*shine);
  vec3 au=brass*(.26+.67*shine+.15*grain);
  if(edge>0.){
    if(b.x>31.&&b.y>19.)return col*.46;
    float s=b.x-32.>b.y-20.?q.y:q.x;
    float pin=1.-smoothstep(.27,.32,abs(fract(s*.71)-.5));
    col=mix(.38*col,au,pin*(.26+.7*glow10((edge-1.3)*2.7)));
  }else{
    float rim=glow10((edge+.91)*7.)+glow10((edge+1.34)*10.);
    vec2 grid=fract(q*vec2(.59,.45));
    float via=line10(length(grid-.5),.095,.052);
    float pad=smoothstep(10.,15.,b.y)*step(.32,hash12(floor(q*vec2(.59,.45))));
    col+=vec3(.14,.39,.68)*pad*(.16*via+.049*step(.84,grid.y));
    col+=au*(rim+.73*line10(length(b-vec2(29,17)),.39,.1));
    vec2 title=txt(q/vec2(3.2,4.3)+vec2(8.5,-1.4),T_REV7);
    vec2 sub=txt(q/vec2(2.62,3.25)+vec2(3.,3.29),T_DISPATCH);
    col+=vec3(.87,.81,.63)*(title.x*.67+sub.x*.54+.12*title.y);
    float spoke=fract(9.*atan(q.y,q.x+1e-6)/TAU+.106*d);
    col+=au*(glow10((d-3.8)*14.)+step(.87,spoke)*line10(d-2.6,1.,.074));
    float rad=length(q);
    float rimPulse=glow10((rad-4.33)*14.);
    col+=vec3(.62,.96,1.)*(.31*rimPulse+glow10(rad*1.74)*.8);
    float path=q.y+.28*max(b.x-13.,0.);
    float trace=line10(abs(fract(path*.79)-.5),.047,.068);
    float tick=fract(b.x*.078+.91*iP[0].x+floor(path*.79)*.31);
    col+=cyan*trace*line10(q.y,3.3,.1)*step(8.,b.x)*(.19+1.55*glow10((tick-.5)*19.));
    vec2 padUV=vec2(b.x-8.,fract(q.y*.79)-.5);
    col+=brass*line10(length(padUV),.134,.064)*line10(q.y,3.3,.12);
  }
  if(t>=0.){
    float wave=t*52.-d+noise2(q*.31)*2.;
    float k=fissure(q);
    float crack=glow10(k/max(.023,fp*.15));
    float charge=smoothstep(-1.,2.,wave);
    col*=1.-.73*smoothstep(.0,.11,charge)*(1.-smoothstep(.09,.25,k));
    col+=vec3(.76,.91,1.)*(crack*1.34+.007)*charge;
    col+=vec3(1.,.61,.28)*glow10(1.36*d)*7.+cyan*.093*glow10(wave*.72);
  }
  return col;
}
// 晶粒有独立的陶瓷基座和散热片。局部 +z 为刻字面，背面穿过龙脊中柱。
void package10(vec3 ro,vec3 rd,inout float depth,inout vec3 col){
  vec3 face=iP[2].xyz;
  vec3 n=normalize(vec3(face.x,0.,face.z));
  mat3 B=mat3(vec3(n.z,0.,-n.x),vec3(0,1,0),n);
  vec3 o=(ro-face)*B+vec3(0,0,16),v=rd*B;
  const vec3 size=vec3(36,24,16);
  vec3 inv=1./mix(vec3(.00001),v,greaterThan(abs(v),vec3(.00001)));
  vec3 a=(-size-o)*inv,b=(size-o)*inv;
  vec3 enter=min(a,b),exitT=max(a,b);
  float t=max(max(enter.x,enter.y),enter.z);
  if(t<0.||t>=min(depth,min(exitT.x,min(exitT.y,exitT.z))))return;
  vec3 q=o+v*t;
  depth=t;
  if(enter.z==t&&q.z>0.){
    col=die10(q.xy,W_PIX*t);
    return;
  }
  float s=enter.x==t?q.y:q.x;
  float aa=clamp(W_PIX*t*.47,.03,.65);
  float row=abs(fract((s+.27)*.41)-.5);
  float rib=1.-smoothstep(.26-aa*.31,.26+aa*.31,row);
  float wire=line10(abs(q.z)-13.,.72,aa);
  float edge=min(36.-abs(q.x),24.-abs(q.y));
  if(enter.x==t)edge=24.-abs(q.y);
  if(enter.y==t)edge=36.-abs(q.x);
  float upper=sat(q.y*.025+.42);
  float m=.14+noise2(q.xz*.6+q.y*.2)*.21+.13*upper;
  float reflectance=glow10((q.z+3.+s*.22)*.33);
  col=vec3(.081,.16,.262)*(m+rib*(.36+.53*reflectance));
  col+=brass*wire*(.58+.32*rib);
  col+=cyan*.69*line10(edge-1.,.16,aa)*step(.3,row);
  col*=.26+.74*line10(q.z,15.31,aa);
  col+=vec3(.74,.9,1.)*smoothstep(6.06,6.36,iTime)*(.26+rib);
}
void mainImage(out vec4 O,vec2 fc){
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/(2.39*iResolution.y)+.038){O=vec4(0.,0.,0.,1e3);return;}
  vec3 col=vec3(.007,.018,.045);
  float depth=1e3;
  float show=smoothstep(.995,1.2,iTime);
  if(show>0.){
    wSetup(iP[0].x,0.,-1.,.36);
    W_STYLE=1.;W_TRAIN=iP[0].y;
    vec3 ro=iCamPos,rd=engineRay(fc);
    WHit h=wTrace(ro,rd,2000.,80);
    if(h.m>=0.){
      depth=h.t;
      col=tracks10(ro+rd*h.t,h.n,rd,h.m,W_PIX*h.t);
    }
    package10(ro,rd,depth,col);
  }
  if(show<1.)col=mix(glass10(uv,iTime),col,show);
  if(iTime<5.5)projectile(uv,col,depth);
  O=vec4(max(col,0.),depth);
}
`;
  SHOT({id:'S10',name:'硅中之城',dur:7,camera,params,post,overlay,
    phrases:{REV7:'司辰 · 车载核心 · REV 7',DISPATCH:'澜港城市调度'},frag:optics+silicon});
})();
