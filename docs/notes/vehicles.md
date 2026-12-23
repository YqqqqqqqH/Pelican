# vehicles 模块笔记
文件：`src/game/vehicles.js`（材质/状态/LOD/池）、`vehicles_kit.js`（顶点收集器、车轮、图集）、`vehicles_body.js`（车身与座舱曲面）、`vehicles_cars.js`（16 种车参数+细节）、`vehicles_misc.js`（踏板车/船/直升机）。
测试：`dev/vehicles.html`（S.one / S.show / S.cam / S.st），`node dev/vehtest.mjs`（三角数、NaN、耗时）。
## 接口
- `createVehicles({quality, scene}) -> { SPECS, make(type,{color,color2,seed,lod}), warm(types?), *warmSteps(types?), info(), texture }`；几何惰性构建（每型 20–60 ms），加载时请 `for (const _ of VH.warmSteps()) await 下一帧`。
- V：`group, body(侧倾俯仰子组，驾驶员挂这里), type, spec, update(state,dt), setLod(0|1|2), setColor(hex), dispose()`（dispose 回收到池，下次 make 复用）。
- state 除契约字段外还认：`ind`（转向灯 1左 -1右 2双闪）、`air`（离地 0..1，淡出地面影；不给则按竖直速度猜）。lights 缺省 = 夜里自动开。
- SPEC 额外字段：open、wheels[{x,y,z,r,w}]、siren、colors、grips/pedals（踏板车）、draft（船吃水）、rotorR、spot（警用直升机探照灯）。
- 新增车型见 `vehicles_air.js`（class plane/balloon）与 `vehicles_bikes.js`（class bike；jetski 为 boat），操作与物理见 transit.md。飞机 state 认 `ha`（Float32Array 6：副翼左右、升降、方向、襟翼、起落架收起）；LOD：飞机远距 900 m 才消失，其余同车。
## 进度
- [x] 粗版：22 种全部可用
- [x] 打磨：城市倒影（漆面/玻璃按反射方向补楼影、夜窗、霓虹；仅 uCityOn=1）、地面接触影+车灯光斑+刹车红光+警灯光斑（一张贴地四边形）、损坏（凹陷+焦黑+划痕+玻璃裂纹）、LOD1、低画质去清漆。
## 实现要点
- 顶点属性：aCol(rgb=√线性色, a=透明度)、aMat(粗糙, 金属, 清漆, 漆色遮罩 1主/.5副)、aPrt(部件号, 发光通道, 可凹陷, 1旋翼模糊盘/2车厢夜灯)。部件号/发光通道表见 vehicles_kit.js 的 PT/EM。
- 车身 = 平面超椭圆轮廓(θ) × 高度外形；加新车只需在 CARS 里写一份参数（S 肩线、H 顶面中线、B 底边、ps/pf/pr 侧前后外形、C 座舱）。贴曲面的东西用 bd.patch/side/decal/door。
- 贴花：放在漆面上用 'paint'/'paint2' 材质 + uv，图集透明处露出漆色。
## 性能（本机，1920x1080，q=2；S.gpu(120)；绘制数含阴影，并含测试页替身鸟每只最多 10 次）
- 每车 LOD0：主通道 4 次绘制（踏板 3，船/直升机 2）+ 阴影 2；8k–37k 三角。LOD1：2 次 + 阴影 1（quality<2 无阴影）；0.8k–3.2k 三角。
- 40 辆夜间街面视角，22 m 内 LOD0（3 辆）：+95 次绘制、+28 万三角，3.5 → 4.0 ms/帧（约 +0.5 ms）。
- 40 辆夜间 60 m 高俯视，45 m 内 LOD0（15 辆）：+162 次绘制、+73 万三角，2.76 → 3.56 ms/帧（约 +0.8 ms）。
- 全部 22 种 × 2 级几何在 node 里共约 0.83–1.2 s（逐型惰性）。
## 主程序注意
- 预算 150 次绘制内：建议 LOD0 只给 ~22 m 内且最多 8 辆，120–180 m 外 LOD2。
- 驾驶员挂到 V.body（跟着侧倾），屁股放 spec.seats[0]；踏板车把手 spec.grips、踏脚 spec.pedals。
- 真正照亮环境的车灯/警灯请用 U.uDyn（玩家车、附近警车），本模块只画贴地光斑。
- update 必须每帧调用（转向/警灯/方向盘有平滑）；LOD2 的可以不调。
- shots/ 被 .gitignore 忽略，截图只在本地 shots/vehicles-*.jpg。
## 已知问题
- 贴地光斑是平面，跨路沿/坡顶会被遮掉一截；船没有尾迹（归水面特效）。
- LOD1 车窗不透明、看不到驾驶员；阴影里不体现车轮转向与凹陷。
- 公交近门侧只画了门缝，车门不能开；所有车门都不能开。
