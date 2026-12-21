/* 司辰四路同步取景。桥侧及高杆固定在桥上，骑手在本地坐标原点。
   矩阵和车辆只算一次，光线生成和 HUD 投影共享同一帧。 */
(() => {
  const banner=.077, titles=['CAM 09-114 龙脊南匝道','CAM 09-207 第九层桥侧',
    '无人机 D-44 · 语义视图','卫星 SAT-1 · 正俯视'];
  function eye(pos,mm,barrel=0,up=[0,1,0]){
    const f=vnorm(vsub([0,.75,.06],pos)), r=vnorm(vcross(f,up));
    return {pos,f,r,u:vcross(r,f),lens:mm/24,barrel};
  }
  let frame;
  function watch(s){
    if(frame && frame.s===s)return frame;
    const a=s*.61-.32, z=(1.22-s)*CHASE.speed;
    const views=[eye([6,18,z],18,.21),eye([23,5.2,z+6],107),
      eye([12*cos(a),11,12*sin(a)],37),eye([0,68-10*s,.06],42,0,[1,0,0])];
    const cars=RIDE4.fleet(3*CHASE.bar+s);
    // 与义眼、枪口焰的电影时间约定一致，按 24 fps 取半开区间。
    const alert=s+1e-7>=1.2 && s+1e-7<1.2+2/24;
    frame={s,views,cars,alert};
    return frame;
  }
  function params(s,sh){
    const {views,cars,alert}=watch(s);
    const list=new Float32Array(40);
    list.set(cars.flat());
    gl.uniform4fv(U(sh.P,'uFleet[0]'),list);
    gl.uniform4fv(U(sh.P,'uWatch[0]'),new Float32Array(views.flatMap(c=>
      [...c.pos,c.lens,...c.r,c.barrel,...c.u,0,...c.f,0])));
    return [cars.length,alert?1:0,banner,CHASE.speed];
  }
  function projectD(cam,world,w,h){
    const d=vsub(world,cam.pos), z=vdot(d,cam.f);
    if(z<=.01)return null;
    const x=vdot(d,cam.r)*cam.lens/z, y=vdot(d,cam.u)*cam.lens/z;
    // 逆解取景光线中的桶形系数，避免边缘的框漂移。
    const k=cam.barrel*(x*x+y*y);
    let g=1;
    for(let j=0;j<6 && k;j++) g-=(g+k*g*g*g-1)/(1+3*k*g*g);
    return [w*.5+h*x*g,h*(.5-y*g)];
  }
  function bounds(cam,w,h,car){
    const [x,z,s,c]=car||[0,.11,0,1];
    const [dx,dy,dz]=car?[.93,1.32,2.22]:[.31,1.53,.97];
    let l=Infinity,r=-Infinity,b=-Infinity,t=Infinity;
    for(const i of [-dx,dx])for(const j of [0,dy])for(const k of [-dz,dz]){
      const p=projectD(cam,[x+i*c-k*s,j,z+k*c+i*s],w,h);
      if(!p)continue;
      l=min(l,p[0]); r=max(r,p[0]); t=min(t,p[1]); b=max(b,p[1]);
    }
    if(r<=0||b<=0||l>=w||t>=h)return null;
    const mx=car?3:max(7,25-(r-l)/2), my=car?3:max(7,20-(b-t)/2);
    return [l-mx,t-my,r-l+2*mx,b-t+2*my];
  }
  function overlay(ctx,s,{W,H,letter}){
    const {views,cars,alert}=watch(s);
    const full=H-2*letter, w=W/2, h=full*(1-banner)/2;
    const ink='#071719', mint='#95f8d7', target=alert?'#ff593b':'#ffcf65';
    const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
    const label=(str,x,y,size,color,align='left')=>HUD.text(ctx,str,x,y,{size,color,align,glow:0,weight:600});
    ctx.save();ctx.translate(0,letter);
    box(0,0,W,full*banner,ink);
    box(0,full*banner-3,W,3,alert?target:mint);
    for(let j=0;j<12;j++)box(28+j*7,17,j%3===0?4:2,24,mint);
    label('司辰 · 城市视觉网 · 1,048,576 路在线',138,40,28,mint);
    label('LINK  /  09     04 CH',W-31,39,24,mint,'right');
    ctx.translate(0,full*banner);
    views.forEach((cam,n)=>{
      ctx.save();ctx.translate((n%2)*w,floor(n/2)*h);
      ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
      const hero=bounds(cam,w,h,null);
      const [x,y,bw,bh]=hero;
      const tx=x+bw/2-114, ty=y-39;
      const used=[[tx,ty,228,bh+48],[0,0,363,50],[w-236,h-50,236,50]];
      for(const car of cars){
        const bb=bounds(cam,w,h,car);
        if(!bb)continue;
        const [l,t,b,d]=bb;
        ctx.strokeStyle='#7de9c871';ctx.lineWidth=1.4;ctx.strokeRect(l,t,b,d);
        HUD.bracket(ctx,l,t,b,d,{color:mint,glow:0,width:2,len:min(13,b*.3,d*.3)});
        const lx=clamp(l+b/2-87,7,w-181);
        for(const ly of [t-27,t+d+2]){
          if(ly<5||ly+26>h||used.some(([p,q,r,a])=>lx<p+r&&lx+174>p&&ly<q+a&&ly+26>q))continue;
          box(lx,ly,174,25,'#021815cf');label('车辆 · 无威胁 0.99',lx+87,ly+19,18,mint,'center');
          used.push([lx,ly,174,25]); break;
        }
      }
      HUD.bracket(ctx,...hero,{color:target,len:16,width:4,glow:4});
      box(tx,ty,228,35,target);
      label(alert?'P-7 · 回收对象':'P-7 · 委托执行者',tx+114,ty+26,24,ink,'center');
      box(13,10,336,36,'#041214df');
      box(13,10,5,36,mint);
      label(titles[n],32,37,24,'#d5ffef');
      box(w-229,h-47,213,35,'#041214dc');
      label('●',w-219,h-21,22,'#ff4b44');
      label('REC 23:58:'+String(41+floor(s)),w-30,h-21,23,'#d8fff1','right');
      ctx.restore();
    });
    box(w-3,0,6,h*2,ink);box(0,h-3,W,6,ink);
    ctx.restore();
  }
  SHOT({id:'S04d',name:'逆行 · 司辰',dur:CHASE.bar,params,overlay,
    postStatic:{bloom:.23,streak:.04,grain:.036,scan:.087,distort:0,weave:0,ca:0,letter:1,vig:.22},
    frag:RIDE4.traffic+`
uniform vec4 uWatch[16];
uniform vec4 uFleet[10];

void target4(vec3 ro,vec3 rd,inout float depth,inout vec3 col){
  vec2 span=boxSpan(ro-vec3(0,.78,.11),rd,vec3(.35,.78,1.02));
  float t=span.x;
  if(t>=min(depth,span.y))return;
  PelPose ps=pelPose(); pelRidePose(ps,-iTime*11.8); ps.lod=2.; pelPrep(ps);
  for(int j=ZERO;j<28;j++){
    vec3 p=ro+t*rd; float m;
    float h=sdPelLo(p,m);
    h=min(h,sdCapsule(vec3(abs(p.x),p.yz),vec3(.1,.41,.145),vec3(.09,.72,-.15),.055));
    h=min(h,sdCapsule(vec3(abs(p.x),p.yz),vec3(.17,1.09,.03),vec3(.22,.74,.44),.064));
    float wheel=length(vec2(length(vec2(p.y-.30,abs(p.z)-.51))-.268,p.x))-.043;
    h=min(h,sdCapsule(p,vec3(0,.39,-.38),vec3(0,.65,.41),.05));
    float d=min(h,wheel);
    if(d<.002+t*.0016){
      col=wheel<h?ICE*3.7:(m==3.?AMBER:vec3(.005,.009,.017));
      depth=t; break; // 保留前车遮挡
    }
    t+=d*.88;
    if(t>=min(depth,span.y))break;
  }
  col+=ICE*.76*segGlow(ro,rd,depth+.19,vec3(0,.28,-.93),vec3(0,.32,.68),.18);
  col+=TAIL*pointGlow(ro,rd,depth+.14,pelEyePos(ps),.09)*2.;
}
void mainImage(out vec4 O,vec2 fc){
  float h=min(iResolution.y,iResolution.x/2.39)*(1.-iP[0].z);
  vec2 st=vec2(fc.x/iResolution.x,1.-(fc.y-.5*max(0.,iResolution.y-iResolution.x/2.39))/h);
  if(st.y<0.||st.y>=1.){O=vec4(0,0,0,1e3);return;}
  int n=int(st.x*2.)+2*int(st.y*2.);
  vec4 pos=uWatch[4*n], right=uWatch[4*n+1];
  vec2 uv=(fract(st*2.)-.5)*vec2(iResolution.x/h,-1.);
  uv*=1.+right.w*dot(uv,uv);
  vec3 ro=pos.xyz;
  vec3 rd=normalize(uv.x*right.xyz+uv.y*uWatch[4*n+2].xyz+pos.w*uWatch[4*n+3].xyz);
  float depth=1e3;
  vec3 col=vec3(.042,.089,.132);
  if(rd.y<-.001){
    float t=-ro.y/rd.y;
    vec3 p=ro+rd*t;
    vec2 v=p.xz+vec2(LJ_R8,0);
    float x=length(v)-LJ_R8;
    float z=atan(v.y,v.x)*LJ_R8+iTime*iP[0].w;
    float ax=abs(x);
    if(ax<5.18 && t<260.){
      depth=t;
      float road=.096+.074*noise2(vec2(7.*x,z*.82));
      float lane=soft4(x*11.)*step(.36,fract(z*.113))+soft4((ax-4.4)*12.);
      float sodium=soft4((fract(z/35.333)-.5)*8.);
      col=vec3(.48,.72,1.)*(road+.41*lane+soft4((ax-2.)*2.)*.087);
      col+=AMBER*sodium*(.065+.11*ax);
      col+=ICE*soft4(x*2.)*soft4(p.z*.61)*.92;
      if(ax>4.84)col=vec3(.057,.093,.125)+mix(ICE,TAIL,step(x,0.))*
         (.15+1.81*step(.8,fract(z*.21)))*smoothstep(4.92,5.,ax);
    }else{
      // 透过高架看到下层路网和窗灯。
      float tier=ro.y+13.;
      vec2 q=(ro-rd*(tier/rd.y)).xz+vec2(0,iTime*iP[0].w);
      vec2 cell=q/vec2(11.,19.);
      vec2 tile=fract(cell);
      vec3 seed=hash32(floor(cell));
      float lane=abs(tile.x-.5);
      float roof=step(lane,.41)*step(abs(tile.y-.5),.38);
      float win=step(.82,fract(q.y*.53))*step(.76,hash12(floor(q*.74)))*roof;
      col=vec3(.003,.008,.018)+vec3(.012,.024,.057)*seed.x*roof;
      col+=mix(AMBER,ICE,step(.54,seed.y))*(win*.19+soft4((lane-.444)*53.)*.058*seed.z);
      col+=vec3(.008,.014,.021)*noise2(q*.12);
      depth=min(1e3,-tier/rd.y);
    }
  }
  float floorDepth=depth;
  for(int j=ZERO;j<10;j++){
    if(float(j)>=iP[0].x)break;
    vec4 car=uFleet[j];
    podHit(ro,rd,car,depth,col);
    vec3 center=vec3(car.x,.58,car.y), dir=vec3(car.z,0,-car.w);
    col+=HEAD*segGlow(ro,rd,depth+.37,center+dir*2.,center+dir*3.,.31)*1.52;
    col+=TAIL*pointGlow(ro,rd,depth+.29,center-dir*2.2,.33)*1.61;
  }
  float carDepth=depth;
  target4(ro,rd,depth,col);
  float y=dot(col,vec3(.25,.62,.13));
  if(n==0)col=mix(col,vec3(.58,1.,.94)*y,.41);
  if(n==1)col=vec3(.32,1.,.61)*(.009+1.57*y);
  if(n==2){
    float near=1.-smoothstep(11.,23.,depth);
    col=mix(vec3(.002,.005,.079),vec3(.67,.012,.24),near)*(.25+min(y*1.4,.83));
    col+=vec3(.042,.093,.29)*soft4((depth-19.)*.93);
    if(depth<floorDepth)col=mix(vec3(.034,.16,.87),vec3(1.,.06,.58),near);
    if(depth<carDepth)col=vec3(1.,.64,.66)+ICE*y;
  }
  if(n==3)col=vec3(.56,.94,1.)*y*1.39;
  float tape=hash12(vec2(floor(fc.y),floor(iTime*48.)));
  col=col/(.72+col)*(.87+.17*tape)+vec3(.003,.009,.008);
  if(iP[0].y>.5&&tape>.94)col+=vec3(.15,.049,.02);
  O=vec4(col,depth);
}
`});
})();
