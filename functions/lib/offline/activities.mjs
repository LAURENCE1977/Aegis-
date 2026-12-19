// These descriptions have no input payloads, storage, network, or device access.
export function companionPlan({ voiceConsent, available, voice } = {}) {
  const speech = voiceConsent === true && available === true && voice === 'synthetic';
  return Object.freeze({
    mode: speech ? 'speech' : 'text', disclosure: 'I am an AI companion.',
    microphone: false, retainedMessages: 0, execute: false,
  });
}

const divisions = new Map([
  ['guardian', 'safety-review'], ['home-guardian', 'home-review'],
  ['health-vision', 'observation'], ['independence', 'accessibility'],
  ['business', 'business-draft'], ['capital-2070', 'financial-review'],
  ['music', 'music-draft'], ['vision', 'visual-draft'], ['worlds', 'world-draft'],
]);

export function divisionPlan(id, consented) {
  if (!divisions.has(id) || !Array.isArray(consented) || !consented.includes(id)) {
    throw new Error('Division unavailable');
  }
  return Object.freeze({
    id, activity: divisions.get(id), execute: false,
    ownerApproval: id === 'business' || id === 'capital-2070',
  });
}
