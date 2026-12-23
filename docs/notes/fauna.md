# 野生动物与危机

文件：`src/game/fauna.js`（总控）`fauna_geo/mat/body/props`（模型、材质、实例、道具）`fauna_sea.js`（海面加料）`fauna_swarm.js`（虫、萤火虫、鸟群、鱼群）`fauna_danger.js`（捕食与挣脱）`crisis.js`（危机导演）。模型台：`dev/fauna.html`。

## 接口
- `g.fauna`：`list[]`、`threats[]`（{kind,x,y,z,state,d}）、`food(x,z,r)`、`hideAt(x,z)→名称|null`、`hidden()`、`add(kind,x,z,o)`、`del`、`flee`、`reset()`、`calm`（>0 时天敌不出手，过场用）、`hud=false`（关边缘提示）、`bodies`、`sea`、`swarm`、`save/load`。
- `g.fauna.danger`：`stage(kind,x,z)` 立刻安排一次捕食；`mob(n)` 海鸥围攻；`held`；`hold({kind,T,dps,big,hard,label,onFree,onFail})` 用同一套挣脱规则抓住玩家；`release(c,win)`。
- `g.crisis`：`start(id,{x,z,dur,force})`、`stop(id)`、`stopAll()`、`active{}`、`list[]`、`status[]`、`st{}`、`auto=false` 关导演、`cure(id?)`、`wash()`、`raze(x,z,r)`、`razed(x,z)`、`dark`（停电 0..1）、`hint/use/save/load`。
- 危机 id：oil storm redtide heat blackout dozer flu（大型，互斥）/ hook plastic net shock（小型，可叠）。
- 事件：发 `crisis{id,on}` `ate{type}` `danger{kind,state}` `grabbed{kind}` `evade{kind,how}` `rescue{ped,kind}` `survived{id}` `dozerdown` `unsnag{kind}` `discover{id}` `vomit` `turtles` `hatch` `gatorcop`。
- 伤害 src：eagle gator cat raccoon shark snake crab gull / oil hook plastic heat storm redtide flu dozer net shock。

## 规则
- 捕食：预兆 → 锁定落点的扑击 → 抓住后约 3 秒挣脱（空格、左右、啄）→ 失败才大伤害。躲藏、离开落点、时机内喙击、（鲨鱼）吐鱼或海豚在旁都能破。
- `g.evo.free`：捕食伤害 ×.35 且留 14 血，危机伤害 ×.5 且留 6 血。
- 任务进行中（非支线）天敌不出手，导演不开新危机；已经开始的危机不会中止。
- 停电：把街区材质的 `uNight` 换成自己的 uniform，并乘自发光；苇丛被铲：包 `reed` 材质的顶点；玩家油污：包鹈鹕身体材质。都在预热编译之前包好。

## 实测
- 构建约 96 ms；`g.cost`：fauna .14–.24 ms，crisis ≤ .03 ms；合计绘制 5–6 次（另有一次阴影，已含在差值里）。
- `dev/perf.mjs 2`（1080p，整局含其他模块）：5.7–9.2 ms；无危机进行。

## 已知问题
- 涨潮时 `g.underwater` 仍按海面 0 判断。
- 灌木藏身处用湖边一圈近似，没有真实灌木列表。
- 社会模块另有一套偷猎者，和这里的 `net` 可能同时出现。
- 飓风没有把树吹弯到夸张的程度，海浪高度也没变，只有水位、风、雨、飞沙和杂物。
