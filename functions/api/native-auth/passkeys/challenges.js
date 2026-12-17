import { authConfigAvailable, isAuthorized, isSameOriginRequest } from "../../../lib/auth.mjs";
import { jsonResponse } from "../../../lib/owner-api.mjs";
import { createChallenge } from "../../../lib/native-auth.mjs";

// Cookie session + same-origin only. Bearer tokens must not be able to enrol new passkeys.
export async function onRequestPost({ request, env }) {
  if (!authConfigAvailable(env)) return jsonResponse({ error: "Authentication is not configured." }, 503);
  if (!isSameOriginRequest(request)) return jsonResponse({ error: "Invalid request origin." }, 403);
  if (!(await isAuthorized(request, env))) return jsonResponse({ error: "Authentication required." }, 401);
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Native authentication storage is not configured." }, 503);
  }
  const challenge = await createChallenge(env.AEGIS_DB, Date.now(), "register");
  return jsonResponse({ challengeId: challenge.challengeId, challenge: challenge.challenge, expiresAt: challenge.expiresAt }, 201);
}
