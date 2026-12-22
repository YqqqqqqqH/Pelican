# birds 模块笔记（全部接口完成，已打磨 5 轮）
架构：一个 THREE.BatchedMesh（18 物种 × 3 LOD 的几何都在里面，multi_draw → 主画面 1 次绘制 + 阴影 1 次），一个超级材质（顶点属性 aB.w=材质种类 K），24 根骨姿态 + 8 色调色板 + 参数存一张 DataTexture（每鸟一行，WID=84 纹素）。没按契约建议用 InstancedMesh，是因为物种×LOD 会拆成几十次绘制。
- `src/game/birds_geo.js` 几何搭建器 Geo + makeRig（归一到 height、枢轴、surf(t,a) 体表取点：t∈[0,1] 躯干、(1,2] 颈；a=π/2 背、-π/2 胸腹）+ buildBird(L)
- `src/game/birds_spec.js` 物种：shape 体形、paint 涂色、acc 配件（g=互斥组, p=权重, none=都不戴的权重, bit, cov=衣服遮住的羽毛范围 [t0,t1,前襟半角]）、pal 调色板
- `src/game/birds_mat.js` 着色器（主材质/阴影/头像三用）
- `src/game/birds.js` 姿态、LOD、createBirds、createPortrait
- `dev/birds.html`：LINE TRIO ONE FACE ACT STRIP CROWD PORT VAR（见文件注释）

## 接口
createBirds({scene, quality, cap=140}) → { SPECIES, spawn(species, seed, opt)→id（满了返回 -1）, set(id, state), remove(id), update(dt, camera), headPos(id, out), info(id)（内部对象，只读用）, count, lodBias（>1 更早换低模）, mesh }
- SPECIES[k] = { name, height, radius, walk, run, fly, role:'civ'|'cop'|'swat'|'gang'|'boss', … }
- opt 可带 state 的任意字段 + scale、mask（配件位）、carry
- state 见 CONTRACT/任务书，另加：`drive:true, steer:-1..1`（sit 时翅膀扶方向盘）。speed 只驱动步态，位置由调用方推进；idle/walk/run/phone/umbrella 的腿都按 speed 走，gait 只决定上半身；fight/cower/arrest/cheer 在 speed>0.15 时也会迈步
- 原点约定：站立类 y=脚底；sit 的 y=座面；swim 的 y=水面；ragdoll 的 y=地面（speed 高=翻滚，低=侧躺）；fly 的 y≈脚底，身体中心约高 0.6×height
- dance 全体按 U.uTime 120BPM 对拍，4 种舞步由 seed 定
createPortrait(species, seed, size, {bg, sick, talk}) → canvas（独立小渲染器，有缓存；18 张共约 0.84 s，请在加载时或空闲时分批生成）。同 species+seed 的外观与 spawn 一致。

## 性能（dev/birds.html，1920×1080，S.gpu 含 finish）
| 场景 | 绘制 | 三角（含阴影/后期） | 帧 |
|---|---|---|---|
| 空场景 | 16 | 31 | 2.18 ms |
| 140 只混合动作 q2 | 18 | 70 万 | 3.83 ms |
| 40 只贴近镜头 q2 | 18 | 51 万 | 4.75 ms |
CPU update 140 只 ≈0.26 ms；构建约 240 ms；几何显存约 25 MB。q0 39 万三角、q1 60 万（同一人群；帧时测时显卡有别人在用，不可比）。

## 已知问题 / 未做
- 近模每物种 1.5–2.3 万三角，超过任务书的 0.6–1.4 万：里面含互斥配件和收起/张开两套翼，未选中的在顶点着色器里退化，不产生像素，但计入三角数。中模 2–3.6k、远模 0.45–0.9k，同因偏高。
- 收翼↔张翼是两套网格切换，慢放能看出一帧跳变
- 远模张翼只有两片；跳舞/打斗时手翼偏硬；伯劳眼罩边缘有羽片锯齿；鹈鹕帽子会压到冠羽
- 理羽/抖身只在 idle 且没说话、没给 lookYaw/lookPitch 时发生（对话时给视线即可避免）
- 布料会随 fear 炸毛轻微穿插
- 只在平地测试页上验过，没有放进真实街景、雨天（uWet）和 ai.js 驱动里看
