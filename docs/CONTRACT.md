# 《喙湾》模块契约（鹈鹕版开放世界犯罪喜剧）

一座全是鸟的热带城市。双主角：白鹈鹕**贝利**（自行车送鱼工）和褐鹈鹕**露露**（刚从鸟笼监狱出来）。警察是大鹅，帮派是海鸥，大亨是伯劳，市民是鸭、火烈鸟、鸽子、鹭、鹮、鹦鹉、企鹅游客。货币是鱼币。
玩家能走、跑、游、**飞**、骑车、偷车开车开船开直升机；独有机制是**喉囊**：吞下东西当弹药吐出来，还能从空中投"白弹"。通缉用"鹅掌"1–5 级。
原创 IP：不要使用任何现实游戏/公司/人物的名字、标志、音乐、地图。
观感目标：写实渲染、湿热的亚热带光线、霓虹黄昏，细节密度高；不是低多边形卡通。

## 技术
- three.js r188 原生 ES 模块（`import * as THREE from 'three'`，`three/addons/...`），WebGL2，**全部程序化**：无外链图片/模型/字体/音频。最终打成单 HTML。
- 渲染管线（主程序负责）：HalfFloat MSAA×4 → AO+动态模糊 → 景深 → 泛光 → AgX。材质输出线性 HDR，不做色调映射；自写 ShaderMaterial 需自己调 `applyAtmos`。禁止 scene.fog、禁止额外真实灯光（主程序统一管理）。
- **所有内置材质必须过 `atmosphere(mat, hook?, key)`**（src/common.js，先读它）。它除了空气透视，还自动加上：夜间街灯照明（U.tCity 俯视光照图）、远处楼影（U.tShade）。hook 不同的材质必须给不同 key。
- 共享 uniform `U`：uTime uSunDir uSunColor uSkyZenith uSkyHorizon uNight(0昼1夜) uWind uWet(路面湿度0..1) uRain(雨强0..1) 等。夜间自发光 = emissive × uNight（emissive 强度线性 HDR：窗 0.5–2，霓虹 4–10，车灯 10–30）。
- 坐标：米，+X 东，+Z 南，Y 上，海面 0，城市地面 2.2，街区/人行道 2.35。yaw：前进 = (sin yaw, cos yaw)，模型一律 **+Z 朝前、+X 是自身左侧**、原点在脚底/轮底中心。
- 世界数据全在 `src/game/map.js` 的 `createMap()`（路网、街区、建筑、道具、停车位、碰撞、查询函数），先读它；`node dev/maptest.mjs` 会生成 shots/map.html 俯视图。map.js/common.js/main.js/physics.js/player.js 归主程序，其他人只读；需要改动写在 docs/notes/<你的模块>.md 里。
- 预算（1080p、RTX 4060 级 60fps，且要留给鹈鹕主角 5ms）：城市全部（建筑+地面+道具+植被）可视内 ≤ 250 次绘制、≤ 2.5M 三角；车辆和行人合计 ≤ 150 次绘制、≤ 1.2M 三角。大量重复物用 InstancedMesh 并**按约 120–200 m 的区块切分**以便视锥剔除（computeBoundingSphere 要正确）；远处换低模/隐藏小物件。构建 CPU 时间每模块 ≤ 1.2 s。`quality` 0/1/2 要真的降档。每帧 update 不分配对象。

## 规矩
- **不要读取 pelican-limit 目录之外的任何项目文件**（用户明令禁止参考上级文件夹里的已有作品），也不要看 git 远端的 main 分支。
- 只写自己负责的文件 + `dev/<模块>.html` 测试页 + `shots/<模块>-*.jpg` + `docs/notes/<模块>.md`（记录接口、已做、未做、已知问题，**边做边写**：会话随时可能中断，下一个人要能接上）。
- **每完成一个能跑的阶段就存一次**：`node dev/save.mjs "说明" 文件1 文件2 ...`（只提交这些文件并推送，自带锁重试）。先做出全功能的粗版存一次，再打磨。
- 开发服务器已在 http://127.0.0.1:5178 运行（根 = pelican-limit），不要启停。截图：`node dev/shot.mjs dev/xxx.html shots/xxx "表达式0" "表达式1" --size=1280x720`（页面设 window.__ready=true；importmap 抄 dev/game-template.html，它带天空、环境光、后期）。用 Read 看图，自己挑毛病，至少改 4 轮，近中远、昼、黄昏、夜都看。`python dev/sheet.py out.jpg 列数 图1 图2…` 可拼图。
- 单条命令控制在 1 分钟左右；同时最多开 1 个 Chrome（别人在共用显卡）；只停自己启动的进程。
- 代码风格与现有文件一致：紧凑、中文注释只写"为什么"。

## 模块接口
- `src/game/buildings.js`  `createBuildings({map, renderer, quality}) -> { group, update(dt, camera), heightAt?, neon:[{x,y,z,r,g,b,radius}] }`
- `src/game/ground.js`     `createGround({map, renderer, quality}) -> { group, update(dt, camera, focus), lights:[{x,y,z,r,g,b,radius}] }`（地面、路、岸、桥、沙滩、全部 map.props、草木、港口、栈桥、摩天轮；红绿灯状态用 map.signal(node, axis, t)，t 取 update 里的 `ground.time`）；`ground.breakProp(i, vx, vz)` 撞飞小道具，`ground.nearProps(x,z,r)` 
- `src/game/vehicles.js`   `createVehicles({quality, scene}) -> { SPECS, make(type, {color, seed}) -> V }`；V = { group, type, spec, update(state, dt), setLod(0|1|2), dispose() }
- `src/game/birds.js`      `createBirds({scene, quality, cap}) -> { SPECIES, spawn(species, seed, opt) -> id, set(id, state), remove(id), update(dt, camera), headPos(id, out) }`
- `src/game/pelbody.js`    主角身体（在 src/pelican.js 基础上扩展的步行/飞行/游泳/坐姿 + 褐鹈鹕配色）
- `src/game/ai.js`         交通、行人、大鹅警察、海鸥帮
- `src/game/sound.js`      电台、引擎、警笛、环境、叫声
- `src/game/ui.js`         标题、HUD、小地图、大地图、手机、对话字幕、菜单
- `src/game/missions.js`   任务与支线
