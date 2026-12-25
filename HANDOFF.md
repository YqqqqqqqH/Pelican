# 2026-12-24 起：秘鲁版（已发布，先读这里）

方向见 [docs/peru/DESIGN.md](docs/peru/DESIGN.md)，接口见 [docs/peru/CONTRACT.md](docs/peru/CONTRACT.md)，资料 docs/peru/{ARCH,ECO,LIFE}.md。
- 离线烘焙：`node tools/world/terrain.mjs`（约 25 秒，出 tools/world/out/*.f32，不进库）→ `build.mjs` 聚落布局 → `roads.mjs` 公路、路基、覆盖图，打包成 `src/peru/data.js`（进库，约 3.3 MB，平时不用重烘）。
- 运行时在 `src/peru/`。预览页 `world.html`，截图 `bash dev/w.sh`。服务器 `node dev/server.mjs`（5178）。
- 旧“进化版”仍在 game.html + src/game/，网页已换成秘鲁版。
- 进度：见本节末尾的清单。
  - [x] 地形、水、阴影、世界层
  - [x] 街道 roads / 城市建筑 urban / 聚落遗迹 rural / 植被 flora：四个都已装进真游戏；三个代理撞用量上限中断在性能打磨阶段，文件完整。720p 整帧（含 GPU）利马 10.7、乔里约斯 11.8、普诺 9.8 ms；2560 宽时 urban 单模块约 +3.5–6.8 ms（未再压）
  - [x] 场景收尾 wf_27e86abe-37b 已完成（路缘石、夜灯、教堂与立面、岸林、农田、性能）。随后主会话修了：楼伸进路面 575→4 栋（world.js yieldRoad，`node dev/pwalk.mjs` 查）、田垄盖住公路、stream.js 跨级重叠、碎石坡背阴发黑
  - 场景待办：(-1550,-596) 路口浅色楔形面；(1150,-867) 草皮顶穿沥青；地形高出山路路面；water.update 飞行时单帧 38 ms 尖峰；雨林夜里过暗；林冠上空 1440p 约 2.4–3 ms；urban draw call 至多约 168（接受）
  - [x] 玩法四模块 wf_df73e2ae-853 已完成并整合（sound_life.js 车声与街头乐、chum 鱼杂、铁路避让）；`dev/soak.js` 12 地长跑、`dev/snd.js` 声音、`dev/saveload.js` 存档
  - 2026-12-25 起推送失败：本机 GitHub 登录失效（不是网络），等用户重新登录；提交都在本地
  - [x] 独立评审完成，全部条目在 `dev/review/findings.json`
  - [x] 修正第一批完成，结果与遗留在 `dev/review/fix1.json`
  - [x] 修正第二批三路（古迹与盐田 / 街道与店招 / 人气与各地生存）：结果与遗留请求在 `dev/review/fix2.json`
  - [x] 独立验收完成（2026-12-25，运行 wf_5b7e9a9a-618）：三路检查、一路修复，结果、遗留与未查项都在 `dev/review/accept.json`；`dev/review/acc1–acc6.mjs` 是打包版的真键鼠试玩
  - [x] 已打包 dist/peru.html 并更新《喙湾》网页（slug f1a3f43a-d96b-4d3f-8f27-658166edb706）
  - [ ] 推送：等用户重新登录 GitHub
  - [ ] 等用户试玩反馈。已知短处：高原、沙漠偏难；梯田田面单调；盐田边沿近看偏硬；店名重复；冷启动顿一下；出现过一次原因不明的页面崩溃。没测过：声音听感、核显、手机、手柄、长时间真人游玩
  - [x] 主程序 src/peru/main.js（模块清单 modules.js，缺的模块自动跳过）、玩家 player.js、天气与季节 weather.js、生存核心 survive.js、采集/合成/建造 items.js + items_def.js、界面与手记 ui*.js。页面 `peru.html`；测试 `MOD=items,survive,ui bash dev/g.sh 前缀 "表达式"…`（shots/g/），生存数值 `bash dev/psurv.sh`
  - [x] 整合、回归、性能、独立评审、更新网页
  - 主角已改成秘鲁鹈鹕繁殖羽（src/pelican.js 的 THAGUS 配色；`G.close(距离,角度,高)` 拍特写）。普诺村已抬出湖面（terrain.mjs 尾部）；`node dev/ppuno.mjs` 查被淹的房子
  - 整帧耗时用 `G.perf()`；打包 `node dev/buildperu.mjs` → dist/peru.html（四个玩法模块文件齐了才能打）

---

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
- 未验证：真人听音效、真实手柄、claude.ai 沙盒内的鼠标锁定与照片下载（只用模拟接口测过）、手机实机。网页声明了 downloads 能力。已知小瑕疵：贴海底时草叶会挡前景；雷暴时近处海水仍偏青绿。

## 进度补充（五）：进化版（2026-12-23 起）

**用户反馈（原话要点）**：添加用于截图的快捷键，用于记录；所有的建筑物都是可进出的，可在其中设置更多的任务；增加多种交通工具，比如轨道交通、飞机、摩托；增加生物多样性，增加人类、机器人；鹈鹕从出生开始有比人类更弱的学习能力，也面临更多生存危机，当前版本没有危机；初心是「让它在一个世界中不断进化，学习，最终能达到人类甚至机器人的水平」。

**设计与模块契约**：`docs/EVOLUTION.md`（先读）。成长七阶段：蛋→雏鸟→幼鸟→成鸟→识字的鸟→比肩人类→机羽。

**已完成并验证**
- `evo.js` 学习/遗忘/睡觉记牢/本能/换代；`ui_evo.js`（J 键页面、抬头显示、死亡页）；`evo_gear.js`；`snap.js`（K 键截图 + 跑图记录）
- `nest.js`（巢、苇丛、蛋壳内部、影子、小猎物）、`pelnpc.js`（真鹈鹕模样的配角）、`chapters.js`（e0 壳 / e1 张嘴 / e2 影子 / e3 说明书 / e4 海峡，接回原主线 m1）
- 标题页「新游戏」可选：从一枚蛋开始 / 直接做成鸟

**四个模块已完成并整合**：室内（363 栋可进、18 件委托）、交通（环湾轻轨、浮岛机场、三种飞机、热气球、新摩托、缆车）、人类与机器人（12 种人、8 种机器人、13 位有名居民）、野生动物与危机（13 种动物、11 种危机）。接口见 `docs/notes/{interiors,transit,people,society,fauna}.md`。
**故事 e0–e8 已写完**：`chapters.js`（幼年）、`chapters2.js`（成年）。自动游玩：`node dev/autoplay.mjs e5 [检查点]`。
**整合后已跑**：regress 14 项全过；mtest a/b/c（m3–m8）全过；perf q2 六场景 5.4–9.1 ms；phystest 正常。

**评审与更新已完成（2026-12-23）**：三位独立评审试玩并修了几十处；之后 regress 14 项、mtest a/b/c 在评审后的代码上全过；单文件版 2.76 MB、无外部请求。《喙湾》网页已更新，版本 `1798020568-8dfd`（downloads 能力保留）。没有未完成的任务，下一步看用户反馈。

**已知遗留**：
- 帧时间（1080p，评审同时占用显卡）：画质 2 约 9–17 ms；启动约 13–17 s，主要是编译着色器。
- 轻轨免费，没有买票环节；e5 有一个镜头字幕与人物不符（任老师说话、画面是小满）；e0 第 5、8 下后约 1.2 s 按键无反应；字幕过长会盖住“肚子”条；手机横屏载具名压到通缉图标；触屏没有换主角按钮。
- e7 取水时出现过一次按 W 约 7 s 不动，未复现，原因不明。
- race2、race3 只验证过能跑完，难度没有真人确认；公务机降落偏难。

**从没验证过**：不间断的全程通关、真人手感、声音听感、手机真机、手柄、claude.ai 页面里的指针锁定与截图下载。
