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
