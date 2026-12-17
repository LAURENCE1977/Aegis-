import { jsonResponse, readJsonRequest } from "../../../../lib/owner-api.mjs";
import {
  advanceSignCount, consumeChallenge, issueOneTimeCode, loadActiveCredential, sha256Hex,
} from "../../../../lib/native-auth.mjs";
import { allowedOrigins, verifyAssertion } from "../../../../lib/passkey.mjs";

const DENIED = () => jsonResponse({ error: "Passkey verification failed." }, 401);

// Bearer/native flow: no cookies or origin checks. Principal comes from the stored challenge only.
export async function onRequestPost({ request, env, params }) {
  const db = env.AEGIS_DB;
  if (!db || typeof db.prepare !== "function" || !env.AEGIS_WEBAUTHN_RP_ID || !allowedOrigins(env).length) {
    return jsonResponse({ error: "Native authentication is not configured." }, 503);
  }
  const parsed = await readJsonRequest(request, 16 * 1024);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  const body = parsed.body;
  if (!body || typeof body !== "object" || typeof body.credentialId !== "string" || !body.assertion || typeof body.assertion !== "object") {
    return jsonResponse({ error: "Invalid request." }, 400);
  }

  if ("principalId" in body || "tenantId" in body) return jsonResponse({ error: "Invalid request." }, 400);

  // The challenge is burned on any attempt, so a failed guess cannot be retried.
  const challenge = await consumeChallenge(db, params.challengeId);
  if (!challenge) return DENIED();
  const credential = await loadActiveCredential(db, body.credentialId, challenge.principal_id);
  if (!credential) return DENIED();

  const rawChallenge = body.assertion.challenge;
  const result = typeof rawChallenge === "string" && (await sha256Hex(rawChallenge)) === challenge.challenge_hash
    ? await verifyAssertion({
      assertion: body.assertion,
      challenge: rawChallenge,
      publicKey: credential.public_key,
      storedSignCount: credential.sign_count,
      rpId: env.AEGIS_WEBAUTHN_RP_ID,
      origins: allowedOrigins(env),
    })
    : { ok: false };
  if (!result.ok) return DENIED();
  if (!(await advanceSignCount(db, credential.id, credential.sign_count, result.signCount))) return DENIED();

  const issued = await issueOneTimeCode(db, {
    challengeId: params.challengeId, credentialId: credential.id, principalId: challenge.principal_id,
  });
  return jsonResponse({ code: issued.code, expiresAt: issued.expiresAt });
}
