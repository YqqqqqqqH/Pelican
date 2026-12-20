/* 临时：C 组编译时间对比（用完删除） */
(() => {
  const base = SHOTS.find(s => s.id === 'S06');
  const body = base.frag.split('\nfloat tubeLevel(float k,float side){')[1];
  const V = (QS.get('cx') || 'PEL LEGS ARM CEIL HATCH ADS LED|CEIL HATCH ADS LED|PEL CEIL HATCH ADS LED|PEL LEGS CEIL HATCH ADS LED|PEL LEGS ARM CEIL HATCH ADS LED XNOVOL XNOOUT|PEL LEGS ARM').split('|');
  V.forEach((fl, i) => SHOT(Object.assign({}, base, { id: '_c' + i, frag: T7GLSL(fl) + '\nfloat tubeLevel(float k,float side){' + body })));
})();
