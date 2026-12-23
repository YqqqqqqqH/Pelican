# people：人类与机器人（渲染）

文件：`people.js`（实例、LOD、头像）`people_geo.js`（人体与道具）`people_bots.js`（八种机器人）`people_mat.js`（材质与贴花）`people_pose.js`（骨骼与姿态）`people_spec.js`（物种与外观抽签）。看样张：`dev/people.html`。

## 接口（与 birds.js 相同）
`createPeople({scene,quality,cap})` → `SPECIES, spawn(species,seed,opt)→id|-1, set(id,state), remove(id), update(dt,camera), headPos(id,out), info(id), count, portrait(species,seed,size,{bg})`。
- `opt`：初始 state，外加 `scale`、`carry:'net'|null`（手里的东西）、`wear:[部件]`（强制出现）、`off:[部件]`（强制去掉）。只认该物种 `HUM[k].opt` 里有的部件。
- `state` 比鸟多：`line`（鱼线长）、`expr`（机器人屏幕 0 平 1 笑 2 警觉 3 断电）、`mood`、`stand:false`（不带水桶、黑板、烤架这类落地物）。
- `doff(id)`：摘帽子，返回有没有帽子可摘。
- 物种：h_tourist fisher scientist teacher doctor ranger kid worker office poacher(role gang) chef elder；r_sweeper courier patrol builder nurse guide tutor relic。`S.human / S.robot / S.kid`。
- 动作：idle walk run phone umbrella sit swim fly ragdoll fight cower arrest cheer dance sunbathe skate read sitread work repair cook teach fish photo feed carry type sweep clip wave point medic。`drive+steer` 握方向盘。
- 原点约定同鸟：脚底；坐姿 y=座面；游泳 y=水面；倒地 y=地面。

## 做法
- 一个 BatchedMesh：主画面 1 次绘制加阴影。每人一行 float 贴图，存骨骼矩阵、配色和参数。一种人只有一份几何，帽子、胡子、道具靠部件位开关。
- 三级 LOD；大件道具在最近一级也用中级网格；9 米外阴影用最低一级。

## 实测（1600×900，headless Chrome，q2，dev/people.html）
- 48 人同屏：`update` 约 0.19 ms；整帧 3.55 ms，空场景 1.80 ms，差约 1.8 ms，超过 1 ms 目标。游戏里通常 20–30 人，单独差值抖动太大（−1.9 到 +2.3 ms），没测出可信数。
- 三角形 55 万（含阴影），绘制调用比空场景多 2 次。最初一次计时构建约 160 ms，之后给机器人加了道具，没有重测。
- 头像首次约 0.1 s 一张（20 张 2.5 s，含编译），之后走缓存。

## 已知问题
- 肩膀在手臂垂下时仍有一点折角；厨师围裙背带离领口有缝。
- 机器人断电倒地，少数部位仍会插进地面几厘米。
- 单轮、底盘式机器人没有真正的坐姿和游泳姿势。
