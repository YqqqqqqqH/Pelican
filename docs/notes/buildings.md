# buildings 模块笔记
**接口** `createBuildings({map, renderer, quality}) -> { group, update(dt, camera), neon:[{x,y,z,r,g,b,radius}], colliders:[{x,z,hx,hz,rot,y0,y1}], setHour(h), atlas, materials }`
- `neon` 交给 `city.setLights([...路灯, ...neon])`。
- `colliders`：屋顶以上的塔冠/鼓座/退台（map.js 的盒子只到 b.h），主程序建议逐个 `map.addCollider(c.x,c.z,c.hx,c.hz,c.rot,c.y0,c.y1,'building')`，否则玩家会穿过塔冠。
- `setHour(0..24)`：换算各类窗的亮灯率（作息），每帧或每分钟调都行；不调默认 20.5 点。夜间亮度另由 U.uNight 控制。

**文件**：buildings.js 组装/分块/作息；buildings_geo.js 几何缓冲与画笔 Pen；buildings_mat.js 三种材质（立面/构件/招牌）+ 每栋立面参数记录 record()；buildings_atlas.js 4096² 招牌图集（店招、楼名、壁画、广告、竖招）；buildings_parts.js 屋顶设备、阳台、雨棚；buildings_styles.js 每种风格一个函数。
测试页 dev/buildings.html：`S.at(楼id, 距离, 高, 侧移, fov, 看向高度)`、`S.time(h)`、`S.stat()`（只算建筑增量）。

## 进度
- [x] 全风格粗版能跑
