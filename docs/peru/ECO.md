# ECO：秘鲁剖面的地貌、植物、动物与鹈鹕（建模参数）

## 0 怎么读
- **标记**：`[Sx]` = 本次检索核到，网址见文末。多数是检索摘要级核对；通读过网页或全文的只有 S1、S3、S5、S6、S10。`[通]` = 通识值，本次没有逐条核到，量级可用。`[推]` = 推断或设计建议。
- **颜色**：所有十六进制色都是 `[推]`，按漫反射底色给，不含光照。来源只支持文字色（如"锈红""蓝灰"）。
- **压缩**：真实剖面从海岸到东麓有数百公里，海拔 0→5000+→约 260 m。地图只有 9.6 km，所以水平大幅压缩、垂直也要压。物件（树、鸟、冰崖、地画）保持真实尺寸，只压山体和距离 `[推]`。
- **纵向压缩建议** `[推]`：游戏高度 ≈ 真实海拔 × 0.15–0.2（5200 m → 约 800–1000 m）；HUD、气压、雪线用"等效海拔"计算，不用几何高度。

## 1 地貌剖面（西 → 东）

### 1.0 总表
建议宽度合计 9.6 km，全列为 `[推]` 设计值；海拔列见各节来源。

| 带 | 真实海拔 m | 建议宽 km | 主坡度 | 岩/土主色 | 光与雾 |
|---|---|---|---|---|---|
| 外海与上升流 | 0 | 1.3 | — | 水 `#2F5D5A` 近岸 `#4E7A5E` | 冷白散射，低对比 |
| 岛与海蚀崖 | 0–60 | 0.4 | 崖 60–90° | 岩 `#6B5A4C`，粪层 `#D9D3C2` | 浪雾、鸟群 |
| 沿海沙漠 | 0–500 | 1.7 | 0–5°，沙丘除外 | 沙 `#CDB58C` 戈壁 `#8A6B52` | 冬灰夏烈 |
| loma 雾绿洲 | 200–1000 | 0.4 | 15–35° | 湿土 `#6E5A40` 绿 `#6F8A3C` | 能见度 30–200 m |
| 河谷（绿洲） | 0–1500 | 穿插 | 谷底 1–3° | 淤泥 `#9A8463` | 云上晴朗 |
| 西坡与 quebrada | 800–3400 | 1.2 | 25–45° | 灰闪长岩 `#8F8A82` 锈 `#8C5F45` | 干、硬影 |
| puna | 3800–4800 | 1.5 | 0–12° | 草 `#B59B5B` 土 `#6A5238` | 深蓝天、紫外强 |
| 冰川 | 4900+ | 0.6 | 冰面 5–30°，冰崖 90° | 冰 `#DCE8EE` 裂隙 `#4F9BC4` | 极亮、蓝影 |
| 东坡云雾林 | 3500–1500 | 0.9 | 30–50° | 腐殖土 `#3B2A1E` | 云贴坡，无直射影 |
| 低地雨林 | 260–500 | 1.6 | 0–2° | 红黏土 `#A5522F` 沙洲 `#CDBB97` | 林下暗、晨雾 |

### 1.1 洪堡寒流与上升流
- 南纬 5° 外海表温可低到约 16 °C，同纬度热带海通常 25 °C 以上 `[S11]`。高叶绿素带多在离岸 50 km 内 `[S11]`。**所以水是冷绿色、浑，不是热带青蓝**。
- 建模 `[推]`：近岸 `#4E7A5E`→外海 `#24505A`；能见度 3–8 m；涌浪长周期（10–16 s）、波高 1–2.5 m、朝向稳定；泡沫带偏黄白 `#E6E2D2`，可拉成 20–200 m 的条纹。
- 上升流锋面做成不规则细线：一侧绿、一侧蓝灰，鸟群沿线聚集 `[推]`。
- 缺氧层把鳀鱼压在浅层，这是海鸟能吃到鱼的原因；El Niño 时鱼可深达约 190 m `[S12]`，鸟就够不到。

### 1.2 garúa 与 loma
- garúa：5–11 月的低层层云与湿雾，可向内陆爬到海拔约 1000 m `[S13]`。1000 m 以上受逆温限制，雾影响停止，也就没有冬季植被 `[S14]`。
- 利马年降水很少超过 50 mm，冬季湿度可到 95% 却不下雨 `[S15]`。做"湿而不下雨"：屋顶不设排水、路面只有潮斑、挡风面滴水 `[推]`。
- 云底 150–500 m、云顶 600–1000 m `[推]`。**从山上看是一片平顶白海，山头像岛露出**，这是最该做的远景。
- 雾色 `#C9CCCB`，冬季天空 `#BFC3C3`，太阳是无边光斑；夏季（12–4 月）天空 `#8FB4CC`，近地仍有白霾 `[推]`。
- Lachay 保护区海拔 40–960 m `[S16]`，湿季 6–10 月，记录植物 146 种；返绿次序是藻与苔 → 石蒜类（Amancaes）→ 草本铺满 `[S14]`。
- Atiquipa 是秘鲁最大、保存最好的 loma：超过 42 000 ha、约 350 种植物 `[S13]`。
- 季节开关 `[推]`：8 月 `#6F8A3C`、覆盖 60–90%；2 月 `#A68F66`、覆盖 <10%，只剩灌木骨架和枯茎。**绿色只在迎海坡，背坡仍是裸土**，边界是参差的雾线，不是等高线。

### 1.3 沿海沙漠
- **新月形沙丘**（La Joya，阿雷基帕）：宽 W ≈ 10.3H + 4.0（H 为脊高，米）`[S17]`。移动速度约 32 m/年（H=1 m）→ 9 m/年（H=7 m），平均约 15 m/年 `[S18]`，**越小越快**。
  - 生成 `[推]`：H 取 1.5–7 m，众数 3 m（宽约 35 m）；迎风坡 8–12°，落沙坡 32–34°；两角顺风伸出 3–7H，左右不等长（差 10–40%）。
  - 盛行风大致由南向北，角尖指北偏西 `[推]`。
  - 排布：沿风成串，间距 3–10 倍宽，30% 两两相撞或粘连；丘间是硬质砾漠，不是连续沙海 `[推]`。
  - 沙色有来源争议：检索摘要称 La Joya 沙含 1600 年 Huaynaputina 火山灰 `[S18]`，故偏灰 `#B9B2A4`；Ica 沙偏暖 `#CDB58C` `[推]`。
- **大沙山**：Cerro Blanco（Nazca）海拔 2078 m，长约 6 km、宽约 3 km；底到顶约 1176 m `[S19]`。Huacachina 周边沙丘高度，来源在 100 / 210 / 500 m 之间冲突 `[S20]`；游戏取 90–150 m。
- **Huacachina 绿洲**：湖心深不超过 4 m `[S21]`，天然湖，水位靠抽水部分维持，2020 年曾因缺泵快速干涸 `[S20][S21]`。
  - 建模 `[推]`：水面约 150×80 m，不规则椭圆；水 `#5C6B45`，岸边一圈浅色旧水位痕 `#D8CDB0` 高 0.5–1.5 m；棕榈与 huarango 贴岸成丛，沙丘直接压到 30–80 m 外；坡面有车辙与人踩的之字路。
- **Paracas 红滩**（Playa Roja）：暗红砾沙来自 Punta Santa María 岩体被浪磨碎，与金黄崖对比 `[S22]`。岩性说法冲突（花岗闪长岩 / 含凝固岩浆的火山岩）；黄崖成分没查到。
  - 建模 `[推]`：干砂 `#8E4A3F` 湿砂 `#5A2A26`，粒径 2–15 mm 且夹黑、粉粒；崖 `#C99A4E`→`#D9B779`，高 15–40 m，水平层 0.2–1.5 m，崖脚有扇形塌落堆；滩后低丘 `#C8A070`。
- **Paracas 风**：7–9 月 12:00–17:00 最强，地面风超过 17 m/s（约 61 km/h）`[S23]`；2023-06 阵风 63 km/h `[S24]`。做下午固定刮沙：贴地沙流厚 0.3–1 m，能见度 200–800 m，天空 `#C7A97E` `[推]`。
- **Pisco 组地层**（Ica）：粉砂岩、凝灰质与硅藻质泥岩，富含鲸化石 `[S25]`。做米白风蚀丘 `#DDD3BC`、薄层、顺风流线脊，偶见半露的弧形鲸骨 `[推]`。风蚀丘尺寸没查到。
- **戈壁表面** `[推]`：顶层 3–10 cm 砾，朝天面有深色漆皮 `#6E4F3D`，朝地面浅 `#B89B7A`；翻动过就是浅斑，**旧车辙几十年不消失**。盐壳 `#E3DCCB` 裂成 10–40 cm 多边形，边缘翘 1–3 cm。

### 1.4 Nazca 地画（台地 pampa）
- 做法：移走氧化发红的表层石子，露出下面浅色地；石子堆在两侧成矮埂。多数沟深 10–15 cm `[S26]`；线宽约 0.3 m 到 4 m 不等 `[S27]`。
- 尺寸：蜂鸟 93 m，秃鹰 134 m，猴 93×58 m，蜘蛛 46–47 m；最大图形约 370 m；最长直线约 20 km `[S26][S28]`。Discover 引 2019 年研究，认为蜂鸟更像隐蜂鸟 `[S27]`。
- **低空看不懂、高空才成形**：人眼高度只是一条浅沟。适合做飞行探索的奖励。
- 建模 `[推]`：沟面 `#CBB08A`，周围 `#8F6A50`，石埂高 5–20 cm、宽 0.3–0.6 m；用 decal + 微高度差；线条一笔画、宽度抖动 ±10%；图形被更晚的直线与梯形切过；附近有干冲沟截断线条。
- Paracas 枝状大烛台：高约 170–181 m、宽约 60 m、沟深约 0.6 m，画在面海沙坡上 `[S29]`。它比 Nazca 线深得多，**从海上可见**。
- 地画受法律保护，进入会留下永久脚印。设计上不要让玩家破坏它得分 `[推]`。

### 1.5 河谷、西坡、quebrada
- 剖面 `[推]`：谷底平坦 200–800 m 宽，绿地在水渠处**刀切般**结束，上方立刻是裸坡。河床宽 40–150 m，枯季只有 3–15 m 细流；卵石 `#A39C90`，粒径 0.05–1.5 m。
- 岩体：海岸岩基由辉长岩、英云闪长岩、花岗岩组成，长约 1600 km，构成西科迪勒拉核心 `[S30]`。
  - 色 `[推]`：新鲜面灰 `#A7A39B` 带黑斑，风化面 `#9B7F66`，铁染条 `#8C5F45`，火山岩暗紫褐 `#5E4A46`；节理间距 0.5–3 m，球状风化圆石 1–6 m。
- quebrada（干沟）`[推]`：V 形，底宽 3–20 m、侧坡 35–60°；出口有扇形堆 100–500 m；泥石流（huaico）痕是舌状灰泥，边堤高 0.5–2 m，大石浮在表面，房墙有 0.5–1.5 m 高的旧泥线。
- 植被带（利马诸谷）：热性带 800–1500 m（柱状仙人掌），中性带 1500–3400 m（灌丛、梯田）`[S31]`。

### 1.6 puna 高原
- 真实 3800–4800 m。宽缓冰蚀谷、孤丘、浅湖、bofedal 湿地。土 `#6A5238`，冻融石环直径 0.5–2 m `[推]`。
- 光 `[推]`：天顶 `#2F62A8`，阴影冷而黑，环境光比低地低 30%；日温差大（夜 −5…−15 °C、午 10–16 °C）；午后积雨云、冰雹，雨季 11–3 月。
- 湖：Junín 湖面约 4080 m `[S32]`。水 `#3E6E86`，浅处 `#7C8A5A`，岸有盐碱白边 `[推]`。
- 彩色山体（Vinicunca 类，约 5000–5200 m）：红为含铁黏土岩与粉砂岩，黄与褐为褐铁矿、硫化物类 `[S33]`；绿色矿物没核实。色带 `#9C4B3C` `#C79A4B` `#7E8B6A` `#CFC3B4`，宽 2–20 m，倾斜且尖灭；**真实饱和度远低于网图** `[推]`。

### 1.7 冰川
- **雪线/平衡线**：Cordillera Blanca 2001–2010 平均约 4920 m `[S34]`。带碎屑的冰舌可低到约 4450 m（Chacraraju，检索摘要）。
- **Quelccaya 冰帽**：大部分边缘是冰崖，高约 50–55 m；崖面有旱季尘带，每层 0.5–1 m；冰厚 100–150 m，最厚约 200 m `[S35][S36]`。**竖直白墙 + 水平灰线**是热带冰帽最独特的外形。
- **退缩**：Qori Kalis 1963–78 约 5–6 m/年，1991–2005 约 60 m/年，1991 年起出现冰前湖 `[S37]`。Quelccaya 面积 1976–2020 减 46% `[S37]`，现在的范围是约 7000 年来最小 `[S38]`。Cordillera Blanca 1984–2023 减约 44% `[S39]`。全国 1962 年以来的数字冲突（59% 与 42%）`[S40]`。
- 冰面 `[推]`：新雪 `#EEF3F6`，粒雪 `#D5DDE0`，裸冰 `#B7CDD6`，尘污 `#9A958B`，碎屑覆盖 `#6F6A63`。
  - 横向裂缝：宽 0.3–4 m、深 10–35 m、长 20–150 m，间距 8–40 m，成弧、向下游凸；坡折处密，平处几乎没有；壁色由 `#A9D3E6` 渐变到 `#2F6F9E`；30% 被雪桥遮住。
  - 融凝柱（penitentes）：0.3–1.5 m 高薄片，东西向成排，仅限干冷高处 `[通]`。
- **冰碛湖**：Laguna 69 水面约 4600 m；Palcacocha 约 4566 m，2016 年 0.514 km²，是 1974 年的 7.7 倍 `[S41]`，有溃决风险。
  - 建模 `[推]`：青绿 `#3FA6A8`（冰粉多）、乳灰 `#8FA7A3`（刚形成、贴冰）、深蓝 `#1F4F6E`（远离冰川）。**同一条谷里三种颜色按离冰距离排列**。
  - 侧碛堤高 30–100 m、内坡 40–60° 沟蚀、外坡 25–35° 有草；冰退后的新鲜岩面浅灰 `#A9A59D`，高处老岩有黑地衣，中间一条清晰"旧冰线"。

### 1.8 东坡云雾林
- Kosñipata 谷（Manu 路）从 Acjanaco 垭口（约 3550 m）降到低地 `[S42]`。年降水 1750–3000 mm；约 2000 m 处水汽压亏缺接近 0，即几乎常年浸在云里；附生苔藓加冠层土可达约 45 t 干重/ha `[S43]`。海拔越高，林越矮，空隙和下层植被越多 `[S43]`。
- 冠高 `[推]`：1500 m 处 20–28 m；2500 m 处 12–18 m；3300 m 处 5–10 m，之上突变成草坡。
- 坡 30–50°，滑坡疤多：长条形，10–40 m 宽、50–300 m 长，裸土 `#8B6B4A`，边缘先长竹与 Cecropia，**这是林子不千篇一律的关键** `[推]`。
- 光 `[推]`：漫射、低对比、绿 `#4E6B3A`；雾一阵一阵，30–90 s 淡入淡出；所有枝条毛茸茸、滴水；瀑布每 300–600 m 一条细白线。

### 1.9 低地雨林
- **曲流**：Ucayali 弯顶平均移动 60–80 m/年，最大约 150 m/年 `[S44]`；1985–2015 年间约 1500 km 河段有 42 次裁弯 `[S45]`。Madre de Dios 数值没查到。
- 断面 `[推]`：河宽 120–250 m（压缩后）。**外弯**是 4–10 m 直立红褐崖，树斜倒进水；**内弯**是浅色沙洲，宽 50–200 m。波长约为河宽的 10–14 倍。
- 内弯演替带（Manu）：Gynerium 纯丛 → Gynerium 上有 Cecropia membranacea → 混交 → 200 年以上的成熟林 `[S46]`；先锋 Tessaria 与 Gynerium 可到 10–15 m `[S46]`。**做成与河平行的弧形台阶，一级比一级高**。
- **牛轭湖（cocha）**：Cocha Cashu 长约 2.5 km、宽至 150 m；多数湖在多数年份没有大型水草，是浮游藻的绿水 `[S47]`。水 `#4F5F35`，月牙形，两端被草堵住 `[推]`。
- **白水 / 黑水**：白水带安第斯泥沙，透明度约 0.2–0.6 m；上游清黑水可到约 3 m `[S48]`。白水 `#A98B63`；黑水面 `#1E1A14`、薄层茶色 `#6B3F1C`，倒影像镜子。两水相汇有数百米不混合的锯齿边 `[推]`。
- **洪泛**：西亚马逊季节水位差可达约 16 m；秘鲁湿地样地实测最深约 3.66 m `[S49]`。
  - 游戏取 4–6 m；树干留水平泥线 `#8E7A5C`，高度全林一致，这是唯一该整齐的东西 `[推]`。
- **分层** `[推]`：露生 40–50 m（每 ha 1–3 株）；主冠 25–35 m；亚冠 10–20 m；下层 1–5 m；地面光照只有 1–3%。样地 ≥10 cm 胸径约 446–601 株/ha（秘鲁洪泛林）`[S50]`。
- **黏土舔食崖**（Tambopata Colorado）：长约 500 m，高 25–30 m（另有来源写 50 m）；清晨先鹦鹉后金刚鹦鹉，日最多约 1000 只、可达 17 种 `[S51]`。

### 1.10 防"千篇一律"规则 `[推]`
1. 植被边界不用等高线：用湿度 = 雾 + 坡向 + 汇水 + 噪声（波长 40/150/600 m 三层）决定。
2. 每条谷给一个"事件"：滑坡、泥石流、改道、火烧、放牧，影响 5–15% 面积。
3. 密度用泊松簇，不用均匀泊松；簇半径 = 冠径 × 2–6，空地占 20–40%。
4. 每种树至少 4 个龄级 + 1 个死树；倾斜角随坡度与风向。

## 2 植物
密度列为 `[推]`，除非注明。高度无标记者为 `[通]`。

### 2.1 沿海沙漠、海岸、河谷
| 种 | 高/冠 m | 形与色 | 密度与规律 |
|---|---|---|---|
| Tillandsia（landbeckii、latifolia、purpurea） | 0.1–0.4 | 无根，灰银 `#A9A893`，枯心 `#6F675A` | **成带状，常与来雾方向垂直，也可斜交** `[S52]`；带宽 0.5–2 m、间距 3–8 m `[推]`；带间全裸 |
| Huarango（Prosopis） | 6–15 / 8–18 | 伞形、横枝触地，羽叶 `#7E8B52`，干 `#5B4636` 扭曲 | 可活千年以上 `[S53]`；5–30 株/ha，基部积沙成 1–3 m 丘 |
| Espino（Vachellia） | 2–5 | 刺丛，球状黄花 `#E0B030` | 河床边 |
| Pájaro bobo（Tessaria） | 2–5 | 直杆灰绿 `#8A9A78`，粉紫花 | 河滩密丛 |
| Caña brava（Gynerium） | 3–8 | 扇形叶列，羽状花序 `#D8CDB0` | 沿水成墙 |
| Totora（Schoenoplectus） | 常 4，可 6 `[S54]`；海岸湿地 1.5–3 `[推]` | 无叶圆茎 `#5F7F3A`，老茎 `#B89F63` | 水深至 2.5–3 m `[S54]`；边缘有收割缺口 |
| Grama salada（Distichlis） | 0.1–0.3 | 刺短草 `#8C9660` | 盐地垫状 |
| Salicornia | 0.1–0.3 | 肉质，绿→红 `#9E4A3E` | Paracas 潮滩窄带 |
| 海枣与引种棕榈 | 8–18 | 羽叶，枯叶裙 | 只在 Huacachina 与村边 |
| 巨藻 Macrocystis、Lessonia | 冠至水面 | 橄榄褐 `#5A4A22` | 岩礁外 5–15 m 深，斑块 20–80 m |

### 2.2 loma
| 种 | 高 m | 形与色 | 规律 |
|---|---|---|---|
| Ismene amancaes | 0.3–0.5 | 黄色漏斗花 `#F2C21A` | 雾季初，6–7 月，成片几天到几周 |
| Nolana 属 | 0.1–0.4 | 紫蓝钟花 `#7A78C0` | 石坡、沙地 |
| Tara（Tara spinosa） | 3–6 | 圆冠，红荚 `#B5533A` | 沟里稀疏，枝挂地衣 |
| Mito（Vasconcellea candicans） | 2–5 | 粗干、旱季无叶 | 岩隙 |
| Begonia、Oxalis、Peperomia | 0.1–0.4 | 嫩绿 `#7FA04A` | 岩石背风湿处 |
| Loasa（刺毛） | 0.3–0.8 | 黄白花 | 步道边 |
| Haageocereus | 0.5–1.5 | 多茎，密金刺 `#C2A05A` | 干边缘 |
| 地衣、苔、蓝藻壳 | <0.05 | 橙 `#C9772E` 灰绿 `#9AA88A` | 迎雾石面 60–90% |

### 2.3 西坡
| 种 | 高 m | 形与色 | 规律 |
|---|---|---|---|
| Neoraimondia arequipensis | 至 15、茎粗至 0.4 `[S55]`；利马谷 1.3–4 `[S31]` | 基部分枝的烛台，灰绿 `#7C8468` | 800–1800 m，20–150 株/ha，石坡成群 |
| Browningia candelaris | 3–8 `[推]` | **下半单干披密刺，上半乱枝下垂无刺** | 南部，1–15 株/ha，孤立 |
| Armatocereus | 2–6 | 节状分段 | 沟谷 |
| Haageocereus limensis | 0.5–1.5 | 丛生 | 与 Neoraimondia 同组合 `[S31]` |
| Melocactus peruvianus | 0.15–0.25 | 球形，红褐花座 | 河阶砾地 |
| Molle（Schinus molle） | 6–12 | 垂枝，粉红小果 `#C4626A` | 村、渠、路 |
| Cantuta | 2–4 | 红管花 `#C22B3E` | 2500 m 以上 |
| Agave、仙人掌果篱 | 1–3；花葶 5–8 | 蓝灰 `#7F948C` | 田界（均含引种） |
| Eucalyptus（引种） | 20–35 | 细高，灰蓝 `#7B8F80` | 2500–3700 m 村边成排 |

### 2.4 puna 与冰缘
| 种 | 高 m | 形与色 | 规律 |
|---|---|---|---|
| Ichu（Jarava ichu、Festuca、Calamagrostis） | 0.3–0.9 | 簇状，枯黄 `#B59B5B`、心绿 `#7F8A4A` | 簇距 0.4–1 m，盖度 40–80%，**顺风倒伏**，被牧处矮 |
| Puya raimondii | 莲座 2–4；花序常 4–5、可 8 `[S56]` | 灰绿剑叶带钩刺，枯叶裙；花序奶绿 `#C9CFA8` | 3000–4800 m；80–150 年一花后死；8000–20 000 花 `[S56]`；**斑块状**：石坡 10–60 株/ha，外面一株没有；2–5% 在花，10% 是黑色枯桩 |
| Queñua（Polylepis） | 4–10 `[S57]` | 扭曲多干，**红褐纸状剥皮** `#9A4B33`，小叶 `#5E6B4A` | 3400–5000 m `[S57]`；只在巨石坡、沟内，0.2–5 ha 岛状，200–800 株/ha |
| Yareta（Azorella compacta） | 0.3–1.2，径可至 6 `[S58]` | **亮黄绿硬垫** `#8FA63A`，像苔包的石头 | 长 1.3–3.5 mm/年，另有年 1.5 cm 之说 `[S58]`；至 5250 m；石坡 |
| Distichia muscoides | 垫高 0.1–0.5 | 硬绿垫 `#5F7A3A`，间以水洼 | bofedal 盖度 89–98% `[S59]`；年长 1–5 cm（玻利维亚）`[S59]` |
| Tola（Parastrephia） | 0.5–1.5 | 暗绿柏状 `#5A6240` | 偏干南部 |
| Austrocylindropuntia floccosa | 0.1–0.3 | **白毛垫**，像羊伏地 `#E4DFD0` | 放牧草地，丛径 0.5–2 m |
| Werneria、Nototriche | <0.05 | 贴地莲座白花 | 4500–5000 m 冻土 |
| Colle（Buddleja） | 3–8 | 灰绿圆冠，橙花 | 村墙边 |

冰面上没有维管植物。冰缘 100–300 m 只有地衣、苔、零星莲座，**凑不满 8 种是真实情况，不要硬加** `[推]`。

### 2.5 云雾林
| 种 | 高 m | 形与色 | 规律 |
|---|---|---|---|
| 桫椤（Cyathea、Alsophila） | 3–12；叶长 2–4 | 伞状，新叶卷头金褐 `#8A6A3A` | 秘鲁物种数峰值约 1000 与 2100 m `[S60]`；沟与林窗 50–300 株/ha |
| Chusquea 竹 | 3–8 | 弓垂细竹 `#7F9A4A` | 滑坡边、路边成帘 |
| Aliso（Alnus acuminata） | 10–25 | 直干灰白 | 滑坡与河边纯林 |
| Weinmannia | 8–20 | 小羽叶，新叶红 `#A5523A` | 2000–3300 m 主冠 |
| Clusia | 6–15 | 厚圆叶，支柱根 | 山脊 |
| Podocarpus | 15–25 | 深绿针阔叶 | 稀疏 |
| Cecropia（山地种） | 8–18 | 掌叶，背银白 `#C9CEC0` | 滑坡，远看是白点 |
| 附生凤梨、兰 | 0.2–1 | 红心 `#B8322E` | 每大枝 5–30 丛 |
| 苔幕、Usnea | 垂 0.1–0.8 | `#6E7F3A` / `#A9B08A` | 迎雾侧厚一倍 |
| Gunnera、Heliconia | 1–3 | 巨叶 / 红苞 | 湿沟；1800 m 以下 |

### 2.6 低地雨林
| 种 | 高 m | 形与色 | 规律 |
|---|---|---|---|
| 吉贝 Lupuna（Ceiba pentandra） | 40–50 `[推]`（来源 24–70 `[S61]`） | 灰直干 `#9C968A`，伞冠 25–45 宽；**板根有报道高 12–15、外伸 20** `[S61]`，常用 3–6 | 河岸高地 0.2–1 株/ha |
| Cecropia | 10–20 `[S62]` | 白环干、烛台枝，叶 0.3–0.5 | 沙洲后第二带，近等高同龄 |
| Gynerium | 5–10，先锋带至 10–15 `[S46]` | 扇叶、羽穗 | 沙洲第一带，2–4 株/m² |
| Aguaje（Mauritia flexuosa） | 15–30，至 35；干径约 0.35 `[S63]` | **圆扇叶** 径 2–3，枯叶下垂，红鳞果 `#8C3B22` | 积水泥炭近纯林，100–250 株/ha |
| 走路棕榈（Socratea） | 12–20 | 带刺高跷根 1–2.5 | 下层常见 |
| Huasaí（Euterpe） | 12–22 | 细干、紫黑果 | 湿地 |
| 巴西坚果（Bertholletia） | 35–50 | 直干深裂，花椰菜冠 | 约 1.5 株/ha `[S64]`，仅高地，Madre de Dios |
| Shihuahuaco（Dipteryx） | 35–50 | 浅粉灰滑干，紫花 | 金刚鹦鹉巢树 |
| 绞杀榕 Ficus | 20–35 | 网格根 | 1–3 株/ha |
| Capirona（Calycophyllum） | 20–30 | **光滑亮绿到铜红干** `#7A5A34` | 河岸成群 |
| 木藤 | 径 0.05–0.3 | 垂索与环 | 大树 50% 有 |
| 王莲、浮草 | 叶径 1–2 / 0.1–0.5 | `#6F9A3F` | 仅静水，斑块 |

## 3 动物
速度、群量、活动时间无标记者为 `[通]`。关系：天=天敌，竞=竞争，猎=猎物，合=互利或跟随，无。

### 3.1 海与岛
| 种 | 体长 / 重 | 色与形 | 速度、群、时间 | 与鹈鹕 |
|---|---|---|---|---|
| 秘鲁鳀 | 8–18 cm / 5–35 g | 背蓝绿 `#2F5F66` 腹银 | 群 5–100 m；昼密夜散、夜近表层 | **猎**（主食） |
| 南美海狮 | 雄 2.6–3 m、300–350 kg；雌约 2 m、约 145 kg `[S65]` | 雄褐有鬃，雌黄褐 | 岸 2–8 km/h；水 15–25；每雄约 3–18 雌，秘鲁有类似求偶场的记录 `[S65]` | 竞；赶鱼时合 |
| 南美海狗 | 雄至 1.9 m、120–160 kg；雌至 1.5 m、40–50 kg `[S66]` | 深灰褐、尖吻 | 夜捕；产仔 11 月中–12 月中 `[S66]` | 竞 |
| 洪堡企鹅 | 56–70 cm / 2.9–6 kg `[S67]` | 单条黑胸带，粉色嘴基 | 游约 1.7–1.9 m/s `[S68]`；走 1–2 km/h；穴在鸟粪层 | 竞（弱） |
| 秘鲁鲣鸟 | 71–76 cm，翼展约 1.5 m / 1.3–1.5 kg `[S69]` | 白头白腹、褐背白斑 | 俯冲入水 2–4 m `[S69]`；巢 2–3 个/m² `[S70]` | 竞 |
| Guanay 鸬鹚 | 71–78 cm / 至 1.8 kg `[S71]` | 黑背白腹、红脸 | 巢约 3/m² `[S70]`；海面黑"筏"数百至数万；日食约 215–430 g `[S70][S72]` | 竞，抢巢地 |
| 红脚鸬鹚 | 约 75 cm / 1.3 kg | 灰、红脚、黄红嘴 | 单对，崖缝 | 无 |
| 印加燕鸥 | 39–42 cm / 180–210 g `[S73]` | 石板灰、**白胡须**、红嘴红脚 | 跟海狮、鲸豚、渔船捡碎 `[S73]`；巢在洞缝 | 合；抢碎鱼 |
| 黑背鸥、带尾鸥、灰鸥 | 45–65 cm / 0.4–1.1 kg | 白黑 / 黑尾带 / 灰 | 昼，码头 | **天**（卵与雏）`[通]` |
| 秘鲁潜鹱 | 约 22 cm / 200 g | 黑背白腹、矮胖 | 夜归洞穴 | **猎**（偶食幼鸟）`[S1]` |
| 暗色斑纹海豚 | 1.6–2.0 m / 70–85 kg | 灰白分层、短嘴 | 10–200 头，跃 | 合（赶鱼） |
| 宽吻海豚 | 2.5–3.3 m / 200–300 kg | 灰 | 5–30 头，近岸 | 合 |
| 座头鲸 | 12–15 m / 25–35 t | 黑、长白胸鳍 | 北部 7–10 月 `[S74]`；1–3 头 | 无；浪花提示 |
| 岸蟹 Grapsus、Ocypode | 3–8 cm | 红 `#B23A2A` / 沙色 | 沙上可达 2 m/s | 无 |

### 3.2 沙漠、loma、河谷
| 种 | 体长 / 重 | 色 | 行为 | 与鹈鹕 |
|---|---|---|---|---|
| Sechura 狐 | 50–78 cm+尾 / 3–5 kg | 浅灰、黑尾尖 | 暮夜单只；靠种子、荚、腐肉为主 `[S75]` | **天**（地巢、伤鸟） |
| 红头美洲鹫 | 65–75 cm，翼展 1.7 m / 1.5–2 kg | 黑、红头 | V 翼摇晃滑翔，沿滩 | 腐食、偷卵 |
| 黑美洲鹫 | 60–68 cm / 1.6–2.2 kg | 黑头 | 垃圾场、码头，5–50 只 | 竞（鱼渣） |
| 安第斯神鹫 | 翼展至 3.3 m / 约 11 kg，至 15 `[S76]` | 黑、白领、白翼上面 | 10 月前后有的飞到海岸吃海狮尸 `[S77]`；**历史上吃鸟岛雏鸟，因此被粪工驱杀** `[S76]` | **天**（雏） |
| 游隼 | 38–50 cm / 0.6–1.2 kg | 蓝灰 | 夏季（11–3 月） | 对成鸟无威胁 |
| 智利红鹳 | 1.0–1.3 m / 2–3.5 kg | 浅粉、灰腿红膝 | Paracas 湾数十至数百 | 无 |
| 穴居猫头鹰 | 19–25 cm / 150–200 g | 褐斑 | 昼立洞口，1–2 只 | 无 |
| 熔岩蜥 Microlophus | 15–30 cm | 灰褐斑 | 海滩吃藻蝇、端足类；晴才出 | 无 |
| 鹮、鹭、黑水鸡 | 35–100 cm | 各色 | 河口湿地 | 竞（弱） |
| 朱红霸鹟 | 14 cm / 14 g | 雄鲜红 `#D2261E`；利马有暗色型 | 田边树梢 | 无 |

### 3.3 西坡与 puna、冰缘
| 种 | 体长 / 重 | 色 | 速度、群 | 与鹈鹕 |
|---|---|---|---|---|
| 骆马 vicuña | 肩高 75–96 cm / 35–65 kg `[S78]` | 肉桂 `#C08A54`、白胸毛 | 近 50 km/h `[S78]`；1 雄 + 3–10 雌及仔；3200–4800 m | 无 |
| 羊驼、大羊驼 | 肩 0.85–1.2 m / 50–150 kg | 白褐黑、耳有彩线 | 牧群 20–200，日出出栏、日落归 | 无 |
| 北方兔鼠 viscacha | 30–45 cm+尾 / 0.9–1.6 kg `[S79]` | 灰、卷尾 | 岩堆群居，哨声报警；晨昏晒太阳 | 无 |
| 安第斯红鹳 | 1.0–1.4 m / 1.5–4 kg `[S80]` | 粉、黑后身、**黄腿** | 盐湖，10–1000 | 无 |
| 安第斯雁 | 70–80 cm / 2.7–3.6 kg | 白、黑翼尾 | 成对；Junín 约 3500 只 `[S32]` | 无 |
| 巨骨顶 | 48–60 cm / 2–2.5 kg | 黑、红脚 | 在浅湖堆 1–3 m 大草巢 | 竞水面 |
| 普纳鹮 | 50–60 cm | 紫黑 | 湿地边最显眼 `[S32]` | 无 |
| 山卡拉鹰 | 50–55 cm / 0.8 kg | 黑白、橙脸 | 走着翻石，2–4 只 | **天**（虚弱者） |
| 安第斯狐 | 60–115 cm / 5–13 kg | 灰、红腿 | 单只，暮晨 | **天** |
| 美洲狮 | 1–1.5 m / 40–65 kg | 灰褐 | 极少见，只留脚印 | **天**（地面） |
| 冰川雀（白翅） | 约 15 cm | 灰、白翅斑 | 报道在冰面筑巢 | 无 |

### 3.4 云雾林
| 种 | 体长 / 重 | 色 | 行为 | 与鹈鹕 |
|---|---|---|---|---|
| 安第斯动冠伞鸟 | 28–32 cm / 200–300 g `[S81]` | 雄橙红 `#E8471C`、盘状冠 | 1400–2400 m；晨昏求偶场 3–15 雄 `[推]` | 无 |
| 眼镜熊 | 0.9–2 m / 34–175 kg `[S82]` | 黑、奶油脸纹 | 单只，吃凤梨心，树上筑台 | 几乎不理 |
| 绒毛猴 | 40–65 cm / 5–10 kg | 灰褐 | 10–40 只，树冠 | 无 |
| 巨嘴鸟（灰胸） | 45–50 cm | 蓝灰胸、彩嘴 | 成对至小群 | 无 |
| 蜂鸟（多种） | 7–15 cm / 3–9 g | 闪绿紫 | 悬停，守花 | 无 |
| 绿咬鹃 | 30–35 cm / 150–200 g | 绿、红腹 | 静坐 | 无 |
| 鹰雕类 | 60–75 cm / 1–2 kg | 黑褐 | 低密度 | **天**（弱） |
| 大蓝闪蝶 | 翼 12–15 cm | 蓝闪 `#2F6FD0` | 沿溪、晴 | 无 |
| 长鼻浣熊、小型猫科 | 0.5–1 m / 3–8 kg | 褐 / 斑 | 地面，昼或夜 | **天**（卵、伤鸟） |

### 3.5 低地雨林
| 种 | 体长 / 重 | 色 | 行为 | 与鹈鹕 |
|---|---|---|---|---|
| 黑凯门 | 2.2–4.3 m，老雄过 5 m `[S83]` | 黑、黄带 | 湖岸静伏；夜眼反光橙红；突进 | **天**（最大威胁） |
| 眼镜凯门 | 1.2–2.2 m | 橄榄 | 沙洲 | 天（幼鸟） |
| 巨獭 | 1.5–1.8 m / 22–32 kg | 深褐、白喉斑 | 平均 5–6.5 只，最大 10 `[S84]`；占湖，吼叫驱赶 | **竞**，会围赶 |
| 粉河豚 | 雄均 2.3 m、154 kg；雌均 2 m、100 kg `[S85]` | 灰粉 `#D79A95` | 1–4 头，慢；主要在 Ucayali、Marañón 水系，**Manu 河段不放** `[推]` | 竞 |
| 食人鱼、鲶、脂鲤 | 15–40 cm；大鲶 1–2 m | 银红 / 灰 | 退水时集中牛轭湖 | **猎**（≤25–30 cm） |
| 水豚 | 1–1.3 m / 35–65 kg `[S86]` | 褐 | 均约 6，旱季可大群 `[S86]` | 无 |
| 麝雉 | 62–70 cm / 0.65–0.9 kg `[S87]` | 褐、蓝脸、竖冠 | 湖边灌丛 5–25 只，嘶叫、飞得笨 | 无 |
| 美洲豹 | 1.1–1.8 m / 57–113 kg `[S88]` | 金底玫瑰斑 | 晨昏沙洲 | **天** |
| 角雕 | 翼展 1.8–2.2 m / 雌 6–9 kg、雄 4–5.4 kg `[S89]` | 灰黑白、双冠 | 林内突袭；猎物为猴、树懒 | **天**（低概率） |
| 森蚺 | 常 3–5 m，纪录约 5.2 `[S90]` | 橄榄黑斑 | 水边伏击 | **天** |
| 金刚鹦鹉（红绿、绯红、蓝黄） | 80–95 cm / 0.9–1.7 kg | 各色 | 成对飞、晨聚黏土崖 | 无 |
| 大白鹭、可可鹭、黑领鹳 | 0.9–1.4 m | 白灰 | 沙洲、浅湖 | 竞 |
| 剪嘴鸥、大嘴燕鸥 | 38–46 cm | 黑白 | 沙洲巢（旱季 7–9 月） | 竞（弱） |
| 松鼠猴、吼猴 | 25–60 cm / 0.7–7 kg | 橙 / 锈红 | 20–100 / 3–8 只，黎明吼 | 无 |

## 4 秘鲁鹈鹕（Pelecanus thagus）

### 4.1 尺寸与外形
- 长 137–152 cm，翼展约 228 cm，重 5–7 kg `[S1]`；另一表写翼展 2.48 m `[S2]`。褐鹈鹕重 3.6–4.5 kg、翼展 2–2.3 m `[S2]`，**秘鲁种接近两倍重**。
- 比例 `[推]`：嘴长 35–42 cm（约全长 27%）；颈 S 形；站高 0.9–1.1 m；尾短圆；翼弦 0.33–0.38 m；蹼脚 4 趾全蹼。
- 与褐鹈鹕区别：更大；冠羽更长；翼上有大片银白板；喉囊蓝；嘴尖红更多 `[S1][S3][S4][S7]`。

### 4.2 颜色
文字来自 `[S3][S4][S7]`，色值 `[推]`。

| 部位 | 繁殖期 | 非繁殖期 | 幼鸟 |
|---|---|---|---|
| 体 | 深灰褐 `#4A4540`，腹有白羽轴细纹 | 稍淡 | 上褐 `#6A5645`，下白 `#D8D0C2` |
| 翼上覆羽 | 银白板 `#C9C8C2`，与黑飞羽 `#2B2826` 强对比 | 同，稍脏 | 褐 |
| 头 | 奶黄白 `#EFE3B8`，眼上嘴基微锈 | 白 | 暗白 |
| 后颈 | 黑至深红褐 `#3A211B`，颈侧一条白 | **全白** | 褐 |
| 颏喉 | 黑 | 黑 | 褐 |
| 冠羽 | 长 6–10 cm `[推]` | 短 | 无 |
| 嘴 | 角白 `#E2D6B4`、尖鲜红 `#C8352A`、基部黑与奶黄、黄钩 | 稍暗 | 灰黄 |
| 喉囊 | **亮蓝 `#3E7FA8` 带深色条纹** | 淡蓝 `#7C98A6` | 灰黄 |
| 脸皮 | 黑、多疣粒 | 同 | 灰，光滑 |
| 眼 | 淡蓝灰 | 同 | 深褐 |
| 脚 | 橄榄绿至暗黄 `#7F7A48` | 同 | 黄灰 |

- 成羽约 2 岁 `[S3]`。**玩家羽色可直接当年龄和季节的进度条** `[推]`。
- 磨损 `[推]`：飞羽尖褪褐、腹部沾粪白、嘴缘划痕、囊上寄生虫小点或裂口；旧羽新羽混杂，左右不对称。

### 4.3 飞行与捕食
- GPS（Lobos de Tierra，孵卵期）：地速均 41.4 km/h（11.5 m/s），瞬时至 80；顺风归程 50.4，逆风出程 40 `[S5]`。
- 每次出海均 11.2 h、总程约 152 km、最远均 41 km（极值 82.8）`[S5]`。
- **87% 的行程完全在夜间**：18:30 以后离岛，05:30–07:20 回来；海上中段 77% 时间浮着，像"坐等"表层鱼 `[S5]`。浮段中位约 2 min，飞段中位 43 s `[S5]`。
- 潜深约 2 m 以内，因此会捡其他海鸟、鲸豚赶上来的鱼，也抢食 `[S5]`。
- 俯冲：**不像褐鹈鹕从高处扎**，只从低处或直接在水面捞 `[S1]`。褐鹈鹕可从约 18 m 俯冲 `[S8]`。游戏 `[推]`：起冲 2–8 m、角 30–60°；高于 10 m 命中骤降、有撞击硬直；水面捞是主要方式。
- 起飞：助跑、重拍翼、双脚打水 `[S3]`；助跑 8–20 m，无风或满囊更长 `[推]`。落水双脚前伸。
- 编队 V 形或长列，拍与滑交替 `[S3]`；贴水面滑翔。褐鹈鹕滑翔时地效可省约 49% 诱导阻力 `[S9]`，利用浪坡上升气流约省 15–25% 运输成本 `[S91]`。游戏：离水 <2.3 m（一翼展）体力消耗 ×0.6–0.8。
- 拍频约 2–3 Hz `[推]`；常飞高 0–30 m，热泡中可更高。
- 喉囊：褐鹈鹕约 2.6–3 加仑（10–11 L）`[S92]`；秘鲁种取 12–14 L `[推]`。**是捞网不是仓库**：先排水（数秒到 1 min，此时鸥会抢），再吞。

### 4.4 食物
- 几乎只吃秘鲁鳀；至少占 80% `[S72]`，北部洪堡系统更高 `[S1]`。也去码头捡鱼渣内脏 `[S5]`。
- 偶吃别种雏鸟（皇家鸬鹚、潜鹱、灰鸥），甚至同种别家的雏 `[S1]`。
- **日食量：没查到本种实测**。褐鹈鹕至多约 4 磅（1.8 kg）/天 `[S92]`；按体重推本种 1.2–2.5 kg/天 `[推]`，约合 12 cm 鳀 80–170 条。
- 断食 `[推]`：健康成鸟 5–7 天明显虚弱，10–14 天濒死；幼鸟减半。

### 4.5 繁殖与寿命
- 产季主要 9–3 月 `[S1]`；2023–24 年集中在 10–4 月，12 月高峰 `[S6]`。卵 2–3，每枚约 150 g，隔约 48 h；孵 4–5 周 `[S1][S3]`。
- 巢是沙或鸟粪地上约 25 cm 的浅坑 `[S3]`；平坦地、海滩，几百到几千一团 `[S5]`。巢距没查到，取 0.8–1.5 m `[推]`。
- 雏 3–4 周结成"托儿所"，约 85 天出飞 `[S3]`。换班多在 07:00–10:30 `[S5]`。
- 雏体 `[推]`：裸粉灰 → 白绒 → 褐羽。
- 寿命：本种没查到；褐鹈鹕野生纪录 43 年，约 30% 活过第一年，不到 2% 过 10 年 `[S93]`。**难度的真实依据就在这里：七成新手第一年会死**。
- 声：成鸟平时几乎不叫，只嘶声和拍嘴；雏很吵 `[S3]`。

### 4.6 种群与死因
- 1953 年约 35 万；1988 年高峰 50.9 万；**1997 El Niño 从 30 万降到 1800**，随后主要靠智利鸟回流 `[S6]`。
- 2022-08 保护区内 125 794 只 → 2022-11 至 2023-05 禽流感死 39 633–47 414 只，保护区内降 31.5–37.6% `[S6]`。
- CMS 提案写 1973 年 34 万 → 2023 年 2412（−99.2%）`[S94]`；但 2023 年月度普查在 1652–46 046 间摆动 `[S6]`。**最低月不等于全部死亡**，很多是移走，别直接写成"只剩 1%"。
- 禽流感同期海狮死 5224 头（1–4 月，保护区）`[S95]`。症状 `[推]`：垂翼、歪颈、打转、不避人、沙滩成排尸体；人着防护服埋尸。
- **El Niño**：暖水使鳀变深、外移，成鸟弃巢，卵雏可全灭 `[S2]`；平均降 17%、35% 巢区弃用 `[S96]`。
- 2012 年北岸约 5000 只海鸟死，多为鹈鹕；主流解释是暖水使幼鸟够不到鱼，不是定论 `[S97]`。
- **油污**：2022-01 Ventanilla 溢油，鸬鹚、鲣鸟、企鹅受害 `[S98]`；鹈鹕只数没查到。油毁羽毛隔热，冷死、饿死、溺死 `[S99]`；救治后的褐鹈鹕存活仍偏低 `[S99]`。
- **渔网**：围网兼捕有记录 `[S94]`；刺网试验中灯光使海鸟缠网降 73.5% `[S100]`。鹈鹕年死亡数没查到。
- 其他：采粪与人登岛惊扰、偷猎 `[S6]`；鱼钩鱼线缠翅、囊裂 `[推]`。

### 4.7 热调节与水
- 热：喉囊颤动。褐鹈鹕 230–290 次/min，频率不随气温变 `[S101]`；多种鸟在体温/气温约 35–40 °C 起动，约 45 °C 时连续 `[S101]`。同时垂翼离体 `[S101]`。动画：嘴微张，囊以约 4–5 Hz 抖。
- 代价是失水：大型鸬鹚颤喉 8 h 可失去日摄水约 40% `[S101]`。
- 水：褐鹈鹕盐腺强，可喝海水 `[S10]`；本种推断相同。水分主要来自鱼 `[推]`。
- 冷：囊、翼缘、脚易冻伤（2008–09 年美国西北褐鹈鹕事件）`[S102]`。

### 4.8 进入各环境会怎样
先看事实：**未找到秘鲁鹈鹕在秘鲁高地或雨林的记录**。但近亲褐鹈鹕确有迷鸟到哥伦比亚安第斯（一只停留至少 161 天）、厄瓜多尔高地山谷和亚马逊内陆，常与飓风或 El Niño 有关 `[S10][S103]`。所以玩家"走得到但活不久"有现实影子。

| 环境 | 有依据 | 推断 | 日存活率起点 `[推]` |
|---|---|---|---|
| 冷海、鸟岛 | 主食在此；受鱼深度、流感、扰动影响 | 夜捕成功率高于昼 | 0.995 |
| 渔港、城市 | 捡鱼渣 `[S5]` | 线、狗、车、油；食物稳但致伤 | 0.99 |
| 沿海沙漠 | 颤喉散热但耗水 `[S101]` | 无鱼；地表 50–60 °C 烫蹼；热泡可省力；2–4 天须回海 | 0.96 |
| loma | — | 雾湿羽、能见度低撞坡；无食 | 0.96 |
| 河谷 | — | 小鱼虾可吃一点；电线、狗 | 0.97 |
| puna | 薄空气升力差、诱导功率升 `[S104]` | 4800 m 气压约 0.55、密度约 0.61 倍，所需速度与诱导功率各约 ×1.28；助跑 ×1.6；鳟鱼湖可觅食；夜冻 | 0.93 |
| 冰川 | 囊与脚冻伤 `[S102]` | 5200 m 密度约 0.59；下坡冷风；冰面打滑、几乎无食；停留按小时计 | 0.75 |
| 云雾林 | — | 2.3 m 翼展进不了林；羽湿、无热泡；只能走河道与滑坡 | 0.92 |
| 低地雨林 | 近亲迷鸟到过亚马逊 `[S10]` | 有鱼有湖，**饿不死但危险**：黑凯门、巨獭、寄生虫；白水看不见鱼，黑水和退水牛轭湖好捞；高温高湿使颤喉降温失效 | 0.95 |

- 高原适应：没有本种数据，不要宣称它能驯化。可做"停留 3 天惩罚减 30%"，注明是游戏设定 `[推]`。
- 生存事件与季节 `[推]`：El Niño 年海面 +2…+6 °C、鳀群下沉到 10 m 以下、沙漠却下雨开花、huaico 冲路——**海里饿死、陆上开花同时发生**。

## 5 没查到或有冲突
- 没查到：本种日食量、寿命、巢密度、拍频、海拔极限；鳀群米制尺寸；Manu 与 Madre de Dios 曲流速率和冠层实测高；仙人掌每公顷株数；ichu 簇高与盖度；风蚀丘尺寸；冰裂缝尺寸；黄崖成分；鹈鹕油污与渔网年死亡数。
- 冲突：Huacachina 沙丘高；舔食崖高；繁殖期后颈色（黑 / 深红褐）；翼展（2.28 / 2.48 m）；全国冰川损失；2023 年种群最低值的含义。
- 打不开：CMS 提案 PDF、eBird、BirdLife 原页（拒绝访问或限流），只用了检索摘要。

## 6 来源
- S1 https://en.wikipedia.org/wiki/Peruvian_pelican
- S2 https://datazone.birdlife.org/species/factsheet/peruvian-pelican-pelecanus-thagus/text ；对比表 https://www.wikipedia.org/wiki/Pelican
- S3 https://www.oiseaux-birds.com/card-peruvian-pelican.html
- S4 https://ebird.org/species/perpel1/PE
- S5 https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0019966
- S6 https://marineornithology.org/PDF/53_2/53_2_217-221.pdf
- S7 https://www.museum.lsu.edu/~Remsen/SACCprop271.htm
- S8 https://www.audubon.org/magazine/10-fun-facts-about-brown-pelican
- S9 https://cob.silverchair.com/jeb/article/135/1/431/5448/Induced-Drag-Savings-From-Ground-Effect-and
- S10 https://en.wikipedia.org/wiki/Brown_pelican
- S11 https://en.wikipedia.org/wiki/Humboldt_Current ；叶绿素见 S12 同批检索
- S12 https://scientiamarina.revistas.csic.es/index.php/scientiamarina/article/view/5547 ；https://pmc.ncbi.nlm.nih.gov/articles/PMC2862015
- S13 https://en.wikipedia.org/wiki/Lomas ；https://en.wikipedia.org/wiki/Atiquipa_District
- S14 https://www.minam.gob.pe/cambioclimatico/wp-content/uploads/sites/11/2015/01/Gesti%C3%B3n-del-Agua-y-biodiversidad-em-Lomas-LACHAY.pdf
- S15 https://en.wikipedia.com/wiki/Garua ；https://www.jw.org/en/library/magazines/g20030522/It-Never-Rains-in-Lima （弱来源）
- S16 https://www.keybiodiversityareas.org/site/factsheet/14820/site
- S17 https://link.springer.com/article/10.1007/s12517-023-11238-y （转引 Finkel；检索摘要未写明篇目，最可能是此篇）
- S18 https://asprs.org/wp-content/uploads/pers/1961journal/jun/1961_jun_439-444.pdf （摘要级，OCR 不清；火山灰说法的具体篇目未定位）
- S19 https://repositorio.promperu.gob.pe/bitstreams/a9a83ea8-13d0-41b5-b200-94a2da85bcde/download ；https://atlasobscura.com/places/cerro-blanco
- S20 https://en.wikipedia.com/wiki/Huacachina ；https://larepublica.pe/sociedad/2020/06/21/coronavirus-en-peru-laguna-huacachina-se-esta-secando-por-falta-de-sistema-de-bombeo ；https://www.frommers.com/destinations/ica/active-pursuits/
- S21 https://elcomercio.pe/peru/ica/erosion-falta-agua-secan-huacachina-316536-noticia/
- S22 https://andina.pe/ingles/noticia-nat-geo-selects-south-americas-seven-natural-wonders-is-there-a-peruvian-destination-1036311.aspx ；https://mappingmegan.com/red-beach-playa-roja
- S23 https://repositorio.igp.gob.pe/server/api/core/bitstreams/d52b6274-04de-4610-ab3a-ae29a1236458/content
- S24 https://www.infobae.com/peru/2023/06/12/paracas-ica-vientos-muy-fuertes-asustan-a-poblacion-anticiclon-del-pacifico/
- S25 https://en.wikipedia.org/wiki/Pisco_Basin
- S26 https://en.wikipedia.com/wiki/Nazca_Lines ；https://www.worldhistory.org/article/665/nazca-lines/
- S27 https://www.discovermagazine.com/the-enigma-of-perus-nazca-lines-giant-geoglyphs-etched-in-desert-sand-41885
- S28 https://www.history.com/articles/nazca-lines
- S29 https://en.wikipedia.com/wiki/Paracas_Candelabra
- S30 https://en.wikipedia.org/wiki/Coastal_Batholith_of_Peru
- S31 https://www.redalyc.org/pdf/341/34130203.pdf ；https://www.redalyc.org/pdf/341/34141082002.pdf （同批检索，篇目对应未逐一确认）
- S32 https://datazone.birdlife.org/site/factsheet/lago-de-junín-iba-peru/details ；https://www.exoticbirding.com/peru/lake-junin/special-birds.html
- S33 https://en.wikipedia.com/wiki/Vinicunca ；https://www.iflscience.com/why-is-rainbow-mountain-so-vibrantly-colorful-82010
- S34 https://tc.copernicus.org/articles/8/359/2014/tc-8-359-2014.pdf
- S35 https://en.wikipedia.org/wiki/Quelccaya_Ice_Cap
- S36 https://paleo.ltrr.arizona.edu/slidesets/icecore-lowlat/lowlat03.txt
- S37 https://en.wikipedia.org/wiki/Qori_Kalis_Glacier ；https://tc.copernicus.org/preprints/tc-2016-40/tc-2016-40.pdf ；https://byrd.osu.edu/sites/default/files/Brecher_1992.pdf
- S38 https://tc.copernicus.org/articles/18/4633/2024/tc-18-4633-2024.pdf
- S39 https://repositorioacademico.upc.edu.pe/handle/10757/686713
- S40 https://www.natureworldnews.com/articles/74473/20261214/peru-has-lost-59-its-glacier-area-since-1962-new-national-inventory-finds.htm ；https://www.infobae.com/peru/2026/06/09/peru-perdio-cerca-del-42-de-su-superficie-glaciar-en-seis-decadas-especialista-del-inaigem-alerta-sobre-los-riesgos-del-deshielo/
- S41 https://en.wikipedia.org/wiki/Lake_69 ；https://www.wikipedia.com/wiki/Palcacocha ；https://meetingorganizer.copernicus.org/EGU2017/EGU2017-14740.pdf
- S42 https://www.birdforum.net/opus/Manu_Road
- S43 https://int-res.com/abstracts/cr/v55/n1/p17-32 ；https://cris.unibo.it/retrieve/e1dcb335-c940-7715-e053-1705fe0a6cc9/nph.14189.pdf ；https://bg.copernicus.org/articles/11/843/2014/bg-11-843-2014.pdf （同批检索）
- S44 https://mdpi.com/2073-4441/14/19/3059
- S45 https://efi.eng.uci.edu/papers/efg_178.pdf ；https://efi.eng.uci.edu/papers/efg_177.pdf
- S46 https://repository.si.edu/server/api/core/bitstreams/70974f2f-f51c-4888-8a11-f0ab3166ec97/content （同批检索）
- S47 https://dukespace.lib.duke.edu/items/125b08bc-754b-44d9-8e8c-4eca5c09812d
- S48 https://www.wikipedia.org/wiki/Whitewater_river_(river_type)
- S49 https://eprints.whiterose.ac.uk/191393/ ；https://repositorio.unesp.br/bitstreams/1541e004-247d-457c-9fad-7b52c365015f/download
- S50 https://core.ac.uk/download/14984401.pdf （同批检索，篇目待确认）
- S51 https://vetmed.tamu.edu/macawproject/wp-content/uploads/sites/45/2019/03/brightsmith_and_villalobos_2011_clay_lick_behavior.pdf ；https://www.tambopatalodge.com/en/jungle-blog/macaw-and-parrot-clay-licks-a-highlight-among-the-amazons-many-attractions
- S52 https://pmc.ncbi.nlm.nih.gov/articles/PMC11199605 ；https://pmc.ncbi.nlm.nih.gov/articles/PMC10631034
- S53 https://doi.org/10.1017/S1045663500002650
- S54 https://en.wikipedia.org/wiki/Totora_(plant)
- S55 https://en.wikipedia.org/wiki/Neoraimondia_arequipensis
- S56 https://en.wikipedia.org/wiki/Puya_raimondii ；https://www.frontiersin.org/articles/10.3389/fcosc.2024.1349553
- S57 https://www.mdpi.com/2223-7747/14/22/3537 ；https://pmc.ncbi.nlm.nih.gov/articles/PMC4023064
- S58 https://pubs.usgs.gov/publication/70218297 ；https://peerj.com/articles/843 ；https://en.wikipedia.org/wiki/Yareta
- S59 https://informahealthcare.com/doi/full/10.1657/AAAR0014-060 ；https://doi.org/10.1672/ucrt083-204 （同批检索）
- S60 https://dialnet.unirioja.es/descarga/articulo/6648933.pdf （同批检索）
- S61 https://wikiwand.com/en/articles/Ceiba_pentandra ；https://www.dimensions.com/element/kapok-large-ceiba-pentandra ；https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=658
- S62 https://en.wikipedia.org/wiki/Cecropia ；https://www.eol.org/pages/5719303/articles
- S63 https://scalar.usc.edu/works/plants-and-people/muritia-flexuosa-habitat---amazon-wetlands-and-llanos
- S64 https://pmc.ncbi.nlm.nih.gov/articles/PMC6647473 （同批检索）
- S65 https://en.wikipedia.org/wiki/South_American_sea_lion
- S66 https://animaldiversity.org/accounts/Arctocephalus_australis ；https://gbif.org/species/195723753
- S67 https://en.wikipedia.org/wiki/Humboldt_penguin
- S68 https://sora.unm.edu/sites/default/files/MO_27_67-76.pdf （同批检索）
- S69 https://animaldiversity.org/accounts/Sula_variegata ；https://www.colorado.edu/lab/taylor/sites/default/files/attached-files/zavalaga_et_al._2009.pdf
- S70 https://sora.unm.edu/sites/default/files/journals/auk/v100n03/p0680-p0688.pdf ；https://en.wikipedia.org/wiki/Guanay_cormorant ；https://scholarspace.manoa.hawaii.edu/items/447ab752-5b33-4052-9058-3ef50263b6fd/full
- S71 https://www.sealifebase.ca/summary/83757
- S72 https://calcofi.org/downloads/publications/calcofireports/v11/Vol_11_Jordan.pdf
- S73 https://en.wikipedia.org/wiki/Inca_tern ；https://datazone.birdlife.org/species/factsheet/inca-tern-larosterna-inca/text
- S74 https://peru.info/en-us/tourism/news/3/48/experience-the-pacific-whalewatching-season
- S75 https://en.wikipedia.org/wiki/Sechuran_fox
- S76 https://en.wikipedia.org/wiki/Andean_condor ；https://peregrinefund.org/explore-raptors-species/Andean_Condor
- S77 https://peru.wcs.org/en-us/Wildlife/Andean-Condor.aspx
- S78 https://en.wikipedia.org/wiki/Vicu%C3%B1a ；https://www.fao.org/4/T0750E/t0750e0m.htm
- S79 https://en.wikipedia.org/wiki/Northern_viscacha
- S80 https://en.wikipedia.org/wiki/Andean_flamingo
- S81 https://animals.sandiegozoo.org/node/543 ；https://www.oiseaux-birds.com/card-andean-cock-of-the-rock.html
- S82 https://animaldiversity.org/accounts/Tremarctos_ornatus/
- S83 https://en.wikipedia.org/wiki/Black_caiman
- S84 https://iucnosgbull.org/Volume21/Groenendijk_Hajek_2004.pdf ；https://iucnosgbull.org/Volume19/Groenendijk_Hajek_2002.pdf
- S85 https://animaldiversity.org/accounts/Inia_geoffrensis
- S86 https://ielc.libguides.com/sdzg/factsheets/capybaras ；https://www.nhm.ac.uk/discover/things-you-might-not-know-about-capybaras.html
- S87 https://en.wikipedia.org/wiki/Hoatzin
- S88 https://ielc.libguides.com/sdzg/factsheets/jaguar
- S89 https://animals.sandiegozoo.org/node/120 ；https://en.wikipedia.org/wiki/Harpy_eagle
- S90 https://en.wikipedia.org/wiki/Green_anaconda
- S91 https://pmc.ncbi.nlm.nih.gov/articles/PMC7983403
- S92 https://nationalzoo.si.edu/node/6826 ；https://www.allaboutbirds.org/guide/Brown_Pelican/food
- S93 https://www.eol.org/pages/45509060/articles ；https://nc.audubon.org/node/8546
- S94 https://www.cms.int/sites/default/files/document/cms_cop14_doc.31.4.6_proposal-inclusion-peruvian-pelican_e.pdf ；https://www.cms.int/sites/default/files/document/2025-11/cms_cop15_doc.31.3.11_ca_peruvian-pelican_e_0.docx
- S95 https://wwwnc.cdc.gov/eid/article/29/12/23-0192_article
- S96 https://archimer.ifremer.fr/doc/00626/73784/75128.pdf （同批检索，篇目待确认）
- S97 https://channel4.com/news/what-is-behind-mass-pelican-and-dolphin-deaths-in-peru ；https://csmonitor.com/Science/2012/0509/What-s-causing-mass-pelican-and-dolphin-deaths-in-Peru
- S98 https://www.infobae.com/en/2022/03/15/dead-birds-and-unemployed-fishermen-two-months-after-spill-in-peru
- S99 https://www.ucdavis.edu/news/few-pelicans-survive-oil-cleanup-researchers-report ；https://mun.ca/serg/oil.html
- S100 https://community.rspb.org.uk/getinvolved/b/albatross/posts/pink-footed-sheawater-bycatch-in-peru-s-small-scale-gillnet-fishery （同批检索）
- S101 https://sora.unm.edu/sites/default/files/journals/condor/v070n01/p0031-p0034.pdf ；https://thebdi.org/?p=34240 ；https://open.uct.ac.za/bitstream/11427/12815/1/thesis_sci_2014_campbell_g.pdf
- S102 https://www.birdrescue.org/?p=222 ；https://baynature.org/magazine/archive/brown-pelicans-victims-of-extreme-weather/
- S103 https://neotropicalbirdclub.org/wp-content/uploads/2017/12/C32-Jahn-et-al.pdf ；https://link.springer.com/article/10.1007/BF03544304
- S104 https://resolver.caltech.edu/CaltechAUTHORS:20110128-133836332
