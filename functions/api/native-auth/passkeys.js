import { authConfigAvailable, isAuthorized, isSameOriginRequest } from "../../lib/auth.mjs";
import { jsonResponse, readJsonRequest } from "../../lib/owner-api.mjs";
import { consumeChallenge, registerCredential, sha256Hex } from "../../lib/native-auth.mjs";
import { allowedOrigins, verifyAssertion } from "../../lib/passkey.mjs";

const CREDENTIAL_ID = /^[A-Za-z0-9_-]{16,256}$/;

// Enrolment requires a cookie session and proof of possession: an assertion over the
// registration challenge signed by the new P-256 key.
export async function onRequestPost({ request, env }) {
  if (!authConfigAvailable(env)) return jsonResponse({ error: "Authentication is not configured." }, 503);
  if (!isSameOriginRequest(request)) return jsonResponse({ error: "Invalid request origin." }, 403);
  if (!(await isAuthorized(request, env))) return jsonResponse({ error: "Authentication required." }, 401);
  const db = env.AEGIS_DB;
  if (!db || typeof db.prepare !== "function" || !env.AEGIS_WEBAUTHN_RP_ID || !allowedOrigins(env).length) {
    return jsonResponse({ error: "Native authentication is not configured." }, 503);
  }

  const parsed = await readJsonRequest(request, 16 * 1024);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  const body = parsed.body;
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  if (!body || typeof body !== "object" || "principalId" in body || "tenantId" in body
    || typeof body.challengeId !== "string" || typeof body.credentialId !== "string" || !CREDENTIAL_ID.test(body.credentialId)
    || typeof body.publicKey !== "string" || !body.assertion || typeof body.assertion !== "object"
    || label.length < 1 || label.length > 100) {
    return jsonResponse({ error: "Invalid request." }, 400);
  }

  const challenge = await consumeChallenge(db, body.challengeId, Date.now(), "register");
  const raw = body.assertion.challenge;
  if (!challenge || typeof raw !== "string" || (await sha256Hex(raw)) !== challenge.challenge_hash) {
    return jsonResponse({ error: "Passkey registration failed." }, 401);
  }
  const proof = await verifyAssertion({
    assertion: body.assertion, challenge: raw, publicKey: body.publicKey, storedSignCount: 0,
    rpId: env.AEGIS_WEBAUTHN_RP_ID, origins: allowedOrigins(env),
  });
  if (!proof.ok) return jsonResponse({ error: "Passkey registration failed." }, 401);

  const saved = await registerCredential(db, {
    credentialId: body.credentialId, publicKey: body.publicKey, label, signCount: proof.signCount,
  });
  if (!saved.ok) {
    return jsonResponse({ error: saved.reason === "limit" ? "Passkey limit reached." : "Passkey already registered." }, 409);
  }
  return jsonResponse({ credentialId: body.credentialId, label }, 201);
}
