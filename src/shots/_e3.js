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
    id: '_e3', name: '龙脊', dur: 9,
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
WHit wTrace2(vec3 ro,vec3 rd,float tmax,int steps){ WHit H; H.t=tmax; H.m=-1.; H.n=vec3(0,1,0); if(rd.y<0.){ H.t=-ro.y/rd.y; H.m=30.; } vec2 cb=wCylHit(ro,rd,LJ_RMAX,0.,LJ_PILLAR_H+17.); if(cb.x<cb.y){ float t=cb.x; for(int i=ZERO;i<110;i++){ vec2 h=wMap(ro+rd*t); if(h.x<.01*t){ H.t=t; H.m=h.y; H.n=wNormal(ro+rd*t); break;} t+=h.x; if(t>cb.y) break; } } return H; }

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
      // ============================== 地面：湿沥青街道、人行道、积水、街道车流、路灯、店面溢光
      alb=vec3(.035)*(.7+.6*noise2(p.xz*.45))*(.85+.3*noise2(p.xz*5.)*aaf);
      float puddle=smoothstep(.45,.68,noise2(p.xz*.07)*.6+noise2(p.xz*.55)*.4);
      wet=mix(.6,1.,puddle); rough=mix(.25,.03,puddle);
      vec2 dd=WC_CELL*.5-abs(q);                                           // 到街道中心线距离
      float sd=min(dd.x,dd.y);
      if(r>WC_R0-25.){
        float lm=smoothstep(.08+fp*.4,0.,sd-.06)*step(.5,fract((p.x+p.z)*.15))*aaf;
        alb=mix(alb,vec3(.4,.36,.28),lm*.5);
        float sw=step(sd,WC_ST*.5)*step(WC_ST*.5-2.2,sd);                    // 人行道
        alb=mix(alb,vec3(.06,.058,.055),sw*.6);
        // 路灯（钠灯）光池：沿街两侧每 22m
        float along=dd.y<dd.x?p.x:p.z;
        float lp=abs(fract(along/22.)-.5)*22., ls=abs(sd-4.4);
        lit+=vec3(1.,.5,.17)*(1.8/(1.+(ls*ls+lp*lp)*.08)+.18)*step(sd,8.);
        // 店面霓虹/橱窗在湿地上的溢光
        if(b.ok>.5){
          vec2 qa=abs(p.xz-b.A.xy)-b.A.zw;
          float dB=max(qa.x,qa.y);
          vec3 nc=wNeonCol(b.h.y);
          lit+=(nc*1.+vec3(1.,.55,.25)*.8)*exp(-max(dB,0.)*.5)*(.3+.6*b.h.z)*wPower(r,b.h.x);
        }
        lk=2.; lI=vec4(dd,id);
      }else{
        // 立交空地：桥下广场 + 地面环路 r≈228 + 桥墩阴影
        float fi=(r-LJ_R0)/LJ_DR; float under=step(abs(fi-floor(fi+.5))*LJ_DR,LJ_HW+1.)*step(LJ_R0-LJ_HW,r)*step(r,LJ_R8+15.);
        occ=mix(1.,.3,under);
        float ru=r-228.;
        lit+=vec3(1.,.48,.15)*.55*(.4+.6*noise2(p.xz*.05))*(1.-under*.6);
        lit+=vec3(.5,.7,1.)*.25*exp(-abs(ru)*.3);
        if(r<26.) lit+=vec3(1.,.4,.12)*.5;
        if(abs(ru)<7.){ lk=3.; lI=vec4(ru,0.,0.,0.); }
      }
      lit*=wPower(r,.3);
      if(fp<.3){ vec2 g=vec2(noise2(p.xz*3.1+W_T*6.),noise2(p.xz*3.1-W_T*6.+17.))-.5; rn=vec3(g.x,0.,g.y)*.25*puddle*(1.-fp/.3); }   // 雨点扰动
    }else{
      // ============================== 楼：立面窗光、竖排霓虹、LED 屏、灯带；屋顶设备、积水、航空灯
      bool inB=all(lessThan(abs(p.xz-b.B.xy),b.B.zw+.3))&&p.y<b.hB+.3;
      vec4 bx=inB?b.B:b.A; float H=inB?b.hB:b.hA;
      vec4 bh=inB?fract(b.h*1.618+.31):b.h;
      vec2 q2=p.xz-bx.xy;
      float g1=noise3(p*vec3(.15,.03,.15)), g2=noise3(p*vec3(1.2,.25,1.2));
      float glass=step(.72,bh.z);
      alb=mix(vec3(.075,.07,.07),vec3(.028,.034,.045),glass)*(.5+.7*g1)*(.8+.4*g2*aaf+.2*(1.-aaf));
      rough=mix(.75,.12,glass);
      occ=mix(.5,1.,smoothstep(0.,70.,p.y));
      float pwb=wPower(r,bh.x);
      if(abs(n.y)<.6){
        bool nx=abs(n.x)>.5;
        float sg=nx?sign(n.x):-sign(n.z);
        float fu=(nx?p.z:p.x)*sg;
        float hwid=nx?bx.w:bx.z;
        float fc=(nx?q2.y:q2.x)*sg;                                          // 立面中心为 0
        vec3 win=wWindows(vec2(fu,p.y),bh,fp)*step(7.5,p.y);
        float fid=nx?(n.x>0.?1.:2.):(n.z>0.?3.:4.);
        float fh=hash12(vec2(fid*17.3+bh.x*91.,bh.y*57.+fid));
        // 楼层线 / 竖向肋
        float flr=smoothstep(.8,.95,fract(p.y/3.3))*aaf;
        alb*=1.-.35*flr;
        float fin=step(.6,bh.w)*smoothstep(.85,.95,fract(fu/2.4))*aaf;
        alb*=1.-.4*fin; win*=1.-fin;
        // LED 广告屏（少数立面）
        if(fh>.93&&H>40.){
          vec2 sc=vec2(fc-(fh-.965)*hwid*2.,p.y-H*.62);
          vec2 sz=vec2(min(hwid*.7,12.),min(H*.12,8.));
          if(abs(sc.x)<sz.x&&abs(sc.y)<sz.y){
            vec2 su=sc/sz;
            float pat=sin(su.x*2.5+W_T*.7+fh*30.)*.5+.5;
            vec3 img=mix(wNeonCol(fract(fh*7.)),wNeonCol(fract(fh*13.+.3)),pat)*(.55+.45*noise2(su*vec2(4.,2.)+floor(W_T*2.)));
            img*=.8+.2*sin(su.y*sz.y*6.);
            emi+=img*1.4*pwb; win*=0.; alb=vec3(.01);
          }
        }
        // 霓虹招牌：低处竖排灯箱（朝立交的立面更多）或楼脚横排店招 —— 文字延迟采样
        float facing=dot(n.xz,-normalize(p.xz));
        vec3 nc=wNeonCol(fract(fh*41.));
        float flick=step(.05,hash11(floor(W_T*12.)+fh*91.))*pwb;
        if(p.y>7.5){
          if(fract(fh*3.7)>(facing>.3?.45:.8)){
            float ch=mix(2.4,4.2,fract(fh*11.));
            float sx=(fract(fh*5.3)>.5?1.:-1.)*(hwid-ch*.5-1.);
            vec2 sl=wSignSel(fract(fh*29.));
            float y0=9.+fract(fh*17.)*min(max(H*.4-ch*sl.y-10.,0.),36.);
            vec2 sp=vec2(fc-sx+ch*.5,p.y-y0);
            float vh=ch*sl.y;
            if(sp.x>-.4&&sp.x<ch+.4&&sp.y>-.4&&sp.y<vh+.4){
              float bord=smoothstep(.1+fp,0.,abs(min(min(sp.x+.3,ch+.3-sp.x),min(sp.y+.3,vh+.3-sp.y))));
              emi+=nc*(bord*2.2+.08)*flick;
              alb=vec3(.015); win*=0.;
              tP=vec2(sp.x/ch,sp.y/ch-sl.y); tSL=sl; tV=1.; tE=nc*flick;
            }
          }
        }else{
          float shop=step(.25,fract(fh*7.3));
          tP=vec2(fc+hwid*.6,p.y-4.8)/1.4; tSL=wSignSel(fract(fh*53.)); tE=nc*shop*pwb;
          float shopw=step(.6,p.y)*step(p.y,3.8)*step(.3,fract(fu/5.))*shop;
          emi+=mix(vec3(1.,.62,.3),nc,.3)*shopw*.8*pwb;
        }
        emi+=win*wPower(r,fract(bh.x*7.+floor(p.y/30.)*.13));
        float edge=smoothstep(.9+fp,0.,hwid-abs(fc));                       // 竖向灯带（少数楼）
        emi+=step(.9,bh.y)*edge*wNeonCol(bh.z)*1.4*step(10.,p.y)*pwb;
        lit+=vec3(1.,.5,.2)*.22*exp(-p.y*.08);                              // 街面暖光上照
        if(glass>.5){ wet=.55; rough=.1; }
      }else{
        // 屋顶：混凝土 + 积水 + 设备 + 女儿墙 + 少量停机坪/屋顶霓虹框 + 航空障碍灯
        vec2 e2=bx.zw-abs(q2); float ed=min(e2.x,e2.y);
        alb=vec3(.06,.058,.06)*(.55+.9*noise2(p.xz*.35))*(.8+.4*noise2(p.xz*3.)*aaf);
        alb*=1.+.6*smoothstep(1.+fp,.3,ed);                                 // 女儿墙
        float pud=smoothstep(.58,.74,noise2(p.xz*.22+bh.xy*9.));
        wet=pud*.85; rough=mix(.65,.06,pud);
        vec2 rq=fract(p.xz/4.)-.5; vec2 ri=floor(p.xz/4.);
        float rm=max(abs(rq.x),abs(rq.y));
        float unit=step(.6,hash12(ri+bh.xy*7.))*step(2.5,ed);
        float ub=smoothstep(.42,.3,rm);
        alb=mix(alb,vec3(.12,.12,.125)*(.7+.6*hash12(ri*1.7)),unit*ub*aaf);
        alb*=1.-.6*unit*smoothstep(.3,.45,rm)*step(rm,.5)*aaf;              // 设备阴影
        emi+=vec3(1.,.72,.45)*step(.96,hash12(ri+bh.yz*3.))*ub*(1.-unit)*.8*pwb;
        if(H>70.&&bh.w>.8&&min(bx.z,bx.w)>9.){                              // 停机坪
          float hr=length(q2+(bh.zx-.5)*4.);
          float hp=smoothstep(.25+fp,0.,abs(hr-6.))+smoothstep(.2+fp,0.,max(abs(q2.x)-.25,abs(q2.y)-2.2))*step(hr,6.);
          alb=mix(alb,vec3(.5,.45,.25),hp*.6);
          emi+=vec3(.3,1.,.5)*smoothstep(.3+fp,0.,abs(hr-7.))*step(.5,fract(atan(q2.y,q2.x)*8./TAU))*1.2*pwb;
        }
        if(H>60.){                                                          // 航空障碍灯（四角，闪烁）
          vec2 cq=abs(q2)-bx.zw+1.;
          float cn=exp(-dot(cq,cq)/(2.*(.3+fp*fp)))*.3/(.3+fp*fp);
          emi+=vec3(1.,.04,.02)*cn*30.*step(.45,fract(W_T*.75+bh.x))*pwb;
        }
        if(bh.y>.93) emi+=wNeonCol(fract(bh.z*3.))*smoothstep(.3+fp*.5,0.,abs(ed-1.))*1.5*pwb;   // 少数屋顶霓虹边框
        lit+=vec3(1.,.5,.22)*.05;
      }
    }
  }else{
    // ============================== 银河线列车：米白车身 + 橙色腰带 + 暖色窗带
    vec4 L=wTrainLocal(p); vec3 q=L.xyz; float k=L.w; float hx=LJ_CAR_L*.5;
    float side=1.-step(.7,abs(n.y));
    alb=vec3(.58,.54,.45)*(.75+.35*noise3(p*vec3(.5,2.,.5)));
    alb*=1.-.35*smoothstep(.45,.85,noise3(p*vec3(.3,1.4,.3)+5.));
    rough=.35; wet=.35;
    float stripe=smoothstep(.02,0.,abs(q.y-1.75)-.16)+smoothstep(.02,0.,abs(q.y-3.42)-.05)*.7;
    alb=mix(alb,vec3(.8,.3,.05),stripe*side);
    float win=step(abs(q.y-2.62),.48)*step(abs(q.x),hx-.9)*side;
    float mull=smoothstep(.12,.18,fract(q.x/1.65+.1));
    float door=step(abs(abs(q.x)-4.7),.62);
    float pw=1.-W_EMERG;
    if(win>.5){
      vec3 wl=vec3(1.,.62,.3)*(3.2+.6*sin(q.x*.7+k));
      float flick=step(.04,hash11(floor(W_T*14.)+k*7.));
      emi+=wl*mull*(1.-door*.8)*flick*pw;
      alb=vec3(.02); rough=.05; wet=.6;
      emi+=vec3(1.,.42,.08)*W_EMERG*6.*step(.82,fract(q.x/2.3))*step(abs(q.y-2.85),.16);   // 应急灯：稀疏琥珀点
    }
    alb*=1.-door*.45*step(abs(q.y-2.2),1.25)*side;
    if(n.y>.6){ alb=vec3(.1,.1,.11)*(.8+.3*noise3(p*2.)); rough=.3; wet=.5; }
    if(k<.5&&q.x>hx-1.){
      float ws=step(abs(q.y-2.95),.42)*step(abs(q.z),1.2);              // 车头风挡 + 前灯 + 线路牌
      alb=mix(alb,vec3(.01),ws); rough=mix(rough,.05,ws);
      vec2 hl=vec2(abs(q.z)-.85,q.y-1.5);
      emi+=vec3(1.,.95,.85)*40.*smoothstep(.28,.16,length(hl))*(1.-W_EMERG*.6);
      tP=vec2(q.z+.75,q.y-3.5)/.3; tSL=vec2(T_W_GINGA); tE=vec3(1.,.55,.1)*pw;
    }
    if(k>6.5&&q.x<-hx+1.){
      vec2 tl=vec2(abs(q.z)-.85,q.y-1.5);
      emi+=vec3(1.,.04,.02)*16.*smoothstep(.24,.14,length(tl));
    }
    if(m==42.){ alb=vec3(.08,.08,.085); rough=.35; }
    if(m==43.){
      alb=vec3(.05,.05,.06); rough=.3;
      float led=step(.85,fract(q.x*3.))*step(abs(q.y-4.6),.05);
      emi+=vec3(1.,.05,.03)*led*8.*(.5+.5*step(.5,fract(W_T*2.+q.x)));
    }
    lit+=vec3(1.,.55,.25)*.2+vec3(1.,.46,.13)*.5*sat(n.y);                 // 车窗溢光 + 钠灯从上方照车顶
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
  WHit h=wTrace2(ro,rd,2600.,110); depth=h.m<0.?1e3:h.t;
  if(h.m<0.) col=wEnv(ro,rd); else { vec3 p=ro+rd*h.t; WSurf S=wShadeT(p,h.n,rd,h.m,W_PIX*h.t); vec4 at=wAtmos(ro,rd,h.t); col=S.col*at.a+at.rgb; }
  ro=ro0; rd=rd0;
  
  O=vec4(max(col,0.),depth);
}
`
  });
})();
