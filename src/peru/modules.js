// 模块清单与装配顺序。每个模块：make(g) → { init?, step?(dt,I) 逻辑步, update?(dt,camera,pos) 渲染步, flush?(x,z), use?() 按 F, hint?(), save?, load?, group? }
export const MODULES = [
  { id: 'roads', make: 'createRoads', say: '铺路', load: () => import('./roads.js') },
  { id: 'urban', make: 'createUrban', say: '砌起利马', load: () => import('./urban.js') },
  { id: 'rural', make: 'createRural', say: '垒石墙，扎芦苇', load: () => import('./rural.js') },
  { id: 'flora', make: 'createFlora', say: '种下雨林', load: () => import('./flora.js') },
  { id: 'items', make: 'createItems', say: '潮水带来些东西', load: () => import('./items.js') },
  { id: 'garage', make: 'createGarage', say: '发动老车', load: () => import('./garage.js') },
  { id: 'people', make: 'createPeople', say: '人们醒来', load: () => import('./people.js') },
  { id: 'fauna', make: 'createFauna', say: '放出走兽', load: () => import('./fauna.js') },
  { id: 'traffic', make: 'createTraffic', say: '堵车', load: () => import('./traffic.js') },
  { id: 'survive', make: 'createSurvive', say: '饿', load: () => import('./survive.js') },
  { id: 'interiors', make: 'createInteriors', say: '推开门', load: () => import('./interiors.js') },
  { id: 'sound', make: 'createSound', say: '听风', load: () => import('./sound.js') },
  { id: 'ui', make: 'createUI', say: '翻开手记', load: () => import('./ui.js') },
];
