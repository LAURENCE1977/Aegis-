import { authConfigAvailable, createSessionToken, isSameOriginRequest, resolveSessionSecret, sessionCookie } from "../../lib/auth.mjs";
import { jsonResponse, readJsonRequest } from "../../lib/owner-api.mjs";
import { consumeOneTimeCode } from "../../lib/native-auth.mjs";

// Browser passkey sign-in: trades a verified one-time code for the normal cookie session.
export async function onRequestPost({ request, env }) {
  if (!authConfigAvailable(env)) return jsonResponse({ error: "Authentication is not configured." }, 503);
  if (!isSameOriginRequest(request)) return jsonResponse({ error: "Invalid request origin." }, 403);
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Passkey sign-in is not configured." }, 503);
  }
  const parsed = await readJsonRequest(request, 2048);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  if (!(await consumeOneTimeCode(env.AEGIS_DB, parsed.body?.code))) {
    return jsonResponse({ error: "Invalid or expired code." }, 401);
  }
  const token = await createSessionToken(await resolveSessionSecret(env));
  return jsonResponse({ authenticated: true }, 200, { "Set-Cookie": sessionCookie(token) });
}
