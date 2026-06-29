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
