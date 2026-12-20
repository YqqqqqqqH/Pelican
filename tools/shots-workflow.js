export const meta = {
  name: 'cyber-pelican-shots',
  description: 'Implement the storyboard shots in parallel groups (WebGL SDF shaders), adversarially review+fix each group visually, and compose the synthesized audio score',
  phases: [
    { title: 'Implement', detail: 'one agent per shot group writes and visually iterates its shots' },
    { title: 'Review', detail: 'a fresh demanding reviewer critiques renders and fixes each group' },
    { title: 'Audio', detail: 'WebAudio score + sound design for the whole film' },
  ],
}

const SB = args.storyboard
const ROOT = 'C:/Users/Yqh/Desktop/Opus/cyber'
const groups = {}
for (const s of SB.shots) (groups[s.group] = groups[s.group] || []).push(s)
const G = Object.keys(groups).sort().map(k => ({ key: k, shots: groups[k] }))

const overview = SB.shots.map(s => `- ${s.id}「${s.name}」${s.duration}s [组${s.group}]：${s.action.slice(0, 160)}`).join('\n')
const bible = `片名：${SB.title_cn} / ${SB.title_en}
梗概：${SB.logline}
世界观：${SB.world}
鹈鹕设定：${SB.pelican_design}
色板：${SB.palette.map(p => p.hex + ' ' + p.role).join('；')}
全片镜头一览（按顺序）：
${overview}`

const shotSpec = s => `### ${s.id}「${s.name}」 时长 ${s.duration} 秒（必须严格等于这个值）
- 机位/运动：${s.camera}
- 画面与动作：${s.action}
- 光线氛围：${s.lighting}
- 惊艳瞬间：${s.wow}
- 叠加层/字幕：${s.overlay}
- 声音（供参考，不需要你实现）：${s.audio}
- 入场转场：${s.transition_in}
- 关键词：${s.keywords.join('、')}
- 实现要点：${s.tech}`

const COMMON = `你是一名顶级的实时图形 / 电影特效工程师，正在为一部「单 HTML 文件、WebGL2 光线步进实时渲染」的赛博朋克短片实现镜头。
工作目录：${ROOT}
**第一步必须完整阅读**：${ROOT}/ENGINE.md（开发手册：API、后期参数、共享库、构建/截图/NaN 检查流程、画面质量标准），以及 src/shots/_example.js（完整示例）、src/lib.glsl、src/pelican.glsl、src/00_head.js。
用户对上一版的评价是“整个画面都是由众多规则的几何图形拼接堆叠而成，非常生硬”。这一版必须是电影级质感：光影、雾、雨、反射、景深、细节纹理、运镜都要到位。

全片设定（保持一致）：
${bible}
`

const IMPL_SCHEMA = {
  type: 'object',
  properties: {
    shots: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, file: { type: 'string' }, duration: { type: 'number' }, bench_ms: { type: 'number' }, nancheck_clean: { type: 'boolean' }, notes: { type: 'string' } }, required: ['id', 'file', 'duration', 'bench_ms', 'nancheck_clean', 'notes'] } },
    contact_sheet: { type: 'string', description: '最终联系表 PNG 的绝对路径' },
    shared_issues: { type: 'string', description: '共享文件里发现的问题或希望增加的公共函数（没有就写“无”）' },
    self_assessment: { type: 'string', description: '对照分镜和质量标准的自评：哪些做到了，哪些妥协了' },
  },
  required: ['shots', 'contact_sheet', 'shared_issues', 'self_assessment'],
}
const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    issues: { type: 'array', items: { type: 'object', properties: { shot: { type: 'string' }, problem: { type: 'string' }, severity: { type: 'string', enum: ['critical', 'major', 'minor'] }, fixed: { type: 'boolean' }, how: { type: 'string' } }, required: ['shot', 'problem', 'severity', 'fixed', 'how'] } },
    final_contact_sheet: { type: 'string' },
    verdict: { type: 'string', description: '修复后的总体评价，以及仍然存在的问题' },
  },
  required: ['issues', 'final_contact_sheet', 'verdict'],
}

const implPrompt = g => COMMON + `
## 你的任务：实现第 ${g.key} 组镜头：${g.shots.map(s => s.id).join('、')}

${g.shots.map(shotSpec).join('\n\n')}

## 要求
1. 每个镜头写成 ${ROOT}/src/shots/<ID>.js（文件名=镜头 ID），使用 SHOT({...}) API。dur 必须与分镜一致。只创建/修改你这一组的镜头文件，**不要修改任何共享文件或其他组的镜头**。
2. 同组镜头若共享同一场景/资产（同一座立交桥、同一列列车、同一辆车、同一个事件的不同机位），要保证造型、尺寸、灯光、色调在各镜头间完全一致：可以在各自的 frag 里复制同一段 GLSL 场景代码。
3. 构建只打包你的镜头：node tools/build.js --only ${g.shots.map(s => s.id).join(',')} --out dist/dev-${g.key}.html
4. 用 tools/snap.js 截联系表（每个镜头至少 4 个时间点，覆盖开头/中段/关键瞬间/结尾），用 Read 工具亲眼查看 PNG；再用 still 模式截 1280×720 大图检查细节。NANCHECK 必须 NaN=0 Inf=0。
5. 至少进行 4 轮「截图 → 挑毛病 → 修改」迭代。挑毛病的视角：像不像电影剧照？光够不够戏剧化？有没有生硬的纯几何体/大面积单色？空气感（雾、雨、辉光）够不够？构图是否有前中后景层次？运动是否连贯有节奏？文字是否正确美观？有没有穿模、噪点、色带、步进伪影（表面破洞、阶梯纹）？
6. 用 bench 测性能（node tools/snap.js dist/dev-${g.key}.html "bench=${g.shots.map(s => s.id).join(',')}&n=4" out/bench-${g.key}.png --w 640 --h 360）。示例镜头约 750 ms/帧；尽量控制在 1500 以内，超过就优化（包围体、减少步数、远景用解析光效）或设置 cost。
7. 截图文件放在 ${ROOT}/out/${g.key}/ 下。最终联系表命名 ${ROOT}/out/${g.key}/final.png（每个镜头 3–4 帧）。
8. 叠加层文字、字幕按分镜给的中文文案实现，排版要有电影/科技界面的质感。
完成后按 schema 汇报。`

const reviewPrompt = (g, r) => COMMON + `
## 你的角色：苛刻的总导演兼视效总监（对抗性审查 + 直接修复）
第 ${g.key} 组镜头（${g.shots.map(s => s.id).join('、')}）已由另一位工程师实现，文件在 ${ROOT}/src/shots/ 下。他的自述如下（可能过于乐观，不要轻信）：
${r ? JSON.stringify(r).slice(0, 3000) : '（实现者没有返回汇报，请直接检查文件是否存在、能否编译）'}

分镜要求：
${g.shots.map(shotSpec).join('\n\n')}

## 你要做的
1. 构建：node tools/build.js --only ${g.shots.map(s => s.id).join(',')} --out dist/review-${g.key}.html；对每个镜头截至少 6 个时间点的联系表 + 至少 2 张 1280×720 大图，亲眼仔细看（截图放 ${ROOT}/out/${g.key}/review-*.png）。
2. 以“这能不能放进院线预告片”的标准，列出所有问题：与分镜不符、不够惊艳、生硬的几何感、光影平淡、缺少空气感、构图问题、穿模/破面/噪点/NaN、文字错误或排版廉价、镜头运动呆板、同组镜头不一致、时长不对、性能超标（bench 明显 >1500ms/帧 @640×360 且未设 cost）。
3. **直接修改镜头文件修复问题**（只能改这一组的镜头文件，不改共享文件），每修一轮都重新构建截图确认，直到你满意或确实受技术限制。至少完成 3 轮修复迭代。
4. 最终联系表保存为 ${ROOT}/out/${g.key}/final-reviewed.png。
按 schema 汇报每个问题（是否已修、怎么修的）与最终评价。`

const AUDIO_SCHEMA = {
  type: 'object',
  properties: { file: { type: 'string' }, design: { type: 'string', description: '配乐与音效设计说明（按镜头）' }, tested: { type: 'string', description: '如何验证的、结果如何' } },
  required: ['file', 'design', 'tested'],
}
const audioPrompt = COMMON + `
## 你的任务：为整部片子写声音（配乐 + 音效），全部用 WebAudio 实时合成，不允许任何外部音频文件
输出文件：${ROOT}/src/95_audio.js（只写这一个文件；构建脚本会自动把它放在镜头之后、引擎主循环之前）。

### 引擎调用约定（必须实现这个全局对象）
\`\`\`js
const AUDIO = {
  init(),                       // 用户点击后调用，可重复调用（只初始化一次）。创建 AudioContext、总线、混响等
  setOn(on),                    // 开/关（暂停时也会调用 setOn(false)）——总音量平滑淡入淡出，同时停掉/恢复持续音床
  seek(gt),                     // 跳转到全片时间 gt（秒）：停掉所有正在播放的长音，从 gt 处重新开始调度（持续的音床要立即按当前镜头状态恢复）
  update(gt, playing, shot, lt) // 每帧调用：gt 全片时间，shot 当前镜头对象（有 id/t0/dur/name 字段），lt 镜头内时间。用 lookahead 调度（如提前 0.1 秒）把即将发生的音符/音效精确排到 AudioContext 时间轴上，不能重复触发，也不能因帧率波动漏掉
};
\`\`\`
运行时可以读取全局 SHOTS 数组（每个元素有 id、t0、dur），用镜头 ID + 镜头内时间来定位音效，这样镜头时长微调也不会错位。全片时间轴（以分镜为准，各镜头时长）：
${SB.shots.map(s => `${s.id} ${s.duration}s：${s.name}；声音：${s.audio}`).join('\n')}

整体音乐概念：${SB.music}

### 设计要求
- 电影级声音设计：持续的雨声床（多层滤波噪声：远处的白噪雨幕 + 近处的雨滴噼啪 + 屋檐滴水），城市低频嗡鸣，远处警笛、车流呼啸（多普勒）、列车轰鸣与刹车尖啸、霓虹灯管的电流嗡声、HUD 提示音、心跳低音、雷声、慢动作时的音高下沉/低通、闪白转场的冲击 + 混响尾。
- 配乐：80 年代复古未来合成器（Vangelis CS-80 式铜管 pad：锯齿波 + 失谐 + 慢起音 + 低通 + 大混响 + 轻微音高颤动；还有 Juno 式和弦、琶音器、TR-808 式鼓），与现代感的冷硬低频脉冲形成对照。情绪曲线严格跟随分镜的三幕结构，高潮处有大的音乐爆点，结尾留白。
- 音量平衡：用总线压缩器防止削波；对白级的字幕时刻适当压低音乐。
- 节点统一用一个 master gain，setOn 时平滑淡入淡出。避免创建无限增长的节点（用完的源要 stop，并断开）。
- 预生成噪声缓冲与混响冲激响应（init 时生成一次）。

### 验证（必须做）
1. node tools/build.js --out dist/audio-test.html（会打包所有已存在的镜头；如果有镜头文件暂时编译不过不影响你）然后 node -e 做 JS 语法检查。
2. 写一个临时测试页（放在 ${ROOT}/out/audio/ 下），在无头 Chrome 中用 OfflineAudioContext 或者对你的调度器做离线渲染/模拟：把全片按时间推进调用 update，统计每个镜头触发了哪些事件、总线峰值是否削波、有没有异常（NaN、节点数暴涨）。用 "C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --enable-logging=stderr --v=0 --autoplay-policy=no-user-gesture-required 运行，读控制台输出。
3. 汇报设计说明与验证结果。`

phase('Implement')
const audioP = agent(audioPrompt, { label: 'audio', phase: 'Audio', schema: AUDIO_SCHEMA }).catch(e => ({ error: String(e) }))
const results = await pipeline(
  G,
  g => agent(implPrompt(g), { label: 'impl:' + g.key, phase: 'Implement', schema: IMPL_SCHEMA }),
  (r, g) => agent(reviewPrompt(g, r), { label: 'review:' + g.key, phase: 'Review', schema: REVIEW_SCHEMA }).then(v => ({ group: g.key, impl: r, review: v }), e => ({ group: g.key, impl: r, error: String(e) })),
)
const audio = await audioP
return { results, audio }
