# 交接（每个阶段更新；收到"继续"先读这里）

**目标**：在《离地速度》（src/*.js，index.html）基础上做鹈鹕版开放世界《喙湾》（src/game/*，game.html）。用户原话："极限的意思是发挥你的全部实力，充分展现你作为游戏开发者的想象力。按照你对'世界'的理解，在已实现部分的基础上，实现一款鹈鹕版本的GTA6。"
**仓库**：https://github.com/YqqqqqqqH/Pelican ，分支 `pelican-game`（孤立分支；main 是用户以前的影片项目，**不要动、不要参考**）。提交用 `node dev/save.mjs "说明" 文件...`。
**约束**：全程简体中文；不读 pelican-limit 以外的文件；原创 IP；单 HTML、无外链。

## 怎么接着做
1. `git log --oneline | head`、看下面的进度表、读 `docs/CONTRACT.md` 和 `docs/notes/*.md`。
2. 起服务器：`node dev/server.mjs`（端口 5178），打开 http://127.0.0.1:5178/game.html 。
3. 做进度表里第一个没完成的项；做完改这张表并提交。

## 进度
| 阶段 | 状态 |
|---|---|
| 1 地图数据层 src/game/map.js | 完成 |
| 2 第一批模块：buildings / ground / vehicles / birds | 进行中：后台工作流 wf_ae0c45ed-bfc（中断后各模块看 docs/notes/<模块>.md 与 git log 接着做） |
| 3 主程序骨架（已在浏览器跑通）：game.html、src/game/{main,world,vehphys,player,pelbody,combat,cam,input,weather,garage,effects}.js | 代码已写，待联调（ai/sound/ui/missions 目前是一行占位） |
| 4 第二批模块：pelbody / ai / sound / ui | 未开始 |
| 5 任务与剧情 missions.js | 未开始 |
| 6 实玩测试、性能、打磨 | 未开始 |
| 7 独立评审并修正 | 未开始 |
| 8 打包 dist/game.html、发布网页、推送 | 未开始 |

## 设计摘要
见 docs/DESIGN.md。

## 2026-12-22 进度补充
- 主程序、AI（行人/车流/通缉/帮派）已跑通；`node dev/smoke.mjs <前缀> "表达式;;表达式"` 是通用测试入口。
- 第二批后台工作流 wf_22b2a354-541：声音 sound.js、界面 ui.js（接口见 docs/G.md，笔记 docs/notes/sound.md、ui.md）。
- 主会话正在写 src/game/missions.js（主线 8 个 + 支线 + 商店 + 经济 + 死亡/被捕）。
- 之后：性能（远岛隐藏、LOD）、试玩、独立评审、《离地速度》回归、打包 dist/game.html、更新网页。

## 2026-12-22 进度补充（二）
已完成：声音与电台、界面与手机两批模块（笔记 `docs/notes/sound.md`、`ui.md`）并接入；8 个主线任务、3 场比赛、外卖/出租/白弹/环岛支线、商店、存读档、死亡重试、两种结局均自动跑通；《离地速度》（`index.html`）回归通过。
修正：桥头护栏与灯杆横在大道中间（`map.js`）；赛车过弯与卡死救援；自由开局镜头。
性能（1080p q2 含界面声音）：6–10.5 ms/帧。
打包：`node dev/buildgame.mjs` → `dist/game.html`（单文件，可直接双击）。
剩余：① 独立评审（新手试玩 / 代码 / 画面）并修正 ② 实测 `dist/game.html` ③ 新建《喙湾》网页（不要覆盖《离地速度》的网页）④ 收尾文档并推送。
注意：测试里的 `G.run` 不发 `hour` 事件，测收入要用 `G.frame`。声音只做过数据核对，没有真人听过。

## 2026-12-22 进度补充（三）：评审修正
三路独立评审（wf_96750980-165）共 34 条，已完成。
- 玩法/任务/镜头类已修正并推送；回归：`sh dev/regress.sh a|b|c`（每行带 ok），主线自动通关：`sh dev/mtest.sh a|b|c`。
- 画面类由工作流 `wf_5ec8134c-824` 处理（水下、雷暴、日落偏洋红、深夜过暗、帆船进城、脚撑），脚本在会话目录 `workflows/scripts/pelican-city-mood-fix-wf_5ec8134c-824.js`；中断时用 resumeFromRunId 续跑。它改的是 sky/ocean/fx/post/weather/ground/vehicles/mood.js 和 main.js。
- 注意：`src/game/main.js` 里读档落地修正（空中存档不摔死、清除 immune）和它的改动混在同一文件，等它完成后一起提交。
剩余：① 收下画面修正，跑 regress/mtest/perf 和《离地速度》回归 ② `node dev/buildgame.mjs` + `node dev/finalgame.mjs` ③ 新建《喙湾》网页（不要覆盖《离地速度》的）④ 收尾推送。

## 2026-12-22 进度补充（四）：首个完整版
- 画面修正（wf_5ec8134c-824）已收下并提交；另修了镜头贴水面时露出干海底（mood.js：镜头跳过水面 ±0.24 m）。
- 重试任务前先下车再清场（missions.js start），否则偶发留下残骸。
- 回归全过：regress a/b/c、mtest a/b/c（m3–m8 到结局）、三场比赛、perf 2（5.7–10 ms）、两个打包版。
- 《喙湾》网页：https://claude.ai/artifact/WqehTTtKKLQLsnxU8ohMoB （slug f1a3f43a-d96b-4d3f-8f27-658166edb706，私有）。更新：`node dev/buildgame.mjs` → 用 publish_files 带 slug + base_version 发布 dist/game.html 为 index.html。
- 未验证：真人听音效、真实手柄、claude.ai 沙盒内的鼠标锁定、手机实机。已知小瑕疵：贴海底时草叶会挡前景；雷暴时近处海水仍偏青绿。
