// =====================================================================
// pelican.glsl v3 — 鹈鹕杀手「P-7」（全片共享角色）
// ---------------------------------------------------------------------
// 【坐标】局部坐标：脚底 y=0，面朝 +z（喙指向 +z），+x 是它的左侧 = 义眼一侧。站姿身高含帽约 1.55m，喙长 .43m。
//   缩放：sdPel(p/s, m)*s。镜头自己做世界↔局部变换（平移 + 绕 y 旋转：lp = w - pos; lp.xz *= rot(yaw);）。
// 【推荐用法（快、编译便宜）】
//   PelPose ps = pelPose(); pelSignature(ps); ps.time = iTime; ...   // 在 mainImage 里设姿态
//   pelPrep(ps);                                  // 每像素一次：骨架/IK/挂点预计算进全局 PG_*（必须在 map 之前）
//   map():   float m; float d = sdPel(局部p, m);  // m = 材质 ID（1..19，含小数子 ID）
//            sdPelStanding(p,m) 用于双臂自然下垂、双脚对称静立的姿态，仅四肢做镜像，保留头部不对称细节。
//   着色:    PelMat pm = pelMat(m, 局部p, 局部法线n);   // .alb .rough .metal .emi .n .sss .aniso .spec .tng
//            col = pm.emi + pelAmbient(pm, rd, 天光色, 地面反光色)
//                + Σ pelPointLight(pm, p, rd, 灯位置, 灯颜色强度) * pelHatShadow(局部p, 指向灯的方向)
//            （或 pelLight(pm, rd, l单位方向, 已衰减入射光)；含湿羽各向异性、喉囊透光、湿风衣强高光、逆光轮廓）
//   sdPelican(p, ps, m) / pelMaterial(m, p, n, ps) 保留独立 v1 造型，挂点不适用 v3。新镜头请用上面的写法。
//   编译技巧：把法线的 4 次采样并进步进循环（见 _turntable.js / S03a.js），map() 在源码中只出现一次。
// 【PelPose 字段】（v1 字段含义不变）
//   wing 0..1 双翼从风衣背缝展开（1=翼展约 3m，5 根指羽张开）   flap 振翅相位(弧度)   coat 0..1 风衣下摆被风吹起
//   headYaw 转头(+ 向它的左侧)   headPitch 颈部前探（+ 时颈前探；要「低头垂喙」请用 nod）
//   crouch 0..1 下蹲（脚留在地上，膝盖弯曲）  eyeGlow 义眼亮度(0..1.5，渐灭降到 0)  hat 1=头上有帽 0=无帽  beakOpen 0..1 张嘴
//   nod     低头(+，弧度)：喙垂向胸口。标志性姿态 1.0；抬头平视 .1；仰头 -.3。帽子只跟随 45% 的低头 → 帽檐压住眼睛
//   lean    上身绕髋前倾(弧度)。站姿 .12；骑行自动 +.8
//   ride    0..1 骑行（与 sdCyberBike 同一局部坐标对齐：臀在车座、翼尖握把、脚在踏板）  pedal 曲柄相位(弧度)
//   walk    0..1 行走幅度   walkPh 步态相位(弧度，持续增加)
//   sit     0..1 坐姿：坐面在局部 y=.40, z∈[-.25,.05]（镜头把车门边缘对齐到 y=.40, z≈.05），小腿垂在 z>0 一侧
//   pouch   喉囊鼓胀 0..1（默认 .25；呼吸 = .25+.07*sin(t*1.6)）
//   gun     左轮：0 无 | 1 藏在喉囊（喉囊里透出枪影）| 1→2 滑到喙尖 | 2→3 落入右翼尖 | 3 握在右翼尖
//   aim     0..1 右翼尖前伸举枪（配合 gun=3）
//   iris    义眼 9 叶光圈张开 0(小孔)..1(全开)   irisRot 九边形边法线的逆时针转角（眼局部 +x 起，弧度）
//           叶缝从顶点 irisRot + PI/9 开始，向外顺时针扭转 .95 弧度。与龙脊的投影对齐见 S03b.js。
//   bioEye  右眼(生物眼，-x 侧)睁开 0..1（平时 0：半闭、藏在帽檐阴影里）
//   wind    0..1 衣摆高频翻飞（骑行/滑翔/车顶）   time 动画时间（传 iTime；衣摆/呼吸/滴水用）
//   lod     0 近景全细节 | 1 中景（无纽扣/指羽/蹼/开衩）| 2 剪影（十几个基元）| 3 发光点：不要调 sdPel，用 pelEyeDot()
//   macro   1 = 头部挖掉义眼，自行并入 sdPelEyeMacroL()（距眼 < 0.3m）。2 = 同上但省去角膜和雨珠，供解析折射用。
//   handR/handL vec4：xyz=右/左翼尖目标（局部坐标），w=权重(0 按姿态自动)。摘帽、扶车门等自定义动作
// 【姿态预设】pelSignature(ps) 站立·喙垂胸·帽檐压低 | pelRidePose(ps, pedal) | pelGlidePose(ps, 展开0..1) | pelRoofPose(ps)
//             pelWalkPose(ps, 相位) | pelSitPose(ps) | pelAimPose(ps)（gun=3,aim=1） | pelLookUp(ps) 抬头平视
// 【独立部件】
//   float sdFedora(p, out mat)       礼帽：原点=帽檐平面中心，+y 上，+z 帽前。hat=0 时镜头自己摆：pelHandFrame 给翼尖位置/朝向
//   float sdRevolver(p, out mat)     老式六发左轮：原点=握把顶(手握处)，+z 枪管方向，+y 枪背。长约 .27m
//   float sdCyberBike(p, ps, out mat) 赛博自行车：与 sdPel 同一局部坐标（ps.ride=1 时人车对齐）；车轮转角 = ps.pedal*2.6
//   float sdPelEyeMacro(e, ps, out mat)  义眼微距子 SDF（眼局部坐标 e：原点眼心，+z 朝外，单位米；半径约 1.5cm）
//   float sdPelEyeMacroL(局部p, out mat) 同上，输入 sdPel 局部坐标（需 pelPrep，ps.macro=1 或 2）
//   PelMat pelMatEye(m,p,n) 微距材质（8..8.4）。pgEye(p) 返回眼局部坐标，pelIris(眼局部xy,ps) 返回叶片相位、覆盖、孔边距离。
//   展翼和拔枪需另取并集：sdPelWings(p,out m) / sdPelGun(p,out m)，均需先 pelPrep。
// 【挂点 / 坐标】（返回 sdPel 局部坐标；全部是纯函数，不依赖 pelPrep）
//   pelHeadToBody(ps, h) / pelHeadDir(ps, v)   头部坐标(头心原点, +z 喙向)→局部；pelHeadPos(ps) 头心
//   pelEyePos(ps) 义眼中心   pelEyeFrame(ps, out c, out mat3 B)  B 列=(ex,ey,ez)，ez 朝外；眼局部 e = transpose(B)*(p-c)
//   pelBeakTip(ps) 喙尖   pelPouchPos(ps) 喉囊中心   pelHatPos(ps) 帽檐中心   pelHatFrame(ps, out o, out mat3 B)
//   pelHandFrame(ps, side, out pos, out mat3 B)  side=+1 左翼尖 / -1 右翼尖；B 列=(x, y=手背上方, z=前臂方向)
//   pelGunFrame(ps, out o, out mat3 B)  当前左轮的位置/朝向（按 ps.gun 插值）；sdRevolver(transpose(B)*(p-o), m)
//   JS 侧（src/char.js）：PEL.eye/beakTip/head/hat/pouch/eyeAxis/eyeFrame(ps)、PEL.toWorld —— 与 GLSL 数值一致
// 【解析效果（零步数）】
//   pelDrips(roL, rdL, depth) 帽檐滴水（需 pelPrep；局部射线）：返回强度，乘逆光颜色加到画面
//   pelEyeDot(ro, rd, depth, 眼中心, 亮度) 远景发光点 LOD；pelHatShadow(局部p, l) 帽檐解析阴影(1 亮 0 阴)
// 【材质 ID】1 湿风衣 2 湿羽毛 3 喙 4 喉囊 5 礼帽毡 6 黑缎帽带 7 生物眼 8 义眼(核心发光)
//   8.1 黄铜刻度环 8.2 钛叶片 8.3 角膜(玻璃,透明) 8.4 角膜雨珠(水,透明)   9 橙色蹼足 10 翼/飞羽 11 黄铜扣件
//   12 领口暗红内衬 13 眼周裸皮 14 冠羽 15 机械护甲(腿) 16 左轮钢 17 胡桃木握把 18 车架碳纤维/轮胎 19 车圈青光(自发光)
//   场景材质请用 ≥ 20。
// 【性能】全身包围胶囊早退 + 头/臂/腿/翼/枪分组包围体；内部循环全是 ZERO；lod 越高越便宜。
// =====================================================================
struct PelPose {
  float wing; float headYaw; float headPitch; float coat; float flap; float crouch; float eyeGlow; float hat; float beakOpen;
  float nod; float lean; float ride; float pedal; float walk; float walkPh; float sit;
  float pouch; float gun; float aim; float iris; float irisRot; float bioEye;
  float wind; float time; float lod; float macro;
  vec4 handR; vec4 handL;
};
PelPose pelPose(){ PelPose p;
  p.wing=0.; p.headYaw=0.; p.headPitch=0.; p.coat=0.; p.flap=0.; p.crouch=0.; p.eyeGlow=1.; p.hat=1.; p.beakOpen=0.;
  p.nod=0.; p.lean=0.; p.ride=0.; p.pedal=0.; p.walk=0.; p.walkPh=0.; p.sit=0.;
  p.pouch=.25; p.gun=0.; p.aim=0.; p.iris=.5; p.irisRot=0.; p.bioEye=0.;
  p.wind=0.; p.time=0.; p.lod=0.; p.macro=0.; p.handR=vec4(0); p.handL=vec4(0); return p; }
void pelSignature(inout PelPose p){ p.nod=1.; p.lean=.12; p.headPitch=0.; p.coat=.1; }
void pelLookUp(inout PelPose p){ p.nod=.1; p.lean=.08; p.headPitch=0.; }
void pelRidePose(inout PelPose p,float pedal){ p.ride=1.; p.pedal=pedal; p.lean=0.; p.nod=-.55; p.headPitch=.25; p.wind=1.; p.coat=.4; }
void pelGlidePose(inout PelPose p,float w){ p.wing=w; p.lean=.35*w; p.nod=-.1; p.wind=1.; p.coat=.6; }
void pelRoofPose(inout PelPose p){ p.crouch=1.; p.lean=.7; p.nod=.25; p.wind=.8; p.coat=.5; }
void pelWalkPose(inout PelPose p,float ph){ p.walk=1.; p.walkPh=ph; p.lean=.1; p.nod=.6; }
void pelSitPose(inout PelPose p){ p.sit=1.; p.lean=.05; p.nod=.45; }
void pelAimPose(inout PelPose p){ p.gun=3.; p.aim=1.; p.nod=.15; p.lean=.05; }

#define PEL_U(dd,mm) { float d_=(dd); if(d_<d){ d=d_; mat=(mm); } }
const vec3 PEL_HIP=vec3(0.,.45,0.);
// 渐细胶囊（比 sdRoundCone 便宜得多；锥度小时误差可忽略）
float sdTaper(vec3 p,vec3 a,vec3 b,float r1,float r2){ vec3 pa=p-a,ba=b-a; float h=sat(dot(pa,ba)/max(dot(ba,ba),1e-12)); return length(pa-ba*h)-mix(r1,r2,h); }
const float PEL_HAT_FOLLOW=.45;                              // 帽子跟随低头的比例

// ---------------------------------------------------------------- 骨架变换（纯函数）
vec3 pelRoot(PelPose ps){ return vec3(0.,-ps.crouch*.18*(1.-ps.ride)+ps.ride*.3-ps.sit*.03,-ps.ride*.24); }
float pelLeanA(PelPose ps){ return ps.lean+ps.ride*.8; }
vec3 pelToUpper(vec3 p,PelPose ps){ vec3 q=p-pelRoot(ps)-PEL_HIP; q.yz*=rot(pelLeanA(ps)); return q+PEL_HIP; }
vec3 pelFromUpper(vec3 q,PelPose ps){ q-=PEL_HIP; q.yz*=rot(-pelLeanA(ps)); return q+PEL_HIP+pelRoot(ps); }
vec3 pelNeckTop(PelPose ps){ float pt=ps.headPitch; return vec3(0.,.38-max(pt,0.)*.06,.07+pt*.07)+ps.ride*vec3(0.,-.11,.12); }
const vec3 PEL_NOD=vec3(0.,-.03,-.06);                       // 低头转轴（头部坐标）
vec3 pelHeadDirU(vec3 v,PelPose ps){ v.yz*=rot(-ps.nod); v.yz*=rot(ps.headPitch*.9); v.xz*=rot(-ps.headYaw); return v; }
vec3 pelHeadToUpper(vec3 h,PelPose ps){ vec3 v=h-PEL_NOD; v.yz*=rot(-ps.nod); v+=PEL_NOD; v.yz*=rot(ps.headPitch*.9); v.xz*=rot(-ps.headYaw); return v+vec3(0.,1.04,.02)+pelNeckTop(ps); }
vec3 pelHeadToBody(PelPose ps,vec3 h){ return pelFromUpper(pelHeadToUpper(h,ps),ps); }
vec3 pelHeadDir(PelPose ps,vec3 v){ v=pelHeadDirU(v,ps); v.yz*=rot(-pelLeanA(ps)); return v; }
vec3 pelHeadPos(PelPose ps){ return pelHeadToBody(ps,vec3(0)); }
vec3 pelBeakTip(PelPose ps){ return pelHeadToBody(ps,vec3(0.,-.083,.5)); }
vec3 pelPouchPos(PelPose ps){ return pelHeadToBody(ps,vec3(0.,-.11,.25)); }
const vec3 PEL_HAT_O=vec3(0.,.058,-.012);
PelPose pelHatPose(PelPose ps){ PelPose h=ps; h.nod=ps.nod*PEL_HAT_FOLLOW; return h; }
vec3 pelHatPos(PelPose ps){ return pelHeadToBody(pelHatPose(ps),PEL_HAT_O); }
// 帽子坐标系（局部）：o=帽檐中心，B 列=(x,y=帽顶方向,z=帽前)；sdFedora(transpose(B)*(p-o))
void pelHatFrame(PelPose ps,out vec3 o,out mat3 B){
  PelPose h=pelHatPose(ps); o=pelHeadToBody(h,PEL_HAT_O);
  vec3 y=pelHeadDir(h,vec3(0.,cos(.2),sin(.2))), z=pelHeadDir(h,vec3(0.,-sin(.2),cos(.2)));
  B=mat3(cross(y,z),y,z);
}
// 义眼（+x 侧）在头部坐标中的位置与朝向
const vec3 PEL_EYE_C=vec3(.054,.02,.048);
mat3 pelEyeBasisH(){ vec3 ez=normalize(vec3(.86,.1,.5)); vec3 ex=normalize(cross(vec3(0.,1.,0.),ez)); return mat3(ex,cross(ez,ex),ez); }
vec3 pelEyePos(PelPose ps){ return pelHeadToBody(ps,PEL_EYE_C); }
void pelEyeFrame(PelPose ps,out vec3 c,out mat3 B){
  c=pelEyePos(ps); mat3 H=pelEyeBasisH(); B=mat3(pelHeadDir(ps,H[0]),pelHeadDir(ps,H[1]),pelHeadDir(ps,H[2]));
}

// 两段式 IK：a 根，c 目标，返回中间关节 m 与实际末端 e
void pelIK(vec3 a,vec3 c,float L1,float L2,vec3 pole,out vec3 m,out vec3 e){
  vec3 d=c-a; float l0=max(length(d),1e-4); vec3 dn=d/l0; float L=clamp(l0,abs(L1-L2)+.01,L1+L2-.002);
  float x=(L1*L1-L2*L2+L*L)/(2.*L); float h=sqrt(max(L1*L1-x*x,0.));
  vec3 pv=pole-dn*dot(pole,dn); pv/=max(length(pv),1e-4);
  m=a+dn*x+pv*h; e=a+dn*L;
}
// ---------------------------------------------------------------- 翼（背缝展开）坐标系（上身坐标）
void pelWingFrame(PelPose ps,float sd,out vec3 R0,out vec3 sv,out vec3 cv,out vec3 nv,out float L){
  float w=ps.wing, fl=sin(ps.flap)*.3*w;
  R0=vec3(sd*.09,.86,-.15);
  vec3 so=normalize(vec3(sd,.1+fl,-.1)), sf=normalize(vec3(sd*.3,-1.,-.45));
  sv=normalize(mix(sf,so,smoothstep(0.,1.,w)));
  cv=normalize(vec3(0.,-.15,-1.)-sv*dot(sv,vec3(0.,-.15,-1.)));
  nv=cross(sv,cv)*sd; L=mix(.3,1.42,w);
}
// 手（翼尖）目标：上身坐标。sd=+1 左 / -1 右
vec3 pelHandTarget(PelPose ps,float sd){
  vec3 H=vec3(sd*.215,.5,.06);
  H.z+=-sd*sin(ps.walkPh)*.09*ps.walk; H.y+=abs(sin(ps.walkPh))*.02*ps.walk;
  H=mix(H,pelToUpper(vec3(sd*.19,.745,.46),ps),ps.ride);                       // 握把
  if(ps.wing>.01){ vec3 R0,sv,cv,nv; float L; pelWingFrame(ps,sd,R0,sv,cv,nv,L); H=mix(H,R0+sv*min(.5,L*.45)+cv*.02,smoothstep(.35,.9,ps.wing)); }
  H=mix(H,vec3(sd*.2,.47,.2),ps.sit);                                         // 坐：翼尖搭在膝上
  H=mix(H,vec3(sd*.2,.3,.25),ps.crouch*(1.-ps.ride)*.8);                      // 伏低：翼尖撑地方向
  if(sd<0.){
    float cw=smoothstep(1.6,2.1,ps.gun)*(1.-smoothstep(2.55,3.,ps.gun));     // 接枪：右翼尖伸到喙尖下方
    H=mix(H,pelHeadToUpper(vec3(-.02,-.17,.4),ps),cw);
    H=mix(H,vec3(-.07,1.17,.62),ps.aim);
    H=mix(H,pelToUpper(ps.handR.xyz,ps),ps.handR.w);
  } else H=mix(H,pelToUpper(ps.handL.xyz,ps),ps.handL.w);
  return H;
}
void pelArm(PelPose ps,float sd,out vec3 S,out vec3 E,out vec3 Hc){
  S=vec3(sd*.215,.915,-.02);
  pelIK(S,pelHandTarget(ps,sd),.26,.28,normalize(vec3(sd*.5,-.3,-1.)),E,Hc);
}
// 翼尖（手）坐标系：局部坐标。B 列 = (x, y=手背上方, z=前臂方向)
void pelHandFrame(PelPose ps,float side,out vec3 pos,out mat3 B){
  vec3 S,E,H; pelArm(ps,side,S,E,H);
  vec3 z=normalize(H-E); vec3 y=normalize(vec3(0.,.3,1.)-z*dot(z,vec3(0.,.3,1.))+vec3(0.,1e-3,0.));
  pos=pelFromUpper(H+z*.04,ps);
  float la=pelLeanA(ps); z.yz*=rot(-la); y.yz*=rot(-la);
  B=mat3(cross(y,z),y,z);
}
// 脚踝目标：局部坐标（未前倾）
vec3 pelFootTarget(PelPose ps,float sd,vec3 root){
  vec3 A=vec3(sd*.1,.075,.02);
  float c=fract((ps.walkPh+(sd>0.?0.:PI))/TAU), st=.2*ps.walk, lift=0., fz;
  if(c<.55) fz=mix(st,-st,c/.55); else { float u=(c-.55)/.45; fz=mix(-st,st,smoothstep(0.,1.,u)); lift=sin(u*PI)*.07*ps.walk; }
  A.z+=fz; A.y+=lift;
  A=mix(A,vec3(sd*.12,.075,.12),ps.crouch*(1.-ps.ride));
  float ph=ps.pedal+(sd>0.?0.:PI);
  A=mix(A,vec3(sd*.115,.37+.115*sin(ph)+.045,.0+.115*cos(ph)-.02),ps.ride);  // 踏板
  A=mix(A,root+vec3(sd*.105,.1+.02*sin(ps.time*1.3+sd),.25),ps.sit);
  return A;
}
// ---------------------------------------------------------------- 预计算（每像素一次）
PelPose PG;
vec3 PG_ROOT; mat2 PG_LM; float PG_OK;
vec3 PG_HO; mat3 PG_HB; vec3 PG_HAO; mat3 PG_HAB;
vec3 PG_N0,PG_N1,PG_N2,PG_N3,PG_N4;
vec3 PG_S[2],PG_E[2],PG_H[2],PG_FD[2],PG_UP[2]; float PG_GRIP[2];
vec3 PG_WR[2],PG_WS[2],PG_WC[2],PG_WN[2]; float PG_WL;
vec3 PG_HIP[2],PG_K[2],PG_A[2]; vec3 PG_FF,PG_FU;
vec3 PG_SAX,PG_SFW; float PG_SL;
vec3 PG_GO; mat3 PG_GB;
vec3 PG_B0,PG_B1,PG_WB; float PG_BR;
void pelPrepSide(PelPose ps,float sd,out vec3 S,out vec3 E,out vec3 H,out vec3 fd,out vec3 up,out float grip,
                 out vec3 R0,out vec3 sv,out vec3 cv,out vec3 nv,out vec3 hip,out vec3 K,out vec3 A){
  pelArm(ps,sd,S,E,H);
  fd=normalize(H-E);
  up=normalize(vec3(0.,.3,1.)-fd*dot(fd,vec3(0.,.3,1.))+vec3(0.,1e-3,0.));
  grip=max(ps.ride,sd<0.?max(step(1.7,ps.gun),ps.handR.w):ps.handL.w);
  float L; pelWingFrame(ps,sd,R0,sv,cv,nv,L);
  hip=PG_ROOT+vec3(sd*.09,.42,0.);
  pelIK(hip,pelFootTarget(ps,sd,PG_ROOT),.21,.25,normalize(vec3(sd*.15,.1,1.)),K,A);
}
void pelPrep(PelPose ps){
  PG=ps; PG_OK=1.; PG_ROOT=pelRoot(ps); float la=pelLeanA(ps); PG_LM=rot(la);
  PG_HO=pelHeadToUpper(vec3(0),ps);
  PG_HB=mat3(pelHeadDirU(vec3(1.,0.,0.),ps),pelHeadDirU(vec3(0.,1.,0.),ps),pelHeadDirU(vec3(0.,0.,1.),ps));
  PelPose hp=pelHatPose(ps);
  PG_HAO=pelHeadToUpper(PEL_HAT_O,hp);
  PG_HAB=mat3(pelHeadDirU(vec3(1.,0.,0.),hp),pelHeadDirU(vec3(0.,1.,0.),hp),pelHeadDirU(vec3(0.,0.,1.),hp));
  // 颈：两段二次贝塞尔（S 形）采样成 4 段圆锥
  vec3 nb=vec3(0.,.99,0.), nT=pelNeckTop(ps);
  vec3 P0=nb+vec3(0.,-.06,-.01), P2=nb+nT;
  vec3 M=(P0+P2)*.5+vec3(0.,.01,-.085*(1.-.5*ps.ride)-.03*max(ps.nod,0.)), C1=(P0+M)*.5+vec3(0.,0.,.035), C2=2.*M-C1;
  PG_N0=P0; PG_N1=.25*P0+.5*C1+.25*M; PG_N2=M; PG_N3=.25*M+.5*C2+.25*P2; PG_N4=P2;
  PG_WL=mix(.3,1.42,ps.wing);
  pelPrepSide(ps, 1.,PG_S[0],PG_E[0],PG_H[0],PG_FD[0],PG_UP[0],PG_GRIP[0],PG_WR[0],PG_WS[0],PG_WC[0],PG_WN[0],PG_HIP[0],PG_K[0],PG_A[0]);
  pelPrepSide(ps,-1.,PG_S[1],PG_E[1],PG_H[1],PG_FD[1],PG_UP[1],PG_GRIP[1],PG_WR[1],PG_WS[1],PG_WC[1],PG_WN[1],PG_HIP[1],PG_K[1],PG_A[1]);
  PG_FF=normalize(vec3(0.,-.85*ps.sit-.15*ps.ride,1.)); PG_FU=normalize(cross(PG_FF,vec3(1.,0.,0.)));
  PG_SAX=normalize(vec3(0.,-1.,0.)+vec3(0.,.2,-1.)*(ps.coat*.45+ps.wind*.55)+vec3(0.,.25,1.1)*max(ps.sit,ps.ride*.9)+vec3(0.,0.,.25)*la*(1.-ps.ride));
  PG_SFW=normalize(cross(PG_SAX,vec3(1.,0.,0.)));
  PG_SL=.36-.06*max(ps.sit,ps.ride);
  // 左轮（上身坐标）
  vec3 bz=PG_HB*normalize(vec3(0.,-.16,1.)), by=PG_HB*normalize(vec3(0.,1.,.16));
  vec3 o1=PG_HO+PG_HB*vec3(0.,-.115,.2), o2=PG_HO+PG_HB*vec3(0.,-.115,.42);
  vec3 o3=PG_H[1]+PG_FD[1]*.04+PG_UP[1]*.006;
  float g=ps.gun, u=smoothstep(2.,3.,g);
  vec3 o=mix(mix(o1,o2,smoothstep(1.,2.,g)),o3,u)+vec3(0.,-.06,0.)*sin(u*PI);
  vec3 z=normalize(mix(bz,PG_FD[1],u)+vec3(0.,-.3,0.)*sin(u*PI)), y=normalize(mix(by,PG_UP[1],u)); y=normalize(y-z*dot(y,z));
  PG_GO=o; PG_GB=mat3(cross(y,z),y,z);
  // 全身包围体
  PG_B0=PG_ROOT+vec3(0.,.28,-.05); PG_B1=pelFromUpper(PG_HO+PG_HB*vec3(0.,0.,.12),ps);
  PG_BR=.42+ps.coat*.12+ps.wind*.12+ps.aim*.3+ps.ride*.15+ps.sit*.12+ps.walk*.08;
  PG_WB=pelFromUpper(vec3(0.,.85,-.25),ps);
}
vec3 pgUpper(vec3 p){ vec3 q=p-PG_ROOT-PEL_HIP; q.yz*=PG_LM; return q+PEL_HIP; }
vec3 pgHead(vec3 q){ return (q-PG_HO)*PG_HB; }
vec3 pgEye(vec3 p){ return (pgHead(pgUpper(p))-PEL_EYE_C)*pelEyeBasisH(); }   // 局部坐标 → 义眼局部
// ---------------------------------------------------------------- 义眼光圈（2D 解析，眼局部 xy，单位米）
float pelIrisR(PelPose ps){ return mix(.0021,.0078,sat(ps.iris)); }
// 返回 vec3(叶片坐标 u∈[0,1)（叶缝处跳变）, 是否被叶片覆盖(0 孔/1 叶), 到孔边距离)
vec3 pelIris(vec2 uv,PelPose ps){
  float r=length(uv), a=atan(uv.y,uv.x+1e-10)-ps.irisRot, rA=pelIrisR(ps), sw=TAU/9.;
  float k=floor(a/sw+.5), al=a-k*sw; float xp=r*cos(al);
  float corner=rA/cos(.5*sw);
  float phi=a-.5*sw+.95*sat((r-corner)/(.0108-corner));
  return vec3(fract(phi/sw),step(rA,xp),xp-rA);
}
// ---------------------------------------------------------------- 礼帽（原点=帽檐平面中心，+y 上，+z 前）
float sdFedora(vec3 p,out float mat){
  float d=1e9; mat=5.;
  float bb=length(p-vec3(0.,.04,0.))-.2; if(bb>.05){ return bb; }
  vec2 e=vec2(p.x/.158,p.z/.172); float rr=length(e);
  float cy=.026*e.y*e.y*(e.y>0.?.6:1.1)+.012*e.x*e.x-.006;                 // 前压后翘、两侧微卷
  vec2 bq=vec2((rr-1.)*.155,abs(p.y-cy)-.0025);
  float brim=(min(max(bq.x,bq.y),0.)+length(max(bq,0.)))*.9-.0008;
  PEL_U(brim,5.)
  vec3 c=p; c.x*=1.1;
  float crown=sdTaper(c,vec3(0.,0.,-.004),vec3(0.,.1,-.006),.088,.074)/1.1;
  crown=smax(crown,p.y-.112,.02);
  crown=smax(crown,-sdEllipsoid(p-vec3(0.,.126,-.008),vec3(.02,.03,.072)),.016);      // 顶部中线内凹
  vec3 pq=vec3(abs(p.x),p.yz);
  crown=smax(crown,-sdEllipsoid(pq-vec3(.066,.098,.062),vec3(.022,.034,.026)),.012);   // 前部捏痕
  crown=smax(crown,-(sdTaper(c,vec3(0.,-.03,-.004),vec3(0.,.085,-.006),.08,.066)/1.1),.004); // 内腔（摘帽时可见）
  crown=max(crown,-p.y-.003);
  PEL_U(crown,5.)
  float band=max(crown-.0017,abs(p.y-.0205)-.0115);
  float bow=sdRoundBox(p-vec3(.084,.021,-.03),vec3(.004,.011,.012),.003);
  band=min(band,bow);
  PEL_U(band,6.)
  return d;
}
// ---------------------------------------------------------------- 左轮（原点=握把顶，+z 枪管，+y 枪背）
float sdRevolver(vec3 p,out float mat){
  float d=1e9; mat=16.;
  float bb=length(p-vec3(0.,0.,.07))-.16; if(bb>.04) return bb;
  vec3 b=p-vec3(0.,.018,0.);
  float barrel=sdCylY(b.xzy-vec3(0.,.12,0.),.085,.0085);                              // 枪管 z∈[.035,.205]
  barrel=min(barrel,sdBox(b-vec3(0.,.009,.12),vec3(.0035,.004,.085)));                 // 顶部肋条
  barrel=min(barrel,sdBox(b-vec3(0.,.016,.198),vec3(.0015,.005,.004)));                // 准星
  barrel=min(barrel,sdBox(b-vec3(0.,-.009,.08),vec3(.004,.006,.05)));                  // 退壳杆护套
  barrel=max(barrel,-sdCylY(b.xzy-vec3(0.,.21,0.),.012,.0045));                       // 枪口
  PEL_U(barrel,16.)
  vec3 cq=b-vec3(0.,-.004,.012);
  float a=atan(cq.y,cq.x), sw=TAU/6.; float k=floor(a/sw+.5); float aa=a-k*sw;
  vec2 cr=length(cq.xy)*vec2(cos(aa),sin(aa));
  float cyl=sdCylY(cq.xzy,.021,.0195);
  float a2=a-(floor(a/sw)+.5)*sw; vec2 cr2=length(cq.xy)*vec2(cos(a2),sin(a2));
  cyl=smax(cyl,-(length(cr2-vec2(.0215,0.))-.0048),.002);                             // 六道凹槽
  cyl=max(cyl,-max(length(cr-vec2(.0112,0.))-.0041,-(cq.z-.017)));                    // 弹巢（前端）
  PEL_U(cyl,16.)
  float frame=sdRoundBox(b-vec3(0.,-.008,.0),vec3(.0075,.017,.035),.004);
  frame=smax(frame,-sdCylY(cq.xzy,.023,.0205),.002);
  frame=min(frame,sdRoundBox(b-vec3(0.,.016,.012),vec3(.006,.003,.024),.002));          // 顶带
  vec3 hq=b-vec3(0.,.012,-.034); hq.yz*=rot(-.5);
  frame=min(frame,sdRoundBox(hq,vec3(.003,.011,.004),.002));                           // 击锤
  vec3 tg=b-vec3(0.,-.03,.004);
  float guard=max(abs(length(tg.yz)-.016)-.0022,abs(tg.x)-.003); guard=max(guard,tg.y-.004);
  frame=min(frame,guard);
  frame=min(frame,sdCapsule(b,vec3(0.,-.022,.002),vec3(0.,-.036,-.004),.0022));          // 扳机
  PEL_U(frame,16.)
  vec3 g=b-vec3(0.,-.05,-.035); g.yz*=rot(-.35);
  float grip=sdRoundBox(g,vec3(.0085,.04,.0125),.006);
  float cap=sdRoundBox(g-vec3(0.,-.042,-.002),vec3(.009,.004,.013),.003);
  PEL_U(grip,17.)
  PEL_U(cap,16.)
  return d;
}
// 左轮当前位置/朝向（局部坐标）：o=原点，B 列=(x,y,z)
void pelGunFrame(PelPose ps,out vec3 o,out mat3 B){
  vec3 bz=pelHeadDir(ps,normalize(vec3(0.,-.16,1.))), by=pelHeadDir(ps,normalize(vec3(0.,1.,.16)));
  vec3 o1=pelHeadToBody(ps,vec3(0.,-.115,.2)), o2=pelHeadToBody(ps,vec3(0.,-.115,.42));
  vec3 hp; mat3 HB; pelHandFrame(ps,-1.,hp,HB);
  float g=ps.gun;
  vec3 o3=hp+HB[1]*.006, z3=HB[2], y3=HB[1];
  vec3 z=bz, y=by; o=mix(o1,o2,smoothstep(1.,2.,g));
  float u=smoothstep(2.,3.,g);
  o=mix(o,o3,u)+vec3(0.,-.06,0.)*sin(u*PI);
  z=normalize(mix(z,z3,u)+vec3(0.,-.3,0.)*sin(u*PI)); y=normalize(mix(y,y3,u)); y=normalize(y-z*dot(y,z));
  B=mat3(cross(y,z),y,z);
}
// ---------------------------------------------------------------- 赛博自行车（与 sdPel 同一局部坐标：地面 y=0，车头 +z）
float sdCyberBike(vec3 p,PelPose ps,out float mat){
  float d=1e9; mat=18.;
  vec3 bc=p-vec3(0.,.55,0.); float bb=sdBox(bc,vec3(.12,.58,.95));
  if(bb>.2) return bb;
  // 两个无轴车轮：轮胎 + 青色发光轮圈 + C 形内抱环
  for(int i=ZERO;i<2;i++){
    vec3 w=p-vec3(0.,.305,i==0?-.5:.52);
    float rw=length(w.yz);
    float tire=length(vec2(rw-.28,w.x*1.1))-.022;
    PEL_U(tire,18.)
    float rim=length(vec2(rw-.253,w.x))-.0075;
    PEL_U(rim,19.)
    float arc=max(length(vec2(rw-.232,w.x))-.011,-w.y+.04);
    PEL_U(arc,18.)
  }
  // 车架细管
  vec3 Bb=vec3(0.,.37,-.02), St=vec3(0.,.66,-.2), Ht=vec3(0.,.66,.33), Hb=vec3(0.,.54,.37);
  float fr=sdCapsule(p,St,Ht,.014);
  fr=min(fr,sdCapsule(p,Hb,Bb,.019));
  fr=min(fr,sdCapsule(p,Bb,St+vec3(0.,.04,-.02),.016));
  vec3 ax=vec3(abs(p.x),p.yz);
  fr=min(fr,sdCapsule(ax,vec3(.035,.37,-.04),vec3(.03,.42,-.32),.009));               // 后下叉 → 后轮内抱环
  fr=min(fr,sdCapsule(ax,vec3(.03,.64,-.22),vec3(.03,.52,-.35),.008));                // 后上叉
  fr=min(fr,sdCapsule(p,Ht,Hb,.02));                                                  // 车头管
  fr=min(fr,sdCapsule(ax,vec3(.03,.55,.38),vec3(.03,.52,.43),.011));                  // 前叉 → 前轮内抱环
  PEL_U(fr,18.)
  // 车座、车把（低把）
  float seat=sdEllipsoid(p-vec3(0.,.705,-.24),vec3(.045,.018,.12));
  seat=min(seat,sdCapsule(p,St,vec3(0.,.7,-.23),.01));
  float bar=sdCapsule(p,Ht,vec3(0.,.69,.44),.011);
  bar=min(bar,sdCapsule(ax,vec3(0.,.69,.44),vec3(.19,.7,.45),.01));
  bar=min(bar,sdCapsule(ax,vec3(.19,.7,.45),vec3(.2,.64,.52),.011));
  PEL_U(min(seat,bar),18.)
  // 曲柄 + 踏板 + 牙盘
  vec3 cq=p-Bb;
  float ring=max(length(cq.yz)-.075,abs(cq.x-.045)-.003);
  PEL_U(ring,18.)
  for(int i=ZERO;i<2;i++){
    float sd=i==0?1.:-1.; float ph=ps.pedal+(sd>0.?0.:PI);
    vec3 pe=vec3(sd*.115,.115*sin(ph),.115*cos(ph));
    float crank=sdCapsule(cq,vec3(sd*.055,0.,0.),vec3(sd*.06,pe.yz),.008);
    float ped=sdRoundBox(cq-pe-vec3(sd*.02,0.,0.),vec3(.03,.006,.02),.003);
    PEL_U(min(crank,ped),18.)
  }
  return d;
}
// ---------------------------------------------------------------- 义眼微距子 SDF（眼局部 e：原点眼心，+z 朝外，单位米）
// 半径：眼球 .0135；黄铜刻度环 r∈[.0108,.015]；9 叶片 z≈.006；投影屏 z≈.0024；角膜壳 r<.0109。
// 最后一字中心在 .72 rad，角膜水珠遮住编号的末位。
const float PEL_DROP_A=.72;
vec2 pelDropXY(){ return vec2(cos(PEL_DROP_A),sin(PEL_DROP_A))*.0127; }
vec2 pelEngraving(vec2 uv){
  float ca=.17, a=atan(uv.y,uv.x+1e-10);
  return vec2(mod(PEL_DROP_A+ca*10.5-a,TAU)/ca,(length(uv)-.01146)/.00224);
}
float sdPelEyeMacro(vec3 e,PelPose ps,out float mat){
  float d=1e9; mat=8.;
  float r=length(e.xy);
  float shell=length(e)-.0135;
  shell=smax(shell,-(r-.0108),.0004);
  PEL_U(shell,8.1)
  vec2 rq=vec2(r-.0129,e.z-.0089); float ring=sdBox2(rq,vec2(.0021,.0013))-.0002;
  float a=atan(e.y,e.x+1e-10); float sw=TAU/60.; float ta=(a-floor(a/sw+.5)*sw)*r;
  float tick=max(max(abs(ta)-.00005,abs(r-.01425)-.0004),-(e.z-.0099));
  ring=smax(ring,-tick,.00003);
  PEL_U(ring,8.1)
  vec3 ir=pelIris(e.xy,ps);
  float zc=.0061+.0005*ir.x;
  float bl=(abs(e.z-zc)-.0001)*.5;
  bl=max(bl,-ir.z*.7); bl=max(bl,r-.0116);
  PEL_U(bl,8.2)
  float core=max(abs(e.z-.0024)-.0003,r-.0112);
  PEL_U(core,8.)
  if(ps.macro<1.5){
    float cor=max(abs(length(e-vec3(0.,0.,-.004))-.0152)-.00012,r-.0109);
    PEL_U(cor,8.3)
    vec2 dp=pelDropXY();
    float drop=sdEllipsoid(e-vec3(dp,.0104),vec3(.00172,.00172,.00145));
    PEL_U(drop,8.4)
  }
  return d;
}
float sdPelEyeMacroL(vec3 p,out float mat){ return sdPelEyeMacro(pgEye(p),PG,mat); }
// ---------------------------------------------------------------- 剪影 LOD
float sdPelLo(vec3 p,out float mat){
  float d=1e9; mat=1.;
  vec3 q=pgUpper(p);
  float c=sdRoundCone(q,vec3(0.,.3,0.),vec3(0.,.86,0.),.25,.19);
  c=min(c,sdEllipsoid(q-vec3(0.,.92,-.02),vec3(.25,.09,.15)));
  PEL_U(c,1.)
  PEL_U(sdCapsule(q,PG_N0,PG_HO,.05),2.)
  vec3 h=pgHead(q);
  PEL_U(sdEllipsoid(h,vec3(.066,.074,.1)),2.)
  PEL_U(sdCapsule(h,vec3(0.,-.03,.08),vec3(0.,-.085,.48),.026),3.)
  if(PG.hat>.5){ vec3 hh=(q-PG_HAO)*PG_HAB; hh.yz*=rot(.2); PEL_U(min(sdCylY(hh,.003,.158),sdCylY(hh-vec3(0.,.05,0.),.05,.082)),5.) }
  vec3 lq=vec3(abs(p.x),p.yz);
  PEL_U(sdCapsule(lq,vec3(.09,.35,0.),vec3(.1,.03,.05),.035),15.)
  return d;
}
// ---------------------------------------------------------------- 头部（头部坐标 h：头心原点，+z 喙向）
float pgHeadSDF(vec3 h,inout float mat){
  float d=sdEllipsoid(h-vec3(0.,0.,-.01),vec3(.066,.074,.1)); mat=2.;
  float brow=sdEllipsoid(h-vec3(0.,.008,.05),vec3(.05,.052,.07));
  d=smin(d,brow,.03);
  float crest=sdEllipsoid(h-vec3(0.,.045,-.085),vec3(.022,.03,.055));
  PEL_U(crest,14.)
  // ---- 上喙：长而扁，中脊 + 尖端下钩
  vec3 a0=vec3(0.,-.008,.075), a1=vec3(0.,-.083,.5);
  vec3 bp=h; bp.x*=.78; bp.y=bp.y*1.5-(-.008)*.5;
  float upper=sdRoundCone(bp,vec3(0.,a0.y,a0.z),vec3(0.,a1.y*1.5+.004,a1.z),.04,.014)*.6;
  float ridge=sdCapsule(h,a0+vec3(0.,.02,.0),a1+vec3(0.,.006,-.02),.0055);
  upper=smin(upper,ridge,.012);
  float hook=sdEllipsoid(h-(a1+vec3(0.,-.011,.002)),vec3(.009,.016,.013));
  upper=smin(upper,hook,.008);
  // ---- 下喙 + 喉囊（可张嘴、可鼓胀）
  float open=PG.beakOpen*.28;
  vec3 lp=h; lp.yz=rot(-open)*(lp.yz-vec2(-.03,.07))+vec2(-.03,.07);
  float zz=sat((lp.z-.08)/.42); float lineY=mix(-.032,-.096,zz);
  vec3 lx=vec3(abs(lp.x),lp.yz);
  float rami=sdCapsule(lx,vec3(.021,-.034,.085),vec3(.005,-.093,.485),.0055);
  float pf=PG.pouch+(PG.gun>.5&&PG.gun<1.6?.25:0.);
  float pouch=sdEllipsoid(lp-vec3(0.,lineY-.026-.035*pf,.255),vec3(.026+.014*pf,.04+.05*pf,.2));
  pouch=smax(pouch,lp.y-lineY-.004,.01);
  pouch=smin(pouch,rami,.008);
  float bk=min(upper,pouch);
  if(bk<d){ mat=upper<pouch?3.:4.; }
  d=smin(d,bk,.018);
  // ---- 眼：+x 义眼（黄铜表圈 + 红核），-x 生物眼（琥珀色，可睁闭）
  vec3 ec=PEL_EYE_C;
  vec3 e=(h-ec)*pelEyeBasisH();
  if(PG.macro>.5){
    d=smax(d,-(length(e)-.0136),.002);              // 挖空：镜头自己并入 sdPelEyeMacroL
  } else {
    PEL_U(length(e)-.0128,8.)
    PEL_U(length(vec2(length(e.xy)-.0129,e.z-.0084))-.0019,8.1)
  }
  vec3 be=h-vec3(-ec.x,ec.y,ec.z);
  float skin=sdEllipsoid(be-vec3(-.003,0.,.003),vec3(.007,.016,.022));
  if(skin<d+.003){ d=smin(d,skin,.005); mat=13.; }
  PEL_U(length(be)-.0102,7.)
  float lidD=max(length(be)-.0113,-(be.y-mix(-.004,.011,sat(PG.bioEye))));    // 眼睑：bioEye=0 时半闭
  PEL_U(lidD,13.)
  return d;
}
// ================================================================ 主体
void pgLimbs(vec3 p,vec3 q,int i,float lod0,inout float d,inout float mat){
  // ================= 双臂（袖子）+ 翼尖
  vec3 S=(i==0?PG_S[0]:PG_S[1]),E=(i==0?PG_E[0]:PG_E[1]),H=(i==0?PG_H[0]:PG_H[1]),fd=(i==0?PG_FD[0]:PG_FD[1]);
  float ab=sdCapsule(q,S,H+fd*.1,.09);
  if(ab<d+.04){
    float sl=sdTaper(q,S,E,.07,.058);
    sl=smin(sl,sdTaper(q,E,H,.058,.05),.03);
    PEL_U(sl,1.)
    float grip=(i==0?PG_GRIP[0]:PG_GRIP[1]); vec3 up=(i==0?PG_UP[0]:PG_UP[1]);
    vec3 sx=cross(up,fd);
    vec3 hl=q-H; hl=vec3(dot(hl,sx),dot(hl,up),dot(hl,fd));
    float hand=sdEllipsoid(hl-vec3(0.,0.,.03),vec3(.03,.022,.05));
    if(lod0>.5){
      for(int k=ZERO;k<3;k++){
        float fk=float(k)-1.;
        vec3 o=vec3(fk*.016,.0,.06);
        vec3 dir=normalize(vec3(fk*.25*(1.-grip),-.9*grip,1.));
        hand=smin(hand,sdCapsule(hl,o,o+dir*(.085-.012*abs(fk)),.009-.002*abs(fk)),.012);
      }
    }
    PEL_U(hand,10.)
  }
  // ================= 腿：机械护甲 + 橙色蹼足
  vec3 hip=(i==0?PG_HIP[0]:PG_HIP[1]),K=(i==0?PG_K[0]:PG_K[1]),A=(i==0?PG_A[0]:PG_A[1]);
  float lb=min(sdCapsule(p,hip,K,.07),sdCapsule(p,K,A+PG_FF*.07,.1));
  if(lb<d+.02){
    float sd=i==0?1.:-1.;
    float leg=sdTaper(p,hip,K,.05,.04);
    leg=smin(leg,sdTaper(p,K,A,.036,.026),.015);
    PEL_U(leg,15.)
    vec3 fl=p-A; fl=vec3(fl.x*sd,dot(fl,PG_FU),dot(fl,PG_FF));
    PEL_U(sdRoundBox(fl-vec3(0.,-.018,-.005),vec3(.017,.02,.022),.01),15.)
    if(lod0>.5){
      vec3 fa=vec3(abs(fl.x),fl.yz);
      float ft=min(sdTaper(fl,vec3(0.,-.05,.01),vec3(0.,-.057,.095),.0085,.007),sdTaper(fa,vec3(0.,-.05,.01),vec3(.034,-.056,.088),.0085,.007));
      float web=max(max(abs(fl.x)-max(fl.z,0.)*.46,fl.z-.075-.012*cos(fl.x*60.)),abs(fl.y+.054)-.0025);
      web=max(web,-fl.z+.005);
      ft=smin(ft,web,.006);
      PEL_U(ft,9.)
    } else { PEL_U(sdEllipsoid(fl-vec3(0.,-.05,.05),vec3(.05,.012,.065)),9.) }
  }
}
// 先 pelPrep(ps)，map() 里调 sdPel(局部p, m)
float pgBody(vec3 p,bool standing,out float mat){
  mat=0.;
  vec3 root=PG_ROOT;
  float bnd=sdCapsule(p,PG_B0,PG_B1,PG_BR);
  if(PG.wing>.01) bnd=min(bnd,length(p-PG_WB)-.25-PG.wing*1.5);
  bnd=min(bnd,sdCapsule(p,root+vec3(0.,.3,0.),vec3(root.x,.05,root.z+.1),.25+.1*PG.sit));
  if(bnd>.3) return bnd;
  if(PG.lod>1.5) return sdPelLo(p,mat);
  float lod0=step(PG.lod,.5);
  vec3 q=pgUpper(p);
  float d=1e9; mat=1.;
  // ================= 风衣：上身（随前倾）
  vec3 tq=q; tq.x*=.84;
  float tor=sdTaper(tq,vec3(0.,.52,-.005),vec3(0.,.86,0.),.188,.172);
  float sho=sdEllipsoid(q-vec3(0.,.915,-.022),vec3(.248,.08,.145));
  float coat=smin(tor,sho,.07);
  vec3 lq=vec3(abs(q.x),q.yz);
  if(tor<.25){
    // 驳头 + 立领
    vec3 lpp=lq-vec3(.07,.83,.158); lpp.xy*=rot(.4); lpp.yz*=rot(-.12);
    coat=smin(coat,sdRoundBox(lpp,vec3(.048,.13,.01),.008),.012);
    float collar=sdTaper(q,vec3(0.,.92,-.03),vec3(0.,1.15,-.06),.15,.115);
    collar=abs(collar)-.01;
    collar=smax(collar,-(q.y-.93),.01); collar=smax(collar,q.y-1.15+q.z*.3-abs(q.x)*.15,.008);
    collar=smax(collar,-sdBox(q-vec3(0.,1.06,.15),vec3(.05,.16,.1)),.015);
    coat=smin(coat,collar,.02);
    // 背缝（翅膀从这里伸出）
    coat=smax(coat,-sdBox(vec3(lq.x-.09,q.y-.8,q.z+.17),vec3(.004+.02*PG.wing,.12,.06)),.004);
  }
  // ================= 风衣：下摆（悬垂，不随前倾；风吹向后，坐/骑行时搭在大腿上）
  {
    vec3 s=p-root-vec3(0.,.58,0.);
    float hs=dot(s,PG_SAX); float rx=s.x, rz=dot(s,PG_SFW);
    float ang=atan(rx,rz);
    float tt=PG.time, L=PG_SL;
    float hemw=(.012+.035*PG.coat)*sin(ang*4.+tt*2.1)+PG.wind*(.05*sin(ang*5.-tt*19.)+.022*sin(ang*11.-tt*31.));
    float u=sat(hs/L);
    float rad=length(vec2(rx*.9,rz));
    float rprof=mix(.19,.25+.03*PG.coat+.04*PG.walk,u)+u*u*(.012*sin(ang*7.+1.3)+(.01+.03*PG.wind)*sin(ang*6.-tt*(3.+20.*PG.wind)));
    float skirt=max(rad-rprof,hs-L-hemw*u);
    skirt=max(skirt,-hs-.12);
    if(lod0>.5){ float vent=(abs(abs(ang)-PI)*rad-.004-.03*u*u*(.3+PG.walk+PG.wind))*.8; skirt=smax(skirt,-max(vent,(.6*L-hs)),.003); }
    coat=smin(coat,skirt*.8,.05);
  }
  PEL_U(coat,1.)
  if(tor<.08){
    vec3 bq=q-vec3(0.,.62,-.005); bq.x*=.84;
    PEL_U(length(vec2(length(bq.xz)-.192,bq.y))-.013,1.)            // 腰带
    if(lod0>.5){
      PEL_U(sdRoundBox(q-vec3(0.,.62,.205),vec3(.028,.02,.006),.004),11.)
      float btn=length(vec3(lq.x-.062,mod(q.y-.68,.075)-.0375,q.z-.178))-.0095; btn=max(btn,abs(q.y-.755)-.07);
      PEL_U(btn,11.)
    }
  }
  // 领口暗红内衬
  float scarf=sdEllipsoid(q-vec3(0.,1.,.09),vec3(.07,.06,.06));
  if(scarf<d){ d=smin(d,scarf,.01); mat=12.; }
  // 静立时对四肢取最近一侧。保留衣摆的独立风动和义眼左右差异。
  if(standing) pgLimbs(vec3(abs(p.x),p.yz),lq,0,lod0,d,mat);
  else for(int i=ZERO;i<2;i++) pgLimbs(p,q,i,lod0,d,mat);
  // ================= 颈（S 形，4 段渐细圆锥，下半段藏进立领）+ 头
  float nb=sdCapsule(q,PG_N0,PG_N4,.16);
  if(nb<d+.05){
    float nk=min(min(sdTaper(q,PG_N0,PG_N1,.064,.058),sdTaper(q,PG_N1,PG_N2,.058,.053)),min(sdTaper(q,PG_N2,PG_N3,.053,.049),sdTaper(q,PG_N3,PG_N4,.049,.045)));
    if(nk<d) mat=2.;
    d=smin(d,nk,.035);
  }
  vec3 h=pgHead(q);
  float hb=sdCapsule(h,vec3(0.,.0,-.1),vec3(0.,-.085,.5),.14);
  if(hb<d+.04){
    float hm=2.; float hd=pgHeadSDF(h,hm);
    float d0=d;
    if(hm<2.5) d=smin(d,hd,.03); else d=min(d,hd);
    if(hd<d0) mat=hm;
  }
  // ================= 礼帽（跟随 45% 低头 → 帽檐压住眼睛）
  if(PG.hat>.5){
    vec3 hh=(q-PG_HAO)*PG_HAB; hh.yz*=rot(.2);
    float hm; float hd=sdFedora(hh,hm);
    PEL_U(hd,hm)
  }
  return d;
}
float sdPel(vec3 p,out float mat){ return pgBody(p,false,mat); }
float sdPelStanding(vec3 p,out float mat){ return pgBody(p,true,mat); }
// ---------------------------------------------------------------- 双翼（单独函数：只有展翼镜头才调用，省编译）
// 需 pelPrep；ps.wing>0 时在 map() 里：if(PG.wing>.01){ float wm; float wd=sdPelWings(局部p,wm); if(wd<d){ d=wd; m=wm; } }
float sdPelWings(vec3 p,out float mat){
  float d=1e9; mat=10.;
  if(PG.wing<.01) return d;
  float bw=length(p-PG_WB)-.25-PG.wing*1.5; if(bw>.3) return bw;
  float lod0=step(PG.lod,.5);
  vec3 q=pgUpper(p);
  for(int i=ZERO;i<2;i++){
    {
      vec3 R0=(i==0?PG_WR[0]:PG_WR[1]),sv=(i==0?PG_WS[0]:PG_WS[1]),cv=(i==0?PG_WC[0]:PG_WC[1]),nv=(i==0?PG_WN[0]:PG_WN[1]); float WL=PG_WL;
      vec3 wq=q-R0; float x=dot(wq,sv), y=dot(wq,nv), z=dot(wq,cv);
      float wb=length(vec3(max(abs(x-WL*.5)-WL*.5,0.),y,max(abs(z-.2)-.2,0.)))-.32;
      if(wb<d+.02){
        float xn=sat(x/WL);
        float zle=-.02+.05*xn*xn, ch=mix(.36,.17,xn);
        float sc=fract(x/.065)-.5; float zte=zle+ch+(lod0>.5?.028*(1.-4.*sc*sc):.014);
        float yc=.025*sin(PI*sat((z-zle)/ch))*(1.-xn);
        float w2=max(max(-x,x-WL*.8),max(zle-z,z-zte));
        float wingD=max(w2,abs(y-yc)-(.022*(1.-.6*xn)+.004));
        for(int k=ZERO;k<5;k++){                     // 5 根指羽像手指张开
          float fk=float(k)/4.;
          float fa=mix(-.25,.65,fk)*PG.wing;
          vec2 o=vec2(WL*.76,zle+.03+fk*.1*ch/.25);
          vec2 dd=vec2(cos(fa),sin(fa));
          float FL=WL*mix(.34,.2,fk);
          vec2 rp=vec2(x,z)-o; float hh=sat(dot(rp,dd)/FL); vec2 cl=rp-dd*hh*FL;
          wingD=min(wingD,max(length(cl)-mix(.028,.011,hh),abs(y-yc*.5)-.006));
        }
        PEL_U(wingD*.85,10.)
      }
    }
  }
  return d;
}
// 左轮（单独函数：需 pelPrep；ps.gun>1.2 时在 map() 里并入）
float sdPelGun(vec3 p,out float mat){
  mat=16.; if(PG.gun<1.2) return 1e9;
  return sdRevolver((pgUpper(p)-PG_GO)*PG_GB,mat);
}

// ================================================================ 材质
struct PelMat { vec3 alb; float rough; float metal; vec3 emi; vec3 n; float sss; float aniso; float spec; vec3 tng; };
// 义眼正面发光图案：uv 眼局部 xy
vec3 pelEyeFaceEmi(vec2 uv,PelPose ps){
  float r=length(uv); vec3 ir=pelIris(uv,ps);
  vec3 red=vec3(1.,.09,.04);
  float core=(1.-ir.y)*(1.-smoothstep(0.,.0118,r));
  float edge=ir.y*exp(-max(ir.z,0.)/.0009)*step(r,.0112);
  return red*ps.eyeGlow*(core*(9.-4.*smoothstep(0.,.004,r))+edge*1.6);
}
// 材质表（索引 = 材质 ID 整数部分）：反照率 / (粗糙度, 高光, 透光sss, 各向异性) / 噪声频率1 / (频率2 缩放, 法线扰动, 反照率起伏, 湿润影响)
const vec3 PM_ALB[20]=vec3[20](vec3(.5),vec3(.0085,.0095,.013),vec3(.42,.45,.48),vec3(.807,.716,.578),vec3(.815,.352,.195),vec3(.028,.027,.03),
  vec3(.008,.008,.009),vec3(.6),vec3(.03),vec3(.75,.3,.08),vec3(.38,.4,.43),vec3(.72,.52,.26),vec3(.16,.012,.02),vec3(.55,.3,.26),
  vec3(.5,.46,.38),vec3(.03,.032,.036),vec3(.1,.105,.12),vec3(.16,.06,.025),vec3(.02,.022,.025),vec3(.05));
const vec4 PM_RS[20]=vec4[20](vec4(.6,.5,0,0),vec4(.4,.75,0,0),vec4(.45,.45,.12,.8),vec4(.3,.55,.08,0),vec4(.3,.6,.8,0),vec4(.65,.35,0,0),
  vec4(.28,.8,0,1.),vec4(.05,1.,0,0),vec4(.15,1.,0,0),vec4(.35,.6,.3,0),vec4(.4,.45,0,.7),vec4(.25,1.,0,0),vec4(.55,.3,0,0),vec4(.4,.4,.4,0),
  vec4(.6,.3,0,.6),vec4(.28,1.,0,0),vec4(.2,1.,0,0),vec4(.35,.6,0,0),vec4(.25,.9,0,0),vec4(.1,1.,0,0));
const vec3 PM_F[20]=vec3[20](vec3(10),vec3(9.,2.2,9.),vec3(170.,32.,170.),vec3(420.,420.,9.),vec3(90.,30.,25.),vec3(220.),
  vec3(10),vec3(10),vec3(10),vec3(120.),vec3(90.,90.,20.),vec3(10),vec3(30),vec3(60),vec3(80),vec3(80.),vec3(400.),vec3(30.,400.,30.),vec3(180.),vec3(10));
const vec4 PM_K[20]=vec4[20](vec4(.25,0,0,0),vec4(4.,.35,.4,1.),vec4(.35,.3,.22,1.),vec4(.14,.22,.15,.3),vec4(.33,.05,.25,.2),vec4(.18,.1,.4,1.),
  vec4(1,0,0,0),vec4(1,0,0,0),vec4(1,0,0,0),vec4(1.,0,.3,.3),vec4(1.,.05,.25,0),vec4(1,0,0,0),vec4(1,0,.2,0),vec4(1,0,.2,0),
  vec4(1,0,.2,0),vec4(1.,0,.4,.3),vec4(1.,0,.4,0),vec4(1.,0,.6,0),vec4(1,0,0,0),vec4(1,0,0,0));
PelMat pelMat(float m,vec3 p,vec3 n){
  PelMat r; int id=int(clamp(floor(m+.001),0.,19.));
  vec4 rs=PM_RS[id], k=PM_K[id];
  r.alb=PM_ALB[id]; r.rough=rs.x; r.spec=rs.y; r.sss=rs.z; r.aniso=rs.w; r.metal=0.; r.emi=vec3(0); r.n=n;
  r.tng=normalize(vec3(0.,-1.,0.)+n*n.y+vec3(1e-4,0.,0.));             // 纤维方向：沿表面向下
  vec3 bt=cross(n,r.tng);
  bool hd=(m>2.5&&m<4.5)||(m>6.5&&m<8.5);                               // 喙/喉囊/眼：用头部坐标
  vec3 hp=pgHead(pgUpper(p)), pp=hd?hp:p;
  vec3 fq=PM_F[id];
  float g1=noise3(pp*fq), g2=noise3(pp*fq*k.x+3.), wet=noise3(p*3.1);
  r.alb*=1.-k.z+2.*k.z*g2;
  r.n=normalize(n+(bt*(g1-.5)+r.tng*(g2-.5)*.4)*k.y);
  r.rough*=mix(1.,1.3-.6*wet,k.w);
  r.alb*=mix(1.,1.15-.35*wet,k.w*step(1.5,m)*step(m,2.5));             // 羽毛湿了偏暗
  r.metal=(id==11||id==16)?1.:(id==15?.75:(id==18?.3:0.));
  if(id==1){
    float st=smoothstep(.5,.82,noise3(p*vec3(70.,5.,70.)+vec3(0.,PG.time*.6,0.)));
    r.rough=clamp(r.rough-.14*st,.19,.53); r.spec=.44+.26*st;
    r.alb*=.86+.32*st;
  }
  else if(id==3){
    // 沿喙脊走向刻槽。用头部坐标消除抬头时沟纹在表面滑动的问题。
    float ridge=hp.y+.1765*(hp.z-.075);
    float groove=sin(1500.*(ridge+.38*abs(hp.x))+2.4*g2);
    r.alb*=.98+.065*groove;
    r.alb=mix(r.alb,vec3(.44,.26,.125),smoothstep(.466,.505,hp.z)*.65);
    r.n=normalize(n+bt*(.085*groove+.15*(g1-.5)));
    r.rough=.19+.105*g2; r.sss=0.; r.spec=.52;
  }
  else if(id==4){ if(PG.gun>.5&&PG.gun<1.6){ float gs=length((hp-vec3(0.,-.13,.25)).yz*vec2(1.,.45))-.045; r.alb*=mix(.3,1.,smoothstep(-.01,.02,gs)); } }
  else if(id==5){ r.rough-=.3*sat(n.y)*wet; }
  else if(id==6){ r.tng=normalize(cross(n,vec3(0.,1.,0.))+vec3(0.,1e-4,0.)); }
  else if(id==7){                                                       // 生物眼：琥珀虹膜 #FF9A3C + 黑瞳
    vec3 h=hp-vec3(-PEL_EYE_C.x,PEL_EYE_C.yz); float rr=length(h.yz-vec2(0.,.004));
    r.alb=mix(vec3(.005),vec3(1.,.33,.045)*.75,smoothstep(.0036,.0042,rr)); r.alb=mix(r.alb,vec3(.02,.01,.005),smoothstep(.007,.009,rr));
    r.emi=vec3(1.,.36,.05)*.25*PG.bioEye*(1.-smoothstep(.0045,.0075,rr))*smoothstep(.0036,.0042,rr);
  }
  else if(id==8){                                                       // 义眼：红核 + 9 叶光圈（中景）；8.1+ 表圈
    vec3 e=(hp-PEL_EYE_C)*pelEyeBasisH(); vec3 ir=pelIris(e.xy,PG);
    float bl=ir.y*step(length(e.xy),.0112)*step(m,8.05);
    float br=step(8.05,m);
    r.alb=mix(mix(vec3(.03),vec3(.5,.52,.55),bl),vec3(.78,.55,.26),br); r.metal=max(bl,br); r.rough=mix(.15,.3,max(bl,br));
    r.emi=pelEyeFaceEmi(e.xy,PG)*(1.-br);
  }
  else if(id==10){ r.alb*=mix(1.,.05,smoothstep(.45,.95,abs(p.x)/(1.+PG.wing*.4)+(1.-PG.wing))); r.tng=normalize(vec3(sign(p.x),0.,0.)-n*n.x+vec3(0.,1e-4,0.)); }
  else if(id==18){ float w=step(.5,fract((p.x+p.y+p.z)*180.)); r.alb*=.8+.3*w; r.rough+=.1*w; }
  else if(id==19){ float a1=atan(p.y-.305,p.z-(p.z<0.?-.5:.52))+PG.pedal*2.6; r.emi=vec3(.18,.89,.9)*5.*(.45+.55*smoothstep(.2,.8,sin(a1*12.)*.5+.5)); }
  r.rough=clamp(r.rough,.03,1.);
  return r;
}
// 义眼微距材质（S03 等微距镜头用：m∈[8,8.45] 时调用它代替 pelMat）
PelMat pelMatEye(float m,vec3 p,vec3 n){
  PelMat r; r.alb=vec3(.03); r.rough=.15; r.metal=.5; r.emi=vec3(0); r.n=n; r.sss=0.; r.aniso=0.; r.spec=1.;
  r.tng=normalize(vec3(0.,-1.,0.)+n*n.y+vec3(1e-4,0.,0.)); vec3 bt=cross(n,r.tng);
  vec3 e=pgEye(p);
  if(m<8.05){
    r.alb=vec3(.03); r.rough=.15; r.metal=.5; r.spec=1.;
    r.emi=pelEyeFaceEmi(e.xy,PG);
    vec3 ir=pelIris(e.xy,PG);
    if(PG.macro<.5){ float bl=ir.y*step(length(e.xy),.0112); r.alb=mix(r.alb,vec3(.5,.52,.55),bl); r.metal=bl; r.rough=mix(.15,.32,bl); }
    else r.emi*=.26*step(e.z,.004);
  }else if(m<8.15){     // 黄铜刻度环 + 外壳：刻字「司辰 · 回收单元 P-07」
    float rr=length(e.xy), a=atan(e.y,e.x+1e-10);
    r.alb=vec3(.78,.55,.26)*(.8+.2*noise3(e*3000.)); r.metal=1.; r.rough=.26; r.spec=1.;
    float eng=0.;
#ifdef T_PEL_TAG
    vec2 tq=pelEngraving(e.xy);
    eng=txt(tq,T_PEL_TAG).x;
#endif
    float tk=(1.-smoothstep(.00002,.00007,abs(fract(a/(TAU/60.)+.5)-.5)*TAU/60.*rr))*step(.0139,rr);
    eng=max(eng,tk);
    r.alb*=1.-.75*eng; r.rough+=eng*.4;
    r.emi=vec3(1.,.09,.04)*PG.eyeGlow*.06*(1.-smoothstep(.0108,.0118,rr));
  }else if(m<8.25){     // 钛叶片：机加工纹 + 细划痕；内侧被红光照亮
    vec3 ir=pelIris(e.xy,PG);
    float mach=sin(ir.x*18.+length(e.xy)*1.7e4)*.5+.5;
    float scr=smoothstep(.985,1.,noise3(vec3(e.xy*vec2(4000.,300.),ir.x*7.)));
    r.alb=vec3(.46,.47,.5)*(.82+.12*mach+.2*scr)*(.8+.2*ir.x); r.metal=1.; r.rough=.24+.1*mach; r.spec=1.;
    r.n=normalize(n+bt*(mach-.5)*.08);
    r.emi=pelEyeFaceEmi(e.xy,PG)*.31+vec3(1.,.06,.02)*PG.eyeGlow*(.04+.4*smoothstep(.9,1.,ir.x));
  }else if(m<8.35){     // 角膜（玻璃）
    r.alb=vec3(0.); r.rough=.02; r.spec=1.;
  }else if(m<8.45){     // 雨珠（水）
    r.alb=vec3(0.); r.rough=.01; r.spec=1.;
  }
  return r;
}
// ---------------------------------------------------------------- 光照（rd 视线，l 指向灯的单位向量，lc 已衰减的入射光）
vec3 pelLight(PelMat m,vec3 rd,vec3 l,vec3 lc){
  vec3 n=m.n; float ndl=dot(n,l), ndv=sat(-dot(n,rd));
  float w=m.sss;
  float dif=sat((ndl+w)/(1.+w));
  vec3 sssc=mix(vec3(1.),vec3(1.,.55,.4),w);
  vec3 hv=l-rd; vec3 h=hv*inversesqrt(max(dot(hv,hv),1e-8)); float sh=exp2(8.5*(1.-m.rough)+1.);
  float iso=pow(max(dot(n,h),1e-6),sh)*(sh+8.)/25.;
  float th=dot(m.tng,h); float ani=pow(max(sqrt(max(1.-th*th,0.)),1e-6),sh*.6)*(sh+8.)/40.;
  float spe=mix(iso,ani,m.aniso)*sat(ndl*4.);
  float fr=fresnel(h,rd,0.)*.5+.5;
  vec3 sc=mix(vec3(1.),m.alb*1.5,m.metal);
  float back=sat(dot(rd,l));
  float b2=back*back; vec3 tr=m.alb*w*b2*b2*(.25+.75*(1.-ndv)*(1.-ndv))*1.4;     // 薄处透光（喉囊）
  float rim=pow(max(1.-ndv,1e-4),4.)*back*back*sat(ndl+.6)*(.3+.7*m.spec);      // 逆光轮廓（湿表面的亮边）
  // 骨质上喙接收周围的漫反射补光，镜面高光仍保留灯色。橙粉喉囊保留透射。
  float bone=smoothstep(.24,.46,min(m.alb.b,m.alb.g))*(1.-sat(8.*w))*(1.-m.metal);
  vec3 diffuse=mix(lc,vec3(dot(lc,vec3(.3,.55,.15))),bone*.74);
  return diffuse*m.alb*(1.-m.metal)*dif*sssc+lc*(tr+sc*(spe*m.spec*(1.-m.rough*.7)*fr+rim*.5));
}
vec3 pelPointLight(PelMat m,vec3 p,vec3 rd,vec3 lp,vec3 col){
  vec3 l=lp-p; float d2=dot(l,l); l*=inversesqrt(max(d2,1e-10)); return pelLight(m,rd,l,col/(1.+d2));
}
vec3 pelAmbient(PelMat m,vec3 rd,vec3 sky,vec3 gnd){
  vec3 amb=mix(gnd,sky,m.n.y*.5+.5);
  vec3 r=reflect(rd,m.n); vec3 env=mix(gnd,sky,sat(r.y*.5+.5));
  return m.alb*(1.-m.metal)*amb+mix(vec3(.04),m.alb,m.metal)*env*m.spec*(1.-m.rough)*(fresnel(m.n,rd,.04)*.8+.2*m.metal);
}
// 帽檐解析阴影：lp 局部坐标的表面点，l 指向灯的方向（局部）。1=亮 0=全阴影（需 pelPrep）
float pelHatShadow(vec3 lp,vec3 l){
  if(PG.hat<.5) return 1.;
  vec3 o=pelFromUpper(PG_HAO,PG), ny=PG_HAB*vec3(0.,cos(.2),sin(.2)); ny.yz*=rot(-pelLeanA(PG));
  float dn=dot(l,ny); if(abs(dn)<1e-3) return 1.;
  float t=dot(o-lp,ny)/dn; if(t<.004) return 1.;
  vec3 x=lp+l*t-o; float rr=length(x-ny*dot(x,ny));
  return smoothstep(.13,.17,rr);
}
// 帽檐滴水：局部坐标射线，返回亮度（乘逆光颜色）（需 pelPrep）
float pelDrips(vec3 ro,vec3 rd,float depth){
  if(PG.hat<.5) return 0.;
  float acc=0.;
  for(int i=ZERO;i<9;i++){
    float fi=float(i); float a=fi*2.31+.6;
    vec3 eh=vec3(cos(a)*.155,.026*sin(a)*sin(a)*.8,sin(a)*.172); eh.yz*=rot(-.2);
    vec3 e=pelFromUpper(PG_HAO+PG_HAB*eh,PG);
    float ph=fract(PG.time*(1.1+.3*hash11(fi))+hash11(fi*7.1));
    float fall=.5*9.8*ph*ph*.36;
    vec3 c=e-vec3(0.,fall,0.);
    float s,tr; float dd=raySeg(ro,rd,c,c+vec3(0.,.03+fall*.15,0.),s,tr);
    float rr=max(.0012,tr*.0007); float k=.0012/rr; k*=k;
    if(tr<depth) acc+=k*rr*rr/(dd*dd+rr*rr)*(1.-ph*.5);
    float s2,t2; float d2=raySeg(ro,rd,e,e-vec3(0.,.004,0.),s2,t2);
    if(t2<depth) acc+=k*(1.-ph)*.6*rr*rr/(d2*d2+rr*rr);
  }
  return acc;
}
// 远景 LOD：只有一个红点
vec3 pelEyeDot(vec3 ro,vec3 rd,float depth,vec3 c,float glow){ return vec3(1.,.09,.04)*glow*pointGlow(ro,rd,depth,c,.004)*3.; }

// =====================================================================
// 【旧版 v1 接口（保留给已在用的镜头，几何与 v1 完全相同，编译便宜）】
//   float sdPelican(p, ps, out mat) / PelMat pelMaterial(m, p, n, ps) / pelHead(p, ps, mat)
//   v1 外观：身高 1.78m、帽带霓虹、翅膀从袖口展开。新镜头请改用 pelPrep + sdPel + pelMat（v3 新设定）。
// =====================================================================
// 头部（含喙、喉囊、眼、帽）。p 以头中心为原点，面朝 +z
float pelHead(vec3 p,PelPose ps,inout float mat){
  float head=sdEllipsoid(p,vec3(.078,.086,.112));
  float d=head; mat=2.;
  // 冠羽（脑后几簇淡黄羽毛）
  float crest=sdEllipsoid(p-vec3(0,.055,-.075),vec3(.03,.035,.06));
  crest=smin(crest,sdEllipsoid(p-vec3(0,.03,-.11),vec3(.022,.03,.05)),.02);
  if(crest<d){ mat=14.; } d=smin(d,crest,.025);
  // ---- 喙：上喙宽而扁，带中脊和末端钩；下喙细；喉囊在下喙下方松弛下垂
  float open=ps.beakOpen*.25;
  vec3 a0=vec3(0,-.012,.07), a1=vec3(0,-.085,.5);
  vec3 bp=p; bp.x*=.72;                                       // 横向加宽
  float upper=sdRoundCone(bp,a0,a1,.04,.016)*.72;
  float zt=sat((p.z-a0.z)/(a1.z-a0.z)); float lineY=mix(a0.y,a1.y,zt);
  upper=smax(upper,-(p.y-lineY+.006),.008);                    // 只保留上半部 → 扁平
  float ridge=sdCapsule(p,a0+vec3(0,.032,0),a1+vec3(0,.012,0),.007);
  upper=smin(upper,ridge,.015);
  float hook=sdEllipsoid(p-(a1+vec3(0,-.014,.006)),vec3(.014,.02,.016));
  upper=smin(upper,hook,.012);
  // 下喙（可张开）
  vec3 lp=p; lp.yz=rot(-open)*(lp.yz-a0.yz)+a0.yz;
  float lower=sdCapsule(lp,a0+vec3(0,-.03,0),a1+vec3(0,-.012,-.02),.011);
  // 喉囊：挂在下喙下方的松弛皮膜，中后部最深
  float zz=sat((lp.z-a0.z)/(a1.z-a0.z));
  float pouch=sdEllipsoid(lp-vec3(0,mix(a0.y,a1.y,.45)-.06,.25),vec3(.03,.05,.2));
  pouch=smax(pouch,lp.y-(mix(a0.y,a1.y,zz)-.014),.012);
  pouch=smin(pouch,lower,.012);
  float beak=min(upper,pouch);
  if(beak<d){ mat=upper<pouch?3.:4.; }
  d=smin(d,beak,.02);
  // ---- 眼：+x 侧义眼（红色光环），-x 侧普通眼；眼周一圈裸皮
  vec3 e=p-vec3(0,.025,.045); float sx=sign(e.x); e.x=abs(e.x)-.066;
  float skin=sdEllipsoid(e+vec3(.004,0,0),vec3(.008,.019,.026));
  if(skin<d+.003){ mat=13.; d=smin(d,skin,.006); }
  float eye=sdSphere(e-vec3(.002,0,0),.0115);
  if(eye<d){ d=eye; mat=sx>0.?8.:7.; }
  // ---- 礼帽（fedora）：前倾，帽檐两侧上翘、前沿下压，帽顶有压痕
  if(ps.hat>.5){
    vec3 hp=p-vec3(0,.072,-.012); hp.yz*=rot(-.16);
    float r2=length(hp.xz);
    float curl=hp.x*hp.x*1.3-max(hp.z,0.)*hp.z*.7;
    float brim=sdCylY(vec3(hp.x,hp.y-curl,hp.z),.005,.205)-.003;
    vec3 cp=hp; cp.x*=1.12;
    float crown=sdRoundCone(cp,vec3(0,.01,0),vec3(0,.09,0),.098,.084)/1.12;
    crown=smax(crown,hp.y-.128,.022);                                                         // 平顶
    crown=smax(crown,-sdEllipsoid(hp-vec3(0,.142,-.005),vec3(.022,.03,.075)),.02);           // 顶部长压痕
    vec3 pq=vec3(abs(hp.x),hp.y,hp.z);
    crown=smax(crown,-sdEllipsoid(pq-vec3(.072,.12,.065),vec3(.025,.03,.025)),.015);              // 前部捏痕
    float hat=min(brim,crown);
    float band=max(abs(hp.y-.026)-.0065,r2*1.06-.1);
    band=max(band,-(r2*1.06-.093));
    if(hat<d){ d=hat; mat=5.; }
    if(band<d){ d=band; mat=6.; }
  }
  return d;
}

float sdPelican(vec3 p,PelPose ps,out float mat){
  mat=0.;
  float bound=sdCapsule(p,vec3(0,.35,0),vec3(0,1.45,.15),.62+ps.wing*1.45+ps.coat*.3);
  if(bound>.35) return bound;
  vec3 q=p; q.y+=ps.crouch*.18;
  float flare=ps.coat;
  float ang=atan(q.x,q.z);
  // ================= 风衣
  float wave=sin(ang*5.+ps.flap*1.7)*flare*.045*sat((.85-q.y)*1.6);
  float torso=sdRoundCone(q,vec3(0,.34,-.01),vec3(0,.95,0),.255+flare*.13+wave,.19);
  float shoulder=sdEllipsoid(q-vec3(0,.97,-.01),vec3(.255,.095,.155));
  float coat=smin(torso,shoulder,.09);
  coat=smax(coat,-(q.y-.27+flare*.1*sin(ang*3.+ps.flap)),.025);            // 下摆
  // 后背开衩
  coat=smax(coat,-sdBox(q-vec3(0,.3,-.3),vec3(.012,.2,.1)),.01);
  // 驳头（翻领）
  vec3 lq=vec3(abs(q.x),q.yz);
  vec3 lpp=lq-vec3(.075,.88,.165); lpp.xy*=rot(.42);
  float lapel=sdRoundBox(lpp,vec3(.05,.14,.012),.01);
  coat=smin(coat,lapel,.015);
  // 立起的大领子（围在脖子根部，前面敞开）
  float collar=sdRoundCone(q,vec3(0,.98,-.03),vec3(0,1.17,-.05),.16,.125);
  collar=abs(collar)-.011;
  collar=smax(collar,-(q.y-.98),.01); collar=smax(collar,q.y-1.17+q.z*.25,.01);
  collar=smax(collar,-sdBox(q-vec3(0,1.08,.16),vec3(.07,.14,.1)),.02);
  coat=smin(coat,collar,.02);
  float d=coat; mat=1.;
  // 腰带 + 扣
  float belt=sdTorus(q-vec3(0,.7,-.005),vec2(.238+flare*.02,.016));
  if(belt<d){ d=belt; mat=1.; }
  float buckle=sdRoundBox(q-vec3(0,.7,.248),vec3(.032,.024,.008),.005);
  if(buckle<d){ d=buckle; mat=11.; }
  // 两排纽扣
  float btn=sdSphere(vec3(lq.x-.07,mod(q.y-.79,.085)-.042,q.z-.2),.011); btn=max(btn,abs(q.y-.86)-.08);
  if(btn<d){ d=btn; mat=11.; }
  // 红色围巾内衬（领口）
  float scarf=sdEllipsoid(q-vec3(0,1.03,.1),vec3(.085,.06,.07));
  if(scarf<d){ d=smin(d,scarf,.01); mat=12.; }
  // ================= 手臂 = 翅膀（收拢时是袖子，展开时袖口张开成翼）
  {
    vec3 ap=q; float sd=sign(ap.x); ap.x=abs(ap.x);
    vec3 sh0=vec3(.24,.97,-.02);
    float w=ps.wing, fl=sin(ps.flap)*.4*w;
    vec3 dirFold=normalize(vec3(.06,-1.,.12)), dirOpen=normalize(vec3(1.,.08+fl,-.12));
    vec3 ad=normalize(mix(dirFold,dirOpen,smoothstep(0.,1.,w)));
    float armL=mix(.4,.42,w);
    vec3 el=sh0+ad*armL;
    float sleeve=sdRoundCone(ap,sh0,el,.078,.064);
    if(sleeve<d) mat=1.;
    d=smin(d,sleeve,.04);
    // 袖口：收拢时伸出几根黑色飞羽（像手指）；展开时袖口外接完整翼面
    vec3 side=normalize(cross(ad,vec3(0,0,1)));
    vec3 bz=normalize(cross(side,ad));             // 翼面后缘方向（大致朝后）
    if(dot(bz,vec3(0,0,-1))<0.) bz=-bz;
    vec3 by=normalize(cross(bz,ad));
    vec3 lw=ap-el; lw=vec3(dot(lw,ad),dot(lw,by),dot(lw,bz));  // x 沿翼展，y 翼面法线，z 朝后缘
    float wingD=1e9;
    float span=mix(.14,1.2,w), chord=mix(.05,.4,w);
    // 主翼面：前缘略后掠，弦长向翼尖收窄，后缘有羽毛锯齿
    float xx=lw.x;
    float c=chord*mix(1.,.55,sat(xx/span))*(1.+.06*sin(xx*55.)*w);
    float zc=lw.z+.035*xx*w-.02;
    float pl=max(abs(xx-span*.36)-span*.36,abs(zc-c*.5)-c*.5);
    float thk=mix(.03,.012,sat(xx/span));
    vec2 wq=vec2(pl,abs(lw.y)-thk);
    float main_=min(max(wq.x,wq.y),0.)+length(max(wq,0.));
    // 初级飞羽：从翼展 70% 处扇形张开的 5 根“手指”
    float fing=1e9;
    for(int i=ZERO;i<5;i++){
      float fi=float(i);
      float a=mix(.05,-.75,fi/4.)*w;
      vec2 o=vec2(span*.66,.02+fi*chord*.12);
      vec2 dd=vec2(cos(a),-sin(a));
      float L=span*mix(.36,.22,fi/4.);
      vec2 rp=vec2(xx,lw.z)-o; float hh=sat(dot(rp,dd)/L); vec2 cl=rp-dd*hh*L;
      float wdt=mix(.03,.016,hh)*mix(.6,1.,w);
      vec2 fq=vec2(length(cl)-wdt,abs(lw.y)-.008);
      fing=min(fing,min(max(fq.x,fq.y),0.)+length(max(fq,0.)));
    }
    wingD=min(main_,fing);
    wingD=max(wingD,-lw.x-.02);
    if(wingD<d){ d=wingD; mat=10.; }
  }
  // ================= 腿和脚
  float legs=sdCapsule(lq,vec3(.085,.3,-.01),vec3(.095,.045,.01),.03);
  float foot=sdEllipsoid(lq-vec3(.1,.02,.07),vec3(.065,.018,.1));
  float toe=sdEllipsoid(lq-vec3(.13,.015,.14),vec3(.04,.012,.05));
  legs=smin(smin(legs,foot,.03),toe,.02);
  if(legs<d){ d=legs; mat=9.; }
  // ================= 脖子（S 形）+ 头
  vec3 nb=vec3(0,.99,.0);
  vec3 np=q-nb;
  float pitch=ps.headPitch;
  vec3 nTop=vec3(0,.38-max(pitch,0.)*.06,.07+pitch*.07);
  vec2 nk=sdBezier(np,vec3(0,0,-.01),vec3(0,.24,-.1-pitch*.02),nTop);
  float neck=nk.x-mix(.068,.05,nk.y);
  if(neck<d) mat=2.;
  d=smin(d,neck,.05);
  vec3 hp=np-nTop-vec3(0,.05,.02);
  hp.xz*=rot(ps.headYaw);
  hp.yz*=rot(-pitch*.9);
  float hm; float head=pelHead(hp,ps,hm);
  if(head<d) mat=hm;
  d=smin(d,head,.03);
  return d;
}

// m：材质ID；p：局部坐标；n：法线；ps：姿态
PelMat pelMaterial(float m,vec3 p,vec3 n,PelPose ps){
  PelMat r; r.alb=vec3(.5); r.rough=.6; r.metal=0.; r.emi=vec3(0); r.n=n; r.sss=0.; r.aniso=0.; r.spec=.5; r.tng=vec3(0.,1.,0.);
  if(m<1.5){            // 风衣：深炭灰皮革感，湿润光泽 + 细纹理
    float g=noise3(p*55.)*.5+noise3(p*7.)*.5;
    r.alb=vec3(.032,.032,.04)*(.75+.5*g); r.rough=.22+.25*g;
  }else if(m<2.5){      // 白羽：颈部有纵向羽毛纹
    float g=noise3(p*vec3(110.,30.,110.))*.6+noise3(p*25.)*.4;
    r.alb=vec3(.86,.84,.8)*(.82+.18*g); r.rough=.8;
  }else if(m<3.5){      // 喙：淡黄 → 橙粉 → 末端深红钩
    float z=sat((p.z-1.5)*0.+0.);
    r.alb=vec3(.95,.72,.38); r.rough=.35;
    r.alb=mix(r.alb,vec3(.92,.45,.3),sat(noise3(p*18.)*.6));
  }else if(m<4.5){      // 喉囊：半透明橙粉皮膜，带细血管纹
    float g=noise3(p*vec3(30.,80.,30.));
    r.alb=vec3(.92,.55,.35)*(.75+.25*g); r.rough=.38; r.emi=vec3(.05,.014,.006);
  }else if(m<5.5){      // 礼帽：深色毡呢
    r.alb=vec3(.028,.026,.03)*(.8+.4*noise3(p*140.)); r.rough=.6;
  }else if(m<6.5){      // 帽带：霓虹细光带（现代感）
    r.alb=vec3(.02); r.rough=.3; r.emi=vec3(1.,.12,.45)*1.4;
  }else if(m<7.5){      // 普通眼：深色湿润
    r.alb=vec3(.015); r.rough=.05;
  }else if(m<8.5){      // 义眼：红色核心 + 光环
    r.alb=vec3(.05); r.rough=.1; r.emi=vec3(1.,.07,.03)*(7.*ps.eyeGlow);
  }else if(m<9.5){      // 腿脚：橙灰
    r.alb=vec3(.6,.38,.22)*.55; r.rough=.5;
  }else if(m<10.5){     // 飞羽：黑色带光泽（展开后内侧偏白）
    r.alb=vec3(.03,.03,.035); r.rough=.45;
    r.alb=mix(r.alb,vec3(.75,.73,.7),ps.wing*.5*smoothstep(.5,1.1,p.y));
  }else if(m<11.5){     // 金属扣件
    r.alb=vec3(.8,.72,.55); r.rough=.18; r.metal=1.;
  }else if(m<12.5){     // 围巾：暗红
    r.alb=vec3(.38,.025,.05); r.rough=.65;
  }else if(m<13.5){     // 眼周裸皮：粉
    r.alb=vec3(.85,.5,.5); r.rough=.4;
  }else{                // 冠羽：淡黄
    r.alb=vec3(.95,.86,.55); r.rough=.85;
  }
  return r;
}
