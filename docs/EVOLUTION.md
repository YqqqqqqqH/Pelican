# 《喙湾》进化版：从一枚蛋到比肩人类与机器人

## 初心（用户原话要点，2026-12-23）
“让它在一个世界中不断进化，学习，最终能达到人类甚至机器人的水平。”鹈鹕出生时学得比人慢、危机比人多，而旧版本里鹈鹕没遇到什么危机。
同时要求：截图快捷键（用于记录）；**所有建筑都能进出**并在里面放任务；轨道交通、飞机、摩托等更多交通；生物多样性；人类与机器人；充分发挥想象力。

## 核心命题：鹈鹕和人到底差在哪
不是“单个更笨”，而是**知识留不住**：
1. 学得慢：要反复看、反复试；幼时注意力只有几秒，没练熟、没睡一觉就会忘。
2. 活不久：饿、天敌、风暴、油污、渔线、同窝争食。
3. 传不下去：一只鸟死了，它会的东西就没了。人有语言、文字、学校、机器，知识越积越多。
所以玩法主轴 = **观察 → 练习 → 睡觉记牢 → 教给同伴 → 写下来 → 机器替你记**。每往上一级，“死亡会丢掉多少”就少一点。

## 七个阶段 `g.evo.stage`
0 蛋 · 1 雏鸟 · 2 幼鸟 · 3 成鸟（原主线八幕从这里开始）· 4 识字的鸟 · 5 比肩人类 · 6 机羽（机器人水平）
- 体形 `g.player.size` 0.34→1；速度、喉囊、血量随之变化。
- **世界随认知变清楚**：不会人话时，人类的话是乱码；不识字时招牌提示是乱码；没有时间概念就没有时钟，没学会认路就没有小地图，没学会做买卖就没有钱包。`g.evo.decode(text, 'human'|'sign'|'robot')`，同一个字学会后处处都认得。
- **本能记忆**：每一种死法都会让族群多一条警觉（下一代靠近同类危险会提前预警）。
- **自由模式**：旧存档与“直接做成鸟”= stage 3 起、成鸟技能全会、饥饿等生存压力关掉（`g.evo.free=true`）。

## 技能（`g.evo.can(id)`；进度 `g.evo.know[id]` 0..1，≥1 学会）
雏/幼：peep 乞食 · walk 站稳 · swim 划水 · hide 躲藏 · peck 啄食 · glide 滑翔 · fly 飞行 · dive 俯冲捕鱼
成鸟：bike 骑车 · trade 买卖 · map 认路 · time 看钟 · drive 开车 · boat 开船
识字：speech 听懂人话 · read 识字 · tool 用工具 · cook 做饭 · medic 急救 · teach 教别人
比肩：write 写书 · build 建造 · pilot 开飞机 · law 讲道理（可与大鹅交涉）· science 做实验
机羽：code 机器语 · link 联网（无人机视角）· jet 喷气背包 · solve 演算（预测危险轨迹）
学法统一：**按住 T 观察**正在做这件事的谁（示范者），进度满 .6 后要亲自练几次，睡一觉记牢。

## 三种智慧共处的城市
鸟（多数、生活在此）；**人类**（少数：研究员、渔民、游客、老师、医生、清洁志愿者、偷猎者）；**机器人**（潮汐信托引进：清扫、送货、巡逻、建筑、看护、导游）。人类起初只当你是动物：喂食、拍照、驱赶；你越进化，他们的话你越听得懂，态度越不同。机器人只认“身份码”。
野生动物：鳄鱼、浣熊、野猫、白头海雕、鲨鱼、蛇、海龟、海豚、螃蟹、蝴蝶、蜻蜓、萤火虫、鱼群……有真实的食物链，不是摆设。

# 模块契约（在 docs/CONTRACT.md 的规矩之上）
**文件归属，别人的文件只许做注明的小改：**
| 模块 | 文件 | 入口 |
|---|---|---|
| 进化核心（主作者） | evo.js ui_evo.js chapters.js snap.js，以及 main/world/player/cam/input/ui*/missions/story/ai | `createEvo(g)` |
| 室内 | interiors.js interiors_*.js | `createInteriors(g)` → `{update(dt), use()→bool, hint()→string|null, inside, enter(b,floor), leave(), save?, load?}` |
| 交通 | transit.js transit_*.js、vehicles*.js、vehphys.js、garage.js；map.js 的 decks/sites/moorings（**不许多调用一次 R()，否则整座城会变样**）；player.js 的 drive()、cam.js 的载具机位、sound.js 的引擎声 | `createTransit(g)` → `{update(dt), use(), hint(), save?, load?}` |
| 人类与机器人 | people.js people_*.js society.js | `createPeople({scene,quality,cap})` 与 birds.js 接口相同；`createSociety(g)` → `{update(dt), use(), hint()}` |
| 野生动物与危机 | fauna.js fauna_*.js crisis.js | `createFauna(g)`、`createCrisis(g)` → `{update(dt), use(), hint(), save?, load?}` |

- main.js 已接好以上模块（桩文件先占位）。每帧在 missions 之后、pose 之前调用 update(dt)；出错只打印一次，不拖垮整局。`use()` 是玩家按 F，返回 true = 吃掉；`hint()` 返回情境提示文字（不含按键）。
- **居民合并**：`g.birds` 是合成器，`SPECIES` 里同时有鸟、人、机器人；`ai.addPed(species,x,z,{role,state,script,keep,y,gy,...})` 对三者通用，所以被撞、被吞、坐车、逃跑、对话都自动成立。人/机器人物种名以 `h_` / `r_` 开头。`d.act='read'|'cook'|'drive'|'swim'|…`（技能 id）表示正在示范某项技能，玩家按住 T 可以向他学。
- **室内 = 同一 x、z，y≈600 的口袋空间**：`g.world.room = {x,z,y,r,ground(x,y,z,step,out),collide(p,r,h,step,res),ray(ox,oy,oz,dx,dy,dz,max)→{t,nx,ny,nz,col}, h(净高)}`，为 null 表示在室外。y>500 的查询自动转给 room；地图、街区、存档坐标因此都不用改。`g.inside` = 当前楼（map.buildings 的元素）或 null。室内居民 `ai.addPed(...,{y:room.y,gy:room.y+.3,keep:true})`，离开时自己清掉。
- 通缉：g.inside 时外面的大鹅看不见你（ai.js 已处理），躲进楼里能脱身。
- 事件：`learn{id,p,done}` `stage{stage,name}` `inside{b,floor}` `outside{b}` `ate{type}` `crisis{id,on}` `watch{id,who}`。
- 给玩家的字走 `g.ui.toast / g.ui.banner / g.emit('hint',{t}) / g.emit('say',{ped,text,x,y,z})`；人类说的话用 `g.evo.decode(text,'human')`，机器人用 'robot'，招牌提示用 'sign'。
- 示范点：`g.evo.addDemo({id:技能, x,y,z 或 pos():{x,y,z}, r:半径, name:'谁/什么', if?:()=>bool})` 返回取消函数。
- 食物：`g.evo.feed(n, type)`；伤害：`p.hurt(d, src, nx, nz, push)`，src 要写清（'eagle' 'gator' 'shark' 'cat' 'oil' 'hook' 'storm' 'starve' 'heat' …），它会成为“本能记忆”的键。
- 难度随 `g.evo.stage` 走：雏鸟会被海鸥、浣熊、猫、雕盯上；成鸟怕鳄鱼、鲨鱼、渔线、油污、风暴；`g.evo.free` 时天敌只装样子（追但不致命）、环境危机照常但伤害减半。
- 预算：在现有 5.7–10 ms（1080p q2）上，**每个模块合计 ≤ 1 ms**、≤ 30 次绘制；不分配每帧对象；构建 ≤ 500 ms（室内按需生成单层 ≤ 60 ms）。
- 测试：开发服务器 http://127.0.0.1:5178 已开。`node dev/smoke.mjs 前缀 "JS;;JS" 截图开关`（看 dev/smoke.mjs 与 docs/G.md）。临时文件用自己的模块名开头，结束时删掉。
- 被传送到室外时（重生、任务）player.teleport 会先调 `g.interiors.drop()`：立刻清掉室内，不播过渡。`g.interiors.doorPos()` 返回门外坐标 [x,y,z]，存档用。
