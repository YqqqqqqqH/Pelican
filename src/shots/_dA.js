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
    id: '_dA', name: '龙脊', dur: 9,
    camera: t => ljCam(t / 9),
    params: t => [LJ.S02_TRAIN(t), S02_FLASH(t), 0, 0],
    tin: { type: 'dissolve', dur: .4 },
    post: t => {
      const f = S02_FLASH(t), u = t / 9;
      return {
        rain: [lerp(.55, 1.0, u), lerp(0, .08, u), 1.15, lerp(.35, .7, u)],
        lensRain: lerp(.9, .12, sstep(0, .5, t)),           // S01 那颗水珠在镜头上滑落（雨滴擦除）
        streak: .55, streakThr: 1.4, streakCol: [.3, .5, 1],
        bloom: .85, bloomThr: .95,
        aperture: 0, trail: .25,
        expo: 1.05 + f * .35, flash: max(0, f - 1) * .9, flashCol: [.85, .9, 1],
        sat: 1.04, contrast: 1.08, tint: [.98, .99, 1.04], lift: [.004, .007, .014], gain: [1.02, 1, .98],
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
float nz2(vec2 p){return fract(p.x*.13+p.y*.71);} float nz3(vec3 p){return fract(p.x*.13+p.y*.71+p.z*.37);}
WSurf wShadeT(vec3 p,vec3 n,vec3 rd,float m,float fp){
  WSurf S; S.col=vec3(0); S.refl=0.; S.rn=n;
  vec3 alb=vec3(.2), emi=vec3(0), lit=vec3(0);
  float rough=.8, wet=0., occ=1.;
  float r=length(p.xz);
  float aaf=1.-smoothstep(.2,1.2,fp);                     // 细节淡出（远处）
  // 延迟调用登记
  vec2 tP=vec2(-9.), tSL=vec2(0.); float tV=0.; vec3 tE=vec3(0); vec4 tA=vec4(0.);   // 文字：位置/短语/竖排/自发光色/改反照率(rgb,权重)
  float lk=-1.; vec4 lI=vec4(0.); float lGain=1.;                                       // 车道：类型(0环 1匝道 2街道 3地面环路)、信息
  vec3 rn=vec3(0.);                                                                     // 法线扰动
  if(m<29.5){
    // ============================== 立交（混凝土 / 沥青）
    float gn=noise3(p*vec3(.3,.8,.3)), gs=noise3(p*vec3(2.2,.3,2.2));
    alb=vec3(.21,.2,.19)*(.5+.65*gn)*(.85+.3*gs*aaf+.15*(1.-aaf));
    alb*=1.-.45*smoothstep(.45,.85,noise3(p*vec3(.7,.05,.7)))*step(abs(n.y),.6);   // 雨水流痕
    occ=mix(.45,1.,smoothstep(0.,40.,p.y));
    if(m==23.){
      // ---- 巨柱：深色石材 + 龙鳞肋 + 琥珀灯带 + 「龍脊」竖排霓虹 + 顶部 9 叶徽标与航空红灯
      float an=atan(p.z,p.x+1e-6);
      alb=vec3(.09,.09,.095)*(.7+.5*gn);
      rough=.35;
      float sc=abs(sin(an*12.));
      float band=smoothstep(.43,.5,abs(fract(p.y*.125)-.5))*step(p.y,LJ_PILLAR_H-21.);
      emi+=vec3(1.,.45,.13)*band*1.4*(.6+.4*sc);
      float sect=floor(an/(PI*.5)+.5); float lan=an-sect*PI*.5;
      tP=vec2(lan*LJ_PILLAR_R/7.+.5,(p.y-72.)/7.); tSL=vec2(T_W_LONGJI); tV=1.;
      tE=vec3(1.,.08,.3)*(.85+.15*step(.08,hash11(floor(W_T*9.)+sect)));
      if(p.y>LJ_PILLAR_H-.5&&n.y>.5){                                    // 顶面：司辰 9 叶徽标（红色 LED）
        vec2 uv=p.xz/14.;
        float rr=length(uv), th=atan(uv.y,uv.x)-W_T*.05;
        float bl=step(.5,fract(th*9./TAU+rr*1.2))*step(.35,rr)*step(rr,.92);
        float rim=smoothstep(.04,0.,abs(rr-1.));
        emi+=vec3(1.,.07,.04)*(bl*.9+rim*3.)*(.75+.25*sin(W_T*2.));
      }
      float ring=step(LJ_PILLAR_H-1.4,p.y)*step(.9,fract(an*16./TAU));
      emi+=vec3(1.,.04,.02)*ring*16.*(.35+.65*step(.5,fract(W_T*.7)));
      emi*=wPower(r,.02); tE*=wPower(r,.02);
    }else if(m==25.){ alb=vec3(.14,.07,.04); rough=.45; }
    else if(m==26.){
      // ---- 锈铁牌：第十层 · 1997年停建（两行字）
      alb=mix(vec3(.22,.1,.045),vec3(.38,.19,.07),noise3(p*9.)); rough=.75;
      float a=ljAz(p); float da=mod(a-LJ_B10_A0+PI,TAU)-PI; float al=(da-LJ_B10_SPAN)*r+.1*LJ_B10_SPAN*r;
      vec2 sp=vec2(al+.6,p.y-ljB10C(.9).y-.62);
      bool row2=sp.y<-.05;
      tP=row2?sp/.15+vec2(-.3,1.4):sp/.26+vec2(0.,-.15); tSL=row2?vec2(T_W_B10B):vec2(T_W_B10);
      tA=vec4(vec3(.8,.76,.64)*.6,.6+.4*noise3(p*30.));
    }else{
      vec4 inf=ljInfo(p);
      bool b10=inf.w>1.5, ramp=inf.w>.5&&!b10;
      float hw=ramp?LJ_RAMP_HW:(b10?5.:(inf.x>7.5?10.5:LJ_HW));
      float uc=(!ramp&&!b10&&inf.x>7.5)?4.:0.;
      float s=inf.y, u=inf.z;
      float deckY=ramp?ljRampH(r):(b10?p.y:ljRingH(inf.x));
      vec2 ln=wLampNear(s,hw,ramp?16.:0.);
      vec3 lc=ramp?vec3(.6,.8,1.)*.75:vec3(1.,.46,.13);
      float lpw=b10?0.:wPower(r,fract(s*.011+inf.x*.3));
      if(n.y>.8&&abs(u-uc)<hw-.42&&p.y>deckY-.3){
        // ---- 湿沥青桥面：车道线、轮迹、伸缩缝、补丁、积水、钠灯光池、车灯
        float asph=.05*(.6+.7*noise2(p.xz*.7))*(.8+.4*noise2(p.xz*6.)*aaf);
        alb=vec3(asph,asph*.97,asph*.95);
        float aal=.08+fp*.5;
        bool bed=!ramp&&!b10&&inf.x>7.5&&u>2.3;
        float ruts=exp(-pow(abs(abs(u)-3.15)-2.4,2.)*3.)+exp(-pow(abs(abs(u)-3.15)-.8,2.)*3.);
        if(bed){
          // 第 9 层银河线道床：碎石 + 枕木 + 钢轨
          alb=vec3(.07,.064,.058)*(.6+.8*noise2(p.xz*4.));
          float sl=smoothstep(.5,.56,fract(s/.65))*smoothstep(1.,.94,fract(s/.65))*aaf;
          alb=mix(alb,vec3(.045,.037,.03),sl*step(abs(u-10.5),1.4));
          float rail=smoothstep(.06+fp*.4,0.,abs(abs(u-10.5)-.75)-.04);
          alb=mix(alb,vec3(.45),rail); rough=mix(.7,.12,rail); wet=.35+.5*rail;
        }else{
          float lane=0.;
          if(!b10){
            float dash=smoothstep(.42,.48,fract(s/7.))*smoothstep(.98,.92,fract(s/7.));
            float uu=inf.x>7.5&&!ramp?u+2.:u;
            lane=max(smoothstep(aal,0.,abs(abs(uu)-3.15)-.06)*dash,smoothstep(aal,0.,abs(uu)-.07)*(ramp?dash:1.));
            lane*=1.-smoothstep(.3,2.,fp)*.7;
          }
          alb=mix(alb,vec3(.5,.48,.42)*(.7+.3*noise2(p.xz*9.)),lane*.7*(1.-W_STYLE));
          if(b10){ alb*=.75+.55*noise2(p.xz*1.3); alb=mix(alb,vec3(.05,.065,.035),smoothstep(.55,.8,noise2(p.xz*.9))*.7); }   // 断桥：苔藓、裂缝
          float joint=smoothstep(.25+fp,0.,abs(fract(s/30.)-.5)*30.-.08);
          alb=mix(alb,vec3(.012),joint*.8);
          float patch_=step(.7,hash12(floor(vec2(s/6.,u/3.)+inf.x*13.)))*.3;
          alb*=1.+patch_*(noise2(p.xz*2.)-.3);
          float puddle=smoothstep(.5,.72,noise2(p.xz*.09+inf.x*3.)*.65+noise2(p.xz*.6)*.35);
          wet=mix(.5,1.,max(puddle,ruts*.45));
          rough=mix(.32,.03,max(puddle,ruts*.5));
        }
        // 钠灯（环，琥珀）/ 水银灯（匝道，冷白）光池
        float du=ramp?u:u-uc-ln.y;
        float d2=ln.x*ln.x+du*du*1.3;
        lit+=lc*(2.4/(1.+d2/14.)+.22/(1.+d2/220.))*lpw;
        if(!b10){ lk=ramp?1.:0.; lI=inf; }
        // 列车车窗在第 9 层上的暖色光带 + 车头灯照亮前方道床
        if(!ramp&&!b10&&inf.x>7.5){
          vec4 TL=wTrainLocal(p);
          float ax=(mod(W_TRAIN-ljAz(p)+PI,TAU)-PI)*LJ_TRACK_R;
          float inT=step(-1.,ax)*step(ax,8.*LJ_CAR_P);
          lit+=vec3(1.,.58,.25)*inT*2.4/(1.+TL.z*TL.z*.3)*(1.-W_EMERG);
          float ahead=-ax;
          lit+=vec3(1.,.93,.82)*step(0.,ahead)*exp(-ahead*.03)*exp(-TL.z*TL.z*.2)*5.*(1.-W_EMERG*.7);
        }
      }else{
        // ---- 护栏、侧面、梁底
        alb*=mix(.85,1.3,step(.8,n.y));
        float under=step(n.y,-.5);
        lit+=lc*(1.1/(1.+ln.x*ln.x/30.))*sat(n.y*.6+.5)*step(deckY-.3,p.y)*lpw;
        lit+=vec3(.2,.1,.05)*(.4+under)*exp(-p.y*.025);                  // 桥下街灯上照
      }
    }
  }else if(m<35.5){
    vec2 id=floor((p.xz-n.xz*.2)/WC_CELL);
    vec2 c=(id+.5)*WC_CELL;
    WB b=wcBld(id);
    vec2 q=p.xz-c;
    if(m==30.){
}else{
}
  }else{
}
  // ---- 延迟：文字（一个调用点）
  if(tSL.y>0.){
    vec2 g=wGlyphAt(tP,tSL,tV);
    emi+=tE*(g.x*6.+g.y*1.3);
    alb=mix(alb,tA.rgb,g.x*tA.w);
  }
  // ---- 延迟：车道车灯（一个 wLane 调用点）。0 环桥面 4 道 / 1 匝道 2 道 / 2 街道 2 道 / 3 地面环路 2 道
  if(lk>=0.){
    vec3 Wc=vec3(1.,.86,.68)*6., Rd=vec3(1.,.05,.02)*5.;
    vec3 tr=vec3(0), spl=vec3(0);
    for(int l=ZERO;l<4;l++){
      float fl=float(l);
      if(lk>.5&&l>1) break;
      float s_,du,C,dir,spd,seed;
      if(lk<.5){                                                           // 环
        float i=lI.x, R=ljRingR(i);
        float lu=(fl<1.5?-1.:1.)*(fl==0.||fl==3.?4.7:1.6); if(i>7.5) lu=lu*.55-2.;
        dir=fl<1.5?-1.:1.; seed=i*4.+fl; spd=14.+8.*wHash(seed,77.); C=TAU*(R+lu); s_=lI.y/R*(R+lu); du=lI.z-lu;
      }else if(lk<1.5){                                                    // 匝道
        float lu=fl<.5?-2.1:2.1; dir=fl<.5?-1.:1.;
        seed=100.+lI.x*2.+fl; spd=12.+6.*wHash(seed,77.); C=0.; s_=lI.y; du=lI.z-lu;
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
      vec2 b2=wLane(s_,du,C,dir,spd,seed,fp); vec3 lc=dir<0.?Wc:Rd; tr+=b2.x*lc; spl+=b2.y*lc;
    }
    float pw=lk<1.5?wPower(r,fract(lI.x*.37+.11+lk*.5)):wPower(r,.6);
    if(lk>.5&&lk<1.5){ float L=(LJ_R8-LJ_R0)*1.2; pw*=smoothstep(4.,12.,lI.y)*smoothstep(L+8.,L-8.,lI.y); }
    emi+=tr*pw; lit+=spl*pw*(lk<1.5?.2:.3);
  }
  // ---- 光照合成
  vec3 amb=wAmbient(p,n,occ);
  vec3 eye=wEyeLight(p,n);
  vec3 col=alb*(amb+lit+eye)+emi;
  float fr=fresnel(n,rd,.04);
  col+=fr*(1.-rough)*.35*(wSkyGrad(reflect(rd,n))+eye*.012);
  S.rn=normalize(n+rn);
  S.refl=wet*fresnel(S.rn,rd,.03)*(1.-rough*.6);
  S.col=col;
  if(W_STYLE>.5){                                     // 芯片换皮（S10）：同一几何，金属材质（镜头可再覆盖）
    float cu=step(m,29.5);
    vec3 ma=mix(vec3(.55,.56,.6),vec3(.95,.55,.3),cu);
    S.col=ma*(amb*.5+vec3(.15,.18,.25)*sat(n.y))+emi*vec3(.4,1.,1.)+fr*vec3(.6,.7,.9);
    S.refl=.35*cu; S.rn=n;
  }
  return S;
}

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
    WSurf S=wShadeT(p,h.n,rd,h.m,W_PIX*(h.t+(b==0?0.:depth)));
    vec4 at=wAtmos(ro,rd,h.t);
    col+=thr*(S.col*at.a+at.rgb);
    if(S.refl<.04) break;
    thr*=S.refl*at.a;
    ro=p+h.n*.08; rd=reflect(rd,S.rn);
  }
  ro=ro0; rd=rd0;
  
  O=vec4(max(col,0.),depth);
}
`
  });
})();
