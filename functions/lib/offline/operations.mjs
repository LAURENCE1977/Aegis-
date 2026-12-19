function identifier(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
}

function fresh(sample, now) {
  return Number.isSafeInteger(now) && Number.isSafeInteger(sample?.observedAt) &&
    sample.observedAt >= 0 && sample.observedAt <= now && now - sample.observedAt < 30000;
}

// Caller supplies trusted observations in preference order. Never wake a device.
export function selectDevice(devices, capability, now, hasConsent) {
  if (!Array.isArray(devices) || devices.length > 32 || typeof hasConsent !== 'function' ||
      !['speech', 'render', 'inference'].includes(capability)) return null;
  for (const device of devices) {
    if (fresh(device, now) && identifier(device.id) && device.foreground === true &&
        device.thermal === 'normal' && Number.isFinite(device.battery) &&
        device.battery >= 30 && device.battery <= 100 &&
        Number.isSafeInteger(device.memoryMiB) && device.memoryMiB >= 1024 &&
        hasConsent(device.pairing, capability, device.id) === true) return device.id;
  }
  return null;
}

// One local lifecycle per job. No shell, remote sync or arbitrary IPC payload.
export function createLifecycle(jobId, initial) {
  if (!identifier(jobId) || !identifier(initial)) throw new TypeError('Invalid job');
  let state = 'running';
  let revision = initial;
  let previous = null;
  const snapshot = () => Object.freeze({ jobId, state, revision });
  return Object.freeze({
    snapshot,
    receive(message) {
      if (message?.jobId !== jobId || Object.keys(message).length !== 2 ||
          !Object.hasOwn(message, 'jobId') || !Object.hasOwn(message, 'type')) throw new Error('Invalid IPC');
      if (message.type === 'pause' && state === 'running') state = 'paused';
      else if (message.type === 'resume' && state === 'paused') state = 'running';
      else throw new Error('Invalid transition');
      return snapshot();
    },
    stage(next) {
      if (state !== 'paused' || !identifier(next) || next === revision || previous) throw new Error('Cannot stage');
      previous = revision;
      revision = next;
      return snapshot();
    },
    rollback() {
      if (state !== 'paused' || !previous) throw new Error('No rollback');
      revision = previous;
      previous = null;
      return snapshot();
    },
  });
}

// Pure projection over trusted samples, never an authorization decision.
export function operationsSnapshot(mode, ids, samples, now) {
  if (!['independent', 'collaborative', 'converged'].includes(mode) ||
      !Array.isArray(ids) || !ids.length || ids.length > 32 || new Set(ids).size !== ids.length ||
      !Array.from(ids).every(identifier) || !Array.isArray(samples) || samples.length > 32) {
    throw new TypeError('Invalid snapshot');
  }
  const healthy = ids.filter(id => {
    const matches = samples.filter(sample => sample?.id === id);
    return matches.length === 1 && fresh(matches[0], now) && matches[0].healthy === true;
  });
  const required = mode === 'independent' ? 1 : mode === 'collaborative' ? 2 : ids.length;
  return Object.freeze({ mode, healthy: Object.freeze(healthy), available: healthy.length >= required, execute: false });
}
