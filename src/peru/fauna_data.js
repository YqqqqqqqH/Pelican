// 物种表与分布表。brain：graze 吃草群 / small 钻洞小兽 / pred 猎手与狗猫 / lion 海狮 / croc 凯门 / snake 蚺 / tree 树上兽 / ceta 鲸豚 / bird 鸟 / slow 龟蛙蟹蜥
// act：day / night / dusk（晨昏）/ all；fl 惊逃距离（米，玩家是一只鹈鹕，多数大兽不怕）；hp；cry [素材, 音量, 速率, 平均隔秒]
const T = (...a) => a, G4 = [[1, 1, 1], [.72, .62, .52], [1.25, 1.25, 1.2], [.35, .30, .28]];
export const SP = {
  // 海岸
  pelican: { k: 'pelican', br: 'bird', st: 'form', v: 11, n: '一群鹈鹕。认得，又不认得。', fl: 0, hp: 60, R: 260 },
  guanay: { k: 'guanay', br: 'bird', st: 'form', v: 14, n: '黑背白肚，站满一整面坡。一起飞的时候天会暗一下。', fl: 5, hp: 24, food: 'feather', cry: T('v_duck0', .16, .6, 9) },
  booby: { k: 'booby', br: 'bird', st: 'plunge', v: 13, n: '从三十米高处折起翅膀往下掉。它们掉在哪，鱼就在哪。', fl: 3, hp: 26, food: 'feather', cry: T('v_goose1', .16, 1.5, 12) },
  tern: { k: 'tern', br: 'bird', st: 'plunge', v: 9, n: '脸上两撇白胡子。总在海狮嘴边捡碎的。', fl: 4, hp: 10, food: 'feather', cry: T('gullcry', .12, 1.9, 9) },
  grisgull: { k: 'grisgull', br: 'bird', st: 'flap', v: 9, n: '灰色的鸥。浪退它追，浪来它跑。夜里飞进沙漠去睡。', fl: 4, hp: 14, food: 'feather', cry: T('gullcry', .14, 1.35, 10) },
  kelpgull: { k: 'kelpgull', br: 'bird', st: 'flap', v: 10, n: '背黑，嘴黄，偷蛋的。', fl: 2.5, hp: 20, food: 'feather', thief: 1, cry: T('gullcry', .22, 1, 8) },
  penguin: { k: 'penguin', br: 'bird', st: 'none', v: 0, n: '不会飞的鸟。它在水里比我在天上快。', fl: 6, hp: 30, food: 'feather', cry: T('v_goose3', .22, .62, 14) },
  sealion: { k: 'lion', br: 'lion', n: '海狮，母的。睡觉时翻着肚皮，一下水就换了个样。', fl: 0, hp: 160, run: 2.4, swim: 6.5, cry: T('v_goose0', .3, .52, 11) },
  bull: { k: 'bull', br: 'lion', n: '海狮王。一圈礁石都是他的，包括我脚下这块。', fl: 0, hp: 320, run: 3.4, swim: 7.5, dmg: 16, cry: T('v_goose2', .5, .34, 9) },
  dolphin: { k: 'dolphin', br: 'ceta', n: '一排灰背从浪里翻出来，又翻回去。', fl: 0, hp: 200, swim: 5.5, R: 420 },
  whale: { k: 'whale', br: 'ceta', n: '一座岛吸了口气，沉下去了。', fl: 0, hp: 9999, swim: 1.8, R: 700 },
  crab: { k: 'crab', br: 'slow', n: '红螃蟹。我低头它就不在了。', fl: 2.2, hp: 4, run: 1.1, food: 'crab', hide: 1 },
  ghostcrab: { k: 'crab', br: 'slow', tint: [[1.9, 2.3, 2.2]], sc: [.5, .7], n: '沙滩上有洞，洞口有两根眼柄。', fl: 4, hp: 3, run: 1.8, food: 'muymuy', hide: 1 },
  // 城市
  dog: { k: 'dog', br: 'pred', pack: 1, n: '没有主人的狗。它们先看我的喉囊，再看我。', act: 'all', hp: 55, run: 7.2, walk: 1.5, dmg: 7, see: 15, tint: G4, stripe: [0, .62], sc: [.82, 1.12] },
  cat: { k: 'cat', br: 'small', n: '墙头上的猫。看了我很久，决定不值得。', act: 'dusk', fl: 4.5, hp: 22, run: 7, walk: .8, tint: T([.55, .5, .46], [1, .72, .42], [.12, .11, .11], [1, 1, 1]), stripe: [0, 1] },
  rat: { k: 'rat', br: 'small', n: '有垃圾就有它们。夜里它们管这条街。', act: 'night', fl: 5, hp: 4, run: 3.2, walk: .5, food: 'guts', hide: 1, gnaw: 1 },
  pigeon: { k: 'pigeon', br: 'bird', st: 'flap', v: 11, n: '鸽子。教堂归它们，面包屑也归它们。', fl: 2.6, hp: 8, food: 'feather', tint: T([1, 1, 1], [.7, .7, .74], [1.5, 1.45, 1.4], [1.05, .8, .66]), cry: T('v_duck3', .07, .55, 14) },
  blackv: { k: 'blackv', br: 'bird', st: 'soar', v: 9, n: '黑头鹫蹲在屋檐上。它们不急。', fl: 5, hp: 34, food: 'feather', scav: 1 },
  // 荒漠与雾丘
  desertfox: { k: 'fox', br: 'pred', n: '沙子色的狐狸。它闻过我的窝。', act: 'dusk', fl: 7, hp: 30, run: 7.5, walk: 1.2, see: 26, sneak: 1, tint: T([1.05, 1, .92]), sc: [.85, .95], prey: ['vizcacha', 'cuy', 'rat', 'lizard', 'owl'], cry: T('bark', .16, 1.7, 60) },
  owl: { k: 'owl', br: 'bird', st: 'flap', v: 7, n: '住在洞里的鸟。站得笔直，头转过来，身子没动。', fl: 7, hp: 10, food: 'feather', burrow: 1, cry: T('chirp3', .12, .42, 16) },
  turkeyv: { k: 'turkeyv', br: 'bird', st: 'soar', v: 9, n: '红头鹫。翅膀举成一个浅 V，左右晃。它闻得到我闻不到的。', fl: 6, hp: 32, food: 'feather', scav: 1 },
  flamingo: { k: 'flamingo', br: 'bird', st: 'form', v: 13, n: '粉红色，头朝下吃饭。起飞要跑很久，和我一样。', fl: 16, hp: 26, food: 'feather', water: 1, cry: T('v_goose2', .12, 1.25, 14) },
  lizard: { k: 'lizard', br: 'slow', n: '石头上的小蜥蜴在做俯卧撑。对面那只也在做。', act: 'day', fl: 2.4, hp: 3, run: 2.2, hide: 1 },
  caracara: { k: 'caracara', br: 'bird', st: 'soar', v: 10, n: '黄腿的隼。走路像在检查什么。', fl: 8, hp: 20, food: 'feather', scav: 1, cry: T('chirp2', .16, .45, 20) },
  // 安第斯
  llama: { k: 'llama', br: 'graze', n: '大羊驼。耳朵上系着红毛线。靠太近会被吐口水。', fl: 0, hp: 200, run: 5, walk: .7, tint: T([1, 1, 1], [.62, .46, .34], [.86, .74, .6], [.3, .24, .2]), sc: [.92, 1.05], food: 'wool', cry: T('v_duck2', .12, .42, 30) },
  alpaca: { k: 'alpaca', br: 'graze', n: '一团毛，里头有两只眼睛。', fl: 1.5, hp: 130, run: 4.5, walk: .55, tint: T([1, 1, 1], [.75, .55, .4], [.35, .28, .24], [1.05, .96, .85]), food: 'wool', cry: T('v_duck2', .10, .6, 26) },
  vicuna: { k: 'vicuna', br: 'graze', n: '最瘦的那种，金色。隔着半个高原就在看我了。', fl: 26, hp: 70, run: 11, walk: .8, food: 'wool', cry: T('chirp1', .16, .5, 40) },
  burro: { k: 'burro', br: 'graze', n: '驴。驮着别人的东西，想着自己的事。', fl: 0, hp: 240, run: 5, walk: .7, sc: [.85, 1], cry: T('v_goose0', .3, .42, 60) },
  sheep: { k: 'sheep', br: 'graze', n: '羊。一只动，全都动。', fl: 5, hp: 60, run: 4.5, walk: .5, tint: T([1, 1, 1], [1, .94, .85], [.32, .27, .24]), food: 'wool', cry: T('v_duck3', .16, .8, 12) },
  condor: { k: 'condor', br: 'bird', st: 'soar', v: 13, n: '影子先到，然后是它。没有拍过一下翅膀。', fl: 5, hp: 110, food: 'feather', scav: 1, R: 700 },
  vizcacha: { k: 'vizcacha', br: 'small', n: '石头上晒太阳的胖兔子，尾巴卷着。吹一声哨，全没了。', act: 'day', fl: 11, hp: 14, run: 5.5, walk: .5, food: 'guts', hide: 1, cry: T('chirp0', .18, 1.5, 22) },
  culpeo: { k: 'fox', br: 'pred', n: '高原上的狐狸，比沙漠那种大，胆子也大。', act: 'dusk', fl: 4, hp: 46, run: 8.5, walk: 1.3, see: 32, sneak: 1, tint: T([1.05, .78, .6]), sc: [1.15, 1.3], prey: ['vizcacha', 'cuy', 'coot', 'goose', 'sheep'], cry: T('bark', .2, 1.45, 50) },
  puma: { k: 'puma', br: 'pred', cat: 1, n: '草动了一下。没有风。', act: 'dusk', fl: 0, hp: 150, run: 12, walk: 1.1, see: 42, dmg: 24, sc: [.95, 1.08], prey: ['vicuna', 'alpaca', 'sheep', 'vizcacha', 'llama'], growl: T('toad', .5, .34) },
  hummer: { k: 'hummer', br: 'bird', st: 'hum', v: 7, n: '一声嗡，绿的，停在花前面，又没了。', fl: 1.2, hp: 3, act: 'day', cry: T('chirp0', .08, 2, 9) },
  cuy: { k: 'cuy', br: 'small', n: '豚鼠。屋里地上跑的，墙角堆着草。', act: 'day', fl: 3.5, hp: 6, run: 3, walk: .4, tint: T([1, 1, 1], [.4, .34, .3], [1.3, 1.25, 1.15]), stripe: [0, .6], food: 'guts', hide: 1, cry: T('chirp2', .10, 1.6, 10) },
  goose: { k: 'goose', br: 'bird', st: 'form', v: 12, n: '白胖的雁，成双。它们把沼泽当院子。', fl: 9, hp: 30, food: 'feather', water: 1, cry: T('v_goose1', .18, 1.1, 18) },
  coot: { k: 'coot', br: 'bird', st: 'none', v: 0, n: '黑鸟，红脚大得不像话，自己堆了一座岛。', fl: 4, hp: 30, food: 'feather', water: 2, cry: T('v_duck1', .16, .8, 12) },
  ibis: { k: 'ibis', br: 'bird', st: 'flap', v: 9, n: '弯嘴，在泥里一针一针地缝。', fl: 9, hp: 16, food: 'feather', water: 1, cry: T('v_duck2', .1, .9, 24) },
  egret: { k: 'egret', br: 'bird', st: 'flap', v: 8, n: '白得过分。站着不动也算在干活。', fl: 10, hp: 18, food: 'feather', water: 1, cry: T('v_duck0', .1, .5, 30) },
  // 云雾林
  bear: { k: 'bear', br: 'graze', solo: 1, n: '戴眼镜的熊坐在树下撕叶子。它看见我了，接着撕。', act: 'day', fl: 0, hp: 260, run: 7, walk: .7, dmg: 14, near: 5, growl: T('toad', .5, .45) },
  cock: { k: 'cock', br: 'bird', st: 'perch', v: 8, n: '一团橙红色在雾里对着另一团鞠躬。', fl: 7, hp: 14, food: 'feather', tree: 1, cry: T('v_duck2', .2, .75, 9) },
  woolly: { k: 'woolly', br: 'tree', n: '厚毛的猴子，尾巴当第五只手。', act: 'day', hp: 40, cry: T('howl', .14, 1.9, 26) },
  toucan: { k: 'toucan', br: 'bird', st: 'perch', v: 8, n: '嘴比我还过分的鸟，我第一次见。', fl: 6, hp: 14, food: 'feather', tree: 1, cry: T('frog', .2, .5, 13) },
  // 亚马逊
  caiman: { k: 'caiman', br: 'croc', n: '一截木头。木头上有眼睛。', act: 'all', hp: 240, dmg: 28, swim: 3.4, run: 3, see: 26, sc: [.75, 1.1] },
  jaguar: { k: 'jaguar', br: 'pred', cat: 1, n: '光斑里有一块光斑在动。', act: 'dusk', hp: 190, run: 11, walk: 1, see: 36, dmg: 30, swims: 1, prey: ['capybara', 'turtle', 'caiman'], growl: T('toad', .6, .28) },
  anaconda: { k: 'anaconda', br: 'snake', n: '水边的绳子，比船缆粗，自己收紧了。', act: 'all', hp: 120, dmg: 5, see: 9, sc: [.9, 1.25] },
  spider: { k: 'spider', br: 'tree', fast: 1, n: '胳膊太长的黑猴子。它在树上走，就像树是平的。', act: 'day', hp: 36, cry: T('chirp3', .16, .4, 20) },
  howler: { k: 'howler', br: 'tree', n: '天没亮，整片林子在吼。其实只有四只。', act: 'day', hp: 44, cry: T('howl', .5, .8, 30), dawn: 1 },
  sloth: { k: 'sloth', br: 'tree', slow: 1, n: '它在动。得看很久。', act: 'all', hp: 30 },
  capybara: { k: 'capybara', br: 'graze', wet: 1, n: '最大的老鼠，泡在水里打盹，背上站着鸟。', fl: 8, hp: 90, run: 6, walk: .6, food: 'guts', cry: T('bark', .16, .62, 40) },
  macaw: { k: 'macaw', br: 'bird', st: 'form', v: 13, n: '红的，成对，飞过去的时候在吵架。', fl: 9, hp: 20, food: 'feather', tree: 1, clay: 1, cry: T('gullcry', .26, .55, 7) },
  bluemacaw: { k: 'bluemacaw', br: 'bird', st: 'form', v: 13, n: '蓝背黄肚。一早全挂在土崖上啃泥。', fl: 9, hp: 20, food: 'feather', tree: 1, clay: 1, cry: T('gullcry', .24, .62, 8) },
  hoatzin: { k: 'hoatzin', br: 'bird', st: 'perch', v: 6, n: '头上炸着毛，一身牛圈味，飞得比谁都差。', fl: 7, hp: 18, food: 'feather', tree: 1, low: 1, cry: T('toad', .16, 1.5, 11) },
  boto: { k: 'boto', br: 'ceta', n: '粉红色的背。水是黄的，它不靠眼睛。', hp: 160, swim: 2.6, fresh: 1 },
  otter: { k: 'otter', br: 'pred', pack: 1, water: 1, n: '一家子水獭，个个比我长。它们不怕鳄鱼。', act: 'day', hp: 90, run: 3.5, walk: .9, swim: 5, dmg: 9, see: 9, cry: T('chirp2', .24, .62, 9) },
  turtle: { k: 'turtle', br: 'slow', n: '一排龟晒在木头上，一只挨一只，扑通扑通全下去了。', act: 'day', fl: 7, hp: 40, run: .5, hide: 1, shore: 1 },
  frog: { k: 'frog', br: 'slow', n: '指甲盖大的红青蛙。越小越艳的，别放进嘴里。', act: 'all', fl: .7, hp: 1, run: .8, hop: 1, toxic: 1, cry: T('frog', .12, 1.7, 4) },
  harpy: { k: 'harpy', br: 'bird', st: 'raptor', v: 15, n: '树冠上最大的影子。猴子们不叫了。', fl: 0, hp: 60, food: 'feather', tree: 1, dmg: 20, cry: T('chirp1', .4, .4, 40) } };
// 虫与鱼（在 fauna_swarm 里画）
export const TINY = { morpho: '蓝色一闪，一闪，一闪。合上翅膀就没有了。', ants: '一条绿色的小路自己在走。每只蚂蚁扛一片帆。', mosq: '傍晚水边的嗡嗡声。它们从腿上开始。', anchoveta: '海面抖了一块。底下是银的，成吨地拐弯。', pirana: '水面静。流血的时候别在这里。', trucha: '冷水里几道影子，头朝上游。', lisa: '港口里绕着桩子转的鱼。', firefly: '林子里有些星星飞得很低。' };
for (const k in SP) { const s = SP[k]; s.id = k; s.act ||= s.br === 'bird' ? k === 'owl' ? 'dusk' : 'day' : 'all'; s.R ||= s.br === 'bird' ? 210 : ['small', 'slow'].includes(s.br) ? 60 : 170; s.walk ||= .5; s.run ||= 4; s.sc ||= [.94, 1.05]; s.tint ||= [[1, 1, 1]]; }
SP.frog.R = 22; SP.lizard.R = 34; SP.crab.R = SP.ghostcrab.R = 48; SP.rat.R = 45; SP.hummer.R = 50; SP.cat.R = 80;
// 分布：地带 → [物种, 每 100 米格的概率, 最少, 最多, 落点]
// 落点 at：land 平地 / shore 水边 / water 水面 / surf 浪线 / tree 树上 / rock 石坡 / street 街 / roof 屋顶 / road 路边
export const ZONE = {
  sea: [T('pelican', .06, 3, 6, 'water'), T('guanay', .10, 6, 14, 'water'), T('booby', .06, 2, 5, 'water')],
  beach: [T('grisgull', .5, 4, 11, 'surf'), T('kelpgull', .28, 2, 4, 'surf'), T('ghostcrab', .6, 3, 7, 'surf'), T('pelican', .10, 3, 6, 'shore'), T('turkeyv', .10, 1, 3, 'land'), T('dog', .05, 1, 3, 'land')],
  isle: [T('crab', .8, 5, 9, 'surf'), T('tern', .55, 5, 10, 'shore'), T('booby', .4, 4, 9, 'rock'), T('kelpgull', .4, 2, 3, 'rock'), T('lizard', .5, 1, 3, 'rock'), T('turkeyv', .16, 1, 2, 'rock')],
  paracas: [T('turkeyv', .12, 1, 3, 'land'), T('desertfox', .06, 1, 1, 'land'), T('lizard', .4, 1, 3, 'rock'), T('owl', .06, 2, 2, 'land')],
  desert: [T('lizard', .4, 1, 3, 'rock'), T('owl', .07, 2, 3, 'land'), T('turkeyv', .07, 1, 3, 'land'), T('desertfox', .05, 1, 1, 'land')],
  dunes: [T('turkeyv', .05, 1, 2, 'land'), T('desertfox', .05, 1, 1, 'land'), T('lizard', .14, 1, 1, 'land')],
  nazca: [T('lizard', .3, 1, 2, 'rock'), T('turkeyv', .06, 1, 2, 'land'), T('owl', .06, 2, 2, 'land'), T('desertfox', .05, 1, 1, 'land')],
  loma: [T('desertfox', .12, 1, 2, 'land'), T('owl', .16, 2, 3, 'land'), T('lizard', .35, 1, 3, 'rock'), T('hummer', .3, 1, 2, 'land'), T('caracara', .06, 1, 1, 'land'), T('vizcacha', .15, 3, 5, 'rock')],
  valley: [T('egret', .3, 1, 3, 'shore'), T('burro', .08, 1, 2, 'land'), T('sheep', .06, 4, 8, 'land'), T('dog', .07, 1, 2, 'road'), T('pigeon', .12, 5, 9, 'land'), T('ibis', .1, 2, 4, 'shore'), T('hummer', .18, 1, 2, 'land'), T('owl', .06, 2, 2, 'land'), T('turkeyv', .06, 1, 2, 'land')],
  wetland: [T('flamingo', .8, 6, 12, 'wade'), T('egret', .5, 2, 4, 'wade'), T('ibis', .4, 3, 6, 'wade'), T('coot', .3, 1, 3, 'water'), T('grisgull', .3, 4, 8, 'shore')],
  city: [T('dog', .34, 2, 4, 'street'), T('cat', .3, 1, 1, 'street'), T('pigeon', .26, 6, 13, 'street'), T('rat', .4, 2, 5, 'street'), T('blackv', .24, 2, 5, 'roof'), T('hummer', .08, 1, 1, 'land')],
  coastcity: [T('dog', .14, 1, 3, 'street'), T('cat', .4, 1, 2, 'street'), T('pigeon', .3, 6, 13, 'street'), T('kelpgull', .3, 2, 3, 'roof'), T('blackv', .15, 2, 4, 'roof'), T('rat', .25, 2, 4, 'street'), T('hummer', .15, 1, 2, 'land')],
  port: [T('pelican', .7, 4, 8, 'surf'), T('kelpgull', .7, 3, 6, 'surf'), T('dog', .3, 2, 4, 'street'), T('cat', .4, 1, 2, 'street'), T('blackv', .4, 3, 6, 'roof'), T('tern', .4, 4, 8, 'shore'), T('rat', .4, 2, 4, 'street')],
  village: [T('dog', .3, 1, 3, 'street'), T('pigeon', .2, 4, 8, 'street'), T('burro', .12, 1, 2, 'road'), T('cat', .2, 1, 1, 'street'), T('hummer', .15, 1, 1, 'land')],
  andvillage: [T('dog', .35, 1, 3, 'street'), T('llama', .2, 1, 3, 'road'), T('sheep', .14, 3, 6, 'land'), T('cuy', .3, 3, 6, 'street'), T('hummer', .2, 1, 2, 'land'), T('pigeon', .2, 4, 8, 'street')],
  sacred: [T('sheep', .12, 4, 9, 'land'), T('llama', .1, 2, 4, 'land'), T('burro', .08, 1, 2, 'land'), T('hummer', .25, 1, 2, 'land'), T('ibis', .1, 2, 5, 'land'), T('caracara', .06, 1, 2, 'land'), T('dog', .06, 1, 2, 'road'), T('egret', .08, 1, 2, 'shore')],
  sierra: [T('vizcacha', .26, 3, 7, 'rock'), T('culpeo', .07, 1, 1, 'land'), T('caracara', .08, 1, 2, 'land'), T('burro', .05, 1, 2, 'road'), T('hummer', .12, 1, 1, 'land'), T('puma', .022, 1, 1, 'rock'), T('sheep', .06, 4, 8, 'land')],
  puna: [T('vicuna', .15, 4, 9, 'land'), T('alpaca', .12, 6, 11, 'land'), T('llama', .05, 2, 5, 'land'), T('vizcacha', .25, 4, 8, 'rock'), T('goose', .10, 2, 4, 'land'), T('goose', .5, 2, 5, 'shore'), T('coot', .3, 2, 4, 'water'), T('culpeo', .08, 1, 1, 'land'), T('caracara', .09, 1, 2, 'land'), T('puma', .03, 1, 1, 'rock')],
  altiplano: [T('sheep', .14, 5, 10, 'land'), T('alpaca', .10, 5, 9, 'land'), T('llama', .06, 2, 4, 'land'), T('burro', .05, 1, 2, 'land'), T('coot', .55, 2, 6, 'water'), T('ibis', .3, 3, 7, 'shore'), T('goose', .3, 2, 5, 'shore'), T('flamingo', .3, 5, 10, 'wade'), T('culpeo', .05, 1, 1, 'land'), T('egret', .15, 1, 2, 'shore'), T('caracara', .06, 1, 2, 'land')],
  glacier: [T('caracara', .03, 1, 1, 'land')],
  cloud: [T('bear', .05, 1, 1, 'land'), T('cock', .16, 3, 6, 'tree'), T('woolly', .13, 4, 7, 'tree'), T('toucan', .22, 2, 4, 'tree'), T('hummer', .5, 1, 3, 'land'), T('frog', .3, 1, 3, 'land'), T('spider', .05, 3, 5, 'tree'), T('blackv', .04, 1, 3, 'land')],
  amazon: [T('caiman', .32, 1, 3, 'water'), T('capybara', .3, 3, 7, 'shore'), T('jaguar', .035, 1, 1, 'land'), T('anaconda', .10, 1, 1, 'shore'), T('spider', .12, 3, 6, 'tree'), T('howler', .13, 3, 5, 'tree'), T('sloth', .14, 1, 1, 'tree'), T('macaw', .16, 2, 6, 'tree'), T('bluemacaw', .10, 2, 6, 'tree'), T('hoatzin', .4, 3, 6, 'treeshore'), T('toucan', .16, 2, 3, 'tree'), T('boto', .16, 1, 3, 'water'), T('otter', .12, 3, 6, 'shore'), T('turtle', .45, 3, 7, 'shore'), T('frog', .7, 2, 4, 'land'), T('egret', .35, 1, 4, 'shore'), T('blackv', .06, 2, 4, 'land'), T('harpy', .02, 1, 1, 'tree'), T('woolly', .05, 3, 5, 'tree')] };
ZONE.river = [T('egret', .6, 1, 3, 'shore'), T('ibis', .2, 2, 4, 'shore')];
// 固定的大群：[键, 物种, 岛/锚 id, 数量, 找地方的高程范围, 半径]
export const COLONY = [
  { key: 'pel', sp: 'pelican', isle: 'lorenzo', n: 40, y: [4, 26], r: 24, crowd: 520, home: 1 }, { key: 'pel2', sp: 'pelican', isle: 'guano', n: 26, y: [16, 40], r: 20, crowd: 320, home: 1 },
  { key: 'gua', sp: 'guanay', isle: 'guano', n: 26, y: [20, 44], r: 34, crowd: 1700 }, { key: 'gua2', sp: 'guanay', isle: 'lorenzo', n: 20, y: [40, 90], r: 26, crowd: 800 },
  { key: 'boo', sp: 'booby', isle: 'guano', n: 18, y: [10, 26], r: 28, crowd: 360 }, { key: 'boo2', sp: 'booby', isle: 'arch', n: 14, y: [6, 26], r: 20, crowd: 180 },
  { key: 'lio', sp: 'sealion', isle: 'lobos', n: 13, y: [.5, 7], r: 34, bulls: 2 }, { key: 'lio2', sp: 'sealion', isle: 'guano', n: 7, y: [.4, 4], r: 30, bulls: 1 }, { key: 'lio3', sp: 'sealion', isle: 'reef', n: 7, y: [.4, 6], r: 24, bulls: 1 },
  { key: 'pen', sp: 'penguin', isle: 'arch', n: 11, y: [1, 14], r: 18 }, { key: 'pen2', sp: 'penguin', isle: 'guano', n: 9, y: [2, 12], r: 18 }, { key: 'tern', sp: 'tern', isle: 'lobos', n: 16, y: [2, 12], r: 16, crowd: 140 } ];
// 不同水域的鱼
export const FISH = { sea: { t: 'anchoveta', L: .16, c: [.50, .64, .74], n: 260, r: 3.3 }, bonito: { t: 'bonito', L: .5, c: [.34, .44, .54], n: 26, r: 4 }, lisa: { t: 'lisa', L: .32, c: [.46, .48, .44], n: 34, r: 2.6 }, amazon: { t: 'pirana', L: .20, c: [.50, .36, .26], n: 60, r: 2.6 }, sardina: { t: 'sardina', L: .16, c: [.62, .60, .48], n: 70, r: 2.6 }, trucha: { t: 'trucha', L: .34, c: [.40, .36, .26], n: 12, r: 1.8 }, titicaca: { t: 'carachi', L: .14, c: [.46, .42, .28], n: 46, r: 2.4 }, pejerrey: { t: 'pejerrey', L: .26, c: [.62, .66, .62], n: 40, r: 2.6 } };
