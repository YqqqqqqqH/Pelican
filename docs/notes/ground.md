# ground 模块笔记（路面、岸、桥、道具、草木）
状态：进行中。文件：src/game/ground.js（装配/更新/撞飞）、ground_tex.js（GPU 生成的贴图数组+画布图集）、ground_kit.js（几何积木+通用材质）、ground_surf.js（平面地表/沙滩/湿地材质与网格、湿路面倒影）、ground_bridge.js（桥、甲板、海堤、港口）、props_models.js（道具模型）、props_veg.js（棕榈、树、草、苇）。测试页 dev/ground.html（?sea 开海，?b 放白盒楼）。
## 思路
- 平面地表是一张网格一个材质：顶点带 kind/rect，标线、斑马线、路缘、铺装全在着色器里解析画出（不靠重叠面，不会 z-fighting）。
- 道具不按静态区块切，而是每类一到三档 InstancedMesh，相机移动时重填可见列表（视锥+距离+LOD），绘制数等于"可见的类型数"。
- 湿路面：uWet>0 时额外渲染一张低清镜像（平面 y=2.2），失败/低画质退回 tCity 拉长采样。
