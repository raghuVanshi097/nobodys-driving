import assert from 'assert';
import { interpolateSnapshots, predictLocalSteering } from '../src/netcode.js';

const tests = [];
const test = (name, run) => tests.push({ name, run });

const sample = (receivedAt, lane, distance = receivedAt) => ({
  receivedAt,
  state: { lane, distance, speed: 10, wobble: 0, boostMeter: 1, elapsed: receivedAt / 1000 },
});

test('interpolates between buffered snapshots instead of snapping to the newest one', () => {
  const state = interpolateSnapshots([sample(1000, 0), sample(1050, 1)], 1125, 100);
  assert.strictEqual(state.lane, 0.5);
  assert.strictEqual(state.distance, 1025);
});

test('extrapolates distance only and caps the extrapolation window', () => {
  const state = interpolateSnapshots([sample(1000, 2, 100)], 1300, 100);
  assert.strictEqual(state.distance, 101.2);
  assert.strictEqual(state.lane, 2);
});

test('predicts held local steering through the interpolation delay', () => {
  const state = predictLocalSteering(
    { lane: 0 },
    [{ at: 1000, input: { right: true } }],
    1000,
    1100,
  );
  assert.ok(Math.abs(state.lane - 0.315) < 1e-10);
});

test('stops local steering prediction at release time', () => {
  const state = predictLocalSteering(
    { lane: 0 },
    [
      { at: 1000, input: { right: true } },
      { at: 1050, input: { right: false } },
    ],
    1000,
    1100,
  );
  assert.ok(Math.abs(state.lane - 0.1575) < 1e-10);
});

test('clamps predicted steering at the edge of the road', () => {
  const state = predictLocalSteering(
    { lane: 2.5 },
    [{ at: 1000, input: { right: true } }],
    1000,
    1200,
  );
  assert.strictEqual(state.lane, 2.55);
});

for (const { name, run } of tests) {
  run();
  console.log(`✓ ${name}`);
}

