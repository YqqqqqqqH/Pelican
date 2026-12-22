# 离地速度 —— 模块契约

作品：一只白鹈鹕（写实比例、约 1.5m 高、翼展近 3m）骑着按它身材定做的小单车，绕一座海岛公路骑行；沿下坡冲刺，
展翼后升力追平体重，在断崖飞过 140m 的海湾，途中把喙伸进海里捞鱼，再落回对岸。
目标是单页实时 3D 能达到的最高完成度：写实、有体积感和材质细节、物理可信；不是低多边形卡通风。
光线：默认傍晚前的低角度暖阳（仰角约 22°）、深蓝海、通透空气；时间可从黎明调到星夜。

技术：three.js r188（`import * as THREE from 'three'`，可用 `three/addons/...`）、WebGL2、原生 ES 模块、无图片/模型/字体外链，全部程序化。
目标机器：1080p 60fps（RTX 4060 级）；quality=0 时要能在核显跑。渲染器由主程序创建：
  antialias:false、输出到 HalfFloat MSAA 渲染目标，线性 HDR，后期统一做 AgX 色调映射/bloom/景深。所以**材质里不要自己做色调映射**，
  自写 ShaderMaterial 必须输出线性 HDR 颜色（不要 include colorspace_fragment/tonemapping_fragment），并自行调用 applyAtmos。
主光：一盏跟随骑手的 DirectionalLight（PCF 阴影，覆盖骑手周围约 28m），强度=uSunColor；环境光来自 scene.environment（天空 PMREM）。
必须先读：src/common.js（U 共享 uniform、atmosphere(mat,hook,key)、BIKE 尺寸、噪声）、src/track.js（赛道）。这两个文件只读，不许改。
所有内置材质都要经过 `atmosphere()`。禁止 scene.fog。每个模块只写自己负责的文件（和自己的 dev/<模块>.html 测试页、shots/<模块>-*.png）。
**不要读取 pelican-limit 目录之外的任何项目文件，也不要参考上级目录里的已有作品。**

工具：开发服务器已在 http://127.0.0.1:5178 运行（根 = pelican-limit）。截图：
  `node dev/shot.mjs dev/xxx.html shots/xxx "表达式0" "表达式1" --size=1280x720`（页面要设 window.__ready=true；importmap 抄 dev/template.html）
测试页里请用同样的管线：渲染到 HalfFloat MSAA RT 或直接用 renderer.toneMapping=THREE.AgXToneMapping 观察，曝光 1。
必须自己多次截图、用 Read 看图、挑毛病、改到真正好看为止（至少 5 轮），从近景、中景、远景看。不留控制台错误。

## 模块接口
- src/bike.js    `createBike({quality}) -> { group, update(state, dt), anchors }`
- src/terrain.js `createTerrain({track, quality, renderer}) -> { group, heightAt(x,z), update(dt, camera, riderPos) }`
- src/sky.js     `createSky({renderer, scene, quality}) -> { group, sun:THREE.DirectionalLight, setTime(hours), get time, update(dt, camera, focus:Vector3), envDirty }`
- src/ocean.js   `createOcean({renderer, scene, track, terrain?, quality}) -> { group, heightAt(x,z), normalAt(x,z,out), update(dt, camera, riderPos), disturb(x,z,strength,radius) }`
- src/fx.js      `createFX({scene, track, ocean, terrain, quality}) -> { group, spray(pos,vel,n,opts), dust(pos,vel,n), drip(pos,vel), feather(pos,vel), update(dt,camera,rider), fish }`
- src/audio.js   `createAudio() -> { start(), setMuted(b), update(state, dt), event(name, params) }`
