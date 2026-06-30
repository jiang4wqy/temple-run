import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE_WIDTH, CHUNK_LENGTH,
  laneToX, aabbIntersect, mulberry32, generateChunk,
} from '../src/util.js';

test('laneToX maps lanes to world X', () => {
  assert.equal(laneToX(-1), -LANE_WIDTH);
  assert.equal(laneToX(0), 0);
  assert.equal(laneToX(1), LANE_WIDTH);
});

test('aabbIntersect detects overlap and separation', () => {
  const a = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
  const b = { minX: 0.5, maxX: 2, minY: 0.5, maxY: 2, minZ: 0.5, maxZ: 2 };
  const c = { minX: 5, maxX: 6, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
  assert.equal(aabbIntersect(a, b), true);
  assert.equal(aabbIntersect(a, c), false);
});

test('mulberry32 is deterministic for a seed', () => {
  const r1 = mulberry32(42); const r2 = mulberry32(42);
  assert.equal(r1(), r2());
  assert.equal(r1(), r2());
});

test('generateChunk is deterministic per index', () => {
  assert.equal(
    JSON.stringify(generateChunk(7)),
    JSON.stringify(generateChunk(7)),
  );
});

test('first two chunks are empty warm-up runway', () => {
  assert.deepEqual(generateChunk(0).items, []);
  assert.deepEqual(generateChunk(1).items, []);
});

test('generated items are within valid lanes and z range', () => {
  for (let i = 2; i < 60; i++) {
    for (const it of generateChunk(i).items) {
      assert.ok([-1, 0, 1].includes(it.lane), `lane ${it.lane}`);
      assert.ok(it.zOffset >= 0 && it.zOffset < CHUNK_LENGTH, `z ${it.zOffset}`);
      assert.ok(['jump', 'slide', 'coin'].includes(it.type));
    }
  }
});

test('obstacles never block all three lanes at the same zOffset', () => {
  for (let i = 2; i < 100; i++) {
    const byZ = new Map();
    for (const it of generateChunk(i).items) {
      if (it.type === 'coin') continue;
      const set = byZ.get(it.zOffset) || new Set();
      set.add(it.lane); byZ.set(it.zOffset, set);
    }
    for (const [, lanes] of byZ) {
      assert.ok(lanes.size < 3, `chunk ${i} blocks all lanes`);
    }
  }
});

import {
  SEG_LEN, TURN_ZONE,
  headingToVec, rightOf, applyTurn, yawForDir,
  localToWorld, worldHalfExtents, makeBox, generateSegment,
} from '../src/util.js';

test('headingToVec maps 4 cardinal dirs and wraps', () => {
  assert.deepEqual(headingToVec(0), { x: 0, z: -1 });
  assert.deepEqual(headingToVec(1), { x: 1, z: 0 });
  assert.deepEqual(headingToVec(2), { x: 0, z: 1 });
  assert.deepEqual(headingToVec(3), { x: -1, z: 0 });
  assert.deepEqual(headingToVec(4), { x: 0, z: -1 });
});

test('applyTurn rotates right/left/straight', () => {
  assert.equal(applyTurn(0, 'right'), 1);
  assert.equal(applyTurn(0, 'left'), 3);
  assert.equal(applyTurn(3, 'right'), 0);
  assert.equal(applyTurn(1, 'left'), 0);
  assert.equal(applyTurn(2, 'straight'), 2);
  assert.equal(rightOf(3), 0);
});

test('localToWorld places points along heading + right offset', () => {
  // facing North (-Z) from origin, 10 forward, no lateral
  assert.deepEqual(localToWorld({ x: 0, z: 0 }, 0, 10, 0), { x: 0, z: -10 });
  // facing North, lateral +2 (to the right = +X)
  assert.deepEqual(localToWorld({ x: 0, z: 0 }, 0, 10, 2), { x: 2, z: -10 });
  // facing East (+X) from (5,5), 10 forward, lateral +2 (right of East = +Z/South)
  assert.deepEqual(localToWorld({ x: 5, z: 5 }, 1, 10, 2), { x: 15, z: 7 });
});

test('worldHalfExtents swaps axes by heading', () => {
  assert.deepEqual(worldHalfExtents(0, 0.4, 0.5), { hx: 0.5, hz: 0.4 }); // N/S
  assert.deepEqual(worldHalfExtents(2, 0.4, 0.5), { hx: 0.5, hz: 0.4 });
  assert.deepEqual(worldHalfExtents(1, 0.4, 0.5), { hx: 0.4, hz: 0.5 }); // E/W
  assert.deepEqual(worldHalfExtents(3, 0.4, 0.5), { hx: 0.4, hz: 0.5 });
});

test('makeBox builds a valid AABB', () => {
  const b = makeBox(2, -10, 0, 1, 0.5, 0.4);
  assert.deepEqual(b, { minX: 1.5, maxX: 2.5, minY: 0, maxY: 1, minZ: -10.4, maxZ: -9.6 });
});

test('generateSegment is deterministic and respects warmup/turn cadence', () => {
  assert.equal(JSON.stringify(generateSegment(9)), JSON.stringify(generateSegment(9)));
  assert.equal(generateSegment(0).turn, 'straight');
  assert.deepEqual(generateSegment(1).items, []);
  assert.notEqual(generateSegment(3).turn, 'straight'); // index%3===0 after warmup turns
  assert.equal(generateSegment(4).turn, 'straight');
});

test('generated items are valid and turn segments keep the turn zone clear', () => {
  for (let i = 2; i < 90; i++) {
    const seg = generateSegment(i);
    const limit = seg.turn === 'straight' ? SEG_LEN : SEG_LEN - TURN_ZONE - 4;
    const byF = new Map();
    for (const it of seg.items) {
      assert.ok([-1, 0, 1].includes(it.lane));
      assert.ok(it.fwd >= 0 && it.fwd < SEG_LEN);
      assert.ok(it.fwd <= limit, `seg ${i} item fwd ${it.fwd} > ${limit}`);
      assert.ok(['jump', 'slide', 'coin', 'power'].includes(it.type));
      if (it.type !== 'coin' && it.type !== 'power') {
        const s = byF.get(it.fwd) || new Set(); s.add(it.lane); byF.set(it.fwd, s);
      }
    }
    for (const [, lanes] of byF) assert.ok(lanes.size < 3, `seg ${i} blocks all lanes`);
  }
});

test('TURN_ZONE is 18', () => {
  assert.equal(TURN_ZONE, 18);
});

test('generateSegment can spawn power-ups with valid sub/lane/fwd', () => {
  let found = 0;
  for (let i = 2; i < 200; i++) {
    const seg = generateSegment(i);
    const limit = seg.turn === 'straight' ? SEG_LEN - 4 : SEG_LEN - TURN_ZONE - 4;
    for (const it of seg.items) {
      if (it.type !== 'power') continue;
      found++;
      assert.ok(['shield', 'magnet', 'double'].includes(it.sub), `bad sub ${it.sub}`);
      assert.ok([-1, 0, 1].includes(it.lane));
      assert.ok(it.fwd >= 0 && it.fwd <= limit, `power fwd ${it.fwd} > ${limit}`);
    }
  }
  assert.ok(found > 5, `expected several power-ups across 198 segments, got ${found}`);
});

test('generateSegment power spawn is deterministic', () => {
  const a = JSON.stringify(generateSegment(15));
  const b = JSON.stringify(generateSegment(15));
  assert.equal(a, b);
});

test('power-ups never share a lane+fwd with an obstacle/coin (no death-on-pickup)', () => {
  for (let i = 2; i < 300; i++) {
    const items = generateSegment(i).items;
    for (const p of items) {
      if (p.type !== 'power') continue;
      for (const o of items) {
        if (o === p || o.type === 'power') continue;
        if (o.lane === p.lane) {
          assert.ok(Math.abs(o.fwd - p.fwd) >= 1.5, `seg ${i}: power overlaps ${o.type} at lane ${p.lane}, fwd ${p.fwd} vs ${o.fwd}`);
        }
      }
    }
  }
});
