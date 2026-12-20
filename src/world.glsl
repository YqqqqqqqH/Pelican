// =====================================================================
// world.glsl — 澜港共享世界 v4（近景 / 航拍两套着色，共用几何与时刻表）
// 龙脊立交 / 楼群峡谷(解析 DDA) / 窗光 / 霓虹招牌 / 桥面车流 / 钠灯 / 银河线列车 / 司辰之眼 / 鹈鹕快递全息
// / 探照灯 / 天空云底闪电 / 大气雾 / 低空雾片 / 3D 雨丝 / 2D 天际线环境
// =====================================================================
// 【坐标与单位】米；y 向上；地面 y=0；龙脊立交圆心在原点。方位角 a=ljAz(p)=atan(p.z,p.x)，a=0 指向 +x，a=π/2 指向 +z。
//   俯视且画面上方为 -z 时，a 增大 = 顺时针。列车沿 a 增大方向行驶；S02 相机也顺时针螺旋。
//   ljPolar(a,r,y)=vec3(r*cos a, y, r*sin a)。JS 侧同名常量/函数在 world.js 的 LJ 对象里，数值完全一致。
// 【龙脊常量】第 k 层(k=1..9) ↔ 环序号 i=k-1(0..8)。外圈高、内圈低（碗形），第 9 层最外最高、载银河线。
//   环中心线半径 ljRingR(i)=LJ_R0+LJ_DR*i = 34,53.5,…,190；桥面顶高 ljRingH(i)=LJ_H0+LJ_DH*i = 8,12.6,…,44.8
//   环桥面半宽 LJ_HW=6.5（4 车道，车道中心 u=r-R=±1.6、±4.7；u<0 两道白前灯流、u>0 两道红尾灯流）
//   第 9 层(i=8)更宽：四车道中心改为 .55*u-2，中隔墙 u=2.5，外侧为银河线道床。轨道中心 LJ_TRACK_R=200.5，轨面 LJ_TRACK_Y=44.8
//   带顶廊道角度 [LJ_GAL_A0,LJ_GAL_A1]=[1.25,2.67]。环面在匝道交汇处随坡起伏（JS 用 LJ.deckH(i,a,u)）。
//   匝道 j(0..8)：中心线方位角 ljRampA(j,r)=LJ_RAMP_A0 + j*2π/9 + LJ_RAMP_K*(r-LJ_R0)（从第1层到第9层共扭转 LJ_RAMP_TW=0.95 弧度）
//     LJ_RAMP_A0=-π/2：匝道 0 在第 1 层中心线处的方位角（S03 末帧 9 叶片 ↔ S04 首帧 9 匝道对齐用）。
//     匝道桥面高 ljRampH(r)=LJ_H0+(r-LJ_R0)*LJ_SLOPE（穿过每层中心线时与该层等高），半宽 LJ_RAMP_HW=4.5（2 车道 u=±2.1）
//   钠灯：每层环每 LJ_LAMP_SP=32m 一盏（内外侧交替），灯头离桥面 8.8m、伸向路中。匝道为冷白水银灯。断桥无灯。
//   中心巨柱：半径 LJ_PILLAR_R=11（顶部外扩到 15.5），高 LJ_PILLAR_H=96；顶上司辰 9 叶徽标、航空红灯环、两盏探照灯
//   第十层断桥（1997 停建）：从第 9 层内侧分出，方位角 LJ_B10_A0=0.97 → LJ_B10_A1=LJ_B10_A0+LJ_B10_SPAN(0.7)，边爬升边向内弯；
//     中心线 ljB10C(f)=vec2(半径, 桥面顶高)，f∈[0,1]，方位角 LJ_B10_A0+f*LJ_B10_SPAN；断口 f=1：半径 LJ_B10_RE=161、桥面顶高 LJ_B10_Y=76
//     （断口下面是 7/8 层之间的缝，直落地面 76m，比第 9 层高 31m）。桥面半宽 5。断口外露两层钢筋；内侧护栏 f≈0.9 挂锈铁牌「第十层 · 1997年停建」；
//     f=0.4 一根完整桥墩，断口下一根停建的半截桥墩（到 22m，顶上竖向钢筋）。
//   楼群：规则街区格 WC_CELL=44（格中心 (id+.5)*44），街宽≈WC_ST=11（每栋楼退线随机）；每格 1~2 个盒子（裙楼+塔楼 或 双楼）
//     格中心距圆心 < WC_R0=262 不建楼（立交空地，地面环路 r≈228）；楼高 ≤ WC_HMAX=240；城市半径 WC_RMAX=1500（再远是 2D 天际线）
//   司辰之眼：竖直全息平面，中心 W_EYE_C=(135.1,139,210.4)（方位角 1.0、r=250，在断桥后方），法线 W_EYE_N（朝立交圆心），半径 W_EYE_RAD=52；标语「司辰 · 守护每一滴雨」在其下方
//   鹈鹕快递全息广告：中心 W_AD_C=(-36.9,62,-243.2) / 法线 W_AD_N / 半尺寸 W_AD_SZ=(38,20)
//   列车：8 节，车长 LJ_CAR_L=17.5，节距 LJ_CAR_P=18.6；W_TRAIN=车头方位角，车厢 k=0(车头)…7(车尾)排在车头后方（a 更小）
//     车厢局部坐标（wTrainLocal）：x 沿行驶方向(车厢中心为0) y 自轨面向上 z 径向向外；车顶 y≈4.0；
//     第 7 节 = k 6，车顶 AI 机柜中心局部 (LJ_CAB_X=-1.5, 4.62, 0)，检修舱盖局部 (3.6, 4.0, 0)；受电弓在第 2、6 节 (-1,4,0)
// 【全局状态】mainImage 开头调用 wSetup(时间, 闪电0..1.6, 断电半径(<0 不断电), 细节0..1)，之后可再改：
//   W_T 世界时间（招牌/全息/云/雨）  W_CART 车流时间（默认=W_T；S05 子弹时间传慢放时间；S11 冻结车流就把它停住）
//   W_FLASH 闪电（1=过曝级，冷白方向光 W_LDIR 照亮混凝土骨架）  W_OUTR 断电波半径 m（S11；<0 不断电）
//   W_DET 几何细节：>.3 护栏，>.4 详细车体及车顶设备，>.5 灯杆、断口钢筋和铁牌等。航拍用 .36，近景用 1。
//   W_STYLE 0 城市 / 1 芯片（wShade 换金属材质，wAerialShade 只切换桥面和车灯；wSky 和雾密度归零，纯芯片画面自行跳过 wMist、wGlows）
//   W_TRAIN 车头方位角（默认 ljTrainA(t)，30m/s；S02 通过 iP 传入 LJ.S02_TRAIN(t)，出廊时 56m/s）
//   W_EMERG 列车应急灯 0..1。S11 设 W_OUTR 后还需独立控制 W_EYE、W_EMERG；W_OUTR>=0 会关闭探照灯。
//   W_EYE vec4(开合0..1, 故障撕裂0..1, CRT关机0..1, 亮度)  W_PIX 每米距离对应的像素角（wSetup 按 iCamLens/分辨率自动算；足迹 fp=W_PIX*距离）
//   W_FOG 雾密度倍数（默认 1）
// 【求交（推荐）】WHit h = wTrace(ro, rd, tmax, steps)：一次调用 = 地面平面 + 楼群(解析 DDA，精确、便宜) + 立交/断桥/巨柱/列车(SDF，包围圆柱内步进)
//   h.t 距离（未命中 = tmax、h.m<0）  h.m 材质  h.n 法线。steps：立交步数上限（S02 用 80，命中后另取 4 次法线样本，合计最多 170）
//   自己的物体（角色、自行车）：自己步进后与 h.t 比较取近者。天空输出深度 1e3。
// 【几何 SDF】自己组合 map() 时用。ljMap、wTrainMap、wMap 返回 vec2(距离, 材质ID)。
//   ljMap(p)   立交+匝道+巨柱+断桥。材质 20 环桥面(含护栏/箱梁/桥墩/灯杆) 21 匝道 23 巨柱 24 断桥 25 钢筋 26 锈铁牌
//   wTrainMap(p) 列车。材质 40 车体 42 车顶设备/受电弓 43 AI 机柜          wMap(p) = ljMap ∪ wTrainMap（不含楼群）
//   float wCitySDF(p) 仅返回楼群距离（自组 map 时赋材质 31；一般用 wTrace 里的解析楼群）。地面 = 平面 y=0，材质 30
//   float ljBound(p) 立交包围体距离（早退用）  vec3 wNormal(p) = wMap 的法线
//   ljInfo(p) → vec4(层号 i 或匝道号 j, 弧长 s(米), 横向 u(米), 类型 0 环/1 匝道/2 断桥)：自定义材质用（S10 换皮可自己写材质）
//   wTrainLocal(p) → vec4(车厢局部 x,y,z, 车厢号 k)
// 【着色】两条路径均返回线性 HDR，另合成 wAtmos 和 wGlows。p=ro+rd*h.t，fp=W_PIX*h.t。
//   航拍：vec3 col = wAerialShade(p,n,rd,h.m,fp)，单次求交，内含湿桥面车灯拖影和列车倒影，见 S02.js。
//   近景：WSurf s = wShade(p,n,rd,h.m,fp)；s.col = 已含光照+自发光的颜色；
//   s.refl = 湿面镜面反射权重（已含菲涅尔）。>0.04 时做一次反射弹射：方向 reflect(rd, s.rn)，弹射结果乘 s.refl
//   wShade 内已含：最近一盏钠灯/路灯的漫反射 + 湿面高光拖影、桥面/街道车流车灯与溢光、窗光、招牌文字、司辰之眼红光、闪电。
// 【解析发光（零步数，按 depth 遮挡，直接加到颜色上）】
//   wGlows(ro,rd,depth) = 司辰之眼 + 鹈鹕快递广告 + 探照灯柱 + 列车前灯 + 钠灯灯头 —— 一次调用全包（编译最省）
//   单项：wEye wAd wBeams wTrainGlow wLampGlow (ro,rd,depth)；wEyeTex(uv∈[-1,1]², vec4 同 W_EYE, t) 9 叶光圈 2D 纹理本体
//   wLanes(lk, lI, p, fp, out spill)：lk 0 环/1 匝道用 lI=ljInfo(p)，2 街道/3 地面环路的 lI 见函数注释。spill 是 vec3。
//   wLane(s,du,C,dir,spd,seed,fp) → vec2(灯光,溢光)，单车道位置与 JS LJ.cars 同公式，s 沿车道、du 横向、C 周长（<=0 不循环）。
//   wTrafficDeck(ljInfo(p), p, fp, out spill) = 桥面车灯（S10 换色可用）；常量 W_HEADC / W_TAILC 车灯颜色强度
// 【大气/环境】
//   wAtmos(ro,rd,t) → vec4(雾内散射(已乘 1-透射), 透射率)：col = col*a.a + a.rgb（雨雾钢蓝打底、低处峡谷被街灯/霓虹染色、立交钠灯暖晕、司辰之眼泛红、闪电冷白）
//   wFogOD(ro,rd,t) 光学厚度；wFogT(ro,rd,t) 透射率 exp(-光学厚度)
//   wSky(ro,rd) 夜空 + 被城市光污染染成脏橙色的 fbm 云底(y=W_CLOUDY=720) + 闪电；wSkyGrad(rd) 无云便宜版；wSkyline(rd) 2D 远景天际线 vec4(颜色,覆盖)；
//   wEnv(ro,rd) = 天空+天际线（反射/折射兜底，便宜；S01 雨滴里的倒置城市、S03 积水、S12 对岸可用）
//   wMist(col,ro,rd,depth) 两层低空雾片（y=305/215，高空镜头穿云用）
//   wRain(ro,rd,depth) → float 3D 雨丝覆盖度（相机附近竖直雨丝，俯视时正确地汇聚向天底）；col += cov*(雨色)
//   wPower(r,id) 断电因子（1 有电 / 0 断电；r=到立交圆心水平距离，id∈[0,1) 元素随机数；与 JS LJ.power 同公式）
// 【编译/性能约定】含 map 的循环从 ZERO 开始。需要反射时，把主光线与反射放在同一弹射循环里（见 _example.js 的结构），
//   wTrace 和着色函数各保留一个调用点。楼群走解析 DDA，跳过立交净空区和 WC_HMAX 以上的空间。实测数据见 HANDOFF.md。
// =====================================================================

// ---------------------------------------------------------------- 常量
const float LJ_R0=34., LJ_DR=19.5, LJ_H0=8., LJ_DH=4.6, LJ_HW=6.5;
const float LJ_SLOPE=LJ_DH/LJ_DR;
const float LJ_R8=190., LJ_H8=44.8;
const float LJ_RAMP_HW=4.5, LJ_RAMP_A0=-1.5707963, LJ_RAMP_TW=.95;
const float LJ_RAMP_K=LJ_RAMP_TW/(LJ_R8-LJ_R0);
const float LJ_TRACK_R=200.5, LJ_TRACK_Y=44.8;
const float LJ_PILLAR_R=11., LJ_PILLAR_H=96.;
const float LJ_B10_A0=.97, LJ_B10_SPAN=.7, LJ_B10_A1=LJ_B10_A0+LJ_B10_SPAN, LJ_B10_RE=161., LJ_B10_Y=76.;
const float LJ_RMAX=207.;
const float LJ_GAL_A0=1.25, LJ_GAL_A1=2.67;          // 第 9 层外侧银河线廊道（带顶的混凝土箱廊，方位角范围）
const float LJ_CAR_L=17.5, LJ_CAR_P=18.6, LJ_CAB_X=-1.5;
const float LJ_LANE_SP=16., LJ_OCC=.36, LJ_LAMP_SP=32.;
const float WC_CELL=44., WC_ST=11., WC_R0=262., WC_RMAX=1500., WC_HMAX=240.;
const float W_CLOUDY=720.;
const vec3  W_EYE_C=vec3(135.1,139.0,210.4);
const vec3  W_EYE_N=vec3(-0.5403,0.,-0.8415);
const float W_EYE_RAD=52.;
const vec3  W_AD_C=vec3(-36.9,62.,-243.2);
const vec3  W_AD_N=vec3(.1499,0.,.9887);
const vec2  W_AD_SZ=vec2(38.,20.);
const vec3  W_LDIR=vec3(-.30,.90,.32);       // 闪电主方向（云中）

// ---------------------------------------------------------------- 全局状态
float W_T=0., W_CART=0., W_FLASH=0., W_OUTR=-1., W_DET=1., W_STYLE=0., W_TRAIN=-2.2, W_EMERG=0., W_PIX=.004, W_FOG=1.;
vec4  W_EYE=vec4(1.,0.,0.,1.);

// ---------------------------------------------------------------- 整数哈希（与 world.js 的 wHash 逐位一致；a、b 必须为非负整数值）
uint wHU(uint x){ x^=x>>16; x*=0x7feb352dU; x^=x>>15; x*=0x846ca68bU; x^=x>>16; return x; }
float wHash(float a,float b){ return float(wHU(uint(a)+wHU(uint(b)+1013904223U))>>8)*(1./16777216.); }

// ---------------------------------------------------------------- 布局小工具
vec3 ljPolar(float a,float r,float y){ return vec3(cos(a)*r,y,sin(a)*r); }
float ljAz(vec3 p){ return atan(p.z,p.x+1e-6); }
float ljRingR(float i){ return LJ_R0+LJ_DR*i; }
float ljRingH(float i){ return LJ_H0+LJ_DH*i; }
float ljRampA(float j,float r){ return LJ_RAMP_A0+j*(TAU/9.)+LJ_RAMP_K*(r-LJ_R0); }
float ljRampH(float r){ return LJ_H0+(r-LJ_R0)*LJ_SLOPE; }
vec2  ljB10C(float f){ return vec2(mix(LJ_R8-2.,LJ_B10_RE,smoothstep(.15,.9,f)),mix(LJ_H8,LJ_B10_Y,smoothstep(0.,.8,f))); }
float ljTrainA(float t){ return -2.2+t*30./LJ_TRACK_R; }      // 默认时刻表（30 m/s），镜头可直接改 W_TRAIN

void wSetup(float t,float flash,float outR,float det){
  W_T=t; W_CART=t; W_FLASH=flash; W_OUTR=outR; W_DET=det; W_STYLE=0.; W_EMERG=0.; W_FOG=1.;
  W_PIX=24./(max(iCamLens,1.)*iResolution.y); W_TRAIN=ljTrainA(t); W_EYE=vec4(1.,0.,0.,1.);
}

// 断电因子：W_OUTR<0 → 1；断电波（以立交圆心为圆心向外扩散）经过后带 hash 随机延迟、闪两下后熄灭
float wPower(float r,float id){
  if(W_OUTR<0.) return 1.;
  float x=W_OUTR-r-id*40.;
  if(x<0.) return 1.;
  if(x>14.) return 0.;
  float fl=step(.4,wHash(floor(W_T*15.)+100.,floor(id*977.)));
  return fl*(1.-x/14.);
}

// ================================================================ 龙脊立交 SDF
// 匝道局部坐标：x=到最近匝道中心线的垂距(带符号) y=从第1层量起的弧长 z=匝道号0..8 w=cos(匝道与径向夹角)
vec4 ljRampLocal(float r,float a){
  float aa=a-LJ_RAMP_A0-LJ_RAMP_K*(r-LJ_R0);
  float j=floor(aa*(9./TAU)+.5); float da=aa-j*(TAU/9.);
  float kr=LJ_RAMP_K*r, cf=inversesqrt(1.+kr*kr), km=LJ_RAMP_K*(r+LJ_R0)*.5;
  return vec4(da*r*cf,(r-LJ_R0)*sqrt(1.+km*km),mod(j,9.),cf);
}
// 环 i：桥面板 + 梯形箱梁 + 护栏（匝道交汇处断开）+ 灯杆 + 桥墩/盖梁。rn = 到最近匝道中心线垂距
float ljRing(float i,float r,float a,float y,float rn){
  float R=LJ_R0+LJ_DR*i, H=LJ_H0+LJ_DH*i, u=r-R;
  float hw=LJ_HW, uc=0.;
  if(i>7.5){ hw=10.5; uc=4.; }
  float jw=1.-smoothstep(LJ_RAMP_HW+1.,LJ_RAMP_HW+16.,abs(rn));
  float uw=i<.5?max(u,0.):(i>7.5?min(u,0.):u);
  float v=y-H-uw*LJ_SLOPE*jw;
  vec2 q=vec2(u-uc,v);
  float d=max(abs(q.x)-hw,abs(q.y+.45)-.45);
  float gy=q.y+1.95;                                            // 梯形箱梁
  d=min(d,max(abs(q.x)-hw*.55-gy*.32,abs(gy)-1.05)*.9);
  if(W_DET>.3){
    float pr=max(abs(abs(q.x)-hw+.24)-.24,abs(q.y-.55)-.55);
    if((i>.5||q.x>0.)&&(i<7.5||q.x<0.)) pr=max(pr,LJ_RAMP_HW+.8-abs(rn));
    if(i>7.5){
      float da=mod(a-LJ_B10_A0+PI,TAU)-PI;
      if(q.x<0.) pr=max(pr,min(da+.03,.16-da)*R);             // 仅在断桥分岔处断开内侧护栏
      pr=min(pr,sdBox2(vec2(q.x+1.5,q.y-.45),vec2(.2,.45)));    // 车道与道床之间的中隔墙
    }
    d=min(d,pr);
    if(W_DET>.5&&v>-.5&&v<10.){                                 // 钠灯杆（内外交替，每 32m）+ 伸向路中的灯臂
      float sR=mod(a,TAU)*R; float k=floor(sR/LJ_LAMP_SP+.5); float side=mod(k,2.)<.5?1.:-1.;
      float dl=(sR-k*LJ_LAMP_SP)*r/R;
      float ux=q.x*side-(hw-.45);
      float pole=length(vec2(ux,dl))-.13; pole=max(pole,abs(v-4.6)-4.6);
      float arm=length(vec2(dl,v-9.))-.09; arm=max(arm,abs(ux+.8)-.8);
      d=min(d,min(pole,arm));
    }
  }
  if(i>7.5){                                                   // 银河线廊道：道床上方的混凝土箱形顶棚（两侧墙 + 顶板）
    float ga=mod(a-LJ_GAL_A0,TAU), gs=LJ_GAL_A1-LJ_GAL_A0;
    float gd=(ga<gs?-min(ga,gs-ga):min(ga-gs,TAU-ga))*r;
    vec2 gq=vec2(q.x-4.5,v-3.45);
    float sh=max(sdBox2(gq,vec2(6.2,3.45)),-sdBox2(gq+vec2(0.,.25),vec2(5.8,3.3)));
    d=min(d,max(sh,gd));
  }
  float N=floor(TAU*R/32.); float k=floor(a*N/TAU+.5); float al=(a-k*TAU/N)*r;
  float top=H-3.;
  float px=i>7.5?abs(q.x)-6.:q.x;
  float col=max(max(abs(px)-1.5,abs(al)-1.3),y-top);
  float cap=max(max(abs(q.x)-hw*.78,abs(y-top+.55)-.55),abs(al)-1.25);
  return min(d,min(col,cap));
}
float ljRamp(float r,float y,vec4 rl){
  float slope=LJ_SLOPE*rl.w;
  float v=(y-ljRampH(r))*inversesqrt(1.+slope*slope);
  vec2 q=vec2(rl.x,v);
  float d=sdBox2(q+vec2(0.,.4),vec2(LJ_RAMP_HW,.4));
  float gy=q.y+1.35; d=min(d,max(abs(q.x)-LJ_RAMP_HW*.5-gy*.3,abs(gy)-.6)*.85);
  if(W_DET>.3){
    float fi=(r-LJ_R0)/LJ_DR; float ur=abs(fi-floor(fi+.5))*LJ_DR;
    float pr=sdBox2(vec2(abs(q.x)-LJ_RAMP_HW+.2,q.y-.5),vec2(.2,.5));
    d=min(d,max(pr,LJ_HW+.6-ur));
  }
  return max(d,max(LJ_R0-r,r-LJ_R8))*.85;
}
float ljPillar(vec3 p,float r){
  float y=p.y;
  float R=LJ_PILLAR_R+4.5*smoothstep(LJ_PILLAR_H-20.,LJ_PILLAR_H-4.,y)+1.8*smoothstep(9.,0.,y);
  if(W_DET>.5) R+=.4*abs(sin(ljAz(p)*12.))*step(y,LJ_PILLAR_H-20.);
  float d=max(r-R,y-LJ_PILLAR_H);
  if(W_DET<=.5) return d;
  d+=.45*smoothstep(.42,.5,abs(fract(y*.125)-.5))*step(y,LJ_PILLAR_H-21.);
  d=min(d,sdBox(p-vec3(0.,LJ_PILLAR_H+2.4,0.),vec3(4.8,2.4,4.8)));          // 顶部设备舱
  d=min(d,sdCylY(p-vec3(0.,LJ_PILLAR_H+10.,0.),6.,.3));                     // 天线桅杆
  vec3 sp=vec3(abs(p.x)-9.,p.y-LJ_PILLAR_H-1.,p.z);                          // 两座探照灯台
  d=min(d,sdCylY(sp,1.,1.3));
  return d*.8;
}
// 第十层断桥；mo 输出材质（24 桥面 25 钢筋 26 锈铁牌）
float ljB10(vec3 p,float r,float a,out float mo){
  mo=24.;
  float da=mod(a-LJ_B10_A0+PI,TAU)-PI;
  float f=da/LJ_B10_SPAN;
  float dA=max(-f,f-1.)*LJ_B10_SPAN;
  float bnd=max(r*sin(clamp(dA,0.,1.5))-7.,max(r-LJ_R8-2.,LJ_B10_RE-9.-r));
  bnd=max(bnd,p.y-LJ_B10_Y-3.);
  if(bnd>4.) return bnd;
  vec2 c=ljB10C(clamp(f,0.,1.));
  float u=r-c.x, v=p.y-c.y;
  float d=sdBox2(vec2(u,v+.45),vec2(5.,.45));
  float gy=v+1.6; d=min(d,max(abs(u)-3.1-gy*.35,abs(gy)-1.1)*.85);
  if(W_DET>.3) d=min(d,sdBox2(vec2(abs(u)-4.8,v-.5),vec2(.2,.5)));
  float along=(f-1.)*LJ_B10_SPAN*r;                               // 断口处为 0，桥上为负
  float jag=W_DET>.5?.55*sin(u*2.1+1.3)+.35*sin(v*6.3+u*4.7)+.25*sin(u*9.7):0.;
  d=max(d,along+jag*.6);
  d=max(d,-f*LJ_B10_SPAN*r-1.);
  d*=.75;
  vec3 p1=ljPolar(LJ_B10_A0+.4*LJ_B10_SPAN,ljB10C(.4).x,0.);
  vec3 p2=ljPolar(LJ_B10_A0+.985*LJ_B10_SPAN,ljB10C(.985).x,0.);
  float c1=max(sdBox2(p.xz-p1.xz,vec2(1.2))-.3,p.y-ljB10C(.4).y+2.6);
  float c2=max(sdBox2(p.xz-p2.xz,vec2(1.2))-.3,p.y-22.+.7*sin((p.x+p.z)*2.3));
  d=min(d,min(c1,c2));
  if(W_DET>.5){
    if(along>-1.&&along<4.){                                      // 断口外露钢筋（两层，长度随机，末端下垂）
      float kk=clamp(floor(u/.7+.5),-6.,6.), uu=u-.7*kk;
      float L=.4+2.6*hash11(kk*7.1+3.);
      float dr=.035*along*along;
      float vv=min(abs(v+.25+dr),abs(v+.8+dr));
      float rod=max(length(vec2(uu,vv))-.045,max(-along-.3,along-L));
      if(rod<d){ d=rod; mo=25.; }
    }
    vec2 sq=p.xz-p2.xz; vec2 sid=clamp(floor(sq/.55+.5),-2.,2.); vec2 sc=sq-.55*sid;   // 停建桥墩顶的竖向钢筋
    float rb=max(length(sc)-.045,max(22.-p.y,p.y-23.6-hash12(sid)*1.4));
    if(rb<d){ d=rb; mo=25.; }
    float sg=sdBox(vec3(u+4.56,v-.62,along+.1*LJ_B10_SPAN*r),vec3(.02,.38,.66));   // 锈铁牌（内侧护栏，f≈.9）
    if(sg<d){ d=sg; mo=26.; }
  }
  return d;
}
float ljBound(vec3 p){ return max(length(p.xz)-LJ_RMAX,p.y-LJ_PILLAR_H-17.); }
vec2 ljMap(vec3 p){
  float r=length(p.xz);
  float dp=ljPillar(p,r);
  // 空中过渡到道路包围体前只需测试巨柱和断桥。最近环的径向截断不能限制高空步长。
  float bd=max(r-LJ_RMAX,p.y-LJ_H8-10.);
  bd=min(bd,max(max(LJ_B10_RE-10.-r,r-LJ_R8-5.),max(-p.z,p.y-LJ_B10_Y-3.)));
  if(bd>4.) return dp<bd?vec2(dp,23.):vec2(bd,20.);
  float a=ljAz(p);
  vec4 rl=ljRampLocal(r,a);
  float fi=(r-LJ_R0)/LJ_DR, i0=clamp(floor(fi+.5),0.,8.), i1=clamp(i0+(fi>i0?1.:-1.),0.,8.);
  float d=1e5;
  int nr=(i1!=i0&&abs(fi-i0)>.25)?2:1;
  for(int k=ZERO;k<2;k++){ if(k>=nr) break; d=min(d,ljRing(k==0?i0:i1,r,a,p.y,rl.x)); }
  if(i1!=i0&&nr==1) d=min(d,(.5-abs(fi-i0))*LJ_DR+3.);
  vec2 res=vec2(d,20.);
  float dr=ljRamp(r,p.y,rl); if(dr<res.x) res=vec2(dr,21.);
  if(dp<res.x) res=vec2(dp,23.);
  float mb; float db=ljB10(p,r,a,mb); if(db<res.x) res=vec2(db,mb);
  return res;
}
// 着色信息：vec4(层号 i 或匝道号 j, 弧长 s, 横向 u, 类型 0 环 / 1 匝道 / 2 断桥)
vec4 ljInfo(vec3 p){
  float r=length(p.xz), a=ljAz(p);
  float da=mod(a-LJ_B10_A0+PI,TAU)-PI, fb=da/LJ_B10_SPAN;
  if(fb>.08&&fb<1.05){ vec2 c=ljB10C(sat(fb)); if(abs(r-c.x)<5.6&&abs(p.y-c.y)<2.2) return vec4(0.,fb*LJ_B10_SPAN*r,r-c.x,2.); }
  vec4 rl=ljRampLocal(r,a);
  float i=clamp(floor((r-LJ_R0)/LJ_DR+.5),0.,8.);
  float R=ljRingR(i);
  float ap=a<0.?a+TAU:a;
  if(abs(rl.x)<LJ_RAMP_HW+.3&&abs(p.y-ljRampH(r))<abs(p.y-ljRingH(i))-.05) return vec4(rl.z,rl.y,rl.x,1.);
  return vec4(i,ap*R,r-R,0.);
}

// ================================================================ 楼群（规则街区格，每格 1~2 栋楼：裙楼+塔楼 或 双楼并排）
struct WB{ vec4 A; vec4 B; float hA; float hB; vec4 h; float ok; };   // A/B=(中心x,中心z,半宽x,半宽z)；hA/hB 高；h 随机数；ok 有无楼
WB wcBld(vec2 id){
  WB b;
  vec2 c=(id+.5)*WC_CELL;
  // 整格共用一组固定噪声。点采样确保 DDA、SDF 与同一立面上的像素拿到相同的布局。
  b.h=texelFetch(iNoise,ivec2(id+128.)&255,0);
  float rc=length(c);
  float near=1.-smoothstep(280.,1100.,rc);
  b.ok=step(WC_R0,rc)*step(rc,WC_RMAX)*step(.05,b.h.z);
  float H=14.+pow(max(b.h.x,1e-6),1.7)*(40.+150.*near)+near*(18.+40.*b.h.y)+step(.92,b.h.w)*near*70.;
  vec2 ec=W_EYE_C.xz-W_EYE_N.xz*34.;                                  // 司辰之眼背后的塔楼
  if(max(abs(c.x-ec.x),abs(c.y-ec.y))<WC_CELL*.5){ H=W_EYE_C.y+W_EYE_RAD+46.; b.ok=1.; b.h.w=.2; }
  else if(length(c-W_EYE_C.xz)<76.) H=min(H,43.);                       // 两侧只留裙楼，给全息平面留净空
  vec2 ac=W_AD_C.xz-W_AD_N.xz*30.;                                    // 广告楼
  if(max(abs(c.x-ac.x),abs(c.y-ac.y))<WC_CELL*.5){ H=W_AD_C.y+W_AD_SZ.y+30.; b.ok=1.; b.h.w=.3; }
  H=min(H,WC_HMAX-6.);
  float m=WC_CELL*.5-WC_ST*.5;
  vec2 ins=vec2(b.h.y,fract(b.h.x*7.31))*3.;                           // 退线（街宽变化）
  vec2 hs=vec2(m)-ins*.5, co=c+(vec2(fract(b.h.z*5.7),fract(b.h.w*3.3))-.5)*ins;
  if(b.h.w<.55){
    b.hA=min(H,7.+24.*b.h.y); b.A=vec4(co,hs);                         // 裙楼
    vec2 ts=hs*mix(vec2(.55),vec2(.88),b.h.yz);
    vec2 to=(hs-ts)*(b.h.zx*2.-1.);
    b.B=vec4(co+to,ts); b.hB=H;                                         // 塔楼
  }else{
    float sp=mix(.38,.62,b.h.y);
    float hb=H*mix(.3,.85,fract(b.h.z*9.1));
    vec2 axis=fract(b.h.z*3.7)>.5?vec2(1.,0.):vec2(0.,1.);
    vec2 shrinkA=axis*(hs*(1.-sp)+.5), shrinkB=axis*(hs*sp+.5);
    b.A=vec4(co-shrinkA,hs-shrinkA);
    b.B=vec4(co+shrinkB,(hs-shrinkB)*mix(vec2(mix(.7,1.,b.h.x)),vec2(1.),axis));
    b.hA=H; b.hB=hb;
  }
  return b;
}
// 射线-轴对齐盒（底面 y=0）求交：返回进入距离（未命中 1e9），n 输出法线
float wBoxRay(vec3 ro,vec3 ird,vec4 B,float H,out vec3 n){
  vec3 bmin=vec3(B.x-B.z,-1.,B.y-B.w), bmax=vec3(B.x+B.z,H,B.y+B.w);
  vec3 t1=(bmin-ro)*ird, t2=(bmax-ro)*ird;
  vec3 tn=min(t1,t2), tf=max(t1,t2);
  float a=max(max(tn.x,tn.y),tn.z), b=min(min(tf.x,tf.y),tf.z);
  n=-sign(ird)*step(tn.yzx,tn)*step(tn.zxy,tn);
  return (a<b&&b>0.&&a>0.)?a:1e9;
}
// 楼群解析求交（2D DDA 逐格，每格 2 个盒子）。返回距离（未命中返回 >=tmax），n 法线
float wCityTrace(vec3 ro,vec3 rd,float tmax,out vec3 n){
  n=vec3(0,1,0);
  float t=0.;
  if(ro.y>WC_HMAX){ if(rd.y>=0.) return 1e9; t=(ro.y-WC_HMAX)/-rd.y; }
  if(t>tmax) return 1e9;
  vec3 rdd=rd; rdd=mix(rdd,vec3(1e-5),step(abs(rdd),vec3(1e-5)));
  vec3 ird=1./rdd;
  // 立交内侧没有楼。跳过到街区内边界之前的整段（格中心到角 < 32 m）。
  float radius=WC_R0-32.;
  float a=dot(rd.xz,rd.xz), b=dot(ro.xz,rd.xz), c=dot(ro.xz,ro.xz)-radius*radius;
  if(c<0.) t=max(t,(sqrt(max(b*b-a*c,0.))-b)/max(a,1e-8));
  if(t>=tmax) return 1e9;
  vec2 p=ro.xz+rd.xz*t;
  vec2 cell=floor(p/WC_CELL);
  vec2 st=sign(rdd.xz);
  vec2 tnx=((cell+step(0.,rdd.xz))*WC_CELL-ro.xz)*ird.xz;
  vec2 tdl=abs(WC_CELL*ird.xz);
  for(int i=ZERO;i<56;i++){
    float tex=min(tnx.x,tnx.y);
    vec2 cc=(cell+.5)*WC_CELL;
    float rc=length(cc);
    float ymin=ro.y+rd.y*(rd.y<0.?min(tex,tmax):t);
    if(rc>WC_R0-1.&&rc<WC_RMAX+1.&&ymin<WC_HMAX){
      WB b=wcBld(cell);
      if(b.ok>.5){
        vec3 n1,n2;
        float t1=wBoxRay(ro,ird,b.A,b.hA,n1), t2=wBoxRay(ro,ird,b.B,b.hB,n2);
        float th=min(t1,t2);
        if(th<1e8){ n=t1<t2?n1:n2; return th; }
      }
    }
    if(tex>tmax) break;
    if(rd.y>0.&&ro.y+rd.y*tex>WC_HMAX) break;
    if(rc>WC_RMAX+80.&&dot(cc,rd.xz)>0.) break;
    t=tex;
    if(tnx.x<tnx.y){ tnx.x+=tdl.x; cell.x+=st.x; } else { tnx.y+=tdl.y; cell.y+=st.y; }
  }
  return 1e9;
}
// 楼群 SDF（近景与自己物体统一步进时用；不含地面）
float wCitySDF(vec3 p){
  vec2 id=floor(p.xz/WC_CELL);
  WB b=wcBld(id);
  vec2 q=p.xz-(id+.5)*WC_CELL;
  vec2 cb=WC_CELL*.5-abs(q);
  float d=min(cb.x,cb.y)+2.;
  if(b.ok>.5){
    d=min(d,sdBox(p-vec3(b.A.x,b.hA*.5,b.A.y),vec3(b.A.z,b.hA*.5,b.A.w)));
    d=min(d,sdBox(p-vec3(b.B.x,b.hB*.5,b.B.y),vec3(b.B.z,b.hB*.5,b.B.w)));
  }
  return max(d,-1.);
}

// ================================================================ 银河线列车（1987 圆鼻老车，8 节）
// 局部坐标：x 沿行驶方向（车厢中心为 0），y 自轨面向上，z 径向向外。返回 vec4(局部x,y,z, 车厢号0..7)
vec4 wTrainLocal(vec3 p){
  float r=length(p.xz), a=ljAz(p);
  float da=mod(W_TRAIN-a+PI,TAU)-PI;
  float x=da*LJ_TRACK_R;
  float k=clamp(floor(x/LJ_CAR_P),0.,7.);
  return vec4(-(x-(k+.5)*LJ_CAR_P),p.y-LJ_TRACK_Y,r-LJ_TRACK_R,k);
}
vec2 wTrainMap(vec3 p){
  float r=length(p.xz);
  float bd=max(abs(r-LJ_TRACK_R)-2.6,abs(p.y-LJ_TRACK_Y-2.8)-3.2);
  if(bd>3.) return vec2(bd,40.);
  float a=ljAz(p);
  float x=(mod(W_TRAIN-a+PI,TAU)-PI)*LJ_TRACK_R;
  float bx=max(-x-3.,x-8.*LJ_CAR_P-1.);
  if(bx>3.) return vec2(max(bd,bx*.9),40.);
  float k=clamp(floor(x/LJ_CAR_P),0.,7.);
  vec3 q=vec3((k+.5)*LJ_CAR_P-x,p.y-LJ_TRACK_Y,r-LJ_TRACK_R);
  float hx=LJ_CAR_L*.5;
  vec3 bq=q-vec3(0.,2.5,0.);
  if(W_DET<=.4){
    // 航拍只保留圆鼻、车厢接缝和底盘，车顶肋条留给车顶机位。
    float end=max(-x,x-8.*LJ_CAR_P);
    vec3 shell=vec3(end-.34,abs(bq.y)-1.48,abs(q.z)-1.43);
    float body=length(max(shell+1.14,0.))-1.14;
    if(end<-2.) body=max(body,abs(q.x)-hx);
    float under=max(abs(q.x)-hx+1.,max(abs(q.y-.65)-.55,abs(q.z)-1.16));
    return vec2(min(body,under),40.);
  }
  bq.z*=1.+.06*smoothstep(.4,-1.2,bq.y);                               // 车体下部内收
  float body=sdRoundBox(bq,vec3(hx,1.45,1.42),.62);
  if(k<.5) body=smin(max(body,q.x-hx+3.),sdEllipsoid(q-vec3(hx-3.,2.35,0.),vec3(3.9,1.55,1.44)),.7);    // 圆鼻
  if(k>6.5) body=smin(max(body,-q.x-hx+3.),sdEllipsoid(q-vec3(-hx+3.,2.35,0.),vec3(3.9,1.55,1.44)),.7);
  float gw=sdBox(vec3(abs(q.x)-hx-.5,q.y-2.45,q.z),vec3(.55,1.2,1.1));                                  // 车间风挡
  if((k<.5&&q.x>0.)||(k>6.5&&q.x<0.)) gw=1e3;
  float und=sdBox(q-vec3(0.,.62,0.),vec3(hx-1.3,.5,1.2));                                               // 转向架/车底
  float d=min(min(body,gw),und);
  vec2 res=vec2(d,40.);
  if(W_DET>.4&&q.y>3.){
    float rib=sdBox(vec3(mod(q.x+.45,.9)-.45,q.y-3.92,q.z),vec3(.06,.08,1.15));                        // 车顶肋条
    float hat=sdRoundBox(q-vec3(3.6,4.,0.),vec3(1.05,.12,.72),.05);                                    // 检修舱盖
    float ac=sdRoundBox(q-vec3(-5.2,4.05,0.),vec3(1.5,.22,.85),.12);                                   // 空调机组
    float pg=1e3;
    if(abs(k-1.)<.5||abs(k-5.)<.5){                                                                     // 受电弓（第 2、6 节）
      vec3 pq=q-vec3(-1.,4.,0.);
      pg=sdBox(pq-vec3(0.,.14,0.),vec3(.9,.14,.7));
      vec3 aq=vec3(pq.x,pq.y,abs(pq.z));
      float arm=sdCapsule(aq,vec3(-.8,.28,.4),vec3(.3,1.4,.3),.045);
      arm=min(arm,sdCapsule(aq,vec3(.3,1.4,.3),vec3(-.4,2.3,.5),.04));
      pg=min(pg,min(arm,sdBox(pq-vec3(-.4,2.32,0.),vec3(.07,.05,.95))));
    }
    float eq=min(min(hat,ac),min(pg,rib));
    if(eq<res.x) res=vec2(eq,42.);
    if(abs(k-6.)<.5){                                                                                   // AI 机柜（第 7 节）
      float cab=sdRoundBox(q-vec3(LJ_CAB_X,4.62,0.),vec3(1.45,.72,.95),.08);
      cab=min(cab,sdBox(q-vec3(LJ_CAB_X+2.9,4.12,.55),vec3(1.5,.16,.16)));
      if(cab<res.x) res=vec2(cab,43.);
    }
  }
  return res;
}
vec2 wMap(vec3 p){
  vec2 l=ljMap(p);
  vec2 t=wTrainMap(p); if(t.x<l.x) l=t;
  return l;
}
vec3 wNormal(vec3 p){ vec3 n=vec3(0); for(int i=ZERO;i<4;i++){ vec3 e=.5773*(2.*vec3(float(((i+3)>>1)&1),float((i>>1)&1),float(i&1))-1.); n+=e*wMap(p+e*.02).x; } return n/max(length(n),1e-9); }

// 射线 vs 竖直圆柱（r<R, y∈[y0,y1]）→ vec2(进入, 离开)，未命中 x>y
vec2 wCylHit(vec3 ro,vec3 rd,float R,float y0,float y1){
  float a=dot(rd.xz,rd.xz), b=dot(ro.xz,rd.xz), c=dot(ro.xz,ro.xz)-R*R;
  float tn=-1e9, tf=1e9;
  if(a>1e-8){ float h=b*b-a*c; if(h<0.) return vec2(1,-1); h=sqrt(h); tn=(-b-h)/a; tf=(-b+h)/a; }
  else if(c>0.) return vec2(1,-1);
  float ry=abs(rd.y)<1e-6?1e-6:rd.y;
  float ta=(y0-ro.y)/ry, tb=(y1-ro.y)/ry;
  tn=max(tn,min(ta,tb)); tf=min(tf,max(ta,tb));
  return vec2(max(tn,0.),tf);
}
struct WHit{ float t; float m; vec3 n; };
WHit wTrace(vec3 ro,vec3 rd,float tmax,int steps){
  WHit H; H.t=tmax; H.m=-1.; H.n=vec3(0,1,0);
  if(rd.y<0.){ float tg=-ro.y/rd.y; if(tg<H.t){ H.t=tg; H.m=30.; } }
  vec3 cn; float tc=wCityTrace(ro,rd,H.t,cn);
  if(tc<H.t){ H.t=tc; H.m=31.; H.n=cn; }
  vec2 cb=wCylHit(ro,rd,LJ_RMAX,0.,LJ_PILLAR_H+17.);
  if(cb.x<cb.y&&cb.x<H.t){
    // 步进与法线放在同一个循环里（wMap 在源码中只出现一次 → 编译快）：命中后再做 4 次四面体采样求法线
    float t=cb.x, te=min(cb.y,H.t); float hm=-1.; int k=-1; vec3 nn=vec3(0), ph=vec3(0);
    for(int i=ZERO;i<170;i++){
      vec3 e=vec3(0);
      if(k>=0) e=.5773*(2.*vec3(float(((k+3)>>1)&1),float((k>>1)&1),float(k&1))-1.);
      vec2 h=wMap((k<0?ro+rd*t:ph)+e*.02);
      if(k>=0){ nn+=e*h.x; k++; if(k>3) break; continue; }
      if(h.x<min(.32,W_PIX*t*.19)+.004){ hm=h.y; ph=ro+rd*t; k=0; continue; }
      t+=h.x; if(t>te||i+1>=steps) break;
    }
    if(hm>0.){ H.t=t; H.m=hm; H.n=nn/max(length(nn),1e-9); }
  }
  return H;
}

// ================================================================ 车流（解析车灯，零步数）
// 单车道：s=沿车道弧长(米)，du=到车道中心横向偏移，C=循环周长(<=0 不循环)，dir=±1，spd=米/秒，seed=车道种子，fp=像素足迹(米)
// 车位：车距 SP=C/floor(C/LJ_LANE_SP)（非循环 SP=LJ_LANE_SP）；第 n 个车位(n=floor((s-dir*spd*W_CART)/SP)，循环时对 N 取模)
// 有车的条件 wHash(n,seed)≥LJ_OCC，车灯中心在车位内位置 SP*(.2+.6*fract(h*13.7))。与 world.js 的 LJ.cars() 同一公式。
// 返回 vec2(灯本体亮度, 路面溢光)。灯本体带长曝光式拖尾（车后方），远处按足迹平滑成连续、成团流动的光河。
vec2 wLane(float s,float du,float C,float dir,float spd,float seed,float fp){
  float N=C>0.?max(floor(C/LJ_LANE_SP),1.):1.; float sp=C>0.?C/N:LJ_LANE_SP;
  float x=s-dir*spd*W_CART;
  float n=floor(x/sp), fx=x-n*sp, nm=C>0.?mod(n,N):n+40000.;
  float h=wHash(nm,seed);
  float on=step(LJ_OCC,h);
  float dx=(fx-sp*(.2+.6*fract(h*13.7)))*dir;                  // >0 在车灯前方，<0 在车后方
  // 单个亮头向车后衰减，远处合并双灯，避免八条等宽的亚像素平行线。
  float far=smoothstep(.18,1.35,fp);
  float w=.14+.55*far, e=abs(du)-.66*(1.-far);
  float lat=exp(-e*e/(w*w));
  float tail=dx/max(.35+fp, -sign(dx)*(.23*spd+1.));
  float light=on*exp(-tail*tail)*(.48-.21*far+1.15*exp(-dx*dx/(.13+fp*fp)));
  light*=smoothstep(.0,1.35,min(fx,sp-fx));
  float flow=noise2(vec2(x*.021,seed*2.6));
  light=mix(light,.06+.46*flow*flow,.67*far);
  return vec2(lat*light,exp(-du*du*.65)*(.42*light+.038*flow));
}
const vec3 W_HEADC=vec3(.85,.94,1.)*2.8, W_TAILC=vec3(1.,.025,.009)*3.2;
// 环/匝道共用的车道坐标。航拍由横坐标直接求车道号，近景仍可叠加相邻车道。
void wDeckCoords(vec4 info,float lane,out float s,out float du,out float C,out float dir,out float spd,out float seed){
  bool ramp=info.w>.5;
  float i=info.x, R=ljRingR(i);
  float lu=(lane<1.5?-1.:1.)*(lane==0.||lane==3.?4.7:1.6);
  if(i>7.5) lu=lu*.55-2.;
  if(ramp) lu=lane<.5?-2.1:2.1;
  dir=lane<(ramp?.5:1.5)?-1.:1.;
  seed=ramp?100.+i*2.+lane:i*4.+lane;
  spd=(ramp?12.:14.)+(ramp?6.:8.)*wHash(seed,77.);
  s=ramp?info.y:info.y/R*(R+lu);
  du=info.z-lu;
  C=ramp?0.:TAU*(R+lu);
}
vec3 wLaneColor(float dir){
  if(W_STYLE>.5) return dir<0.?vec3(.05,2.5,3.):vec3(3.,.06,1.2);
  return dir<0.?W_HEADC:W_TAILC;
}
// 一组车道车灯（wShade 内部只有这一个调用点）。lk：0 环桥面 4 道 / 1 匝道 2 道 / 2 街道 2 道 / 3 地面环路 2 道
// lI：环/匝道 = ljInfo(p)；街道 = vec4(到街心距离 dd.xy, 格 id.xy)；环路 = vec4(r-228,0,0,0)。spill 输出路面溢光颜色
vec3 wLanes(float lk,vec4 lI,vec3 p,float fp,out vec3 spill){
  vec3 tr=vec3(0); spill=vec3(0);
  for(int l=ZERO;l<4;l++){
    float fl=float(l);
    if(lk>.5&&l>1) break;
    float s_,du,C,dir,spd,seed;
    if(lk<1.5){
      wDeckCoords(vec4(lI.xyz,lk),fl,s_,du,C,dir,spd,seed);
    }else if(lk<2.5){                                                    // 街道：横街/竖街
      vec2 qq=p.xz-(lI.zw+.5)*WC_CELL;
      float sg=fl<.5?step(0.,qq.y):step(0.,qq.x); dir=sg>.5?1.:-1.;
      s_=(fl<.5?p.x:p.z)+3000.; du=(fl<.5?lI.y:lI.x)-2.2; C=0.; spd=fl<.5?13.:11.;
      seed=fl<.5?500.+(lI.w+sg+300.)*2.+sg:9000.+(lI.z+sg+300.)*2.+(lI.w+300.)*700.+sg;
      if(du>2.8) continue;
    }else{                                                               // 地面环路
      float lu=fl<.5?-2.5:2.5; dir=fl<.5?-1.:1.;
      s_=(atan(p.z,p.x)+PI)*(228.+lu); du=lI.x-lu; C=TAU*(228.+lu); spd=15.; seed=800.+fl;
    }
    if(abs(du)>3.2) continue;
    vec2 b2=wLane(s_,du,C,dir,spd,seed,fp);
    vec3 lc=wLaneColor(dir);
    tr+=b2.x*lc; spill+=b2.y*lc;
  }
  float r=length(p.xz);
  float pw=lk<1.5?wPower(r,fract(lI.x*.37+.11+lk*.5)):wPower(r,.6);
  if(lk>.5&&lk<1.5){ float L=ljRampLocal(LJ_R8,0.).y; pw*=smoothstep(4.,12.,lI.y)*(1.-smoothstep(L-12.,L-4.,lI.y)); }
  spill*=pw;
  return tr*pw;
}
// 兼容旧名：桥面车灯（info=ljInfo(p)）
vec3 wTrafficDeck(vec4 info,vec3 p,float fp,out vec3 spill){
  if(info.w>1.5){ spill=vec3(0); return vec3(0); }
  return wLanes(info.w,info,p,fp,spill);
}

// ================================================================ 天空 / 天际线 / 大气
vec3 wSkyGrad(vec3 rd){                       // 便宜的天空渐变（无云），给反射/粗糙高光用
  float pw=W_OUTR<0.?1.:.35;
  vec3 c=mix(vec3(.07,.045,.04),vec3(.006,.009,.018),smoothstep(-.05,.45,rd.y))*pw;
  return (c+W_FLASH*vec3(.55,.6,.8)*sat(rd.y*2.+.3))*(1.-W_STYLE);
}
float wCloud(vec2 uv){
  float n=0., w=.55;
  for(int k=ZERO;k<4;k++){ n+=w*noise2(uv); uv=mat2(1.6,1.2,-1.2,1.6)*uv; w*=.5; }
  return n;
}
// 夜空 + 被城市光污染染成脏橙色的 fbm 云底(y=W_CLOUDY) + 闪电照亮云层
vec3 wSky(vec3 ro,vec3 rd){
  float e=rd.y;
  float pw=W_OUTR<0.?1.:.3;
  vec3 c=mix(vec3(.041,.061,.098),vec3(.006,.009,.018),smoothstep(-.05,.45,e))*pw;
  if(e>0.){
    float tc=(W_CLOUDY-ro.y)/max(e,.01);
    vec2 cp=ro.xz+rd.xz*tc;
    float cl=wCloud(cp*.0012+vec2(W_T*.007,W_T*.003));
    float cov=smoothstep(.22,.62,cl);
    float glow=exp(-length(cp)*.0004);
    vec3 under=mix(vec3(.085,.046,.039),vec3(.29,.115,.045),glow)*(.7+.9*glow);
    float fade=exp(-tc*.00016)*smoothstep(0.,.08,e);
    c=mix(c,under*(.4+.8*cl)*pw,cov*fade);
    c+=W_FLASH*(.35+3.*cov*cl*cl)*fade*vec3(.6,.66,.95)*1.5;                   // 闪电：云层内部被照亮
  }
  return c*(1.-W_STYLE);
}
// 远景天际线：按方位角 hash 楼高 + 窗格（2D，便宜）。返回 vec4(颜色, 覆盖度)
vec4 wSkyline(vec3 rd){
  float az=atan(rd.z,rd.x), el=rd.y;
  vec4 res=vec4(0);
  for(int L=ZERO;L<2;L++){
    float fl=float(L), cols=fl<.5?420.:260.;
    float x=(az/TAU+.5)*cols, ix=floor(x);
    float hh=wHash(ix+fl*1000.,31.);
    float top=(fl<.5?.012:.006)+(fl<.5?.05:.085)*hh*hh+(fl<.5?0.:.02)*step(.93,hh);
    if(el<top&&res.w<.5){
      vec2 g=vec2(x*7.,el*900.); vec2 gi=floor(g);
      float on=step(.66,wHash(gi.x+3000.+fl*5000.,gi.y+3000.));
      vec3 wc=mix(vec3(1.,.6,.3),vec3(.6,.8,1.),wHash(gi.x+7.,gi.y+3009.));
      vec3 win=wc*mix(on*1.4,.2,smoothstep(0.,.006,W_PIX))*(fl<.5?.3:.55);
      res=vec4(vec3(.012,.014,.022)+win*wPower(1e4,wHash(ix,5.)),1.);
    }
  }
  return res;
}
vec3 wEnv(vec3 ro,vec3 rd){
  vec3 c=wSky(ro,rd);
  vec4 s=wSkyline(rd);
  c=mix(c,s.rgb,s.w*.85);
  c=mix(c,vec3(.05,.045,.05),exp(-max(rd.y,0.)*12.)*.4);
  return c;
}
float wFogOD(vec3 ro,vec3 rd,float t){
  float dens=.0044*W_FOG*(1.-W_STYLE), hf=1./145.;
  float ry=abs(rd.y)<1e-4?1e-4:rd.y;
  float farFog=.0018*max(t-220.,0.)*(1.-W_STYLE)*W_FOG;
  return max(dens/hf*exp(-ro.y*hf)*(1.-exp(-t*ry*hf))/ry,0.)+farFog;
}
float wFogT(vec3 ro,vec3 rd,float t){ return exp(-wFogOD(ro,rd,t)); }
// 大气（指数高度雾）：vec4(内散射色（已乘 1-透射率）, 透射率)。col = col*a.a + a.rgb
// 雨雾钢蓝打底；低处（楼间峡谷/街面）被街灯和霓虹染成暖灰 + 品红/青色斑块；立交周围钠灯暖晕；司辰之眼附近泛红；闪电冷白
vec4 wAtmos(vec3 ro,vec3 rd,float t){
  float T=exp(-wFogOD(ro,rd,t));
  vec3 pm=ro+rd*min(t,1800.)*.55;
  float ym=max(pm.y,0.), rm=length(pm.xz);
  float nz=noise2(pm.xz*.0035+vec2(W_T*.01,0.));
  vec3 low=mix(vec3(.009,.038,.073),vec3(.058,.025,.064),smoothstep(.56,.87,nz));
  low+=vec3(.027,.013,.004)*exp(-max(rm-150.,0.)*.012);
  vec3 c=mix(low,vec3(.011,.042,.088),smoothstep(20.,140.,ym));
  // 楼顶之间能看到城市光污染照亮的云底，俯视时深谷仍保留钢蓝色。
  c+=vec3(.17,.058,.014)*smoothstep(100.,186.,ym)*smoothstep(150.,320.,rm)*(.18+nz);
  vec3 de=pm-W_EYE_C;
  c+=vec3(.5,.02,.02)*W_EYE.w*(1.-W_EYE.z)*.065*exp(-dot(de,de)*.00004);
  c*=W_OUTR<0.?1.:mix(.25,1.,wPower(rm,.7));
  c+=W_FLASH*vec3(.4,.54,.83)*(.05+.42*smoothstep(70.,170.,rm));
  return vec4(c*(1.-T),T);
}

// ================================================================ 文字 / 招牌
vec2 wTxt(vec2 p,vec2 sl){ if(p.x<0.||p.x>=sl.y) return vec2(0); return glyph(vec2(fract(p.x),p.y),sl.x+floor(p.x)); }
// 统一文字采样（横排 vert=0：p.x∈[0,len)，p.y∈[0,1)；竖排 vert=1：p.y∈(-len,0]，p.x∈[0,1)）
vec2 wGlyphAt(vec2 p,vec2 sl,float vert){
  float k=vert>.5?floor(-p.y):floor(p.x);
  vec2 uv=vert>.5?vec2(p.x,1.-fract(-p.y)):vec2(fract(p.x),p.y);
  if(k<0.||k>=sl.y) return vec2(0);
  return glyph(uv,sl.x+k);
}
// 招牌文字选择：義體維修24H / 大押 / ラーメン / 龍脊 / 義体診所 / 麻雀 / 當 / ホテル / 茶室 / 鹈鹕快递
vec2 wSignSel(float s){
  return s<.18?vec2(T_W_YITI):s<.32?vec2(T_W_DAYA):s<.48?vec2(T_W_RAMEN):s<.56?vec2(T_W_LONGJI):s<.64?vec2(T_CLINIC):
         s<.72?vec2(T_MAHJONG):s<.8?vec2(T_PAWN):s<.88?vec2(T_HOTEL):s<.95?vec2(T_TEA):vec2(T_W_PELEX);
}
vec3 wNeonCol(float h){
  return h<.42?vec3(1.,.08,.42):h<.64?vec3(.1,.85,1.):h<.82?vec3(1.,.42,.06):h<.92?vec3(1.,.07,.04):vec3(.3,1.,.45);
}

// ================================================================ 窗光
// 窗光：uv=(沿立面米, 高度米)，bh=楼随机数，fp=像素足迹(米)。按楼面 UV 画格子，hash 决定亮灭与色温；远处按足迹平滑成平均亮度
vec3 wWindows(vec2 uv,vec4 bh,float fp){
  float sty=fract(bh.x*3.7+bh.y*1.3);
  vec2 cs=sty<.5?vec2(2.2,3.1):sty<.8?vec2(1.6,3.6):vec2(3.6,3.4);
  vec2 g=uv/cs, gi=floor(g), gf=fract(g);
  float lit=mix(.06,.36,bh.x*bh.z+.2*bh.y)*(sty>.8?.5:1.);
  float fon=step(.3,hash12(vec2(gi.y,bh.y*91.)));                      // 整层熄灯
  vec3 h=hash32(gi*1.31+bh.xy*53.);
  float on=step(1.-lit,h.z)*fon;
  vec3 warm=vec3(1.,.5,.2), cool=vec3(.45,.7,1.);
  vec3 c=mix(h.x<.65?warm:cool,bh.w<.6?warm:cool,.45);
  vec2 aa=vec2(fp)/cs;
  float fr=smoothstep(.12-aa.x,.2+aa.x,gf.x)*smoothstep(.88+aa.x,.8-aa.x,gf.x)*smoothstep(.16-aa.y,.28+aa.y,gf.y)*smoothstep(.84+aa.y,.72-aa.y,gf.y);
  vec3 w=c*on*fr*(.3+1.6*h.y*h.y)*(.3+.7*noise2(gi*.37+bh.xy*9.));
  vec3 mean=mix(warm,cool,.4)*lit*.26;
  return mix(w,mean,smoothstep(.35,1.,max(aa.x,aa.y)));
}

// ================================================================ 着色
struct WSurf{ vec3 col; float refl; vec3 rn; };
// 钠灯：沿环桥面每 32m 一盏（内外护栏交替）。返回 (沿线到最近灯的距离 ds, 灯头投影所在横向 lu)
vec2 wLampNear(float s,float hw,float off){
  float k=floor((s-off)/LJ_LAMP_SP+.5); float side=mod(k,2.)<.5?1.:-1.;
  return vec2(s-off-k*LJ_LAMP_SP,side*(hw-2.));
}
// 环境光：半球光（天空冷蓝、地面被城市染暖）+ 闪电方向光
vec3 wAmbient(vec3 p,vec3 n,float occ){
  float up=n.y*.5+.5;
  vec3 sky=vec3(.014,.024,.042), gnd=vec3(.035,.026,.024)*(.35+.65*exp(-p.y*.012));
  vec3 a=mix(gnd,sky,up)*occ;
  a*=W_OUTR<0.?1.:mix(.3,1.,wPower(length(p.xz),.5));
  a+=W_FLASH*(vec3(.16,.19,.28)*up+vec3(1.,1.05,1.3)*1.7*sat(dot(n,W_LDIR)))*mix(.5,1.,occ);
  return a;
}
// 司辰之眼的红光照在附近楼面/桥面上
vec3 wEyeLight(vec3 p,vec3 n){
  vec3 l=W_EYE_C-p; float d2=dot(l,l); l*=inversesqrt(max(d2,1e-6));
  float w=sat(dot(n,l)*.6+.4)*sat(dot(-l,W_EYE_N)*3.+.5);
  return vec3(1.,.06,.035)*w*W_EYE.w*(1.-smoothstep(.55,.95,W_EYE.z))*2000./(d2+1600.);
}
// 航拍材质。一次命中后用道路坐标解析积水、灯池、车流和列车窗光，省去反射弹射。
// 使用命中格的 id 取立面特征，不在每个材质分支里重新生成楼群几何。
vec3 wAerialShade(vec3 p,vec3 n,vec3 rd,float m,float fp){
  float r=length(p.xz), f=W_FLASH;
  float wet=noise2(p.xz*.37+p.y*.07);
  float grime=noise2(p.xz*1.27+p.y*.09);
  float pw=wPower(r,fract(floor(r/18.)*.37));
  float up=sat(n.y), glint=fresnel(n,rd,.045);
  vec3 amber=vec3(1.,.395,.105);
  vec3 lit=vec3(.022,.044,.078)*(.35+.65*up)+f*vec3(.75,.88,1.12)*(.06+1.58*sat(dot(n,W_LDIR)));
  vec3 c=lit*(.25+.4*wet+.95*grime)*.18;
  if(m==31.){
    vec2 cell=floor(p.xz/WC_CELL);
    vec3 h=texelFetch(iNoise,ivec2(cell+128.)&255,0).xyz;
    vec2 right=vec2(n.z,-n.x);
    float u=dot(p.xz,right);
    if(n.y<.5){
      vec2 g=vec2(u/(1.65+h.z),p.y/3.45);
      vec3 pane=texelFetch(iNoise,ivec2(floor(g)+h.xy*80.)&255,0).rgb;
      vec2 rim=abs(fract(g)-.5);
      float win=step(.92-.22*h.y,pane.r)*(1.-smoothstep(.18,.415,max(rim.x,rim.y)));
      float floorLit=.16+.84*step(.32,fract(floor(g.y)*.3819+h.z*5.3));
      c+=pw*mix(vec3(1.,.47,.16),vec3(.28,.6,1.),pane.b)*mix(win*(.1+pane.g)*floorLit,.033,smoothstep(.55,2.3,fp));
      c+=pw*vec3(.008,.017,.024)*step(.95,fract(g.y))*step(.35,h.x);
      c+=pw*vec3(.012,.053,.095)*step(.87,h.y)*smoothstep(.76,1.,fract(p.y*.14));
      float side=fract(h.y*9.+n.x*.23+n.z*.73);
      float ch=4.+4.*h.z;
      vec2 q=vec2((u-dot((cell+.5)*WC_CELL,right))/ch+.5,(p.y-28.-87.*h.x)/ch);
      if(side>.57&&abs(q.x-.5)<.72){
        vec2 sl=h.z<.35?vec2(T_W_YITI):h.z<.6?vec2(T_W_DAYA):h.z<.82?vec2(T_W_RAMEN):vec2(T_W_LONGJI);
        vec2 signTex=wGlyphAt(q,sl,1.);
        c+=wNeonCol(h.y)*pw*(signTex.x*2.2+signTex.y*.65+.018)*step(-sl.y,q.y)*step(q.y,0.);
      }
    }else{
      c+=step(.93,h.y)*pw*vec3(1.,.04,.01)*exp(-dot(p.xz-(cell+.5)*WC_CELL,p.xz-(cell+.5)*WC_CELL)*.1);
    }
    return c*(1.-.8*smoothstep(0.,.9,f)*step(.6,up));
  }
  if(m==30.){
    vec2 d=abs(fract(p.xz/WC_CELL+.5)-.5)*WC_CELL;
    float strip=min(abs(r-228.),min(d.x,d.y));
    float light=noise2(p.xz*.058);
    return c*.05+pw*mix(amber,vec3(.08,.51,1.),step(.55,light))*(.012+.6*wet*light*light)*exp(-strip*.86)*smoothstep(212.,243.,r);
  }
  if(m>=40.){
    vec4 l=wTrainLocal(p);
    float band=step(abs(l.y-1.74),.14);
    vec3 car=mix(vec3(.52,.5,.43),amber,band)*(.075+lit)*(.55+.45*wet);
    float driver=step(7.72,l.x)*step(l.w,.5);
    float pane=fract(l.x/1.65+.1);
    float win=step(abs(l.y-2.62),.49)*step(.24,pane)*step(abs(l.x),7.9);
    float power=mix(.85+.25*sin(floor(l.x/1.65+.1)*2.+l.w),step(.85,fract(l.x/2.3)),W_EMERG);
    car*=1.-.84*driver*step(abs(l.y-2.87),.45);
    car+=driver*step(abs(l.y-3.49),.13)*step(abs(l.z),.66)*vec3(.65,.22,.025);
    car+=driver*step(abs(l.y-1.56),.25)*step(.66,abs(l.z))*vec3(.19,.12,.07);
    car+=vec3(.023,.041,.061)*step(1.35,l.y)*step(l.y,1.57);
    car*=1.-.48*step(abs(abs(l.x)-4.7),.64);
    car=mix(car,vec3(.022,.033,.049)*(.6+grime)*(.45+.55*step(.08,fract(l.x*1.1))),up);
    // 窗框横档、车内明暗和湿金属盖板的掠射高光。
    win*=1.-.69*step(abs(l.y-2.85),.038);
    win*=.53+.5*noise2(vec2(l.x*1.9,l.w*9.7))+.27*step(.5,pane);
    car+=vec3(.1,.17,.24)*glint*(.14+grime)*up;
    return car+vec3(1.,.49,.125)*win*power*(1.-driver)*1.55;
  }
  if(m==23.){
    float a=ljAz(p);
    vec2 uv=vec2(.5-(mod(a+PI*.25,PI*.5)-PI*.25)*1.2,(p.y-72.)/9.);
    vec2 g=wGlyphAt(uv,vec2(T_W_LONGJI),1.);
    float band=step(.96,fract(p.y/12.))*step(p.y,74.);
    float cap=step(94.,p.y)*(.06+step(.93,fract(a*9./TAU+r*.07))*2.8);
    return (c+vec3(.008,.019,.031))*(.72+.43*sin(a*24.))+pw*(amber*band*.14+vec3(1.,.035,.22)*(g.x*1.2+g.y*.48+cap));
  }
  if(m==24.) return c*(.38-.32*sat(f))+step(75.94,p.y)*vec3(.018,.022,.028)*grime;
  bool ramp=m==21.;
  float i=clamp(floor((r-LJ_R0)/LJ_DR+.5),0.,8.);
  float a=ljAz(p);
  vec4 rl=ljRampLocal(r,a);
  vec4 info=ramp?vec4(rl.zyx,1.):vec4(i,mod(a,TAU)*ljRingR(i),r-ljRingR(i),0.);
  float u=info.z, s=info.y;
  bool top=!ramp&&i>7.5;
  float y=ramp?ljRampH(r):ljRingH(info.x);
  // 第九层加宽后桥面中心外移 4m。光池与 wLampGlow 的灯头共用这个中心。
  float hw=top?10.5:(ramp?LJ_RAMP_HW:LJ_HW), crossU=u-(top?4.:0.);
  float edge=hw-abs(crossU);
  vec2 lamp=wLampNear(s,hw,ramp?16.:0.);
  float pool=exp(-lamp.x*lamp.x*.026-abs(crossU-lamp.y)*.26)*pw;
  vec3 lc=ramp?vec3(.45,.67,1.):amber;
  float joint=abs(fract(s/31.+.5)-.5)*31.;
  float wall=p.y-y;
  if(n.y<.62||edge<.48||wall>1.75||wall<-1.85||(top&&abs(u-2.5)<.22)){
    float lip=step(.86,wall)*step(wall,1.31);
    float end=step(abs(wall-.36),.12)*step(joint,.34);
    c+=vec3(.018,.044,.067)*(.23+grime)*(.35+.68*up+lip);
    c*=1.-.64*step(wall,-.84);
    return c+lc*(pool*(.035+.16*up+.32*lip)+end*pw*.68);
  }
  float puddle=noise2(vec2(s*.34,u*1.8))*grime;
  float seam=smoothstep(.045,.16+fp*.26,joint);
  c=(lit*(.08+.08*wet)+glint*vec3(.02,.052,.10)*(.2+1.8*puddle)+lc*pool*(.12+.33*puddle))*seam;
  c+=vec3(.043,.063,.075)*step(joint,.26)*seam*wet;
  c+=vec3(.09,.14,.16)*step(abs(u+(top?2.:0.)),.12)*step(.45,fract(s/7.))*wet;
  if(top&&u>2.3){
    float x=(mod(W_TRAIN-a+PI,TAU)-PI)*LJ_TRACK_R;
    float z=r-LJ_TRACK_R;
    float beam=exp(-abs(x)*.084-z*z*.32)*(1.-smoothstep(-2.,.6,x));
    float rail=1.-smoothstep(.044,.12+fp*.38,abs(abs(z)-.75));
    c+=vec3(.18,.22,.29)*rail*(.2+wet);
    // 以道床为镜面，在车窗中线高度取反射点。沿径向展宽模拟积水中的破碎高光。
    vec3 q=p+rd*(2.62/max(-rd.y,.09));
    float rain=noise2(vec2(s*2.,u*7.)+W_T*1.4);
    float wx=(mod(W_TRAIN-ljAz(q)+PI,TAU)-PI)*LJ_TRACK_R+(rain-.5)*1.12;
    float line=step(.2,wx)*step(wx,8.*LJ_CAR_P)*exp(-abs(length(q.xz)-LJ_TRACK_R-1.36)*.72);
    float win=smoothstep(.16,.32,fract((.5*LJ_CAR_P-mod(wx,LJ_CAR_P))/1.65+.1));
    vec3 refl=vec3(1.,.86,.62)*beam*(.4+rail)+amber*line*(.26+win);
    return c+(1.-W_EMERG)*refl*(.035+puddle*rain*3.8);
  }
  float lane=ramp?step(0.,u):clamp(floor((top?(u+2.)/.55:u)/3.15)+2.,0.,3.);
  float along,du,C,dir,spd,seed;
  wDeckCoords(info,lane,along,du,C,dir,spd,seed);
  vec2 l=wLane(along,du,C,dir,spd,seed,fp);
  vec3 lights=wLaneColor(dir)*pw;
  vec3 road=c+lights*(l.x*(.75+.36*wet)+l.y*(.085+.88*puddle));
  road+=lc*pool*glint*(.1+.9*grime);
  return W_STYLE>.5?lights*l.x+vec3(.45,.19,.08)*(.3+glint+up*.4):road;
}

// 写法说明（编译时间）：各材质分支只“登记”参数（反照率/粗糙度/湿度/自发光/一盏最近点光源/文字/车道），
// 文字采样、车道车灯、点光源、环境光在分支之后各只调用一次。
WSurf wShade(vec3 p,vec3 n,vec3 rd,float m,float fp){
  WSurf S;
  vec3 alb=vec3(.1), emi=vec3(0), lit=vec3(0);
  float rough=.8, wet=0., occ=1.;
  float r=length(p.xz);
  float aaf=1.-smoothstep(.2,1.2,fp);                     // 细节淡出（远处）
  vec2 tP=vec2(-9.), tSL=vec2(0.); float tV=0.; vec3 tE=vec3(0); vec4 tA=vec4(0.);   // 文字登记
  float lk=-1.; vec4 lI=vec4(0.); float lkG=.2;                                       // 车道登记
  vec3 LP=vec3(0.,-1e4,0.), LC=vec3(0.);                                              // 最近点光源（漫反射 + 湿面高光拖影）
  vec3 rn=vec3(0.);                                                                   // 法线扰动
  float gn=noise3(p*vec3(.23,.7,.23));
  if(m<29.5){
    // ============================== 立交（混凝土 / 沥青）
    alb=vec3(.17,.165,.16)*(.45+.75*gn)*(.85+.3*noise3(p*vec3(2.,.35,2.))*aaf);
    alb*=1.-.5*smoothstep(.5,.85,noise3(p*vec3(.8,.05,.8)))*step(abs(n.y),.6);         // 雨水流痕、污渍
    occ=mix(.35,1.,smoothstep(0.,45.,p.y));
    if(m==23.){
      // ---- 巨柱：深色石材 + 龙鳞肋 + 琥珀灯带 + 「龍脊」竖排红霓虹 + 顶部 9 叶徽标与航空红灯
      float an=atan(p.z,p.x+1e-6);
      alb=vec3(.07,.07,.075)*(.7+.5*gn); rough=.3; wet=.3;
      float band=smoothstep(.43,.5,abs(fract(p.y*.125)-.5))*step(p.y,LJ_PILLAR_H-21.);
      emi+=vec3(1.,.42,.12)*band*.9*(.5+.5*abs(sin(an*12.)));
      float sect=floor(an/(PI*.5)+.5);
      tP=vec2(.5-(an-sect*PI*.5)*LJ_PILLAR_R/9.,(p.y-72.)/9.); tSL=vec2(T_W_LONGJI); tV=1.;
      tE=vec3(1.,.06,.28)*(.85+.15*step(.08,hash11(floor(W_T*9.)+sect)));
      if(p.y>LJ_PILLAR_H-.5&&n.y>.5){                                    // 顶面：司辰 9 叶徽标（红色 LED）
        vec2 uv=p.xz/14.;
        float rr=length(uv), th=atan(uv.y,uv.x)-W_T*.05;
        float bl=step(.5,fract(th*9./TAU+rr*1.2))*step(.35,rr)*step(rr,.92);
        emi+=vec3(1.,.07,.04)*(bl*.7+smoothstep(.04,0.,abs(rr-1.))*2.5)*(.75+.25*sin(W_T*2.));
      }
      emi+=vec3(1.,.04,.02)*step(LJ_PILLAR_H-1.4,p.y)*step(.9,fract(an*16./TAU))*14.*(.35+.65*step(.5,fract(W_T*.7)));
      emi*=wPower(r,.02); tE*=wPower(r,.02);
    }else if(m==25.){ alb=vec3(.13,.065,.035); rough=.45; }
    else if(m==26.){
      // ---- 锈铁牌：第十层 · 1997年停建（两行字）
      alb=mix(vec3(.2,.09,.04),vec3(.36,.18,.07),noise3(p*9.)); rough=.75;
      float a=ljAz(p); float da=mod(a-LJ_B10_A0+PI,TAU)-PI; float al=(da-LJ_B10_SPAN)*r+.1*LJ_B10_SPAN*r;
      vec2 sp=vec2(al+.6,p.y-ljB10C(.9).y-.62);
      bool row2=sp.y<-.05;
      tP=row2?sp/.15+vec2(-.3,1.4):sp/.26+vec2(0.,-.15); tSL=row2?vec2(T_W_B10B):vec2(T_W_B10);
      tA=vec4(vec3(.75,.72,.6)*.6,.6+.4*noise3(p*30.));
    }else{
      vec4 inf=ljInfo(p);
      bool b10=inf.w>1.5, ramp=inf.w>.5&&!b10, top9=!ramp&&!b10&&inf.x>7.5;
      float hw=ramp?LJ_RAMP_HW:(b10?5.:(top9?10.5:LJ_HW));
      float uc=top9?4.:0.;
      float s=inf.y, u=inf.z;
      float deckY=ramp?ljRampH(r):(b10?p.y:ljRingH(inf.x));
      // 最近一盏灯（环：琥珀钠灯；匝道：冷白水银灯；断桥：无灯）
      vec2 ln=wLampNear(s,hw,ramp?16.:0.);
      float a=ljAz(p);
      if(ramp){
        vec3 T=normalize(vec3(cos(a),0.,sin(a))), Lt=vec3(-T.z,0.,T.x);
        LP=vec3(p.x,0.,p.z)-T*ln.x-Lt*u; LP.y=ljRampH(length(LP.xz))+8.8;
        LC=vec3(.6,.78,1.)*80.;
      }else if(!b10){
        float R=ljRingR(inf.x);
        LP=ljPolar((s-ln.x)/R,R+uc+ln.y,deckY+8.8);
        LC=vec3(1.,.42,.11)*120.;
      }
      LC*=b10?0.:wPower(r,fract((s-ln.x)*.011+inf.x*.3));
      if(top9&&u>1.6&&p.y>deckY+.6){
        // ---- 银河线廊道：顶板/侧墙（混凝土 + 雨水流痕），顶板天窗在列车经过时透出暖光
        float ax=(mod(W_TRAIN-a+PI,TAU)-PI)*LJ_TRACK_R;
        float slit=smoothstep(.6+fp,.4,abs(fract(s/7.)-.5)*7.)*step(abs(u-8.5),4.)*step(.5,n.y);
        emi+=vec3(1.,.58,.25)*slit*step(-2.,ax)*step(ax,8.*LJ_CAR_P+2.)*2.2*(1.-W_EMERG);
        alb=mix(alb,vec3(.03),slit*.8); wet=.3*step(.5,n.y); rough=.5;
      }else if(n.y>.8&&abs(u-uc)<hw-.42&&p.y>deckY-.3){
        // ---- 湿沥青桥面：车道线、轮迹、伸缩缝、补丁、积水
        float asph=.03*(.7+.5*noise2(p.xz*.6))*(.9+.2*noise2(p.xz*5.)*aaf);
        alb=vec3(asph,asph*.97,asph*.95);
        float aal=.08+fp*.5;
        bool bed=top9&&u>2.3;
        vec2 rut=abs(abs(u)-3.15)-vec2(2.4,.8);
        float ruts=dot(exp(-rut*rut*3.),vec2(1.));
        float puddle=smoothstep(.5,.72,noise2(p.xz*.09+inf.x*3.)*.65+noise2(p.xz*.6)*.35);
        if(bed){
          // 第 9 层银河线道床：碎石 + 枕木 + 钢轨
          alb=vec3(.06,.055,.05)*(.6+.8*noise2(p.xz*4.));
          float sl=smoothstep(.5,.56,fract(s/.65))*smoothstep(1.,.94,fract(s/.65))*aaf;
          alb=mix(alb,vec3(.04,.033,.028),sl*step(abs(u-10.5),1.4));
          float rail=smoothstep(.06+fp*.4,0.,abs(abs(u-10.5)-.75)-.04);
          alb=mix(alb,vec3(.4),rail); rough=mix(.6,.1,rail); wet=.4+.5*max(rail,puddle);
        }else{
          float lane=0.;
          if(!b10){
            float dash=smoothstep(.42,.48,fract(s/7.))*smoothstep(.98,.92,fract(s/7.));
            float uu=top9?u+2.:u;
            lane=max(smoothstep(aal,0.,abs(abs(uu)-3.15)-.06)*dash,smoothstep(aal,0.,abs(uu)-.07)*(ramp?dash:1.));
            lane*=1.-smoothstep(.3,2.,fp)*.7;
            lk=ramp?1.:0.; lI=inf;
          }else{
            alb*=.75+.55*noise2(p.xz*1.3);
            alb=mix(alb,vec3(.04,.055,.03),smoothstep(.5,.8,noise2(p.xz*.9))*.7);          // 断桥：苔藓
          }
          alb=mix(alb,vec3(.45,.43,.38)*(.7+.3*noise2(p.xz*9.)),lane*.7);
          alb=mix(alb,vec3(.01),smoothstep(.25+fp,0.,abs(fract(s/30.)-.5)*30.-.08)*.8);     // 伸缩缝
          alb*=1.+step(.7,hash12(floor(vec2(s/6.,u/3.)+inf.x*13.)))*.3*(noise2(p.xz*2.)-.3);
          wet=mix(.55,1.,max(puddle,ruts*.45));
          rough=mix(.3,.03,max(puddle,ruts*.5));
        }
        if(fp<.4){ vec2 g=vec2(noise2(p.xz*2.7+W_T*5.),noise2(p.xz*2.7-W_T*5.+17.))-.5; rn=vec3(g.x,0.,g.y)*.18*(1.-fp/.4); }   // 雨点涟漪
        // 列车车窗在第 9 层上的暖色光带 + 车头灯照亮前方道床
        if(top9){
          vec4 TL=wTrainLocal(p);
          float ax=(mod(W_TRAIN-a+PI,TAU)-PI)*LJ_TRACK_R;
          lit+=vec3(1.,.55,.22)*step(-1.,ax)*step(ax,8.*LJ_CAR_P)*2.4/(1.+TL.z*TL.z*.25)*(1.-W_EMERG);
          lit+=vec3(1.,.93,.82)*step(ax,0.)*exp(ax*.03)*exp(-TL.z*TL.z*.15)*5.*(1.-W_EMERG*.7);
          if(ax<0.&&ax>-260.){ LP=ljPolar(W_TRAIN+.4/LJ_TRACK_R,LJ_TRACK_R,LJ_TRACK_Y+1.5); LC=vec3(1.,.93,.82)*900.*(1.-W_EMERG*.7); }   // 车头灯成为最近点光源（湿道床上的长倒影）
        }
      }else{
        // ---- 护栏、侧面、梁底：梁底被下方街灯染暖
        alb*=mix(.8,1.25,step(.8,n.y));
        lit+=vec3(.16,.08,.04)*(.3+step(n.y,-.5))*exp(-p.y*.03);
      }
    }
  }else if(m<35.5){
    vec2 id=floor((p.xz-n.xz*.2)/WC_CELL);
    vec2 c=(id+.5)*WC_CELL;
    vec2 q=p.xz-c;
    if(m==30.){
      // ============================== 地面：湿沥青街道、人行道、积水、街道车流、路灯、店面霓虹溢光
      alb=vec3(.03)*(.7+.6*noise2(p.xz*.45))*(.85+.3*noise2(p.xz*5.)*aaf);
      float puddle=smoothstep(.45,.68,noise2(p.xz*.07)*.6+noise2(p.xz*.55)*.4);
      wet=mix(.6,1.,puddle); rough=mix(.25,.03,puddle);
      vec2 dd=WC_CELL*.5-abs(q);                                           // 到街道中心线距离
      float sd=min(dd.x,dd.y);
      if(r>WC_R0-25.){
        alb=mix(alb,vec3(.38,.34,.26),smoothstep(.08+fp*.4,0.,sd-.06)*step(.5,fract((p.x+p.z)*.15))*aaf*.5);
        alb=mix(alb,vec3(.055,.053,.05),step(sd,WC_ST*.5)*step(WC_ST*.5-2.2,sd)*.6);   // 人行道
        bool hx=dd.y<dd.x;                                                  // 沿 x 的街
        float al=hx?p.x:p.z;
        float ka=floor(al/22.+.5)*22.;
        vec2 sq=sign(q);
        vec2 lp2=hx?vec2(ka,c.y+sq.y*(WC_CELL*.5-4.4)):vec2(c.x+sq.x*(WC_CELL*.5-4.4),ka);
        LP=vec3(lp2.x,7.,lp2.y); LC=vec3(1.,.45,.13)*70.;
        WB b=wcBld(id);
        if(b.ok>.5){                                                        // 店面霓虹/橱窗在湿地上的溢光
          vec2 qa=abs(p.xz-b.A.xy)-b.A.zw;
          lit+=(wNeonCol(b.h.y)*1.2+vec3(1.,.55,.25)*.5)*exp(-max(max(qa.x,qa.y),0.)*.45)*(.25+.6*b.h.z)*wPower(r,b.h.x);
        }
        lk=2.; lI=vec4(dd,id); lkG=.3;
      }else{
        // 立交空地：桥下广场 + 地面环路 r≈228 + 桥下阴影
        float fi=(r-LJ_R0)/LJ_DR; float under=step(abs(fi-floor(fi+.5))*LJ_DR,LJ_HW+1.)*step(LJ_R0-LJ_HW,r)*step(r,LJ_R8+15.);
        occ=mix(1.,.3,under);
        float ru=r-228.;
        lit+=vec3(1.,.45,.14)*.45*(.4+.6*noise2(p.xz*.05))*(1.-under*.6)+vec3(.45,.65,1.)*.2*exp(-abs(ru)*.3);
        if(abs(ru)<7.){ lk=3.; lI=vec4(ru,0.,0.,0.); lkG=.3; }
      }
      lit*=wPower(r,.3);
      if(fp<.3){ vec2 g=vec2(noise2(p.xz*3.1+W_T*6.),noise2(p.xz*3.1-W_T*6.+17.))-.5; rn=vec3(g.x,0.,g.y)*.25*puddle*(1.-fp/.3); }
    }else{
      // ============================== 楼：立面窗光、竖排霓虹灯箱、店面灯带；屋顶设备、积水、航空障碍灯
      WB b=wcBld(id);
      bool inB=all(lessThan(abs(p.xz-b.B.xy),b.B.zw+.3))&&p.y<b.hB+.3;
      vec4 bx=inB?b.B:b.A; float H=inB?b.hB:b.hA;
      vec4 bh=inB?fract(b.h*1.618+.31):b.h;
      vec2 q2=p.xz-bx.xy;
      float glass=step(.72,bh.z);
      alb=mix(vec3(.07,.066,.065),vec3(.025,.03,.04),glass)*(.45+.8*gn)*(.8+.4*noise3(p*vec3(1.2,.25,1.2))*aaf);
      rough=mix(.75,.12,glass);
      occ=mix(.45,1.,smoothstep(0.,80.,p.y));
      float pwb=wPower(r,bh.x);
      if(abs(n.y)<.6){
        bool nx=abs(n.x)>.5;
        float sg=nx?-sign(n.x):sign(n.z);
        float fu=(nx?p.z:p.x)*sg;
        float hwid=nx?bx.w:bx.z;
        float fc=(nx?q2.y:q2.x)*sg;                                          // 立面中心为 0
        vec3 win=wWindows(vec2(fu,p.y),bh,fp)*step(7.5,p.y);
        float fh=hash12(vec2((nx?(n.x>0.?1.:2.):(n.z>0.?3.:4.))*17.3+bh.x*91.,bh.y*57.));
        alb*=1.-.3*smoothstep(.8,.95,fract(p.y/3.3))*aaf;                   // 楼层线
        // 竖排霓虹灯箱（朝立交的立面更多）
        vec3 nc=wNeonCol(fract(fh*41.));
        float flick=step(.04,hash11(floor(W_T*12.)+fh*91.))*pwb;
        if(p.y>7.5){
          if(fract(fh*3.7)>(dot(n.xz,-p.xz/max(r,1.))>.3?.5:.88)){
            float ch=mix(2.6,4.4,fract(fh*11.));
            float sx=(fract(fh*5.3)>.5?1.:-1.)*(hwid-ch*.5-1.);
            vec2 sl=wSignSel(fract(fh*29.));
            float y0=10.+fract(fh*17.)*min(max(H*.45-ch*sl.y-10.,0.),40.);
            vec2 sp=vec2(fc-sx+ch*.5,p.y-y0);
            float vh=ch*sl.y;
            if(sp.x>-.4&&sp.x<ch+.4&&sp.y>-.4&&sp.y<vh+.4){
              emi+=nc*(smoothstep(.1+fp,0.,abs(min(min(sp.x+.3,ch+.3-sp.x),min(sp.y+.3,vh+.3-sp.y))))*1.6+.05)*flick;
              alb=vec3(.012); win*=0.;
              tP=vec2(sp.x/ch,sp.y/ch-sl.y); tSL=sl; tV=1.; tE=nc*flick;
            }
          }
        }else{
          float shop=step(.25,fract(fh*7.3));                                // 楼脚：横排店招 + 橱窗
          tP=vec2(fc+hwid*.6,p.y-4.8)/1.4; tSL=wSignSel(fract(fh*53.)); tE=nc*shop*pwb;
          emi+=mix(vec3(1.,.6,.3),nc,.35)*step(.6,p.y)*step(p.y,3.8)*step(.3,fract(fu/5.))*shop*.8*pwb;
        }
        emi+=win*wPower(r,fract(bh.x*7.+floor(p.y/30.)*.13));
        lit+=(vec3(1.,.48,.2)*.3+wNeonCol(bh.y)*.25)*exp(-p.y*.06)*pwb;       // 街面暖光 + 霓虹上照
        if(glass>.5){ wet=.5; rough=.1; }
      }else{
        // 屋顶：混凝土 + 积水 + 设备 + 女儿墙 + 航空障碍灯
        vec2 e2=bx.zw-abs(q2); float ed=min(e2.x,e2.y);
        alb=vec3(.05,.048,.05)*(.5+.9*noise2(p.xz*.35))*(.8+.4*noise2(p.xz*3.)*aaf);
        alb*=1.+.6*smoothstep(1.+fp,.3,ed);
        float pud=smoothstep(.58,.74,noise2(p.xz*.22+bh.xy*9.));
        wet=pud*.8; rough=mix(.65,.06,pud);
        vec2 rq=fract(p.xz/4.)-.5, ri=floor(p.xz/4.);
        float rm=max(abs(rq.x),abs(rq.y));
        float unit=step(.62,hash12(ri+bh.xy*7.))*step(2.5,ed);
        alb=mix(alb,vec3(.1,.1,.105)*(.7+.6*hash12(ri*1.7)),unit*smoothstep(.42,.3,rm)*aaf);
        alb*=1.-.6*unit*smoothstep(.3,.45,rm)*step(rm,.5)*aaf;
        emi+=vec3(1.,.7,.45)*step(.97,hash12(ri+bh.yz*3.))*smoothstep(.42,.3,rm)*(1.-unit)*.6*pwb;
        if(H>70.&&bh.y>.55){                                                // 航空障碍灯（少数高楼四角，闪烁）
          vec2 cq=abs(q2)-bx.zw+1.;
          float ss=.3+fp*fp;
          emi+=vec3(1.,.04,.02)*exp(-dot(cq,cq)/(2.*ss))*.3/ss*14.*step(.45,fract(W_T*.75+bh.x))*pwb;
        }
        lit+=vec3(1.,.5,.22)*.04;
      }
    }
  }else{
    // ============================== 银河线列车：米白车身 + 橙色腰带 + 暖色窗带
    vec4 L=wTrainLocal(p); vec3 q=L.xyz; float k=L.w; float hx=LJ_CAR_L*.5;
    float side=1.-step(.7,abs(n.y));
    alb=vec3(.55,.51,.43)*(.7+.4*noise3(p*vec3(.5,2.,.5)));
    alb*=1.-.35*smoothstep(.45,.85,noise3(p*vec3(.3,1.4,.3)+5.));
    rough=.35; wet=.35;
    float stripe=smoothstep(.02,0.,abs(q.y-1.75)-.16)+smoothstep(.02,0.,abs(q.y-3.42)-.05)*.7;
    alb=mix(alb,vec3(.75,.28,.05),stripe*side);
    float win=step(abs(q.y-2.62),.48)*step(abs(q.x),hx-.9)*side;
    float door=step(abs(abs(q.x)-4.7),.62);
    float pw=1.-W_EMERG;
    if(win>.5){
      emi+=vec3(1.,.6,.28)*(3.+.6*sin(q.x*.7+k))*smoothstep(.12,.18,fract(q.x/1.65+.1))*(1.-door*.8)*step(.04,hash11(floor(W_T*14.)+k*7.))*pw;
      alb=vec3(.02); rough=.05; wet=.6;
      emi+=vec3(1.,.42,.08)*W_EMERG*6.*step(.82,fract(q.x/2.3))*step(abs(q.y-2.85),.16);   // 应急灯：稀疏琥珀点
    }
    alb*=1.-door*.45*step(abs(q.y-2.2),1.25)*side;
    if(n.y>.6){ alb=vec3(.09,.09,.1)*(.8+.3*noise3(p*2.)); rough=.3; wet=.5; }
    if(k<.5&&q.x>hx-1.){
      float ws=step(abs(q.y-2.95),.42)*step(abs(q.z),1.2);              // 车头风挡 + 前灯 + 线路牌
      alb=mix(alb,vec3(.01),ws); rough=mix(rough,.05,ws);
      emi+=vec3(1.,.95,.85)*40.*smoothstep(.28,.16,length(vec2(abs(q.z)-.85,q.y-1.5)))*(1.-W_EMERG*.6);
      tP=vec2(q.z+.75,q.y-3.5)/.3; tSL=vec2(T_W_GINGA); tE=vec3(1.,.55,.1)*pw;
    }
    if(k>6.5&&q.x<-hx+1.) emi+=vec3(1.,.04,.02)*16.*smoothstep(.24,.14,length(vec2(abs(q.z)-.85,q.y-1.5)));
    if(m==42.){ alb=vec3(.07,.07,.075); rough=.35; }
    if(m==43.){
      alb=vec3(.045,.045,.055); rough=.3;
      emi+=vec3(1.,.05,.03)*step(.85,fract(q.x*3.))*step(abs(q.y-4.6),.05)*8.*(.5+.5*step(.5,fract(W_T*2.+q.x)));
    }
    lit+=vec3(1.,.55,.25)*.15+vec3(1.,.45,.13)*.35*sat(n.y);
  }
  // ---- 延迟：文字（一个调用点）
  if(tSL.y>0.){
    vec2 g=wGlyphAt(tP,tSL,tV);
    emi+=tE*(g.x*6.+g.y*1.3);
    alb=mix(alb,tA.rgb,g.x*tA.w);
  }
  // ---- 延迟：车道车灯（一个调用点）
  if(lk>=0.){ vec3 spl; emi+=wLanes(lk,lI,p,fp,spl); lit+=spl*lkG; }
  // ---- 光照合成：环境 + 司辰之眼 + 局部光 + 最近点光源（漫反射 + 湿面高光拖影）
  S.rn=(n+rn)/max(length(n+rn),1e-6);
  vec3 amb=wAmbient(p,n,occ);
  vec3 eye=wEyeLight(p,n);
  vec3 l=LP-p; float d2=dot(l,l)+1.; l*=inversesqrt(d2);
  vec3 Li=LC/d2;
  vec3 col=alb*(amb+lit+eye+Li*sat(dot(n,l)));
  float sh=2./(rough*rough+.004);
  vec3 hv=(l-rd)/max(length(l-rd),1e-6);
  col+=Li*pow(max(dot(S.rn,hv),1e-6),min(sh,800.))*(sh+8.)*.04*mix(.04,1.,wet)*fresnel(S.rn,rd,.04)*2.;
  col+=fresnel(n,rd,.04)*(1.-rough)*.3*wSkyGrad(reflect(rd,n));
  col+=emi;
  S.refl=wet*fresnel(S.rn,rd,.03)*(1.-rough*.6);
  S.col=col;
  if(W_STYLE>.5){                                     // 芯片换皮（S10）：同一几何，金属材质（镜头可再覆盖）
    float cu=step(m,29.5);
    vec3 ma=mix(vec3(.55,.56,.6),vec3(.95,.55,.3),cu);
    S.col=ma*(amb*.5+vec3(.15,.18,.25)*sat(n.y))+emi*vec3(.4,1.,1.)+fresnel(n,rd,.04)*vec3(.6,.7,.9);
    S.refl=.35*cu; S.rn=n;
  }
  return S;
}

// ================================================================ 解析发光体
// 司辰之眼 9 叶光圈全息（2D）。uv∈[-1,1]²（单位圆=外环）；prm=vec4(开合0..1, 故障撕裂0..1, CRT关机0..1, 亮度)。返回 HDR 红色自发光
vec3 wEyeTex(vec2 uv,vec4 prm,float t){
  float crt=prm.z;
  float sy=mix(1.,.012,smoothstep(0.,.55,crt)), sx=mix(1.,.02,smoothstep(.55,.85,crt));
  vec2 q=uv/vec2(sx,sy);
  float boost=1.+5.*smoothstep(.2,.85,crt);
  float alive=1.-smoothstep(.85,.97,crt);
  float gl=prm.y;
  float band=floor(q.y*11.+floor(t*17.)*3.)+20000.;
  q.x+=(wHash(band+600.,floor(t*23.)+50.)-.5)*gl*.7*step(.55,wHash(band+900.,floor(t*11.)+70.));
  if(gl>.25){ float px=mix(160.,18.,sat((gl-.25)*1.4)); q=(floor(q*px)+.5)/px; }
  float r=length(q), th=atan(q.y,q.x+1e-7);
  vec3 R=vec3(1.,.1,.045);
  vec3 col=vec3(0);
  float e1=(r-1.)*55., e2=(r-.935)*110.;
  col+=R*(exp(-e1*e1)*2.2+exp(-e2*e2)*1.);
  col+=R*step(.6,fract(th*90./TAU+t*.02))*smoothstep(.012,.0,abs(r-.965))*1.6;
  col+=R*step(.25,fract(th*9./TAU-t*.04))*smoothstep(.01,0.,abs(r-.885))*1.8;
  float ap=mix(.07,.56,prm.x);
  float sec=TAU/9.;
  float thb=th-(prm.x*1.1+t*.03);
  float fs=mod(thb,sec)-sec*.5;
  float poly=r*cos(fs)/cos(sec*.5);
  float fe=mod(thb-(r-ap)*2.4,sec);
  float edge=smoothstep(.022,0.,min(fe,sec-fe)*r);
  float inB=step(ap,poly)*smoothstep(.86,.84,r);
  float shade=fe/sec;
  col+=inB*R*(.18+.6*shade*shade)+inB*edge*R*2.6;
  col+=R*smoothstep(.015,0.,abs(poly-ap))*step(r,.86)*3.;
  float pup=1.-step(ap,poly);
  col+=pup*R*(exp(-r*r/(ap*ap+1e-4)*2.5)*1.2+exp(-r*r*900.)*6.);
  col*=.8+.2*sin(q.y*260.+t*30.);
  col*=step(r,1.06)*(.92+.08*sin(t*47.));
  return col*prm.w*boost*alive;
}
// 竖直全息平面求交：返回 vec3(局部u, 局部v, 距离)；距离<0 表示不命中
vec3 wHoloHit(vec3 ro,vec3 rd,vec3 C,vec3 N){
  float dn=dot(rd,N); if(abs(dn)<1e-4) return vec3(0,0,-1);
  float t=dot(C-ro,N)/dn; if(t<0.) return vec3(0,0,-1);
  vec3 h=ro+rd*t-C; vec3 Rv=normalize(vec3(N.z,0.,-N.x));
  return vec3(dot(h,Rv),h.y,t);
}
vec3 wEye(vec3 ro,vec3 rd,float depth){
  vec3 hh=wHoloHit(ro,rd,W_EYE_C,W_EYE_N);
  if(hh.z<0.||hh.z>depth) return vec3(0);
  vec2 uv=hh.xy/W_EYE_RAD;
  if(abs(uv.x)>1.3||uv.y<-1.65||uv.y>1.1) return vec3(0);
  vec3 c=wEyeTex(uv,W_EYE,W_T);
  vec2 tp=(uv-vec2(-.99,-1.285))/.22;    // 紧贴眼下缘，避开断桥的投影
  vec2 g=wTxt(tp,vec2(T_W_SLOGAN));
  c+=vec3(1.,.16,.09)*(g.x*3.+g.y*.8)*W_EYE.w*(1.-smoothstep(0.,.3,W_EYE.z))*(.85+.15*sin(tp.y*20.+W_T*9.));
  return c*wFogT(ro,rd,hh.z)*sat(abs(dot(rd,W_EYE_N))*3.);
}
// 鹈鹕快递全息广告：卡通鹈鹕张嘴吞下包裹 + 「鹈鹕快递 · 喉囊即达」
vec3 wAdTex(vec2 uv,float t){
  vec3 C1=vec3(.2,.95,1.), C2=vec3(1.,.2,.6), C3=vec3(1.,.62,.15);
  vec3 col=vec3(0);
  vec2 a=abs(uv);
  col+=C1*smoothstep(.012,0.,abs(max(a.x-.98,a.y-.95)))*1.4;
  float cyc=fract(t/2.6);
  vec2 hp=(uv-vec2(-.62,.12))*vec2(1.,2.);
  float head=length(hp)-.2;
  float open=smoothstep(.35,.55,cyc)*smoothstep(.95,.75,cyc);
  vec2 bp=hp-vec2(.17,-.02);
  float upper=max(abs(bp.y+bp.x*.12)-.045+bp.x*.08,max(-bp.x,bp.x-.55));
  vec2 lp2=bp; lp2.y+=lp2.x*open*.7;
  float pouch=max(length((lp2-vec2(.26,-.1))*vec2(1.,1.6-open*.6))-.2-open*.08,lp2.y);
  pouch=max(pouch,max(-lp2.x,lp2.x-.55));
  float pel=min(min(head,upper),pouch);
  col+=C1*smoothstep(.02,0.,abs(pel))*2.2+C1*.15*step(pel,0.);
  col+=C1*3.*smoothstep(.03,.0,length(hp-vec2(.06,.08)));
  float px=mix(.28,-.27,smoothstep(.1,.6,cyc)); float py=.0+.055*sin(cyc*PI);
  vec2 bq=uv-vec2(px,py); float box=max(abs(bq.x),abs(bq.y)*1.6)-.06;
  col+=C3*(smoothstep(.012,0.,abs(box))*2.5+step(box,0.)*.35)*step(cyc,.62);
  bool row2=uv.y<0.;
  vec2 g=wTxt((uv-vec2(.07,row2?-.49:.09))/vec2(.22,.42),row2?vec2(T_W_PELEX2):vec2(T_W_PELEX));
  col+=(row2?C1:C2)*(g.x*3.3+g.y*.8);
  col*=.75+.25*sin(uv.y*140.-t*12.);
  return col*(.85+.15*step(.15,hash11(floor(t*10.))))*step(a.x,1.)*step(a.y,1.);
}
vec3 wAd(vec3 ro,vec3 rd,float depth){
  vec3 hh=wHoloHit(ro,rd,W_AD_C,W_AD_N);
  if(hh.z<0.||hh.z>depth) return vec3(0);
  vec2 uv=hh.xy/W_AD_SZ;
  if(abs(uv.x)>1.05||abs(uv.y)>1.05) return vec3(0);
  return wAdTex(uv,W_T+1.15)*wFogT(ro,rd,hh.z)*wPower(length(W_AD_C.xz),.4)*sat(abs(dot(rd,W_AD_N))*3.);
}
// 探照灯柱（雨雾中的体积光，解析）：巨柱顶 2 盏 + 远处楼顶 2 盏
vec3 wBeams(vec3 ro,vec3 rd,float depth){
  vec3 acc=vec3(0);
  if(W_OUTR>=0.) return acc;
  for(int i=ZERO;i<4;i++){
    float fi=float(i);
    vec3 O=i<2?vec3(fi<.5?9.:-9.,LJ_PILLAR_H+2.,0.):(i==2?vec3(-470.,175.,-330.):vec3(450.,190.,380.));
    float az=W_T*(i==1?-.11:.09)+fi*2.1, tilt=.62+.17*sin(W_T*.19+fi*1.7);
    vec3 D=vec3(cos(az)*sin(tilt),cos(tilt),sin(az)*sin(tilt));
    float len=1100.;
    float s,tr; float d=raySeg(ro,rd,O,O+D*len,s,tr);
    float w=1.+s*len*.04;
    float sn=max(sqrt(max(1.-dot(rd,D)*dot(rd,D),0.)),.25);
    float g=exp(-d*d/(w*w))*exp(-s*3.5)*(w/sn)*.035;
    g*=.5+.8*noise2(vec2(s*len*.03-W_T*1.3,fi*7.));
    acc+=vec3(.6,.72,1.)*g*step(tr,depth)*wFogT(ro,rd,tr);
    float tc=dot(O-ro,rd); vec3 qq=ro+rd*tc-O;                          // 灯头
    acc+=vec3(.8,.9,1.)*.6/(dot(qq,qq)*.4+.5)*step(tc,depth+2.)*step(0.,tc)*sat(dot(-rd,D)*2.+.3);
  }
  return acc;
}
// 列车前灯辉光（给变形光晕用的强点光源）
vec3 wTrainGlow(vec3 ro,vec3 rd,float depth){
  float a=W_TRAIN-.08/LJ_TRACK_R;
  vec3 tang=vec3(-sin(W_TRAIN),0.,cos(W_TRAIN));
  vec3 c=vec3(0);
  for(int k=ZERO;k<2;k++){
    vec3 P=ljPolar(a,LJ_TRACK_R+(k==0?-.8:.8),LJ_TRACK_Y+1.56);
    float tr=dot(P-ro,rd); if(tr<0.||tr>depth+1.5) continue;
    vec3 q=ro+rd*tr-P;
    float fp=W_PIX*tr, sz=.1+fp*.8;
    float face=sat(dot(-rd,tang)*.75+.32);
    c+=vec3(1.,.95,.88)*(sz*sz/(dot(q,q)+sz*sz))*(.3/(sz*sz+.3))*face*face*wFogT(ro,rd,tr);
  }
  return c*12.*(1.-W_EMERG*.6);
}
// 钠灯灯头辉光：每层环灯杆顶（离桥面 8.8m），水平面求交找最近灯，按真实射线距离出辉光（远处按足迹变大、变暗）
vec3 wLampGlow(vec3 ro,vec3 rd,float depth){
  vec3 acc=vec3(0);
  if(abs(rd.y)<1e-3) return acc;
  for(int i=ZERO;i<9;i++){
    float fi=float(i), H=ljRingH(fi)+8.8, R=ljRingR(fi), hw=fi>7.5?10.5:LJ_HW, uc=fi>7.5?4.:0.;
    float t=(H-ro.y)/rd.y; if(t<0.||t>depth+20.) continue;
    vec3 q=ro+rd*t; float rq=length(q.xz);
    if(abs(rq-R-uc)>hw+3.) continue;
    float a=ljAz(q); float ap=a<0.?a+TAU:a;
    vec2 ln=wLampNear(ap*R,hw,0.);
    float la=(ap*R-ln.x)/R;
    vec3 L=ljPolar(la,R+uc+ln.y,H);
    vec3 w=L-ro; float tl=dot(w,rd); if(tl>depth+.5) continue;
    vec3 dv=w-rd*tl;
    float fp=W_PIX*tl, sz=.16+fp*.7;
    acc+=vec3(1.,.48,.15)*sz*sz/(dot(dv,dv)+sz*sz)*(.05/(sz*sz+.05))*9.*wPower(length(L.xz),fract((ap*R-ln.x)*.011+fi*.3))*wFogT(ro,rd,tl);
  }
  return acc*(1.-W_STYLE);
}
vec3 wGlows(vec3 ro,vec3 rd,float depth){
  return wEye(ro,rd,depth)+wAd(ro,rd,depth)+wBeams(ro,rd,depth)+wTrainGlow(ro,rd,depth)+wLampGlow(ro,rd,depth);
}
// 两层低空雾片（高空俯拍穿云用）：对 col 做 alpha 合成
vec3 wMist(vec3 col,vec3 ro,vec3 rd,float depth){
  for(int i=ZERO;i<2;i++){
    float y=i==0?305.:215.;
    if(abs(rd.y)<1e-4) continue;
    float t=(y-ro.y)/rd.y; if(t<0.||t>depth) continue;
    vec2 xz=ro.xz+rd.xz*t;
    float f=wCloud(xz*(i==0?.0042:.0058)+vec2(W_T*.012,-W_T*.008)+float(i)*7.);
    float a=smoothstep(.45,.87,f)*.58*smoothstep(6.,80.,t)*(1.-smoothstep(1200.,2500.,t));
    vec3 mc=mix(vec3(.01,.038,.083),vec3(.21,.084,.024),smoothstep(145.,370.,length(xz)))*(.6+.6*f);
    mc+=W_FLASH*vec3(.9,.95,1.2)*(.4+.6*f);
    vec3 de=vec3(xz.x,y,xz.y)-W_EYE_C;
    mc+=vec3(1.,.06,.03)*.3*exp(-dot(de,de)*.00003)*W_EYE.w*(1.-W_EYE.z);
    col=mix(col,mc,a);
  }
  return col;
}
// 3D 雨丝：相机附近 3 层（约 3.5/8/18m），每层按水平网格放竖直雨丝段，射线-线段最近距离解析出亮度。返回覆盖度（0..~1）
float wRain(vec3 ro,vec3 rd,float depth){
  float acc=0.;
  vec3 wdir=normalize(vec3(.12,-1.,.05));
  for(int k=ZERO;k<3;k++){
    float fk=float(k), D=3.5*pow(max(2.25,1e-6),fk);
    if(D>depth) break;
    float cell=.7*pow(max(1.9,1e-6),fk);
    vec3 P=ro+rd*D;
    vec2 id=floor(P.xz/cell);
    vec3 h=hash33(vec3(id,fk*17.+3.));
    float L=.7+.5*fk;
    float per=L*2.2+h.z*2.;
    float ph=P.y+W_T*9.+h.z*per*7.;
    float yc=P.y-mod(ph,per)+per*.5;
    vec3 c=vec3((id.x+.15+.7*h.x)*cell,yc,(id.y+.15+.7*h.y)*cell);
    float s,tr; float d=raySeg(ro,rd,c-wdir*L*.5,c+wdir*L*.5,s,tr);
    float w=max(.006,W_PIX*tr*.7);
    acc+=smoothstep(w,0.,d)*(.006/w)*step(.3,h.z)*smoothstep(0.,.15,s)*smoothstep(1.,.85,s);
  }
  return acc;
}
