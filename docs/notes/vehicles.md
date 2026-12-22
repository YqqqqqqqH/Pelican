# vehicles 模块笔记
文件：`src/game/vehicles.js`（材质/状态/LOD/池）、`vehicles_kit.js`（顶点收集器、车轮、图集）、`vehicles_body.js`（车身与座舱曲面）、`vehicles_cars.js`（16 种车参数+细节）、`vehicles_misc.js`（踏板车/船/直升机）。
测试：`dev/vehicles.html`（S.one / S.show / S.cam / S.st），`node dev/vehtest.mjs`（三角数、NaN、耗时）。
## 接口
- `createVehicles({quality, scene}) -> { SPECS, make(type,{color,color2,seed,lod}), warm(types?), *warmSteps(types?), info(), texture }`；几何惰性构建（每型 20–60 ms），加载时请 `for (const _ of VH.warmSteps()) await 下一帧`。
- V：`group, body(侧倾俯仰子组，驾驶员挂这里), type, spec, update(state,dt), setLod(0|1|2), setColor(hex), dispose()`（dispose 回收到池，下次 make 复用）。
- state 除契约字段外还认：`ind`（转向灯 1左 -1右 2双闪）、`air`（离地 0..1，淡出地面影；不给则按竖直速度猜）。lights 缺省 = 夜里自动开。
- SPEC 额外字段：open、wheels[{x,y,z,r,w}]、siren、colors、grips/pedals（踏板车）、draft（船吃水）、rotorR、spot（警用直升机探照灯）。
## 进度
- [x] 粗版：22 种全部可用
