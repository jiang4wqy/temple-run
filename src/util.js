// 纯函数工具：不依赖 DOM、不 import three，保证可单测。
export const LANE_WIDTH = 2;
export const LANES = [-1, 0, 1];
export const CHUNK_LENGTH = 30;

// 确定性伪随机数生成器（同一 seed 必得同一序列）。
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function laneToX(lane, laneWidth = LANE_WIDTH) {
  return lane * laneWidth;
}

// 轴对齐包围盒相交检测。
export function aabbIntersect(a, b) {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY &&
    a.minZ <= b.maxZ && a.maxZ >= b.minZ
  );
}

// 按段索引确定性生成一段赛道布局（只产数据，不碰 three）。
export function generateChunk(index) {
  if (index < 2) return { index, items: [] }; // 起步留两段空跑道
  const rng = mulberry32((index * 2654435761) >>> 0);
  const items = [];
  const rowZs = [6, 16, 26]; // 段内三排
  for (const z of rowZs) {
    if (rng() < 0.3) continue; // 偶尔整排空
    const blockCount = rng() < 0.7 ? 1 : 2; // 最多挡 2 条道
    const lanes = [-1, 0, 1];
    for (let i = lanes.length - 1; i > 0; i--) { // 确定性洗牌
      const j = Math.floor(rng() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const blocked = lanes.slice(0, blockCount);
    for (const lane of blocked) {
      items.push({ type: rng() < 0.5 ? 'jump' : 'slide', lane, zOffset: z });
    }
    const free = lanes.slice(blockCount);
    if (free.length && rng() < 0.8) { // 在空道上放一排金币
      const lane = free[Math.floor(rng() * free.length)];
      for (let k = 0; k < 3; k++) {
        items.push({ type: 'coin', lane, zOffset: z - 2 + k });
      }
    }
  }
  return { index, items };
}
