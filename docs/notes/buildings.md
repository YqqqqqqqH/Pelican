# buildings 模块笔记
**接口** `createBuildings({map, renderer, quality}) -> { group, update(dt, camera), neon:[{x,y,z,r,g,b,radius}], colliders:[{x,z,hx,hz,rot,y0,y1}], setHour(h), atlas, materials }`
- `neon` 交给 `city.setLights([...路灯, ...neon])`。
- `colliders`：屋顶以上的塔冠/鼓座/退台（map.js 的盒子只到 b.h），主程序建议逐个 `map.addCollider(c.x,c.z,c.hx,c.hz,c.rot,c.y0,c.y1,'building')`，否则玩家会穿过塔冠。
- `setHour(0..24)`：换算各类窗的亮灯率（作息），每帧或每分钟调都行；不调默认 20.5 点。夜间亮度另由 U.uNight 控制。

**文件**：buildings.js 组装/分块/作息；buildings_geo.js 几何缓冲与画笔 Pen；buildings_mat.js 三种材质（立面/构件/招牌）+ 每栋立面参数记录 record()；buildings_atlas.js 4096² 招牌图集（店招、楼名、壁画、广告、竖招）；buildings_parts.js 屋顶设备、阳台、雨棚；buildings_styles.js 每种风格一个函数。
测试页 dev/buildings.html：`S.at(楼id, 距离, 高, 侧移, fov, 看向高度)`、`S.time(h)`、`S.stat()`（只算建筑增量）。

截图：`sh dev/bshot.sh 前缀 "表达式"…` → shots/buildings-前缀.jpg（两列拼图）。`S.nan()` 查主缓冲有没有 NaN。

## 已做
全部 363 栋、17 种风格；店招 76 家 + 楼名 + 竖招 + 4 条壁画 + 6 块广告；背巷门窗/消防梯；室内映射（住宅、店铺货架与橱窗、大堂）；逐窗作息亮灯（远处按 2^n 合并，防闪）；解析眉板日影；反射里的假天际线；屋顶；航空灯；q0 关假室内并用 2048 图集，小构件淡出距离 110/140/180 m。
指定店名落位：贝利的家、老柴修车铺（离 sites 最近的联排）、换羽时装（百货正面）、湿脚鱼铺（大棚正面）、三号冷库。

## 性能（1920×1080，本机，S.stat() 为建筑增量，含阴影；S.gpu() 为整帧，含天空与后期）
构建 CPU 约 0.43 s（不含贴图上传）。
| 视角 | 绘制 | 三角 | 整帧 q2 | 
|---|---|---|---|
| 60 m 俯瞰市中心 | 72 | 63 万 | 5.0–7.8 ms（该视角每次都是页面第一个测的，含预热，偏高） |
| 200 m 俯瞰全城 | 69 | 51 万 | 3.1 ms |
| 鱼市街面 | 20 | 37 万 | 3.4 ms |
| 羽滩街面 | 38 | 46 万 | 4.1 ms |
| 不画建筑 | 0 | 0 | 2.1 ms |

## 已知问题 / 可再做
- 塔冠等超出 b.h 的部分没有碰撞，等主程序接 `colliders`（53 个）。平房屋顶是坡的，而碰撞盒是平顶 b.h，站在檐口会悬空约 1–2 m。
- 店招字体用系统中文字体（华文琥珀/新魏/行楷/隶书，缺了退回雅黑），不同机器字形不同。
- 小构件网格用抖点淡出，180 m 附近能看到轻微颗粒。
- 图集上传后画布被清掉省内存；WebGL 上下文丢失后招牌不能恢复。
- 贴墙的面（glaze、招牌）后面不要再垫实心板：立面材质有 polygonOffset，远处会被板子盖住。
