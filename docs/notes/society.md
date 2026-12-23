# society：人和机器人怎么过日子

文件：`society.js`（生成、行为、说话）`people_lines.js`（481 句）`people_folk.js`（有名字的 13 位和他们的请求）。

## 接口
`createSociety(g)` → `update(dt) use() hint() save() load(s) posts st mine folk gang bark(d,key) ride(d)`
- `posts=[{id技能,name,x,z}]`：speech read tool cook medic teach write build science code，另有 law trade time boat。人走到 100 米内才生成，`d.act` 自动取第一项你还没学会的。
- 发出事件：`talked{d,k,n}` `favor{id,n}` `hatgulp{d}` `photographed{d}` `swept{type}` `programmed{d,i}` `ride{d}` `poachers{n,called}` `fixed{d}`。听 `crisis{id:'oil',on,x,z}`，会来四个清污志愿者（手动发事件试过，真油污事件没接上试）。
- 练习计数：和人说话 `speech`，修好断电机器人 `tool`，改写机器人 `code`，接入 `link`。
- ai.js 小改一处：`say()` 先问 `g.society?.bark?.(d,key)`，人和机器人才不会说鸟的台词。

## 已做
- 按街区与钟点生成，q2 上限 20 个路人（夜里 11），另加附近的有名居民；总数不超过 45。
- 态度四档：未懂人话或 stage<3 → 动物；3 → 惊讶；4 → 当人；5+ → 有求于你。机器人 0–2 / 3 / 4–5 / 6。
- 机器人对人讲人话（按 human 解码）；没学机器语时约五分之一的话按 robot 解码成乱码。这是对契约的改动，否则前几档台词永远读不到。
- 人不会真受伤：连挨三下坐地骂街；机器人冒火花断电，学过工具可以接上电；小孩 `inv`，会躲车。
- 夜里湖边和羽滩有人下网：打散，或找巡逻机器人、大鹅举报。
- 快递机器人能骑（F 上，跳下）；清扫机器人会扫走地上的东西，stage<2 的雏鸟也算。
- 巡逻机器人通缉时会追你、替大鹅报位置；学会机器语后不再追。
- 同一个 species+seed 的剧情角色在场时，这边的会自动让位。

## 实测
`g.cost.society` 0.02–0.09 ms。`dev/perf.mjs 2`（1080p，全游戏）六个场景 5.9–10 ms。

## 未做、没验证
- 雨天护理机器人会撑伞陪着老人，但老人自己有时也撑一把，两把伞并排。
- 人掉渔线没有做成危险物，只留给 crisis。
- 13 个请求只跑过苏遥（交东西）和任老师（条件达成）两个；改写“跟着我”“去捡垃圾”、接入视线没跑过。
- 存档只测过 save/load 函数往返，没有整局存档重进。
- 清扫机器人扫雏鸟、摘帽子、接电、骑快递、打散和举报偷猎者都在脚本里各跑通过一次，没有真人长时间游玩。
