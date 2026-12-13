import { jsonResponse } from "../../lib/owner-api.mjs";
import { createChallenge } from "../../lib/native-auth.mjs";

// Unauthenticated by design (passkey proves identity later). Any client-supplied
// principal or tenant fields are ignored; the principal is derived server-side.
export async function onRequestPost({ env }) {
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Native authentication storage is not configured." }, 503);
  }
  try {
    const challenge = await createChallenge(env.AEGIS_DB);
    return jsonResponse({
      challengeId: challenge.challengeId,
      challenge: challenge.challenge,
      expiresAt: challenge.expiresAt,
      allowCredentials: challenge.allowCredentials,
    }, 201);
  } catch {
    return jsonResponse({ error: "Unable to create challenge." }, 500);
  }
}
