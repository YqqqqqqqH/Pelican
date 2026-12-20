/* =====================================================================
   90_gl.js — WebGL2 初始化、纹理（噪声/文字图集/复古鹈鹕）、渲染目标、后期着色器
   ===================================================================== */
const glCanvas = document.getElementById('gl');
const STILL = QS.has('still') || QS.has('sheet') || QS.has('bench');
const gl = glCanvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: STILL, powerPreference: 'high-performance' });
const errEl = document.getElementById('err');
function showErr(msg) { errEl.style.display = 'block'; errEl.textContent += msg + '\n'; console.error(msg); }
if (!gl) { showErr('此浏览器不支持 WebGL2，无法播放。请使用最新版 Chrome / Edge / Firefox / Safari。'); throw new Error('no webgl2'); }
const FLOAT = !!gl.getExtension('EXT_color_buffer_float');
gl.getExtension('OES_texture_float_linear');
const PCOMP = gl.getExtension('KHR_parallel_shader_compile');

/* ---------- 文字图集：真实字符，供霓虹招牌使用 ---------- */
// 每条短语占连续的格子，GLSL 中以 T_名字 宏（展开为 "起始,长度"）引用。镜头可在此追加短语（总字符 ≤ 256）。
const PHRASES = {
  PELICAN: '鹈鹕', RAIN: '雨', NIGHT: '夜', AI: '人工智能', CYBER: '電脳', HOTEL: 'ホテル', RAMEN: '拉麺', BAR: '酒場',
  CLINIC: '義体診所', NEON: 'ネオン', BANK: '銀行', EXIT: '出口', DANGER: '危険', NOENTRY: '禁止通行', DRAGON: '龍',
  KOWLOON: '九龍', TAXI: 'TAXI', OPEN: 'OPEN', H24: '24H', HOTPOT: '火鍋', MAHJONG: '麻雀', PAWN: '當', TEA: '茶室',
  DREAM: '夢', FUTURE: '未来', MEMORY: '記憶', LOVE: '愛', KILL: '殺', CAFE: 'カフェ', SALE: '大減價', METRO: '地下鉄',
  NUM: '0123456789', LATIN: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ROBOT: 'ロボ', GAME: '遊戯', PHARM: '薬', GOLD: '金', HAPPY: '福',
};
const GLYPHS = []; const GLYPH_DEFS = [];
/* 汇总全局短语 + 各镜头 SHOT({phrases:{...}}) 追加的短语（图集容量 1024 字） */
function buildGlyphList() {
  const all = Object.assign({}, PHRASES); SHOTS.forEach(s => Object.assign(all, s.phrases || {}));
  for (const [k, v] of Object.entries(all)) { const s = GLYPHS.length; [...v].forEach(c => GLYPHS.push(c)); GLYPH_DEFS.push(`#define T_${k} ${s}.,${[...v].length}.`); }
  if (GLYPHS.length > 1024) showErr('文字图集超出 1024 字');
}
function buildGlyphTex() {
  const N = 2048, NW = 2048, C = 64, a = document.createElement('canvas'), b = document.createElement('canvas');
  a.width = b.width = NW; a.height = b.height = N;
  const ca = a.getContext('2d'), cb = b.getContext('2d');
  for (const c of [ca, cb]) { c.fillStyle = '#000'; c.fillRect(0, 0, NW, N); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; }
  GLYPHS.forEach((ch, i) => {
    const x = (i % 32) * C + C / 2, y = floor(i / 32) * C + C / 2 + 2;
    const fs = /[A-Za-z0-9]/.test(ch) ? 50 : 52;
    ca.font = `600 ${fs}px ${FONT_SANS}`; ca.fillText(ch, x, y);
    cb.font = `800 ${fs}px ${FONT_SANS}`; cb.shadowColor = '#fff'; cb.shadowBlur = 14; cb.fillText(ch, x, y); cb.fillText(ch, x, y);
  });
  const da = ca.getImageData(0, 0, NW, N).data, db = cb.getImageData(0, 0, NW, N).data, out = new Uint8Array(NW * N * 4);
  for (let i = 0; i < NW * N; i++) { out[i * 4] = da[i * 4]; out[i * 4 + 1] = db[i * 4]; out[i * 4 + 3] = 255; }
  return texFromData(NW, N, out, true);
}
function texFromData(w, h, data, mip, wrap) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wr = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
  return t;
}
function buildNoiseTex() {
  const N = 256, r = new Uint8Array(N * N), out = new Uint8Array(N * N * 4);
  let s = 1234567; const rnd = () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < N * N; i++) r[i] = floor(rnd() * 256);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; out[i * 4] = r[i];
    out[i * 4 + 1] = r[((y - 17) & 255) * N + ((x - 37) & 255)];   // iq 3D 噪声技巧
    out[i * 4 + 2] = floor(rnd() * 256); out[i * 4 + 3] = floor(rnd() * 256);
  }
  return texFromData(N, N, out, false, true);
}

/* ---------- 复古鹈鹕纹理：上一版那只扁平矢量鹈鹕（供 CRT/全息屏等“彩蛋”镜头使用） ---------- */
const retroCanvas = document.createElement('canvas'); retroCanvas.width = 512; retroCanvas.height = 384;
function drawRetro(t) {
  const c = retroCanvas.getContext('2d'), W = 512, H = 384;
  c.setTransform(1, 0, 0, 1, 0, 0); c.lineCap = c.lineJoin = 'round';
  c.fillStyle = '#dff1fb'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffd54a'; c.beginPath(); c.arc(420, 70, 30, 0, TAU); c.fill();
  c.fillStyle = '#8bc34a'; c.fillRect(0, 300, W, 84); c.strokeStyle = '#5d8f2a'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 300); c.lineTo(W, 300); c.stroke();
  c.font = '600 15px Consolas,monospace'; c.fillStyle = '#1d1d1f'; c.fillText('> Generate an SVG of a pelican riding a bicycle', 14, 28);
  const cr = t * 6, sc = .62; c.translate(250, 300 - 68 * sc); c.scale(sc, sc);
  const wheel = (x) => { c.lineWidth = 5; c.strokeStyle = '#222'; c.beginPath(); c.arc(x, 0, 68, 0, TAU); c.stroke(); c.lineWidth = 1.6; for (let i = 0; i < 8; i++) { const a = cr * .8 + i * PI / 4; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + cos(a) * 68, sin(a) * 68); c.stroke(); } };
  wheel(-115); wheel(115);
  c.strokeStyle = '#e53935'; c.lineWidth = 5; c.beginPath(); c.moveTo(-115, 0); c.lineTo(0, 10); c.lineTo(-36, -92); c.closePath(); c.moveTo(-36, -92); c.lineTo(86, -94); c.lineTo(96, -60); c.lineTo(0, 10); c.moveTo(96, -60); c.lineTo(115, 0); c.stroke();
  const pd = [26 * cos(cr), 10 + 26 * sin(cr)];
  c.strokeStyle = '#f5a623'; c.lineWidth = 8; c.beginPath(); c.moveTo(-22, -114); c.lineTo((pd[0] - 22) / 2 + 20, (pd[1] - 114) / 2); c.lineTo(pd[0], pd[1]); c.stroke();
  c.fillStyle = '#fff'; c.strokeStyle = '#2b2b2b'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(-20, -150, 72, 46, -.18, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#ddd'; c.beginPath(); c.ellipse(-28, -150, 56, 23, -.12, 0, TAU); c.fill(); c.stroke();
  c.lineWidth = 25; c.strokeStyle = '#2b2b2b'; c.beginPath(); c.moveTo(16, -170); c.quadraticCurveTo(46, -206, 36, -240); c.stroke();
  c.lineWidth = 19; c.strokeStyle = '#fff'; c.stroke();
  c.fillStyle = '#fff'; c.lineWidth = 3; c.strokeStyle = '#2b2b2b'; c.beginPath(); c.arc(46, -252, 22, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#f7c35f'; c.beginPath(); c.moveTo(62, -244); c.quadraticCurveTo(112, -180, 182, -226); c.lineTo(64, -243); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#f5a623'; c.beginPath(); c.moveTo(60, -258); c.lineTo(186, -231); c.lineTo(188, -224); c.lineTo(64, -243); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#000'; c.beginPath(); c.arc(52, -261, 3.5, 0, TAU); c.fill();
}
let retroTex = null;
function updateRetro(t) {
  drawRetro(t);
  gl.bindTexture(gl.TEXTURE_2D, retroTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, retroCanvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}

/* ---------- 着色器编译 ---------- */
const VS = `#version 300 es
out vec2 vUV;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUV=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;
const PRE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
`;
const SHOT_HEAD = PRE + `uniform vec3 iResolution; uniform float iTime,iDur,iGTime; uniform int iFrame;
uniform sampler2D iNoise,iGlyph,iRetro;
uniform vec3 iCamPos,iCamTar; uniform float iCamLens,iCamRoll;
uniform vec4 iP[4];
out vec4 fragColor;
#define ZERO (min(iFrame,0))
`;
let LIB_SRC = '';                 // 由构建脚本注入（lib.glsl）
let vsObj = null;
function compileSh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
function startProgram(fsSrc) {
  if (!vsObj) vsObj = compileSh(gl.VERTEX_SHADER, VS);
  const fs = compileSh(gl.FRAGMENT_SHADER, fsSrc), p = gl.createProgram();
  gl.attachShader(p, vsObj); gl.attachShader(p, fs); gl.linkProgram(p);
  return { prog: p, fs, src: fsSrc, loc: {}, ok: null };
}
function progReady(P) { return !PCOMP || gl.getProgramParameter(P.prog, PCOMP.COMPLETION_STATUS_KHR); }
/* 返回错误信息（成功则为空串）；lineOffset/label 用于把行号映射回镜头源码 */
function finishProgram(P, label, lineOffset = 0) {
  if (P.ok !== null) return P.err || '';
  P.ok = !!gl.getProgramParameter(P.prog, gl.LINK_STATUS);
  if (!P.ok) {
    let log = gl.getShaderInfoLog(P.fs) || gl.getProgramInfoLog(P.prog) || 'link failed';
    log = log.replace(/ERROR: 0:(\d+)/g, (m, n) => { const k = +n - lineOffset; return k > 0 ? `ERROR: ${label} 第${k}行` : `ERROR: 库/头部 第${n}行`; });
    P.err = `[着色器编译失败] ${label}\n${log}`;
  }
  return P.err || '';
}
function U(P, name) { let l = P.loc[name]; if (l === undefined) l = P.loc[name] = gl.getUniformLocation(P.prog, name); return l; }
function u1f(P, n, x) { const l = U(P, n); if (l) gl.uniform1f(l, x); }
function u2f(P, n, x, y) { const l = U(P, n); if (l) gl.uniform2f(l, x, y); }
function u3f(P, n, v) { const l = U(P, n); if (l) gl.uniform3f(l, v[0], v[1], v[2]); }
function u1i(P, n, x) { const l = U(P, n); if (l) gl.uniform1i(l, x); }
function bindTex(P, name, unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); u1i(P, name, unit); }

/* ---------- 渲染目标 ---------- */
function makeRT(w, h, hdr = true) {
  w = max(1, w | 0); h = max(1, h | 0);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  const f = hdr && FLOAT;
  gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { tex: t, fb, w, h };
}
function freeRT(r) { if (r) { gl.deleteTexture(r.tex); gl.deleteFramebuffer(r.fb); } }
function target(r) { if (r) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb); gl.viewport(0, 0, r.w, r.h); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, glCanvas.width, glCanvas.height); } }
const vao = gl.createVertexArray();
function draw() { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3); }

/* ---------- 后期着色器 ---------- */
const PP = {};
const FS_TRAIL = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uA,uH; uniform float uTrail;
void main(){ vec4 a=texture(uA,vUV); vec3 h=texture(uH,vUV).rgb; o=vec4(max(a.rgb,h*uTrail),a.a); }`;
const FS_MIX = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uA,uB; uniform float uK;
uniform vec3 uDrop;  // 上一镜的水珠中心 UV、半径（画高比）。半径为 0 时维持普通叠化。
void main(){
  vec2 uv=vUV;
  float k=uK, edge=0.;
  if(uDrop.z>0.){
    vec2 sz=vec2(textureSize(uB,0)), asp=vec2(sz.x/sz.y,1.);
    vec2 center=uDrop.xy+vec2(.015,-.93)*k*k;
    vec2 d=(uv-center)*asp;
    float r=length(d*vec2(1.,1.08-.4*k))/uDrop.z;
    r+=.025*sin(d.x*31.+d.y*22.)+.022*sin(d.y*38.);
    float glass=1.-smoothstep(.88,1.,r);
    float reveal=smoothstep(.0,.28,k)*glass;
    // 折射里先出现九环。水珠下滑时清晰区域由上向下展开。
    float front=uv.y+1.46*k-.14*abs(d.x)+.014*sin(uv.x*27.);
    k=max(reveal,smoothstep(1.,1.3,front));
    uv=mix(uv,.5-d/asp*(1.06+.53*r*r),glass*(1.-smoothstep(.24,.84,uK)));
    edge=exp(-abs(r-.955)*82.)*uK*(1.-uK);
  }
  vec4 a=texture(uA,vUV), b=texture(uB,uv);
  o=vec4(mix(a.rgb,b.rgb,k)+edge*vec3(.23,.48,.84),k<.5?a.a:b.a);
}`;
const FS_DOF = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uRes; uniform float uFocus,uAper,uMaxCoc;
float coc(float z){ return clamp(uAper*abs(1.-uFocus/max(z,1e-3)),0.,uMaxCoc); }
void main(){
  vec4 c=texture(uS,vUV); float r=coc(c.a);
  vec3 acc=c.rgb; float ws=1.;
  if(r*uRes.y>.6){
    vec2 asp=vec2(uRes.y/uRes.x,1.);
    for(int i=0;i<40;i++){
      float fi=float(i)+.5, rr=sqrt(fi/40.)*r, a=fi*2.39996;
      vec4 s=texture(uS,vUV+vec2(cos(a),sin(a))*rr*asp);
      float sc=coc(s.a);
      float w=(s.a<c.a)?clamp(sc/max(rr,1e-4),0.,1.):1.;
      float l=dot(s.rgb,vec3(.3,.6,.1)); w*=1.+min(l,8.)*.35;
      acc+=s.rgb*w; ws+=w;
    }
  }
  o=vec4(acc/ws,c.a);
}`;
const FS_PRE = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uThr;
vec3 pf(vec3 c){ float br=max(c.r,max(c.g,c.b)); float kn=uThr*.5; float s=clamp(br-uThr+kn,0.,2.*kn); s=s*s/(4.*kn+1e-4); return c*max(s,br-uThr)/max(br,1e-4); }
vec3 kar(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))*.25); }
void main(){
  vec3 a=texture(uS,vUV+uPx*vec2(-1,-1)).rgb, b=texture(uS,vUV+uPx*vec2(1,-1)).rgb, c=texture(uS,vUV+uPx*vec2(-1,1)).rgb, d=texture(uS,vUV+uPx*vec2(1,1)).rgb;
  vec3 s=(kar(pf(a))+kar(pf(b))+kar(pf(c))+kar(pf(d)))*.25;
  o=vec4(min(s,vec3(60.)),1.);
}`;
const FS_DOWN = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uPx;
void main(){ vec2 t=uPx;
  vec3 a=texture(uS,vUV+t*vec2(-2,2)).rgb,b=texture(uS,vUV+t*vec2(0,2)).rgb,c=texture(uS,vUV+t*vec2(2,2)).rgb;
  vec3 d=texture(uS,vUV+t*vec2(-2,0)).rgb,e=texture(uS,vUV).rgb,f=texture(uS,vUV+t*vec2(2,0)).rgb;
  vec3 g=texture(uS,vUV+t*vec2(-2,-2)).rgb,h=texture(uS,vUV+t*vec2(0,-2)).rgb,i=texture(uS,vUV+t*vec2(2,-2)).rgb;
  vec3 j=texture(uS,vUV+t*vec2(-1,1)).rgb,k=texture(uS,vUV+t*vec2(1,1)).rgb,l=texture(uS,vUV+t*vec2(-1,-1)).rgb,m=texture(uS,vUV+t*vec2(1,-1)).rgb;
  o=vec4(e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125,1.); }`;
const FS_UP = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uS,uB; uniform vec2 uPx; uniform float uR;
void main(){ vec2 t=uPx*uR;
  vec3 s=texture(uS,vUV+t*vec2(-1,-1)).rgb+texture(uS,vUV+t*vec2(0,-1)).rgb*2.+texture(uS,vUV+t*vec2(1,-1)).rgb
        +texture(uS,vUV+t*vec2(-1,0)).rgb*2.+texture(uS,vUV).rgb*4.+texture(uS,vUV+t*vec2(1,0)).rgb*2.
        +texture(uS,vUV+t*vec2(-1,1)).rgb+texture(uS,vUV+t*vec2(0,1)).rgb*2.+texture(uS,vUV+t*vec2(1,1)).rgb;
  o=vec4(texture(uB,vUV).rgb+s/16.,1.); }`;
const FS_STREAK = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uPx; uniform float uStep,uThr;
void main(){ vec3 a=vec3(0); float ws=0.;
  for(int i=-7;i<=7;i++){ float w=exp(-abs(float(i))*.32); vec3 s=texture(uS,vUV+vec2(float(i)*uStep*uPx.x,0.)).rgb; s=max(s-uThr,0.); a+=s*w; ws+=w; }
  o=vec4(a/ws,1.); }`;
const FX_FUNCS = `float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 h32(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
// 镜头上的雨滴：返回 (uv偏移, 遮罩)
vec3 drops(vec2 uv,float t){
  vec2 off=vec2(0); float m=0.; float asp=uRes.x/uRes.y; vec2 p0=vec2(uv.x*asp,uv.y);
  for(int l=0;l<2;l++){
    float sc=l==0?7.:13.; vec2 p=p0*sc+float(l)*3.7; vec2 id=floor(p), f=fract(p)-.5;
    vec3 h=h32(id+float(l)*19.);
    float life=fract(t*.07+h.z*5.); float vis=smoothstep(0.,.08,life)*smoothstep(1.,.75,life)*step(.4,h.x);
    vec2 c=(h.xy-.5)*.55; float r=.09+.13*h.z; vec2 d=(f-c)*vec2(1.,1.2); float dl=length(d);
    float dr=smoothstep(r,r*.55,dl)*vis; off-=d/r*dr*.5/sc; m=max(m,dr);
  }
  // 滑落的雨滴（带尾迹）
  vec2 p=p0*vec2(4.,1.5); float cx=floor(p.x); vec3 h=h32(vec2(cx,7.));
  float sp=.25+.35*h.x; float y=fract(p.y*.6+t*sp*.5+h.y); float fx=fract(p.x)-.5-(h.z-.5)*.5;
  float wig=sin(p.y*12.+h.x*9.)*.03; fx+=wig;
  float head=smoothstep(.09,.04,length(vec2(fx*1.,(y-.1)*1.6)))*step(.55,h.z);
  float trail=smoothstep(.035,.01,abs(fx))*smoothstep(.1,.12,y)*smoothstep(.6,.12,y)*step(.55,h.z)*.5;
  off+=vec2(-fx,-(y-.1))*head*.02; m=max(m,max(head,trail*.6));
  return vec3(off,m);
}
// 深度感知的雨丝（被场景深度遮挡，被附近霓虹照亮）
vec3 rain(vec2 fc,float depth,vec3 lit){
  if(uRain.x<=0.) return vec3(0);
  vec2 uv=fc/uRes.y; float a=uRain.y; uv=mat2(cos(a),sin(a),-sin(a),cos(a))*uv;
  float acc=0.;
  for(int i=0;i<4;i++){
    float fi=float(i), dist=1.2*pow(2.3,fi); if(depth<dist) break;
    float dens=24.+fi*26.; vec2 p=uv*vec2(dens,dens*.12);
    p.y+=uT*uRain.z*(1.6-fi*.25)+fi*13.7;
    float col=floor(p.x); vec3 h=h32(vec2(col,fi*7.));
    p.y+=h.x*20.;
    float y=fract(p.y*(.35+h.y*.2)); float x=fract(p.x)-.5-(h.z-.5)*.6;
    float w=.035/(1.+fi*.4);
    float s=smoothstep(w,0.,abs(x))*smoothstep(0.,.08,y)*smoothstep(uRain.w,0.,y)*step(.25,h.y);
    acc+=s*(1.-fi*.18);
  }
  return acc*uRain.x*(vec3(.06,.065,.085)+lit*2.);
}
`;
const FS_RAINP = PRE + `in vec2 vUV; out vec4 o; uniform sampler2D uScene,uBloom; uniform vec2 uRes; uniform float uT; uniform vec4 uRain;
` + FX_FUNCS + `
void main(){ float depth=texture(uScene,vUV).a; vec3 bl=texture(uBloom,vUV).rgb; o=vec4(rain(gl_FragCoord.xy,depth,bl),1.); }`;
const FS_DROPSP = PRE + `in vec2 vUV; out vec4 o; uniform vec2 uRes; uniform float uT; uniform vec4 uRain;
` + FX_FUNCS + `
void main(){ vec3 d=drops(vUV,uT); o=vec4(d.xy*20.+.5,d.z,1.); }`;
const FS_FINAL = PRE + `in vec2 vUV; out vec4 o;
uniform sampler2D uScene,uBloom,uStreak,uOver,uNoise,uFx,uDrops;
uniform vec2 uRes; uniform float uFxOn; uniform float uT,uExpo,uBloomK,uStreakK,uCA,uGrain,uVig,uLetter,uFlash,uFade,uGlitch,uLens,uDistort,uSat,uCon,uWeave,uOverOn,uScan;
uniform vec3 uTint,uLift,uGain,uStreakCol,uFlashCol; uniform vec4 uRain;
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec3 h32(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yxz+33.33); return fract((p3.xxy+p3.yzz)*p3.zyx); }
vec3 aces(vec3 x){ return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 fc=gl_FragCoord.xy, uv=vUV;
  // 胶片抖动（gate weave）
  uv+=vec2(sin(uT*7.3),cos(uT*5.1))*uWeave*.0006;
  // 故障块位移
  if(uGlitch>0.){
    float bh=8.+floor(h12(vec2(floor(uT*14.),1.))*50.); float row=floor(fc.y/bh);
    float r=h12(vec2(row,floor(uT*22.)));
    if(r<uGlitch*.55) uv.x+=(h12(vec2(row,floor(uT*30.)+3.))-.5)*uGlitch*.25;
  }
  // 镜头畸变
  vec2 cc=uv-.5; float r2=dot(cc*vec2(uRes.x/uRes.y,1.),cc*vec2(uRes.x/uRes.y,1.));
  uv=.5+cc*(1.+uDistort*r2*.25);
  // 镜头雨滴折射
  vec3 dp=vec3(0); if(uLens>0.){ vec4 dd=texture(uDrops,uv); dp=vec3((dd.xy-.5)/20.,dd.z)*uLens; }
  vec2 suv=uv+dp.xy;
  // 色差
  vec2 dir=(suv-.5)*uCA*.012*(1.+uGlitch*6.);
  vec3 col;
  col.r=texture(uScene,suv+dir).r; col.g=texture(uScene,suv).g; col.b=texture(uScene,suv-dir).b;
  float depth=texture(uScene,suv).a;
  vec3 bl=texture(uBloom,suv).rgb;
  col+=bl*uBloomK;
  col+=texture(uStreak,suv).rgb*uStreakK*uStreakCol;
  if(uFxOn>.5) col+=texture(uFx,suv).rgb;
  col*=1.+dp.z*.25;
  // 曝光 + ACES + 伽马
  col=aces(max(col,0.)*uExpo); col=pow(max(col,vec3(1e-6)),vec3(1./2.2));
  // 调色
  float L=dot(col,vec3(.2126,.7152,.0722));
  col=mix(vec3(L),col,uSat); col=(col-.5)*uCon+.5; col=col*uGain+uLift*(1.-col); col*=uTint;
  // 暗角
  vec2 vv=vUV-.5; col*=1.-uVig*smoothstep(.25,.95,length(vv*vec2(uRes.x/uRes.y*.75,1.)));
  // CRT 扫描线（可选）
  if(uScan>0.) col*=1.-uScan*(.5+.5*sin(fc.y*3.14159*.5));
  // 闪光与淡出
  col=mix(col,uFlashCol,clamp(uFlash,0.,1.));
  col*=1.-clamp(uFade,0.,1.);
  // 黑边（2.39:1）
  float barH=max(0.,(uRes.y-uRes.x/2.39)*.5)*uLetter;
  if(fc.y<barH||fc.y>uRes.y-barH) col=vec3(0);
  // 叠加层（HUD/字幕），带少量色差
  if(uOverOn>.5){
    vec2 od=(vUV-.5)*.0025*(1.+uGlitch*8.);
    vec4 ov=texture(uOver,vUV); float orr=texture(uOver,vUV+od).r, ob=texture(uOver,vUV-od).b;
    ov.r=max(ov.r,orr*.85); ov.b=max(ov.b,ob*.85);
    col=col*(1.-ov.a)+ov.rgb;
  }
  // 胶片颗粒 + 抖色
  float g=h12(fc+fract(uT*13.7)*917.)-.5; float lum=dot(col,vec3(.3,.6,.1));
  col+=g*uGrain*(1.-lum*.6);
  col+=(h12(fc*1.37+uT)-.5)/255.;
  o=vec4(col,1.);
}`;

function initPost() {
  const list = { mix: FS_MIX, trail: FS_TRAIL, dof: FS_DOF, pre: FS_PRE, down: FS_DOWN, up: FS_UP, streak: FS_STREAK, rainp: FS_RAINP, dropsp: FS_DROPSP, final: FS_FINAL };
  for (const k in list) PP[k] = startProgram(list[k]);
}
function checkPost() {
  let err = '';
  for (const k in PP) err += finishProgram(PP[k], 'post:' + k);
  return err;
}
