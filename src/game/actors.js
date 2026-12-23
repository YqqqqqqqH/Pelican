// 把鸟和“人类/机器人”两个渲染器合成一个居民接口：ai.js、任务、载具都只认这一个。
const OFF = 100000;
export function mergeActors(birds, people) {
  const SPECIES = { ...birds.SPECIES, ...people.SPECIES };
  return { SPECIES, birds, people, mesh: birds.mesh,
    spawn(sp, seed, opt) { if (people.SPECIES[sp]) { const i = people.spawn(sp, seed, opt); return i < 0 ? -1 : i + OFF; } return birds.spawn(sp, seed, opt); },
    set(id, st) { id >= OFF ? people.set(id - OFF, st) : birds.set(id, st); }, remove(id) { id >= OFF ? people.remove(id - OFF) : birds.remove(id); },
    headPos(id, o) { return id >= OFF ? people.headPos(id - OFF, o) : birds.headPos(id, o); }, info(id) { return id >= OFF ? people.info?.(id - OFF) : birds.info?.(id); },
    update(dt, cam) { birds.update(dt, cam); people.update(dt, cam); }, get count() { return birds.count + (people.count || 0); }, get lodBias() { return birds.lodBias; }, set lodBias(v) { birds.lodBias = v; } };
}
