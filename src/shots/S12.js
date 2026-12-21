/* =====================================================================
   S12「旧港」 10s —— 终点站露天站台，85mm 中近景，他坐在车门边；6s 起焦点越过他落到对岸，
   漆黑的城市窗灯按笔画顺序拼出那只扁平鹈鹕。
   共享数据（定义在 S01.js 顶部，构建时必须带上 S01）：
     D_SKY        —— 2D 天际线 dsLayer/dsWin（与 S01 雨滴里那座倒置城市是同一个函数）
     flatPelLitJS —— 用 S08 的同一组 FLATPEL 笔画给窗格编码，着色器采样点亮时刻。
   世界坐标（米）：站台面 y=0；车厢地板（门槛）y=1.0；车厢侧墙外表面 z=0，车厢在 z>0；车尾端 x=-1.25；
   车尾之外是旧港海湾（海面 y=-2.2），对岸 1.1km 是澜港天际线。
   ===================================================================== */
const S12 = (() => {
  const H = [0, 2.0, -.12];                                    // 他的头部附近（构图参考点）
  const D0 = vnorm([-.87, 0, .49]);
  const R0 = vnorm(vcross(D0, [0, 1, 0]));
  const DIST = 6.82;
  const POS0 = vadd(vsub(H, vmul(D0, DIST)), [0, -.76, 0]);    // 相机比他的眼睛略低
  // 他落在左三分线；略仰，地平线落在画面下三分之一（给对岸的拼画留出天空）
  const DIRC = vnorm(vadd(vadd(D0, vmul(R0, .1)), [0, .048, 0]));
  const AZC = atan2(DIRC[0], DIRC[2]);
  const T_DRAW0 = 6.35, T_DRAW1 = 8.75, T_RED = 9.4;
  function cam(t) {
    const pos = vadd(POS0, shake(t, .0014, .62, 12));
    return { pos, tar: vadd(pos, vmul(DIRC, 10)), lens: 85, roll: 0 };
  }
  // 右翼摘帽，左翼按住义眼。
  const hatLift = t => sstep(1.5, 1.98, t), hatAway = t => sstep(1.89, 2.99, t);
  /* ---- 窗灯拼画：每个窗格被点亮的时刻（与 S08 同一组 FLATPEL 图元/笔画顺序，flatPelLitJS 见 S01.js）
     对岸天际线在着色器里程序化生成；这里用一张 64×52 的纹理存点亮时刻，静止笔画只计算一次。
     窗格网格、偏移与 GLSL 完全一致：近层窗格 id = floor((q + WOFF) / DS_WIN)，DS_WIN = (3.2, 3.6)，WOFF = (1.6, 0)。 */
  const FPS = .42, FPO = [128, 12.5 + 68 * .42], FP_HW = 4.45, WX = 3.2, WY = 3.6, WOX = 1.6;
  const CW = 64, CH = 52, C0 = floor((FPO[0] - 214 * FPS + WOX) / WX);
  const eyeQ = [FPO[0] + FLATPEL.eye[0] * FPS, FPO[1] - FLATPEL.eye[1] * FPS];
  const eyeId = [floor((eyeQ[0] + WOX) / WX), floor(eyeQ[1] / WY)];
  const buf = new Uint8Array(CW * CH * 4);
  const fixed = FLATPEL.prims.filter(q => q.k !== 'leg' && q.k !== 'spokes');
  const moving = FLATPEL.prims.filter(q => q.k === 'leg' || q.k === 'spokes');
  const base = new Uint8Array(CW * CH);
  let tex = null, lastFrame = -1;
  const encode = lt => lt < 1.5 ? Math.round(clamp(lt) * 170) : 255;
  function fill(frame) {
    const crank = -.6 - frame / 12 * 1.15;
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
      const gx = C0 + i, x = ((gx + .5) * WX - WOX - FPO[0]) / FPS, y = (FPO[1] - (j + .5) * WY) / FPS;
      const pixel = j * CW + i, k = pixel * 4;
      if (lastFrame < 0) {
        base[pixel] = encode(flatPelLitJS(x, y, FP_HW, 0, 0, fixed));
        buf[k + 1] = gx === eyeId[0] && j === eyeId[1] ? 255 : 0;
        buf[k + 3] = 255;
      }
      // 车轮与两条腿上方的窗格无需重新栅格化。
      if (lastFrame >= 0 && y < FLATPEL.hip[1] - 16) continue;
      const lt = flatPelLitJS(x, y, FP_HW, crank, crank * 2.6, moving);
      buf[k] = min(base[pixel], encode(lt));
    }
  }
  function bind(t, s) {
    const frame = floor(max(t - T_DRAW1, 0) * 12);
    gl.activeTexture(gl.TEXTURE3);
    if (!tex) {
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CW, CH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    } else gl.bindTexture(gl.TEXTURE_2D, tex);
    if (frame !== lastFrame) { fill(frame); lastFrame = frame; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CW, CH, gl.RGBA, gl.UNSIGNED_BYTE, buf); }
    if (s && s.P && s.P.prog) { gl.useProgram(s.P.prog); const l = gl.getUniformLocation(s.P.prog, 'uS12'); if (l) gl.uniform1i(l, 3); }
    gl.activeTexture(gl.TEXTURE0);
  }
  return { H, D0, R0, cam, AZC, T_DRAW0, T_DRAW1, T_RED, hatLift, hatAway, bind, FPS, FPO, FP_HW, C0, CW, CH, eyeId };
})();

SHOT({
  id: 'S12', name: '旧港', dur: 10,
  tin: { type: 'cut' },
  camera: t => S12.cam(t),
  phrases: { S12SIGN: '旧港·终点站' },
  params: (t, sh) => {
    S12.bind(t, sh);
    const prog = clamp((t - S12.T_DRAW0) / (S12.T_DRAW1 - S12.T_DRAW0));
    const eyeRed = 1 - sstep(4.0, 4.31, t);                     // 义眼熄灭
    const eyeOpen = sstep(4.32, 4.85, t);                       // 右眼睁开
    const closeE = sstep(5.93, 6.16, t);                          // 6s 闭眼听雨
    const traffic = clamp((t - 7.7) / 1.1);                     // 沿岸车流上电（从左到右）
    const red = t >= S12.T_RED - 1e-6 ? .8 + .2 * sstep(S12.T_RED, S12.T_RED + .08, t) : 0;
    return [t, S12.hatLift(t), S12.hatAway(t), eyeRed,
      eyeOpen * (1 - closeE), prog, 0, traffic,
      red, S12.AZC, S12.D0[0], S12.D0[2]];
  },
  post: t => {
    const c = S12.cam(t), dHim = vlen(vsub(S12.H, c.pos));
    const k = sstep(6, 7.76, t);
    const focus = 1 / lerp(1 / dHim, 1 / 1100, k);              // 倒数空间插值：焦点平滑地“越过”他
    return {
      aperture: QS.get('nodof') ? 0 : lerp(.005, .023, k), focus, maxCoc: .028,
      rain: [.42, .05, .86, .32], lensRain: 0,
      bloom: .49, bloomThr: 1.15, streak: .17, streakThr: 3.0, streakCol: [1, .6, .3],
      grain: .044, vig: .53, ca: .2, weave: 0, distort: .012,
      tint: [1.03, .99, .95], lift: [.004, .005, .009], gain: [1.02, 1, .97], contrast: 1.08, sat: 1.0,
    };
  },
  subs: [[1.5, 3.0, '雨还在下。'], [3.8, 6.3, '这一次，没人告诉我该去哪。']],
  frag: D_SKY + `
// ===================================================== S12 旧港
// iP[0]: t, 摘帽抬起, 摘帽放下, 义眼红光 | iP[1]: 右眼睁开, 拼画进度, 留空, 车流上电 | iP[2]: 红窗, 镜头方位角, 视线方向 xz
const float SILL=1.0, SEA=-2.2;
const vec3 PO=vec3(0.,SILL-.40,-.035);
const float PYAW=2.72;                            // 朝向：面朝大海，略转向镜头
const vec3 LAMP=vec3(.7,4.3,-1.7);               // 锈铁灯罩老钠灯（画外，侧上方）
const vec3 LAMPC=vec3(1.,.52,.17)*7.5;
const vec3 LAMPD=vec3(-.18,-1.,.1);              // 灯罩朝向（光锥轴）
const vec3 DOORL=vec3(-.1,2.25,1.2);              // 车厢里的应急灯（他身后，暖色轮廓光）
const vec3 DOORC=vec3(1.,.5,.22)*1.6;
const vec3 SKYC=vec3(.02,.035,.055);              // 夜空/海湾方向的冷色环境光
// ---- 对岸天际线
const float SKD=1100.;
const float FPS=${S12.FPS};                        // 扁平鹈鹕 1 单位（米）
const vec2 FPO=vec2(${S12.FPO[0].toFixed(3)},${S12.FPO[1].toFixed(3)});   // 扁平鹈鹕坐标原点在天际线上的位置（米）
uniform sampler2D uS12;                           // 画布区每个窗格的点亮时刻（S12.bind 按曲柄帧序号更新）：r = 时刻×170/255（1 = 不在笔画上），g = 眼睛那一格
const int LT_C0=${S12.C0}, LT_W=${S12.CW}, LT_H=${S12.CH};
const vec2 WOFF=vec2(1.6,0.);                     // 近层窗格偏移（同 S01 的 dsWin 调用）
PelPose PS;
vec3 HAT_O, HAT_X, HAT_Y, HAT_Z;                  // 礼帽的世界坐标系（每帧在 mainImage 里算一次）
vec3 DROPW, DROPS; vec2 RIP;

float fbmZ(vec2 p){ float a=.5,s=0.; for(int i=ZERO;i<4;i++){ s+=a*noise2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
vec2 ripZ(vec2 p,float t,float density){
  vec2 acc=vec2(0); vec2 ip=floor(p);
  for(int k=ZERO;k<9;k++){
    vec2 c=ip+vec2(float(k%3-1),float(k/3-1)); vec3 h=hash32(c); if(h.z>density) continue;
    float tt=fract(t*1.1+h.z*7.31); vec2 d=p-(c+h.xy); float r=length(d);
    float ring=r-tt*.75; float w=exp(-ring*ring*300.)*(1.-tt)*(1.-tt);
    acc+=d/max(r,1e-3)*w*sin(ring*70.)*.6;
  }
  return acc;
}
// ------------------------------------------------ 模型坐标 ↔ 世界（与 pelican.glsl 的 sdPel 内部头部变换一致）
vec3 toModel(vec3 p){ vec3 q=p-PO; q.xz=rot(PYAW)*q.xz; return q; }
vec3 modelToWorld(vec3 q){ q.xz=q.xz*rot(PYAW); return q+PO; }
vec3 dirModelToWorld(vec3 d){ d.xz=d.xz*rot(PYAW); return d; }
vec3 hatLocal(vec3 p){ vec3 d=p-HAT_O; return vec3(dot(d,HAT_X),dot(d,HAT_Y),dot(d,HAT_Z)); }

// ------------------------------------------------ 车厢（1987 年银河线，车尾那节，车门敞开）
// 固定机位下车身和车尾可直接求交，墙面的细节在材质里完成。
void trainHit(vec3 ro,vec3 rd,out float tt,out float mh,out vec3 n){
  tt=-ro.z/max(rd.z,.001); vec3 p=ro+rd*tt;
  n=vec3(0,0,-1); mh=20.;
  if(p.x<-.93){
    vec2 w=ro.xz-vec2(-.93,.32);
    float a=dot(rd.xz,rd.xz), b=dot(w,rd.xz), h=b*b-a*(dot(w,w)-.32*.32);
    if(h<=0.){ mh=-1.; tt=1e3; return; }
    tt=(-b-sqrt(max(h,0.)))/max(a,.001);
    n.xz=(w+rd.xz*tt)/.32;
  }else if(abs(p.x)<.56 && p.y>SILL){
    float side=(-.56-ro.x)/min(rd.x,-.001);
    float floorT=rd.y<-.001?(SILL-ro.y)/rd.y:1e3;
    if(floorT<side){
      tt=floorT; n=vec3(0,1,0); mh=ro.z+tt*rd.z<.11?24.:23.;
    }else{
      tt=side; n=vec3(1,0,0); mh=ro.z+tt*rd.z<.09?20.:22.;
    }
  }else if(p.x>1.15){
    vec2 w=vec2(mod(p.x-1.2,1.55)-.775,p.y-2.32);
    if(sdBox2(w,vec2(.49,.35))<.07) mh=21.;
  }
}
// 站牌：栈桥尽头，两根锈铁立柱 + 搪瓷牌（局部坐标 x 沿画面向右，z 朝向镜头）
const vec3 SIGNP=vec3(-5.05,0.,1.4);
vec3 signLocal(vec3 p){ vec3 s=p-SIGNP; return vec3(dot(s.xz,vec2(-.415,-.91)),s.y,dot(s.xz,vec2(.91,-.415))); }
const vec3 GUN=vec3(.366,1.049,.037);
// 中近景沿用 v3 的头、喙、坐姿与 IK 骨架。大衣包住躯干和膝盖，只求可见的外表面。
vec2 map(vec3 p){
  vec3 l=toModel(p),q=pgUpper(l);
  float d=sdTaper(vec3(q.x*.84,q.yz),vec3(0.,.5,0.),vec3(0.,.855,0.),.194,.173);
  d=smin(d,sdEllipsoid(q-vec3(0.,.91,-.022),vec3(.246,.079,.146)),.06);
  float collar=sdTaper(q,vec3(0.,.9,-.029),vec3(0.,1.15,-.06),.156,.118);
  collar=max(collar,q.y-1.15+q.z*.33-abs(q.x)*.13);
  d=smin(d,collar,.018);
  float m=1.;
  for(int j=ZERO;j<2;j++){
    vec3 E=PG_E[j], H=PG_H[j], fd=PG_FD[j];
    float sleeve=sdTaper(q,PG_S[j],E,.074,.06);
    sleeve=smin(sleeve,sdTaper(q,E,H,.059,.046),.025);
    sleeve=min(sleeve,sdTaper(l,PG_HIP[j],PG_K[j],.104,.081));
    sleeve=min(sleeve,sdCapsule(l,PG_K[j],PG_A[j],.042));
    if(sleeve<d){ d=sleeve; m=1.; }
    float hand=sdTaper(q,H,H+.081*fd,.031,.018);
    if(hand<d){ d=hand; m=10.; }
  }
  if(q.y>1.-d){
    float nk=smin(sdTaper(q,PG_N0,PG_N2,.065,.055),smin(sdTaper(q,PG_N2,PG_N3,.055,.051),sdTaper(q,PG_N3,PG_N4,.051,.049),.06),.048);
    if(nk<d){ d=nk; m=2.; }
  }
  vec3 h=pgHead(q);
  float b=sdCapsule(h,vec3(0.,.0,-.077),vec3(0.,-.1,.5),.135);
  if(b<d){
    float hm=2.; float hd=pgHeadSDF(h,hm);
    if(hd<d) m=hm;
    d=hm==2.?smin(d,hd,.028):min(d,hd);
  }
  if(length(p-HAT_O)-.22<d){
    float hm; float hat=sdFedora(hatLocal(p),hm);
    if(hat<d){ d=hat; m=hm+35.; }
  }
  // 搁在门槛边，握把朝内。中景只保留枪管、转轮、扳机护圈和木柄的轮廓。
  vec3 g=p-GUN;
  if(length(g)-.235<d){
    g=vec3(g.x,g.y,-g.z); g.xy*=rot(.98);
    float gun=sdCapsule(g,vec3(0.,.018,.018),vec3(0.,.018,.202),.0095);
    gun=min(gun,sdRoundBox(g-vec3(0.,.012,.006),vec3(.016,.019,.037),.007));
    gun=min(gun,sdCylY(g.xzy-vec3(0.,.016,.014),.023,.021));
    gun=min(gun,length(vec2(length(g.yz-vec2(-.014,.009))-.016,g.x))-.003);
    float grip=sdTaper(g,vec3(0.,0.,-.014),vec3(0.,-.069,-.048),.015,.021);
    if(min(grip,gun)<d){ d=min(grip,gun); m=grip<gun?17.:16.; }
  }
  return vec2(d,m);
}

// ------------------------------------------------ 对岸：熄灭的澜港（2D 程序化天际线，与 S01 同一函数）
vec3 skyline(vec2 q,float fw,out float coverage){
  float t=iP[0].x, prog=iP[1].y, traffic=iP[1].w, red=iP[2].x;
  float hy=max(q.y,0.);
  // 夜空：断电后不再有霓虹光污染，只剩雨雾钢蓝的低云；拼画亮起后，云底被它染上一层暖光
  vec3 col=mix(vec3(.022,.034,.05),vec3(.003,.005,.01),smoothstep(0.,380.,hy));
  float cl=noise2(q*vec2(.006,.016)+vec2(t*.012,0.));
  col+=vec3(.014,.02,.028)*smoothstep(.42,.85,cl)*smoothstep(80.,220.,hy)*smoothstep(520.,260.,hy);
  vec2 cC=vec2(FPO.x+5.*FPS,FPO.y+100.*FPS);
  float glow=exp(-length((q-cC)*vec2(.007,.011)))*prog;
  col+=vec3(.05,.032,.016)*glow*(.6+.8*smoothstep(.4,.8,cl));
  col+=vec3(.012,.02,.03)*exp(-hy*.02);                              // 贴水的雨雾
  vec2 eQ=vec2(${S12.eyeId[0]}.0,${S12.eyeId[1]}.0)*DS_WIN+vec2(0,1.8);
  // 画布区（近层被强制为高楼）
  vec4 canv=vec4(FPO.x-210.*FPS,FPO.x+240.*FPS,FPO.y+222.*FPS,30.);   // 车轮/身体所在区间：楼顶刚好盖住身体
  vec3 canvHi=vec3(FPO.x-40.*FPS,FPO.x+240.*FPS,FPO.y+288.*FPS);         // 颈/头/喙所在区间：更高的塔楼
  // 最远处：雨雾里若隐若现的山脊与第三层楼影（空气透视，让天际线有纵深）
  float ridge=55.+70.*noise2(vec2(q.x*.0016,3.))+25.*noise2(vec2(q.x*.006,7.));
  float far3=38.+60.*hash11(floor(q.x/19.)*1.31);
  float m3=smoothstep(fw,-fw,q.y-max(ridge,far3*step(.35,hash11(floor(q.x/19.)*7.7))));
  col=mix(col,vec3(.018,.027,.04)+vec3(.03,.02,.01)*glow*.6,m3*.85);
  coverage=m3;
  vec4 inf;
  for(int L=ZERO;L<2;L++){
    float fL=float(L);
    float cov=dsLayer(q,fL,fw,L==1?canv:vec4(0.),canvHi,inf);
    // 屋顶杂物：水箱、机房、栏杆（打破规则的平顶）
    { float cwR=mix(42.,27.,fL); vec3 rh=hash32(vec2(inf.z*.37,fL+5.));
      float xo=(rh.x-.5)*cwR*.5;
      float tank=max(abs(q.x-inf.z-xo)-mix(2.,4.,rh.y),abs(q.y-inf.y-2.6)-2.6);
      tank=min(tank,max(abs(q.x-inf.z-xo)-.35,abs(q.y-inf.y-5.6)-.4));
      float room=max(abs(q.x-inf.z+xo*.7)-mix(3.,6.,rh.z),abs(q.y-inf.y-1.6)-1.6);
      float rail=max(abs(abs(q.x-inf.z)-cwR*.42)-.18,abs(q.y-inf.y-.9)-.9);
      float rd2=min(min(tank+step(rh.z,.35)*1e3,room+step(.6,rh.y)*1e3),rail);
      cov=max(cov,smoothstep(fw,-fw,rd2)*step(abs(q.x-inf.z),cwR*.5)); }
    coverage=max(coverage,cov);
    if(cov<.003) continue;
    // 楼体：远层更灰（空气透视）→ 前后两层剪影；立面有极暗的窗格与竖向雨痕
    vec3 bc=mix(vec3(.011,.017,.025),vec3(.0035,.005,.008),fL);
    bc*=(1.+.35*noise2(q*vec2(.15,.02)+fL*3.))*mix(.6,1.45,inf.w);    // 每栋楼的立面明暗不同
    float cwL=mix(42.,27.,fL), xr=(q.x-inf.z)/cwL;                     // 楼与楼之间的竖向分缝 + 楼角被天光勾出的冷色细边
    bc*=1.-.5*smoothstep(.47,.5,abs(xr));
    bc+=vec3(.006,.009,.014)*smoothstep(.44,.5,xr)*step(abs(xr),.5);
    bc=mix(bc,vec3(.016,.025,.036),exp(-hy*.035)*.7);
    vec4 w=dsWin(q+WOFF*fL,fw);
    vec2 cid=w.yz; vec2 cc=(cid+.5)*DS_WIN-WOFF*fL;
    float hw=hash12(cid*1.7+fL*9.1);
    bc*=1.+.45*w.x*(1.-w.w)*(.5+hash12(w.yz*.37));                    // 熄灭的窗：玻璃反着一点天光
    float on=0.; vec3 wc=mix(vec3(1.,.7,.42),vec3(1.,.88,.72),hw)*(.58+1.05*hash12(cid+3.1)*hash12(cid+3.1));
    if(L==1){
      // 按笔画顺序点亮：窗格中心 → 扁平鹈鹕坐标 → flatPelLit 给出它被点亮的时刻
      ivec2 tc=ivec2(cid)-ivec2(LT_C0,0);
      if(tc.x>=0&&tc.y>=0&&tc.x<LT_W&&tc.y<LT_H){
        vec4 e=texelFetch(uS12,tc,0);
        float lt=e.r>.99?9.:e.r*255./170.;
        float age=(prog-lt)*2.4;
        if(age>0.|| (prog>=1. && lt<=1.)) on=age<.19&&prog<1.?step(.35,fract(age*18.+hw)):1.;
        on*=smoothstep(3.7,7.5,length(cc-eQ));
        if(e.g>.5){ on=red; wc=vec3(4.7,.001,.0005); }                 // 只点亮眼睛那一格
      }
    }
    // 断电后零星的几点烛光/应急灯
    float sp=step(.994,hash12(cid*3.3+fL*5.));
    bc+=vec3(.06,.036,.015)*glow*fL*.5;                                   // 拼画的暖光照亮周围湿漉漉的立面
    col=mix(col,bc,cov);
    col+=cov*(wc*on+vec3(.5,.3,.14)*sp*.5)*mix(w.x,.42,w.w);
    col+=cov*wc*on*(1.-mix(w.x,.42,w.w))*.07;                           // 亮窗把窗框、窗间墙也照亮一点
  }
  col+=vec3(1.,.008,.002)*red*.65*exp(-length(q-eQ)*.33);
  // 沿岸高架：桥身 + 桥墩；车流从左到右重新上电，钠灯路灯链随后亮起
  float deck=smoothstep(fw,-fw,abs(q.y-11.2)-1.)*step(-500.,q.x);
  float pier=smoothstep(fw,-fw,abs(fract(q.x/32.)-.5)*32.-.8)*step(q.y,10.4)*step(0.,q.y);
  col=mix(col,vec3(.006,.008,.012),max(deck,pier));
  float xon=mix(-420.,420.,traffic);
  float on2=step(q.x,xon);
  for(int k=ZERO;k<2;k++){
    float fk=float(k), dir=fk>.5?-1.:1., y=12.5+fk*.45;
    float u=q.x/6.5-dir*t*3.2+fk*.37; float id=floor(u), f=fract(u)-.5;
    float hv=hash11(id*1.37+fk*31.);
    float car=step(.3,hv)*exp(-(f*f*6.5*6.5+(q.y-y)*(q.y-y))/max(fw*fw*.7,.08));
    col+=(fk>.5?vec3(1.,.31,.09)*1.9:vec3(1.,.88,.7)*2.7)*car*on2*(.6+.6*hv);
  }
  float lampU=fract(q.x/24.)-.5;
  col+=vec3(1.,.55,.2)*2.15*exp(-(lampU*lampU*576.+(q.y-15.)*(q.y-15.))/max(fw*fw*.8,.1))*step(q.x,xon-30.)*step(0.,traffic);
  // 港内零星的航标灯/渔船灯
  { float cx=floor(q.x/37.); vec3 hb=hash32(vec2(cx,5.)); vec2 bp=vec2((cx+hb.x)*37.,2.+hb.y*hb.y*6.);
    float bl=exp(-dot(q-bp,q-bp)/max(fw*fw*1.2,.4))*step(.62,hb.z);
    col+=mix(vec3(1.,.62,.3),vec3(.85,.9,1.),step(.9,hb.z))*bl*(1.1+1.4*hb.y); }
  return col;
}
// 视线方向 → 天际线坐标（x：沿方位角展开，画面中心 = 0；y：海面以上高度）
vec2 skyQ(vec3 ro,vec3 rd){
  float hz=max(length(rd.xz),1e-4);
  float az=atan(rd.x,rd.z+1e-9)-iP[2].y; az=mod(az+PI,TAU)-PI;
  return vec2(-az*SKD,rd.y/hz*SKD+(ro.y-SEA));
}
// 画面里“远处”的一切：海面（含倒影）+ 天际线 + 天空。skyline() 只调用一次
vec3 farField(vec3 ro,vec3 rd,vec2 rp,out float dep){
  float t=iP[0].x;
  float fw=SKD*24./(iCamLens*iResolution.y);
  vec3 add=vec3(0), thr=vec3(1); dep=SKD;
  vec3 d=rd; float refl=0., tw=1.;
  if(rd.y<-.0004){
    tw=(SEA-ro.y)/rd.y; vec3 p=ro+rd*tw; dep=mix(tw,SKD,.9);   // 倒影的像在远处：景深按虚像距离
    float fz=exp(-tw*.015);
    vec2 g=vec2(noise2(p.xz*vec2(.05,.16)+vec2(t*.12,0.)),noise2(p.xz*vec2(.09,.04)-vec2(0.,t*.1)))-.5;
    rp*=fz*.3;
    vec3 n=normalize(vec3(g.x*.055*fz+rp.x*.5,1.,g.y*.024*fz+rp.y*.5));
    float F=fresnel(n,rd,.02);
    d=reflect(rd,n); d.y=abs(d.y);
    thr=vec3(.79,.86,.94)*mix(.24,.68,F);
    add=vec3(.0012,.0018,.0028)+vec3(.008,.005,.003)*iP[1].y*fz;
    refl=1.;
    fw*=1.+min(tw*.003,1.6);
  }
  vec2 q=skyQ(ro,d);
  // 远处水面的倒影：被细浪拉成竖向的光条（倒影坐标在竖直方向上按水平细带抖动），横向只轻微摆动
  if(refl>.5){
    float row=log(tw)*70.;                                             // 一排排浪：沿水面距离
    float j=noise2(vec2(q.x*.025+t*.05,row+t*1.2))-.5, j2=noise2(vec2(q.x*.09-t*.1,row*2.7-t*2.1))-.5;
    q.y=(q.y-3.)*3.02+3.+j*8.5+j2*3.;
    q.x+=j2*2.2;
    fw=max(fw,2.2);                                                     // 倒影里窗格糊成一片（看到的是倒挂的鹈鹕轮廓，而不是一格格窗）
  }
  float coverage;
  vec3 view=skyline(q,fw,coverage);
  if(refl<.5&&coverage<.5) dep=1e3;
  return add+thr*view;
}

// ------------------------------------------------ 光照
float lampCone(vec3 p){ vec3 l=normalize(p-LAMP); return smoothstep(.55,.85,dot(l,normalize(LAMPD))); }
float hatShadow(vec3 p){
  // 帽檐的解析阴影：从表面点射向钠灯，与帽檐圆盘（帽子局部坐标的 y=0 平面）求交
  vec3 h=hatLocal(p), l=normalize(LAMP-p); l=vec3(dot(l,HAT_X),dot(l,HAT_Y),dot(l,HAT_Z));
  if(abs(l.y)<1e-3) return 1.;
  float s=-h.y/l.y; if(s<0.) return 1.;
  vec3 x=h+l*s; float r=length(x.xz);
  return mix(1.,.06,smoothstep(.17,.145,r));
}
vec3 lighting(vec3 p,vec3 n,vec3 rd,vec3 alb,float rough,float sh){
  vec3 c=alb*SKYC*(n.y*.4+.6);                                       // 夜空冷色环境
  c+=alb*vec3(.03,.05,.08)*sat(dot(n,vec3(iP[2].z,0.,iP[2].w)))*.6; // 海湾方向的冷色天光（轮廓）
  float cone=.25+.75*lampCone(p);
  c+=pointLight(p,n,rd,LAMP,LAMPC,rough)*sh*cone*alb;
  c+=pointLight(p,n,rd,DOORL,DOORC,rough)*alb;
  vec3 l=normalize(LAMP-p); vec3 hv=normalize(l-rd);                 // 高光不乘反照率
  float sp=pow(max(dot(n,hv),1e-6),exp2(10.*(1.-rough)+1.))*(1.-rough)*1.4;
  c+=LAMPC*sp*sh*cone/(1.+dot(LAMP-p,LAMP-p))*.6;
  return c;
}

void mainImage(out vec4 O,vec2 fc){
  // 2.39:1 黑边之外不渲染（后期会涂黑；留 3px 余量给景深）
  float barH=max(0.,(iResolution.y-iResolution.x/2.39)*.5)-3.;
  if(fc.y<barH||fc.y>iResolution.y-barH){ O=vec4(0.,0.,0.,1e3); return; }
  float t=iP[0].x;
  vec3 ro=iCamPos, rd=engineRay(fc);
  vec3 col=vec3(0); float depth=1e3;
  float press=smoothstep(3.22,4.,t)*(1.-smoothstep(4.41,5.32,t));
  PS=pelPose(); pelSitPose(PS); PS.time=t; PS.hat=0.; PS.lod=1.;
  PS.nod=.23+.17*smoothstep(1.,1.7,t)-.29*smoothstep(2.04,3.3,t)+.105*press-.12*smoothstep(5.3,6.5,t);
  PS.headPitch=.53*smoothstep(1.35,1.99,t)*(1.-smoothstep(2.28,3.02,t));
  PS.nod+=PS.headPitch*.93;
  PS.headYaw=.32*press-.085*smoothstep(4.2,5.35,t);
  PS.pouch=.25+.045*sin(t*1.65); PS.eyeGlow=iP[0].w; PS.bioEye=iP[1].x;
  // 到达帽檐后用 IK 解出的实际翼尖反推帽子，整段弧线共用一个抓点。
  vec3 o, hand; mat3 B, wrist;
  pelHatFrame(PS,o,B);
  vec3 grip=vec3(-.146,.007,.048);
  float lift=iP[0].y, away=iP[0].z;
  vec3 target=mix(o+B*grip+vec3(-.038,.078,.036)*lift,vec3(-.344,.715,.262),away);
  target+=vec3(-.178,.083,.037)*sin(PI*away);
  PS.handR=vec4(target-vec3(0.,.03,0.),smoothstep(.85,1.5,t));
  PS.handL=vec4(pelEyePos(PS)+vec3(.005,-.049,.006),press);
  pelHandFrame(PS,-1.,hand,wrist);
  float tilt=-.52*lift+1.39*smoothstep(.08,.78,away);
  mat3 A=B*mat3(cos(tilt),-sin(tilt),0.,sin(tilt),cos(tilt),0.,0.,0.,1.);
  o=mix(o,hand-A*grip,smoothstep(1.43,1.67,t));
  HAT_O=modelToWorld(o); HAT_X=dirModelToWorld(A[0]); HAT_Y=dirModelToWorld(A[1]); HAT_Z=dirModelToWorld(A[2]);
  pelPrep(PS);
  // 水珠从下喙侧缘滑至钩尖，水滴变长，顶部始终与喙相接。
  float dropK=smoothstep(3.,4.72,t);
  float dropR=.001+.005*smoothstep(2.95,3.42,t)+.006*smoothstep(4.3,5.95,t);
  vec3 dropH=mix(vec3(-.029,-.102,.29),vec3(0.,-.106-dropR,.505),dropK);
  DROPW=modelToWorld(pelHeadToBody(PS,dropH));
  DROPS=vec3(dropR,dropR*mix(1.,1.37,dropK),dropR);
  float tt,mh; vec3 nHit;
  trainHit(ro,rd,tt,mh,nHit);
  // 角色、帽檐和枪都在这只包围盒内，射入海湾、车窗和站牌的光线无需步进。
  vec3 invD=vec3(1.)/(mix(vec3(1e-6),rd,greaterThan(abs(rd),vec3(1e-6))));
  vec3 a=(vec3(-.58,.5,-.86)-ro)*invD, b=(vec3(.7,2.35,.27)-ro)*invD;
  vec3 lo=min(a,b), hi=max(a,b);
  float start=max(lo.x,max(lo.y,lo.z)), end=min(tt,min(hi.x,min(hi.y,hi.z)));
  if(start<end){
    float dist=start; vec3 nAcc=vec3(0); int ph=-1;
    for(int i=ZERO;i<62;i++){
      vec3 e=.5773*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
      vec2 h=map(ro+rd*dist+(ph>=0?e*.00068:vec3(0)));
      if(ph>=0){ nAcc+=e*h.x; ph++; if(ph>3) break; continue; }
      if(h.x<.0016){ tt=dist; mh=h.y; ph=0; continue; }
      dist+=h.x*.98; if(dist>end||i>=57) break;
    }
    if(ph>0) nHit=nAcc/max(length(nAcc),1e-9);
  }
  if(mh<0.){
    vec3 sn=vec3(.91,0.,-.415);
    float ts=dot(ro-SIGNP,sn)/max(dot(-rd,sn),.001);
    vec3 sp=signLocal(ro+rd*ts);
    if(abs(sp.x)<.5 && abs(sp.y-1.46)<.13) mh=28.;
    else if(abs(abs(sp.x)-.4)<.024 && sp.y<1.46 && sp.y>0.) mh=27.;
    if(mh>0.){ tt=ts; nHit=sn; }
  }
  RIP=vec2(0);
  if(mh<0.&&rd.y<-.0004) RIP=ripZ((ro+rd*((SEA-ro.y)/rd.y)).xz*1.2,t,.6);
  // 水滴求交
  vec3 oc=(ro-DROPW)/DROPS, dd=rd/DROPS; float qa=dot(dd,dd), qb=dot(oc,dd), qc=dot(oc,oc)-1., qh=qb*qb-qa*qc;
  float tDrop=qh>0.?(-qb-sqrt(max(qh,0.)))/qa:-1.;
  bool hitDrop=t>2.95&&tDrop>0.&&(mh<0.||tDrop<tt);
  vec3 secDir=rd; vec3 secW=vec3(1.); vec3 secO=ro;          // 唯一一次 farField 调用的方向与权重
  if(hitDrop){
    vec3 p=ro+rd*tDrop, n=normalize((p-DROPW)/(DROPS*DROPS)); depth=tDrop;
    float F=fresnel(n,rd,.02);
    vec3 r1=refract(rd,n,1./1.33);
    secDir=normalize(r1-n*.6); secO=p; secW=vec3(1.,.9,.8)*(1.-F)*.9;    // 透过水滴看到倒置的远景
    vec3 l=normalize(LAMP-p);
    col=LAMPC*.24*pow(max(dot(reflect(rd,n),l),1e-6),400.)*6.+LAMPC*.02*pow(max(dot(r1,l),1e-6),20.);
    col+=vec3(1.,.6,.3)*F*.85+vec3(1.,.77,.44)*smoothstep(.45,.95,-n.y)*1.6;
  }else if(mh>=0.){
    vec3 p=ro+rd*tt; depth=tt;
    vec3 n=nHit;
    // 统一结构：各材质只给出 alb / rough / 阴影 / 自发光 → 末尾只调用一次 lighting()（编译快）
    vec3 alb=vec3(.1), emi=vec3(0), eyeC=vec3(0); float rough=.5, sh=1., lid=0., rw=0., f0=.05;
    // 只算一次的 fbm：按材质选择采样坐标
    vec2 fa=(mh>=27.&&mh<30.?signLocal(p).xy*vec2(8.,14.):p.xy*vec2(1.6,.5));
    float g=fbmZ(fa);
    if(mh<20.){
      vec3 q=toModel(p), hq=pgHead(pgUpper(q));
      int id=clamp(int(mh),0,19);
      alb=PM_ALB[id]; rough=PM_RS[id].x*.76; sh=hatShadow(p);
      if(id==1){
        float fold=.5+.5*sin(q.x*65.+q.y*12.+3.*g);
        vec3 aq=pgUpper(q);
        float seam=smoothstep(.005,.001,abs(abs(aq.x)-.08+.32*(aq.y-.91)))*step(.62,aq.y)*step(.1,aq.z);
        float brass=smoothstep(.01,.006,length(vec2(abs(aq.x)-.06,mod(aq.y,.086)-.043)))*step(.12,aq.z)*step(.61,aq.y)*step(aq.y,.9);
        emi+=vec3(1.,.53,.17)*(brass*.37+seam*.036);
        alb*=2.+.6*g+.8*fold;
        emi+=vec3(.068,.037,.019)*smoothstep(.53,1.,1.-abs(dot(n,rd)))*fold;
      }
      if(id==2) emi+=vec3(.042,.024,.012);
      if(id==2||id==14) alb*=.65+.28*noise3(hq*vec3(160.,35.,130.));
      if(id==16){ rough=.27; emi+=vec3(.19,.13,.08)*(.25+.75*sat(n.y)); }
      if(id==17) alb*=2.2;
      if(id==4) emi+=alb*LAMPC*.027*sat(dot(n,normalize(LAMP-p))*.5+.5)*vec3(1.,.5,.3)*sh;
      if(id==8) emi+=vec3(2.,.02,.003)*PS.eyeGlow;
      if(mh==2.||mh==14.||mh==3.){                                      // 摘帽后：雨点打在头顶和喙上的细碎溅光
        float cellv=hash13(floor(hq*70.)+floor(t*9.)*vec3(1.7,3.1,5.3));
        float spark=step(.985,cellv)*smoothstep(.0,.04,hq.y+.02*step(2.5,mh))*iP[0].z;
        emi+=vec3(1.,.78,.5)*spark*1.2*lampCone(p);
      }
      if(id==7||id==13){
        vec3 he=hq-vec3(-PEL_EYE_C.x,PEL_EYE_C.yz);
        float ir=length(he.yz-vec2(0.,.001));
        lid=smoothstep(.012,.009,ir)*smoothstep(.002,-.002,abs(he.y)-.012*PS.bioEye)*PS.bioEye;
        eyeC=vec3(1.,.39,.045)*smoothstep(.002,.0045,ir)*2.5;
        eyeC+=vec3(2.)*smoothstep(.003,.001,length(he.yz-vec2(.004,.003)));
        alb=vec3(.045,.028,.02); rough=.54;
      }
      f0=.04; rw=fresnel(n,rd,.04)*(1.-rough)*.45;
    }else if(mh>=40.){                                                  // 礼帽：湿毛毡 + 旧黑缎帽带
      vec3 hp=hatLocal(p);
      float gh=noise3(hp*160.)*.5+noise3(hp*30.)*.5;
      alb=mh==41.?vec3(.012,.011,.012):vec3(.053,.049,.052)*(.48+.95*gh);
      rough=mh==41.?.25:.55;
      emi=vec3(1.,.55,.2)*pow(max(1.-sat(dot(n,-rd)),1e-6),4.)*.13*lampCone(p);
      rw=fresnel(n,rd,.04)*.15;
    }else{
      if(mh==20.){                                        // 车身：褪色的墨绿漆 + 米色腰线 + 锈迹雨痕
        float stripe=smoothstep(.01,0.,abs(p.y-1.62)-.075);
        vec3 green=vec3(.024,.046,.042), cream=vec3(.2,.175,.13);
        alb=green*(.7+.5*g);
        alb=mix(alb,cream,stripe);
        float px=p.x-1.2+.775; float sx=abs(px-floor(px/1.55+.5)*1.55);
        float seam=smoothstep(.012,.004,sx)*step(1.15,p.x)+smoothstep(.01,.003,abs(p.y-1.25))+smoothstep(.01,.003,abs(p.y-3.0));
        vec2 rq=vec2(fract(p.x/.11)-.5,(p.y-1.31)/.11); float riv=smoothstep(.3,.18,length(rq));
        rq.y=(p.y-2.94)/.11; riv+=smoothstep(.3,.18,length(rq));
        alb*=1.-.6*sat(seam); alb+=vec3(.02,.018,.015)*riv;
        float run=smoothstep(.55,.95,noise2(vec2(p.x*14.,p.y*.7)))*smoothstep(3.,1.,p.y)*smoothstep(.0,.9,p.y);
        float rust=smoothstep(.5,.75,noise2(p.xy*vec2(3.,.6)+3.)*.65+g*.35)*smoothstep(2.6,1.2,p.y);
        alb=mix(alb,vec3(.13,.055,.025),max(rust*.6,run*.5));
        alb*=mix(1.,.55,smoothstep(1.3,.6,p.y));
        float rivulet=smoothstep(.75,.95,noise2(vec2(p.x*22.,p.y*1.2-t*1.5)));   // 顺着车身流下的水线
        rough=mix(.28,.65,rust)-rivulet*.22-riv*.1;
        n=normalize(n+(vec3(noise2(p.xy*40.),noise2(p.xy*40.+5.),0.)-.5)*.04);
        if(p.z>.12){ alb*=.3; rough=.8; }
        float jamb=smoothstep(.07,.05,abs(sdBox2(p.xy-vec2(0.,1.98),vec2(.56,.98))))*step(p.z,.1);
        alb=mix(alb,vec3(.16,.16,.17),jamb); rough=mix(rough,.22,jamb);   // 不锈钢门框
      }else if(mh==21.){                                  // 车窗：雨水玻璃，透出暖色应急灯
        float gw=noise2(p.xy*vec2(4.,12.)+vec2(0.,t*.6));
        emi=vec3(1.,.52,.2)*(.12+.18*gw)*smoothstep(1.9,2.7,p.y+.3*gw);
        alb=vec3(.02); rough=.05;
      }else if(mh==22.){                                  // 门洞里的对侧墙：暖色应急灯照着旧座椅轮廓
        float seat=step(.5,fract(p.x*.65))*smoothstep(1.7,1.6,p.y)*step(1.15,p.y);
        emi=vec3(1.,.48,.18)*((.026+.052*smoothstep(3.,1.8,p.y))*(.42+.58*smoothstep(-.2,.3,sin(p.z*27.+p.y*.17))))*(1.-.6*seat);
        alb=vec3(.05); rough=.8;
      }else if(mh==23.){ alb=vec3(.06,.05,.045); rough=.5; }
      else if(mh==24.){ alb=vec3(.3,.3,.32)*(.6+.4*noise2(p.xz*60.)); rough=.3; }
      else if(mh==27.){ alb=vec3(.12,.05,.025)*(.6+.8*g); rough=.7; }
      else if(mh==28.){                                   // 搪瓷站牌「旧港·终点站」：深蓝底白字，边缘掉瓷生锈，顶上一盏小灯
        vec3 sp=signLocal(p)-vec3(0.,1.46,0.);
        vec2 uv=vec2((sp.x+.43)/.145,(sp.y+.072)/.145);
        vec2 gl=txt(uv,T_S12SIGN);
        float chip=smoothstep(.6,.75,g)+smoothstep(.85,.98,abs(sp.x)/.5)*.6;
        float frame=step(.47,abs(sp.x))+step(.1,abs(sp.y));
        alb=mix(vec3(.02,.04,.09),vec3(.8,.78,.72),gl.x);
        alb=mix(alb,vec3(.12,.05,.025),sat(chip)*.8);
        alb=mix(alb,vec3(.06),step(.5,frame));
        rough=.35;
        if(frame<.5) emi=vec3(1.,.75,.45)*(.06+.5*gl.x)*(.7+.3*smoothstep(.1,-.1,sp.y));
      }
      rw=fresnel(n,rd,f0)*(1.-rough)*.74;
    }
    col=emi+lighting(p,n,rd,alb,rough,sh);
    col=mix(col,eyeC,lid);
    if(rw>.02){ secDir=reflect(rd,n); secO=p; secW=vec3(rw); } else secW=vec3(0.);
  }
  // ---- 唯一一次远景求值：未命中时是画面本身，命中湿表面时是它的反射，命中水滴时是折射
  if(secW.x+secW.y+secW.z>0.){
    float dp; vec3 f=farField(secO,secDir,RIP,dp);
    col+=secW*f;
    if(mh<0.&&!hitDrop) depth=dp;
  }
  if(mh>=0.||hitDrop) col=mix(col,vec3(.014,.022,.034),1.-exp(-depth*.02));   // 近处的雨雾（钢蓝）
  // ---- 义眼的红光（在头的另一侧，只能看见它溢出的辉光）
  {
    vec3 ew=modelToWorld(pelEyePos(PS));
    col+=vec3(1.,.012,.003)*pointGlow(ro,rd,depth+.25,ew,.018)*iP[0].w*1.8;
  }
  // ---- 钠灯光锥：雨夜里的体积光（解析采样，不调用 map）
  {
    vec3 acc=vec3(0);
    float tmax=min(depth,12.);
    float jit=hash12(fc+fract(t*7.)*31.);
    for(int i=ZERO;i<8;i++){
      float s=(float(i)+jit)/8.;
      float x=tmax*s*s;
      vec3 p=ro+rd*x;
      float ld=length(p-LAMP);
      acc+=vec3(lampCone(p)/(1.+ld*ld*.3))*tmax*2.*s/8.;
    }
    col+=vec3(1.,.55,.22)*acc*.022*(.8+.4*noise2(vec2(fc.x*.02,fc.y*.004+t*6.)));
  }
  vec2 rain=(fc/iResolution.y)*vec2(128.,5.);
  rain.x+=rain.y*.85; rain.y+=t*5.6+hash11(floor(rain.x))*52.;
  vec2 st=fract(rain)-.5;
  float beam=exp(-st.x*st.x*23.-st.y*st.y*160.)*step(.8,hash12(floor(rain)));
  col+=vec3(1.,.58,.18)*beam*.16*exp(-fc.x/iResolution.x*2.);
  O=vec4(col,depth);
}
`
});
