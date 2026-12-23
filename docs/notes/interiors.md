# 室内（interiors*.js）

363 栋楼每栋都能进。门贴在真实立面上，屋子在同一 x、z、y=600 处按需生成，一次只有一层；种子固定，同一栋同一层每次一样。

## 文件
- `interiors.js` 门、天窗、进出与换层、房间物理（ground/collide/ray）、提示与按键、存档、招牌反查
- `interiors_plan.js` 房间类型 RT、楼的分类 classify、每层方案 floorDef、生成 buildFloor
- `interiors_furn.js` 家具；`interiors_kit.js` 画笔、图集、材质；`interiors_view.js` 烘焙光照、窗景、显隐；`interiors_life.js` 居民与 52 种互动；`interiors_quests.js` 18 件委托

## 接口 g.interiors
- `inside` `floor` `room` `res`（当前层数据） `landmarks{library,school,lab,factory}`（各带 `teaches`） `quests` `doors` `stats`
- `enter(b|序号, 层, {instant, at:'stairs'})` `leave({instant, roof})` `drop()` `goFloor(f)` `doorPos(b?)→[x,y,z]` `doorOf(b)` `roofOf(b)`
- `toLocal(x,z)` `toWorld(x,z)` `sees(x,y,z)` `free(房间类型,rnd,r)→{x,z,lx,lz}` `want={b,f}`（让某层出现在电梯菜单里）
- `addSpot({x,y,z,r,label,use,pri})→取消函数`，只在进楼后有效，换层自动清空
- `b.in = {kind,name,n(层数),locked?()}`
- `quests`：`list cur done start(id) cancel() target() hud()`；加委托 = 往 QUESTS 里加一行，步骤类型 find/use/talk/drop/catch/shoo/quiz/memory/order/tiles
- 事件：`inside{b,floor,kind,name}` `outside{b}` `use{kind,b,floor,spot}` `sleep{where}` `questbegin{id}` `questdone{id,b,left}` `alarm{b}` `did{id,n}`

## 改过的别人的文件（都很小）
- `post.js`：uniform `uAOk`（默认 1，进屋 .35，出门还原）。屋里已烘过遮蔽，叠两遍墙角会发黑
- `cam.js`：屋里最近机位 .7 → .45
- `buildings_styles.js`：house 记下 `b.du`（画出来的大门位置），真门对准它
- `sound.js`：室内环境声；音效 door / bell / glass

## 实测（1080p q2，全部真实模块，含 GPU；同机有别人占显卡，±2 ms）
| 场景 | 门外 ms / 绘制 | 屋里 ms / 绘制 | 该层生成 ms |
|---|---|---|---|
| 民居 | 12.1 / 245 | 9.7 / 69 | 57（开局第一次） |
| 图书馆 | 10.0 / 150 | 8.4 / 72 | 21 |
| 百货 2 层 | 16.7 / 326 | 10.8 / 69 | 25 |
| 医院 4 层 | 12.6 / 201 | 9.3 / 70 | 19 |
| 舞厅夜 | 14.6 / 250 | 11.2 / 70 | 15 |
| 监狱夜 | 13.3 / 278 | 10.8 / 63 | 22 |

update 平均 0.01–0.07 ms，尖峰 2.4 ms。初始化约 100 ms。遍历 363 栋时最慢一次生成 105 ms（只有这一次的最大值，没查是哪一栋、是不是首次）。

## 自动验证过
363 栋首层逐一进出（有提示、没被家具推开、落点正确）；948 层离线生成都有楼梯；18 件委托由脚本走完；52 种互动无报错；淡入淡出、电梯菜单、天窗、雏鸟进门、主线让路、委托状态存读、潜行被抓、偷收银台惊动店主。

## 未做 / 已知问题
- 委托是脚本传送到道具旁完成的，限时、追猫、螃蟹的手感和难度没有真人试过
- 只看过约 45 个房间的截图，不是全部类型 × 时段；手机触屏没试
- 楼层面积有上限（大厅 29×23 m），比真实楼小；很高的楼电梯只列 8 层左右
- 市政厅、画廊这类大厅中间偏空；进门瞬间镜头贴得近；窄货架间镜头仍可能擦进架子
- 房型模板共用，同类房间看多了会重复；个别花坛挡在民居门前
- 雏鸟（阶段 < 2）能进楼但接不到委托，是有意的
