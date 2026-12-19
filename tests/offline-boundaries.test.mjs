import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserSession, createDeviceRegistry } from '../functions/lib/offline/devices.mjs';
import { companionPlan, divisionPlan } from '../functions/lib/offline/activities.mjs';
import { selectDevice, createLifecycle, operationsSnapshot } from '../functions/lib/offline/operations.mjs';

const origin = 'https://example.org';
test('browser plans bind one destination and stop permanently for takeover', () => {
  const first = createBrowserSession([origin]);
  const second = createBrowserSession([origin]);
  for (const url of ['http://example.org', 'https://example.org.evil', 'https://a@example.org',
    'https://example.org/?key=value', 'https://127.0.0.1', 'file:///tmp']) {
    assert.throws(() => first.plan(url));
  }
  const plan = first.plan(origin + '/private');
  assert.equal(plan.redirect, 'error');
  assert.notEqual(plan.partition, second.plan(origin).partition);
  assert.equal(JSON.stringify(first.audit()).includes('private'), false);
  first.takeOver();
  assert.throws(() => first.plan(origin));
  assert.equal(second.plan(origin).credentials, 'omit');
});

test('device pairing is explicit, bounded and revocable with no implicit renewal', () => {
  let now = 10;
  const registry = createDeviceRegistry(() => now);
  assert.throws(() => registry.pair('phone', ['*'], 100));
  const id = registry.pair('phone', ['speech'], 100);
  assert.equal(registry.has(id, 'speech', 'phone'), true);
  assert.equal(registry.has(id, 'render', 'phone'), false);
  registry.revoke(id);
  assert.equal(registry.has(id, 'speech', 'phone'), false);
  const replacement = registry.pair('phone', ['speech'], 100);
  now = 100;
  assert.equal(registry.has(replacement, 'speech', 'phone'), false);
  assert.equal(registry.has(id, 'speech', 'phone'), false);
});

test('voice defaults to text and cannot select another identity or retain history', () => {
  assert.equal(companionPlan().mode, 'text');
  const plan = companionPlan({ voiceConsent: true, available: true, voice: 'clone', history: ['private'] });
  assert.equal(plan.mode, 'text');
  assert.equal(JSON.stringify(plan).includes('private'), false);
  const voice = companionPlan({ voiceConsent: true, available: true, voice: 'synthetic' });
  assert.equal(voice.mode, 'speech');
  assert.match(voice.disclosure, /AI/);
  assert.equal(voice.microphone, false);
});

test('division plans require separate consent and cannot authorize transactions', () => {
  for (const id of ['guardian', 'home-guardian', 'health-vision', 'independence', 'business',
    'capital-2070', 'music', 'vision', 'worlds']) {
    assert.throws(() => divisionPlan(id, []));
    const plan = divisionPlan(id, [id]);
    assert.equal(plan.execute, false);
    assert.equal(plan.ownerApproval, id === 'capital-2070' || id === 'business');
  }
  assert.throws(() => divisionPlan('unknown', ['unknown']));
});

const device = { id: 'a', battery: 80, memoryMiB: 4096, thermal: 'normal',
  foreground: true, observedAt: 100, pairing: 'active' };
test('workload selection rejects stale telemetry, high load and lost consent before failover', () => {
  const pick = devices => selectDevice(devices, 'speech', 101, id => id === 'active');
  for (const patch of [{ battery: 10 }, { memoryMiB: 32 }, { thermal: 'hot' }, { foreground: false },
    { observedAt: -90000 }, { observedAt: 102 }, { battery: NaN }, { pairing: 'lost' }]) {
    assert.equal(pick([{ ...device, ...patch }]), null);
    assert.equal(pick([{ ...device, ...patch }, { ...device, id: 'b' }]), 'b');
  }
});

test('offline lifecycle rejects network IPC, isolates jobs and restores the previous revision', () => {
  const job = createLifecycle('job1', 'v1');
  assert.throws(() => job.receive({ jobId: 'other', type: 'pause' }));
  assert.throws(() => job.receive({ jobId: 'job1', type: 'sync' }));
  assert.throws(() => job.receive({ jobId: 'job1', type: 'pause', url: origin }));
  job.receive({ jobId: 'job1', type: 'pause' });
  job.stage('v2');
  assert.equal(job.rollback().revision, 'v1');
  assert.equal(job.snapshot().state, 'paused');
  assert.equal(job.receive({ jobId: 'job1', type: 'resume' }).state, 'running');
  assert.throws(() => job.stage('v3'));
});

test('operations modes never claim availability without fresh evidence for every participant', () => {
  const sample = { id: 'a', observedAt: 100, healthy: true, detail: 'private' };
  const second = { ...sample, id: 'b' };
  const read = (mode, samples) => operationsSnapshot(mode, ['a', 'b'], samples, 101);
  assert.equal(read('independent', [sample]).available, true);
  assert.equal(read('collaborative', [sample]).available, false);
  assert.equal(read('converged', [sample, { ...second, observedAt: -90000 }]).available, false);
  const snapshot = read('converged', [sample, second]);
  assert.equal(snapshot.available, true);
  assert.equal(JSON.stringify(snapshot).includes('private'), false);
  assert.equal(snapshot.execute, false);
});

test('pairing cannot be transferred between devices or outlive revocation', () => {
  const registry = createDeviceRegistry(() => 100);
  const pairing = registry.pair('a', ['speech'], 200);
  const pick = id => selectDevice([{ ...device, id, pairing }], 'speech', 101, registry.has);
  assert.equal(pick('a'), 'a');
  assert.equal(pick('b'), null);
  registry.revoke(pairing);
  assert.equal(pick('a'), null);
});

test('a repeated or contradictory observation cannot prove health', () => {
  const sample = { id: 'a', observedAt: 100, healthy: true };
  const result = operationsSnapshot('independent', ['a'], [sample, { ...sample, healthy: false }], 101);
  assert.equal(result.available, false);
});
