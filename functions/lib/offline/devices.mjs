// Local planning only. Never fetch a destination or treat a plan as a grant.
export function createBrowserSession(origins) {
  if (!Array.isArray(origins) || !origins.length || origins.length > 32 ||
      origins.some(origin => typeof origin !== 'string' || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin) ||
        new URL(origin).origin !== origin)) throw new TypeError('Invalid destination policy');
  const allowed = new Set(origins);
  const partition = crypto.randomUUID();
  const events = [];
  let closed = false;
  function log(action) {
    if (events.length === 64) events.shift();
    events.push(Object.freeze({ action, at: Date.now() }));
  }
  return Object.freeze({
    plan(destination) {
      if (closed || typeof destination !== 'string' || destination.length > 2048 ||
          /[?#@\\\s]/.test(destination) || !URL.canParse(destination)) {
        log('denied');
        throw new Error('Navigation unavailable');
      }
      const url = new URL(destination);
      if (!allowed.has(url.origin) || url.username || url.password) {
        log('denied');
        throw new Error('Destination outside policy');
      }
      log('planned');
      return Object.freeze({ partition, destination: url.href, redirect: 'error', credentials: 'omit', execute: false });
    },
    takeOver() { closed = true; log('takeover'); },
    audit: () => events.slice(),
  });
}

const capabilities = new Set(['speech', 'render', 'inference']);

// For a trusted controller after owner confirmation. This is an expiring
// capability inventory, never a substitute for authenticated device pairing.
export function createDeviceRegistry(clock = Date.now) {
  const entries = new Map();
  function active(id) {
    const entry = entries.get(id);
    const now = clock();
    if (!entry || !Number.isSafeInteger(now) || now < entry.created || now >= entry.until) {
      entries.delete(id);
      return null;
    }
    return entry;
  }
  return Object.freeze({
    pair(device, requested, until) {
      const now = clock();
      if (typeof device !== 'string' || !/^[a-z0-9-]{1,64}$/.test(device) ||
          !Number.isSafeInteger(now) || !Number.isSafeInteger(until) || until <= now || until - now > 300000 ||
          !Array.isArray(requested) || !requested.length || requested.length > capabilities.size ||
          !Array.from(requested).every(value => capabilities.has(value))) throw new TypeError('Invalid device scope');
      for (const id of entries.keys()) if (active(id)?.device === device) entries.delete(id);
      if (entries.size >= 32) throw new Error('Device limit reached');
      const id = crypto.randomUUID();
      entries.set(id, { device, requested: new Set(requested), created: now, until });
      return id;
    },
    has(id, capability, device) {
      const entry = active(id);
      return !!entry && entry.device === device && entry.requested.has(capability);
    },
    revoke(id) { entries.delete(id); },
  });
}
