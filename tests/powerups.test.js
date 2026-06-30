import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPowerups } from '../src/powerups.js';

test('activate sets timed flags; update expires them', () => {
  const p = createPowerups();
  p.activate('magnet'); p.activate('double');
  assert.equal(p.isMagnet(), true);
  assert.equal(p.isDouble(), true);
  p.update(5.9);
  assert.equal(p.isMagnet(), true);
  p.update(0.2); // magnet 6s expired
  assert.equal(p.isMagnet(), false);
  assert.equal(p.isDouble(), true); // double 8s still on
  p.update(2.0);
  assert.equal(p.isDouble(), false);
});

test('shield: hasShield then consumeShield once', () => {
  const p = createPowerups();
  assert.equal(p.hasShield(), false);
  p.activate('shield');
  assert.equal(p.hasShield(), true);
  assert.equal(p.consumeShield(), true);
  assert.equal(p.hasShield(), false);
  assert.equal(p.consumeShield(), false);
});

test('shield expires by time if unused', () => {
  const p = createPowerups();
  p.activate('shield');
  p.update(8.1);
  assert.equal(p.hasShield(), false);
});

test('invincible window ticks down', () => {
  const p = createPowerups();
  assert.equal(p.invincible(), false);
  p.startInvincible(1.0);
  assert.equal(p.invincible(), true);
  p.update(1.1);
  assert.equal(p.invincible(), false);
});

test('getActive lists active power-ups; reset clears all', () => {
  const p = createPowerups();
  p.activate('shield'); p.activate('magnet');
  const subs = p.getActive().map((x) => x.sub).sort();
  assert.deepEqual(subs, ['magnet', 'shield']);
  p.reset();
  assert.deepEqual(p.getActive(), []);
  assert.equal(p.hasShield(), false);
});
