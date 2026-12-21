/* =====================================================================
   S06「第七节车厢」 —— 同时定义 C 组「第 7 节车厢」母版（S07 / S09 / S13 复用，构建时必须带上 S06）
   车厢坐标：地板 y=0，过道中心 x=0，车厢沿 z（远端 z=-9.5，近端 z=8）；S06 相机朝 -z 看。
   座椅：双人座单元，面朝 +z；第 0 排（z=2.0）两侧反向（面朝 -z、椅背朝 +z）——+x 侧靠过道那一座就是 7-0，
   上面坐着那台米色 CRT（屏幕朝 -z）。第 0 排背后（z≈2.3..4.2）是两侧开门的车门区；+x 侧第 -1 排空着，他就站在那里。
   性能结构（Intel 核显 / ANGLE-D3D11 编译时间与帧时间）：
     · 车厢壳（地板/侧墙/拱顶/端墙/窗洞/舱口）全部解析求交；车厢细节（座椅、顶部吊具、CRT、电缆）一个 SDF 步进；
     · 鹈鹕（含腿、右臂、左轮）是独立的第二个步进，只在视线穿过他的包围圆柱时才执行（大部分像素完全不碰角色 SDF）；
     · 顶灯倒影按水面反射方向投影；S07 的玻璃二次射线和前景共用角色步进。
   场景文字（LED 线路牌、铭牌、7-0 座号、车厢广告）画在一张静态画布图集上（uT7S），
   CRT 屏幕内容由各镜头在 2D 画布上绘制（uT7C，640×480），在着色器里贴到曲面屏上并加扫描线/荧光粉/桶形畸变。
   共享：T7（JS 常量/相机/工具）、T7HUD（叠加层样式）、T7TEX（纹理）、T7GLSL(flags)（GLSL 母版）。
   ===================================================================== */
const T7 = {
  TW: 1.42, TGL: 1.50, TH: 2.30, SZ0: 2.0, SP: .95, HATCHZ: -6.2, DOORZ: 3.42,
  DOME: [0, 2.04, 1.45], CRT: [.67, .67, 1.80], CRTTILT: .2,
  STAND: [.30, 0, 1.0], STANDYAW: .42,   // S06 末，尚未绕过座椅
  AIM: [.606, 0, .89], AIMYAW: .17,       // S07 瞄准后至 S09 扣扳机
  /* S06 相机（S13 用 still=true 的末帧机位） */
  camS06(t, still) {
    if (still) t = 7;
    const k = clamp(t / 7), e = k * k * (3 - 2 * k) * .55 + k * .45;
    const z = lerp(1.45, 4.12, e) + 1.08 * sstep(4.45, 7.45, t);
    const breath = still ? 0 : 1 - sstep(6.3, 7, t);
    const sh = vmul(vadd(shake(t, .007, .3, 3), shake(t, .0015, 5.5, 11)), breath);
    const bump = breath * -.004 * Math.exp(-((t * 1.13 + .3) % 1) * 10);            // 轨缝颠簸
    const y = 1.17 + bump - .12 * sstep(5.2, 7, t);
    return { pos: vadd([0, y, z], sh), tar: [sh[0] * .3, y + .12 - .63 * sstep(5.25, 7, t) + sh[1] * .5, z - 12], lens: 24 };
  },
  /* 鹈鹕局部 → 世界（忽略走路时的轻微侧倾） */
  toWorld(P, yaw, l) { const c = cos(yaw), s = sin(yaw); return [P[0] + c * l[0] + s * l[2], P[1] + l[1], P[2] - s * l[0] + c * l[2]]; },
  crtN: [0, sin(.2), -cos(.2)],
};

/* ---------- 纹理：静态标签图集 uT7S（1024×512，8 行，每行 64px）+ CRT 光栅 uT7C（640×480） ---------- */
const T7TEX = (() => {
  const LBL = ['银河线 → 终点：旧港', 'ギンガセン → キュウコウ', '司辰 · 车载核心 · REV 7', '7-0', '義體維修 · 24H', '鹈鹕快递 · 喉囊即达', '銀河線 · 澜港 1987', '请勿倚靠车门'];
  const S = document.createElement('canvas'); S.width = 1024; S.height = 512;
  const sc = S.getContext('2d'), W = [];
  sc.fillStyle = '#000'; sc.fillRect(0, 0, 1024, 512); sc.fillStyle = '#fff'; sc.textBaseline = 'middle';
  LBL.forEach((s, i) => { sc.font = `700 46px ${FONT_SANS}`; sc.fillText(s, 6, i * 64 + 34); W.push(min(1, (sc.measureText(s).width + 12) / 1024)); });
  const C = document.createElement('canvas'); C.width = 640; C.height = 480;
  const cc = C.getContext('2d');
  let st = null, ct = null, key = null;
  function mk() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function up(t, cv) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D);
  }
  return {
    W, ctx: cc,
    /* 在镜头的 params(t, s) 里调用：k 为画面内容的键（变化时才重画上传），draw(ctx,640,480) 画 CRT 光栅（可省略） */
    bind(s, k, draw) {
      if (!s || !s.P || !s.P.prog) return;
      gl.activeTexture(gl.TEXTURE4);
      if (!st) { st = mk(); up(st, S); }
      if (draw) { gl.activeTexture(gl.TEXTURE5); if (!ct) ct = mk(); if (k !== key) { draw(cc, 640, 480); up(ct, C); key = k; } }
      gl.useProgram(s.P.prog);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, st);
      let l = gl.getUniformLocation(s.P.prog, 'uT7S'); if (l) gl.uniform1i(l, 4);
      if (ct) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, ct); l = gl.getUniformLocation(s.P.prog, 'uT7C'); if (l) gl.uniform1i(l, 5); }
      gl.activeTexture(gl.TEXTURE0);
    },
    // 文字和光标未变时复用显存中的光栅。时间可以倒放或跳转。
    display(s, t, lines, options) {
      const state = lines.map(([start, str, opt]) =>
        t < start ? 0 : min([...str].length, 1 + floor((t-start)*(opt.cps || 16))));
      const blink = (t * 2.2) % 1 < .55;
      this.bind(s, [s.id, ...state, blink].join('/'), c => this.term(c, t, lines, options));
    },
    /* CRT 终端排版：lines=[[t0, str, opt]...]，逐字打出、行行累积、光标闪烁 */
    term(c, t, lines, o = {}) {
      const W = 640, H = 480;
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      const x0 = o.x || 44, y0 = o.y || 92, lh = o.lh || 52;
      if (o.head) { c.font = `500 17px ${FONT_MONO}`; c.fillStyle = 'rgba(0,255,0,.55)'; c.fillText(o.head, x0, 46); c.fillRect(x0, 56, W - 2 * x0, 2); }
      let cur = o.cursor0 ? [x0, y0, 30, false] : null;
      lines.forEach((L, i) => {
        const [t0, str, lo = {}] = L; if (t < t0) return;
        const size = lo.size || 30;
        c.font = `${lo.weight || 600} ${size}px ${/[　-鿿＀-￯]/.test(str) ? FONT_SANS : FONT_MONO}`;
        const s = [...str].slice(0, 1 + floor((t-t0)*(lo.cps || 16))).join('');
        const y = y0 + (lo.row == null ? i : lo.row) * lh;
        c.fillStyle = lo.color || '#00ff00'; c.fillText(s, x0, y);
        cur = [x0 + c.measureText(s).width + 4, y, size, s.length < [...str].length];
      });
      if (cur && (cur[3] || (t * 2.2) % 1 < .55)) { c.fillStyle = '#00ff00'; c.fillRect(cur[0], cur[1] - cur[2] * .78, cur[2] * .55, cur[2] * .92); }
    },
  };
})();

/* ---------- 叠加层样式（C 组共用）：司辰红 HUD、CRT 磷光绿终端字 ---------- */
const T7HUD = {
  red: '#ff3b30', green: '#7dff9e',
  /* 竖线 + 大字 + 等宽小字 的信息块 */
  tag(ctx, x, y, big, small, a, o = {}) {
    if (a <= 0) return;
    const col = o.color || T7HUD.red;
    HUD.line(ctx, x, y - (o.size || 30) - 2, x, y + (small ? 24 : 6), { color: col, alpha: a * .9, width: 2, glow: 8 });
    HUD.text(ctx, big, x + 16, y, { size: o.size || 30, color: col, alpha: a, glow: 14, family: FONT_SANS, weight: 300, spacing: 4 });
    if (small) HUD.text(ctx, small, x + 17, y + 22, { size: 12, color: col, alpha: a * .6, glow: 4, spacing: 3 });
  },
  /* 开场闪烁：出现时的前 .2s 像坏灯管一样闪 */
  flick(tt) { return tt < 0 ? 0 : tt < .22 ? (hash(floor(tt * 50) + 3) > .45 ? 1 : .15) : 1; },
  /* CRT 绿字的叠加层同步版：磷光绿、逐字打出、光标；lines=[[t0,str]...] */
  term(ctx, t, lines, x, y, o = {}) {
    const size = o.size || 30, lh = o.lh || size * 1.65, cps = o.cps || 16, sp = o.spacing == null ? 2 : o.spacing;
    let last = null;
    lines.forEach((L, i) => {
      const [t0, str] = L; if (t < t0) return;
      const s = [...str].slice(0, 1 + floor((t-t0)*(L[2]?.cps || cps))).join(''), a = (o.alpha == null ? 1 : o.alpha) * (t - t0 < .06 ? .4 : 1);
      const yy = y + i * lh, fam = /[　-鿿＀-￯]/.test(str) ? FONT_SANS : FONT_MONO;
      HUD.text(ctx, s, x, yy, { size, color: T7HUD.green, alpha: a, glow: 16, glowColor: '#22ff66', family: fam, weight: 400, spacing: sp });
      ctx.save(); ctx.font = `400 ${size}px ${fam}`; const w = [...s].reduce((acc, c) => acc + ctx.measureText(c).width + sp, 0); ctx.restore();
      last = [x + w + 4, yy, s.length < [...str].length];
    });
    if (last && (last[2] || (t * 2.2) % 1 < .55)) { ctx.save(); ctx.fillStyle = T7HUD.green; ctx.shadowColor = '#22ff66'; ctx.shadowBlur = 14; ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha; ctx.fillRect(last[0], last[1] - size * .8, size * .5, size * .9); ctx.restore(); }
  },
  /* 故障文字：横向撕裂 + RGB 错位 + 抖动 */
  glitchText(ctx, str, x, y, t, a, o = {}) {
    if (a <= 0) return;
    const size = o.size || 34, k = o.k == null ? 1 : o.k;
    const j = (hash(floor(t * 30) + 1.7) - .5) * 10 * k, jy = (hash(floor(t * 30) + 7.3) - .5) * 4 * k;
    const f = { size, family: FONT_SANS, weight: o.weight || 500, spacing: o.spacing || 6, align: o.align || 'left', glow: 10 };
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    HUD.text(ctx, str, x + j - 4 * k, y + jy, Object.assign({}, f, { color: '#ff2050', alpha: a * .7 }));
    HUD.text(ctx, str, x + j + 4 * k, y + jy, Object.assign({}, f, { color: '#20e0ff', alpha: a * .45 }));
    ctx.restore();
    HUD.text(ctx, str, x + j, y + jy, Object.assign({}, f, { color: o.color || T7HUD.red, alpha: a }));
    const n = 3 + floor(hash(floor(t * 20)) * 3);
    for (let i = 0; i < n; i++) {
      const hy = hash(floor(t * 24) * 3.1 + i * 7.7), hh = 3 + hash(i * 3.3 + floor(t * 24)) * 7, dx = (hash(i + floor(t * 24) * 1.3) - .5) * 60 * k;
      if (hash(i * 9.1 + floor(t * 12)) > .55 * k + .2) continue;
      ctx.save(); ctx.beginPath(); ctx.rect(x - 16, y - size + hy * size * 1.2, (size+6)*str.length+45, hh); ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,.85)'; ctx.fillRect(x - 16, y - size + hy * size * 1.2, (size+6)*str.length+45, hh);
      HUD.text(ctx, str, x + j + dx, y + jy, Object.assign({}, f, { color: '#ffd0d0', alpha: a }));
      ctx.restore();
    }
  },
};

/* 按镜头裁剪。CABIN 远景，PEL 角色，CLOSE 近景，CRT 动态屏。 */
const T7GLSL = flags => {
  const all = flags.split(' ');
  return all.map(f => `#define T7_${f}`).join('\n') + `
// ======================== 第 7 节车厢（C 组母版：S06 / S07 / S09 / S13） ========================
#define TW 1.42
#define TGL 1.50
#define TH 2.30
#define RC .62
#define ZA (-9.5)
#define ZB 8.0
#define SP .95
#define SZ0 2.0
#define TUB0 (-9.)
#define TUBP 1.25
#define HATCHZ (-6.2)
#define DOORZ 3.42
const vec3 DOMEP=vec3(0.,2.04,1.45);
#ifdef T7_AFTER
const vec3 CRTC=vec3(.67,.67,2.20); // 7-0 绕立柱转过半圈，屏幕相对座位的偏移不变
#else
const vec3 CRTC=vec3(.67,.67,1.80);
#endif
#define CRTTILT .2
uniform sampler2D uT7S;
#ifdef T7_CRT
uniform sampler2D uT7C;
#endif
const float LBW0=${T7TEX.W[0].toFixed(4)}, LBW1=${T7TEX.W[1].toFixed(4)};

vec3 CRTL;
float LIGHTN;
#define T7TIME iTime
float sdCylZ(vec3 p,float r,float h){ vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h); return min(max(d.x,d.y),0.)+length(max(d,0.)); }
float rowK(float z){ return clamp(floor((z-SZ0)/SP+.5),-11.,5.); }
// 第 k 排的座椅：0 无 / 1 面朝 +z / -1 反向（面朝 -z）
float rowType(float k,float sx){ if(k==1.||k==2.) return 0.; if(k==0.) return -1.; if(k==-1.&&sx>0.) return 0.; return 1.; }
// 侧墙窗洞（负值在洞内）：每排一扇大窗；车门区是竖长的门窗
float winHole(float z,float y){
  float k=rowK(z), zl=z-(SZ0+k*SP);
  float w=(k==1.||k==2.)?1e3:sdBox2(vec2(zl,y-1.25),vec2(.31,.31))-.08;
  float dw=sdBox2(vec2(z-DOORZ,y-1.33),vec2(.19,.4))-.05;
  return min(w,dw);
}
// 静态标签图集：row 行号，uv∈[0,1]²（y 从上往下），返回字形覆盖
float t7lab(float row,vec2 uv,float lod){
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.) return 0.;
  return textureLod(uT7S,vec2(uv.x,(row+uv.y)/8.),lod).r;
}

vec3 iris9(vec2 uv,float iris,float turn){
  PelPose lens=pelPose(); lens.iris=iris; lens.irisRot=turn;
  vec3 leaf=pelIris(uv*.0108,lens);
  float r=length(uv);
  float edge=exp(-abs(leaf.z)*3900.);
  float v=leaf.y*(.1+.75*leaf.x)*smoothstep(.0,.07,leaf.x)+edge*1.3;
  return vec3(1.,.022,.009)*(v+1.4*exp(-r*6.)) + vec3(.4,.13,.06)*step(.955,r);
}
vec3 nightGlass(vec2 w){
  vec2 uv=w*vec2(1.,.85);
  float streak=noise2(uv*vec2(35.,3.)+vec2(0.,iTime*.9));
  uv+=.028*vec2(streak,noise2(uv*48.));
  float y=uv.y*32., z=uv.x*.56-iTime*6.2;
  vec2 cell=vec2(z+hash11(floor(y))*9.,y);
  float h=hash12(floor(cell));
  float blocks=noise2(vec2(z*.34,uv.y*3.4));
  float sweep=exp(-abs(fract(.2*z+uv.y*.13)-.5)*36.);
  vec3 neon=mix(vec3(.001,.41,.91),vec3(1.,.043,.098),smoothstep(.36,.67,hash11(floor(y))));
  vec2 u=fract(cell)-.5;
  float strip=(1.-smoothstep(.08,.49,abs(u.x)))*(1.-smoothstep(.24,.48,abs(u.y)));
  vec2 drop=fract(w*vec2(74.,32.)+vec2(0.,iTime*.57))-.5;
  float rain=exp(-dot(drop,drop)*28.)*step(.63,streak);
  vec3 band=neon*(.06+strip*step(.48,h)*1.62)*h*h*(.51+streak);
  return vec3(.012,.032,.067)+(band+vec3(.29,.55,.92)*sweep)*(.22+blocks)+rain*vec3(.23,.44,.57);
}
#ifdef T7_PEL
PelPose PS;
vec3 PELP,ARMS,ARME,ARMH,GUNO,GUNF,GUNU;
float PELYAW,WALKPH=0.,WALKAMT=0.,GUNON;
vec3 pelLocal(vec3 p){
  vec3 w=p-PELP; float c=cos(PELYAW), s=sin(PELYAW);
  vec3 l=vec3(c*w.x-s*w.z,w.y,s*w.x+c*w.z);
  return l;
}
void t7arm(vec3 H){
  vec3 S=vec3(-.215,.955-PS.crouch*.18,-.02);
  float L1=.25, L2=.26;
  vec3 d=H-S; float L=clamp(length(d),.12,L1+L2-.004); vec3 dn=d/max(length(d),1e-6); H=S+dn*L;
  float a=(L1*L1-L2*L2+L*L)/(2.*L); float hh=sqrt(max(L1*L1-a*a,0.));
  vec3 pole=normalize(vec3(-.5,-1.,-.35)); vec3 pv=pole-dn*dot(pole,dn); pv=pv/max(length(pv),1e-4);
  ARMS=S; ARME=S+dn*a+pv*hh; ARMH=H;
}
// 肘部外展时手腕向外让开长喙。先求手腕，再让枪管始终指向局部目标 T。
void t7aim(vec3 T,float reach,float lift){
  vec3 S=vec3(-.215,.955-PS.crouch*.18,-.02);
  vec3 d=normalize(T-S);
  vec3 H=S+d*reach+vec3(.05,-.02,0.);
  H=mix(H,vec3(-.468,1.134,.392),lift);
  vec3 f=normalize(T-H);
  vec3 u=normalize(cross(cross(f,vec3(.001,1.,0.)),f));
  t7arm(H-u*.05-f*.045);
  GUNON=1.; GUNO=H; GUNF=f; GUNU=u;
}

vec2 mapPel(vec3 p){
  vec3 q=pelLocal(p), a=pgUpper(q);
  // 双排扣风衣，肩膀到腰身收窄，下摆随步伐掀起。
  vec3 c=a; c.z*=1.36;
  float coat=sdTaper(c,vec3(0.,.50,0.),vec3(0.,.91,0.),.164,.219)/1.36;
  float hem=.246+.06*PS.coat+.015*sin(10.*a.x+PS.flap)*PS.coat;
  coat=min(coat,max(length(c.xz)-mix(hem,.17,sat((a.y-.25)*3.)),abs(a.y-.46)-.2)/1.4);
  float collar=sdTaper(a,vec3(0.,1.04,-.045),vec3(0.,1.15,-.06),.106,.15);
  coat=min(coat,max(collar,max(a.y-1.164+.21*a.z,a.z-.086+.23*abs(a.x))));
  coat=smin(coat,sdTaper(a,vec3(.2,.96,0.),vec3(.24,.5,.045-.136*WALKAMT*sin(WALKPH)),.083,.045),.037);
  vec2 r=vec2(coat,1.);
#ifdef T7_LEGS
  if(q.y<.44){
    float u=fract(WALKPH/TAU+step(0.,q.x)*.5);
    vec3 foot=vec3(.098,.055+.083*max(0.,-sin(u*TAU))*WALKAMT,.18*cos(u*TAU)*WALKAMT);
    vec3 leg=vec3(abs(q.x),q.yz);
    r=opU(r,vec2(sdCapsule(leg,foot,vec3(.09,.38,0.),.032),10.));
    r=opU(r,vec2(sdRoundBox(leg-foot-vec3(0.,-.031,.063),vec3(.06,.021,.096),.02),3.));
  } else r.x=min(r.x,q.y-.39);
#endif
  float neck=smin(sdTaper(a,PG_N0,PG_N1,.072,.062),sdTaper(a,PG_N1,PG_N2,.062,.055),.021);
  neck=smin(neck,sdTaper(a,PG_N2,PG_N3,.055,.046),.036);
  neck=smin(neck,sdTaper(a,PG_N3,PG_N4,.046,.048),.023);
  r=opU(r,vec2(neck,2.));
  vec3 h=pgHead(a);
  float hm=2.;
  if(length(h-vec3(0.,-.07,.17))<.52){
    float hd=pgHeadSDF(h,hm);
    vec3 hh=(a-PG_HAO)*PG_HAB; hh.yz*=rot(.2);
    // 帽檐只跟随部分点头角。在帽内收住头顶羽毛，避免抬眼时穿过毡布。
    if(hm==2.||hm==14.) hd=smax(hd,hh.y+.004,.008);
    if(hm==2.&&r.y==2.) r.x=smin(r.x,hd,.029);
    else r=opU(r,vec2(hd,hm));
    float hat=sdFedora(hh,hm);
    r=opU(r,vec2(hat,hm));
  } else r.x=min(r.x,.108);
  vec3 d=ARMH-ARME;
  float arm=smin(sdTaper(q,ARMS,ARME,.086,.069),sdTaper(q,ARME,ARMH-d*.24,.07,.054),.021);
  arm=min(arm,sdCapsule(q,ARMH-d*.37,ARMH-d*.31,.062));
  if(r.y==1.) r.x=smin(r.x,arm,.041);
  else r=opU(r,vec2(arm,1.));
  r=opU(r,vec2(sdCapsule(q,ARMH-d*.25,ARMH+d*.095,.033),10.));
  if(GUNON>.5){
    vec3 g=q-GUNO;
    g = vec3(dot(g,cross(GUNU,GUNF)),dot(g,GUNU),dot(g,GUNF));
#ifdef T7_CLOSE
    float gm;
    float gun=sdRevolver(g,gm);
    r=opU(r,vec2(gun,gm==16.?43.:44.));
#else
    float barrel=sdCylZ(g-vec3(0.,.017,.103),.021,.081);
    float drum=sdCylZ(g,.035,.043);
    float grip=sdCapsule(g,vec3(0.,0.,-.043),vec3(0.,-.088,-.063),.021);
    r=opU(r,vec2(min(barrel,drum),43.));
    r=opU(r,vec2(grip,44.));
#endif
  }
  return r;
}
vec2 pelBound(vec3 ro,vec3 rd){
  vec2 oc=ro.xz-PELP.xz, d=rd.xz;
  float a=max(dot(d,d),1e-7), b=dot(oc,d), c=dot(oc,oc)-.87*.87;
  float h=b*b-a*c;
  if(h<0.) return vec2(1e9,-1e9);
  h=sqrt(max(0.,h));
  float t0=(-b-h)/a, t1=(-b+h)/a;
  float ry=abs(rd.y)<1e-5?1e-5:rd.y;
  float y0=(PELP.y-.04-ro.y)/ry, y1=(PELP.y+1.90-ro.y)/ry;
  return vec2(max(t0,min(y0,y1)),min(t1,max(y0,y1)));
}
vec2 marchPel(vec3 ro,vec3 rd,float t0,float t1,int maxs,out vec3 nor){
  float t=t0, m=-1.; int ph=0; int ns=0; vec3 p=ro; vec3 nacc=vec3(0.); float eps=.0004;
  nor=vec3(0.,1.,0.);
  for(int i=ZERO;i<100;i++){
    vec3 e=.5773*(2.*vec3(float(((ns+3)>>1)&1),float((ns>>1)&1),float(ns&1))-1.);
    vec3 q=ph==0?ro+rd*t:p+e*eps;
    vec2 h=mapPel(q);
    if(ph==0){
      if(h.x<.00012+.00042*t){ ph=1; p=q; m=h.y; eps=.0002+.0004*t; continue; }
      t+=h.x*.92; if(t>t1||i>=maxs) break;
    } else {
      nacc+=e*h.x; ns++; if(ns>3) break;
    }
  }
  if(ph==1){ nor=nacc/max(length(nacc),1e-9); return vec2(t,m); }
  return vec2(t1,-1.);
}

vec3 pelLight(vec3 p,vec3 n,vec3 rd,float m,float power){
  vec3 l=pelLocal(p),h=pgHead(pgUpper(l));
  float wet=noise2((l.xy+vec2(l.z,-l.z))*155.);
  vec3 albedo=vec3(.029,.024,.021);
  if(m==1.){
    vec3 a=pgUpper(l);
    float lapel=abs(abs(a.x)-.39*(a.y-.75));
    float edge=abs(a.y-1.156+.21*a.z);
    float seam=1.-smoothstep(.001,.005,abs(abs(a.x)-.188+.13*a.z));
    float wax=noise2(a.xy*vec2(55.,12.)+a.z*5.);
    albedo*=.51+.55*wet+wax*.46+step(lapel,.023)*step(.05,a.z)+seam;
    albedo+=vec3(.142,.064,.017)*step(edge,.003);
    if(abs(a.y-.698)<.028) albedo*=.53;
    if(length(vec2(abs(a.x)-.06,mod(a.y,.12)-.06))<.012&&a.z>.08&&a.y>.58)
      albedo=vec3(.42,.2,.08);
  }
  if(m==2.||m>=13.&&m<15.) albedo=PM_ALB[2]*(.91+.45*wet);
  if(m==3.){
    float ridge=h.y+.1765*(h.z-.075)+.38*abs(h.x);
    albedo=mix(PM_ALB[3],vec3(.44,.26,.125),.65*smoothstep(.466,.505,h.z));
    albedo*=.98+.065*sin(1500.*ridge+2.4*wet);
  }
  if(l.y<.15&&m==3.) albedo=vec3(.5,.13,.017);
  if(m==4.) albedo=PM_ALB[4]*(.72+.38*wet);
  if(m==5.) albedo=PM_ALB[5];
  if(m==6.) albedo=PM_ALB[6];
  if(m==8.1) albedo=vec3(.32,.106,.021);
  if(m==43.) albedo=vec3(.16,.193,.24);
  if(m==44.) albedo=vec3(.21,.037,.009);
  vec3 key=vec3(.53,.85,1.)*(.08+.64*power);
  float sweep=noise2(vec2(p.z*.46-iTime*4.,3.));
  vec3 side=mix(vec3(.043,.14,.27),vec3(1.,.083,.026),smoothstep(.46,.92,sweep));
  float rim=pow(max(1.+dot(rd,n),1e-6),3.);
  vec3 r=reflect(rd,n);
  vec3 lit=key*(.24+.83*sat(n.y)) + side*(.07+.72*max(n.x,0.));
  lit+=CRTL*(.14+sat(-n.y+.35*n.z))*1.6;
  lit+=vec3(.32,.008,.003)*sat(n.y)*sat(p.y-1.);
  vec3 col=albedo*lit;
  if(m==4.) col+=vec3(.8,.16,.035)*(.072+.16*sat(.58-.52*n.y));
  col+=(key+side)*(.015+rim*.21)*(.32+wet) * (m==43.?1.75:1.);
  col+=key*pow(max(r.y,1e-6),24.)*(m==43.?3.:.29)*wet;
  col+=vec3(1.,.008,.002)*.31*exp(-length(h-PEL_EYE_C)*31.);
  col+=vec3(1.,.001,.0003)*1.05*exp(-length(h-PEL_EYE_C)*59.);
  if(m==8.) col=vec3(12.,.038,.012);
  if(m==43.) col+=vec3(.022,.032,.041);
#ifdef T7_CLOSE
  if(m==8.) col=iris9(pgEye(l).xy/.0128,PS.iris,PS.irisRot)*2.5+vec3(.6,.008,.002);
  if(m==43.) col+=vec3(.41,.55,.67)*pow(max(.00001,1.-abs(dot(n,vec3(.67,.3,.58)))),19.);
#endif
  return col;
}
#endif
// ---------- CRT 终端（局部：原点=屏幕中心，+z 指出屏幕，+x=观者右手）
vec3 crtLocal(vec3 p){ vec3 q=p-CRTC;
#ifndef T7_AFTER
  q.xz=-q.xz;
#endif
  q.yz*=rot(-CRTTILT); return q; }
float sdCRT(vec3 q,out float m){
  m=40.;
  float bb=sdBox(q-vec3(0.,-.02,-.19),vec3(.23,.22,.26)); if(bb>.03) return bb;
  float body=sdRoundBox(q-vec3(0.,-.02,-.12),vec3(.215,.188,.147),.028);
  float back=sdRoundBox(q-vec3(0.,.0,-.3),vec3(.155,.135,.136),.05);
  body=smin(body,back,.05);
  float open=sdBox2(q.xy,vec2(.138,.102))-.022;
  body=smax(body,-max(open,-q.z-.03),.008);
  float knob=sdCylZ(vec3(abs(q.x-.125)-.02,q.y+.155,q.z-.028),.008,.008);
  body=min(body,knob);
  float glass=max(length(q-vec3(0.,0.,-.53))-.548,open+.004);
  if(glass<body){ m=41.; return glass; }
  return body;
}

#ifdef T7_CRT
// 荧光层沿球冠按弧度展开。远处的扫描线随像素覆盖率衰减。
vec3 phosphor(vec3 q,float dist){
  vec2 a=q.xy/vec2(.156,.120);
  vec2 uv=.5+.5*a*vec2(1.,-1.)*(1.+.018*dot(a,a));
  float fp=dist*24./(iResolution.y*iCamLens);
  float lod=clamp(log2(max(.001,fp*2000.)),0.,4.);
  float ink=textureLod(uT7C,uv,lod).g;
  float scan=sin(uv.y*TAU*232.)*(1.-smoothstep(.00042,.0015,fp));
  float beam=exp(-abs(fract(uv.y*.72-iTime*.42)-.5)*35.);
  vec3 green=vec3(.124,1.,.284);
  return green*(.019+ink*2.3+.014*beam)*(.91+.29*scan)*max(.26,1.-.23*dot(a,a));
}
vec3 bakelite(vec3 q,vec3 n,float m,vec3 light){
  float bevel=sat(.5+.5*n.y);
  vec3 plastic=vec3(.52,.432,.284);
  float edge=sdBox2(q.xy,vec2(.138,.102))-.022;
  plastic*=.38+.62*smoothstep(.001,.015,edge);
  if(abs(q.y+.156)<.009&&abs(q.x+.094)<.065) {
    plastic=vec3(.14,.105,.075);
    plastic*=.16+.84*step(.45,fract(q.x*142.));
  }
  if(abs(q.y+.155)<.011&&abs(q.x-.125)<.03) plastic*=.21;
  if(abs(q.y+.155)<.004&&abs(q.x-.065)<.004) return light*2.;
  float dirt=noise2(q.xy*314.);
  return plastic*(.85+.3*dirt)*(light*(.19+.5*exp(-abs(edge)*76.))+
    vec3(.21,.28,.37)*(.15+bevel))+.012*bevel;
}
#endif
float sdCable(vec3 p){
  vec3 a=vec3(.535,.58,2.09), b=vec3(.36,.43,2.23), c=vec3(.335,.046,2.46);
#ifndef T7_CABIN
  b=vec3(.345,.49,1.84); c=vec3(.306,.03,1.758);
#endif
  float cord=sdCapsule(p,a,b,.022);
  cord=smin(cord,sdCapsule(p,b,c,.022),.065);
  return smin(cord,sdCapsule(p,c,vec3(.58,.022,2.78),.022),.045);
}
// ---------- 双人座单元（局部：x=0 为单元中心，过道座在 -.24、靠窗座在 +.24；y 上；z 朝座椅正面）
float sdSeatPair(vec3 q,out float m){
  float xs=abs(q.x)-.24;
  vec3 b=q-vec3(0.,.44,-.2); b.yz*=rot(-.15);
  b.z-=xs*xs*1.3;
  float back=sdRoundBox(b-vec3(0.,.42,0.),vec3(.468,.438,.04),.035);
  float roll=max(length(vec2(b.y-.835,b.z+.004))-.036,abs(q.x)-.43);
  back=smin(back,roll,.025);
  float pad=sdRoundBox(vec3(xs,b.y-.41,b.z-.04),vec3(.198,.346,.036),.022);
  float cloth=sdRoundBox(vec3(xs,b.y-.73,b.z-.064),vec3(.15,.085,.006),.006);
  vec3 c=vec3(xs,q.y-.425,q.z-.045); c.yz*=rot(.05);
  float cush=sdRoundBox(c,vec3(.211,.045,.216),.035);
  float base=sdRoundBox(q-vec3(0.,.33,.03),vec3(.445,.035,.2),.02);
  float d=min(back,base); m=21.;
  if(cush<d){d=cush;m=22.;}
  if(pad<d){d=pad;m=22.;}
  if(cloth<d){d=cloth;m=23.;}
  float ar=sdRoundBox(q-vec3(-.465,.565,0.),vec3(.022,.022,.19),.016);
  ar=min(ar,sdBox(q-vec3(-.465,.47,-.12),vec3(.012,.13,.012)));
  float leg=sdBox(q-vec3(-.34,.16,-.02),vec3(.022,.16,.03));
  leg=min(leg,sdBox(q-vec3(-.34,.008,-.02),vec3(.06,.008,.1)));
  float hnd=sdCapsule(b,vec3(-.42,.9,-.012),vec3(-.27,.9,-.012),.011);
  float mt=min(min(ar,leg),hnd);
  if(mt<d){d=mt;m=24.;}
  return d*.85;
}

#ifdef T7_CABIN
// ======================== 车厢细节距离场（车厢壳另行解析求交，鹈鹕另行步进）
vec2 mapCar(vec3 p){
  float ax=abs(p.x), sx=p.x<0.?-1.:1.;
  vec2 r=vec2(1e9,0.);
  // ---- 座椅 + 暖气罩
  float sreg=max(.42-ax,p.y-1.42);
  if(sreg<.06){
    float k=rowK(p.z), zl=p.z-(SZ0+k*SP);
    float d=max(.024,.51-abs(zl)), m=21.;
    float ty=rowType(k,sx);
#ifdef T7_AFTER
    if(k==0.&&sx>0.) ty=1.;
#endif
    if(ty!=0.){
      float ms; float ds=sdSeatPair(vec3(ax-.91,p.y,ty*zl),ms);
      if(ds<d){ d=ds; m=ms; }
    }
    float ht=sdBox(vec3(ax-1.37,p.y-.13,p.z-(-.75)),vec3(.05,.13,8.6));
    if(ht<d){ d=ht; m=34.; }
    r=vec2(d,m);
  } else r.x=sreg;
  // ---- 顶部：灯槽与灯管、风道、扶手杆与吊环、行李架、摄像头、舱口框
  float creg=1.66-p.y;
  if(creg<.06){
    float kt=clamp(floor((p.z-TUB0)/TUBP+.5),0.,13.), zt=p.z-(TUB0+kt*TUBP);
    float chn=sdBox(vec3(ax-.62,p.y-TH+.022,p.z+.75),vec3(.055,.022,8.55));
    float hold=sdBox(vec3(ax-.62,p.y-TH+.055,abs(zt)-.585),vec3(.018,.026,.018));
    r=opU(r,vec2(min(chn,hold),30.));
    float tub=length(vec3(ax-.62,p.y-TH+.075,max(abs(zt)-.565,0.)))-.016;
    r=opU(r,vec2(tub,29.));
    float hc=sdBox(vec3(p.x,p.z-HATCHZ,0.),vec3(.42,.42,1.))-.02;
    float duct=max(sdRoundBox(vec3(p.x,p.y-TH+.03,p.z+.75),vec3(.27,.05,8.6),.02),-hc);
    r=opU(r,vec2(duct,32.));
#ifdef T7_CEIL
    float bar=length(vec2(ax-.4,p.y-2.02))-.013;
    float brk=sdBox(vec3(ax-.4,p.y-2.16,mod(p.z+.6,2.5)-1.25),vec3(.009,.14,.012));
    r=opU(r,vec2(min(bar,brk),24.));
    float ks=floor(p.z/.48+.5), zs=p.z-ks*.48;
    float sw=(.085*sin(T7TIME*1.5+ks*.23)+.03*sin(T7TIME*3.1+ks*1.7))*sx;
    vec2 v=vec2(ax-.4,p.y-2.02)*rot(sw);
    float band=sdBox(vec3(v.x,v.y+.1,zs),vec3(.004,.085,.012));
    float ring=length(vec2(length(vec2(v.x,v.y+.235))-.055,zs))-.0095;
    r=opU(r,vec2(min(band,ring),31.));
    float rack=sdBox(vec3(ax-1.17,p.y-1.87,p.z+.75),vec3(.21,.006,8.55));
    float rail=length(vec2(ax-.965,p.y-1.885))-.012;
    float rbk=sdBox(vec3(ax-1.17,p.y-1.92,mod(p.z+.6,1.9)-.95),vec3(.21,.05,.008));
    r=opU(r,vec2(min(min(rack,rail),rbk),45.));
#endif
    vec3 dq=p-DOMEP;
    float dome=max(length(dq)-.085,dq.y-.004);
    float hous=sdCylY(dq-vec3(0.,.03,0.),.026,.105)-.004;
    float stem=sdCylY(dq-vec3(0.,.15,0.),.1,.022);
    r=opU(r,vec2(dome,36.));
    r=opU(r,vec2(min(hous,stem),37.));
    r=opU(r,vec2(sdBox(dq-vec3(.26,.052,.103),vec3(.225,.023,.004)),38.));
    float hf=max(abs(sdBox2(vec2(p.x,p.z-HATCHZ),vec2(.42,.42)))-.03,abs(p.y-TH+.04)-.045);
    r=opU(r,vec2(hf,30.));
  } else r.x=min(r.x,creg);
  // ---- CRT 与电缆
#else
vec2 mapCar(vec3 p){
  float ms;
  float ds=sdSeatPair(vec3(p.x-.91,p.y,SZ0-p.z),ms);
  vec2 r=vec2(ds,ms);
#endif
#ifdef T7_CRT
  { float m; float d=sdCRT(crtLocal(p),m); r=opU(r,vec2(d,m)); }
#endif
  r=opU(r,vec2(sdCable(p),42.));
  return r;
}

// 步进 + 法线共用一个循环（mapCar 在源码中只出现这一次 → 编译快）
vec2 marchCar(vec3 ro,vec3 rd,float tmax,int maxs,out vec3 nor){
  float t=.003, m=-1.; int ph=0; int ns=0; vec3 p=ro; vec3 nacc=vec3(0.); float eps=.0005;
  nor=vec3(0.,1.,0.);
  for(int i=ZERO;i<100;i++){
    vec3 e=.5773*(2.*vec3(float(((ns+3)>>1)&1),float((ns>>1)&1),float(ns&1))-1.);
    vec3 q=ph==0?ro+rd*t:p+e*eps;
    vec2 h=mapCar(q);
    if(ph==0){
      if(h.x<.0004+.0008*t){ ph=1; p=q; m=h.y; eps=.0004+.0005*t; continue; }
      t+=h.x; if(t>tmax||i>=maxs) break;
    } else {
      nacc+=e*h.x; ns++; if(ns>3) break;
    }
  }
  if(ph==1){ nor=nacc/max(length(nacc),1e-9); return vec2(t,m); }
  return vec2(tmax,-1.);
}

#ifdef T7_CABIN
// ======================== 车厢壳：解析求交（地板 / 侧墙 / 拱形顶角 / 平顶 / 端墙 / 窗洞→玻璃 / 舱口）
// 返回 t；SHN 法线；SHM 材质：25 地板 26 侧墙 27 玻璃 28 窗洞侧壁 32 车顶 33 端墙 39 舱口
vec3 SHN; float SHM;
float shellTrace(vec3 ro,vec3 rd){
  float t=1e4; SHM=25.; SHN=vec3(0.,1.,0.);
  if(rd.y<-1e-5){ t=-ro.y/rd.y; }
  else if(rd.y>1e-5){ t=(TH-ro.y)/rd.y; SHM=32.; SHN=vec3(0.,-1.,0.); }
  float sx=rd.x>=0.?1.:-1.;
  float tw=(sx*TW-ro.x)/(sx*max(abs(rd.x),1e-5));
  if(tw<t){ t=tw; SHM=26.; SHN=vec3(-sx,0.,0.); }
  float sz=rd.z>=0.?1.:-1.;
  float tz=((sz>0.?ZB:ZA)-ro.z)/(sz*max(abs(rd.z),1e-5));
  if(tz<t){ t=tz; SHM=33.; SHN=vec3(0.,0.,-sz); }
  vec3 p=ro+rd*t;
  float px=p.x<0.?-1.:1.;
  if(abs(p.x)>TW-RC&&p.y>TH-RC){
    vec2 c=vec2(px*(TW-RC),TH-RC); vec2 oc=ro.xy-c;
    float a=max(dot(rd.xy,rd.xy),1e-8), b=dot(oc,rd.xy), cc=dot(oc,oc)-RC*RC, h=b*b-a*cc;
    if(h>0.){ float tt=(-b+sqrt(h))/a; if(tt<t&&tt>0.){ t=tt; p=ro+rd*t; SHM=32.; SHN=vec3(normalize(c-p.xy),0.); } }
  }
  if(SHM==26.){
    if(winHole(p.z,p.y)<0.){
      float tg=(sx*TGL-ro.x)/(sx*max(abs(rd.x),1e-5)); vec3 pg=ro+rd*tg;
      t=tg; SHM=winHole(pg.z,pg.y)<0.?27.:28.;
    }
  } else if(SHM==32.&&p.y>TH-.01&&max(abs(p.x),abs(p.z-HATCHZ))<.42) SHM=39.;
  return t;
}


float tubeLevel(float k,float side){
#ifdef T7_AFTER
  return 0.;
#else
  if(k==4.&&side>0.) return 0.;
  float broken=k==6.&&side<0.?step(.52,hash11(floor(iTime*16.))):1.;
  float cut=2.45+clamp(k-2.,0.,5.)*.70+max(k-7.,0.)*.167;
  return broken*(.92+.08*sin(iTime*314.+k))*(1.-smoothstep(cut,cut+.094,iTime));
#endif
}
vec3 coachLight(vec3 p,vec3 n,vec3 rd,float m,float t){
  float k=floor((p.z-TUB0)/TUBP+.5),ax=abs(p.x);
  float local=(p.z-TUB0)/TUBP-k;
  float bulb=tubeLevel(k,sign(p.x));
  float adjacent=tubeLevel(k+sign(local),sign(p.x));
  float on=mix(bulb,adjacent,smoothstep(-.18,1.18,abs(local)));
  on=mix(.5*(on+tubeLevel(k,-sign(p.x))),on,smoothstep(.0,.58,ax));
  float lum=on+LIGHTN;
  vec3 v=reflect(rd,n);
  float rim=pow(max(1.+dot(n,rd),1e-6),3.);
  vec2 tex=vec2(p.x+p.z,p.y+p.z);
  float dirt=noise2(41.*tex);
  vec3 fluor=vec3(.62,.93,1.);
  vec3 lamp=vec3(.85,.095,.035);
  vec3 spill=CRTL*exp(-length(p-CRTC)*3.2);
  vec3 paint=vec3(.12,.15,.17), emit=vec3(0.);
  float shine=.12;
  float win=winHole(p.z,p.y);
  if(m==21.||m==22.){
    paint=vec3(.76,.157,.026)*(.69+.25*dirt)*(.56+.34*p.y);
    float rib=abs(fract((p.x-.43)/.48)-.5);
    float fading=smoothstep(.25,.49,rib);
    if(abs(n.z)>.54){
      paint*=.84+.24*fading+.17*noise2(tex*10.);
      paint*=.8+.2*step(.002,abs(p.y-.73));
    }
    shine=.27;
    if(m==22.) paint*=.55;
    if(p.z>2.12&&p.z<2.47&&p.x>.54&&p.x<.80&&abs(p.y-1.11)<.048){
      float label=t7lab(3.,vec2((p.x-.54)*.31,(1.158-p.y)*10.42),.5);
      paint=mix(vec3(.028),vec3(1.,.83,.47),label);
      emit=paint*.13*lum;
    }
  }
  if(m==23.) paint=vec3(.46,.43,.31);
  if(m==24.||m==31.||m==37.){ paint=vec3(.065,.078,.09); shine=.7; }
  if(m==42.){ paint=vec3(.01); shine=.4; }
  if(m==29.) emit=fluor*bulb*9.;
  if(m==32.) paint*=.6+.35*step(.028,abs(fract(p.z*1.8)-.5));
  if(m==26.) paint*=.2+.8*smoothstep(.024,.04,win);
  if(m==33.){
    paint*=.34+.6*smoothstep(.012,.025,abs(ax-.46));
#ifndef T7_AFTER
    vec2 uv=vec2(p.x*.54+.5,(2.121-p.y)*5.5);
    if(max(abs(uv.x-.5),abs(uv.y-.5))<.5){
      float jp=mod(floor(iTime*.64),2.);
      uv.x=fract(uv.x+iTime*.11)*mix(LBW0,LBW1,jp);
      float led=length(fract(uv*vec2(332.,20.))-.5);
      emit=vec3(2.,.35,.025)*(.04+t7lab(jp,uv,1.)*(1.-.28*smoothstep(.32,.49,led)))*(1.-smoothstep(5.,6.,iTime));
    }
#endif
  }
  if(m==36.||m==38.){
    vec3 off=p-DOMEP;
    paint=vec3(.018); shine=.58;
    vec2 uv=vec2((off.x-.035)*1.3,(.075-off.y)/.046);
    if(m==38.) paint+=vec3(.95)*t7lab(2.,uv,.55);
#ifndef T7_AFTER
    vec2 lens=vec2(off.x,dot(off.yz,vec2(.76,.65)))/.038;
    if(m==36.&&length(lens)<1.) emit=iris9(lens,.44,.1)*4.+vec3(.9,0.,0.);
#endif
  }
  if(m==39.) emit=fluor*lum*4.;
  if(m==27.) {
#ifdef T7_AFTER
    emit=vec3(.49,.86,1.35)*LIGHTN*(.57+.33*noise2(p.zy*vec2(50.,7.)));
#else
    emit=nightGlass(p.zy);
#endif
    paint=vec3(.004); shine=.45;
  }
#ifdef T7_CRT
  if(m==41.&&iTime>=1.5){
    vec3 screen=crtLocal(p);
    float boot=exp(-abs(iTime-1.5)*18.);
    return phosphor(screen,t)+vec3(.05,1.,.31)*(.045+1.9*exp(-abs(screen.y)*86.)*boot);
  }
  if(m==40.) {
    vec3 q=crtLocal(p);
    if(iTime>=1.5) return bakelite(q,n,m,CRTL)*(.16+LIGHTN)+spill*.08;
    paint=vec3(.47,.38,.26);
  }
#endif
  if(m==25.){
    // 按反射向量投到两列灯槽，水洼的高频法线扰动切碎光带。
    vec2 wet=p.xz*vec2(6.,18.);
    float f=noise2(wet)+.44*noise2(4.*wet);
    vec3 q=p+v*(TH/max(v.y,.01));
    float puddle=smoothstep(.31,.83,f);
    float w=abs(abs(q.x+(f-.7)*.37)-.62);
    float gate=tubeLevel(floor((q.z-TUB0)/TUBP+.5),sign(q.x));
    gate*=1.-smoothstep(8.,11.,abs(q.z));
    emit+=fluor*(.14*exp(-w*5.)+exp(-w*39.))*gate*puddle;
    emit+=vec3(.58,.124,.034)*on*puddle*smoothstep(.14,.48,ax)*.41*
      (.42+.54*noise2(p.xz*vec2(3.,.75)));
    emit+=spill*puddle*.95;
    emit+=vec3(.27,.48,.69)*LIGHTN*puddle*(.085+.43*ax);
    float lampRow=abs(p.x-.54+.17*(f-.63));
    emit+=CRTL*puddle*exp(-lampRow*9.-abs(p.z-2.65)*1.76)*.91;
    paint=vec3(.036,.053,.068)*(.25+.65*puddle)*(.35+.65*step(.013,abs(fract(p.z)-.5)));
#ifdef T7_PEL
    float sh=length((p.xz-PELP.xz)*vec2(3.,1.2));
    emit*=smoothstep(.4,1.2,sh); paint*=smoothstep(.03,.9,sh);
#endif
    shine=.04;
    if(p.y<.01) paint*=.65;
  }
  vec3 spillWindow=vec3(.019,.052,.125);
#ifndef T7_AFTER
  spillWindow+=mix(vec3(.012,.09,.16),lamp*.24,noise2(vec2(.8*p.z-iTime*5.,1.)))*.58;
#else
  spillWindow*=LIGHTN;
#endif
  vec3 light=fluor*(lum*(.21+.61*sat(n.y))+.012)+spillWindow*(.13+abs(n.x))+spill*2.;
  vec3 col=paint*light*(.47+.53*smoothstep(.01,.47,p.y));
  col+=shine*(rim*.52+pow(max(v.y,1e-6),19.)+.04)*(fluor*lum+spill*2.)*(dirt+.27);
  col+=spill*.49*(1.-smoothstep(.25,.57,ax));
  return col+emit;
}
vec4 cabin(vec3 ro,vec3 rd){
  float t=shellTrace(ro,rd);
  vec3 n;
  vec2 wall=marchCar(ro,rd,t,76,n);
  float m=wall.y;
  if(m<0.){m=SHM;n=SHN;}else t=wall.x;
  vec3 col;
#ifdef T7_PEL
  vec2 span=pelBound(ro,rd); span.x=max(span.x,.002); span.y=min(span.y,t);
  vec3 np;
  vec2 actor=vec2(t,-1.);
  if(span.x<span.y) actor=marchPel(ro,rd,span.x,span.y,64,np);
  if(actor.y>=0.){
    t=actor.x; vec3 p=ro+rd*t;
    col=pelLight(p,np,rd,actor.y,tubeLevel(floor((p.z-TUB0)/TUBP+.5),-1.));
  }else
#endif
  col=coachLight(ro+rd*t,n,rd,m,t);
  float haze=1.-exp(-.053*t);
  vec3 fog=vec3(.045,.097,.14)*(.025+LIGHTN);
#ifndef T7_AFTER
  fog+=vec3(.081,.145,.19)*(1.-smoothstep(2.,6.6,iTime));
  vec3 dp=DOMEP-vec3(0.,.048,-.05)-ro;
  float mist=length(cross(dp,rd));
  col+=vec3(.68,.001,.0)*exp(-17.*mist)*step(dot(dp,rd),t+.09);
  vec3 shaft=ro+rd*(HATCHZ-ro.z)/min(rd.z,-.01);
  fog+=vec3(.22,.38,.5)*exp(-abs(shaft.x)*2.)*smoothstep(.0,2.,shaft.y)*(1.-smoothstep(1.,3.,iTime));
#endif
  #ifdef T7_AFTER
  col+=vec3(.017,.125,.044)*CRTL.g*exp(-3.2*length(cross(CRTC-ro,rd)));
#endif
  return vec4(mix(col,fog,haze),t);
}
#endif
`;
};

/* ================================================================== S06 */
SHOT({
  id: 'S06', name: '第七节车厢', dur: 7,
  camera: t => T7.camS06(t),
  // 鹈鹕：0.12s 从远端舱口落下，0.58s 着地下蹲，1.15s 起步，6.1s 停在 7-0 前转身面向 CRT
  pel(t) {
    const fall = clamp((t - .12) / .46);
    const y = t < .58 ? lerp(2.5, 0, fall * fall) : 0;
    const wk = clamp((t - 1.15) / 5.0);
    const k = wk < .1 ? wk * wk * 5 : wk > .9 ? .90 - (1 - wk) * (1 - wk) * 5 : wk - .05;
    const z = lerp(T7.HATCHZ, T7.STAND[2], clamp(k / .90));
    const x = lerp(0, T7.STAND[0], sstep(5.0, 6.3, t));
    const crouch = t < .58 ? 0 : .7 * Math.exp(-(t - .58) * 4.5);
    const walkAmt = sstep(1.05, 1.5, t) * (1 - sstep(5.9, 6.4, t));
    const ph = (z - T7.HATCHZ) / .36 * PI;
    const yaw = T7.STANDYAW * sstep(5.7, 6.7, t);
    const draw = clamp((t - 3.40) / 1.18);
    const coat = t < .6 ? .9 : .18 + .1 * walkAmt * Math.abs(sin(ph)) + .7 * Math.exp(-(t - .58) * 3.5);
    return { pos: [x, y + .014 * Math.abs(sin(ph)) * walkAmt, z], yaw, crouch, walkAmt, ph, draw, coat };
  },
  params(t, s) {
    T7TEX.bind(s);
    const P = this.pel(t);
    const d = P.draw;
    const pitch = .58 - .36 * sstep(2.8, 3.43, t) + .42 * sstep(4.2, 5.4, t);
    return [P.pos[0], P.pos[1], P.pos[2], P.yaw,
      P.ph, P.walkAmt, P.crouch, P.coat,
      pitch, 1.11 * sstep(2.55, 3.43, t) * (1 - sstep(4.05, 5.28, t)) + .15, d, 0];
  },
  post(t) {
    const P = this.pel(t), c = T7.camS06(t, false);
    const dark = sstep(6.0, 6.8, t);
    return {
      weave: 1 - dark, distort: .12 * (1-dark), expo: 1, bloom: .85, bloomThr: .9, streak: .2, streakThr: 3, aperture: .003, maxCoc: .008,
      focus: max(1.2, vlen(vsub(c.pos, [P.pos[0], 1.3, P.pos[2]]))),
      grain: .042, vig: .65 + .1 * dark, ca: .25, contrast: 1.12, sat: .95, tint: [.96, 1.02, 1.03], lift: [.004, .007, .014],
      rain: [.0, 0, 0, .5],
    };
  },
  subs: [[.5, 2.3, '我只记得一个数字。'], [2.6, 3.6, '七。']],
  overlay(ctx, t, info) {
    const L = info.letter, W = info.W;
    const a1 = fadeIO(t, 1.0, 6.75, .25) * T7HUD.flick(t - 1.0), a2 = fadeIO(t, 1.6, 6.75, .25) * T7HUD.flick(t - 1.6);
    if (a1 > 0) T7HUD.tag(ctx, 110, L + 96, '第 7 节车厢', 'CAR 07 · GALAXY LINE · LAST TRAIN', a1);
    if (a2 > 0) T7HUD.tag(ctx, 110, L + 166, '目标座位：7-0', 'TARGET SEAT · ROW 0 · AISLE', a2, { size: 24 });
    if (t > 2.0 && t < 6.65) {
      const a = fadeIO(t, 2.0, 6.65, .15) * T7HUD.flick(t - 2.0);
      const P = this.pel(t), P2 = this.pel(2);
      const prog = clamp((P.pos[2] - P2.pos[2]) / (T7.STAND[2] - P2.pos[2]));
      const d = lerp(11.4, 1.6, prog);
      const x = W - 110, y = info.H - L - 150;
      HUD.text(ctx, '距离', x - 230, y - 4, { size: 17, color: T7HUD.red, alpha: a * .75, family: FONT_SANS, spacing: 5 });
      HUD.text(ctx, d.toFixed(1), x - 34, y + 6, { size: 56, color: T7HUD.red, alpha: a, align: 'right', glow: 16, weight: 300 });
      HUD.text(ctx, 'm', x, y + 6, { size: 22, color: T7HUD.red, alpha: a * .8, align: 'right' });
      const w = 230, fr = clamp((d - 1.6) / 9.8);
      HUD.line(ctx, x - w, y + 24, x, y + 24, { color: T7HUD.red, alpha: a * .22, width: 2, glow: 0 });
      HUD.line(ctx, x - w, y + 24, x - w + w * fr, y + 24, { color: T7HUD.red, alpha: a * .9, width: 2 });
      HUD.text(ctx, 'RANGE TO TARGET · 11.4 → 1.6', x, y + 46, { size: 12, color: T7HUD.red, alpha: a * .5, align: 'right', spacing: 2 });
      const p = info.project([T7.CRT[0], .95, T7.CRT[2] + .2]);
      if (p && t < 6.3 && p[0] < W-70 && (p[0] < W-355 || p[1] < y-90)) { const s = 54 + 6 * sin(t * 6); HUD.bracket(ctx, p[0] - s / 2, p[1] - s / 2, s, s, { color: T7HUD.red, alpha: a * .5, len: 10, width: 1.5 }); HUD.text(ctx, '7-0', p[0] + s / 2 + 8, p[1] - s / 2 + 12, { size: 13, color: T7HUD.red, alpha: a * .6 }); }
    }
  },
  frag: T7GLSL('CABIN PEL LEGS CEIL') + `
void mainImage(out vec4 O,vec2 fc){
  PS=pelPose();
  PELP=iP[0].xyz; PELYAW=iP[0].w;
  WALKPH=iP[1].x; WALKAMT=iP[1].y; PS.crouch=iP[1].z; PS.coat=iP[1].w; PS.flap=WALKPH;
  PS.time=iTime; PS.nod=iP[2].x; PS.lean=.085+.02*WALKAMT*sin(WALKPH); PS.headYaw=iP[2].y;
  float u=iP[2].z;
  PS.beakOpen=smoothstep(.0,.12,u)*(1.-smoothstep(.48,.7,u))*.96;
  PS.pouch=.24+.8*smoothstep(.0,.09,u)*(1.-smoothstep(.22,.41,u));
  pelPrep(PS);
  vec3 pouch=pelPouchPos(PS), tip=pelHeadToBody(PS,vec3(0.,-.148,.41));
  vec3 bf=pelHeadDir(PS,normalize(vec3(0.,-.4,1.)));
  vec3 catchP=vec3(-.367,.986,.302), catchF=normalize(vec3(-.804,-.27,.61));
  vec3 rest=vec3(-.32,.584,.152), restF=normalize(vec3(-.53,-.81,.32));
  float stepSwing=sin(WALKPH)*WALKAMT;
  vec3 hang=vec3(-.268,.512+.015*stepSwing,.058+.112*stepSwing);
  rest.z+=.071*stepSwing;
  vec3 gpos, gf;
  if(u<.35){ float s=smoothstep(0.,.35,u); gpos=mix(pouch,tip,s); gf=bf; }
  else if(u<.5){ float s=(u-.35)/.15; gpos=mix(tip,catchP,s*s); gf=normalize(mix(bf,catchF,s)); }
  else { float s=smoothstep(.5,1.,u); gpos=mix(catchP,rest,s); gf=normalize(mix(catchF,restF,s)); }
  vec3 gu=normalize(cross(cross(gf,vec3(0.,1.,0.)),gf));
  vec3 grip=gpos-gu*.05-gf*.045;
  vec3 hand=u<.5?mix(hang,catchP-gu*.05-gf*.045,smoothstep(.18,.5,u)):grip;
  t7arm(hand);
  GUNON=step(.13,u); GUNO=gpos; GUNF=gf; GUNU=gu;
  LIGHTN=0.;
  CRTL=vec3(.36,.47,.65)*(.32+.65*hash11(floor(iTime*30.)));
  O=cabin(iCamPos,engineRay(fc));
}
`,
});
