# AGENTS.md：《第七只鹈鹕》项目指令（给 Codex）

本项目从 Claude Code 迁移而来，接着完成。**每次开始工作前先读：**

1. `HANDOFF.md`：交接说明，包括项目来历、当前进度（逐镜头）、已知问题和任务队列。
2. `TASKS.md`：可直接执行的任务卡（T1–T9）。用户通常会说“执行 T3”之类。
3. `ENGINE.md`：开发手册，包括引擎 API、后期参数、共享 GLSL 库、构建/截图/检查流程和画面质量标准。
4. `storyboard.md`：最终分镜，包括剧本、世界观、色板、音乐、鹈鹕设定和 13 个镜头的逐秒要求。

## 沟通

- 始终用**简体中文**回复用户（说明、总结、提问都用中文）。代码、命令、路径、标识符保持原文。
- 用户偏好自主执行，少打断。常规决定自己做，做完汇报。删除用户文件、改动项目外的东西前要先问。

## 项目一句话

一部单 HTML 文件、WebGL2 光线步进 SDF 实时渲染的赛博朋克短片，约 113 秒、13 个镜头，配乐用 WebAudio 实时合成。最终交付物是一个可以双击打开的 `.html`。

用户对上一版（Canvas 2D）的批评是：“整个画面都是由众多规则的几何图形拼接/堆叠而成，显得非常生硬”。所以每一帧都必须有电影剧照的质感：光影、雾、雨、反射、景深、材质细节、构图层次、运镜节奏。

## 环境

- Windows 11，Node 22。Chrome 在 `C:/Program Files/Google/Chrome/Application/chrome.exe`，截图工具用它跑无头模式。
- 用户显卡是 **Intel 核显**（Chrome 走 ANGLE→D3D11）。性能和**着色器编译时间**都是硬指标。
- 所有命令都在项目根目录（本文件所在目录）执行，PowerShell 和 Bash 都可以。

## 每次修改后的检查流程

```powershell
# 1. 只打包要检查的镜头（S08、S12 依赖 S01.js 里的 FLATPEL 常量，构建时要带上 S01）
node tools/build.js --only S03,S04 --out dist/dev-S03.html
# 2. 联系表（默认 SwiftShader 软件渲染，附带 NANCHECK 数值检查）
node tools/snap.js dist/dev-S03.html "sheet=S03@0.5,S03@5,S03@11,S04@1" out/S03/sheet.png --cols 2
# 3. 单帧大图看细节（加 --gpu 用真实显卡，更快）
node tools/snap.js dist/dev-S03.html "still=S03@5.2" out/S03/big.png --w 1280 --h 720 --gpu
# 4. 真实显卡上的编译时间和帧耗时（数字就是用户实际看到的）
node tools/snap.js dist/dev-S03.html "bench=S03,S04&n=6" out/S03/bench.png --w 640 --h 360 --gpu
```

- **必须亲眼看截图**：用 `view_image` 打开 PNG，多看几个时间点（开头、关键瞬间、结尾）。
- 硬指标如下：
  - 联系表输出的 `NANCHECK …: NaN=0 Inf=0`。
  - 编译 `COMPILE ≤ 2500 ms/镜头`（`--gpu`）。
  - 帧耗时 `BENCH ≤ 30 ms/帧 @640×360`（`--gpu`）。超标时先优化，实在不行再在镜头里设 `cost`。
- 着色器编译错误会打印成 `[console] …`，行号已映射到镜头 `frag` 内部。
- 如果沙箱拦住了 Chrome 启动或 `--gpu`，请向用户申请放行该命令（截图工具需要启动 Chrome 子进程，并在 `out/.chrome-tmp` 下写临时目录）。

## GLSL 铁律（违反会导致 NaN 黑点或 Intel 上编译几十秒）

- 包含 `map()` 调用的循环一律写 `for(int i=ZERO;i<N;i++)`，防止编译器展开。
- `map()` 和 `calcNormal()` 在镜头源码中**各只出现一次**：主光线和反射放进同一个弹射循环（照抄 `src/shots/_example.js` 的结构）。
- `pow(x,y)` 一律写 `pow(max(x,1e-6),y)`。不要 `normalize(vec3(0))`，不要 `sqrt(负数)`，不要除以 0，`acos` 的参数要先 clamp。
- 每个镜头输出线性 HDR 颜色，alpha = 沿射线的深度（米），天空为 1e3。

## 文件约定

- 镜头文件：`src/shots/<ID>.js`，文件名就是镜头 ID。太重的镜头可以拆成 `S05a.js`、`S05b.js`，时长之和必须等于分镜时长。
- 以下划线开头的是测试镜头，不进正片。用完请删掉你自己建的。
- 共享库：`src/lib.glsl`、`src/pelican.glsl`（角色 v3）、`src/world.glsl`（澜港世界），以及对应的 JS 侧 `src/char.js`、`src/world.js`。
  - 可以改，但**保持向后兼容**，因为别的镜头在用。改完要重新构建所有依赖它的镜头并检查。
  - API 速查写在各文件头的注释里。
- 引擎：`src/90_gl.js`、`91_main.js`、`92_app.js`，以及 `tools/` 下的工具。确有必要才改，并在 `HANDOFF.md` 里记一笔。
- 配乐 `src/95_audio.js` 已完成并做过离线验证，没有必要不要动。
- 镜头顺序在 `src/order.json`，片名在 `src/meta.json`。

## 最终交付

```powershell
node tools/build.js                     # 打包全部 13 个镜头 → dist/index.html
Copy-Item dist/index.html "C:/Users/Yqh/Desktop/Opus/成品/第七只鹈鹕.html"
```

交付前按 `TASKS.md` 的 T9 做全片验收。

## 进度记录与版本管理

- 每完成一个任务，就更新 `HANDOFF.md` 的「进度表」和「变更日志」。会话随时可能中断，下一个会话要能接着干。
- 本项目是 git 仓库，远程是 `origin` = https://github.com/YqqqqqqqH/Pelican（分支 `main`）。
- 每完成一张任务卡（或一个可用的阶段）就提交一次，提交信息用中文、写清改了哪些镜头。是否推送到 origin 听用户的。
- `dist/`、`out/` 是构建产物和截图，已被 `.gitignore` 忽略，不要提交。
- 上一版（Canvas 2D）在 `legacy/pelican-v1.html`，只作参考，不要改。
