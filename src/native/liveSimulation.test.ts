import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveSimulationEnd, liveSimulationUpdate, normalize } from './liveSimulation.ts';

const reading = { runId: 'run_1', position: 2, total: 5, startedAtMs: 1, arabic: true, title: 't' };

test('a reading is clamped into its range', () => {
  assert.equal(normalize({ ...reading, position: 9 }).position, 5);
  assert.equal(normalize({ ...reading, position: 0 }).position, 1);
  assert.equal(normalize({ ...reading, total: 0 }).total, 1);
  assert.equal(normalize({ ...reading, position: Number.NaN }).position, 1);
});

test('outside the Android app nothing happens and nothing throws', () => {
  assert.doesNotThrow(() => { liveSimulationUpdate(reading); liveSimulationEnd(); });
});

test('on Android the plugin is called, and a plugin that throws does not escape', () => {
  const calls: string[] = [];
  (globalThis as any).window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { WijahaLive: {
    update: (r: any) => { calls.push(`update:${r.position}/${r.total}`); throw new Error('bridge down'); },
    end: () => { calls.push('end'); return Promise.reject(new Error('x')); },
  } } } };
  try {
    liveSimulationUpdate(reading);
    liveSimulationEnd();
    assert.deepEqual(calls, ['update:2/5', 'end']);
    (globalThis as any).window.Capacitor.getPlatform = () => 'ios';
    liveSimulationUpdate(reading);
    assert.equal(calls.length, 2, 'the iPhone app has its own native card');
  } finally {
    delete (globalThis as any).window;
  }
});
