# 《第七只鹈鹕》—— 镜头开发手册

完整分镜（剧本、世界观、色板、音乐、鹈鹕设定、13 个镜头的详细要求）：`storyboard.md`（同内容的 JSON：`storyboard.json`）。

本片是一个**单 HTML 文件**的实时渲染电影。每个镜头是一个 WebGL2 片元着色器（光线步进 SDF），渲染出 HDR 图像和深度，再经过一条共享的电影级后期管线（泛光、宽银幕横向光晕、景深、雨丝、镜头雨滴、色差、颗粒、暗角、2.39:1 黑边、调色），最后叠加一层 2D HUD/字幕画布。

工作目录：`C:\Users\Yqh\Desktop\Opus\cyber`

## 目录

| 路径 | 内容 | 能否修改 |
|---|---|---|
| `src/shots/<ID>.js` | **你的镜头**，文件名即镜头 ID（如 `S03.js`） | 只改分配给你的 |
| `src/shots/_example.js` | 完整示例镜头（小巷、鹈鹕、湿地反射、霓虹字、辉光、HUD） | 只读，照着写 |
| `src/lib.glsl` | 共享 GLSL 库（噪声/SDF/相机/光照/雾/夜空/文字/涟漪/城市/车流/轿车/CRT） | 只读 |
| `src/pelican.glsl` | 鹈鹕杀手角色 SDF + 材质 + 姿态（**由「角色」代理维护**，其他人只读） | 只读 |
| `src/world.glsl` | 澜港共享世界：龙脊立交、楼群、银河线列车外观、车流、司辰之眼（**由「世界」代理维护**，其他人只读） | 只读 |
| `src/world.js` / `src/char.js` | 世界 / 角色代理维护的共享 JS（常量、相机路径、车流公式、姿态关键帧），在所有镜头之前加载 | 只读 |
| `storyboard.json` | 最终分镜 | 只读 |
| `src/00_head.js` | JS 工具：插值、样条、抖动、相机投影、HUD 绘制助手 | 只读 |
| `src/90_gl.js` `91_main.js` `92_app.js` | 引擎 | 只读 |
| `tools/build.js` `tools/snap.js` | 构建 / 无头截图 | 只读 |

共享文件如有 bug 或你需要新的公共函数：**不要改共享文件**，把需要的函数直接写进你自己镜头的 `frag` 字符串里（每个镜头是独立的着色器程序，不会重名冲突），并在最终汇报里说明。

## 构建与检查（每次改动后都要做）

```bash
cd C:/Users/Yqh/Desktop/Opus/cyber
# 只打包你的镜头，输出到你自己的文件（并行开发互不干扰）
node tools/build.js --only S03,S04 --out dist/dev-S03.html
# 联系表截图：镜头ID@镜头内秒数，逗号分隔；可调 --cols --cw --ch
node tools/snap.js dist/dev-S03.html "sheet=S03@0.5,S03@3,S03@6,S04@1,S04@4" out/S03.png --cols 3
# 单帧大图（检查细节）
node tools/snap.js dist/dev-S03.html "still=S03@3.2" out/S03_big.png --w 1280 --h 720
# 性能基准 + 编译时间 —— 加 --gpu 用本机真实显卡（用户的 Intel 核显，ANGLE/D3D11），数字就是用户看到的
node tools/snap.js dist/dev-S03.html "bench=S03,S04&n=6" out/bench.png --w 640 --h 360 --gpu
# 输出：COMPILE S03 1200ms | S04 900ms   和   BENCH S03: 24 ms/帧 @640×360
```

- `--gpu` 也可以用于 sheet/still 截图（快很多）；但 **NANCHECK 以默认的 SwiftShader 结果为准**（它能暴露其他显卡上会出的 NaN）。
- 多个代理同时跑 `--gpu` 时数字会互相干扰偏高：bench 超标时隔一会儿再测一次确认。

- 截图用 Chrome 无头模式 + SwiftShader 软件 WebGL，几秒一张。用你的图片查看工具（Claude Code 的 Read / Codex 的 view_image）亲眼查看 PNG。
- 着色器编译错误会打印到命令输出（`[console] ...`），截图上也会出现红色错误面板，行号已映射到你的 `frag` 字符串内的行号。
- **一定要亲眼看截图**，并且多看几个时间点：开头、中间、结尾、关键动作瞬间。
- 联系表模式会对每一帧做数值检查，输出 `NANCHECK S03@1: NaN=0 Inf=0 >200=0 max=…`。**必须保证 NaN=0、Inf=0**（NaN 在后期里会变成黑点 + 巨大光斑）。常见元凶：`pow(0., y)`（软件渲染器里是 NaN —— 一律写 `pow(max(x,1e-6),y)`）、`normalize(vec3(0))`、`sqrt(负数)`、除以 0、`acos` 超出 [-1,1]。`max` 一项 >200 说明某些自发光值过大。

## 镜头定义

```js
SHOT({
  id: 'S03', name: '立交桥', dur: 8,            // 秒
  camera: t => ({ pos:[x,y,z], tar:[x,y,z], lens:35, roll:0 }),   // 可选：JS 相机（叠加层可用 info.project 投影 3D 点）
  params: t => [ ...最多16个数 ],                // 可选：传给 GLSL 的 iP[0..3]（vec4 数组）
  post: t => ({ ... }),                          // 可选：后期参数（见下表），每帧调用
  postStatic: { ... },                           // 可选：固定后期参数
  tin:  { type:'cut'|'flash'|'fade'|'glitch'|'dissolve', dur:0.3 },   // 入场转场（默认硬切；dissolve=与上一镜头叠化，期间两个镜头同时渲染）
  tout: { type:'flash'|'fade'|'glitch', dur:0.3 },         // 出场转场
  overlay(ctx, t, info) { ... },                 // 可选：2D 叠加层（HUD、片名、终端文字）
  subs: [[t0, t1, '字幕文本'], ...],             // 可选：底部字幕（引擎统一样式）
  phrases: { MYSIGN:'鹈鹕快递' },                // 可选：追加霓虹招牌用的文字 → GLSL 宏 T_MYSIGN
  retro: false,                                  // true 时 iRetro 纹理每帧刷新（上一版扁平鹈鹕骑车画面，512×384）
  cost: 1,                                       // 相对开销；>1 时引擎自动降低内部分辨率
  frag: `...GLSL...`,
});
```

`t` 始终是**镜头内时间**（0..dur）。镜头之间默认硬切。

### GLSL 约定

你的 `frag` 必须定义：

```glsl
void mainImage(out vec4 O, vec2 fc){ ...; O = vec4(hdrColor, depth); }
```

- `O.rgb`：**线性 HDR** 颜色。普通漫反射表面 0..1；霓虹灯管、车灯、屏幕等自发光 2..10（大于泛光阈值 1.0 才会发光晕和横向光晕）。不要自己做色调映射或伽马。
- `O.a`：**深度** = 从相机沿视线到命中点的距离（米）。天空/无命中写 `1e3`。景深和“被场景遮挡的雨丝”都依赖它，写错会导致雨丝穿模、景深错乱。
- 可用 uniform：`iResolution`(vec3)、`iTime`(镜头内秒)、`iDur`、`iGTime`(全片秒)、`iFrame`、`iNoise`、`iGlyph`、`iRetro`、`iCamPos`、`iCamTar`、`iCamLens`、`iCamRoll`、`iP[4]`。
- GLSL ES 3.00 很严格：浮点字面量要带小数点（`1.` 不是 `1`），int/float 不会隐式转换，数组/循环上限要是常量表达式。

### 相机

JS 与 GLSL 的相机模型完全一致：`lens` 是焦距毫米数（以 24mm 画幅高为准：14 超广、24 广角、35、50 标准、85 人像、135+ 长焦）。

- GLSL：`vec3 rd = engineRay(fc); vec3 ro = iCamPos;`（使用 `camera(t)` 给出的相机），或者自己算：`camRay(fc, ro, ta, lens, roll)`。
- JS 助手（00_head.js）：`keyf([[t,值],...], t)` 关键帧、`spline(点数组, u)` 样条、`shake(t, 幅度m, 频率Hz)` 手持抖动、`vadd/vsub/vmul/vlerp/vnorm`、`easeIO/easeOut/sstep/fadeIO`。
- 让镜头“活”起来：几乎每个镜头都应有缓慢的推/拉/摇/升降，再叠一点 `shake`（手持感 0.005~0.03m）。静止机位会显得死板。

### 后期参数（`post` 返回的字段，未给出的用默认值）

| 字段 | 默认 | 说明 |
|---|---|---|
| `expo` | 1 | 曝光 |
| `bloom` / `bloomThr` | .9 / 1.0 | 泛光强度 / 阈值 |
| `streak` / `streakThr` / `streakCol` | .35 / 1.5 / [.35,.55,1] | 变形宽银幕横向光晕 |
| `aperture` / `focus` / `maxCoc` | 0 / 相机到目标距离 / .018 | 景深：aperture 约 .005~.03（越大越虚），focus 为对焦距离（米），可随时间变化做焦点转移 |
| `rain` | [0,0,0,.5] | 雨丝 [强度 0..1.5, 屏幕角度(弧度,风吹斜), 速度 0.3(慢动作)..1.5, 长度 .3...8] |
| `lensRain` | 0 | 镜头上的雨滴（0..1），相机暴露在雨中时用 |
| `trail` | 0 | 光轨残影（0..0.95，基于最大值衰减，适合车流光轨/超速） |
| `ca` / `distort` / `grain` / `vig` / `weave` | .5/.12/.07/.55/1 | 色差 / 桶形畸变 / 胶片颗粒 / 暗角 / 胶片抖动 |
| `sat` / `contrast` / `tint` / `lift` / `gain` | 1/1.04/[1,1,1]/[0,0,0]/[1,1,1] | 调色 |
| `letter` | 1 | 2.39:1 黑边（0 关闭，可动画） |
| `flash` / `flashCol` / `fade` / `glitch` / `scan` | 0 | 闪白、淡黑、故障、CRT 扫描线 |

### 叠加层（2D）

`overlay(ctx, t, info)`：ctx 已缩放到虚拟坐标，高度固定 `info.H = 1080`，宽度 `info.W`（随窗口比例变化，16:9 时 1920）。`info.letter` 为黑边高度（虚拟像素）。`info.project([x,y,z])` → `[x,y,深度]`（用 `camera(t)` 的相机，点在相机后面返回 null）。

HUD 助手：`HUD.text(ctx, str, x, y, {size, color, align, glow, alpha, spacing, family})`、`HUD.bracket(ctx,x,y,w,h,{color,alpha})`、`HUD.line(...)`、`HUD.type(str, t, 每秒字数)`（打字机）、`HUD.scan(ctx,W,H,a)`；颜色 `HUD.cyan/pink/amber/red/white`；字体 `FONT_MONO/FONT_SANS/FONT_SERIF`。叠加层会被合成进画面（带轻微色差），所以 HUD 用发光细线 + 等宽字体会很有质感。所有屏幕文字以简体中文为主。

## 共享 GLSL 库速查（lib.glsl / pelican.glsl）

- 哈希/噪声：`hash11/12/13/22/32/33`、`noise2(vec2)`、`noise3(vec3)`（纹理噪声，快）、`fbm2`、`fbm3`
- 变换/组合：`rot(a)`（`p.xz *= rot(a)`）、`smin/smax(a,b,k)`、`opU(vec2,vec2)`（(距离,材质) 取小）
- SDF：`sdSphere sdBox sdRoundBox sdBox2 sdCapsule sdSeg sdEllipsoid sdCylY sdTorus sdRoundCone`、`sdBezier(p,A,B,C)`→(距离,参数t)（弯曲桥面/轨道/电缆）
- 相机：`camMat`、`camRay(fc,ro,ta,lens,roll)`、`engineRay(fc)`
- 光照：`fresnel(n,rd,f0)`、`pointLight(p,n,rd,灯位置,颜色强度,粗糙度)`（含平方反比衰减，颜色强度一般 3..20）、`dirLight(n,rd,l,col,rough)`
- 体积辉光：`segGlow(ro,rd,场景深度,a,b,半径)`（灯管/光轨/激光）、`pointGlow(ro,rd,场景深度,中心,半径)`、`raySeg(...)`
- 雾：`fogMix(col,t,ro,rd,雾色,密度,高度衰减)`（高度雾）、`fogSimple(col,t,雾色,密度)`
- 夜空：`nightSky(rd, t, 闪电0..1)`（城市光污染、被霓虹照亮的低云）
- 文字：`txt(p, T_XXX)` 横排、`txtV(p, T_XXX)` 竖排，返回 vec2(清晰字形, 柔光晕)；`glyph(uv, 索引)`。已有短语宏：`T_PELICAN 鹈鹕 / T_RAIN 雨 / T_NIGHT 夜 / T_AI 人工智能 / T_CYBER 電脳 / T_HOTEL ホテル / T_RAMEN 拉麺 / T_BAR 酒場 / T_CLINIC 義体診所 / T_NEON ネオン / T_BANK 銀行 / T_EXIT 出口 / T_DANGER 危険 / T_NOENTRY 禁止通行 / T_DRAGON 龍 / T_KOWLOON 九龍 / T_TAXI / T_OPEN / T_H24 24H / T_HOTPOT 火鍋 / T_MAHJONG 麻雀 / T_PAWN 當 / T_TEA 茶室 / T_DREAM 夢 / T_FUTURE 未来 / T_MEMORY 記憶 / T_LOVE 愛 / T_KILL 殺 / T_CAFE カフェ / T_SALE 大減價 / T_METRO 地下鉄 / T_NUM 0-9 / T_LATIN A-Z / T_ROBOT ロボ / T_GAME 遊戯 / T_PHARM 薬 / T_GOLD 金 / T_HAPPY 福`；需要别的字用 `phrases` 追加。
- 年代感彩蛋：`crtImage(uv, iTime, 亮度)` —— 老式 CRT 屏幕画面（曲面/扫描线/三色栅格/滚动亮带），显示的是**上一版那只扁平矢量鹈鹕骑自行车**（iRetro 纹理，镜头设 `retro:true` 时动画）。可以放在显示器、全息屏、广告牌上。
- 雨：`ripples(p.xz*尺度, iTime, 密度0..1)` → 加到地面法线 xz 上的涟漪扰动
- 城市：`sdCity(p, 街区边长, 路宽, 最低楼高, 最高楼高, out vec3 info)`（域重复楼群，已做格子边界截断）、`cityWindows(p, n, info, t)`（窗户自发光）
- 车流：`laneLights(ro,rd,场景深度, 车道起点a, 方向dir, 长度, 车距, 速度, iTime, 颜色, 种子, 拖尾长度, 两灯间距)` —— 极便宜的解析车灯光轨，远/中景大量车流用它；近景主角车用 `sdCar(p, out mat)`（mat：1车身 2车窗 3前灯 4尾灯 5轮胎）
- 法线：在镜头里写 `float mapD(vec3 p){...}` 后 `CALC_NORMAL(mapD)` 生成 `calcNormal(p)`
- **澜港世界**（world.glsl / world.js）：API 速查见 `src/world.glsl` 文件头注释。
- **鹈鹕杀手**（pelican.glsl）：最新 API 见 `src/pelican.glsl` 文件头注释（角色代理会持续扩展姿态：骑行/滑翔/坐/摘帽/左轮/赛博自行车/义眼微距等）。基础用法：`PelPose ps = pelPose();` 字段 `wing`(0收拢/1展翅，翅膀从风衣袖口展开) `flap`(振翅相位) `headYaw` `headPitch` `coat`(下摆被风吹起) `crouch` `eyeGlow` `hat` `beakOpen`；`float sdPelican(局部p, ps, out float mat)`（脚底 y=0，面朝 +z，身高含帽约 1.78m，+x 侧是红色义眼）；`PelMat pelMaterial(mat, 局部p, n, ps)` → `.alb .rough .metal .emi`。材质 ID 1..14 归鹈鹕，**场景材质请用 ≥20**。缩放：`sdPelican(p/s, ps, m)*s`。

## 画面质量标准（用户对上一版的批评是“规则几何图形拼接堆叠，非常生硬”）

1. **光是主角**：每个画面要有明确的主光（霓虹/路灯/车灯）、轮廓光（逆光勾边）、环境反射；暗部要“有颜色”（深紫/深蓝），不是纯黑。湿地面必须有反射。
2. **空气感**：雾、体积辉光、雨丝（post.rain）是必需品，远景要被雾吃掉，形成纵深层次。
3. **表面细节**：任何大平面都要有噪声纹理、污渍、反照率/粗糙度变化，不能是单色几何体。
4. **构图与景别**：前景遮挡物、引导线、三分法、剪影对比；广角大全景和长焦特写交替。
5. **运动**：相机持续运动 + 手持微抖；场景内有动的东西（车流、列车、雨、闪烁的招牌、全息广告）。
6. **景深**：特写用浅景深（aperture .01~.03），全景用小光圈；需要时做焦点转移。
7. **性能**：主步进 ≤ 120 步，反射步进 ≤ 60 步；用包围体跳过复杂物体；大量重复物体用域重复；远景车流用 `laneLights` 解析光轨而不是几何体。bench 用 `--gpu` 测，预算见第 8 条。
8. **编译时间（非常重要）**：用户的显卡是 Intel 核显（Chrome 走 ANGLE→D3D11），HLSL 编译器会把所有函数内联、把循环展开 —— 示例镜头不加技巧时要编译 8 秒，加了之后 1 秒。必须做到：
   - 所有包含 `map()` 调用的循环一律 `for(int i=ZERO; i<N; i++)`（`ZERO` 宏已定义，编译器无法展开）；`CALC_NORMAL` 已经是这种写法。
   - `map()` 和 `calcNormal()` 在源码里只出现一次：主光线和反射光线放在同一个 `for(int b=ZERO;b<2;b++)` 弹射循环里（照抄 `_example.js` 的 mainImage 结构），不要写两个 march 调用。软阴影/AO 如需调用 map 也写成 ZERO 循环，或者干脆用解析近似。
   - 不要在 map 里手写大段重复代码（用循环 + ZERO）。
   - **预算（--gpu 实测）**：编译 ≤ 2500 ms/镜头；bench ≤ 30 ms/帧 @640×360（示例镜头约 24 ms，其中后期约 5 ms）。超标先优化（包围体早退、减少步数、远景改解析光效、LOD），实在不行设 `cost`（引擎按 cost 降低内部分辨率，1.5 ≈ 降到 82%）。
   - **子镜头**：一个镜头太重时可以拆成多个程序：`S05a.js`、`S05b.js`（id 分别为 `S05a`、`S05b`，时长之和等于分镜时长），构建时写 `--only S05` 会自动按字母顺序包含全部子镜头。
9. **连贯性**：同一场景在不同镜头里要一致（同一座立交桥、同一列列车、同样的雨和色调）。
