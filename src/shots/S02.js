/* S02「龙脊」 9 秒 —— 航拍：400m 正俯视龙脊母构图 → 顺时针螺旋缓降、逐渐抬头 → 约 45m 平视第九层
   3.5s 闪电照出九层混凝土骨架与第十层断桥；5.5s 银河线末班车从右侧入画；6.0s/6.8s 右下角打字机字幕。 */
(() => {
  // 闪电：3.50s 1 帧过曝（~1/24s），随后 2 帧冷白余辉，再有一次弱回闪
  const S02_FLASH = t => {
    if (t < 3.44) return 0;
    if (t < 3.47) return .35;                       // 预闪
    if (t < 3.50) return .05;
    if (t < 3.545) return 1.6;                      // 过曝帧
    if (t < 3.63) return lerp(.9, .35, inv(3.545, 3.63, t));   // 冷白余辉
    if (t < 3.70) return .12;
    if (t < 3.76) return .45;                       // 弱回闪
    return .45 * exp(-(t - 3.76) * 9);
  };
  SHOT({
    id: 'S02', name: '龙脊', dur: 9,
    camera: t => ljCam(t / 9),
    params: t => [LJ.S02_TRAIN(t), S02_FLASH(t), 0, 0],
    tin: { type: 'dissolve', dur: .4 },
    post: t => {
      const f = S02_FLASH(t), u = t / 9;
      return {
        rain: [lerp(.15, .6, sstep(.15, .9, u)), lerp(0, .08, u), 1.15, lerp(.3, .5, u)],
        lensRain: lerp(.9, .12, sstep(0, .5, t)),           // S01 那颗水珠在镜头上滑落（雨滴擦除）
        streak: .55, streakThr: 1.4, streakCol: [.3, .5, 1],
        bloom: .85, bloomThr: .95,
        aperture: 0, trail: .25,
        expo: 1.05 + f * .2, flash: max(0, f - 1) * .3, flashCol: [.85, .9, 1],
        sat: 1.02, contrast: 1.1, tint: [.93, .98, 1.08], lift: [.003, .008, .018], gain: [1.03, 1, .96],
        ca: .4, distort: .06, grain: .06, vig: .6,
      };
    },
    overlay(ctx, t, info) {
      if (t < 5.9) return;
      const x = info.W - 90, y = info.H - max(info.letter, 0) - 92;
      const a = fadeIO(t, 6.0, 9.3, .25);
      const l1 = '龙脊立交 · 九层互通 · 1996', l2 = '银河线 末班 23:59 · 全程不停站';
      HUD.text(ctx, HUD.type(l1, t - 6.0, 22), x, y, { size: 26, color: HUD.white, align: 'right', glow: 10, glowColor: '#9fd8ff', alpha: a * .92, spacing: 2 });
      if (t > 6.8) HUD.text(ctx, HUD.type(l2, t - 6.8, 26), x, y + 34, { size: 18, color: HUD.amber, align: 'right', glow: 8, alpha: a * .85, spacing: 1.5 });
      if (t > 6.0 && t < 8.9) {   // 细线装饰
        const w = min(1, (t - 6.0) * 2) * 360;
        HUD.line(ctx, x - w, y + 12, x, y + 12, { color: '#9fd8ff', alpha: a * .5, width: 1 });
      }
    },
    frag: `
void mainImage(out vec4 O,vec2 fc){
  float lb=(iResolution.y-iResolution.x/2.39)*.5-iResolution.y*.03;            // 只渲染 2.39:1 有效区（留畸变余量）
  if(fc.y<lb||fc.y>iResolution.y-lb){ O=vec4(0.,0.,0.,1e3); return; }
  wSetup(iTime,iP[0].y,-1.,1.);
  W_TRAIN=iP[0].x;
  vec3 ro0=iCamPos, rd0=engineRay(fc);
  vec3 ro=ro0, rd=rd0, col=vec3(0), thr=vec3(1);
  float depth=1e3;
  for(int b=ZERO;b<2;b++){
    WHit h=wTrace(ro,rd,b==0?2600.:600.,b==0?110:36);
    if(b==0) depth=h.m<0.?1e3:h.t;
    if(h.m<0.){ col+=thr*wEnv(ro,rd); break; }
    vec3 p=ro+rd*h.t;
    WSurf S=wShade(p,h.n,rd,h.m,W_PIX*(h.t+(b==0?0.:depth)));
    vec4 at=wAtmos(ro,rd,h.t);
    col+=thr*(S.col*at.a+at.rgb);
    if(S.refl<.04) break;
    thr*=S.refl*at.a;
    ro=p+h.n*.08; rd=reflect(rd,S.rn);
  }
  ro=ro0; rd=rd0;
  col+=wGlows(ro,rd,depth);
  col=wMist(col,ro,rd,depth);
  col+=wRain(ro,rd,depth)*vec3(.2,.25,.33)*(1.+W_FLASH*4.);
  O=vec4(max(col,0.),depth);
}
`
  });
})();
