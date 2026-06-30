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

// ---- v2: 朝向 / 段 / 坐标变换 ----
export const SEG_LEN = 60;
export const TURN_ZONE = 18;
export const SPAWN_AHEAD = 4;
export const RECYCLE_BEHIND = 2;

const DIRS = [
  { x: 0, z: -1 }, // 0 N
  { x: 1, z: 0 },  // 1 E
  { x: 0, z: 1 },  // 2 S
  { x: -1, z: 0 }, // 3 W
];
const YAWS = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // 模型/网格绕Y,使其"前"对齐朝向

export function headingToVec(dir) { const d = DIRS[((dir % 4) + 4) % 4]; return { x: d.x, z: d.z }; }
export function rightOf(dir) { return ((dir % 4) + 4 + 1) % 4; }
export function yawForDir(dir) { return YAWS[((dir % 4) + 4) % 4]; }
export function applyTurn(dir, turn) {
  if (turn === 'left') return ((dir % 4) + 4 + 3) % 4;
  if (turn === 'right') return ((dir % 4) + 4 + 1) % 4;
  return ((dir % 4) + 4) % 4;
}

export function localToWorld(start, dir, fwd, lat) {
  const f = headingToVec(dir);
  const r = headingToVec(rightOf(dir));
  return { x: start.x + f.x * fwd + r.x * lat, z: start.z + f.z * fwd + r.z * lat };
}

export function worldHalfExtents(dir, alongHalf, latHalf) {
  const ns = (((dir % 4) + 4) % 4) % 2 === 0; // N/S => forward along Z
  return ns ? { hx: latHalf, hz: alongHalf } : { hx: alongHalf, hz: latHalf };
}

export function makeBox(cx, cz, yMin, yMax, hx, hz) {
  return { minX: cx - hx, maxX: cx + hx, minY: yMin, maxY: yMax, minZ: cz - hz, maxZ: cz + hz };
}

export function generateSegment(index) {
  if (index < 2) return { index, turn: 'straight', items: [] };
  const rng = mulberry32((index * 2654435761) >>> 0);
  const turn = (index % 3 === 0) ? (rng() < 0.5 ? 'left' : 'right') : 'straight';
  const items = [];
  const limit = turn === 'straight' ? SEG_LEN - 4 : SEG_LEN - TURN_ZONE - 4;
  for (let fwd = 10; fwd <= limit; fwd += 10) {
    if (rng() < 0.3) continue;
    const blockCount = rng() < 0.7 ? 1 : 2;
    const lanes = [-1, 0, 1];
    for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
    for (const lane of lanes.slice(0, blockCount)) items.push({ type: rng() < 0.5 ? 'jump' : 'slide', lane, fwd });
    const free = lanes.slice(blockCount);
    if (free.length && rng() < 0.8) { const lane = free[Math.floor(rng() * free.length)]; for (let k = 0; k < 3; k++) items.push({ type: 'coin', lane, fwd: fwd - 2 + k }); }
  }
  // 偶尔刷一个道具,放在障碍行之间的"槽位"(5,15,25,...),避免与障碍/金币同位导致"吃道具即死"
  if (rng() < 0.25) {
    const subs = ['shield', 'magnet', 'double'];
    const sub = subs[Math.floor(rng() * subs.length)];
    const lane = [-1, 0, 1][Math.floor(rng() * 3)];
    const slots = [];
    for (let f = 5; f <= limit; f += 10) slots.push(f);
    const pfwd = slots[Math.floor(rng() * slots.length)];
    items.push({ type: 'power', sub, lane, fwd: pfwd });
  }
  return { index, turn, items };
}
