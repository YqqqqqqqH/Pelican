/* S02「龙脊」 9 秒 —— 航拍：400m 龙脊母构图 → 顺时针螺旋缓降、逐渐抬头 → 52m 平视第九层
   3.5s 闪电照出九层混凝土骨架与第十层断桥；5.5s 银河线末班车从右侧入画；6.0s/6.8s 右下角打字机字幕。 */
(() => {
  // 闪电：3.50s 1 帧过曝（~1/24s），随后 2 帧冷白余辉，再有一次弱回闪
  const S02_FLASH = t => {
    if (t < 3.44) return 0;
    if (t < 3.47) return .35;                       // 预闪
    if (t < 3.50) return .05;
    if (t < 3.5 + 1 / 24) return 1.6;
    if (t < 3.5 + 3 / 24) return lerp(.9, .35, inv(1, 3, (t - 3.5) * 24));
    if (t < 3.70) return .12;
    if (t < 3.76) return .45;                       // 弱回闪
    return .45 * exp(-(t - 3.76) * 9);
  };
  SHOT({
    id: 'S02', name: '龙脊', dur: 9,
    camera: t => ljCam(t / 9),
    params: t => {
      const head = LJ.S02_TRAIN(t);
      // 主灯扫过镜头，非点光源不触发全宽蓝色光晕。
      const light = t > 7.95 && project(ljCam(t / 9), LJ.polar(head, LJ.TRACK_R, LJ.TRACK_Y + 1.5), 1, 1);
      return [head, S02_FLASH(t), light ? 1 - light[1] : 0, fadeIO(t, 7.95, 8.92, .45)];
    },
    tin: {
      type: 'dissolve', dur: .4,
      drop(prev) {
        if (prev.id !== 'S01') return null;
        const p = prev.params(prev.dur);
        return [p[12], p[13], p[6]];   // S01 的镜头水珠，中心和半径沿用落点
      },
    },
    post: t => {
      const f = S02_FLASH(t), u = t / 9;
      return {
        rain: [lerp(.18, .84, sstep(.15, .9, u)), lerp(0, .08, u), 1.15, lerp(.3, .5, u)],
        lensRain: .09 * sstep(0, .4, t),
        streak: .35 + fadeIO(t, 7.95, 8.92, .45), streakThr: 1.65, streakCol: [.19, .43, 1],
        bloom: .68, bloomThr: 1.1,
        aperture: 0, trail: 0,
        expo: 1. + f * .13, flash: max(0, f - 1) * .16, flashCol: [.85, .9, 1],
        sat: 1.02, contrast: 1.1, tint: [.93, .98, 1.08], lift: [.003, .008, .018], gain: [1.03, 1, .96],
        ca: .1, distort: .06, grain: .04, vig: .53,
      };
    },
    overlay(ctx, t, info) {
      if (t < 6) return;
      const x = info.W - 85, y = info.H - max(info.letter, 0) - 95;
      const a = fadeIO(t, 6.0, 9.3, .25);
      const l1 = '龙脊立交 · 九层互通 · 1996', l2 = '银河线 末班 23:59 · 全程不停站';
      // 列车灯掠过字幕下方，局部压低背景亮度。
      ctx.save();
      ctx.translate(x - 160, y + 10);
      ctx.scale(1, .32);
      const shadow = ctx.createRadialGradient(0, 0, 70, 0, 0, 328);
      shadow.addColorStop(0, 'rgba(2,8,18,.63)');
      shadow.addColorStop(1, 'rgba(2,8,18,0)');
      ctx.fillStyle = shadow;
      ctx.globalAlpha = a;
      ctx.fillRect(-328, -328, 656, 580);
      ctx.restore();
      // 按整行测宽，打字过程中已出现的文字保持静止。
      const typeLine = (str, start, cps, dy, size, spacing, color) => {
        if (t < start) return;
        const font = `500 ${size}px ${FONT_MONO}`;
        ctx.save();
        ctx.font = font;
        ctx.letterSpacing = spacing + 'px';
        const width = ctx.measureText(str).width;
        HUD.text(ctx, HUD.type(str, t - start, cps), x - width, y + dy,
          { font, color, glow: 0, alpha: a });
        ctx.restore();
      };
      typeLine(l1, 6, 24, 0, 28, 2, HUD.white);
      typeLine(l2, 6.8, 26, 40, 22, 1.5, '#ffc175');
      HUD.line(ctx, x - 355 * sstep(6, 6.72, t), y + 13, x, y + 13, { color: '#9fd8ff', alpha: a * .48, width: 1.5, glow: 0 });
    },
    frag: `
void mainImage(out vec4 O,vec2 fc){
  float lb=(iResolution.y-iResolution.x/2.39)*.5-iResolution.y*.03;            // 只渲染 2.39:1 有效区（留畸变余量）
  if(fc.y<lb||fc.y>iResolution.y-lb){ O=vec4(0.,0.,0.,1e3); return; }
  wSetup(iTime,iP[0].y,-1.,.36);
  W_TRAIN=iP[0].x;
  vec3 ro=iCamPos, rd=engineRay(fc), col;
  WHit h=wTrace(ro,rd,2000.,80);
  float depth=h.m<0.?1e3:h.t;
  if(h.m<0.) col=wSky(ro,rd);
  else{
    vec4 fog=wAtmos(ro,rd,h.t);
    col=wAerialShade(ro+rd*h.t,h.n,rd,h.m,W_PIX*h.t)*fog.a+fog.rgb;
  }
  col+=wGlows(ro,rd,depth);
  col=wMist(col,ro,rd,depth);
  float flare=abs(fc.y/iResolution.y-iP[0].z);
  col+=vec3(.06,.24,1.)*iP[0].w*(.14*exp(-flare*440.)+.022*exp(-flare*53.));
  O=vec4(max(col,0.),depth);
}
`
  });
})();
