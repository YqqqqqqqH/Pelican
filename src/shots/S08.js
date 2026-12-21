/* =====================================================================
   S08「第一段记忆」 6s —— 镜头已进入 CRT：4:3 磷光绿屏 + VHS 档案录像
   画面内容（字、命令行、扁平鹈鹕）用 Canvas 2D 画在一张 960×720 的“显像管光栅”上，作为纹理交给着色器，
   着色器负责：显像管曲面/桶形畸变、磷光绿、会聚误差（青/品红溢色）、VHS 行抖动、跟踪噪声横条、磁鼓切换噪声、雪花，
   全部输出 HDR → 引擎后期的泛光/颗粒/色差照常作用，文字和线条会真正“发光”。
   扁平鹈鹕的图元与笔画顺序来自 S01.js 顶部的 FLATPEL（与 S12 窗灯拼画同一组数据）。
   ===================================================================== */
const S08 = (() => {
  const W = 960, H = 720, K = 1.5, LW = 640, LH = 480;            // 光栅 960×720（绘制坐标仍按 640×480 设计，整体放大 K 倍）
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  let tex = null;
  const PROMPT = '> Generate an SVG of a pelican riding a bicycle';
  const REWARD = '酬金发放：你的第一段记忆';
  const T_DRAW0 = 3.0, T_DRAW1 = 4.3, T_TURN0 = 5.0, T_TURN1 = 5.6;
  const PX = 320, PY = 374, PS = .56;                  // 扁平鹈鹕在光栅上的位置/缩放
  // 转身：scaleX 1 → 0（竖直细线，停两帧）→ 1
  const turnSX = t => { const u = inv(T_TURN0, T_TURN1, t); return u < .42 ? 1 - easeIn(u / .42) : u < .58 ? 0 : easeOut((u - .58) / .42); };
  // 僵硬的逐帧蹬车：6 帧/秒，每帧曲柄转 1/8 圈
  const crankAt = t => -floor(max(t - T_DRAW1, 0) * 6) * TAU / 8 - .6;
  function osd(t) {
    c.save(); c.font = `600 22px ${FONT_SANS}`; c.fillStyle = '#d5d5d5';
    c.fillText('档案 · 2025 · 第 0 号提示词', 38, 49);
    c.textAlign = 'right'; c.font = `600 21px ${FONT_MONO}`;
    c.fillText('REC ▶ 00:00:07', LW - 34, LH - 35);
    if (floor(t * 2) % 2 === 0) { c.beginPath(); c.arc(LW - 228, LH - 43, 6, 0, TAU); c.fill(); }
    c.restore();
  }
  function pelican(t, T, crank, alpha, ghost) {
    const sx = turnSX(t);
    c.save(); c.globalAlpha = alpha; c.translate(PX, PY); c.scale(PS * sx, PS);
    const o = { ink: ghost ? '#777' : '#fff', fill: 'rgba(255,255,255,.16)', fillA: !ghost && T >= 1 };
    if (sx >= .05) flatPelDraw(c, T, crank, crank * 2.6, o);
    c.restore();
    if (!ghost && sx < .05) {                          // 侧面对着镜头的一瞬：没有厚度，只剩一条竖线
      c.save(); c.globalAlpha = alpha; c.strokeStyle = '#fff'; c.lineWidth = 3.0; c.beginPath(); c.moveTo(PX, PY - 282 * PS); c.lineTo(PX, PY + 68 * PS); c.stroke(); c.restore();
    }
    return o.head;
  }
  function draw(t) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.setTransform(K, 0, 0, K, 0, 0);
    c.textBaseline = 'alphabetic';
    if (t < 1.0) {                                     // 0–1s：酬金发放
      c.font = `600 38px ${FONT_SANS}`; c.fillStyle = '#fff'; c.textAlign = 'left';
      const s = HUD.type(REWARD, t - .095, 18), w = c.measureText(REWARD).width, x = (LW - w) / 2;
      c.fillText(s, x, 256);
      if (floor(t * 4) % 2 === 0 || s.length < REWARD.length) c.fillRect(x + c.measureText(s).width + 5, 226, 18, 34);
      c.globalAlpha = .5; c.font = `18px ${FONT_MONO}`; c.fillText('SICHEN // CONTRACT #4471 // PAYMENT', x, 196); c.globalAlpha = 1;
    } else {                                           // 1s 起：VHS 档案录像——老式命令行
      c.font = `19px ${FONT_MONO}`; c.fillStyle = '#fff'; c.textAlign = 'left';
      c.globalAlpha = .5;
      c.fillText('ARCHIVE://2025/PROMPT_0000.LOG', 40, 88);
      c.fillText('MODEL REV 0.1   SESSION 0   READY', 40, 112);
      c.globalAlpha = 1;
      c.font = `600 28px ${FONT_MONO}`;
      // 47 个字符，键盘声从 1s 开始，每秒 23 键，3s 恰好打完。
      const s = HUD.type(PROMPT, t - 1 + 1 / 23, 23), CUT = PROMPT.indexOf(' riding'), y1 = 154, y2 = 188;
      const s1 = s.slice(0, CUT), s2 = s.length > CUT ? '  ' + s.slice(CUT).trimStart() : '';
      c.fillText(s1, 40, y1); if (s2) c.fillText(s2, 40, y2);
      const ly = s2 ? y2 : y1, cx = 40 + c.measureText(s2 || s1).width + 3, typing = s.length < PROMPT.length;
      if ((typing || floor(t * 3.2) % 2 === 0) && t < T_DRAW0 + .2) c.fillRect(cx, ly - 22, 14, 26);
      if (t > T_DRAW0) {
        c.globalAlpha = .44; c.font = `15px ${FONT_MONO}`;
        c.fillText(HUD.type('<svg viewBox="-200 -280 420 360">', t - T_DRAW0, 72), 40, 211);
        c.globalAlpha = 1;
        const T = clamp((t - T_DRAW0) / (T_DRAW1 - T_DRAW0)), cr = crankAt(t);
        if (t > T_DRAW1) { pelican(t, 1, crankAt(t - 1 / 6), .15, true); }      // 磷光拖影：上一帧的残像
        const head = pelican(t, T, cr, 1, false);
        if (head && T < 1) {                            // 绘图仪笔尖
          c.save(); c.fillStyle = '#fff'; c.shadowColor = '#fff'; c.shadowBlur = 12;
          c.beginPath(); c.arc(PX + head[0] * PS, PY + head[1] * PS, 4.5, 0, TAU); c.fill(); c.restore();
        }
        // 地面线：逐帧向后跳动的虚线
        c.save(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.globalAlpha = .55 * sstep(T_DRAW1 - .3, T_DRAW1, t);
        c.setLineDash([14, 10]); c.lineDashOffset = floor(max(t - T_DRAW1, 0) * 6) * 9;
        c.beginPath(); c.moveTo(PX - 200, PY + 46); c.lineTo(PX + 200, PY + 46); c.stroke(); c.restore();
      }
    }
    osd(t);
  }
  function bind(t, s) {
    draw(t);
    gl.activeTexture(gl.TEXTURE3);
    if (!tex) {
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (s && s.P && s.P.prog) { gl.useProgram(s.P.prog); const l = gl.getUniformLocation(s.P.prog, 'uD08'); if (l) gl.uniform1i(l, 3); }
    gl.activeTexture(gl.TEXTURE0);
  }
  return { bind, turnSX };
})();

SHOT({
  id: 'S08', name: '第一段记忆', dur: 6,
  tin: { type: 'glitch', dur: .35 },
  // 自定义纹理：引擎在 params() 之后立即绘制本镜头，这里把光栅画布上传到纹理单元 3（uD08）
  params: (t, s) => { S08.bind(t, s); return [t, S08.turnSX(t)]; },
  post: t => ({
    bloom: .46, bloomThr: .75, streak: .075, streakThr: 2.2, streakCol: [.4, 1, .55],
    grain: .046, ca: .18, distort: 0, vig: .48, scan: .08, weave: 0, contrast: 1.05, sat: 1.0,
    tint: [.96, 1.03, .97], lift: [.0, .006, .002], letter: 1,
  }),
  overlay(ctx, t, info) {
    // 2.39:1 黑边之内再加左右黑边 → 4:3
    const hA = min(info.H, info.W / 2.39), wA = hA * 4 / 3, x0 = (info.W - wA) / 2;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, x0, info.H); ctx.fillRect(info.W - x0, 0, x0 + 2, info.H);
    // 独白：放在 4:3 画框下方的黑边里
    const lines = [[3.5, 4.8, '原来我的第一段记忆，'], [4.8, 6.05, '只是一句话。']];
    for (const [a, b, s] of lines) {
      const al = fadeIO(t, a, b, .22); if (al <= 0) continue;
      const y = info.H - max(info.letter, 0) * .5 + 13;
      HUD.text(ctx, s, info.W / 2, y, { size: 36, color: '#f1ede4', glow: 8, glowColor: 'rgba(0,0,0,.9)', align: 'center', alpha: al, family: FONT_SANS, weight: 500, spacing: 3 });
    }
  },
  frag: `
// ===================================================== S08 第一段记忆：显像管里的 VHS 档案
uniform sampler2D uD08;          // 光栅画布（S08.bind 每帧上传）
float rasterL(vec2 uv){ return dot(texture(uD08,uv).rgb,vec3(.3,.59,.11)); }
// 圆角矩形（显像管屏面）
float sdRR(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void mainImage(out vec4 O,vec2 fc){
  vec2 R=iResolution.xy;
  float hA=min(R.y,R.x/2.39), wA=hA*4./3.;
  vec2 uv0=(fc-(.5*R-vec2(wA,hA)*.5))/vec2(wA,hA);
  float t=iTime;
  float pxA=1./hA;                                     // 一个屏幕像素（以画框高为 1）
  // 显像管：屏面是略鼓的圆角矩形，四周是暗色玻璃边框（会反射一点磷光）
  vec2 cc=uv0-.5; vec2 cq=cc*vec2(4./3.,1.);
  float dTube=sdRR(cq,vec2(.645,.47),.075);
  vec2 uv=.5+cc*(1.+dot(cq,cq)*.16)*.965;               // 桶形畸变（内容）
  float tube=smoothstep(pxA*1.5,-pxA*1.5,dTube);
  float vhs=smoothstep(.95,1.05,t);                   // 1s 起是录像带
  float ln=floor(uv.y*240.);
  // VHS 行抖动 + 磁鼓切换噪声（画面最底部几行横向错位）
  float jit=(noise2(vec2(ln*.31,t*37.))-.5)*.0015*(.35+.65*vhs);
  float head=smoothstep(.04,.0,uv.y)*vhs; jit+=head*(noise2(vec2(ln,t*60.))-.3)*.06;
  // 跟踪噪声横条：每 1.2s 从下往上滚过一次
  float by=fract(t/1.2)*1.3-.15, bd=uv.y-by;
  float band=exp(-bd*bd*1640.)*(.48+.52*vhs);
  // 边缘侧转时减少横向撕裂，保持一条连续的竖线。
  jit+=band*(noise2(vec2(ln*1.7,t*80.))-.5)*mix(.003,.021,smoothstep(.0,.24,iP[0].y));
  // 1.0s 换带：一瞬间的垂直滚动与雪花
  float cut=(t-1.)*36.; float sw=exp(-cut*cut);
  uv.y=fract(uv.y+sw*.09);
  vec2 su=uv+vec2(jit,0.);
  // 亮度带宽低：横向轻微模糊；会聚误差：红/蓝通道错开 → 青/品红溢色
  vec2 px=vec2(1./960.,0.);
  float L=rasterL(su)*.7+(rasterL(su-px)+rasterL(su+px))*.15;
  float Lr=rasterL(su+vec2(.0022,.0004)), Lb=rasterL(su-vec2(.0018,-.0003));
  // 磷光：亮处偏白绿（饱和），暗处是纯绿；扫描线（240 行）在亮处变宽 → 亮字更“胖”
  float sl=fract(uv.y*240.);
  float beam=mix(.45,1.,smoothstep(.0,.35,L))*(.55+.45*sin(sl*PI));
  vec3 phos=mix(vec3(.055,1.,.24),vec3(.23,1.,.43),smoothstep(.6,1.,L));
  vec3 col=phos*L*1.72*beam;
  col+=vec3(1.,.12,.7)*max(Lr-L,0.)*.55+vec3(.1,.8,1.)*max(Lb-L,0.)*.63;
  // 荫罩（很细的竖向三色条）
  float mk=fract(fc.x/3.);
  col*=.86+.14*vec3(step(mk,.34),1.,step(.66,mk));
  // 磷光底色、雪花、掉磁
  float sn=hash12(fc*.73+fract(t*7.13)*517.);
  col+=vec3(.06,.2,.1)*(.025+.03*sn*(.4+.6*vhs))*(.55+.45*sin(sl*PI));
  float drop=step(.9987,hash12(vec2(ln+.37,floor(t*24.)+.17)))*vhs; col+=vec3(.7,1.,.8)*drop*smoothstep(.0,.3,fract(uv.x*3.+hash11(ln)))*.084;
  col+=vec3(.5,.9,.6)*band*(.015+.12*step(.8,hash12(vec2(floor(uv.x*90.),ln+floor(t*30.)))));
  col+=vec3(.6,1.,.7)*sw*sn*.36;
  // 显像管：中心更亮、边角暗、50Hz 轻微闪烁
  col*=(.7+.3*smoothstep(.8,.15,length(cq)))*(.975+.025*sin(t*TAU*50.))*(1.-band*.2);
  // 玻璃：屏面上一块柔和的窗户反光 + 边缘的内反射
  vec3 glass=vec3(.008,.016,.012)*smoothstep(.5,.0,length(cq-vec2(-.3,.25)))+vec3(.01,.03,.02)*smoothstep(-.03,0.,dTube);
  float rim=exp(-640.*abs(dTube+.011));
  glass+=vec3(.041,.088,.062)*rim*sat(.47-cq.x+.75*cq.y);
  glass+=vec3(.009,.018,.012)*smoothstep(.29,.03,abs(cq.y-.2+cq.x*.4))*smoothstep(.05,-.64,cq.x);
  col=(col+glass)*tube;
  // 屏外：暗色塑料边框，被屏幕磷光照亮一圈
  float bez=smoothstep(0.,.05,dTube);
  col+=vec3(.012,.03,.018)*exp(-max(dTube,0.)*40.)*(1.-tube)*(1.-bez*.5);
  O=vec4(col,1e3);
}
`
});
