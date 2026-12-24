# 模块契约（秘鲁版，src/peru/）

坐标：米，+X 东，+Z 南，Y 上，海平面 0，朝向 yaw 前方 = (sin, cos)。世界 x∈[-4800,4800] z∈[-3150,3150]，海拔 -41…1247。
three r188，原生 ES 模块，无外部资源，一切程序化生成。全部内置材质必须过 `atmosphere(mat, hook, key)`（src/common.js），否则没有雾、楼影、山影、夜灯。自写 ShaderMaterial 拼 GLSL_ATMOS + GLSL_CITY 且 uniforms 用 `...U`。

## 已有（不要改；要改先在回报里说明）
- `world.js` `createWorld(data)` → world：`heightAt(x,z)` 精确地面；`coarse`（无岩石细节）；`slopeAt`；`cover.{flow,ice,green,forest,sand,field,red,town}(x,z)`→0..1；`roadAt(x,z)`→{e,d(<0 在路上),y,t}（返回共享对象，用完即抄）；`edges[]`{a,b,kind,half,dx,dz,len,yaw,y0,y1,name,bridge,drive}；`nodes[]`{x,z,y,edges[]}；`lots` `fields` `blocks`（{t 镇, d 区, P:[[x,z]]}）；`buildings[]` `buildingsIn(x0,z0,x1,z1)` `buildingAt`；`fresh(x,z)`→{y 水面,id,river,fx,fz}（-999 无）；`sea`；`biomeAt` `districtAt` `NAME` `climate(x,z,y,hour)`；`addCollider(x,z,hx,hz,rot,y0,y1,kind,ref)`→c，`removeCollider(c)`；`ray collide ground near hits path nearestEdge`；`towns lakes rivers isles`。
- 道路 kind：ave 大道 / st 街 / lane 巷 / stair 台阶 / hw 公路 / rd 县道 / dirt 土路 / track 田埂 / plank 木栈道。half = 路面半宽（不含人行道）。镇内 ave/st/lane 两侧各 1.7 m 人行道（world.ground 已按 +0.15 处理）。边的 y0→y1 是路面高；地形已在路下压低约 0.12 m。
- `lots.js` 建筑体量 b：{id,town,district,P 占地多边形(已退线),sg,fi 主临街边序号,ux,uz 沿街向,nx,nz 外法线,x,z,w,d,rot,y 首层地面,base 基脚底,floors,fh 层高,h,top 檐口,roof flat|gable|hip,rise 屋面升高,style,seed,vacant 空地,inner 不临街,shop,door{x,z,y,nx,nz,w,t}}。**渲染必须与它一致**（墙在 P 上，坡屋顶高度用 `roofY(b,x,z)`；阳台、檐口、招牌可外挑 ≤1.4 m）。地形坡上 base 到 y 之间是基座/挡墙。
- `stream.js` `createStream({group,levels,budget})`：分块加载。各级格边长须整数倍。`rebuild(x,z)` 重建一格。
- `terrain.js` `createTerrain`；`terrain.tex.{A,N}` 16 层地貌贴图数组（见 terra_tex.js 的 TL/TT）可复用。
- `shade.js`：`shade.srcs.push((x0,z0,x1,z1)=>[{x,y,z,r,g,b,radius}])` 登记夜灯；`shade.blockers.push((x0,z0,x1,z1,push)=>push(poly,yTop))` 登记额外遮挡（棚、大树冠、遗迹墙）。建筑本体已自动计入。
- `water.js` 海河湖；`mood.js` 各地空气。
- `src/game/*` 是旧版玩法与模型库，可 import 复用，不要改（旧版页面还在用）。

## 每个渲染模块的形状
```js
export function createX({ world, renderer, scene, quality, terrain, shade, sky, water }) → { group, update(dt, camera, pos), flush(x,z) /*同步建好该处，截图与传送用*/, ... }
export const preview = ctx => createX(ctx);   // 预览页用
```
- 自己把 group 加进 scene。碰撞体在格子建好时 addCollider、撤掉时 removeCollider（用 stream 的 onDrop 或在 object.userData 记）。大量远处物体不要一次注册。
- 确定性：同一 seed 永远同一结果（`rng` 来自 common.js）。不用 Math.random 决定外形。

## 性能预算（RTX 4060 Laptop，1440p 级；整帧 ≤ 14 ms）
地形+水+天空已用约 5 ms。每个渲染模块：GPU ≤ 2 ms、CPU ≤ 1.2 ms/帧、draw call ≤ 120、单格构建一次不超过 3 ms（用 generator 切片）、三角形可见 ≤ 1.5M。quality 0/1 要能降。阴影贴图只覆盖镜头前 14–54 m，远处阴影靠 shade。

## 预览与检查
服务器已在 5178 端口跑着，不要另起。截图：
`MOD=模块文件名 bash dev/w.sh 前缀 "V.at(x,离地高,z,yaw,pitch,小时)" …` → shots/w/前缀.jpg（每张另有 前缀-N.png）。前缀用自己的模块名开头。`V.perf()` 返回平均帧毫秒；`V.at` 返回三角形与格数。用 Read 看图。多个模块用逗号：MOD=roads,urban。浏览器全机最多同时两个，工具会自动排队；一次多拍几个角度，别反复起。
node 里也能建 world：见 dev/pworld.mjs。
常用机位（x,z）：老城 -1950,-520；Miraflores -2560,-200；Barranco -2500,200；拉维多利亚 -2100,120；棚户坡 -1400,-650；渔港 -2520,580；Huanchaco -2360,-2060；Chan Chan 见 world.town.chanchan；Lunahuana -900,640；绿洲 -1560,2100；Pisac 1150,-900；Ollantaytambo 1400,-1650；Puno 1130,2060；马丘比丘/浮岛/长屋见 world.town.{machu,uros,maloca}；Belén 4000,-420。

## 写法
中文注释，只写不明显的事。代码紧凑但可读。模块可拆多个文件，文件名以模块名开头。只写自己名下的文件；不提交 git。资料在 docs/peru/{ARCH,ECO,LIFE}.md，按章节号挑着读，不要整篇读进来。


# 玩法模块契约（src/peru/main.js 装配）

`main.js` 建好 g，按 `modules.js` 的顺序 `g[id] = await make(g)`。模块形状（都可选）：
`init()` 全部模块建好后；`step(dt,I)` 逻辑步（暂停时不跑，睡觉时 g.hourRate=14 只是钟快）；`update(dt,camera,pos)` 渲染步；`flush(x,z)` 传送后同步就位；`use()` 按 F，处理了返回 true；`hint()`→{k:'F',t:'做什么'}；`save()/load(d)`。
已有：g.{scene,camera,renderer,quality,world,terrain,shade,water,ocean,sky,mood,weather,phys,eff,fx,player,cam,I,snap,items,survive,ui,hour,day,money,vehicles,lamps,flash,on,emit,addMoney,goto,save}。先读 main.js、survive.js、items.js 的对外部分。

## 谁要提供什么（别人会用 `?.` 调）
- people（people*.js，createPeople）：`list[]` 近处实例化的人 {x,y,z,yaw,h,role,district,gone}；`hit(x,y,z,r,dmg,kind,dx,dz)`→被打中的对象或 null（kind: peck/poop/throw/veh/bite）；`fireAt(x,z)`→0..1 炊火暖度；`use/hint`（换东西、乞食、听故事）；`wanted` 0..3 巡警火气，`wantedAdd(n)`；emit('say',{ped,text})；第一次撞见风俗 `g.survive.note('custom',key,一句短话)`。
- fauna（fauna*.js，createFauna）：`list[]`；`hit(...)` 同上；`threat()`→0..1 正被盯上的程度（>.35 会惊醒玩家）；`huddle(x,z)`→0..1 挤进群里取暖；`flock(x,z)`→附近同类鸟数；`catchFish(x,y,z,r)`→捕到鱼的物品 id 或 null（可见鱼群；水面以下也行）；`anger(kind,x,z)`；第一次看清物种 `g.survive.note('species',key,一句短话)`；伤玩家用 `g.player.hurt(d,src,nx,nz)`，附带 `g.survive.ail('cut'|'infect'|'spine'|'worm'…,v)`；偷窝、毁建筑用 `g.items.hitBuild(b,d,'原因')`，被火塘（g.items.near 里 plan.fire && on）与易拉罐绳（plan.scare，半径 plan.r）吓退。
- garage（garage.js，createGarage）：玩家能开的车船；`g.vehicles` 里的对象由 g.phys 推进；进出用 player.enter/exit（见 src/game/garage.js 与 player.js）。
- traffic（traffic*.js，createTraffic）：路上与水上的交通、火车、停靠点；`hit(...)` 同上；按 world.path/edges 行驶，按地区换车型与密度。
- interiors（interiors*.js，createInteriors）：所有 b.door 都能进；室内放在 y>5000；`near()`、`peck()`、`doorPos()`（存档用门口坐标）；world.room 设法见 world.js；玩家 g.inside。
- sound（sound*.js，createSound）：全部 WebAudio 合成；`ui(name)`（open close ok move note craft）；`setVol(主,乐)`；`setHidden(b)`；按地区、天气、昼夜混环境声；听事件总线。

## 事件
splash plunge land landfly takeoff bonk hurt dead gameover reborn crash eat ate drink gulp spit pick fish peck peckhit throwhit poop splat craft plan ghost built ruined stolen note ill healed crisis{id,c,on} weather{type,zone} thunder day hour district sleep wake money say hint start saved pause。

## 检查
`MOD=people,items,survive bash dev/g.sh 前缀 "G.look(x,z,yaw,{h:小时,cy:镜头yaw,cp:俯仰,n:帧数})" "(G.run(秒),…)"` → shots/g/前缀.jpg。G.run 只跑逻辑；拍图前再 `G.frame(.016)` 几次。不带 MOD 装全部。每条表达式只留必要的，一次命令控制在一分钟左右；整机最多两个浏览器，会自动排队。
语气：世界不解释自己。手记和对白短、具体、有地方味，不出现数值、任务、箭头、出戏的玩笑。
