/* =====================================================================
   S12「旧港」 10s —— 终点站露天站台，85mm 中近景，他坐在车门边；6s 起焦点越过他落到对岸，
   漆黑的城市窗灯按笔画顺序拼出那只扁平鹈鹕。
   共享数据（定义在 S01.js 顶部，构建时必须带上 S01）：
     D_SKY        —— 2D 天际线 dsLayer/dsWin（与 S01 雨滴里那座倒置城市是同一个函数）
     FLATPEL_GLSL —— flatPelLit()：扁平鹈鹕的图元与笔画顺序（与 S08 画布逐笔绘制是同一组数据）
   对岸天际线完全在着色器里程序化生成（不步进、不传纹理）：每个窗格中心换算到 FLATPEL 坐标，
   用 flatPelLit 得到它被点亮的时刻 → 按笔画顺序一格一格亮起；辐条与腿随曲柄转动。
   世界坐标（米）：站台面 y=0；车厢地板（门槛）y=1.0；车厢侧墙外表面 z=0，车厢在 z>0；车尾端 x=-1.25；
   车尾之外是旧港海湾（海面 y=-2.2），对岸 1.1km 是澜港天际线。
   ===================================================================== */
const S12 = (() => {
  const H = [0, 2.0, -.12];                                    // 他的头部附近（构图参考点）
  const D0 = vnorm([-.87, 0, .49]);
  const R0 = vnorm(vcross(D0, [0, 1, 0]));
  const DIST = 4.35;
  const POS0 = vadd(vsub(H, vmul(D0, DIST)), [0, -.36, 0]);    // 相机比他的眼睛略低
  // 他落在左三分线；略仰，地平线落在画面下三分之一（给对岸的拼画留出天空）
  const DIRC = vnorm(vadd(vadd(D0, vmul(R0, .1)), [0, .062, 0]));
  const AZC = atan2(DIRC[0], DIRC[2]);
  const T_DRAW0 = 6.35, T_DRAW1 = 8.75, T_RED = 9.4;
  function cam(t) {
    const sh = vadd(shake(t, .005, .5, 12), shake(t, .0014, 2.1, 4));
    const push = sstep(0, 10, t) * .3;                          // 极慢的推近（几乎察觉不到）
    const pos = vadd(vadd(POS0, vmul(D0, push)), sh);
    const tar = vadd(pos, vmul(DIRC, 10));
    return { pos, tar, lens: 85, roll: .004 * sin(t * .4) };
  }
  // 摘帽：1.5s 抬起 → 2.0s 起向他身后（远离镜头一侧）放下，被他的身体挡住
  const hatLift = t => sstep(1.5, 2.05, t), hatAway = t => sstep(1.95, 2.9, t);
  /* ---- 窗灯拼画：每个窗格被点亮的时刻（与 S08 同一组 FLATPEL 图元/笔画顺序，flatPelLitJS 见 S01.js）
     对岸天际线在着色器里程序化生成；这里只算画布区 64×48 个窗格的“点亮时刻”，打成一张小纹理（每帧几千次运算，可忽略）。
     窗格网格、偏移与 GLSL 完全一致：近层窗格 id = floor((q + WOFF) / DS_WIN)，DS_WIN = (3.2, 3.6)，WOFF = (1.6, 0)。 */
  const FPS = .42, FPO = [128, 12.5 + 68 * .42], FP_HW = 5, WX = 3.2, WY = 3.6, WOX = 1.6;
  const CW = 64, CH = 52, C0 = floor((FPO[0] - 214 * FPS + WOX) / WX);
  const eyeQ = [FPO[0] + FLATPEL.eye[0] * FPS, FPO[1] - FLATPEL.eye[1] * FPS];
  const eyeId = [floor((eyeQ[0] + WOX) / WX), floor(eyeQ[1] / WY)];
  const buf = new Uint8Array(CW * CH * 4);
  let tex = null, lastKey = '';
  function fill(crank, spin) {
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
      const gx = C0 + i, x = (gx + .5) * WX - WOX, y = (j + .5) * WY;
      const lt = flatPelLitJS((x - FPO[0]) / FPS, -(y - FPO[1]) / FPS, FP_HW, crank, spin);
      const k = (j * CW + i) * 4;
      buf[k] = lt < 1.5 ? Math.round(clamp(lt) * 170) : 255;
      buf[k + 1] = gx === eyeId[0] && j === eyeId[1] ? 255 : 0; buf[k + 2] = 0; buf[k + 3] = 255;
    }
  }
  function bind(t, s) {
    const spinT = max(t - T_DRAW1, 0), crank = -.6 - spinT * 1.15, spin = crank * 2.6;
    const key = spinT > 0 ? crank.toFixed(4) : 'still';
    gl.activeTexture(gl.TEXTURE3);
    if (!tex) {
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CW, CH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    } else gl.bindTexture(gl.TEXTURE_2D, tex);
    if (key !== lastKey) { fill(crank, spin); lastKey = key; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CW, CH, gl.RGBA, gl.UNSIGNED_BYTE, buf); }
    if (s && s.P && s.P.prog) { const l = gl.getUniformLocation(s.P.prog, 'uS12'); if (l) gl.uniform1i(l, 3); }
    gl.activeTexture(gl.TEXTURE0);
  }
  return { H, D0, R0, cam, AZC, T_DRAW0, T_DRAW1, T_RED, hatLift, hatAway, bind, FPS, FPO, FP_HW, C0, CW, CH };
})();

SHOT({
  id: 'S12', name: '旧港', dur: 10,
  tin: { type: 'cut' },
  camera: t => S12.cam(t),
  phrases: { S12SIGN: '旧港·终点站' },
  params: (t, sh) => {
    S12.bind(t, sh);
    const prog = clamp((t - S12.T_DRAW0) / (S12.T_DRAW1 - S12.T_DRAW0));
    const spin = max(t - S12.T_DRAW1, 0);                       // 画完后开始蹬车（辐条、腿随曲柄转动）
    const eyeRed = 1 - sstep(4.0, 4.45, t);                     // 义眼熄灭
    const eyeOpen = sstep(4.75, 5.25, t);                       // 右眼睁开
    const closeE = sstep(6.1, 6.5, t);                          // 6s 闭眼听雨
    const traffic = clamp((t - 7.7) / 1.1);                     // 沿岸车流上电（从左到右）
    const red = t >= S12.T_RED ? min(1, (t - S12.T_RED) / .12) : 0;
    return [t, S12.hatLift(t), S12.hatAway(t), eyeRed,
      eyeOpen * (1 - closeE * .9), prog, spin, traffic,
      red, S12.AZC, S12.D0[0], S12.D0[2]];
  },
  post: t => {
    const c = S12.cam(t), dHim = vlen(vsub(S12.H, c.pos));
    const k = sstep(5.9, 8.3, t);
    const focus = 1 / lerp(1 / dHim, 1 / 1100, k);              // 倒数空间插值：焦点平滑地“越过”他
    return {
      aperture: QS.get('nodof') ? 0 : .026, focus, maxCoc: .028,
      rain: [1.0, .05, .8, .6], lensRain: 0,
      bloom: .75, bloomThr: 1.0, streak: .28, streakThr: 3.0, streakCol: [1, .6, .3],
      grain: .06, vig: .62, ca: .35, distort: .05,
      tint: [1.03, .99, .95], lift: [.004, .005, .009], gain: [1.02, 1, .97], contrast: 1.08, sat: 1.0,
    };
  },
  subs: [[1.5, 3.0, '雨还在下。'], [3.8, 6.3, '这一次，没人告诉我该去哪。']],
  frag: D_SKY + `
// ===================================================== S12 旧港
// iP[0]: t, 摘帽抬起, 摘帽放下, 义眼红光 | iP[1]: 右眼睁开, 拼画进度, 蹬车时间, 车流上电 | iP[2]: 红窗, 镜头方位角, 视线方向 xz
const float SILL=1.0, SEA=-2.2;
const vec3 PO=vec3(0.,SILL-.43,-.13);            // 鹈鹕模型原点（脚底；身体下半截藏进门槛 = 坐姿）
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
uniform sampler2D uS12;                           // 画布区每个窗格的点亮时刻（S12.bind 每帧更新）：r = 时刻×170/255（1 = 不在笔画上），g = 眼睛那一格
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
// ------------------------------------------------ 模型坐标 ↔ 世界（与 pelican.glsl 的 sdPelican 内部头部变换一致）
vec3 toModel(vec3 p){ vec3 q=p-PO; q.xz=rot(PYAW)*q.xz; return q; }
vec3 dirToModel(vec3 d){ d.xz=rot(PYAW)*d.xz; return d; }
vec3 modelToWorld(vec3 q){ q.xz=q.xz*rot(PYAW); return q+PO; }
vec3 dirModelToWorld(vec3 d){ d.xz=d.xz*rot(PYAW); return d; }
vec3 headDirToModel(vec3 h){ h.yz=rot(-PS.headPitch*.9)*h.yz; h.xz=rot(PS.headYaw)*h.xz; return h; }
vec3 headToModel(vec3 h){
  float pitch=PS.headPitch;
  vec3 nTop=vec3(0,.38-max(pitch,0.)*.06,.07+pitch*.07);
  return headDirToModel(h)+vec3(0,.99,0)+nTop+vec3(0,.05,.02)-vec3(0,PS.crouch*.18,0);
}
vec3 modelToHead(vec3 q){
  float pitch=PS.headPitch;
  vec3 nTop=vec3(0,.38-max(pitch,0.)*.06,.07+pitch*.07);
  vec3 h=q+vec3(0,PS.crouch*.18,0)-vec3(0,.99,0)-nTop-vec3(0,.05,.02);
  h.xz*=rot(PS.headYaw); h.yz*=rot(-pitch*.9);
  return h;
}
vec3 rotAx(vec3 v,vec3 a,float g){ return v*cos(g)+cross(a,v)*sin(g)+a*dot(a,v)*(1.-cos(g)); }

// ------------------------------------------------ 礼帽（独立部件：造型与 pelican.glsl 的帽子完全相同，可摘下）
vec2 sdHatL(vec3 hp){
  float r2=length(hp.xz);
  float curl=hp.x*hp.x*1.3-max(hp.z,0.)*hp.z*.7;
  float brim=sdCylY(vec3(hp.x,hp.y-curl,hp.z),.005,.205)-.003;
  vec3 cp=hp; cp.x*=1.12;
  float crown=sdRoundCone(cp,vec3(0,.01,0),vec3(0,.09,0),.098,.084)/1.12;
  crown=smax(crown,hp.y-.128,.022);
  crown=smax(crown,-sdEllipsoid(hp-vec3(0,.142,-.005),vec3(.022,.03,.075)),.02);
  float hat=min(brim,crown);
  float band=max(abs(hp.y-.026)-.0065,r2*1.06-.1); band=max(band,-(r2*1.06-.093));
  return band<hat?vec2(band,41.):vec2(hat,40.);
}
vec3 hatLocal(vec3 p){ vec3 d=p-HAT_O; return vec3(dot(d,HAT_X),dot(d,HAT_Y),dot(d,HAT_Z)); }

// ------------------------------------------------ 车厢（1987 年银河线，车尾那节，车门敞开）
float sdTrain(vec3 p,out float m){
  m=20.;
  vec3 q=p-vec3(14.,2.2,1.45);
  float body=sdRoundBox(q,vec3(15.25,1.62,1.45),.32);
  body=smax(body,length(vec2(q.z*.85,q.y+2.4))-4.05,.3);            // 车顶圆弧
  float shell=abs(body+.04)-.04;
  float door=sdBox(p-vec3(0.,1.98,0.),vec3(.56,.98,.5));
  shell=max(shell,-door);
  float wx=p.x-1.2; float wi=floor(wx/1.55); float wfx=wx-wi*1.55-.775;
  float win=sdRoundBox(vec3(wfx,p.y-2.32,p.z),vec3(.56,.42,.12),.08);
  win=max(win,-(p.x-1.15));
  float d=max(shell,-win);
  float glass=max(abs(p.z-.05)-.006,win);                // 车窗玻璃：窗洞里的一片薄板
  if(glass<d){ d=glass; m=21.; }
  float floor_=max(abs(p.y-SILL+.03)-.03,max(abs(p.x-14.)-15.2,abs(p.z-1.45)-1.4));
  if(floor_<d){ d=floor_; m=23.; }
  float inner=max(abs(p.z-2.75)-.05,max(abs(p.x-14.)-15.2,abs(p.y-2.2)-1.6));
  if(inner<d){ d=inner; m=22.; }
  float sill=sdBox(p-vec3(0.,SILL-.02,.03),vec3(.6,.025,.08));
  if(sill<d){ d=sill; m=24.; }
  float skirt=sdBox(p-vec3(14.,.45,1.45),vec3(15.,.25,1.25));
  if(skirt<d){ d=skirt; m=25.; }
  return d;
}
// 站牌：栈桥尽头，两根锈铁立柱 + 搪瓷牌（局部坐标 x 沿画面向右，z 朝向镜头）
const vec3 SIGNP=vec3(-5.05,0.,1.3);
vec3 signLocal(vec3 p){ vec3 s=p-SIGNP; return vec3(dot(s.xz,vec2(-.415,-.91)),s.y,dot(s.xz,vec2(.91,-.415))); }
float sdSign(vec3 p,out float m){
  vec3 sp=signLocal(p);
  float post=min(sdCylY(sp-vec3(-.4,.75,0.),.75,.028),sdCylY(sp-vec3(.4,.75,0.),.75,.028));
  m=27.;
  float board=sdRoundBox(sp-vec3(0.,1.5,0.),vec3(.5,.13,.025),.012);
  if(board<post){ m=28.; return board; }
  return post;
}
vec2 map(vec3 p){
  float m; vec2 r=vec2(1e9,0.);
  float dp=sdPelican(toModel(p),PS,m); r=vec2(dp,m);
  float hb=length(p-HAT_O)-.24;
  if(hb<r.x){ vec2 h=sdHatL(hatLocal(p)); if(h.x<r.x) r=h; }
  float dt=sdTrain(p,m); if(dt<r.x) r=vec2(dt,m);
  float ds=sdSign(p,m); if(ds<r.x) r=vec2(ds,m);
  return r;
}

// ------------------------------------------------ 对岸：熄灭的澜港（2D 程序化天际线，与 S01 同一函数）
vec3 skyline(vec2 q,float fw){
  float t=iP[0].x, prog=iP[1].y, spinT=iP[1].z, traffic=iP[1].w, red=iP[2].x;
  float crank=-.6-spinT*1.15, spin=crank*2.6;
  float hy=max(q.y,0.);
  // 夜空：断电后不再有霓虹光污染，只剩雨雾钢蓝的低云；拼画亮起后，云底被它染上一层暖光
  vec3 col=mix(vec3(.022,.034,.05),vec3(.003,.005,.01),smoothstep(0.,380.,hy));
  float cl=noise2(q*vec2(.006,.016)+vec2(t*.012,0.));
  col+=vec3(.014,.02,.028)*smoothstep(.42,.85,cl)*smoothstep(80.,220.,hy)*smoothstep(520.,260.,hy);
  vec2 cC=FPO+vec2(5.,-100.)*FPS*-1.; cC=vec2(FPO.x+5.*FPS,FPO.y+100.*FPS);
  float glow=exp(-length((q-cC)*vec2(.007,.011)))*prog;
  col+=vec3(.05,.032,.016)*glow*(.6+.8*smoothstep(.4,.8,cl));
  col+=vec3(.012,.02,.03)*exp(-hy*.02);                              // 贴水的雨雾
  vec2 eQ=FPO+vec2(${FLATPEL.eye[0]}.,${-FLATPEL.eye[1]}.)*FPS;
  col+=vec3(1.,.08,.04)*red*.12*exp(-length(q-eQ)*.12);               // 红窗在雨雾里的一圈光晕
  // 画布区（近层被强制为高楼）
  vec4 canv=vec4(FPO.x-210.*FPS,FPO.x+222.*FPS,FPO.y+222.*FPS,30.);   // 车轮/身体所在区间：楼顶刚好盖住身体
  vec3 canvHi=vec3(FPO.x-40.*FPS,FPO.x+215.*FPS,FPO.y+288.*FPS);         // 颈/头/喙所在区间：更高的塔楼
  // 最远处：雨雾里若隐若现的山脊与第三层楼影（空气透视，让天际线有纵深）
  float ridge=55.+70.*noise2(vec2(q.x*.0016,3.))+25.*noise2(vec2(q.x*.006,7.));
  float far3=step(fract(q.x/19.)*0.+0.,1.)*(38.+60.*hash11(floor(q.x/19.)*1.31));
  float m3=smoothstep(fw,-fw,q.y-max(ridge,far3*step(.35,hash11(floor(q.x/19.)*7.7))));
  col=mix(col,vec3(.018,.027,.04)+vec3(.03,.02,.01)*glow*.6,m3*.85);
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
    float on=0.; vec3 wc=mix(vec3(1.,.7,.42),vec3(1.,.88,.72),hw)*(1.+1.1*hash12(cid+3.1)*hash12(cid+3.1));
    if(L==1){
      // 按笔画顺序点亮：窗格中心 → 扁平鹈鹕坐标 → flatPelLit 给出它被点亮的时刻
      ivec2 tc=ivec2(cid)-ivec2(LT_C0,0);
      if(tc.x>=0&&tc.y>=0&&tc.x<LT_W&&tc.y<LT_H){
        vec4 e=texelFetch(uS12,tc,0);
        float lt=e.r>.99?9.:e.r*255./170.;
        float age=(prog-lt)*2.4;
        if(age>0.) on=age<.25?step(.4,fract(age*21.+hw)):1.;          // 起辉时闪两下
        if(e.g>.5){ on=0.; if(red>0.){ on=red; wc=vec3(1.,.07,.03)*8.; } }   // 最后一扇窗：眼睛的位置，红色
      }
    }
    // 断电后零星的几点烛光/应急灯
    float sp=step(.994,hash12(cid*3.3+fL*5.));
    bc+=vec3(.06,.036,.015)*glow*fL*.5;                                   // 拼画的暖光照亮周围湿漉漉的立面
    col=mix(col,bc,cov);
    col+=cov*(wc*on+vec3(.5,.3,.14)*sp*.5)*mix(w.x,.42,w.w);
    col+=cov*wc*on*(1.-mix(w.x,.42,w.w))*.07;                           // 亮窗把窗框、窗间墙也照亮一点
  }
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
    col+=(fk>.5?vec3(1.,.12,.05)*3.:vec3(1.,.88,.7)*3.5)*car*on2*(.6+.6*hv);
  }
  float lampU=fract(q.x/24.)-.5;
  col+=vec3(1.,.55,.2)*2.5*exp(-(lampU*lampU*576.+(q.y-15.)*(q.y-15.))/max(fw*fw*.8,.1))*step(q.x,xon-30.)*step(0.,traffic);
  // 港内零星的航标灯/渔船灯
  { float cx=floor(q.x/37.); vec3 hb=hash32(vec2(cx,5.)); vec2 bp=vec2((cx+hb.x)*37.,2.+hb.y*hb.y*6.);
    float bl=exp(-dot(q-bp,q-bp)/max(fw*fw*1.2,.4))*step(.62,hb.z);
    col+=mix(vec3(1.,.62,.3),vec3(.85,.9,1.),step(.9,hb.z))*bl*(1.1+1.4*hb.y); }
  return col;
}
// 视线方向 → 天际线坐标（x：沿方位角展开，画面中心 = 0；y：海面以上高度）
vec2 skyQ(vec3 ro,vec3 rd){
  float hz=max(length(rd.xz),1e-4);
  float az=atan(rd.x,rd.z)-iP[2].y; az=mod(az+PI,TAU)-PI;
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
    rp*=fz;
    vec3 n=normalize(vec3(g.x*.14*fz+rp.x*.5,1.,g.y*.4*fz+rp.y*.5));
    float F=fresnel(n,rd,.02);
    d=reflect(rd,n); d.y=abs(d.y);
    thr=vec3(.85,.9,1.)*mix(.18,.62,F);
    add=vec3(.0012,.0018,.0028)+vec3(.006,.003,.001)*iP[1].y*fz*.0;
    refl=1.;
    fw*=1.+tw*.003;
  }
  vec2 q=skyQ(ro,d);
  // 远处水面的倒影：被细浪拉成竖向的光条（倒影坐标在竖直方向上按水平细带抖动），横向只轻微摆动
  if(refl>.5){
    float row=log(tw)*70.;                                             // 一排排浪：沿水面距离
    float j=noise2(vec2(q.x*.025+t*.05,row+t*1.2))-.5, j2=noise2(vec2(q.x*.09-t*.1,row*2.7-t*2.1))-.5;
    q.y+=j*16.+j2*6.;
    q.x+=j2*1.6;
    fw=max(fw,2.2);                                                     // 倒影里窗格糊成一片（看到的是倒挂的鹈鹕轮廓，而不是一格格窗）
  }
  return add+thr*skyline(q,fw);
}

// ------------------------------------------------ 光照
float lampCone(vec3 p){ vec3 l=normalize(p-LAMP); return smoothstep(.55,.85,dot(l,normalize(LAMPD))); }
float hatShadow(vec3 p){
  // 帽檐的解析阴影：从表面点射向钠灯，与帽檐圆盘（帽子局部坐标的 y=0 平面）求交
  vec3 h=hatLocal(p), l=normalize(LAMP-p); l=vec3(dot(l,HAT_X),dot(l,HAT_Y),dot(l,HAT_Z));
  if(abs(l.y)<1e-3) return 1.;
  float s=-h.y/l.y; if(s<0.) return 1.;
  vec3 x=h+l*s; float r=length(x.xz);
  return mix(1.,.06,smoothstep(.215,.19,r));
}
vec3 lighting(vec3 p,vec3 n,vec3 rd,vec3 alb,float rough,float sh){
  vec3 c=alb*SKYC*(n.y*.4+.6);                                       // 夜空冷色环境
  c+=alb*vec3(.03,.05,.08)*sat(dot(n,vec3(-S12D.x,0.,-S12D.y)*-1.))*.6; // 海湾方向的冷色天光（轮廓）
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
  PS=pelPose(); PS.headPitch=-.04+.03*sin(t*.5)+.05*smoothstep(6.,7.5,t); PS.headYaw=.05*sin(t*.3); PS.coat=.05;
  PS.hat=0.; PS.eyeGlow=iP[0].w;
  // ---- 礼帽的世界坐标系：戴在头上（与 pelican.glsl 同一位置）→ 抬起 → 向他身后放下
  {
    vec3 c=vec3(0,.072,-.012);
    vec3 ex=vec3(1,0,0), ey=vec3(0,1,0), ez=vec3(0,0,1);
    ey.yz=rot(-.16)*ey.yz; ez.yz=rot(-.16)*ez.yz;
    HAT_O=modelToWorld(headToModel(c));
    HAT_X=dirModelToWorld(headDirToModel(ex)); HAT_Y=dirModelToWorld(headDirToModel(ey)); HAT_Z=dirModelToWorld(headDirToModel(ez));
    float kl=iP[0].y, ka=iP[0].z;
    vec3 back=normalize(vec3(S12D.x,0.,S12D.y));                    // 远离镜头的方向
    vec3 ax=normalize(cross(vec3(0,1,0),back));
    float g=-.45*kl-.5*ka;
    HAT_X=rotAx(HAT_X,ax,g); HAT_Y=rotAx(HAT_Y,ax,g); HAT_Z=rotAx(HAT_Z,ax,g);
    HAT_O+=vec3(0,.1,0)*kl+back*.32*ka+vec3(0,-.75,0)*ka*ka;
  }
  vec3 ro=iCamPos, rd=engineRay(fc);
  vec3 col=vec3(0); float depth=1e3;
  // ---- 喙尖那一滴水（解析小球）：3.0–4.6s 沿喙下缘滑到喙尖，之后挂着、慢慢长大，将落未落
  float dropK=smoothstep(3.,4.6,t);
  vec3 dropH=mix(vec3(.028,-.07,.29),vec3(0.,-.128,.503),dropK);
  float dropR=mix(.0055,.0085,smoothstep(4.6,9.5,t));
  DROPW=modelToWorld(headToModel(dropH));
  DROPS=vec3(dropR,dropR*mix(1.,1.25,dropK),dropR);
  // ---- 主步进
  // ---- 站台（解析平面）：y=0，车尾外 5.2m 处结束，之后是海
  float tPl=rd.y<0.?-ro.y/rd.y:1e9; vec3 pPl=ro+rd*tPl;
  bool onPl=(pPl.x>-5.2&&pPl.z<0.&&pPl.z>-4.)||(pPl.x>-5.75&&pPl.x<-1.4&&pPl.z<1.9&&pPl.z>-4.);   // 站台 + 车挡外的一小段栈桥
  float tMax=min(40.,onPl?tPl:1e9);
  // 步进 + 法线放在同一个循环里：命中后再走 4 步四面体法线采样 → map() 在源码里只出现一次（Intel/ANGLE 编译快一倍）
  float tt=0., mh=-1.; vec3 nAcc=vec3(0); int ph=-1;
  for(int i=ZERO;i<100;i++){
    vec3 e=.5773*(2.*vec3(float(((ph+3)>>1)&1),float((ph>>1)&1),float(ph&1))-1.);
    vec2 h=map(ro+rd*tt+(ph>=0?e*.0007:vec3(0)));
    if(ph>=0){ nAcc+=e*h.x; ph++; if(ph>3) break; continue; }
    if(abs(h.x)<.0005*tt+.0003){ mh=h.y; ph=0; continue; }
    tt+=h.x*.95; if(tt>tMax||i>95) break;
  }
  vec3 nHit=nAcc/max(length(nAcc),1e-9);
  bool plat=tPl<1e8&&onPl&&(mh<0.||tPl<tt);
  if(plat){ mh=26.; tt=tPl; }
  // 雨点涟漪只算一次：命中站台 → 站台积水；否则（看向海面）→ 海面
  {
    float tw=rd.y<0.?(SEA-ro.y)/rd.y:0.;
    vec2 rq=plat?pPl.xz*4.:(ro+rd*tw).xz*1.2;
    RIP=(plat||(mh<0.&&rd.y<-.0004))?ripZ(rq,t,plat?.55:.6):vec2(0);
  }
  // 水滴求交
  vec3 oc=(ro-DROPW)/DROPS, dd=rd/DROPS; float qa=dot(dd,dd), qb=dot(oc,dd), qc=dot(oc,oc)-1., qh=qb*qb-qa*qc;
  float tDrop=qh>0.?(-qb-sqrt(qh))/qa:-1.;
  bool hitDrop=tDrop>0.&&(mh<0.||tDrop<tt);
  vec3 secDir=rd; vec3 secW=vec3(1.); vec3 secO=ro;          // 唯一一次 farField 调用的方向与权重
  if(hitDrop){
    vec3 p=ro+rd*tDrop, n=normalize((p-DROPW)/(DROPS*DROPS)); depth=tDrop;
    float F=fresnel(n,rd,.02);
    vec3 r1=refract(rd,n,1./1.33);
    secDir=normalize(r1-n*.6); secO=p; secW=vec3(1.,.9,.8)*(1.-F)*.9;    // 透过水滴看到倒置的远景
    vec3 l=normalize(LAMP-p);
    col=LAMPC*.06*pow(max(dot(reflect(rd,n),l),1e-6),400.)*6.+LAMPC*.02*pow(max(dot(r1,l),1e-6),20.);
    col+=vec3(1.,.6,.3)*F*.12;
  }else if(mh>=0.){
    vec3 p=ro+rd*tt; depth=tt;
    vec3 n=mh==26.?vec3(0,1,0):nHit;
    // 统一结构：各材质只给出 alb / rough / 阴影 / 自发光 → 末尾只调用一次 lighting()（编译快）
    vec3 alb=vec3(.1), emi=vec3(0), eyeC=vec3(0); float rough=.5, sh=1., lid=0., rw=0., f0=.05;
    // 只算一次的 fbm：按材质选择采样坐标
    vec2 fa=mh==26.?p.xz*1.3:(mh>=27.&&mh<30.?signLocal(p).xy*vec2(8.,14.):p.xy*vec2(1.6,.5));
    float g=fbmZ(fa);
    if(mh<15.){
      vec3 q=toModel(p), nq=dirToModel(n);
      PelMat pm=pelMaterial(mh,q,nq,PS);
      if(mh==2.||mh==14.) pm.alb*=.62;                                  // 湿羽毛偏暗
      if(mh==11.){ pm.rough=max(pm.rough,.45); pm.alb*=.4; }
      sh=hatShadow(p);
      rough=pm.rough*.7; alb=pm.alb; emi=pm.emi;                        // 淋湿：更光滑
      if(mh==4.) emi+=pm.alb*LAMPC*.025*sat(dot(n,normalize(LAMP-p))*.5+.5)*vec3(1.,.5,.3)*sh;   // 喉囊 wrap 光（次表面）
      vec3 hq=modelToHead(q);
      if(mh==2.||mh==14.||mh==3.){                                      // 摘帽后：雨点打在头顶和喙上的细碎溅光
        float cellv=hash13(floor(hq*70.)+floor(t*9.)*vec3(1.7,3.1,5.3));
        float spark=step(.985,cellv)*smoothstep(.0,.04,hq.y+.02*step(2.5,mh))*iP[0].z;
        emi+=vec3(1.,.78,.5)*spark*1.2*lampCone(p);
      }
      if(mh==7.){                                                       // 右眼（生物眼）：琥珀色虹膜 + 眼睑
        vec3 he=hq-vec3(-.068,.025,.045);
        float open=iP[1].x;
        lid=smoothstep(.0015,-.0015,he.y-mix(-.0125,.0115,open)+abs(he.z)*.15);
        float ir=length(he.yz);
        vec3 iris=vec3(1.,.6,.22)*(.6+.4*smoothstep(.009,.004,ir))*smoothstep(.0108,.009,ir);
        iris*=smoothstep(.0022,.0034,ir);
        eyeC=iris*(.5+1.6*sh)+iris*.5+vec3(1.)*pow(max(dot(reflect(rd,n),normalize(LAMP-p)),1e-6),300.)*3.;
        alb=vec3(.22,.18,.15); rough=.6;
      }
      f0=.04; rw=fresnel(n,rd,.04)*(1.-rough)*.45;
    }else if(mh>=40.){                                                  // 礼帽：湿毛毡 + 旧黑缎帽带
      vec3 hp=hatLocal(p);
      float gh=noise3(hp*160.)*.5+noise3(hp*30.)*.5;
      alb=mh==41.?vec3(.012,.011,.012):vec3(.03,.028,.032)*(.75+.5*gh);
      rough=mh==41.?.25:.55;
      emi=vec3(1.,.55,.2)*pow(1.-sat(dot(n,-rd)),4.)*.03*lampCone(p);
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
        emi=vec3(1.,.48,.18)*(.035+.07*smoothstep(3.,1.8,p.y))*(1.-.6*seat);
        alb=vec3(.05); rough=.8;
      }else if(mh==23.){ alb=vec3(.06,.05,.045); rough=.5; }
      else if(mh==24.){ alb=vec3(.3,.3,.32)*(.6+.4*noise2(p.xz*60.)); rough=.3; }
      else if(mh==25.){ alb=vec3(.01); rough=.9; }
      else if(mh==26.){                                   // 湿混凝土站台：积水 + 雨点涟漪 + 黄色安全线（引导线）
        alb=vec3(.045,.043,.04)*(.6+.7*g);
        float pud=smoothstep(.42,.6,noise2(p.xz*.5+7.));
        float edgeL=smoothstep(.02,.0,abs(p.z+.62)-.06)*step(-5.,p.x);
        alb=mix(alb,vec3(.32,.22,.04)*(.7+.3*g),edgeL*(1.-pud*.6));
        vec2 rp=RIP;
        n=normalize(vec3(rp.x*(.2+pud),1.,rp.y*(.2+pud)));
        rough=mix(.5,.04,pud); f0=mix(.04,.25,pud);
      }else if(mh==27.){ alb=vec3(.12,.05,.025)*(.6+.8*g); rough=.7; }
      else if(mh==28.){                                   // 搪瓷站牌「旧港·终点站」：深蓝底白字，边缘掉瓷生锈，顶上一盏小灯
        vec3 sp=signLocal(p)-vec3(0.,1.5,0.);
        vec2 uv=vec2((sp.x+.43)/.145,(sp.y+.072)/.145);
        vec2 gl=txt(uv,T_S12SIGN);
        float chip=smoothstep(.6,.75,g)+smoothstep(.85,.98,abs(sp.x)/.5)*.6;
        float frame=step(.47,abs(sp.x))+step(.1,abs(sp.y));
        alb=mix(vec3(.02,.04,.09),vec3(.8,.78,.72),gl.x);
        alb=mix(alb,vec3(.12,.05,.025),sat(chip)*.8);
        alb=mix(alb,vec3(.06),step(.5,frame));
        rough=.35;
        if(sp.z>0.&&frame<.5) emi=vec3(1.,.75,.45)*(.06+.5*gl.x)*(.7+.3*smoothstep(.1,-.1,sp.y));
      }
      rw=fresnel(n,rd,f0)*(1.-rough)*(mh==26.?1.:.8);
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
    vec3 ew=modelToWorld(headToModel(vec3(.075,.025,.05)));
    col+=vec3(1.,.08,.04)*pointGlow(ro,rd,depth+.25,ew,.018)*iP[0].w*1.1;
  }
  // ---- 钠灯光锥：雨夜里的体积光（解析采样，不调用 map）
  {
    vec3 acc=vec3(0);
    float tmax=min(depth,14.);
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
  O=vec4(col,depth);
}
`.replace(/S12D/g, 'iP[2].zw')
});
