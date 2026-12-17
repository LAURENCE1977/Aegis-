import { jsonResponse, readJsonRequest } from "../../lib/owner-api.mjs";
import { exchangeCodeForToken } from "../../lib/native-auth.mjs";

export async function onRequestPost({ request, env }) {
  if (!env.AEGIS_DB || typeof env.AEGIS_DB.prepare !== "function") {
    return jsonResponse({ error: "Native authentication storage is not configured." }, 503);
  }
  const parsed = await readJsonRequest(request, 2048);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, parsed.status);
  if (parsed.body && typeof parsed.body === "object" && ("principalId" in parsed.body || "tenantId" in parsed.body)) {
    return jsonResponse({ error: "Invalid request." }, 400);
  }
  const session = await exchangeCodeForToken(env.AEGIS_DB, parsed.body?.code);
  if (!session) return jsonResponse({ error: "Invalid or expired code." }, 401);
  return jsonResponse({
    accessToken: session.accessToken, tokenType: session.tokenType, expiresIn: session.expiresIn,
  });
}
