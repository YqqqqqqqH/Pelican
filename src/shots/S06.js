/* =====================================================================
   S06「第七节车厢」 —— 同时定义 C 组「第 7 节车厢」母版（S07 / S09 / S13 复用，构建时必须带上 S06）
   车厢坐标：地板 y=0，过道中心 x=0，车厢沿 z（远端 z=-9.5，近端 z=8）；S06 相机朝 -z 看。
   座椅：双人座单元，面朝 +z；第 0 排（z=2.0）两侧反向（面朝 -z、椅背朝 +z）——+x 侧靠过道那一座就是 7-0，
   上面坐着那台米色 CRT（屏幕朝 -z）。第 0 排背后（z≈2.3..4.2）是两侧开门的车门区；+x 侧第 -1 排空着，他就站在那里。
   性能结构（Intel 核显 / ANGLE-D3D11 编译时间与帧时间）：
     · 车厢壳（地板/侧墙/拱顶/端墙/窗洞/舱口）全部解析求交；车厢细节（座椅、顶部吊具、CRT、电缆）一个 SDF 步进；
     · 鹈鹕（含腿、右臂、左轮）是独立的第二个步进，只在视线穿过他的包围圆柱时才执行（大部分像素完全不碰角色 SDF）；
     · 两个步进都在同一个弹射循环里各出现一次（主光线 + 一次反射），法线在步进循环里顺带求出；
     · 完整着色在循环外只调用一次（主命中点完整着色，反射命中点走简化分支）；
     · 各镜头用 #define 开关只编译自己需要的部分：T7_PEL 鹈鹕 / T7_LEGS 走路的腿 / T7_ARM 右臂+左轮 /
       T7_CEIL 吊环行李架 / T7_HATCH 舱口光柱 / T7_CRT CRT 终端 / T7_ADS 车厢广告 / T7_LED 线路牌 / T7_EYEMAC 义眼光圈贴图。
   场景文字（LED 线路牌、铭牌、7-0 座号、车厢广告）画在一张静态画布图集上（uT7S），
   CRT 屏幕内容由各镜头在 2D 画布上绘制（uT7C，640×480），在着色器里贴到曲面屏上并加扫描线/荧光粉/桶形畸变。
   共享：T7（JS 常量/相机/工具）、T7HUD（叠加层样式）、T7TEX（纹理）、T7GLSL(flags)（GLSL 母版）。
   ===================================================================== */
const T7 = {
  TW: 1.42, TGL: 1.50, TH: 2.30, SZ0: 2.0, SP: .95, HATCHZ: -6.2, DOORZ: 3.42,
  DOME: [0, 2.04, 1.45], CRT: [.67, .67, 1.80], CRTTILT: .2,
  STAND: [.30, 0, 1.0], STANDYAW: .42,           // 他在 7-0 前站定的位置与朝向（S06 末 / S07 / S09）
  PV2: typeof LIB_SRC === 'string' && LIB_SRC.includes('pelPrep('),   // 角色库 v2（新姿态 API）是否已上线
  /* S06 相机（S13 用 still=true 的末帧机位） */
  camS06(t, still) {
    if (still) t = 7;
    const k = clamp(t / 7), e = k * k * (3 - 2 * k) * .55 + k * .45;
    const z = lerp(1.25, 3.85, e);
    const sh = still ? [0, 0, 0] : vadd(shake(t, .007, .3, 3), shake(t, .0015, 5.5, 11));
    const bump = still ? 0 : -.004 * Math.exp(-((t * 1.13 + .3) % 1) * 10);            // 轨缝颠簸
    const x = .16 * sstep(5.2, 7, t), y = 1.22 + bump - .05 * sstep(5.2, 7, t);
    return { pos: vadd([x, y, z], sh), tar: [x * .55 + sh[0] * .3, y + .2 + sh[1] * .5, z - 12], lens: 24 };
  },
  /* 鹈鹕局部 → 世界（忽略走路时的轻微侧倾） */
  toWorld(P, yaw, l) { const c = cos(yaw), s = sin(yaw); return [P[0] + c * l[0] + s * l[2], P[1] + l[1], P[2] - s * l[0] + c * l[2]]; },
  /* 头部空间 → 身体局部（与 GLSL headToBody 一致，v1 角色库） */
  headToBody(h, pitch, yaw, crouch) {
    let [x, y, z] = h; const a = pitch * .9, ca = cos(a), sa = sin(a);
    [y, z] = [y * ca + z * sa, -y * sa + z * ca];
    const b = -yaw, cb = cos(b), sb = sin(b);
    [x, z] = [x * cb + z * sb, -x * sb + z * cb];
    return [x, y + .38 - max(pitch, 0) * .06 + 1.04 - crouch * .18, z + .07 + pitch * .07 + .02];
  },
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
        const s = HUD.type(str, t - t0, lo.cps || 16);
        const y = y0 + (lo.row == null ? i : lo.row) * lh;
        c.fillStyle = lo.color || '#00ff00'; c.fillText(s, x0, y);
        cur = [x0 + c.measureText(s).width + 4, y, size, s.length < [...str].length];
        if (lo.bar) {                                     // 进度条
          const bx = x0 + c.measureText(str).width + 14, bw = 150, p = lo.bar(t);
          c.fillStyle = 'rgba(0,255,0,.25)'; c.fillRect(bx, y - size * .72, bw, size * .8);
          c.fillStyle = '#00ff00'; for (let k = 0; k < 12; k++) if ((k + .5) / 12 < p) c.fillRect(bx + 3 + k * (bw - 6) / 12, y - size * .72 + 3, (bw - 6) / 12 - 3, size * .8 - 6);
          c.font = `600 ${size}px ${FONT_MONO}`; c.fillText(` ${Math.round(p * 100)}%`, bx + bw + 4, y);
          cur = [bx + bw + 4 + c.measureText(` ${Math.round(p * 100)}%`).width + 4, y, size, false];
        }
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
      const s = HUD.type(str, t - t0, cps), a = (o.alpha == null ? 1 : o.alpha) * (t - t0 < .06 ? .4 : 1);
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
      ctx.save(); ctx.beginPath(); ctx.rect(x - 600, y - size + hy * size * 1.2, 2000, hh); ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,.85)'; ctx.fillRect(x - 600, y - size + hy * size * 1.2, 2000, hh);
      HUD.text(ctx, str, x + j + dx, y + jy, Object.assign({}, f, { color: '#ffd0d0', alpha: a }));
      ctx.restore();
    }
  },
};

/* ================================================================== 车厢母版 GLSL
   flags: 'PEL LEGS ARM CEIL HATCH CRT ADS LED EYEMAC'。调试：URL 参数 t7x=XNOVOL,-PEL 追加/去掉开关 */
const T7GLSL = flags => {
  const xs = (QS.get('t7x') || '').split(',').filter(Boolean);
  const all = (flags + ' ' + xs.join(' ') + (T7.PV2 ? ' PV2' : '')).split(/\s+/).filter(f => f && f[0] !== '-' && !xs.includes('-' + f));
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
const vec3 CRTC=vec3(.67,.67,1.80);
#define CRTTILT .2
uniform sampler2D uT7S;
#ifdef T7_CRT
uniform sampler2D uT7C;
#endif
const float LBW0=${T7TEX.W[0].toFixed(4)}, LBW1=${T7TEX.W[1].toFixed(4)};
#if defined(T7_XSIMP)
#define T7PELSDF(p,m) (m=1.,sdCapsule(p,vec3(0.,.4,0.),vec3(0.,1.5,0.),.25))
#define T7PELMAT(m,p,n) pelMaterial(m,p,n,PS)
#elif defined(T7_XNOPMAT)
#define T7PELSDF(p,m) sdPelican(p,PS,m)
#define T7PELMAT(m,p,n) PelMat(vec3(.5),.5,0.,vec3(0.))
#elif defined(T7_PV2)
#define T7PELSDF(p,m) sdPel(p,m)
#define T7PELMAT(m,p,n) pelMat(m,p,n)
#else
#define T7PELSDF(p,m) sdPelican(p,PS,m)
#define T7PELMAT(m,p,n) pelMaterial(m,p,n,PS)
#endif

// ---------- 由各镜头在 mainImage 里设置的全局状态
PelPose PS;
vec3 PELP; float PELYAW, PELON, WALKPH, WALKAMT, PELROLL, PELPITCH, PELR, PELH; int PELS;
float ARMON; vec3 ARMS, ARME, ARMH;            // 右臂（鹈鹕局部坐标）：肩、肘、手
float GUNON; vec3 GUNO, GUNF, GUNU;            // 左轮（鹈鹕局部坐标）：机匣原点、枪管方向、上方向
float POUCHB; vec3 POUCHP;                      // 喉囊鼓起量与位置（局部）
float CRTON; vec3 CRTL; float CRTREFL; vec3 CRTRB; float CRTCURV; // 屏幕平均发光（照明用 HDR）、玻璃反射率、反射法线偏置、曲率保留比例
float DOMEON, IRIS, LEDON, LIGHTN, TRAINV, HAZE, T7TIME, AMB, OUTPOW, FLASHL, DOMEDEAD, TUBEALL, PIXA, EXPO, EYEIRIS;
vec3 FLASHP, EYEW, EYEAX, EYEU;
float RT1, RW;                                  // 输出：反射段长度与反射权重（S07 用它把倒影写进深度）
float tubeLevel(float k,float side);          // 镜头自定义：第 k 根（0..13）灯管亮度
vec3 crtScreen(vec2 uv,float fp);             // 镜头自定义：CRT 画面（uv∈[0,1]²，y 向上；fp=每像素对应的 uv 尺寸；HDR）

void t7defaults(){
  PS=pelPose(); PELP=vec3(0.,0.,-100.); PELYAW=0.; PELON=0.; WALKPH=0.; WALKAMT=0.; PELROLL=0.; PELPITCH=0.; PELR=.72; PELH=2.05; PELS=80;
  ARMON=0.; ARMS=ARME=ARMH=vec3(0.);
  GUNON=0.; GUNO=vec3(0.,-10.,0.); GUNF=vec3(0.,0.,1.); GUNU=vec3(0.,1.,0.);
  POUCHB=0.; POUCHP=vec3(0.);
  CRTON=0.; CRTL=vec3(0.); CRTREFL=.06; CRTRB=vec3(0.); CRTCURV=1.;
  DOMEON=1.; IRIS=.5; LEDON=1.; LIGHTN=0.; TRAINV=19.; HAZE=.035; T7TIME=iTime; AMB=1.; OUTPOW=1.; FLASHL=0.; DOMEDEAD=0.; TUBEALL=1.; EXPO=1.; EYEIRIS=.5;
  PIXA=24./(iResolution.y*iCamLens);
  FLASHP=vec3(0.,-10.,0.); EYEW=vec3(0.,-10.,0.); EYEAX=vec3(1.,0.,0.); EYEU=vec3(0.,1.,0.);
  RT1=0.; RW=0.;
}

// ---------- 小工具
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

// ---------- 九叶光圈（车顶摄像头与义眼共用同一函数）：uv∈[-1,1]，ap 光圈半径 0..1，返回 vec4(叶片, 叶片边缘高光, 孔内红光, 外环)
vec4 iris9(vec2 uv,float ap,float spin){
  float r=length(uv), a=atan(uv.y,uv.x+1e-7)+spin;
  float sec=TAU/9.;
  float fs=mod(a,sec)-sec*.5;
  float poly=r*cos(fs)/cos(sec*.5);
  float sp=a-(r-ap)*2.4; float fe=mod(sp,sec);
  float open=smoothstep(ap+.012,ap-.012,poly);
  float blade=(1.-open)*smoothstep(.9,.87,r);
  float edge=smoothstep(.03,0.,min(fe,sec-fe)*r)*blade;
  float ring=smoothstep(.87,.9,r)*smoothstep(1.,.97,r);
  float core=open*(.5+.8*exp(-r*r/(ap*ap+1e-3)*2.5)+3.*exp(-r*r*400.));
  return vec4(blade*(.35+.65*fe/sec),edge,core,ring);
}

// ---------- 鹈鹕：世界 ↔ 局部；头部空间 → 身体局部（与 pelican.glsl 的颈/头变换一致）
vec3 pelLocal(vec3 p){
  vec3 w=p-PELP; float c=cos(PELYAW), s=sin(PELYAW);
  vec3 l=vec3(c*w.x-s*w.z,w.y,s*w.x+c*w.z);
  l.y-=.3; l.xy*=rot(PELROLL); l.yz*=rot(PELPITCH); l.y+=.3;
  return l;
}
vec3 pelDirW(vec3 l){ float c=cos(PELYAW), s=sin(PELYAW); return vec3(c*l.x+s*l.z,l.y,-s*l.x+c*l.z); }
vec3 pelPosW(vec3 l){ return PELP+pelDirW(l); }
#ifdef T7_PV2
vec3 headToBody(vec3 h){ return pelHeadToBody(PS,h); }
vec3 headDir(vec3 h){ return pelHeadDir(PS,h); }
#else
vec3 headToBody(vec3 h){
  float pt=PS.headPitch; vec3 v=h; v.yz*=rot(pt*.9); v.xz*=rot(-PS.headYaw);
  return v+vec3(0.,.38-max(pt,0.)*.06,.07+pt*.07)+vec3(0.,1.04,.02)-vec3(0.,PS.crouch*.18,0.);
}
vec3 headDir(vec3 h){ vec3 v=h; v.yz*=rot(PS.headPitch*.9); v.xz*=rot(-PS.headYaw); return v; }
#endif
// 右臂两段式 IK（右侧 = 局部 -x）；H 为手（握把）位置
void t7arm(vec3 H){
  vec3 S=vec3(-.215,.955-PS.crouch*.18,-.02);
  float L1=.25, L2=.26;
  vec3 d=H-S; float L=clamp(length(d),.12,L1+L2-.004); vec3 dn=normalize(d); H=S+dn*L;
  float a=(L1*L1-L2*L2+L*L)/(2.*L); float hh=sqrt(max(L1*L1-a*a,0.));
  vec3 pole=normalize(vec3(-.5,-1.,-.35)); vec3 pv=pole-dn*dot(pole,dn); pv=pv/max(length(pv),1e-4);
  ARMS=S; ARME=S+dn*a+pv*hh; ARMH=H; ARMON=1.;
}
// 枪指向局部目标 T：手伸向 肩→目标 方向，返回枪管方向
vec3 t7aim(vec3 T,float reach){
  vec3 S=vec3(-.215,.955-PS.crouch*.18,-.02);
  vec3 d=normalize(T-S);
  vec3 H=S+d*reach+vec3(.05,-.02,0.);
  vec3 f=normalize(T-H);
  vec3 u=normalize(cross(cross(f,vec3(0.,1.,0.)),f));
  t7arm(H-u*.05-f*.045);
  GUNON=1.; GUNO=H; GUNF=f; GUNU=u;
  return f;
}
// 义眼：世界坐标中心 EYEW、朝外轴 EYEAX、上方向 EYEU（按头部姿态算好）
void t7eye(){
  vec3 ec=headToBody(vec3(.068,.025,.047));
  EYEW=pelPosW(ec);
  EYEAX=normalize(pelDirW(headDir(vec3(1.,.05,.25))));
  EYEU=normalize(pelDirW(headDir(vec3(0.,1.,0.)))); EYEU=normalize(EYEU-EYEAX*dot(EYEU,EYEAX));
}
#ifdef T7_LEGS
// 走路的腿（风衣下摆以下才看得见）：机械护甲小腿 + 橙色蹼足
float sdPelLegs(vec3 q){
  float d=1e9, cr=PS.crouch*.18;
  for(int i=ZERO;i<2;i++){
    float sd=i==0?-1.:1.;
    float c=fract((WALKPH+(i==0?0.:PI))/TAU);
    float st=.22*WALKAMT, fz, lift=0.;
    if(c<.55){ fz=mix(st,-st,c/.55); }
    else { float u=(c-.55)/.45; fz=mix(-st,st,smoothstep(0.,1.,u)); lift=sin(u*PI)*.07*WALKAMT; }
    vec3 hip=vec3(sd*.085,.34-cr,0.), ank=vec3(sd*.1,.065+lift,fz);
    float leg=sdRoundCone(q,hip,ank,.034,.024);
    vec3 fq=q-ank-vec3(sd*.01,-.045,.07); fq.yz*=rot(lift*2.5);
    float foot=sdEllipsoid(fq,vec3(.06,.017,.1));
    d=min(d,smin(leg,foot,.025));
  }
  return d;
}
#endif
#ifdef T7_ARM
// 右臂（袖子 + 袖口 + 翼尖指羽）：返回距离，m 输出材质（1 风衣 / 10 飞羽）
float sdArm(vec3 q,out float m){
  float sl=sdRoundCone(q,ARMS,ARME,.07,.062);
  vec3 fd=normalize(ARMH-ARME);
  vec3 cuff=ARMH-fd*.07;
  sl=smin(sl,sdRoundCone(q,ARME,cuff,.062,.056),.03);
  m=1.;
  vec3 side=cross(fd,vec3(1.,0.,0.)); side/=max(length(side),1e-4);
  vec3 up=cross(side,fd);
  float fe=1e9;
  for(int i=ZERO;i<3;i++){
    float fi=float(i)-1.;
    vec3 a=cuff+side*fi*.018;
    vec3 b=ARMH+side*fi*.024+up*(-.03+abs(fi)*.012)+fd*(.03-abs(fi)*.01);
    fe=min(fe,sdCapsule(q,a,b,.012-abs(fi)*.002));
  }
  if(fe<sl){ m=10.; }
  return min(sl,fe);
}
// 老式六发左轮（局部：原点在机匣，+z 枪管，+y 上；长约 26cm）。m：43 枪钢 44 胡桃木
float sdGun(vec3 p,out float m){
  vec3 d=p-GUNO; vec3 R=normalize(cross(GUNU,GUNF));
  vec3 g=vec3(dot(d,R),dot(d,GUNU),dot(d,GUNF));
  float bb=sdBox(g-vec3(0.,-.02,.06),vec3(.03,.08,.15));
  m=43.; if(bb>.02) return bb;
  float barrel=sdCylZ(g-vec3(0.,.012,.105),.0098,.078);
  float rib=sdBox(g-vec3(0.,.0215,.105),vec3(.0033,.0045,.078));
  float sight=sdBox(g-vec3(0.,.027,.176),vec3(.0012,.0055,.006));
  float ej=sdCylZ(g-vec3(0.,-.005,.07),.0052,.045);
  float drum=sdCylZ(g,.0215,.021);
  float a=atan(g.y,g.x); float sec=TAU/6.; float aa=mod(a+sec*.5,sec)-sec*.5;
  vec2 cp=length(g.xy)*vec2(cos(aa),sin(aa));
  drum=smax(drum,-(length(cp-vec2(.0255,0.))-.006),.002);
  float frame=sdRoundBox(g-vec3(0.,.0,-.004),vec3(.0072,.027,.034),.004);
  float ham=sdRoundBox(g-vec3(0.,.027,-.042),vec3(.0026,.0075,.0075),.002);
  vec3 gp=g-vec3(0.,-.05,-.05); gp.yz*=rot(-.38);
  float grip=sdRoundBox(gp,vec3(.0112,.047,.0165),.008);
  float guard=max(abs(length(g.yz-vec2(-.026,-.006))-.017)-.0022,abs(g.x)-.0028); guard=max(guard,g.y+.024);
  float met=min(min(min(barrel,rib),min(sight,ej)),min(min(drum,frame),min(ham,guard)));
  met=max(met,-max(length(g.xy-vec2(0.,.012))-.0045,.02-g.z));
  if(grip<met){ m=44.; return grip; }
  return met;
}
#endif

// ---------- CRT 终端（局部：原点=屏幕中心，+z 指出屏幕，+x=观者右手）
vec3 crtLocal(vec3 p){ vec3 q=p-CRTC; q.xz=-q.xz; q.yz*=rot(-CRTTILT); return q; }
float sdCRT(vec3 q,out float m){
  m=40.;
  float bb=sdBox(q-vec3(0.,-.02,-.19),vec3(.23,.22,.26)); if(bb>.03) return bb;
  float body=sdRoundBox(q-vec3(0.,-.02,-.12),vec3(.2,.175,.12),.028);
  float back=sdRoundBox(q-vec3(0.,.0,-.3),vec3(.15,.135,.11),.05);
  body=smin(body,back,.05);
  float open=sdBox2(q.xy,vec2(.138,.102))-.022;
  body=smax(body,-max(open,-q.z-.03),.008);
  float knob=sdCylZ(vec3(abs(q.x-.125)-.02,q.y+.155,q.z),.008,.008);
  body=min(body,knob);
  float glass=max(length(q-vec3(0.,0.,-.53))-.548,open+.004);
  if(glass<body){ m=41.; return glass; }
  return body;
}
// 粗电缆：CRT 背后 → 从座垫和椅背之间垂下 → 沿地板钻进检修口（两段胶囊 + 一段弯）
float sdCable(vec3 p){
  float bb=sdBox(p-vec3(.5,.3,2.35),vec3(.16,.34,.42)); if(bb>.05) return bb;
  vec2 b1=sdBezier(p,vec3(.6,.55,2.1),vec3(.42,.42,2.26),vec3(.44,.03,2.4));
  float c2=sdCapsule(p,vec3(.44,.022,2.4),vec3(.62,.022,2.74),0.);
  return min(b1.x,c2)-.021;
}

// ---------- 双人座单元（局部：x=0 为单元中心，过道座在 -.24、靠窗座在 +.24；y 上；z 朝座椅正面）
float sdSeatPair(vec3 q,out float m){
  float xs=abs(q.x)-.24;
  vec3 b=q-vec3(0.,.44,-.2); b.yz*=rot(-.15);
  b.z-=xs*xs*1.3;
  float back=sdRoundBox(b-vec3(0.,.42,0.),vec3(.445,.42,.03),.03);
  float roll=max(length(vec2(b.y-.835,b.z+.004))-.036,abs(q.x)-.43);
  back=smin(back,roll,.025);
  float pad=sdRoundBox(vec3(xs,b.y-.41,b.z-.04),vec3(.17,.33,.022),.022);
  float cloth=sdRoundBox(vec3(xs,b.y-.73,b.z-.064),vec3(.15,.085,.006),.006);
  vec3 c=vec3(xs,q.y-.425,q.z-.045); c.yz*=rot(.05);
  float cush=sdRoundBox(c,vec3(.19,.05,.205),.045);
  float base=sdRoundBox(q-vec3(0.,.33,.03),vec3(.445,.035,.2),.02);
  float d=min(back,base); m=21.;
  if(cush<d){d=cush;m=22.;}
  if(pad<d){d=pad;m=22.;}
  if(cloth<d){d=cloth;m=23.;}
  float ar=sdRoundBox(q-vec3(-.465,.6,0.),vec3(.022,.022,.19),.016);
  ar=min(ar,sdBox(q-vec3(-.465,.47,-.12),vec3(.012,.13,.012)));
  float leg=sdBox(q-vec3(-.34,.16,-.02),vec3(.022,.16,.03));
  leg=min(leg,sdBox(q-vec3(-.34,.008,-.02),vec3(.06,.008,.1)));
  float hnd=sdCapsule(b,vec3(-.42,.9,-.012),vec3(-.27,.9,-.012),.011);
  float mt=min(min(ar,leg),hnd);
  if(mt<d){d=mt;m=24.;}
  return d*.85;
}

// ======================== 车厢细节距离场（车厢壳另行解析求交，鹈鹕另行步进）
vec2 mapCar(vec3 p){
  float ax=abs(p.x), sx=p.x<0.?-1.:1.;
  vec2 r=vec2(1e9,0.);
  // ---- 座椅 + 暖气罩
  float sreg=max(.42-ax,p.y-1.42);
  if(sreg<.06){
    float k=rowK(p.z), zl=p.z-(SZ0+k*SP);
    float d=.69-abs(zl), m=21.;
    float ty=rowType(k,sx);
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
    r=opU(r,vec2(sdBox(dq-vec3(0.,.09,.19),vec3(.085,.022,.004)),38.));
    float hf=max(abs(sdBox2(vec2(p.x,p.z-HATCHZ),vec2(.42,.42)))-.03,abs(p.y-TH+.04)-.045);
    r=opU(r,vec2(hf,30.));
  } else r.x=min(r.x,creg);
  // ---- CRT 与电缆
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

#ifdef T7_PEL
// ======================== 鹈鹕（含腿、右臂、左轮）：独立距离场 + 独立步进，只在包围圆柱内执行
vec2 mapPel(vec3 p){
  vec3 lp=pelLocal(p);
  float pm; float pd=T7PELSDF(lp,pm);
  if(pd<.3){
#ifdef T7_LEGS
    pd=max(pd,.24-PS.crouch*.18-lp.y);
    float lg=sdPelLegs(lp); if(lg<pd){ pd=lg; pm=46.; }
#endif
    if(POUCHB>0.){ float pb=sdEllipsoid(lp-POUCHP,vec3(.05,.055,.085)*POUCHB); if(pb<pd) pm=4.; pd=smin(pd,pb,.02); }
#ifdef T7_ARM
    if(ARMON>.5){
      float cut=sdBox(lp-vec3(-.36,.56,0.),vec3(.13,.36,.17));
      cut=max(cut,-(lp.x+.235+(.9-lp.y)*.06));
      pd=max(pd,-cut);
      float am; float ad=sdArm(lp,am); if(ad<pd){ pd=ad; pm=am; }
    }
#endif
  }
#ifdef T7_ARM
  if(GUNON>.5){ float gm; float gd=sdGun(lp,gm); if(gd<pd){ pd=gd; pm=gm; } }
#endif
  return vec2(pd,pm);
}
// 竖直包围圆柱（世界坐标，中心 PELP.xz，半径 PELR，高 PELH）→ (进入 t, 离开 t)
vec2 pelBound(vec3 ro,vec3 rd){
  vec2 oc=ro.xz-PELP.xz, d=rd.xz;
  float a=max(dot(d,d),1e-7), b=dot(oc,d), c=dot(oc,oc)-PELR*PELR;
  float h=b*b-a*c;
  if(h<0.) return vec2(1e9,-1e9);
  h=sqrt(h);
  float t0=(-b-h)/a, t1=(-b+h)/a;
  float ry=abs(rd.y)<1e-5?1e-5:rd.y;
  float y0=(PELP.y-.04-ro.y)/ry, y1=(PELP.y+PELH-ro.y)/ry;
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
      if(h.x<.00025+.0006*t){ ph=1; p=q; m=h.y; eps=.0002+.0004*t; continue; }
      t+=h.x*.92; if(t>t1||i>=maxs) break;
    } else {
      nacc+=e*h.x; ns++; if(ns>3) break;
    }
  }
  if(ph==1){ nor=nacc/max(length(nacc),1e-9); return vec2(t,m); }
  return vec2(t1,-1.);
}
#endif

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

// ======================== 窗外：被雨水与运动模糊拉成横向色带的城市（列车沿 +z 行驶，景物向 -z 流走）
// 所有图案都在世界纵向坐标 u 上按距离做了模糊（运动模糊 + 湿玻璃散射），不会出现高频闪烁噪点。
vec3 neonPal(float h){ return h<.34?vec3(1.,.1,.42):h<.58?vec3(.12,.8,1.):h<.78?vec3(1.,.5,.12):h<.88?vec3(.55,.25,1.):vec3(.85,.9,1.); }
// 车窗投进车厢的光（照明用的平均色）
vec3 neonCol(float u,float side){
  float sc=u/11.+side*.37;
  vec3 h=hash32(vec2(floor(sc),side*13.+3.));
  float f=fract(sc);
  float on=smoothstep(0.,.25,f)*smoothstep(.85,.4,f)*step(.25,h.y);
  return neonPal(h.x)*on*(.35+.9*h.z)*OUTPOW;
}
float poleShadow(float u){ float f=fract(u/25.)-.5; return 1.-.8*exp(-f*f*25.*25./1.4); }
float boxCov(float x,float a,float b,float w){ return sat((x-a)/w+.5)-sat((x-b)/w+.5); }
vec3 outsideView(vec3 p,vec3 rd,float side){
  float ix=1./max(abs(rd.x),.04);
  float run=TRAINV*T7TIME, pw=OUTPOW;
  // 天空：被城市映成脏橙/紫的低云，闪电照亮云底
  vec3 q=p+rd*(600.*ix);
  float cl=noise2(vec2((q.z+run*.3)*.0025,q.y*.005+side*3.))*.7+noise2(vec2(q.z*.008+run*.0004,q.y*.014))*.3;
  vec3 col=mix(vec3(.13,.045,.07)*(.25+.75*pw),vec3(.008,.01,.026),smoothstep(-.05,.5,rd.y))*(.4+cl);
  col+=vec3(.5,.58,1.)*LIGHTN*(.25+2.2*cl*cl)*smoothstep(-.25,.35,rd.y);
  // 远景楼群（~170m）：剪影 + 被拉成横向光条的楼层灯
  q=p+rd*(170.*ix);
  float u=q.z+run*.98, y=q.y;
  float sk=-12.+70.*noise2(vec2(u*.011,side*5.))+35.*noise2(vec2(u*.04,side*9.+2.));
  float bld=smoothstep(2.,-2.,y-sk);
  float fl=floor(y/3.6), fy=fract(y/3.6);
  float lit=smoothstep(.45,.75,noise2(vec2(u*.07,fl*1.37+side*11.)))*smoothstep(.15,.35,fy)*smoothstep(.85,.6,fy);
  vec3 lc=mix(vec3(1.,.62,.3),vec3(.5,.7,1.),step(.6,hash11(floor(u/26.)+side)));
  col=mix(col,vec3(.004,.005,.011)*(.3+.7*pw)+lc*lit*.55*pw+vec3(.35,.4,.6)*LIGHTN*.05,bld);
  // 下方高架桥面的车流（白头灯 / 红尾灯，拉成线）
  for(int i=ZERO;i<2;i++){
    float D=40.+float(i)*36.; vec3 m=p+rd*(D*ix);
    float yy=m.y+15.+float(i)*7.;
    float lane=exp(-yy*yy*6.);
    float s=m.z+run*(i==0?1.6:.4)+float(i)*13.;
    float cars=smoothstep(.4,1.,noise2(vec2(s*.05,float(i)*7.+side*3.)));
    col+=(i==0?vec3(1.,.82,.62):vec3(1.,.1,.05))*lane*cars*1.6*pw;
  }
  // 中景：霓虹招牌被运动模糊成横向色带（两层，带柔光晕）
  for(int i=ZERO;i<2;i++){
    float fi=float(i), D=14.+fi*20.;
    vec3 m=p+rd*(D*ix);
    float uu=m.z+run+fi*57.;
    float cell=floor(uu/11.); vec3 h=hash32(vec2(cell,side*7.+fi*3.));
    float x0=cell*11.+h.x*3., L=2.+h.y*6.;
    float yc=-3.+h.z*7.+fi*3., hh=.18+.45*hash11(cell*1.7+side+fi);
    float B=.7+.05*D;
    float cu=boxCov(uu,x0,x0+L,B);
    float cy=boxCov(m.y,yc-hh,yc+hh,.08+.004*D);
    float halo=exp(-pow((m.y-yc)/(hh*3.+.6),2.))*boxCov(uu,x0-1.,x0+L+1.,B*2.);
    float rows=.65+.35*sin((m.y-yc)/hh*9.42+hash11(cell)*6.);
    float on=step(.22,hash11(cell*3.7+side+fi*9.))*(.85+.15*sin(T7TIME*(7.+h.x*20.)));
    vec3 c=neonPal(hash11(cell*.71+side*1.3+fi));
    col+=c*on*(cu*cy*rows*(3.2-fi*1.1)+halo*.25)*pw;
  }
  // 近景：接触网立柱掠过（深色拖影 + 柱顶灯）
  vec3 nq=p+rd*(3.4*ix);
  float un=nq.z+run;
  float f=fract(un/25.)-.5;
  float pole=exp(-f*f*25.*25./.9)*step(.01,TRAINV);
  col*=1.-.85*pole*smoothstep(4.,2.5,nq.y);
  col+=vec3(1.,.72,.42)*exp(-pow((nq.y-3.)/.25,2.))*pole*2.*pw;
  return col;
}
// 窗玻璃上的雨：水珠（折射偏移）+ 被风吹向车尾的水痕；moving=0 时水珠竖直下流。返回 (偏移xy, 覆盖)
vec3 glassRain(vec2 g,float t,float moving){
  vec2 acc=vec2(0); float m=0.;
  for(int l=ZERO;l<2;l++){
    float sc=l==0?11.:20.;
    vec2 p=g*sc; p.x+=t*moving*(l==0?1.1:2.)+float(l)*7.3; p.y+=t*(1.-moving)*(l==0?.08:.15);
    vec2 id=floor(p), f=fract(p)-.5; vec3 h=hash32(id+float(l)*17.);
    vec2 c=(h.xy-.5)*.45; float rr=.12+.18*h.z;
    vec2 d=(f-c)/rr; d.x*=mix(1.,.45,moving);
    float dl=dot(d,d);
    float k=sat(1.-dl)*step(.45,h.z);
    acc+=d*k*.035; m=max(m,k*k*(3.-2.*k));
  }
  vec2 s=g*vec2(2.,26.); s.x+=t*moving*3.5;
  float id=floor(s.y); float hh=hash11(id);
  float streak=smoothstep(.16,.0,abs(fract(s.y)-.5-(hh-.5)*.3))*smoothstep(.35,.8,noise2(vec2(s.x*.5+hh*40.,id)))*step(.6,hh)*moving;
  m=max(m,streak*.55);
  return vec3(acc,m);
}

// ======================== 灯光
vec3 tubeColor(float k,float side){ float h=hash12(vec2(k*3.1,side+5.)); return mix(vec3(.8,1.,.88),vec3(.9,.97,1.06),h)*(.9+.2*h); }
float capOcc(vec3 p,vec3 l,float dl){          // 鹈鹕身体（胶囊）对光线的软遮挡
#ifdef T7_PEL
  if(PELON<.5) return 1.;
  vec3 a=PELP+vec3(0.,.3,0.), b=PELP+vec3(0.,1.45-PS.crouch*.18,0.);
  float s,tr; float d=raySeg(p,l,a,b,s,tr);
  if(tr<.05||tr>dl) return 1.;
  return mix(.12,1.,smoothstep(.12,.28+.06*tr,d));
#else
  return 1.;
#endif
}
// 直接光：日光灯管（两排 × 最近 3 根，线光源解析辐照度）、窗外霓虹/闪电的窗形光斑、点光源（摄像头/CRT/义眼/枪口焰）
// lite=1（反射命中点）时只算最近一根灯管
void carLights(vec3 p,vec3 n,vec3 rd,float rough,float self,float lite,out vec3 D,out vec3 S){
  D=vec3(0); S=vec3(0);
  float sh=exp2(10.*(1.-rough)+1.), nrm=(sh+8.)/25.*(1.-rough*.7);
  vec3 rf=reflect(rd,n);
  float kc=floor((p.z-TUB0)/TUBP+.5);
  float up=mix(.12,1.,smoothstep(TH-.04,TH-.2,p.y));          // 灯槽遮挡：灯管上方的顶板只吃到少量光
  int nt=lite>.5?2:6;
  if(TUBEALL>0.) for(int j=ZERO;j<nt;j++){
    float side=(j&1)==0?-1.:1.;
    int o=j>>1; float kk=kc+(o==1?-1.:o==2?1.:0.);
    if(kk<0.||kk>13.) continue;
    float lv=tubeLevel(kk,side); if(lv<=.002) continue;
    vec3 a=vec3(side*.62,TH-.075,TUB0+kk*TUBP-.56);
    float s0=p.z-a.z; vec3 pf=vec3(a.x,a.y,p.z)-p; float dd=max(length(pf),.06);
    float ang=atan((1.12-s0)/dd)+atan(s0/dd);
    vec3 cp=vec3(a.x,a.y,clamp(p.z,a.z,a.z+1.12)); vec3 l=normalize(cp-p);
    float ndl=sat(dot(n,pf/dd)*.5+dot(n,l)*.5);
    float occ=self>.5?1.:capOcc(p,l,length(cp-p));
    vec3 lc=tubeColor(kk,side)*lv*occ*up;
    D+=lc*ndl*ang/dd*.4;
    float zr=clamp(p.z+rf.z*(dd/max(length(rf.xy),.2)),a.z,a.z+1.12);   // 高光代表点：反射方向在灯管轴上的近似交点
    vec3 lr=vec3(a.x,a.y,zr)-p; float d2=dot(lr,lr); lr*=inversesqrt(d2);
    S+=lc*pow(max(dot(rf,lr),1e-6),sh)*nrm*sat(dot(n,lr)*3.)/(1.+d2)*1.6;
  }
  for(int i=ZERO;i<2;i++){
    float side=i==0?-1.:1.;
    vec3 l=normalize(vec3(side,.2,.06*sin(T7TIME*.3+side)));
    float tw=(side*TGL-p.x)/l.x;
    vec3 w=p+l*tw;
    float blur=.02+.05*tw;
    float msk=smoothstep(blur,-blur,winHole(w.z,w.y))*step(0.,tw);
    float u=w.z+TRAINV*T7TIME;
    vec3 c=neonCol(u,side)*poleShadow(u)*1.4+vec3(.03,.015,.04)*OUTPOW+vec3(.7,.8,1.)*LIGHTN*5.;
    float occ=self>.5?1.:capOcc(p,l,tw);
    float fall=1./(1.+tw*tw*.2);
    D+=c*msk*sat(dot(n,l))*occ*fall;
    S+=c*msk*occ*pow(max(dot(rf,l),1e-6),sh)*nrm*.4;
    float dw=side*TGL-p.x;
    D+=c*.12*sat(dot(n,vec3(side,0.,0.))*.6+.4)/(1.+dw*dw*3.)*smoothstep(.4,.9,p.y)*smoothstep(1.95,1.5,p.y);
  }
  for(int i=ZERO;i<4;i++){
    vec3 lp, lc; float soft, wrap=.1;
    if(i==0){ lp=DOMEP-vec3(0.,.07,0.); lc=vec3(1.,.06,.03)*DOMEON*(1.-DOMEDEAD)*.12; soft=.02; }
    else if(i==1){
      vec3 ns=vec3(0.,sin(CRTTILT),-cos(CRTTILT));
      lp=CRTC+ns*.06; vec3 l=normalize(lp-p);
      lc=CRTL*sat(dot(-l,ns)*.9+.1)*.45; soft=.05; wrap=.15;
      if(self<.5) lc*=capOcc(p,l,length(lp-p));
    }
    else if(i==2){ lp=EYEW+EYEAX*.02; lc=vec3(1.,.07,.03)*PS.eyeGlow*.004; soft=.0006; wrap=.2; }
    else { lp=FLASHP; lc=vec3(1.,.72,.42)*FLASHL; soft=.01; wrap=0.; }
    if(lc.x+lc.y+lc.z<1e-5) continue;
    vec3 l=lp-p; float d2=dot(l,l); l*=inversesqrt(d2);
    D+=lc*sat(dot(n,l)*(1.-wrap)+wrap)/(soft+d2);
    S+=lc*pow(max(dot(rf,l),1e-6),sh)*nrm/(soft+d2);
  }
  D+=AMB*(vec3(.006,.008,.018)+vec3(.003,.005,.009)*n.y);
}
// 解析环境光遮蔽（不调用 mapCar，保证编译快）
float carAO(vec3 p,vec3 n){
  float ax=abs(p.x), ao=1.;
  ao*=mix(1.,.3,smoothstep(.42,.58,ax)*smoothstep(.36,.1,p.y));
  ao*=.5+.5*smoothstep(0.,.25,min(p.y,TW-ax+.06));
  ao*=.7+.3*smoothstep(0.,.3,TH-p.y+.12);
  if(ax>.42&&p.y<1.35){
    float k=rowK(p.z), zl=p.z-(SZ0+k*SP); float ty=rowType(k,p.x<0.?-1.:1.);
    if(ty!=0.){ float sz=ty*zl; ao*=.45+.55*smoothstep(0.,.14,length(vec2(sz+.15,p.y-.47))); }
  }
#ifdef T7_PEL
  if(PELON>.5){ vec3 q=p-PELP; ao*=1.-.6*exp(-dot(q.xz,q.xz)*12.)*smoothstep(.3,0.,p.y); }
#endif
  return ao*(.8+.2*n.y);
}

// ======================== 反射准备：扰动法线，返回 (反射权重, 粗糙度)；只有湿地板 / 玻璃 / 屏幕 / 镀铬 / 枪钢做反射弹射
float floorWet(vec3 p){
  float ax=abs(p.x), aisle=smoothstep(.4,.36,ax);
  float wet=smoothstep(.75,.3,length(vec2(p.x,(p.z-HATCHZ)*.75)))*(.55+.45*noise2(p.xz*5.));
  wet=max(wet,smoothstep(.55,.8,noise2(p.xz*1.3+7.))*.7*aisle);
#ifdef T7_LEGS
  if(PELON>.5){
    float zz=p.z-HATCHZ; float stI=floor(zz/.36);
    float fx=(mod(stI,2.)<.5?-.1:.1)+PELP.x*sat(zz/7.);
    vec2 fp=vec2(p.x-fx,fract(zz/.36)*.36-.18);
    wet=max(wet,smoothstep(.085,.045,length(fp*vec2(1.,.65)))*step(0.,zz)*step(p.z,PELP.z-.3)*.9);
  }
#endif
  return wet;
}
// 雨滴涟漪（ZERO 循环，不展开）
vec2 t7ripple(vec2 p,float t){
  vec2 acc=vec2(0); vec2 ip=floor(p);
  for(int k=ZERO;k<9;k++){
    vec2 c=ip+vec2(float(k%3-1),float(k/3-1)); vec3 h=hash32(c); if(h.z>.6) continue;
    float tt=fract(t*1.1+h.z*7.31); vec2 d=p-(c+h.xy); float r=length(d);
    float ring=r-tt*.75; float w=exp(-ring*ring*300.)*(1.-tt)*(1.-tt);
    acc+=d/max(r,1e-3)*w*sin(ring*70.)*.6;
  }
  return acc;
}
vec2 surfPrep(vec3 p,inout vec3 n,vec3 rd,float m){
  if(m==25.){
    float wet=floorWet(p);
    vec2 rp=t7ripple(p.xz*7.,T7TIME)*smoothstep(.6,.15,length(vec2(p.x,p.z-HATCHZ)));
    n=normalize(n+vec3(rp.x,0.,rp.y)*.6+vec3(noise2(p.xz*30.)-.5,0.,noise2(p.zx*30.)-.5)*.06*(1.-wet));
    return vec2(fresnel(n,rd,mix(.03,.07,wet))*mix(.35,1.,wet),mix(.5,.03,wet));
  }
  if(m==27.) return vec2(fresnel(n,rd,.06)*.85+.04,.03);
  if(m==41.){ vec3 nf=vec3(0.,sin(CRTTILT),-cos(CRTTILT)); n=normalize(nf+(n-nf)*CRTCURV+CRTRB); return vec2(fresnel(n,rd,CRTREFL),.02); }
  if(m==24.) return vec2(.45,.28);
  if(m==36.) return vec2(fresnel(n,rd,.05)*.8+.04,.04);
  if(m==43.) return vec2(.35,.22);
  return vec2(0.);
}

// ======================== 材质 + 着色（主命中点与反射命中点共用这一个函数，在循环里调用 → 源码只内联一次）
vec3 shadeCar(vec3 p,vec3 n,vec3 rd,float m,float t,float lite){
  vec3 alb=vec3(.3), emi=vec3(0); float rough=.6, metal=0., self=0.;
  float ax=abs(p.x), sx=p.x<0.?-1.:1.;
  if(m==27.){                                           // 车窗玻璃：窗外城市 + 雨（反射里只取霓虹色带）
    if(lite>.5) return (neonCol(p.z+TRAINV*T7TIME,sx)*.5+vec3(.02,.015,.03)*OUTPOW+vec3(.5,.55,.8)*LIGHTN*.5)*EXPO;
    vec3 gr=glassRain(vec2(p.z,p.y),T7TIME,step(1.,TRAINV));
#ifdef T7_XNOOUT
    vec3 o=neonCol(p.z+TRAINV*T7TIME,sx);
#else
    vec3 o=outsideView(p,normalize(rd+vec3(0.,gr.y,gr.x)*1.5),sx);
#endif
    o*=1.-gr.z*.35; o+=gr.z*(o*.6+vec3(.01,.013,.022)*OUTPOW+vec3(.3,.35,.45)*LIGHTN*.3);
    return o*EXPO;
  }
  if(m==39.) return (mix(vec3(.05,.03,.06),vec3(.012,.016,.035),sat(rd.y))+vec3(.5,.55,.8)*LIGHTN*.5)*OUTPOW*EXPO;   // 舱口：夜空
  if(m==36.){                                           // 半球摄像头：烟色玻璃 + 内部九叶红色光圈
    vec3 dq=p-DOMEP;
    vec3 ip=dq+rd*max((-.035-dq.y)/min(rd.y,-1e-3),0.);
    vec2 uv=ip.xz/.055;
    vec4 ir=iris9(uv,IRIS,T7TIME*.05);
    float on=DOMEON*(1.-DOMEDEAD);
    vec3 inner=vec3(.03,.03,.035)*ir.x*(.6+.4*sin(length(uv)*80.))+vec3(.55,.45,.35)*ir.y*(.06+.25*on)+vec3(.5,.4,.25)*ir.w*.25;
    inner+=vec3(1.,.05,.02)*(ir.z*6.+ir.y*.6)*on;
    inner*=smoothstep(1.06,.96,length(uv));
    float crack=DOMEDEAD*smoothstep(.05,0.,abs(sin(atan(dq.x,dq.z)*7.+length(dq.xz)*60.))*length(dq.xz)*3.);
    return (inner*.6+vec3(.3,.32,.35)*crack*.15)*EXPO;
  }
#ifdef T7_CRT
  if(m==41.){                                           // CRT 曲面玻璃屏
    if(lite>.5) return CRTL*.6*EXPO;
    vec3 q=crtLocal(p);
    vec2 uv=q.xy/vec2(.276,.204)+.5;
    float vig=smoothstep(.0,.05,uv.x)*smoothstep(1.,.95,uv.x)*smoothstep(0.,.05,uv.y)*smoothstep(1.,.95,uv.y);
    return (crtScreen(uv,t*PIXA/.204)*vig+vec3(.003,.005,.004))*EXPO;
  }
#endif
  float g=noise3(p*vec3(3.,23.,3.));
#ifdef T7_PEL
  if(m<20.){                                            // 鹈鹕
    vec3 lp=pelLocal(p);
    PelMat pm=T7PELMAT(m,lp,n); alb=pm.alb; rough=pm.rough; metal=pm.metal; emi=pm.emi; self=1.;
    if(m<1.5){ alb*=1.15; rough*=.8; }
#ifdef T7_EYEMAC
    if(m>7.5&&m<8.5){                                   // 义眼：与车顶摄像头同一个九叶光圈函数
      vec3 d=normalize(p-EYEW); vec3 ev=cross(EYEAX,EYEU);
      vec2 uv=vec2(dot(d,ev),dot(d,EYEU))/.78;
      vec4 ir=iris9(uv,EYEIRIS,0.);
      emi=(vec3(1.,.05,.02)*(ir.z*5.+ir.y*.8)+vec3(.6,.45,.25)*ir.w*.3)*PS.eyeGlow+vec3(.5,.42,.3)*ir.x*.05;
      alb=vec3(.05); rough=.05;
    }
#endif
  } else if(m==46.){                                    // 机械护甲腿 + 橙色蹼足
    vec3 lp=pelLocal(p); self=1.;
    if(lp.y>.08){ alb=vec3(.035,.036,.04); rough=.28; metal=.7; }
    else { alb=vec3(.7,.34,.12); rough=.5; }
  } else
#endif
  if(m==21.){                                           // 橙色玻璃钢座椅壳（80 年代，褪色、划痕）
    alb=vec3(.62,.21,.045)*(.75+.35*g)*(.7+.3*smoothstep(1.3,.8,p.y)); rough=.3+.25*g;
    if(rowK(p.z)==0.&&p.x>.45&&p.x<.9&&p.z>SZ0+.15){  // 7-0 号座号牌（椅背背面顶部）
      vec2 uv=vec2((p.x-.52)/.3,(1.16-p.y)/.1);
      if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){ alb=mix(vec3(.5,.4,.2),vec3(.04,.035,.02),t7lab(3.,vec2(uv.x*.12,uv.y),1.)); metal=.8; rough=.3; }
    }
  } else if(m==22.){                                    // 旧绒布坐垫（菱格暗纹 + 磨损）
    vec2 uv=vec2(p.z+p.x,p.y+p.z)*30.;
    alb=mix(vec3(.17,.045,.025),vec3(.32,.09,.04),(.5+.5*sin(uv.x)*sin(uv.y))*.55+g*.45)*(1.+.4*smoothstep(.55,.8,g)); rough=.95;
  } else if(m==25.){                                    // 地板：旧亚麻油毡 + 过道橡胶条 + 雨水湿痕
    float sp=noise2(p.xz*45.)*.5+noise2(p.xz*7.)*.5;
    float aisle=smoothstep(.4,.36,ax);
    alb=mix(vec3(.07,.075,.07),vec3(.04,.045,.045)*(.85+.3*sin(p.x*190.)),aisle)*(.65+.7*sp);
    alb*=1.-.5*smoothstep(.008,.0,abs(fract((p.z+.75)/1.9)-.5)*1.9);
    float wet=floorWet(p);
    alb*=1.-.5*wet; rough=mix(.5-.15*sp,.05,wet);
  } else if(m==26.||m==28.){                            // 侧墙：上部奶油色烤漆，下部木纹贴面；窗框铝
    if(m==28.||(winHole(p.z,p.y)>-.005&&winHole(p.z,p.y)<.03)){ alb=vec3(.4,.41,.42); rough=.3; metal=.85; }
    else if(p.y<.82){
      alb=mix(vec3(.12,.06,.028),vec3(.21,.105,.05),noise2(vec2(p.z*3.,p.y*90.+g*6.)))*(1.-.4*smoothstep(.25,0.,p.y)); rough=.4;
    } else if(p.y<.86){ alb=vec3(.38,.38,.39); metal=.9; rough=.3; }
    else {
      alb=vec3(.42,.4,.34)*(.85+.2*g)*(1.-.3*smoothstep(.55,.85,noise3(p*vec3(.6,3.,1.2)))); rough=.55;
      alb*=1.-.4*smoothstep(.006,.0,abs(fract((p.z+.75+SP*.5)/SP)-.5)*SP);
      float dz=abs(p.z-DOORZ);
      if(dz<.55){ alb=mix(alb,vec3(.3,.33,.35),step(dz,.5))*(1.-.6*smoothstep(.008,0.,abs(dz-.5))-.4*smoothstep(.006,0.,dz)); metal=.3; rough=.4; }
    }
  } else if(m==29.){                                    // 日光灯管
    float k=clamp(floor((p.z-TUB0)/TUBP+.5),0.,13.);
    float zt=abs(p.z-(TUB0+k*TUBP));
    alb=vec3(.6); rough=.2;
    emi=tubeColor(k,sx)*tubeLevel(k,sx)*TUBEALL*(6.*(1.-smoothstep(.35,.56,zt)*.6)-smoothstep(.5,.565,zt)*4.)+vec3(.03,.035,.03)*smoothstep(.5,.565,zt);
  } else if(m==32.){                                    // 车顶 / 风道：米白面板 + 出风口格栅 + 霉斑；拱角处的车厢广告
    float slot=step(.5,fract(p.z*14.))*step(ax,.22)*step(p.y,TH-.06)*step(fract((p.z+.75)/1.9),.68);
    alb=vec3(.4,.39,.35)*(.8+.25*g)*(1.-.8*slot)*(1.-.5*smoothstep(.006,0.,abs(fract((p.z+.75)/1.9)-.5)*1.9)); rough=.6;
    alb*=1.-.35*smoothstep(.5,.8,noise2(p.xz*vec2(2.,.7)+3.))*smoothstep(.6,1.2,ax);
#ifdef T7_ADS
    if(ax>TW-RC*.9&&p.y>1.66&&p.y<2.04){
      float k=rowK(p.z);
      vec2 uv=vec2((p.z-(SZ0+k*SP))/.78+.5,(2.0-p.y)/.3);
      if(uv.x>.04&&uv.x<.96&&uv.y>.06&&uv.y<.94&&k!=1.&&k!=2.){
        vec3 h=hash32(vec2(k,sx*3.));
        vec3 pc=h.x<.33?vec3(.3,.08,.07):h.x<.66?vec3(.06,.15,.22):vec3(.32,.26,.1);
        float tx=t7lab(4.+floor(h.y*3.),vec2((sx>0.?uv.x:1.-uv.x)*.42+.02,(uv.y-.2)/.4),1.5);
        alb=mix(pc*(.8+.3*g),vec3(.6,.57,.5),tx*.8)*(.7+.3*g); rough=.4;
      }
    }
#endif
  } else if(m==33.){                                    // 端墙与端门（门上小窗通往黑暗的连廊）+ LED 线路牌
    bool door=ax<.44&&p.y<1.98;
    alb=(door?vec3(.15,.18,.2):vec3(.4,.37,.32))*(.85+.3*g)*(door?1.-.7*smoothstep(.01,0.,abs(ax-.44)):1.); rough=door?.35:.55; metal=door?.4:0.;
    if(door&&ax<.25&&p.y>1.12&&p.y<1.72){ alb=vec3(.01); rough=.05; emi=vec3(.012,.016,.03)*(1.+LIGHTN*10.); }
#ifdef T7_LED
    vec2 uv=vec2((p.z<0.?p.x:-p.x)+.52,p.y-1.995)/vec2(1.04,.11);
    if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
      alb=vec3(.012); rough=.25;
      vec2 dots=vec2(150.,14.); vec2 dg=floor(uv*dots), df=fract(uv*dots)-.5;
      float cyc=mod(T7TIME+1.3,9.); bool jp=cyc>4.5; float tt=jp?cyc-4.5:cyc;
      float w=jp?LBW1:LBW0, span=1.04/.11*.0625, c=(w-span)*.5;
      float scroll=tt<1.2?mix(-span,c,tt/1.2):tt<3.3?c:mix(c,w,(tt-3.3)/1.2);
      scroll=floor(scroll/(span/dots.x))*(span/dots.x);
      float on=step(.35,t7lab(jp?1.:0.,vec2(scroll+(dg.x+.5)/dots.x*span,1.-(dg.y+.5)/dots.y),0.));
      emi=vec3(1.,.36,.04)*(on*3.2+.05)*smoothstep(.45,.2,length(df))*LEDON;
    }
#endif
  } else if(m==38.){                                    // 铭牌：黄铜 + 蚀刻字
    alb=vec3(.42,.32,.15)*(.8+.3*g); rough=.3; metal=1.;
    vec2 tp=vec2(((p.z>DOMEP.z+.19?1.:-1.)*p.x+.08)/.16,(DOMEP.y+.112-p.y)/.044);
    alb*=1.-.85*t7lab(2.,vec2(tp.x*.6,tp.y),.5);
  }
#ifdef T7_CRT
  else if(m==40.){                                      // CRT 外壳：泛黄米色塑料
    vec3 q=crtLocal(p);
    alb=vec3(.52,.46,.35)*(.82+.28*g)*(1.-.55*step(.5,fract(q.x*55.))*step(q.z,-.06)*smoothstep(.09,.12,q.y)); rough=.42+.15*g;
    emi=vec3(.2,1.,.3)*smoothstep(.006,.003,length(q.xy-vec2(-.16,-.157)))*CRTON*4.;
  }
#endif
  else if(m==23.){ alb=vec3(.5,.49,.45)*(.85+.15*g); rough=.92; }                 // 白色头枕巾
  else if(m==24.){ alb=vec3(.72,.71,.69); rough=.25; metal=1.; }                   // 镀铬扶手
  else if(m==30.){ alb=vec3(.38,.39,.4)*(.8+.3*g); rough=.35; metal=.7; }          // 铝灯槽
  else if(m==31.){ alb=p.y>1.86?vec3(.06,.06,.07):vec3(.6,.58,.52); rough=.45; }  // 吊环
  else if(m==34.){ alb=vec3(.26,.25,.23)*(.8+.3*g); rough=.5; metal=.5; }          // 暖气罩
  else if(m==37.){ alb=vec3(.05,.05,.055); rough=.3; metal=.5; }
  else if(m==42.){ alb=vec3(.014); rough=.3; }                                     // 电缆
  else if(m==43.){ alb=vec3(.1,.11,.13); rough=.15; metal=1.; self=1.; }           // 发蓝枪钢
  else if(m==44.){ alb=vec3(.2,.09,.035)*(.7+.5*g); rough=.35; self=1.; }          // 胡桃木握把
  else if(m==45.){ alb=vec3(.4,.4,.42)*(.8+.3*step(.5,fract(p.z*40.))); rough=.3; metal=.9; }  // 行李架
  vec3 D,S; carLights(p,n,rd,rough,self,lite,D,S);
  vec3 f0=mix(vec3(.04),alb,metal);
  return ((alb*(1.-metal)*D+f0*S)*carAO(p,n)+emi)*EXPO;
}

// ======================== 体积：灯管辉光、窗外霓虹光柱、灯光照亮的空气、摄像头红点、CRT 漏光、LED、舱口光柱与雨
vec3 carVolume(vec3 ro,vec3 rd,float tmax,vec2 fc){
  vec3 v=vec3(0);
  if(TUBEALL>0.) for(int i=ZERO;i<2;i++){
    float side=i==0?-1.:1.;
    vec3 a=vec3(side*.62,TH-.075,TUB0-.56), b=vec3(side*.62,TH-.075,TUB0+13.*TUBP+.56);
    float s,tr; float d=raySeg(ro,rd,a,b,s,tr);
    if(tr<tmax){
      float z=mix(a.z,b.z,s); float k=clamp(floor((z-TUB0)/TUBP+.5),0.,13.);
      float lv=tubeLevel(k,side)*smoothstep(.62,.5,abs(z-(TUB0+k*TUBP)));
      v+=tubeColor(k,side)*lv*(.0008/(d*d+.0008)*.45+.05/(d*d+.05)*.05);
    }
  }
#ifndef T7_XNOVOL
  // 沿视线抖动采样（6 段 × 两侧）：窗外光线穿过雾气形成的光柱 + 被灯管照亮的空气（灯灭处空气也暗下来）+ CRT 漏光
  {
    float tE=min(tmax,10.), dt=tE/6.;
    float jit=hash12(fc+fract(T7TIME*7.3)*97.);
    vec3 acc=vec3(0);
    for(int i=ZERO;i<12;i++){
      float side=(i&1)==0?-1.:1.;
      vec3 q=ro+rd*((float(i>>1)+jit)*dt);
      vec3 l=normalize(vec3(side,.2,.06*sin(T7TIME*.3+side)));
      float tw=(side*TGL-q.x)/l.x;
      vec3 w=q+l*tw;
      float u=w.z+TRAINV*T7TIME;
      acc+=(neonCol(u,side)*poleShadow(u)*1.3+vec3(.6,.7,1.)*LIGHTN*3.)*smoothstep(.05,-.05,winHole(w.z,w.y))/(1.+tw*tw*.25);
      float k=clamp(floor((q.z-TUB0)/TUBP+.5),0.,13.);
      vec3 lq=vec3(side*.62,TH-.075,q.z)-q;
      acc+=tubeColor(k,side)*tubeLevel(k,side)*TUBEALL*.3/(.4+dot(lq,lq));
      vec3 cq=CRTC-q; acc+=CRTL*.04/(.05+dot(cq,cq));
    }
    v+=acc*dt*HAZE;
  }
#endif
  float on=DOMEON*(1.-DOMEDEAD);
  v+=vec3(1.,.06,.03)*on*(pointGlow(ro,rd,tmax,DOMEP-vec3(0.,.05,0.),.01)*1.2+pointGlow(ro,rd,tmax,DOMEP-vec3(0.,.05,0.),.15)*.04);
  vec3 cp=CRTC+vec3(0.,.03,-.12);
  v+=CRTL*(pointGlow(ro,rd,tmax,cp,.25)*.04+pointGlow(ro,rd,tmax,cp,.8)*.012);
  v+=vec3(1.,.75,.45)*FLASHL*(pointGlow(ro,rd,tmax,FLASHP,.08)*.15+pointGlow(ro,rd,tmax,FLASHP,.6)*.02);
#ifdef T7_LED
  v+=vec3(1.,.36,.04)*LEDON*segGlow(ro,rd,tmax,vec3(-.5,2.05,ZA+.1),vec3(.5,2.05,ZA+.1),.08)*.08;
#endif
#ifdef T7_HATCH
  {
    float s,tr; float d=raySeg(ro,rd,vec3(0.,TH+.3,HATCHZ),vec3(0.,0.,HATCHZ),s,tr);
    if(tr<tmax){
      float beam=.1/(d*d+.1)*smoothstep(.0,.3,s);
      vec3 hp=ro+rd*tr;
      float col=floor(hp.x*40.+floor(hp.z*40.)*7.);
      float streak=step(.75,hash11(col))*smoothstep(.25,.0,abs(fract(hp.y*1.2+T7TIME*4.2+hash11(col*1.3)*9.)-.5)-.33);
      v+=vec3(.35,.45,.7)*(beam*.035+streak*beam*.25)*(1.+LIGHTN*6.)*OUTPOW;
    }
  }
#endif
  return v*EXPO;
}

// ======================== 主渲染：弹射循环里只步进（车厢 + 鹈鹕各一个步进）；着色在第二个循环里，shadeCar 只内联一次
vec4 renderCar(vec3 ro,vec3 rd,int maxs,int rmaxs,vec2 fc){
  vec3 ro0=ro, rd0=rd;
  vec3 P0=ro, N0=vec3(0.,1.,0.), P1=ro, N1=vec3(0.,1.,0.), RD1=rd;
  float M0=25., M1=-1., T0=1e3, T1=0., W=0.;
  for(int b=ZERO;b<2;b++){
    float ts=shellTrace(ro,rd);
    vec3 shn=SHN; float shm=SHM;
    vec3 n; vec2 h=marchCar(ro,rd,ts,b==0?maxs:rmaxs,n);
    float t=h.y<0.?ts:h.x, m=h.y<0.?shm:h.y;
    if(h.y<0.) n=shn;
#ifdef T7_PEL
    if(PELON>.5){
      vec2 bi=pelBound(ro,rd); float a0=max(bi.x,.002), a1=min(bi.y,t);
      if(a1>a0){ vec3 pn; vec2 hp=marchPel(ro,rd,a0,a1,b==0?PELS:PELS/2,pn); if(hp.y>0.){ t=hp.x; m=hp.y; n=pn; } }
    }
#endif
    vec3 p=ro+rd*t;
    if(b==0){
      P0=p; N0=n; M0=m; T0=t;
      vec2 w=surfPrep(p,N0,rd,m); W=w.x;
#ifdef T7_XNOREFL
      W=0.;
#endif
      if(W<.01) break;
      vec3 jit=(hash33(vec3(fc,fract(T7TIME)*61.))-.5)*w.y*w.y*.6;
      ro=p+N0*.004; rd=normalize(reflect(rd,N0)+jit); RD1=rd;
    } else { P1=p; N1=n; M1=m; T1=t; }
  }
  RT1=T1; RW=M1<0.?0.:W;
  vec3 fogC=vec3(.008,.01,.018)*AMB*EXPO;
  vec3 col=vec3(0);
  for(int b=ZERO;b<2;b++){
    if(b==1&&M1<0.) break;
    bool r=b==1;
    float t=r?T1:T0;
    vec3 c=mix(fogC,shadeCar(r?P1:P0,r?N1:N0,r?RD1:rd0,r?M1:M0,t,float(b)),exp(-t*HAZE));
    col+=r?c*W*exp(-T0*HAZE):c;
  }
  col+=carVolume(ro0,rd0,T0,fc);
  return vec4(col,T0);
}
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
    const k = wk < .1 ? wk * wk * 5 : wk > .88 ? 1 - (1 - wk) * (1 - wk) / .24 : wk - .05;
    const z = lerp(T7.HATCHZ, T7.STAND[2], clamp(k / .95));
    const x = lerp(0, T7.STAND[0], sstep(5.0, 6.3, t));
    const crouch = t < .58 ? 0 : .7 * Math.exp(-(t - .58) * 4.5);
    const walkAmt = sstep(1.05, 1.5, t) * (1 - sstep(5.9, 6.4, t));
    const ph = (z - T7.HATCHZ) / .36 * PI;
    const yaw = T7.STANDYAW * sstep(5.7, 6.7, t);
    const draw = clamp((t - 3.2) / 1.1);
    const coat = t < .6 ? .9 : .18 + .1 * walkAmt * Math.abs(sin(ph)) + .7 * Math.exp(-(t - .58) * 3.5);
    return { pos: [x, y + .014 * Math.abs(sin(ph)) * walkAmt, z], yaw, crouch, walkAmt, ph, draw, coat };
  },
  params(t, s) {
    T7TEX.bind(s);
    const P = this.pel(t);
    const front = t < 6.0 ? P.pos[2] - .7 : lerp(P.pos[2] - .7, 9, sstep(6.0, 6.75, t));     // 黑暗前沿（灯管熄灭到哪里）
    const d = P.draw;
    const pitch = .3 - .25 * sstep(.0, .2, d) * (1 - sstep(.75, 1, d)) + .12 * sstep(6.0, 6.8, t);
    return [P.pos[0], P.pos[1], P.pos[2], P.yaw,
      P.ph, P.walkAmt, P.crouch, P.coat,
      pitch, sin(t * .8) * .05 * (1 - sstep(5.5, 6, t)) + .1 * sstep(6.2, 6.9, t), d, 0,
      front, sstep(1.2, 6.6, t), 0, 0];
  },
  post(t) {
    const P = this.pel(t), c = T7.camS06(t, false);
    const dark = sstep(6.0, 6.8, t);
    return {
      expo: 1, bloom: .85, bloomThr: .9, streak: .2, streakThr: 3, aperture: .006, maxCoc: .012,
      focus: max(1.2, vlen(vsub(c.pos, [P.pos[0], 1.3, P.pos[2]]))),
      grain: .075, vig: .65 + .1 * dark, ca: .45, contrast: 1.12, sat: .95, tint: [.96, 1.02, 1.03], lift: [.004, .007, .014],
      rain: [.0, 0, 0, .5],
    };
  },
  subs: [[.5, 2.3, '我只记得一个数字。'], [2.6, 3.6, '七。']],
  overlay(ctx, t, info) {
    const L = info.letter, W = info.W;
    const a1 = fadeIO(t, 1.0, 6.75, .25) * T7HUD.flick(t - 1.0), a2 = fadeIO(t, 1.6, 6.75, .25) * T7HUD.flick(t - 1.6);
    if (a1 > 0) T7HUD.tag(ctx, 110, L + 96, '第 7 节车厢', 'CAR 07 · GALAXY LINE · LAST TRAIN', a1);
    if (a2 > 0) T7HUD.tag(ctx, 110, L + 166, '目标座位：7-0', 'TARGET SEAT · ROW 0 · AISLE', a2, { size: 24 });
    if (t > 2.0 && t < 6.9) {
      const a = fadeIO(t, 2.0, 6.9, .3) * T7HUD.flick(t - 2.0);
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
      if (p && t < 6.3) { const s = 54 + 6 * sin(t * 6); HUD.bracket(ctx, p[0] - s / 2, p[1] - s / 2, s, s, { color: T7HUD.red, alpha: a * .5, len: 10, width: 1.5 }); HUD.text(ctx, '7-0', p[0] + s / 2 + 8, p[1] - s / 2 + 12, { size: 13, color: T7HUD.red, alpha: a * .6 }); }
    }
  },
  frag: T7GLSL('PEL LEGS ARM CEIL HATCH ADS LED') + `
float tubeLevel(float k,float side){
  float z=TUB0+k*TUBP;
  float h=hash12(vec2(k,side*7.+1.));
  float lv=.8+.3*h;
  lv*=.96+.04*sin(T7TIME*314.+h*6.);
  if(k==4.&&side>0.) lv*=.0;                                  // 一根早就坏了
  if(k==6.&&side<0.){                                         // 坏掉的那根：频闪
    float f=hash11(floor(T7TIME*14.)+3.); lv*=step(.35,f)*(.5+.5*sin(T7TIME*80.))*(.4+.6*f);
  }
  float dz=iP[3].x-z-h*.4;                                    // 黑暗前沿：经过时闪两下后熄灭
  if(dz>0.){ float f=step(.5,hash11(floor(T7TIME*22.)+k*7.+side)); lv*=dz<.6?f*.9:0.; }
  return lv;
}
void mainImage(out vec4 O,vec2 fc){
  t7defaults();
  PELON=1.;
  PELP=iP[0].xyz; PELYAW=iP[0].w;
  WALKPH=iP[1].x; WALKAMT=iP[1].y; PS.crouch=iP[1].z; PS.coat=iP[1].w; PS.flap=WALKPH;
  PS.headPitch=iP[2].x; PS.headYaw=iP[2].y;
  PELROLL=sin(WALKPH)*.03*WALKAMT; PELPITCH=.05*WALKAMT;
  float u=iP[2].z;                                            // 拔枪进度 0..1
  PS.beakOpen=smoothstep(0.,.15,u)*(1.-smoothstep(.45,.62,u))*.6;
  // 左轮：从喉囊滑到喙尖（0–.35），从喙尖跌落（.35–.5）被翼尖接住，然后放低到身侧（.5–1）
  vec3 pouch=headToBody(vec3(0.,-.1,.2)), tip=headToBody(vec3(0.,-.095,.43));
  vec3 bf=normalize(headDir(vec3(0.,-.16,1.)));
  vec3 catchP=vec3(-.07,.98,.36), catchF=normalize(vec3(.05,-.45,1.));
  vec3 rest=vec3(-.2,.6,.17), restF=normalize(vec3(.1,-.6,1.));
  vec3 hang=vec3(-.27,.49,.05);
  vec3 gpos, gf;
  if(u<.35){ float s=smoothstep(0.,.35,u); gpos=mix(pouch,tip,s); gf=bf; }
  else if(u<.5){ float s=(u-.35)/.15; gpos=mix(tip,catchP,s*s); gf=normalize(mix(bf,catchF,s)); }
  else { float s=smoothstep(.5,1.,u); gpos=mix(catchP,rest,s); gf=normalize(mix(catchF,restF,s)); }
  vec3 gu=normalize(cross(cross(gf,vec3(0.,1.,0.)),gf));
  vec3 grip=gpos-gu*.05-gf*.045;
  vec3 hand=u<.5?mix(hang,catchP-gu*.05-gf*.045,smoothstep(.18,.5,u)):grip;
  if(u>.005) t7arm(hand);
  GUNON=step(.005,u); GUNO=gpos; GUNF=gf; GUNU=gu;
  POUCHB=smoothstep(.0,.08,u)*(1.-smoothstep(.22,.34,u)); POUCHP=mix(pouch,tip,smoothstep(0.,.35,u)*.7)+vec3(0.,-.025,0.);
  t7eye();
  CRTON=1.; CRTL=vec3(.55,.6,.68)*(.55+.45*hash11(floor(T7TIME*30.)))*(.5+.6*iP[3].y);
  vec3 ro=iCamPos, rd=engineRay(fc);
  O=renderCar(ro,rd,90,36,fc);
}
`,
});
