// =====================================================================
// lib.glsl — 所有镜头共享的 GLSL 库（噪声 / SDF / 相机 / 光照 / 城市 / 车流 / 文字 / 鹈鹕）
// 单位：米。y 轴向上。所有函数都是纯函数，可在任何镜头里直接调用。
// =====================================================================
#define PI 3.14159265
#define TAU 6.28318531
#define sat(x) clamp(x,0.,1.)

// ---------------------------------------------------------------- 哈希
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float hash13(vec3 p3){ p3=fract(p3*.1031); p3+=dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
vec2  hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
vec3  hash32(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
vec3  hash33(vec3 p3){ p3=fract(p3*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yxx)*p3.zyx); }

// ---------------------------------------------------------------- 噪声（基于 iNoise 纹理，快）
float noise2(vec2 x){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return textureLod(iNoise,(i+f+.5)/256.,0.).x; }
float noise3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); vec2 uv=(i.xy+vec2(37.,17.)*i.z)+f.xy; vec2 rg=textureLod(iNoise,(uv+.5)/256.,0.).yx; return mix(rg.x,rg.y,f.z); }
float fbm2(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float fbm3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*noise3(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=.5; } return s; }

// ---------------------------------------------------------------- 变换
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }   // p.xz*=rot(a) 绕 y 轴旋转
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
vec2 opU(vec2 a,vec2 b){ return a.x<b.x?a:b; }                           // (距离, 材质ID) 合并

// ---------------------------------------------------------------- SDF 基元（iq）
float sdSphere(vec3 p,float r){ return length(p)-r; }
float sdBox(vec3 p,vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
float sdRoundBox(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float sdBox2(vec2 p,vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float sdCapsule(vec3 p,vec3 a,vec3 b,float r){ vec3 pa=p-a,ba=b-a; float h=sat(dot(pa,ba)/dot(ba,ba)); return length(pa-ba*h)-r; }
float sdSeg(vec3 p,vec3 a,vec3 b){ vec3 pa=p-a,ba=b-a; float h=sat(dot(pa,ba)/dot(ba,ba)); return length(pa-ba*h); }
float sdEllipsoid(vec3 p,vec3 r){ float k0=length(p/r),k1=length(p/(r*r)); return k0*(k0-1.)/k1; }
float sdCylY(vec3 p,float h,float r){ vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h); return min(max(d.x,d.y),0.)+length(max(d,0.)); }
float sdTorus(vec3 p,vec2 t){ vec2 q=vec2(length(p.xz)-t.x,p.y); return length(q)-t.y; }
float sdRoundCone(vec3 p,vec3 a,vec3 b,float r1,float r2){
  vec3 ba=b-a; float l2=dot(ba,ba),rr=r1-r2,a2=l2-rr*rr,il2=1./l2; vec3 pa=p-a; float y=dot(pa,ba),z=y-l2;
  vec3 xv=pa*l2-ba*y; float x2=dot(xv,xv),y2=y*y*l2,z2=z*z*l2,k=sign(rr)*rr*rr*x2;
  if(sign(z)*a2*z2>k) return sqrt(x2+z2)*il2-r2;
  if(sign(y)*a2*y2<k) return sqrt(x2+y2)*il2-r1;
  return (sqrt(x2*a2*il2)+y*rr)*il2-r1;
}
// 二次贝塞尔曲线距离（用于弯曲的桥面、脖子、轨道等）——返回 vec2(距离, 参数t)
vec2 sdBezier(vec3 pos,vec3 A,vec3 B,vec3 C){
  vec3 a=B-A,b=A-2.*B+C,c=a*2.,d=A-pos; float kk=1./dot(b,b),kx=kk*dot(a,b),ky=kk*(2.*dot(a,a)+dot(d,b))/3.,kz=kk*dot(d,a);
  vec2 res; float p=ky-kx*kx,p3=p*p*p,q=kx*(2.*kx*kx-3.*ky)+kz,h=q*q+4.*p3;
  if(h>=0.){ h=sqrt(h); vec2 x=(vec2(h,-h)-q)/2.; vec2 uv=sign(x)*pow(max(abs(x),vec2(1e-12)),vec2(1./3.)); float t=sat(uv.x+uv.y-kx); vec3 w=d+(c+b*t)*t; res=vec2(dot(w,w),t); }
  else{ float z=sqrt(-p),v=acos(q/(p*z*2.))/3.,m=cos(v),n=sin(v)*1.732050808; vec3 t=sat(vec3(m+m,-n-m,n-m)*z-kx);
    vec3 w=d+(c+b*t.x)*t.x; float dis=dot(w,w); res=vec2(dis,t.x); w=d+(c+b*t.y)*t.y; float dis2=dot(w,w); if(dis2<dis) res=vec2(dis2,t.y); }
  res.x=sqrt(res.x); return res;
}

// ---------------------------------------------------------------- 相机（与 JS 的 camBasis/project 完全一致）
mat3 camMat(vec3 ro,vec3 ta,float roll){ vec3 F=normalize(ta-ro); vec3 up=vec3(sin(roll),cos(roll),0.); vec3 R=normalize(cross(F,up)); vec3 U=cross(R,F); return mat3(R,U,F); }
// lens = 焦距 mm（24mm 画幅高）：14 超广角 / 24 广角 / 35 标准偏广 / 50 标准 / 85 人像 / 135+ 长焦
vec3 camRay(vec2 fc,vec3 ro,vec3 ta,float lens,float roll){ vec2 uv=(fc-.5*iResolution.xy)/iResolution.y; return normalize(camMat(ro,ta,roll)*vec3(uv,lens/24.)); }
// 使用镜头 camera(t) 在 JS 中给出的相机（iCamPos/iCamTar/iCamLens/iCamRoll）
vec3 engineRay(vec2 fc){ return camRay(fc,iCamPos,iCamTar,iCamLens,iCamRoll); }

// ---------------------------------------------------------------- 光照小工具
float fresnel(vec3 n,vec3 v,float f0){ float x=1.-sat(dot(n,-v)); float x2=x*x; return f0+(1.-f0)*x2*x2*x; }
// 点光源：返回漫反射+高光（rough 0..1），含平方反比衰减。p 表面点，n 法线，rd 视线方向
vec3 pointLight(vec3 p,vec3 n,vec3 rd,vec3 lp,vec3 col,float rough){
  vec3 l=lp-p; float d2=dot(l,l); l*=inversesqrt(d2);
  float dif=sat(dot(n,l)); vec3 h=normalize(l-rd); float sh=exp2(10.*(1.-rough)+1.);
  float spe=pow(max(dot(n,h),1e-6),sh)*(sh+8.)/25.;
  return col*(dif+spe*(1.-rough*.7))/(1.+d2);
}
// 方向光
vec3 dirLight(vec3 n,vec3 rd,vec3 l,vec3 col,float rough){
  float dif=sat(dot(n,l)); vec3 h=normalize(l-rd); float sh=exp2(10.*(1.-rough)+1.);
  return col*(dif+pow(max(dot(n,h),1e-6),sh)*(sh+8.)/25.*(1.-rough*.7));
}
// 射线到线段的最近距离；out s:线段参数 0..1，out tr:射线参数
float raySeg(vec3 ro,vec3 rd,vec3 a,vec3 b,out float s,out float tr){
  vec3 ba=b-a,oa=ro-a; float d1=dot(rd,ba),d2=dot(ba,ba),d3=dot(oa,rd),d4=dot(oa,ba);
  float den=d2-d1*d1; s=den>1e-6?sat((d4-d1*d3)/den):0.; vec3 q=a+ba*s; tr=max(dot(q-ro,rd),0.);
  return length(ro+rd*tr-q);
}
// 体积辉光：线段（霓虹灯管、光轨）沿视线的辉光，tmax 为场景命中距离（遮挡）
float segGlow(vec3 ro,vec3 rd,float tmax,vec3 a,vec3 b,float r){
  float s,tr; float d=raySeg(ro,rd,a,b,s,tr); if(tr>tmax) return 0.; return r*r/(d*d+r*r);
}
float pointGlow(vec3 ro,vec3 rd,float tmax,vec3 c,float r){
  float tr=max(dot(c-ro,rd),0.); if(tr>tmax) return 0.; vec3 q=ro+rd*tr-c; return r*r/(dot(q,q)+r*r);
}
// 指数雾 + 高度雾
// dens：地面处的雾密度（每米），hfall：随高度衰减系数（越大雾越贴地）
vec3 fogMix(vec3 col,float t,vec3 ro,vec3 rd,vec3 fogCol,float dens,float hfall){
  float ry=abs(rd.y)<1e-4?1e-4:rd.y;
  float fa=dens/hfall*exp(-ro.y*hfall)*(1.-exp(-t*ry*hfall))/ry;
  return mix(col,fogCol,1.-exp(-max(fa,0.)));
}
vec3 fogSimple(vec3 col,float t,vec3 fogCol,float dens){ return mix(col,fogCol,1.-exp(-t*dens)); }

// ---------------------------------------------------------------- 夜空（城市光污染、被霓虹照亮的低云，可选闪电）
vec3 nightSky(vec3 rd,float t,float lightning){
  float h=rd.y;
  vec3 top=vec3(.006,.006,.02), mid=vec3(.035,.02,.06), hor=vec3(.20,.06,.12);
  vec3 c=mix(hor,mid,sat(h*4.)); c=mix(c,top,sat(h*1.6-.2));
  vec2 cp=rd.xz/max(rd.y+.06,.02);
  float cl=fbm2(cp*.35+vec2(t*.02,t*.01)); cl=smoothstep(.35,.85,cl);
  vec3 under=mix(vec3(.30,.08,.22),vec3(.06,.12,.28),sat(cp.x*.05+.5));
  c=mix(c,under*(.35+.65*sat(1.-h*2.)),cl*sat(h*6.)*.85);
  c+=lightning*(.6+.4*cl)*vec3(.7,.75,1.)*sat(h*3.);
  return c;
}

// ---------------------------------------------------------------- 文字图集（真·中日文字符）
// iGlyph：32×16 网格，每格一个字符。R=清晰字形，G=柔和光晕。字符串表见 ENGINE.md / 自动生成的 T_xxx 宏。
vec2 glyph(vec2 uv,float idx){
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return vec2(0);
  vec2 cell=vec2(mod(idx,32.),floor(idx/32.));
  return textureLod(iGlyph,(cell+vec2(uv.x,1.-uv.y)*.94+.03)/vec2(32.,32.),0.).rg;
}
// 横排：p.x ∈ [0,len)，p.y ∈ [0,1)（从下到上）。用法：txt(p, T_RAMEN)
vec2 txt(vec2 p,float start,float len){ if(p.x<0.||p.x>=len) return vec2(0); return glyph(vec2(fract(p.x),p.y),start+floor(p.x)); }
// 竖排：p.y ∈ (-len,0]（从上往下数第几个字），p.x ∈ [0,1)
vec2 txtV(vec2 p,float start,float len){ float k=floor(-p.y); if(k<0.||k>=len) return vec2(0); return glyph(vec2(p.x,1.-fract(-p.y)),start+k); }

// ---------------------------------------------------------------- 老式 CRT 显示器（年代感彩蛋）
// 显示 iRetro 纹理：上一版那只扁平矢量鹈鹕骑自行车的画面（镜头需设置 retro:true 才会逐帧刷新动画）
// uv ∈ [0,1]²（屏幕局部坐标，y 向上）；返回 HDR 自发光（含曲面、扫描线、荧光粉三色栅格、滚动亮带、闪烁）
vec3 crtImage(vec2 uv,float t,float bright){
  vec2 c=uv-.5; uv=.5+c*(1.+dot(c,c)*.22);
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return vec3(0);
  vec3 col=textureLod(iRetro,uv,0.).rgb; col*=col;
  col*=.72+.28*sin(uv.y*192.*TAU);
  float m=mod(floor(uv.x*1536.),3.); col*=m<.5?vec3(1.15,.85,.85):m<1.5?vec3(.85,1.15,.85):vec3(.85,.85,1.15);
  col*=1.-.18*smoothstep(.06,0.,abs(fract(uv.y*.7-t*.12)-.5));
  float edge=smoothstep(0.,.05,uv.x)*smoothstep(1.,.95,uv.x)*smoothstep(0.,.06,uv.y)*smoothstep(1.,.94,uv.y);
  return col*edge*bright*(.95+.05*sin(t*113.));
}

// ---------------------------------------------------------------- 雨：地面涟漪法线扰动（湿地面用）
// 返回要加到法线 xz 上的扰动
vec2 ripples(vec2 p,float t,float density){
  vec2 acc=vec2(0); vec2 ip=floor(p);
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 c=ip+vec2(i,j); vec3 h=hash32(c); if(h.z>density) continue;
    float tt=fract(t*1.1+h.z*7.31); vec2 d=p-(c+h.xy); float r=length(d);
    float ring=r-tt*.75; float w=exp(-ring*ring*300.)*(1.-tt)*(1.-tt);
    acc+=d/max(r,1e-3)*w*sin(ring*70.)*.6;
  }
  return acc;
}

// ---------------------------------------------------------------- 城市楼群（域重复）
// cell：街区边长（米）；street：道路宽度；hmin/hmax：楼高范围。返回 vec2(距离, 0)；id 输出街区格坐标与随机数
// 注意：返回值已用格子边界截断，保证步进不会穿越到相邻格子。
float sdCity(vec3 p,float cell,float street,float hmin,float hmax,out vec3 info){
  vec2 id=floor(p.xz/cell); vec2 q=p.xz-(id+.5)*cell;
  vec3 h=hash32(id+17.);
  float H=mix(hmin,hmax,h.x*sqrt(h.x));
  float half_=cell*.5-street*.5;
  vec2 fp=vec2(half_*mix(.7,1.,h.y),half_*mix(.7,1.,h.z));
  float d=sdBox(vec3(q.x,p.y-H*.5,q.y),vec3(fp.x,H*.5,fp.y));
  // 退台：上部收进
  float H2=H*mix(1.1,1.35,h.y);
  d=min(d,sdBox(vec3(q.x,p.y-H2*.5,q.y),vec3(fp*.62,H2*.5)));
  info=vec3(id,h.x);
  // 格子边界截断
  vec2 rb=(cell*.5-abs(q))+.05; d=min(d,max(min(rb.x,rb.y),.0)+.05);
  return d;
}
// 楼面窗户自发光：p 命中点，n 法线，info 来自 sdCity。返回 HDR 自发光
vec3 cityWindows(vec3 p,vec3 n,vec3 info,float t){
  if(abs(n.y)>.5) return vec3(0);
  vec2 uv=abs(n.x)>.5?p.zy:p.xy;
  vec2 g=uv*vec2(1./1.5,1./3.4); vec2 gi=floor(g),gf=fract(g);
  vec3 bh=hash32(info.xy*7.3);                                 // 每栋楼的“性格”
  float litRatio=mix(.12,.75,bh.x);                            // 有的楼几乎全黑，有的灯火通明
  float floorOn=step(.35,hash12(vec2(gi.y,info.x*13.+info.y))); // 整层亮/暗
  float on=step(1.-litRatio,hash12(gi+info.xy*31.))*mix(.25,1.,floorOn);
  float flick=step(.997,hash12(gi+floor(t*5.)));
  float frame=smoothstep(.08,.14,gf.x)*smoothstep(.92,.86,gf.x)*smoothstep(.12,.2,gf.y)*smoothstep(.88,.8,gf.y);
  vec3 h=hash32(gi*1.7+info.xy);
  vec3 warm=vec3(1.,.66,.36), cool=vec3(.62,.82,1.), neon=bh.y<.5?vec3(1.,.2,.55):vec3(.25,.9,1.);
  vec3 col=h.x<.62?warm:h.x<.9?cool:neon;
  col=mix(col,bh.z<.5?warm:cool,.35);                          // 同一栋楼色调统一
  float blind=.55+.45*smoothstep(.2,.8,noise2(gi*.37+info.xy)); // 百叶窗/窗帘
  vec3 w=col*on*frame*(1.-flick)*(.35+1.2*h.y)*blind;
  // 楼体边角的竖向霓虹灯带（少数楼有）
  float edge=1.-smoothstep(.0,.25,min(abs(fract(uv.x/9.)-.5)*9.,99.));
  w+=step(.72,bh.y)*edge*(bh.z<.5?vec3(1.,.15,.5):vec3(.2,.85,1.))*1.8*smoothstep(.0,.3,fract(uv.y*.02+t*.05+bh.x));
  return w;
}
// ---------------------------------------------------------------- 车流：解析车灯光轨（远景/中景用，极便宜）
// 车道为直线 a + s*dir（dir 单位向量），长度 len；车按 spacing 间隔，以 speed(m/s) 沿 dir 移动；
// 每辆车两盏灯，左右间距 w；streak 为拖尾长度（米，模拟运动模糊）。tmax 为场景命中距离。返回 HDR 颜色。
vec3 laneLights(vec3 ro,vec3 rd,float tmax,vec3 a,vec3 dir,float len,float spacing,float speed,float t,vec3 col,float seed,float streak,float w){
  vec3 side=normalize(cross(dir,vec3(0,1,0)))*w*.5; vec3 acc=vec3(0);
  for(int k=0;k<2;k++){
    vec3 a2=a+(k==0?side:-side);
    float s,tr; float d=raySeg(ro,rd,a2,a2+dir*len,s,tr); if(tr>tmax) continue;
    float x=s*len-speed*t; float cellI=floor(x/spacing); float fx=x-cellI*spacing;
    float hv=hash11(cellI+seed); if(hv<.25) continue;           // 有些位置没车
    float off=hv*spacing*.5; float u=fx-off;
    float body=smoothstep(-streak,0.,u)*smoothstep(.3,0.,u);      // 拖尾在车后
    float r=.05+tr*.0012; float glow=r*r/(d*d+r*r);
    float edge=smoothstep(0.,.01,s)*smoothstep(1.,.99,s);         // 避免线段端点形成光斑
    acc+=col*body*glow*edge*(.7+.6*hash11(cellI*3.1+seed));
  }
  return acc;
}

// ---------------------------------------------------------------- 简易轿车 SDF（局部坐标：车头朝 +z，底在 y=0，长约4.4m）
// mat 输出：1 车身 2 车窗 3 前灯(自发光白) 4 尾灯(自发光红) 5 轮胎
float sdCar(vec3 p,out float mat){
  float body=sdRoundBox(p-vec3(0,.55,0),vec3(.88,.28,2.15),.22);
  float cab=sdRoundBox(p-vec3(0,1.,-.25),vec3(.74,.2,1.05),.2);
  float d=smin(body,cab,.25); mat=1.;
  float win=sdRoundBox(p-vec3(0,1.02,-.25),vec3(.76,.14,1.),.15); if(win<d+.01&&p.y>.88) mat=2.;
  vec3 q=p; q.x=abs(q.x);
  float hl=sdRoundBox(q-vec3(.6,.6,2.3),vec3(.22,.05,.05),.03); if(hl<d){ d=hl; mat=3.; }
  float tl=sdRoundBox(q-vec3(.45,.68,-2.33),vec3(.42,.04,.04),.03); if(tl<d){ d=tl; mat=4.; }
  q.z=abs(q.z);
  float wh=sdCylY((q-vec3(.82,.33,1.35)).yxz,.12,.33); if(wh<d){ d=wh; mat=5.; }
  return d;
}

// 计算法线的通用宏：在镜头里定义 float map(vec3 p) 后可用 calcNormal(p)
// 用 ZERO 循环防止编译器把 fn 内联 4 次（ANGLE/D3D 下编译时间会暴涨）
#define CALC_NORMAL(fn) vec3 calcNormal(vec3 p){ vec3 n=vec3(0); for(int i=ZERO;i<4;i++){ vec3 e=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.); n+=e*fn(p+e*.0007); } return n/max(length(n),1e-9); }
