/* S03 后五秒。t 为整镜内时间，独立调试时 S03b@0 = S03@7。
   匝道角在 xz 平面顺时针增加，眼局部 xy 角逆时针增加。
   S04 首帧请用正俯视、+x 向右、-z 向上。P7Close 在 11s 消除轴偏和头部倾角。
   孔边第 j 条缝为 irisRot + PEL.IRIS_SEAM0 - j*TAU/9 = -LJ.RAMP_A0 - j*TAU/9。
   向外按归一化半径再减 .95，与 ljRampA 从 R0 到 R8 的九条弧线同向同角。 */
(() => {
  const lines=[
    [7.8,'加密委托 #4471 · 委托人：███'],
    [8.5,'目标：零号乘客'],
    [9.2,'银河线末班 · 第 7 节车厢'],
    [9.9,'酬金：归还你的第一段记忆'],
    [10.8,'接受？ ▶ 是'],
    [11.3,'已接受'],
  ];
  const seam=-LJ.RAMP_A0-PEL.IRIS_SEAM0;
  SHOT({
    id:'S03b', name:'雨帘 · 义眼', dur:5,
    camera:s=>P7Close(7+s).cam,
    phrases:Object.fromEntries(lines.map(([,line],k)=>['P7_C'+k,line])),
    params(s){
      const t=7+s,open=sstep(11.18,11.3,t);
      return [t,P7_YAW,.36+.31*sstep(7.05,7.78,t)+.33*open,
        seam-.31*(1-open)-.23*(1-sstep(7,7.78,t)),...lines.map(([a])=>+(t>=a)),+(t>=9.9&&t<10.2)];
    },
    post(s){
      const t=7+s, error=t>=9.9&&t<10.2, d=P7Close(t).d;
      return {focus:d-.008, aperture:error?0:.027, maxCoc:.016, bloom:.44, bloomThr:.94,
        streak:.08, ca:.07, grain:.036, vig:.62, weave:0, distort:0, contrast:1.06, lift:[.006,.009,.022],
        glitch:error?.64:0, flash:t>=11.3?.54*exp(-33*(t-11.3)):0, flashCol:[1,.36,.21]};
    },
    overlay(ctx,s,{W,H,letter}){
      const t=7+s;
      if(t<7.8||(t>=9.98&&t<10.2)) return;
      if(t>=11.3){
        const a=1-sstep(11.71,11.95,t);
        HUD.text(ctx,lines[5][1],W*.5,H*.5,{font:`500 49px ${FONT_SANS}`,spacing:13,
          align:'center',base:'middle',color:'#ffb896',alpha:a,glowColor:'#ff1a03',glow:22});
        return;
      }
      const x=W*.678, w=W*.293, top=H*.374;
      ctx.save();
      const shade=ctx.createLinearGradient(x-165,0,x+34,0);
      shade.addColorStop(0,'rgba(5,4,15,0)');
      shade.addColorStop(1,'rgba(5,4,15,.92)');
      ctx.globalAlpha=sstep(10.73,10.93,t);
      ctx.fillStyle=shade; ctx.fillRect(x-165,letter,W-x+165,H-2*letter);
      // 磁带断讯的头两帧仍能看到酬金一行的残像。
      ctx.globalAlpha=t<10?1-sstep(9.9,9.98,t):1;
      const tint='#ff6955';
      HUD.line(ctx,x,top-55,x+w,top-55,{width:1.4,color:tint,alpha:.52,glow:0});
      for(let i=0;i<5;i++){
        const [at,msg]=lines[i];
        if(t<at)break;
        const y=top+[0,77,135,216,307][i];
        const size=[35,44,36,37,41][i], lit=1-sstep(at,at+.2,t);
        ctx.save(); ctx.font=`500 ${size}px ${FONT_MONO},${FONT_SANS}`;
        ctx.translate(x,y); ctx.scale(min(1,w/ctx.measureText(msg).width),1);
        HUD.text(ctx,msg,0,0,{font:ctx.font, color:lit>.6||i===4?'#ffd3b3':i===0?'#ef776b':'#ff5543',glowColor:'#ec180b',glow:7+lit*12});
        ctx.restore();
      }
      ctx.restore();
    },
    frag: `
const vec3 RED7=vec3(1.,.023,.008), GOLD7=vec3(1.,.442,.126), COLD7=vec3(.29,.57,.95);
float gauss7(float x){ return exp(-x*x); }
float wrap7(float a){return mod(a+PI,TAU)-PI;}
vec3 loc7(vec3 p){ p.xz*=rot(iP[0].y); return p; }

// 4:3 的磁带闪帧，只露车轮、车架和一小段踏板，不提前揭开角色。
vec3 tape7(vec2 uv){
  float f=floor(iTime*24.);
  float tear=gauss7((uv.y-.24+.09*mod(f,6.))*24.);
  uv.x+=.065*tear+.014*(hash11(floor(uv.y*177.)+f)-.5);
  uv.y+=.012*(hash11(f+14.)-.5);
  if(abs(uv.x)>.5) return vec3(.001,.002,.001);
  vec2 q=uv-vec2(-.205,-.086);
  float d=abs(length(q)-.197);
  vec3 p=vec3(q,0.);
  vec3 a=vec3(.279,.024,0.),b=vec3(.185,.229,0.),c=vec3(.49,.234,0.);
  d=min(d,min(sdSeg(p,vec3(0),b),sdSeg(p,a,vec3(0))));
  d=min(d,min(sdSeg(p,a,b),min(sdSeg(p,a,c),sdSeg(p,b,c))));
  d=min(d,abs(length(q-a.xy)-.041));
  float noise=textureLod(iNoise,uv*1.78+f*.037,0.).r;
  float bands=.15+.85*step(.28,fract(uv.y*210.));
  return vec3(.07,1.,.23)*(.026+.108*noise+.11*tear+.75*gauss7(d/.005)+.31*gauss7(d/.017))*
    (.52+.48*bands)*(.57+.43*hash11(floor(uv.y*159.)+f))*(1.-smoothstep(.32,.65,length(uv)));
}

// 主屏上是真正投影到眼底的字形。与清晰副本共用短语及触发时刻。
vec3 screen7(vec2 q,float t){
  float r=length(q);
  vec3 c=RED7*(.026+.085*gauss7((r-.005)/.0016)+4.9*(1.-smoothstep(7.,7.76,t))*gauss7(r/.0036));
  if(iP[2].y>.5) return RED7*(.026+.29*gauss7((r-.0068)/.00036)+.047*gauss7(r/.003));
  if(iP[1].x<.5) return c;
  // 角膜水膜下滑，在眼底投影上形成移动的局部折射。外侧编号由独立水珠遮挡。
  vec2 flow=q-vec2(.0017,.0035-.002*(t-7.8));
  q-=.17*flow*exp(-dot(flow,flow)*510000.);
  q*=.88+dot(q,q)*3000.;
  q.x+=.00004*sin(q.y*1700.+t*2.);
  float row=clamp(floor(2.5-q.y/.0011),0.,4.);
  vec2 sl=row<.5?vec2(T_P7_C0):row<1.5?vec2(T_P7_C1):row<2.5?vec2(T_P7_C2):row<3.5?vec2(T_P7_C3):vec2(T_P7_C4);
  float on=row<.5?iP[1].x:row<1.5?iP[1].y:row<2.5?iP[1].z:row<3.5?iP[1].w:iP[2].x;
  vec2 uv=vec2((q.x+.00368)/min(.00736/sl.y,.00067),.5+(q.y+(row-2.)*.0011)/.00085);
  vec2 g=wTxt(uv,sl);
  return c+vec3(1.,.078,.035)*on*(2.35*g.x+.32*g.y)*(.77+.23*cos(q.y*33000.));
}

// 毫米级眼内机构。角膜球壳和水珠解析求交，偏折一次后只对内部零件步进。
vec3 metal7(vec3 q,vec3 n,float m,float t){
  float r=length(q.xy),a=atan(q.y,q.x+1e-10);
  float grain=noise3(q*6200.);
  float tick=abs(fract(a*60./TAU+.5)-.5);
  float brush=.5+.5*sin(r*91800.+grain*2.);
  vec3 c;
  if(m<8.05) return screen7(q.xy,t);
  if(m<8.15){
    vec2 glyphs=wTxt(pelEngraving(q.xy),vec2(T_PEL_TAG));
    float engrave=glyphs.x;
    float mark=(1.-smoothstep(.016,.074,tick))*smoothstep(.0139,.01405,r);
    float cut=gauss7((r-.01389)/.000048)+gauss7((r-.01132)/.00006);
    float glint=.14+.52*gauss7(wrap7(a-2.2)/.56)+.43*gauss7(wrap7(a+.65)/.62);
    float patina=.67+.5*noise2(q.xy*910.);
    c=GOLD7*glint*(.36+.17*brush+.42*grain)*(.42+.58*n.z)*patina;
    c+=COLD7*.125*gauss7(wrap7(a+.24)/.34)*patina;
    c*=1.-.57*smoothstep(.01382,.0142,r);
    c*=1.-.91*max(engrave,mark);
    c*=1.-.8*cut;
    c+=GOLD7*(mark*.14+(gauss7((r-.01487)/.000049)+.68*gauss7((r-.01143)/.000043))*glint);
    c+=RED7*(.052+.64*gauss7((r-.01097)/.00015));
  }else{
    vec3 ir=pelIris(q.xy,PG);
    float groove=abs(ir.x-.5);
    float scratch=noise2(vec2(a*12.,r*12600.));
    float glint=.1+.9*gauss7(wrap7(a-1.93)/.68)+.5*gauss7(wrap7(a+.96)/.61);
    float shade=(.31+.69*ir.x)*(.56+.26*grain+.18*brush);
    c=vec3(.223,.303,.4)*shade*(.09+glint)*(.55+.45*n.z);
    c+=vec3(.1,.14,.23)*smoothstep(.76,.92,scratch)*glint;
    c*=1.-.84*smoothstep(.42,.495,groove);
    c+=RED7*(.06+.24*ir.x+1.4*gauss7(ir.z/.00023))*exp(-max(ir.z,0.)*430.);
    c+=vec3(1.,.075,.021)*gauss7((.5-groove)/.027)*1.39;
    c+=COLD7*glint*.4*gauss7((ir.x-.94)/.019);
  }
  return c;
}
void mainImage(out vec4 O,vec2 fc){
  vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
  if(abs(uv.y)>.5*iResolution.x/iResolution.y/2.39+.03){ O=vec4(0,0,0,1e3); return; }
  if(iP[2].z>.5){ O=vec4(tape7(uv),.154); return; }
  float t=iP[0].x;
  PelPose ps=pelPose(); pelLookUp(ps); ps.macro=2.; ps.iris=iP[0].z; ps.irisRot=iP[0].w; pelPrep(ps);
  vec3 center; mat3 B; pelEyeFrame(ps,center,B);
  vec3 ro=(loc7(iCamPos)-center)*B, rd=loc7(engineRay(fc))*B;
  float invD=1./max(-rd.z,.1);
  float front=(ro.z-.0104)*invD;
  vec2 xy=(ro+rd*front).xy;
  float r=length(xy), a=atan(xy.y,xy.x+1e-10);
  vec3 c=vec3(0), glass=vec3(0);
  float depth=front;
  if(r>.01523){
    // 眼窝边缘的湿羽和压痕。
    vec2 strand=vec2(xy.x*2400.+xy.y*420.+2.*sin(xy.y*194.),xy.y*380.);
    float f=noise2(strand)*(.36+.86*noise2(xy*211.))+.2*noise2(strand*3.7);
    float rim=gauss7((r-.01555)/.00048);
    c=vec3(.015,.021,.046)*(.23+f)*(.35+.65*smoothstep(.015,.019,r));
    c+=RED7*(.029+.09*rim)*(.5+f)*exp(-max(0.,r-.015)*114.);
    c+=COLD7*.07*f*gauss7((r-.016)/.00017);
    c+=GOLD7*.044*f*f*gauss7(wrap7(a-2.66)/.6)*gauss7((r-.018)/.006);
    depth+=.009+max(r-.015,0.)*.46;
  }else{
    vec3 start=ro+rd*((ro.z-.011)*invD);
    vec2 drop=(xy-pelDropXY())/.00172;
    float dd=length(drop);
    if(dd<1.){
      vec3 dn=vec3(drop,sqrt(max(1.-dd*dd,0.)));
      vec3 h=reflect(rd,dn);
      float f=fresnel(dn,rd,.06);
      glass+=GOLD7*(.23*f+4.2*gauss7(length(h.xy-vec2(-.58,.45))/.21));
      glass+=COLD7*(.031+.6*f+.32*gauss7((dd-.89)/.063)*max(-h.y,0.));
      glass+=RED7*.39*gauss7((h.y+.48+.42*h.x)/.13)*smoothstep(.1,.73,dd);
      start.xy-=drop*(.0022+.0018*f);
      depth-=dn.z*.00145;
    }
    if(r<.0108){
      vec3 o=start+vec3(0,0,.004);
      float b=dot(o,rd), disc=b*b-dot(o,o)+.0152*.0152;
      vec3 lens=start+rd*(-b-sqrt(max(disc,0.)));
      vec3 n=(lens+vec3(0,0,.004))/.0152;
      vec3 mir=reflect(rd,n);
      // 钠灯映在弧形角膜上。靠近瞳孔时衰减，保留投影字的对比度。
      float arc=gauss7((length(mir.xy)-.913)/.026)*gauss7(wrap7(a-2.24)/.49);
      // 接受时琥珀弧退去，孔边九个顶点均保留清晰轮廓。
      glass+=GOLD7*(arc*2.18+.056*gauss7(wrap7(a-2.1)/.65)*smoothstep(.004,.009,r))*
             (1.-.92*smoothstep(11.18,11.46,t));
      glass+=vec3(.36,.59,1.)*.56*gauss7((r-.0099)/.00022)*gauss7(wrap7(a+.76)/.68);
      glass+=RED7*.4*gauss7((r-.01046)/.00015);
      start=lens;
      rd=refract(rd,n,.93);
      depth=(ro.z-lens.z)*invD;
    }
    float march=0.,m=-1.; int k=-1; vec3 normal=vec3(0);
    float eps=max(.0000012,front*.12*24./(iCamLens*iResolution.y));
    for(int i=ZERO;i<68;i++){
      vec3 e=vec3(0);
      if(k>=0)e=.57735*(2.*vec3(float(((k+3)>>1)&1),float((k>>1)&1),float(k&1))-1.);
      float id; float d=sdPelEyeMacroL(center+B*(start+rd*march+e*eps*2.),id);
      if(k>=0){normal+=e*d; if(++k==4)break;continue;}
      if(i>=64)break;
      if(d<eps){m=id;if(m<8.05)break;k=0;continue;}
      march+=d;
      if(march>.011)break;
    }
    vec3 q=start+rd*march;
    normal/=max(length(normal),1e-10);
    // 擦过表圈倒角或叶片接缝的光线落到内部暗红衬底。
    c=m>0.?metal7(q,normal,m,t):vec3(.045,.011,.01);
    if(dd<1.) c*=.18+.26*dd;
    else c*=1.-.72*gauss7((dd-1.)/.23);
    if(r<.0108) c*=.98-.19*(r/.0108)*(r/.0108);
    c+=glass;
  }
  // 接上 S03a 的暗部和眼底发光，曝光随焦点穿过角膜逐渐打开。
  vec3 dark=mix(vec3(.005,.005,.008),vec3(.017,.011,.029),smoothstep(.0148,.0156,r));
  dark+=GOLD7*(.067*gauss7((r-.0132)/.00023)*gauss7(wrap7(a+2.95)/.56));
  if(r>.01523) dark=mix(dark,c,.67);
  float brim=xy.y-.083*xy.x;
  dark*=1.-.88*smoothstep(.022,.024,brim);
  dark+=GOLD7*.047*gauss7((brim-.0228)/.0007);
  ps.eyeGlow=.86;
  c=mix(dark+pelEyeFaceEmi(xy,ps),c,smoothstep(7.,7.32,t));
  O=vec4(max(c,0.),depth);
}
`
  });
})();
