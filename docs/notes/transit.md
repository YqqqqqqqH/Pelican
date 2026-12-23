# transit 模块笔记（轨道、机场、飞机、两轮、缆车、公交）
文件：`transit.js`（装配）、`transit_line.js`（线路/墩/站）、`transit_train.js`（列车/上下车/扒顶/劫车）、`transit_airport.js`（浮岛机场+自动驾驶+航班）、`transit_rides.js`（缆车、公交、飞行仪表）、`vehicles_air.js`、`vehicles_bikes.js`；物理在 `vehphys.js` 的 `plane/balloon/bike`。
## 接口
- `g.transit = { line, rail, stations, trains, posAt(s,out), nearS(x,z), LEN, eta, use, hint, update, save, load, airport, rides, ms }`
- `stations[i]`：`id name tip s x z y yaw gate plat vend foot`；`trains[i]`：`s v a state('dwell'|…) next door driver riders cars`
- `airport`：`fly(v,a,dt)` 自动驾驶（L 是降落参数），`flights`（一架定期班机）。`rides`：`cabs at ropeY nearCab nearBus`
- `g.garage.canUse(v) → null | 提示`：car/bike→drive，boat→boat，plane/heli→pilot；bicycle、kick、balloon 与乘客不限
- 车型：飞机 gullwing、billduck（水机）、swiftjet，气球 balloon；bike 类 sport cruiser dirt sidecar trike kick；jetski 属 boat
- 事件：`announce{text,x,y,z}` `raildoor{x,y,z,open}` `lift{x,y,z}` `trainjack{train}` `hopseat` `planeup{v}` `planedown{v,imp,t,wet}` `bikefall{v,how}`
## 约定
- 环线大道的边有 `mid/off/laneW`：交通走 `e.off[lane]`，比赛与剧情用 `laneW`（6.6，让对手离中线 3.3 m，避开墩子）。改小会让对手撞墩。
- 飞机空速存 `v.as`；`v.V` 是外观对象，不能覆盖。
- 操作：W/S 油门，A/D 压坡度，空格抬头，Shift 压机头。摩托按 Shift 翘头。
- `map.js` 只加了 decks/sites/moorings，没有增减 R() 调用。
## 实测（本机，无头 Chrome）
- 轨道：环线 1638.8 m，最大坡度 5.96 %；三列车各跑满 2 圈无报错；420 s 车体净空检查 0 碰撞；7 站上下车全过。
- 脚本起飞—绕圈—降落：gullwing 90.5 s 血 100，swiftjet 71 s 血 90，billduck 77 s 血 100。
- 比赛（对手跑完）：race1 37.5 s，race2 65.5 s（无交通时 62.5），race3 59 s（无交通时 60.5）。对手仍偶尔蹭墩。
- update 0.08 ms/帧，建造 117–178 ms；可见网格（未做视锥剔除，不等于绘制数）市政厅站 27、机场 29、缆车 40、市场街 41。
- 整场 q2（ms/绘制数，前→后，后者含其他人的模块）：市场街 8.6/181→7.2/231，市中心 7.5/169→8/213，羽滩黄昏 7/134→7.9/162，羽滩雨夜 8.3/158→9.1/187，岛 8.1/161→8.6/178，高空 6.5/98→5.6/134。
## 没做 / 已知问题
- 触屏没有飞机、气球专用按键（ui_touch.js 把它们当汽车）。
- swiftjet 自动降落偏重，掉 10 点血。
- 缆车、市场街附近的可见网格数超过 30，实际绘制数没有单独量。
- 只有一架 AI 班机；公交没有固定站牌，靠招手；机库、塔台只有外壳和少量陈设，没有任务。
- 大多数单项测试是把 fauna/crisis/society/interiors 换成空壳跑的；全模块一起只跑了 perf 与 regress。
