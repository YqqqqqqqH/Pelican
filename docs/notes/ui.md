# ui 模块笔记（全部接口完成，已打磨 5 轮）
视觉：搪瓷路牌（地名/时间/速度）、鱼市黄价签（钱/提示条/价格）、薄荷绿复写纸船票（目标/菜单页/选择）、霓虹（电台）、箭头路牌＝选中项。地图图标是单个汉字的方牌（家/修/衣/主/支…）。
## 文件
ui.js HUD+弹层栈+公共接口｜ui_css.js 样式（1280×720 设计稿，#u 用 zoom=ui.k 缩放；坐标要除以 ui.k）｜ui_draw.js 鹅掌/物件/喉囊/主角头像｜ui_map.js 海图底图(1.5 px/m 预烘)+小地图+大地图+路线+图标表 SITE/MARK｜ui_menu.js 标题/暂停/设置/大地图/选择/商店/拍照｜ui_phone.js｜ui_feed.js 16 个网友、约 190 条帖子 + 60 条评论、粉丝规则｜ui_names.js｜ui_touch.js
## 接口（docs/G.md 全部实现）及补充
- say(name,text,dur,{species,seed,color,queue,force})→Promise，后来的直接顶掉前一句；text=null 清空；species 可用 'bailey'/'lulu'。每两字调一次 sound.voice(species,…)
- banner 会排队，{now:true} 立即；ask(t,d,yes,no)→bool；sheet(title,fill)；hint('按 [use] 上车') 会换成当前设备的键帽；quiet() 清掉横幅/字幕；after(秒,f)
- open({el,pause=true,onInput,onFrame,onBack,first,stay,digits})/close：自定义弹层，里面 class="it" 的元素自动能被键盘/手柄/鼠标/触屏选；_go=确认，_adj=左右调
- photo() noSave=1 时不下载；feed.fan(n,why) 加粉；feed.ev(类别) 发帖；chart 地图对象；touch(bool) 切触屏；gps 为任务没有接管时的备用目的地
- 新事件：district{d,name,first} fansup{n} post{p}
- 读取 missions：active markers visible gps list setGps call market{price,hist,tide} contacts?[{id,name,sp,seed,desc}] ctx?.t（情境提示文字，前面自动加 F 键帽）
- 粉丝和 stats.stolen、stats.eaten 由 ui 计数；别处不要重复加
- localStorage：huiwan-set-1 设置。回标题 = 存档 + 重新载入；改画质 = ?q=N&go=1 重新载入后自动继续
## 测试
dev/uis.mjs（窗口尺寸/触屏/多步截图，默认用假的 sound.js，SND=1 用真的）、dev/uikeys.mjs（真实页面按键流程）
性能：ui.update 平均 0.05–0.4 ms（1080p–1440p），头像在标题画面分批画
## 已知问题 / 未做
- 手柄只按映射写了，没有真机试；手柄没有吃东西和喇叭的键（input.js 的 PM 没分配）
- 照片下载、触屏双指缩放只做了代码，无头环境没验证下载落盘
- 竖屏时喉囊会压住鹅掌一角，可玩但拥挤
## 要主程序看
- 开局 snap 后镜头卡进贝利家的墙里（safehouse 紧贴墙，yaw=0），建议出生点往街上挪 3 米或 snap 时回避
- input.js：指针锁被拒一次后 I.drag 永远为真，Esc 冷却期内点画布会触发；建议锁定成功时清掉 I.drag
- 画质只在载入时由 main 决定，设置里改画质先即时切 AO/景深/动态模糊，其余要重新载入
