// Minimal WebAuthn assertion verification (ES256 / P-256 only).
import { sha256Hex } from "./native-auth.mjs";

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;

export function fromBase64Url(value) {
  if (typeof value !== "string" || value.length > 4096 || !/^[A-Za-z0-9_-]*$/.test(value)) throw new TypeError("Invalid base64url");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

function hexToBytes(hex) {
  return Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
}

function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Authenticators emit DER ECDSA signatures; WebCrypto wants raw r||s.
function derToRaw(der) {
  if (der.length === 64) return der;
  let offset = 0;
  if (der[offset++] !== 0x30) throw new TypeError("Invalid signature");
  let length = der[offset++];
  if (length & 0x80) { offset += length & 0x7f; }
  const out = new Uint8Array(64);
  for (let part = 0; part < 2; part += 1) {
    if (der[offset++] !== 0x02) throw new TypeError("Invalid signature");
    let len = der[offset++];
    let bytes = der.slice(offset, offset + len);
    offset += len;
    while (bytes.length > 32 && bytes[0] === 0) bytes = bytes.slice(1);
    if (bytes.length > 32) throw new TypeError("Invalid signature");
    out.set(bytes, part * 32 + 32 - bytes.length);
  }
  return out;
}

export function allowedOrigins(env) {
  return String(env.AEGIS_WEBAUTHN_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
}

// Returns { ok, signCount } or { ok:false }. Does not touch storage.
export async function verifyAssertion({ assertion, challenge, publicKey, storedSignCount, rpId, origins }) {
  try {
    if (!rpId || !origins.length) return { ok: false };
    const clientDataBytes = fromBase64Url(assertion.clientDataJSON);
    const authData = fromBase64Url(assertion.authenticatorData);
    const signature = derToRaw(fromBase64Url(assertion.signature));
    const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes));

    if (clientData.type !== "webauthn.get" || clientData.challenge !== challenge) return { ok: false };
    if (!origins.includes(clientData.origin)) return { ok: false };
    if (authData.length < 37) return { ok: false };
    if (!equalBytes(authData.slice(0, 32), hexToBytes(await sha256Hex(rpId)))) return { ok: false };
    if ((authData[32] & FLAG_UP) === 0 || (authData[32] & FLAG_UV) === 0) return { ok: false };

    const signCount = new DataView(authData.buffer, authData.byteOffset + 33, 4).getUint32(0, false);
    // Counters of 0/0 mean the authenticator has none (e.g. synced passkeys); otherwise it must advance.
    if ((signCount !== 0 || storedSignCount !== 0) && signCount <= storedSignCount) return { ok: false };

    const clientHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataBytes));
    const signed = new Uint8Array(authData.length + 32);
    signed.set(authData); signed.set(clientHash, authData.length);
    const key = await crypto.subtle.importKey("spki", fromBase64Url(publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, signed);
    return valid ? { ok: true, signCount } : { ok: false };
  } catch {
    return { ok: false };
  }
}
