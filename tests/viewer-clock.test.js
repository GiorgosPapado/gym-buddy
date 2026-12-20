import test from 'node:test';
import assert from 'node:assert/strict';
import { createCycleClock } from '../src/viewer3d.js';

test('phase at=0 fires at cycle start, then in order, then cycle wraps', () => {
  const c = createCycleClock();
  c.setPhases([{ at: 0 }, { at: 0.4 }, { at: 0.7 }]);
  assert.deepEqual(c.advance(0.01).phases, [0]);
  assert.deepEqual(c.advance(0.4).phases, [1]);
  const ev = c.advance(0.3);
  assert.deepEqual(ev.phases, [2]);
  const w = c.advance(0.3);
  assert.equal(w.cycles, 1);
  assert.equal(c.cycle, 1);
  assert.deepEqual(w.phases, [0]);
});

test('large step fires every phase and counts cycles', () => {
  const c = createCycleClock();
  c.setPhases([{ at: 0 }, { at: 0.5 }]);
  const ev = c.advance(1.2);
  assert.equal(ev.cycles, 1);
  assert.deepEqual(ev.phases, [0, 1, 0]);
});

test('setU detects wrap from external clock', () => {
  const c = createCycleClock();
  c.setPhases([{ at: 0 }, { at: 0.5 }]);
  c.setU(0.1); c.setU(0.9);
  const ev = c.setU(0.05);
  assert.equal(ev.cycles, 1);
});
