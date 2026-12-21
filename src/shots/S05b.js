/* 第 7 节局部坐标。x 朝轨道外侧，z 顺行，车顶 y=0。
   A 段落点距车厢中心 2.64 m。检修盖、AI 机柜、前一节受电弓沿用 world.glsl 布置。 */
(() => {
  const start=LEAP.land;
  // 前两次由 95_audio 的 S05 轨缝、sparks 随机序列得到，后三次是军鼓重击。
  const sparks=[8.246815,8.947950,9.5,9.92,10.34];
  function state(s){
    const t=s+start;
    const dark=t>=9.2 && t<10.6;
    let power=0,pose=t;
    for(const tick of sparks){
      const dt=t-tick;
      if(dt< -1e-7 ||dt>.16)continue;
      if(dark)pose=tick;
      power=(1-sstep(.048,.133,dt))*(dark?1:.85+.15*cos(dt*145));
    }
    const touch=sstep(7.8,7.93,t);
    const low=sstep(9.1,9.5,pose), pry=sstep(9.92,10.34,pose);
    const u=sstep(10.6,10.996,t);
    // 先后仰让开上翻的盖板。肩膀入舱后把髋部向前送，让脚尖越过舱沿。
    const back=1-sstep(10.65,10.736,t);
    const tuck=.34*sstep(10.74,10.86,t)*(1-sstep(10.91,10.999,t));
    const pos=[.034*sin(PI*u),.021+.07*(1-touch)+.19*sin(u*PI)-1.66*u*u,
      .038+.92*u+tuck-(.15+.102*sstep(10.597,10.625,t))*pry*back];
    const yaw=-.93+.94*sstep(8.18,9.47,pose);
    const pitch=PI*u;
    const open=.40*pry+1.306*sstep(10.586,10.68,t);
    const tilt=.46+.34*touch-.25*sstep(7.97,8.71,t)+.43*low-.55*u
      -(.536*pry+.097*sstep(10.589,10.623,t))*back;
    const coat=keyf([[7.8,.81],[8.22,.6],[9.5,.24],[9.92,1.51],[10.34,.59],[10.93,.24]],pose);
    // 舱盖沿前缘转动。用盖子近侧的拉手作左翼尖 IK 目标，翻身时松开。
    const h=[.23, .072+1.09*sin(open),1.56-1.09*cos(open)];
    const local=PEL.toWorld(vsub(h,pos),[0,0,0],-yaw);
    const grip=sstep(9.61,9.89,pose)*(1-sstep(10.59,10.634,t));
    const hand=vlerp([.36,.54+.14*cos(4.*pose),.07+.29*low],local,grip);
    return {t,pose,dark,power,pos,yaw,pitch,tilt,coat,hand,open,low,u};
  }
  function camera(s){
    const {pose,u}=state(s);
    const side=sstep(8.96,10.36,pose);
    const theta=lerp(-1.31,-.094,side)+u*.33;
    const r=10.29-1.04*side-.52*u;
    const h=.43+.12*sin(pose*4.)+.94*side+.7*u;
    const target=[0,.75-.12*side-.43*u,.24+.38*side+.41*u];
    const sh=shake(pose,.008+.047*exp(-(pose-start)*15),27,18);
    return {pos:vadd([cos(theta)*r,h,sin(theta)*r],sh),tar:target,lens:85,roll:-.035*cos(pose*3.3)};
  }
  function params(s){
    const a=state(s);
    const crouch=.64+.36*sstep(7.8,7.93,a.t)-.39*sstep(8.15,8.66,a.pose)+.39*a.low;
    return [...a.pos,a.yaw,a.pose,crouch,a.open,a.pitch,
      a.tilt,-.36+.26*a.low-.24*sstep(9.91,10.34,a.pose),
      -.41+.43*a.low-.52*sstep(9.96,10.34,a.pose)*(1-a.u),a.coat,...a.hand,a.power];
  }
  function post(s){
    const {dark,power}=state(s);
    const cam=camera(s);
    return {focus:vlen(vsub(cam.pos,cam.tar)),aperture:.007,maxCoc:.013,
      flash:1-sstep(0,.165,s),flashCol:[.82,.94,1],
      fade:dark?1-power:0,expo:dark?1.06:.84,bloom:.385,bloomThr:1.25,
      rain:dark?[0,0,0,0]:[.6+.43*power,1.23,1.32,.62],lensRain:dark?0:.095,
      streak:.19+.26*power,streakThr:1.55,streakCol:[.19,.49,1.],distort:.026,
      // 引擎在淡黑之后叠颗粒。桥下随闪光一起熄灭，保持两闪之间的纯黑。
      weave:dark?0:.27,ca:.26,grain:.042*(dark?power:1),vig:.55,contrast:1.1};
  }
  function overlay(ctx,s,{W,letter}){
    const alpha=fadeIO(s,.035,.65,.094);
    if(alpha>0)HUD.text(ctx,'拦截窗口 00:00 · 已到位',W*.047,letter+66,
      {weight:600,size:31,alpha,color:HUD.cyan,glow:9,glowColor:'#000'});
  }
  const roof=`
const float PANTO=LJ_CAR_P-1.-2.64;
vec3 spark5(float t){
  return vec3(.18*sin(t*12.),2.13,PANTO-.46);
}
float line5(vec3 o,vec3 d,float depth,vec3 a,vec3 b,float width){
  float f,t;
  float k=raySeg(o,d,a,b,f,t);
  float aa=max(.0006,.57*24.*t/(iCamLens*iResolution.y));
  if(t>=depth+.04)return 0.;
  return band5(k,width,aa);
}
// 折臂、滑板和接触网均以解析线段测距，亚像素线宽由射线足迹决定。
void overhead5(vec3 o,vec3 d,float depth,float t,float power,inout vec3 col){
  vec3 base=vec3(0,.13,PANTO), elbow=base+vec3(0,.93,1.34);
  vec3 top=base+vec3(0,1.81,-.46);
  float gear=0.;
  for(int i=ZERO;i<2;i++){
    vec3 dx=vec3(i==0?-.23:.23,0,0);
    gear+=line5(o,d,depth,base+dx,elbow+dx,.049);
    gear+=line5(o,d,depth,elbow+dx,top+dx,.04);
  }
  gear+=line5(o,d,depth,top-vec3(.83,0,0),top+vec3(.83,0,0),.053);
  float wire=line5(o,d,depth,vec3(0,2.13,-11),vec3(0,2.13,99),.014);
  wire+=line5(o,d,depth,vec3(.08,2.49,-11),vec3(.08,2.49,99),.012);
  col=mix(col,vec3(.01,.019,.042)+BLUE5*.13*power,sat(gear+wire));
  if(power<.001)return;
  vec3 c=spark5(t);
  vec3 tail=c;
  float flash=pointGlow(o,d,depth,c,.115)*2.+pointGlow(o,d,depth,c,.85)*.21;
  for(int j=ZERO;j<11;j++){
    float k=float(j);
    vec3 r=hash32(vec2(k, floor(t*137.)));
    vec3 p=mix(c,top+vec3(1.04,-.22,0),k*.1)+(r-.5)*vec3(.34,.55,.39)*sin(.314*k);
    flash+=segGlow(o,d,depth,tail,p,.019)*5.5;
    flash+=segGlow(o,d,depth,c,c+(r-.5)*1.82,.009)*1.12;
    tail=p;
  }
  col+=power*vec3(.21,.57,1.)*flash;
}
void roof5(vec3 o,vec3 d,float t,float power,bool dark,inout float depth,inout vec3 col){
  float ang=iP[1].z;
  // 侧墙和圆肩下方是车窗，镜头下降时也由车体遮挡车下的角色和街景。
  if(o.x>1.56&&d.x<-.001){
    float k=(1.56-o.x)/d.x;
    vec3 p=o+k*d;
    float seat=mod(p.z+2.64+.5*LJ_CAR_P,LJ_CAR_P)-.5*LJ_CAR_P;
    if(k<depth&&p.y<0.&&p.y>-3.9&&abs(seat)<8.75&&p.z<PANTO+9.){
      depth=k;
      float trim=glow5((p.y+.098)*95.)+.3*glow5((p.y+.305)*115.);
      float drip=noise2(p.zy*vec2(43.,2.));
      float seam=glow5((fract(p.z*.56)-.5)*82.);
      float pane=band5(p.y+1.56,.69,.025)*band5(fract(seat/1.64)-.5,.372,.013);
      col=vec3(.014,.043,.085)*(.45+drip-seam*.3)+BLUE5*trim*(.16+.21*drip);
      col+=GOLD5*(2.*pane+.36*glow5((p.y+.58)*72.));
      col+=BLUE5*.096*glow5((p.y+.22)*9.)*drip;
    }
  }
  if(d.y<-.001){
    float k=-o.y/d.y;
    vec3 p=o+d*k;
    float z=p.z+2.64;
    float local=mod(z+.5*LJ_CAR_P,LJ_CAR_P)-.5*LJ_CAR_P;
    bool opening=abs(p.z-.96)<.577&&abs(p.x)<.65;
    if(k>0.&&abs(p.x)<1.56&&abs(local)<LJ_CAR_L*.5&&p.z<PANTO+9.){
      depth=k;
      float rib=glow5((fract(p.z*2.08)-.5)*36.);
      float rail=glow5((abs(p.x)-1.29)*63.);
      float grain=noise2(p.xz*vec2(52.,16.)), wet=noise2(p.xz*2.);
      float seam=glow5((abs(local)-8.51)*46.);
      vec3 metal=vec3(.025,.057,.083)*(.51+wet+.26*grain);
      metal+=BLUE5*(.24*rib+rail*.9+wet*.14)*(.7+grain);
      metal+=GOLD5*.48*seam;
      metal*=1.-.81*exp(-length(p.xz-vec2(0,iP[0].z))*3.);
      vec3 ref=reflect(d,normalize(vec3(.051*(grain-.5),1.,.021*wet)));
      metal+=BLUE5*(.061+power*.56)*glow5(ref.x*6.)*(.26+wet);
      float edge=max(abs(p.x)-.67,abs(p.z-.96)-.605);
      metal+=vec3(.26,.36,.56)*glow5(edge*146.);
      col=opening?vec3(.002,.003,.009):metal;
      if(opening)depth=k+.31;
    }
  }
  // 以真实铰链为轴旋转的检修盖，以及第七节车顶机柜。
  for(int j=ZERO;j<2;j++){
    bool lid=j==0;
    vec3 p=o-vec3(0,.039,1.56),v=d;
    if(lid){p.yz*=rot(ang);v.yz*=rot(ang);p.z+=.6;}
    else p=o-vec3(0,.54,LJ_CAB_X-2.64);
    vec3 halfBox=lid?vec3(.686,.036,.606):vec3(.48,.54,.72);
    vec2 hit=slab5(p,v,halfBox);
    if(hit.x>=min(depth,hit.y))continue;
    depth=hit.x;
    vec3 a=p+v*depth;
    float pat=noise3(a*21.);
    col=vec3(.034,.063,.101)*(.56+pat);
    if(lid){
      vec2 q=abs(a.xz)-vec2(.63,.556);
      float rim=glow5(max(q.x,q.y)*125.);
      float teeth=step(.5,fract((a.x+a.z)*6.));
      col+=BLUE5*.49*rim+GOLD5*teeth*band5(q.y,.037,.012)*.71;
      col+=BLUE5*glow5((fract(a.x*7.)-.5)*36.)*.23;
      col+=vec3(.32,.52,.83)*glow5(a.x*4.)*(.33+pat);
      vec2 loop=abs(a.xz-vec2(.23,-.49))-vec2(.11,.048);
      col+=vec3(.95,.61,.21)*glow5(max(loop.x,loop.y)*78.);
    }else{
      col+=BLUE5*.12*glow5((fract(a.y*17.)-.5)*9.);
      col+=vec3(1.,.009,.001)*1.39*glow5((a.y-.34)*71.)*step(.32,abs(a.x));
    }
  }
}
void mainImage(out vec4 O,vec2 fc){
  float t=iP[1].x, power=iP[3].w;
  bool dark=t>=9.2&&t<10.6;
  vec2 uv=(fc-iResolution.xy*.5)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/(2.39*iResolution.y)+.014||(dark&&power<.001)){O=vec4(0,0,0,1e3);return;}
  vec3 ro=iCamPos,rd=engineRay(fc);
  float depth=1e3;
  vec3 col=dark?vec3(0):.38*city5(ro+vec3(0,-18,(t-7.8)*30.),rd,t);
  if(!dark){
    // 透视掠过的轨旁灯及后方匝道桥底，进入桥洞时遮断全城环境光。
    float beam=(9.2-t)*30.;
    if(t>10.5)beam=(10.6-t)*30.-41.;
    vec2 bridge=slab5(ro-vec3(0,4.89,beam+20.5),rd,vec3(29.,1.62,20.5));
    if(bridge.x<bridge.y){
      vec3 p=ro+rd*bridge.x;
      float rib=glow5((fract((p.z-beam)*.18)-.5)*15.);
      col=vec3(.011,.026,.056)*(.34+noise2(p.xz))*(1.-rib);
      col+=GOLD5*glow5((p.y-3.42)*32.)*step(.68,fract(p.x*.29));
      depth=bridge.x;
    }
    for(int j=ZERO;j<4;j++){
      vec3 lamp=vec3(-4.,2.83,mod(-t*30.,26.)+float(j-1)*26.);
      col+=GOLD5*(pointGlow(ro,rd,depth,lamp,.095)*3.1+pointGlow(ro,rd,depth,lamp,.71)*.39);
      float pole=line5(ro,rd,depth,lamp-vec3(0,6,0),lamp,.068);
      col=mix(col,vec3(.02,.042,.063),pole);
    }
  }
  roof5(ro,rd,t,power,dark,depth,col);
  actors5(ro,rd,depth,col);
  vec3 p=ro+rd*depth;
  if(dark){
    float y=dot(col,vec3(.25,.62,.14));
    float edge=glow5((p.y-.89)*2.)*.24+.45;
    col=vec3(.28,.57,1.)*y*2.6*edge;
    if(depth>86.)col=vec3(0);
    // 军鼓处的雨和相机一起定格。
    vec2 st=vec2(uv.x+uv.y*2.21,uv.y)*vec2(122.,12.)+floor(t*128.);
    vec3 r=hash32(floor(st));
    vec2 q=fract(st)-.17-.66*r.xy;
    float glass=glow5(q.x*20.)*glow5(q.y*6.8)*step(.81,r.z);
    col+=vec3(.38,.73,1.)*glass*(.14+r.y);
  }else{
    col*=1.+vec3(.49,.94,1.8)*power;
    if(depth<30.)col+=BLUE5*.026*power;
  }
  overhead5(ro,rd,depth,t,power,col);
  O=vec4(max(col,0.),depth);
}
`;
  SHOT({id:'S05b',name:'1997 · 第七节车顶',dur:11-start,camera,params,post,overlay,
    frag:'#define ROOF\n'+LEAP.common+roof});
})();
