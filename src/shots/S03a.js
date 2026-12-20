/* S03 前七秒。桥下机位与微距共用 P7Close(t)，地面一次镜面反射。
   桥墩、灯和雨幕直接求交。只有角色进入 SDF 循环，四次法线采样沿用同一个调用点。 */
(() => {
  const red = t => t < 5 ? 0 : .86 + .48*exp(-(t-5)*7);
  SHOT({
    id:'S03a', name:'雨帘 · 义眼', dur:7,
    phrases:{ P7_PARK:'严禁停车 · 1998' },
    camera:t=>P7Close(t).cam,
    params(t){
      const {pose,eye,cam}=P7Close(t);
      const car = [.8,2,3.15,4.3,5.6].reduce((a,b)=>abs(t-a)<abs(t-b)?a:b);
      return [pose.nod,pose.lean,red(t),P7_YAW, ...eye,.26+.082*sin(3.1*t), (t-car)/(car===3.15?.24:.35),
        car===3.15?1:.45,project(cam,eye,1,1)[1],fadeIO(t,5.05,5.63,.14),
        -LJ.RAMP_A0-PEL.IRIS_SEAM0-.54];
    },
    post(t){
      const {d}=P7Close(t), k=sstep(5.65,6.7,t);
      return { rain:[.56*(1-k),.041,1,.5], lensRain:.065*(1-k), focus:d-.01,
        aperture:lerp(.004*(1-.93*sstep(4.65,4.99,t)),.023,k),maxCoc:.022,grain:.044,ca:.14,distort:.04*(1-k),
        streak:.32,bloom:.55,streakThr:1.7,expo:1,contrast:1.07,vig:.52,lift:[.004,.009,.023], weave:1-k };
    },
    overlay(ctx,t,{W,H,letter}){
      for(const [a,b,line] of [[1,3,'这座城从不停雨。'],[3.3,5.3,'我也从不问为什么。']]){
        if(t<a||t>=b) continue;
        HUD.text(ctx,line,W/2,letter>76?H-letter*.43:H-36,{font:`400 39px ${FONT_SERIF}`,spacing:3, align:'center',
          color:'#f8f6f1',glowColor:'#030614',glow:9,alpha:fadeIO(t,a,b,.22)});
      }
    },
    frag: `
const vec3 PINK=vec3(1.,.019,.19), SOD=vec3(1.,.344,.062), ICE=vec3(.056,.69,1.);
const vec3 LAMP=vec3(-.96,2.14,-2.35), TUBE=vec3(.76,1.33,-2.8);
vec3 local7(vec3 p){ p.xz*=rot(iP[0].w); return p; }
float sq7(float x){ return x*x; }
float gauss7(float x){ return exp(-x*x); }
vec3 unit7(vec3 x){ return x*inversesqrt(max(dot(x,x),1e-14)); }

// 平面灯箱、柱身和街口。缝隙间的灯有独立景深和遮挡。
vec3 street7(vec3 ro,vec3 rd,out float t){
  float dz=max(-rd.z,.001);
  t=(ro.z+1.36)/dz;
  vec3 p=ro+rd*t;
  float x=p.x+2.39;
  float wall=abs(x)-.94;
  if(wall<0.){
    float y=p.y;
    vec2 q=vec2(x,y);
    float cement=noise2(q*vec2(5.,2.))*.35+noise2(q*41.)*.32+noise2(q*143.)*.33;
    float run=noise2(q*vec2(65.,1.1));
    float seam=abs(fract((y+.15)/.88)-.5);
    float bolt=length(vec2(abs(x)-.72,seam*.88-.14));
    float slab=(.24+cement*cement*2.3)*(.55+.76*run)*(.35+.65*smoothstep(.0,.014,seam))*(.24+.76*smoothstep(.012,.025,bolt));
    vec3 c=vec3(.024,.045,.061)*slab;
    c+=SOD*(.016+.08*cement)*exp(-abs(y-1.95)*1.5-(.94-x)*3.);
    c+=vec3(.06,.067,.052)*exp(-abs(wall)*85.);
    // 雨蚀的红漆字，字距和基线略有起伏。
    vec2 uv=(q-vec2(-.846,1.22))/vec2(.153,.232);
    uv.y+=.052*sin(uv.x*2.6)+.047*(run-.5);
    uv.x-=.13*uv.y+.016*(cement-.5);
    vec2 g=txt(uv,T_P7_PARK);
    c=mix(c,vec3(.61,.19,.079)*(.48+slab),g.x*smoothstep(.13,.43,cement));
    c+=vec3(.17,.048,.022)*step(abs(x),.85)*step(abs(y-1.17),.008)*cement;
    vec2 h=q-vec2(-.055,.86); h.y-=.175*h.x; h.x-=.22*h.y;
    vec2 gg=txt(h/vec2(.346,.36)+vec2(1.5,.5),T_NEON);
    float slash=gauss7((h.y+.196+.056*sin(4.*h.x))/.01)*(1.-smoothstep(.35,.63,abs(h.x)));
    float scan=.8+.2*sin(290.*h.y-13.*iTime);
    vec3 cyan=vec3(.028,.95,.84)*scan*(.87+.13*noise2(vec2(floor(iTime*13.),2.)));
    c+=cyan*((gg.x*2.5+gg.y*.39+slash*1.5)*(.78+.22*sin(iTime*4.+h.x*3.))+.095*exp(-dot(h*h,vec2(4.,10.))));
    return c*smoothstep(-.06,.56,y);
  }
  if(x>.94&&x<.94+.11*abs(rd.x/dz)+.18) return vec3(.034,.018,.017);
  t=(ro.z+2.8)/dz;
  vec2 q=(ro+rd*t).xy;
  vec2 d=q-TUBE.xy;
  if(abs(d.x)<.32&&abs(d.y)<1.46){
    float strip=abs(abs(d.x)-.19);
    float guard=step(.08,fract(d.y*2.7+.2));
    float light=gauss7(strip/.022)*4.4+gauss7(d.x/.07)*.29;
    float grime=noise2(q*vec2(96.,11.))*.43+noise2(q*4.)*.57;
    return PINK*(.034+light*guard+.125*grime)*(.38+grime)*(.95+.05*sin(54.*iTime));
  }
  if(abs(q.x-3.96)<.54) return vec3(.008,.015,.029)*(.52+noise2(q*5.));
  t=(ro.z+9.)/dz;
  vec2 s=(ro+rd*t).xy;
  vec3 c=vec3(.019,.066,.117)*(.48+noise2(s*.3));
  float beam=abs(s.y-2.61-.17*s.x);
  c*=.19+.81*smoothstep(.33,.36,beam);
  c*=.24+.76*step(.29,abs(mod(s.x+1.,4.)-2.));
  if(s.y<.49) c*=.21;
  if(s.y>3.65) c*=.12;
  vec2 grid=vec2(s.x*2.15,s.y*3.6);
  grid.y+=floor(s.x*.54)*.63;
  vec2 a=fract(grid)-.5;
  vec3 b=texelFetch(iNoise,ivec2(floor(grid)+128.)&255,0).rgb;
  c+=mix(SOD,ICE,b.g)*step(.75,b.r)*exp(-42.*dot(a,a))*step(.45,s.y)*smoothstep(.36,.4,beam);
  float streak=abs(s.y-.69);
  float car=fract(.08*s.x-iTime*.76);
  c+=mix(vec3(1.,.04,.013),vec3(.63,.85,1.),step(.08,car))*gauss7(streak/.064)*gauss7((car-.08)/.072)*2.;
  c+=ICE*.33*gauss7((s.y-2.23-.17*s.x)/.025);
  c*=.36+.64*smoothstep(-2.,4.,s.x);
  return c;
}

// 局部空间包围盒先裁掉绝大部分背景射线。焦点从十米外推进到眼前。
float bird7(vec3 ro,vec3 rd,float limit,int steps,out vec3 n,out float mat){
  vec3 invD=mix(vec3(-1.),vec3(1.),step(vec3(0),rd))/max(abs(rd),vec3(1e-6));
  vec3 a=(vec3(-.44,-.02,-.36)-ro)*invD, b=(vec3(.44,1.78,.83)-ro)*invD;
  vec3 lo=min(a,b),hi=max(a,b);
  float t=max(0.,max(lo.x,max(lo.y,lo.z)));
  limit=min(limit,min(hi.x,min(hi.y,hi.z)));
  n=vec3(0); mat=-1.;
  if(t>=limit) return 1e3;
  int k=-1; float eps=.00001;
  for(int i=ZERO;i<100;i++){
    vec3 e=vec3(0.);
    if(k>=0) e=.57735*(2.*vec3(float(((k+3)>>1)&1),float((k>>1)&1),float(k&1))-1.);
    float m; float d=sdPelStanding(ro+rd*t+e*eps,m);
    if(k>=0){ n+=d*e; if(++k==4) break; continue; }
    eps=max(.000003,t*.245*24./(iCamLens*iResolution.y));
    if(d<eps){ mat=m; k=0; eps*=1.5; continue; }
    t+=d*.94;
    if(t>limit||i+1>=steps) return 1e3;
  }
  n=dot(n,n)>1e-16?unit7(n):-rd;
  return t;
}
vec3 coat7(vec3 p,vec3 n,vec3 rd,float id){
  // 逆光站姿。避开车轮、武器、展翼等用不到的动态材质表分支。
  vec3 hp=pgHead(pgUpper(p));
  float rim=1.-sat(-dot(n,rd));
  float g=noise3(p*vec3(85.,13.,85.));
  vec3 alb=PM_ALB[1];
  float spec=.36+.52*g, rough=.19+.17*g;
  vec3 c=vec3(0.);
  if(id==2.){
    float f=noise2(hp.yz*vec2(570.,1800.));
    alb=PM_ALB[2]*(.5+.73*f); rough=.55; spec=.26;
  }else if(id==3.){
    float groove=sin(1500.*(hp.y+.1765*(hp.z-.075)+.38*abs(hp.x))+g*2.4);
    n=unit7(n+vec3(.02,.08,0.)*groove);
    alb=PM_ALB[3]*(.94+.06*groove); rough=.21; spec=.54;
  }else if(id==4.){
    alb=PM_ALB[4]; c+=alb*vec3(.45,.12,.092)*(.26+rim*rim);
    spec=.31;
  }else if(id>=8.&&id<8.5){
    if(id==8.) c=pelEyeFaceEmi(((hp-PEL_EYE_C)*pelEyeBasisH()).xy,PG);
    else alb=PM_ALB[11]*.32;
  }else if(id==5.){ alb=PM_ALB[5]; spec=.13; }
  else if(id==11.) alb=PM_ALB[11];
  c+=alb*vec3(.012,.021,.047);
  for(int i=ZERO;i<3;i++){
    vec3 l=local7(i==0?TUBE:i==1?LAMP:vec3(-2.,1.,1.55))-p;
    vec3 lc=i==0?PINK*4.3:i==1?SOD*6.:vec3(.54,.77,1.)*.53;
    lc/=1.+dot(l,l); l=unit7(l);
    lc*=mix(.11,1.,smoothstep(.041,.165,length(hp.xz)));
    float nl=sat(dot(n,l)), sh=exp2(9.5-8.5*rough);
    float h=pow(max(dot(n,unit7(l-rd)),1e-6),sh)*sh*.017;
    c+=lc*spec*(h*sat(nl*5.)+.33*rim*rim*rim*rim*sat(dot(rd,l)));
    if(id==3.) lc=mix(lc,vec3(dot(lc,vec3(.3,.55,.15))),.77);
    c+=lc*alb*nl;
  }
  return c;
}
// 伸缩缝的水线固定在桥下，镜头穿过后自然退出。
vec3 rain7(vec3 ro,vec3 rd,float depth){
  float d=(ro.z-.88)/max(-rd.z,.01);
  if(d<0.||d>depth) return vec3(0);
  vec2 q=(ro+rd*d).xy;
  float u=q.x*57.+.72*q.y+.062*sin(q.y*11.+iTime*4.+q.x*17.);
  vec3 h=texelFetch(iNoise,ivec2(int(floor(u))+128,61)&255,0).rgb;
  float stream=gauss7((fract(u)-.18-.64*h.g)/(.038+.005*d));
  float bead=fract(q.y*(1.2+h.b)+(4.+h.r*2.)*iTime+h.g*12.);
  float drops=stream*(.012+gauss7((bead-.5)*(8.+7.*h.g))*.57)*h.r*h.r;
  vec3 c=mix(SOD,vec3(.43,.71,1.),smoothstep(-1.4,-.1,q.x));
  c+=PINK*gauss7((q.x-.54)*1.8)*1.7;
  return c*drops*(.31+.69*smoothstep(.0,.6,abs(q.x+.15)))*smoothstep(.02,.55,d)*smoothstep(0.,.24,q.y);
}
vec3 traffic7(vec3 col,vec2 uv){
  float phase=iP[2].x;
  if(abs(phase)>1.25) return col;
  float scale=iP[2].y;
  vec2 q=(uv-vec2(phase*1.91,-.21+.05*scale))/scale;
  float occ=gauss7(q.x/.88)*(1.-smoothstep(-.1,.14,q.y-.24+.31*sq7(q.x)));
  vec2 d=q-vec2(.94,.026);
  vec3 light=vec3(.65,.86,1.)*gauss7(length(d)/.107)*1.4;
  light+=SOD*gauss7(length(q-vec2(.77,-.04))/.067)*1.13;
  light+=vec3(1.,.025,.018)*gauss7(length((q+vec2(.9,0.))*vec2(.41,1.))/.095);
  return mix(col,vec3(.005,.008,.017)+ICE*.045*gauss7((q.y-.1)*11.),occ)+light;
}
void mainImage(out vec4 O,vec2 fc){
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/iResolution.y/2.39+.03){ O=vec4(0,0,0,1e3); return; }
  PelPose ps=pelPose(); pelSignature(ps); ps.time=iTime; ps.nod=iP[0].x; ps.lean=iP[0].y;
  ps.eyeGlow=iP[0].z; ps.pouch=iP[1].w; ps.iris=.36; ps.irisRot=iP[3].x;
  pelPrep(ps);
  vec3 ray=engineRay(fc),ro=iCamPos,rd=ray;
  float tg=rd.y<-.0001?-ro.y/rd.y:1e3;
  vec3 ground=ro+rd*tg;
  // 低机位时蹼足在 z∈[-.14,.16] 内。落点在足前时，这条射线只可能在倒影中击中角色。
  bool wet=tg<1e3&&ground.z>-1.36;
  float reflection=0.;
  vec3 surface=vec3(0.);
  if(wet){
    vec3 p=ground;
    float pool=smoothstep(.19,.6,noise2(p.xz*1.73));
    vec2 g=p.xz*3.1;
    vec3 h=texelFetch(iNoise,ivec2(floor(g)+128.)&255,0).rgb;
    vec2 ring=fract(g)-.5+.28*(h.xy-.5);
    float ph=fract(iTime*1.9+h.z*7.),rt=length(ring)-ph*.36;
    vec2 rp=ring*gauss7(rt*42.)*sin(rt*162.)*(1.-ph)*4.;
    vec2 bump=textureLod(iNoise,p.xz*vec2(.12,.71),0.).xy-.5;
    vec2 slope=bump*(.021-.016*pool)+rp*.048;
    vec3 gn=unit7(vec3(slope.x,1.,slope.y));
    surface=vec3(.008,.013,.021)*(.18+noise2(p.xz*113.))+.045*length(rp);
    reflection=exp(-.029*tg)*(.16+.44*pool)*(.66+.38*noise2(p.xz*vec2(6.,57.)));
    ro=p+vec3(0.,.002,0.); rd=reflect(rd,gn); rd.y=max(rd.y,.0001);
  }
  float t; vec3 c=street7(ro,rd,t);
  vec3 n; float id;
  // 足后仍需保留前景角色的遮挡。每个像素只需一次角色步进。
  bool direct=wet&&ground.z<.16;
  vec3 rl=local7(direct?iCamPos:ro),dl=local7(direct?ray:rd);
  float tb=bird7(rl,dl,direct?tg:t,wet&&!direct?24:96,n,id);
  bool hit=tb<1e3;
  if(hit){
    t=tb;
    c=coat7(rl+dl*t,n,dl,id);
    if(direct){ wet=false; ro=iCamPos; rd=ray; }
  }
  float depth=wet?tg:t;
  vec3 p=ro+rd*t;
  vec3 fog=vec3(.012,.034,.06);
  fog+=PINK*.33*gauss7((p.x-.41)*.89);
  fog+=SOD*.18*gauss7((p.x+.82)*1.25);
  if(hit) fog*=.4;
  float tr=exp(-.029*t);
  vec3 v=LAMP-ro; float s=dot(v,rd);
  if(s>0.&&s<t){
    vec3 l=ro+s*rd-LAMP;
    c+=SOD*(gauss7(length(l*vec3(6,24,6)))*9.+.22/(1.+dot(l,l)*14.));
  }
  vec3 col=c*tr+fog*(1.-tr);
  if(wet) col=(surface+.05*fog+col*reflection)*(.24+.76*smoothstep(.09,.58,length(ground.xz)));
  rd=ray; ro=iCamPos;
  col+=rain7(ro,rd,depth);
  // 红核和镜像在真实眼心与镜像眼心上投影，在远处保留亚像素能量。
  if(iP[0].z>0.&&iTime<6.37){
    vec3 eye=iP[1].xyz;
    vec3 v=eye-ro,w=eye*vec3(1,-1,1)-ro;
    float r=length(v-rd*dot(v,rd)), rw=length((w-rd*dot(w,rd))*vec3(.8,.58,1.));
    col+=vec3(1.,.014,.006)*(1.-smoothstep(5.82,6.37,iTime))*
      (5.2*gauss7(r/.017)+.45*gauss7(r/.067)+4.2*gauss7(rw/.022)+.29*gauss7(rw/.067));
    col+=vec3(.05,.16,.85)*iP[2].w*gauss7((fc.y/iResolution.y-1.+iP[2].z)*285.)*.4;
  }
  O=vec4(traffic7(col,uv),depth);
}
`
  });
})();
