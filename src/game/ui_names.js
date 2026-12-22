// 任务没写委托人时，按编号稳定地挑一只鸟来打电话。
const N = [['老柴', 'owl', 2], ['湿脚鱼铺', 'toucan', 9], ['露露的旧友', 'crow', 4], ['码头工阿白', 'ibis', 6], ['匿名来电', 'crow', 13], ['何大妈', 'chicken', 21]];
export const createBirdName = m => { let h = 0; for (const c of String(m.id)) h = h * 31 + c.charCodeAt(0) | 0; return N[Math.abs(h) % N.length]; };
