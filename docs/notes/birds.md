# birds 模块笔记（进行中）
架构：一个 THREE.BatchedMesh（全物种×3 LOD 的几何都在里面，WEBGL_multi_draw → 主画面 1 次绘制 + 阴影 1 次），一个超级材质（顶点属性 aB.w=材质种类），24 根骨的姿态 + 调色板 + 参数存在一张 DataTexture（每鸟一行）。
- src/game/birds_geo.js 几何搭建器（躯干+颈是一条 YZ 平面曲线放样；surf(t,a) 取体表点，t∈[0,1] 躯干、(1,2] 颈）
- src/game/birds_spec.js 物种数据：体形、喙、涂色、衣物配件
- src/game/birds.js 运行时：姿态、LOD、材质、createPortrait
- dev/birds.html 测试页
