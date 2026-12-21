/* 第八只。相机锁在 S06 后拉的终点，7-0 双人座已调头，露出同一台终端。 */
const T7_REVIEW = [
  [1.6,'委托 #4471 · 委托人：司辰 REV 8',{cps:20,size:28}],
  [2.6,'样本 P-7 · 评审：通过',{cps:18,size:28}],
  [3.6,'正在生成：P-8 ▓▓▓▓░░ 61%',{cps:22,size:28}],
  [4.4,'> Generate an SVG of a pelican riding a bicycle',{cps:31,size:19}],
];
SHOT({
  id: 'S13', name: '第八只', dur: 8,
  camera: () => T7.camS06(7,true),
  params(t,s) {
    T7TEX.display(s,min(t,6),T7_REVIEW,{cursor0:true,x:44,y:146,lh:69});
    const bolt = x => x < 0 ? 0 : Math.exp(-x*9);
    const light = bolt(t-.82)*.58 + bolt(t-.965)*.34 + bolt(t-4.59)*.27 + bolt(t-4.73)*.101;
    return [light];
  },
  post(t) {
    return { weave:0, ca:0, distort:0, bloom:.7, grain:t<6?.028:0, vig:.49,
      contrast:1.09, streak:.21, aperture:0, fade:t>=7.5?1:0 };
  },
  overlay(ctx,t,{W,H}) {
    if(t<1.5||t>=7.5) return;
    if(t<6){
      const x=W*.095, y=H*.411;
      // 二次闪电经过时压暗左侧窗光，防止照白文字。
      if(t>4.55 && t<5.88){
        const mask=ctx.createLinearGradient(0,0,W*.59,0);
        mask.addColorStop(0,'rgba(0,0,0,.76)');
        mask.addColorStop(1,'rgba(0,0,0,0)');
        ctx.save(); ctx.fillStyle=mask; ctx.fillRect(0,0,W*.59,H); ctx.restore();
      }
      if(t<1.6){
        ctx.fillStyle=T7HUD.green;
        ctx.fillRect(x,y-27,15,30);
      }
      T7HUD.term(ctx,t,T7_REVIEW,x,y,{size:31,lh:59,spacing:1.1});
      return;
    }
    const title = (str,y,size,spacing,weight,family,color) => HUD.text(ctx,str,W*.5,y,{
      family,size,weight,spacing,align:'center',color,glow:0
    });
    title('第七只鹈鹕',H*.505,139,41,900,FONT_SERIF,'#fff3da');
    title('THE SEVENTH PELICAN',H*.603,33,12,500,FONT_SERIF,'#f8ecd9');
    title('ペリカン・ノワール',H*.659,24,7,400,FONT_SERIF,'#b6ac9f');
  },
  frag:T7GLSL('CABIN CEIL CRT AFTER') + `
void mainImage(out vec4 O,vec2 fc){
  if(iTime>=6.){
    vec2 uv=(fc-.5*iResolution.xy)/iResolution.y;
    float dt=iTime-6.;
    float x=uv.x+.25-.55*smoothstep(0.,1.5,dt);
    float y=abs(uv.y+.042);
    float line=exp(-y*950.-abs(x)*4.)+exp(-y*150.-abs(x)*10.)*.47;
    line*=1.-smoothstep(.6,1.49,dt);
    O=vec4(vec3(.12,.42,1.)*line*3.6,1e3);
    return;
  }
  LIGHTN=iP[0].x;
  float boot=iTime<1.5?0.:.85+.7*exp(-abs(iTime-1.5)*13.)+.06*sin(iTime*114.);
  CRTL=vec3(.027,.411,.127)*boot;
  O=cabin(iCamPos,engineRay(fc));
}
`,
});
