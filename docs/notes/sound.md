# sound（声音）
文件：`src/game/sound.js`（总线/空间化/发动机/环境/事件/配乐状态机）、`sound_bank.js`（全部素材合成，自包含生成器，Worker 里跑，失败退回主线程切片）、`sound_seq.js`（音序器与记谱解析）、`sound_songs.js`（曲目 + 短号 + 响度表）、`sound_radio.js`（电台、主持人台词）。
## 接口
契约里的都有：`start() setHidden(b) update(dt) radio(dir) station{name,desc,track,host} stations[] setMusic(mode) voice(kind,x,y,z,pitch) ui(kind) vol{master,music,sfx}`。
- `setMusic(null)` = 回到漫游（开局后）；真要静音用 `'none'`。追捕不用别人切：漫游/任务中 `g.wanted.stars>0` 自动换追捕曲并按星级叠层，脱离后自动换回。heist/ending 不被追捕打断，且会把电台压低。
- 额外：`tune(id)` 直接换到某台；`sting('done'|'fail'|'star'|'calm'|'feather'|'busted'|'dead'|'start')`；`duck(秒)` 压低音乐；`music` 当前配乐；`stats`。
- 开局选台存在 `g.flags.radio`（台 id），随存档走；没选过台时上警车默认收大鹅台。`I.radioP` 由 sound.update 在机动车里消费，别人不用再处理。
- 事件 `radiosay {name,text,dur,station}`：一句一发，dur 秒。
- 首个手势自己会监听，界面再调 `start()` 也无妨。
## 需要别人做
- **ui**：监听 `radiosay` 显示电台字幕（当前没人接，主持人只有鸟语没有字）；别给 `voice`。
- 玩家按喇叭目前只有声音（读 `I.horn`），行人/车流要有反应的话由 ai/main 发 `honk{v}`（v.isPlayer 时声音模块会忽略，不会重复响）。
## 自检
- `node dev/shot.mjs dev/sound.html shots/sound "many('ferry','mud')"` 离线渲染：LUFS、峰值、NaN、频谱图。改了编曲后 `python dev/loud.py` 重写 LOUD 表（约 3.5 分钟）。
- `node dev/smoke.mjs sound dev/soundjobs3.json 0`（以及 soundjobs / soundjobs2）实机量峰值与响度；`node dev/bankmin.mjs` 查压缩后素材库仍自包含。
- 末级有压缩器 + 软削顶，输出上限 0.98。
## 已知
- 没有人耳听过，只有数据核对（音准、响度、频谱、和声规则）；旋律好不好听需要真人试听。
- 素材约 70 MB 内存，Worker 约 2–3 秒算完；这之前调用都安全但没有声音。
- 墙体遮挡、隧道混响没做。
